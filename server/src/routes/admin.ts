import { Router } from 'express';
import { z } from 'zod';
import { audit, db } from '../lib/db.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { notifyUser } from '../lib/notify.js';
import { lineTotal, parsePi } from '../lib/money.js';
import { ADMIN_TRANSITIONS, STATUS_LABELS } from '../lib/labels.js';

export const adminRouter = Router();
// Le rôle est relu en base à chaque requête (requireAuth), jamais lu dans le jeton.
adminRouter.use(requireAuth, requireRole('admin'));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VISIBLE = ['new', 'analysis', 'quote_sent', 'quote_accepted', 'payment_pending', 'payment_confirmed', 'scheduled', 'in_progress', 'done', 'closed', 'refused', 'cancelled', 'received'];

const count = async (table: string, filter?: (q: any) => any) => {
  let q: any = db.from(table).select('id', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count: c } = await q;
  return c ?? 0;
};

// ───── Tableau de bord : revenus = frais de devis + paiements de prestation ─────
adminRouter.get('/stats', async (_req, res) => {
  const [clients, requests, pending, inProgress, done, quotesSent, paymentsOk, paid] = await Promise.all([
    count('customers'),
    count('service_requests', (q) => q.in('status', VISIBLE)),
    count('service_requests', (q) => q.in('status', ['new', 'analysis'])),
    count('service_requests', (q) => q.eq('status', 'in_progress')),
    count('service_requests', (q) => q.in('status', ['done', 'closed'])),
    count('quotes', (q) => q.in('status', ['sent', 'accepted', 'partially_paid', 'paid'])),
    count('payments', (q) => q.eq('status', 'completed')),
    db.from('payments').select('kind, amount_units').eq('status', 'completed'),
  ]);
  let feeUnits = 0;
  let serviceUnits = 0;
  for (const p of paid.data ?? []) {
    if (p.kind === 'quote_fee') feeUnits += Number(p.amount_units);
    else serviceUnits += Number(p.amount_units);
  }
  res.json({
    clients, requests, pending, inProgress, done, quotesSent, paymentsConfirmed: paymentsOk,
    revenue: { feeUnits, serviceUnits, totalUnits: feeUnits + serviceUnits },
  });
});

// ───── Demandes : seules les demandes dont les frais sont payés sont visibles ─────
adminRouter.get('/requests', async (_req, res) => {
  const { data } = await db
    .from('service_requests')
    .select('id, number, status, urgency, intervention_type, created_at, services(title), vehicles(brand, model, year), customers(users(pi_username))')
    .in('status', VISIBLE)
    .order('created_at', { ascending: false })
    .limit(200);
  res.json({ requests: data ?? [] });
});

adminRouter.get('/requests/:id', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'demande_introuvable' });
  const { data: request } = await db
    .from('service_requests')
    .select('id, number, status, urgency, intervention_type, description, desired_date, location_text, ownership_confirmed, fee_paid, created_at, services(title), vehicles(brand, model, year), customers(users(pi_username))')
    .eq('id', req.params.id)
    .in('status', VISIBLE)
    .maybeSingle();
  if (!request) return res.status(404).json({ error: 'demande_introuvable' });

  const { data: quote } = await db
    .from('quotes')
    .select('id, number, status, total_units, paid_units, payment_mode, deposit_units, conditions, valid_until, quote_items(id, label, quantity, unit, unit_price_units, position)')
    .eq('request_id', request.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const items = quote ? [...(quote.quote_items as any[])].sort((a, b) => a.position - b.position) : [];
  res.json({
    request,
    quote: quote ? { ...quote, quote_items: undefined, items } : null,
    transitions: ADMIN_TRANSITIONS[request.status] ?? [],
  });
});

// ───── 3. Devis : brouillon ou envoi ─────
const quoteSchema = z.object({
  requestId: z.string().uuid(),
  conditions: z.string().max(2000).optional(),
  validDays: z.number().int().min(1).max(90).default(7),
  send: z.boolean().default(false),
  items: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(200),
        quantity: z.number().int().min(1).max(10_000),
        unit: z.string().trim().min(1).max(30).default('unité'),
        unitPrice: z.string().max(20), // texte "12.5" : lu sans décimal
      }),
    )
    .min(1)
    .max(30),
});

adminRouter.post('/quotes', async (req, res) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const b = parsed.data;

  // Le serveur recalcule tout en entiers : aucun total ne vient du navigateur.
  let rows: { label: string; quantity: number; unit: string; unit_price_units: number; position: number }[];
  let total = 0;
  try {
    rows = b.items.map((i, idx) => {
      const price = parsePi(i.unitPrice);
      total += lineTotal(i.quantity, price);
      return { label: i.label, quantity: i.quantity, unit: i.unit, unit_price_units: price, position: idx };
    });
    if (!Number.isSafeInteger(total) || total <= 0) throw new Error('montant_invalide');
  } catch {
    return res.status(400).json({ error: 'montant_invalide' });
  }

  const { data: r } = await db
    .from('service_requests')
    .select('id, customer_id, vehicle_id, status, fee_paid, number, customers(user_id)')
    .eq('id', b.requestId)
    .maybeSingle();
  if (!r) return res.status(404).json({ error: 'demande_introuvable' });
  // Refus tant que les frais de devis de la demande ne sont pas payés.
  if (!r.fee_paid || r.status === 'awaiting_payment') return res.status(409).json({ error: 'frais_non_payes' });
  if (['refused', 'cancelled', 'closed'].includes(r.status)) return res.status(409).json({ error: 'demande_close' });

  const { data: last } = await db.from('quotes').select('id, status').eq('request_id', r.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (last && !['draft', 'refused', 'expired'].includes(last.status)) return res.status(409).json({ error: 'devis_deja_envoye' });

  const validUntil = new Date(Date.now() + b.validDays * 86400_000).toISOString();
  let quoteId: string;
  if (last?.status === 'draft') {
    quoteId = last.id; // on remplace le brouillon
    await db.from('quote_items').delete().eq('quote_id', quoteId);
    await db.from('quotes').update({ total_units: total, conditions: b.conditions, valid_until: validUntil }).eq('id', quoteId);
  } else {
    const { data: created, error } = await db
      .from('quotes')
      .insert({ request_id: r.id, customer_id: r.customer_id, vehicle_id: r.vehicle_id, total_units: total, conditions: b.conditions, valid_until: validUntil })
      .select('id')
      .single();
    if (error || !created) return res.status(500).json({ error: 'erreur_serveur' });
    quoteId = created.id;
  }
  const { error: itemsErr } = await db.from('quote_items').insert(rows.map((x) => ({ ...x, quote_id: quoteId })));
  if (itemsErr) return res.status(500).json({ error: 'erreur_serveur' });
  await audit(req.user!.id, 'quote.save', 'quote', quoteId, { send: b.send });

  if (b.send) {
    await sendQuote(quoteId, r.id, (r as any).customers.user_id);
    await audit(req.user!.id, 'quote.send', 'quote', quoteId);
  }
  res.status(201).json({ ok: true, quoteId, sent: b.send, totalUnits: total });
});

async function sendQuote(quoteId: string, requestId: string, customerUserId: string) {
  const { data: updated } = await db
    .from('quotes')
    .update({ status: 'sent', sent_at: new Date().toISOString() })
    .eq('id', quoteId)
    .eq('status', 'draft')
    .select('number');
  if (!updated?.length) return;
  await db.from('service_requests').update({ status: 'quote_sent', updated_at: new Date().toISOString() }).eq('id', requestId);
  await notifyUser(customerUserId, 'Nouveau devis', `Le devis ${updated[0].number} est disponible : payez maintenant ou déclinez.`);
}

// Envoyer un brouillon déjà enregistré
adminRouter.post('/quotes/:id/send', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'devis_introuvable' });
  const { data: q } = await db
    .from('quotes')
    .select('id, status, request_id, customers(user_id), service_requests(fee_paid)')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!q) return res.status(404).json({ error: 'devis_introuvable' });
  if (!(q as any).service_requests?.fee_paid) return res.status(409).json({ error: 'frais_non_payes' });
  if (q.status !== 'draft') return res.status(409).json({ error: 'devis_deja_envoye' });
  await sendQuote(q.id, q.request_id, (q as any).customers.user_id);
  await audit(req.user!.id, 'quote.send', 'quote', q.id);
  res.json({ ok: true });
});

// ───── 6. Avancement de la prestation : chaque changement notifie le client ─────
adminRouter.post('/requests/:id/status', async (req, res) => {
  const parsed = z.object({ status: z.enum(['analysis', 'refused', 'scheduled', 'in_progress', 'done', 'closed']) }).safeParse(req.body);
  if (!parsed.success || !UUID.test(req.params.id)) return res.status(400).json({ error: 'requete_invalide' });
  const next = parsed.data.status;

  const { data: r } = await db
    .from('service_requests')
    .select('id, status, number, customers(user_id)')
    .eq('id', req.params.id)
    .maybeSingle();
  if (!r) return res.status(404).json({ error: 'demande_introuvable' });
  if (!(ADMIN_TRANSITIONS[r.status] ?? []).includes(next)) return res.status(409).json({ error: 'transition_interdite' });

  if (next === 'closed') {
    // Clôture seulement si le devis est entièrement payé (le solde ne peut pas rester dû).
    const { data: paid } = await db.from('quotes').select('id').eq('request_id', r.id).eq('status', 'paid').limit(1);
    if (!paid?.length) return res.status(409).json({ error: 'solde_restant_du' });
  }
  const { data: updated } = await db
    .from('service_requests')
    .update({ status: next, updated_at: new Date().toISOString() })
    .eq('id', r.id)
    .eq('status', r.status)
    .select('id');
  if (!updated?.length) return res.status(409).json({ error: 'transition_interdite' });

  await audit(req.user!.id, 'request.status', 'service_request', r.id, { from: r.status, to: next });
  await notifyUser((r as any).customers.user_id, STATUS_LABELS[next] ?? 'Mise à jour', `Demande ${r.number} : ${STATUS_LABELS[next]}.`);
  res.json({ ok: true, status: next });
});

adminRouter.get('/payments', async (_req, res) => {
  const { data } = await db
    .from('payments')
    .select('id, pi_payment_id, kind, amount_units, status, txid, network, created_at, completed_at, users(pi_username)')
    .order('created_at', { ascending: false })
    .limit(200);
  res.json({ payments: data ?? [] });
});

// ───── Catalogue ─────
const serviceSchema = z.object({
  categoryId: z.string().uuid(),
  slug: z.string().regex(/^[a-z0-9-]+$/).max(60),
  title: z.string().trim().min(1).max(120),
  description: z.string().max(2000).default(''),
  conditions: z.string().max(1000).optional(),
  requiresOwnershipCheck: z.boolean().default(false),
});

adminRouter.post('/services', async (req, res) => {
  const parsed = serviceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const b = parsed.data;
  const { data, error } = await db.from('services').insert({
    category_id: b.categoryId, slug: b.slug, title: b.title, description: b.description,
    conditions: b.conditions, requires_ownership_check: b.requiresOwnershipCheck,
  }).select().single();
  if (error) return res.status(409).json({ error: 'service_non_cree' });
  await audit(req.user!.id, 'service.create', 'service', data.id);
  res.status(201).json({ service: data });
});

adminRouter.post('/services/:id/active', async (req, res) => {
  const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
  if (!parsed.success || !UUID.test(req.params.id)) return res.status(400).json({ error: 'requete_invalide' });
  await db.from('services').update({ is_active: parsed.data.active }).eq('id', req.params.id);
  await audit(req.user!.id, 'service.active', 'service', req.params.id, parsed.data);
  res.json({ ok: true });
});
