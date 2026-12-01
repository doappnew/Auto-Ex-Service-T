import { Router } from 'express';
import { z } from 'zod';
import { audit, db } from '../lib/db.js';
import { requireAuth } from '../lib/auth.js';
import { notifyAdmins } from '../lib/notify.js';
import { PiApiError, approvePayment, cancelPayment, completePayment, getPayment } from '../lib/pi.js';

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

const idSchema = z.object({ paymentId: z.string().min(5).max(200) });
const sameAmount = (a: number, b: number) => Math.abs(a - b) < 1e-7;

// ── Étape 1 : approbation (le montant vient du devis en base, jamais du navigateur) ──
paymentsRouter.post('/approve', async (req, res) => {
  const parsed = idSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const { paymentId } = parsed.data;
  const user = req.user!;

  try {
    const payment = await getPayment(paymentId);
    if (payment.user_uid !== user.pi_uid) return res.status(403).json({ error: 'paiement_non_autorise' });

    const quoteId = String(payment.metadata?.quoteId ?? '');
    const { data: quote } = await db
      .from('quotes')
      .select('id, status, total_pi, valid_until, request_id, customers!inner(user_id)')
      .eq('id', quoteId)
      .maybeSingle();
    if (!quote || (quote as any).customers.user_id !== user.id)
      return res.status(404).json({ error: 'devis_introuvable' });
    if (quote.status === 'paid') return res.status(409).json({ error: 'deja_paye' });
    if (quote.status !== 'accepted') return res.status(409).json({ error: 'devis_non_accepte' });
    if (quote.valid_until && new Date(quote.valid_until) < new Date())
      return res.status(409).json({ error: 'devis_expire' });
    if (!sameAmount(Number(payment.amount), Number(quote.total_pi)))
      return res.status(409).json({ error: 'montant_incorrect' });

    // Anti double-paiement : index unique partiel sur payments(quote_id)
    const { data: existing } = await db.from('payments').select('id, user_id').eq('pi_payment_id', paymentId).maybeSingle();
    if (!existing) {
      const { error: insErr } = await db.from('payments').insert({
        pi_payment_id: paymentId,
        user_id: user.id,
        quote_id: quote.id,
        amount_pi: quote.total_pi,
        network: payment.network ?? null,
        status: 'created',
      });
      if (insErr) return res.status(409).json({ error: 'paiement_deja_en_cours' });
    } else if (existing.user_id !== user.id) {
      return res.status(403).json({ error: 'paiement_non_autorise' });
    }

    await approvePayment(paymentId);
    await db.from('payments').update({ status: 'approved' }).eq('pi_payment_id', paymentId);
    await db
      .from('service_requests')
      .update({ status: 'payment_pending', updated_at: new Date().toISOString() })
      .eq('id', quote.request_id);
    await audit(user.id, 'payment.approve', 'payment', paymentId);
    res.json({ ok: true });
  } catch (e) {
    if (e instanceof PiApiError) return res.status(502).json({ error: 'erreur_pi', code: e.code });
    console.error('payments/approve:', (e as Error).message);
    res.status(500).json({ error: 'erreur_serveur' });
  }
});

// ── Étape 3 : finalisation. Idempotente : un doublon de callback répond OK ──
async function finalize(paymentId: string, txid: string, userId: string | null) {
  const { data: row } = await db
    .from('payments')
    .select('id, user_id, quote_id, amount_pi, status')
    .eq('pi_payment_id', paymentId)
    .maybeSingle();
  if (!row) return { status: 404 as const, error: 'paiement_inconnu' };
  if (userId && row.user_id !== userId) return { status: 403 as const, error: 'paiement_non_autorise' };
  if (row.status === 'completed') return { status: 200 as const, already: true };

  const pi = await getPayment(paymentId);
  if (pi.transaction?.txid && pi.transaction.txid !== txid) return { status: 409 as const, error: 'txid_incorrect' };
  if (!pi.status.developer_completed) await completePayment(paymentId, txid);

  const now = new Date().toISOString();
  await db.from('payments').update({ status: 'completed', txid, completed_at: now }).eq('id', row.id);
  const { data: quote } = await db
    .from('quotes')
    .update({ status: 'paid' })
    .eq('id', row.quote_id)
    .select('id, request_id, customer_id, total_pi')
    .single();
  if (quote) {
    await db.from('service_requests').update({ status: 'payment_confirmed', updated_at: now }).eq('id', quote.request_id);
    const { data: inv } = await db.from('invoices').select('id').eq('quote_id', quote.id).maybeSingle();
    if (!inv)
      await db.from('invoices').insert({
        quote_id: quote.id,
        payment_id: row.id,
        customer_id: quote.customer_id,
        total_pi: quote.total_pi,
      });
    await notifyAdmins('Paiement confirmé', `${quote.total_pi} Pi reçus`);
  }
  await audit(row.user_id, 'payment.complete', 'payment', paymentId, { txid });
  return { status: 200 as const, already: false };
}

paymentsRouter.post('/complete', async (req, res) => {
  const parsed = idSchema.extend({ txid: z.string().min(5).max(200) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  try {
    const r = await finalize(parsed.data.paymentId, parsed.data.txid, req.user!.id);
    if ('error' in r) return res.status(r.status).json({ error: r.error });
    res.json({ ok: true, already: r.already });
  } catch (e) {
    if (e instanceof PiApiError) return res.status(502).json({ error: 'erreur_pi', code: e.code });
    console.error('payments/complete:', (e as Error).message);
    res.status(500).json({ error: 'erreur_serveur' });
  }
});

// ── Annulation par l'utilisateur : libère le devis pour un nouvel essai ──
paymentsRouter.post('/cancel', async (req, res) => {
  const parsed = idSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  await db
    .from('payments')
    .update({ status: 'cancelled' })
    .eq('pi_payment_id', parsed.data.paymentId)
    .eq('user_id', req.user!.id)
    .neq('status', 'completed');
  res.json({ ok: true });
});

// ── Paiement incomplet retrouvé à la connexion : on relit l'état réel chez Pi ──
paymentsRouter.post('/incomplete', async (req, res) => {
  const parsed = z.object({ payment: z.object({ identifier: z.string().min(5) }).passthrough() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });
  const paymentId = parsed.data.payment.identifier;
  try {
    const pi = await getPayment(paymentId);
    if (pi.user_uid !== req.user!.pi_uid) return res.status(403).json({ error: 'paiement_non_autorise' });

    if (pi.transaction?.txid && pi.status.transaction_verified) {
      const r = await finalize(paymentId, pi.transaction.txid, req.user!.id);
      if ('error' in r) return res.status(r.status).json({ error: r.error });
      return res.json({ ok: true, resolved: 'completed' });
    }
    if (!pi.status.developer_completed && !pi.status.cancelled) await cancelPayment(paymentId);
    await db.from('payments').update({ status: 'cancelled' }).eq('pi_payment_id', paymentId).neq('status', 'completed');
    res.json({ ok: true, resolved: 'cancelled' });
  } catch (e) {
    if (e instanceof PiApiError) return res.status(502).json({ error: 'erreur_pi', code: e.code });
    console.error('payments/incomplete:', (e as Error).message);
    res.status(500).json({ error: 'erreur_serveur' });
  }
});

paymentsRouter.get('/mine', async (req, res) => {
  const { data } = await db
    .from('payments')
    .select('id, pi_payment_id, amount_pi, status, txid, created_at, completed_at, quotes(number)')
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: false });
  res.json({ payments: data ?? [] });
});
