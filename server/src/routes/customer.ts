import { Router } from 'express';
import { z } from 'zod';
import { audit, db } from '../lib/db.js';
import { getOrCreateCustomerId, requireAuth } from '../lib/auth.js';
import { notifyAdmins } from '../lib/notify.js';

export const customerRouter = Router();
customerRouter.use(requireAuth);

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
  const customerId = await getOrCreateCustomerId(req.user!.id);
  await db.from('vehicles').delete().eq('id', req.params.id).eq('customer_id', customerId);
  res.status(204).end();
});

// ───── Demandes ─────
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
    })
    .select()
    .single();
  if (error || !data) return res.status(500).json({ error: 'erreur_serveur' });

  await audit(req.user!.id, 'request.create', 'service_request', data.id);
  await notifyAdmins('Nouvelle demande', `${service.title} — ${data.number}`);
  res.status(201).json({ request: data });
});

customerRouter.get('/requests', async (req, res) => {
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data } = await db
    .from('service_requests')
    .select('id, number, status, urgency, intervention_type, desired_date, created_at, services(title), vehicles(brand, model, year)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  res.json({ requests: data ?? [] });
});

// ───── Devis du client ─────
customerRouter.get('/quotes', async (req, res) => {
  const customerId = await getOrCreateCustomerId(req.user!.id);
  const { data } = await db
    .from('quotes')
    .select('id, number, request_id, total_pi, status, conditions, valid_until, created_at, quote_items(id, label, quantity, unit_price_pi)')
    .eq('customer_id', customerId)
    .neq('status', 'draft')
    .order('created_at', { ascending: false });
  res.json({ quotes: data ?? [] });
});

async function answerQuote(req: any, res: any, decision: 'accepted' | 'refused') {
  const customerId = await getOrCreateCustomerId(req.user.id);
  const { data: quote } = await db
    .from('quotes')
    .select('id, status, valid_until, request_id')
    .eq('id', req.params.id)
    .eq('customer_id', customerId)
    .maybeSingle();
  if (!quote) return res.status(404).json({ error: 'devis_introuvable' });
  if (quote.status !== 'sent') return res.status(409).json({ error: 'devis_non_modifiable' });
  if (quote.valid_until && new Date(quote.valid_until) < new Date()) {
    await db.from('quotes').update({ status: 'expired' }).eq('id', quote.id);
    return res.status(409).json({ error: 'devis_expire' });
  }
  await db.from('quotes').update({ status: decision, answered_at: new Date().toISOString() }).eq('id', quote.id);
  await db
    .from('service_requests')
    .update({ status: decision === 'accepted' ? 'quote_accepted' : 'refused', updated_at: new Date().toISOString() })
    .eq('id', quote.request_id);
  await audit(req.user.id, `quote.${decision}`, 'quote', quote.id);
  res.json({ ok: true, status: decision });
}
customerRouter.post('/quotes/:id/accept', (req, res) => answerQuote(req, res, 'accepted'));
customerRouter.post('/quotes/:id/refuse', (req, res) => answerQuote(req, res, 'refused'));

customerRouter.get('/notifications', async (req, res) => {
  const { data } = await db
    .from('notifications')
    .select('id, title, body, is_read, created_at')
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: false })
    .limit(50);
  res.json({ notifications: data ?? [] });
});
