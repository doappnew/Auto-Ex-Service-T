import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { audit, db } from '../lib/db.js';
import { getOrCreateCustomerId, requireAuth } from '../lib/auth.js';
import { notifyAdmins, notifyUser } from '../lib/notify.js';
import { ceilPercent } from '../lib/money.js';
import { RuleError, serviceAmountDue } from '../lib/paymentRules.js';

export const customerRouter = Router();
customerRouter.use(requireAuth);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ───── Véhicules ─────
const vehicleSchema = z.object({
  brand: z.string().trim().min(1).max(60),
  model: z.string().trim().min(1).max(60),
  year: z.number().int().min(1950).max(2100).optional(),
  plate: z.string().trim().max(20).optional(),
  vin: z.string().trim().max(32).optional(),
});

customerRouter.get('/vehicles', async (req, res) => {
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data } = await db.from('vehicles').select('*').eq('customer_id', customerId).order('created_at', { ascending: false });
  res.json({ vehicles: data ?? [] });
});

customerRouter.post('/vehicles', async (req, res) => {
  const parsed = vehicleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data, error } = await db.from('vehicles').insert({ ...parsed.data, customer_id: customerId }).select().single();
  if (error) return res.status(500).json({ error: 'erreur_serveur' });
  res.status(201).json({ vehicle: data });
});

customerRouter.delete('/vehicles/:id', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(204).end();
  const customerId = await getOrCreateCustomerId(req.user!.id);
  await db.from('vehicles').delete().eq('id', req.params.id).eq('customer_id', customerId);
  res.status(204).end();
});

// ───── 1. Demande de devis ─────
const requestSchema = z.object({
  serviceId: z.string().uuid(),
  vehicleId: z.string().uuid(),
  description: z.string().trim().max(2000).default(''),
  interventionType: z.enum(['workshop', 'onsite']).default('workshop'),
  urgency: z.enum(['normal', 'urgent', 'emergency']).default('normal'),
  desiredDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  locationText: z.string().trim().max(300).optional(),
  // Position GPS : uniquement si l'utilisateur a donné son accord
  locationConsent: z.boolean().default(false),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  ownershipConfirmed: z.boolean().default(false),
});

customerRouter.post('/requests', async (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const b = parsed.data;
  const customerId = await getOrCreateCustomerId(req.user!.id);

  const { data: vehicle } = await db.from('vehicles').select('id').eq('id', b.vehicleId).eq('customer_id', customerId).maybeSingle();
  if (!vehicle) return res.status(400).json({ error: 'vehicule_introuvable' });

  const { data: service } = await db.from('services').select('id, title, requires_ownership_check, is_active').eq('id', b.serviceId).maybeSingle();
  if (!service || !service.is_active) return res.status(400).json({ error: 'service_introuvable' });
  if (service.requires_ownership_check && !b.ownershipConfirmed)
    return res.status(400).json({ error: 'droit_acces_a_confirmer' });

  // Le montant des frais est fixé par le serveur (configuration), jamais par le client.
  const feeUnits = config.quoteFeeUnits;
  const noFee = feeUnits === 0;

  const { data, error } = await db
    .from('service_requests')
    .insert({
      customer_id: customerId,
      vehicle_id: b.vehicleId,
      service_id: b.serviceId,
      description: b.description,
      intervention_type: b.interventionType,
      urgency: b.urgency,
      desired_date: b.desiredDate,
      location_text: b.locationText,
      latitude: b.locationConsent ? b.latitude : null,
      longitude: b.locationConsent ? b.longitude : null,
      ownership_confirmed: b.ownershipConfirmed,
      fee_units: feeUnits,
      fee_paid: noFee,
      status: noFee ? 'new' : 'awaiting_payment', // invisible du prestataire tant que les frais ne sont pas payés
    })
    .select('id, number, status, fee_units, fee_paid')
    .single();
  if (error || !data) return res.status(500).json({ error: 'erreur_serveur' });

  await audit(req.user!.id, 'request.create', 'service_request', data.id);
  if (noFee) {
    await notifyUser(req.user!.id, 'Demande reçue', `${service.title} — ${data.number}`);
    await notifyAdmins('Nouvelle demande', `${service.title} — ${data.number}`);
  }
  res.status(201).json({ request: data });
});

customerRouter.get('/requests', async (req, res) => {
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data } = await db
    .from('service_requests')
    .select('id, number, status, urgency, intervention_type, desired_date, created_at, fee_units, fee_paid, services(title), vehicles(brand, model, year)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  res.json({ requests: data ?? [] });
});

// ───── Suivi d'une demande : frais, devis, paiements, facture ─────
customerRouter.get('/requests/:id', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'demande_introuvable' });
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data: request } = await db
    .from('service_requests')
    .select('id, number, status, urgency, intervention_type, description, desired_date, location_text, created_at, fee_units, fee_paid, services(title), vehicles(brand, model, year)')
    .eq('id', req.params.id)
    .eq('customer_id', customerId)
    .maybeSingle();
  if (!request) return res.status(404).json({ error: 'demande_introuvable' });

  const { data: quote } = await db
    .from('quotes')
    .select('id, number, status, total_units, paid_units, payment_mode, deposit_units, conditions, valid_until, sent_at, quote_items(id, label, quantity, unit, unit_price_units, position)')
    .eq('request_id', request.id)
    .neq('status', 'draft') // le brouillon reste invisible du client
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let dueUnits: number | null = null;
  if (quote) {
    try {
      dueUnits = serviceAmountDue({
        id: quote.id, request_id: request.id, owner_user_id: req.user!.id, status: quote.status,
        total_units: Number(quote.total_units), paid_units: Number(quote.paid_units),
        deposit_units: quote.deposit_units == null ? null : Number(quote.deposit_units),
        payment_mode: quote.payment_mode as 'deposit' | 'full' | null,
      });
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
    }
  }

  const { data: payments } = await db
    .from('payments')
    .select('id, kind, amount_units, status, completed_at, created_at')
    .eq('user_id', req.user!.id)
    .or(`request_id.eq.${request.id}${quote ? `,quote_id.eq.${quote.id}` : ''}`)
    .eq('status', 'completed')
    .order('created_at');
  const { data: invoice } = quote
    ? await db.from('invoices').select('id, number, issued_at').eq('quote_id', quote.id).maybeSingle()
    : { data: null };

  const items = quote ? [...(quote.quote_items as any[])].sort((a, b) => a.position - b.position) : [];
  res.json({
    request,
    quote: quote
      ? {
          ...quote,
          quote_items: undefined,
          items,
          due_units: dueUnits,
          // aperçu de l'acompte, calculé par le serveur
          deposit_preview_units: ceilPercent(Number(quote.total_units), config.depositPercent),
        }
      : null,
    payments: payments ?? [],
    invoice,
    deposit_percent: config.depositPercent,
  });
});

// ───── 4. Décision du client ─────
async function loadOwnSentQuote(req: Request, res: Response) {
  if (!UUID.test(req.params.id)) { res.status(404).json({ error: 'devis_introuvable' }); return null; }
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data: quote } = await db
    .from('quotes')
    .select('id, status, valid_until, request_id, total_units, number')
    .eq('id', req.params.id)
    .eq('customer_id', customerId)
    .maybeSingle();
  if (!quote) { res.status(404).json({ error: 'devis_introuvable' }); return null; }
  if (quote.status !== 'sent') { res.status(409).json({ error: 'devis_non_modifiable' }); return null; }
  if (quote.valid_until && new Date(quote.valid_until) < new Date()) {
    await db.from('quotes').update({ status: 'expired' }).eq('id', quote.id).eq('status', 'sent');
    res.status(409).json({ error: 'devis_expire' });
    return null;
  }
  return quote;
}

// Accepter : le client choisit acompte ou totalité. Les montants sont fixés ICI, par le serveur.
customerRouter.post('/quotes/:id/accept', async (req, res) => {
  const parsed = z.object({ mode: z.enum(['deposit', 'full']) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const quote = await loadOwnSentQuote(req, res);
  if (!quote) return;

  const total = Number(quote.total_units);
  let mode: 'deposit' | 'full' = parsed.data.mode;
  let deposit: number | null = null;
  if (mode === 'deposit') {
    deposit = ceilPercent(total, config.depositPercent);
    if (deposit >= total) { mode = 'full'; deposit = null; } // devis trop petit pour un acompte
  }
  const { data: updated } = await db
    .from('quotes')
    .update({ status: 'accepted', payment_mode: mode, deposit_units: deposit, answered_at: new Date().toISOString() })
    .eq('id', quote.id)
    .eq('status', 'sent') // évite une double acceptation
    .select('id');
  if (!updated?.length) return res.status(409).json({ error: 'devis_non_modifiable' });

  await db.from('service_requests').update({ status: 'quote_accepted', updated_at: new Date().toISOString() }).eq('id', quote.request_id);
  await audit(req.user!.id, 'quote.accepted', 'quote', quote.id, { mode });
  await notifyAdmins('Devis accepté', `Le client a accepté le devis ${quote.number}.`);
  res.json({ ok: true, mode });
});

customerRouter.post('/quotes/:id/decline', async (req, res) => {
  const quote = await loadOwnSentQuote(req, res);
  if (!quote) return;
  const { data: updated } = await db
    .from('quotes')
    .update({ status: 'refused', answered_at: new Date().toISOString() })
    .eq('id', quote.id)
    .eq('status', 'sent')
    .select('id');
  if (!updated?.length) return res.status(409).json({ error: 'devis_non_modifiable' });
  await db.from('service_requests').update({ status: 'refused', updated_at: new Date().toISOString() }).eq('id', quote.request_id);
  await audit(req.user!.id, 'quote.declined', 'quote', quote.id);
  await notifyAdmins('Devis décliné', `Le client a décliné le devis ${quote.number}.`);
  res.json({ ok: true });
});

customerRouter.get('/notifications/unread-count', async (req, res) => {
  const { count } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', req.user!.id).eq('is_read', false);
  res.json({ count: count ?? 0 });
});

customerRouter.get('/notifications', async (req, res) => {
  const { data } = await db
    .from('notifications')
    .select('id, title, body, is_read, created_at')
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: false })
    .limit(50);
  res.json({ notifications: data ?? [] });
});

customerRouter.post('/notifications/read', async (req, res) => {
  await db.from('notifications').update({ is_read: true }).eq('user_id', req.user!.id).eq('is_read', false);
  res.json({ ok: true });
});
