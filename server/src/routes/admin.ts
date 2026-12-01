import { Router } from 'express';
import { z } from 'zod';
import { audit, db } from '../lib/db.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { notifyUser } from '../lib/notify.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('admin'));

const count = async (table: string, filter?: (q: any) => any) => {
  let q: any = db.from(table).select('id', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count: c } = await q;
  return c ?? 0;
};

adminRouter.get('/stats', async (_req, res) => {
  const [clients, requests, pending, inProgress, done, quotesSent, paymentsOk, paid] = await Promise.all([
    count('customers'),
    count('service_requests'),
    count('service_requests', (q) => q.in('status', ['received', 'analysis'])),
    count('service_requests', (q) => q.eq('status', 'in_progress')),
    count('service_requests', (q) => q.in('status', ['done', 'closed'])),
    count('quotes', (q) => q.in('status', ['sent', 'accepted', 'paid'])),
    count('payments', (q) => q.eq('status', 'completed')),
    db.from('payments').select('amount_pi').eq('status', 'completed'),
  ]);
  const revenue = (paid.data ?? []).reduce((s, p) => s + Number(p.amount_pi), 0);
  res.json({ clients, requests, pending, inProgress, done, quotesSent, paymentsConfirmed: paymentsOk, revenuePi: revenue });
});

adminRouter.get('/requests', async (_req, res) => {
  const { data } = await db
    .from('service_requests')
    .select('id, number, status, urgency, intervention_type, description, desired_date, location_text, created_at, services(title), vehicles(brand, model, year), customers(users(pi_username))')
    .order('created_at', { ascending: false })
    .limit(200);
  res.json({ requests: data ?? [] });
});

adminRouter.post('/requests/:id/status', async (req, res) => {
  const parsed = z.object({ status: z.enum(['analysis', 'refused', 'scheduled', 'in_progress', 'done', 'closed']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const { error } = await db
    .from('service_requests')
    .update({ status: parsed.data.status, updated_at: new Date().toISOString() })
    .eq('id', req.params.id);
  if (error) return res.status(500).json({ error: 'erreur_serveur' });
  await audit(req.user!.id, 'request.status', 'service_request', req.params.id, parsed.data);
  res.json({ ok: true });
});

// ───── Devis : création (brouillon) puis envoi ─────
const quoteSchema = z.object({
  requestId: z.string().uuid(),
  conditions: z.string().max(2000).optional(),
  validDays: z.number().int().min(1).max(90).default(7),
  items: z.array(z.object({
    label: z.string().trim().min(1).max(200),
    quantity: z.number().positive().max(1000),
    unitPricePi: z.number().min(0).max(1_000_000),
  })).min(1).max(30),
});

adminRouter.post('/quotes', async (req, res) => {
  const parsed = quoteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const b = parsed.data;
  const { data: r } = await db.from('service_requests').select('id, customer_id, vehicle_id').eq('id', b.requestId).maybeSingle();
  if (!r) return res.status(404).json({ error: 'demande_introuvable' });

  // Le total est toujours recalculé par le serveur
  const total = Math.round(b.items.reduce((s, i) => s + i.quantity * i.unitPricePi, 0) * 1e7) / 1e7;
  const validUntil = new Date(Date.now() + b.validDays * 86400_000).toISOString();
  const { data: quote, error } = await db
    .from('quotes')
    .insert({ request_id: r.id, customer_id: r.customer_id, vehicle_id: r.vehicle_id, total_pi: total, conditions: b.conditions, valid_until: validUntil })
    .select()
    .single();
  if (error || !quote) return res.status(500).json({ error: 'erreur_serveur' });
  await db.from('quote_items').insert(b.items.map((i) => ({ quote_id: quote.id, label: i.label, quantity: i.quantity, unit_price_pi: i.unitPricePi })));
  await audit(req.user!.id, 'quote.create', 'quote', quote.id);
  res.status(201).json({ quote });
});

adminRouter.post('/quotes/:id/send', async (req, res) => {
  const { data: quote } = await db.from('quotes').select('id, status, request_id, number, customers(user_id)').eq('id', req.params.id).maybeSingle();
  if (!quote) return res.status(404).json({ error: 'devis_introuvable' });
  if (quote.status !== 'draft') return res.status(409).json({ error: 'devis_deja_envoye' });
  await db.from('quotes').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', quote.id);
  await db.from('service_requests').update({ status: 'quote_sent', updated_at: new Date().toISOString() }).eq('id', quote.request_id);
  await notifyUser((quote as any).customers.user_id, 'Nouveau devis', `Devis ${quote.number} disponible`);
  await audit(req.user!.id, 'quote.send', 'quote', quote.id);
  res.json({ ok: true });
});

adminRouter.get('/payments', async (_req, res) => {
  const { data } = await db
    .from('payments')
    .select('id, pi_payment_id, amount_pi, status, txid, network, created_at, completed_at, quotes(number), users(pi_username)')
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
  indicativePricePi: z.number().min(0).optional(),
  requiresOwnershipCheck: z.boolean().default(false),
});

adminRouter.post('/services', async (req, res) => {
  const parsed = serviceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const b = parsed.data;
  const { data, error } = await db.from('services').insert({
    category_id: b.categoryId, slug: b.slug, title: b.title, description: b.description,
    conditions: b.conditions, indicative_price_pi: b.indicativePricePi, requires_ownership_check: b.requiresOwnershipCheck,
  }).select().single();
  if (error) return res.status(409).json({ error: 'service_non_cree' });
  await audit(req.user!.id, 'service.create', 'service', data.id);
  res.status(201).json({ service: data });
});

adminRouter.post('/services/:id/active', async (req, res) => {
  const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  await db.from('services').update({ is_active: parsed.data.active }).eq('id', req.params.id);
  await audit(req.user!.id, 'service.active', 'service', req.params.id, parsed.data);
  res.json({ ok: true });
});
