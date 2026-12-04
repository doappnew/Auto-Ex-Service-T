import { Router, type Response } from 'express';
import { z } from 'zod';
import { audit, db } from '../lib/db.js';
import { requireAuth } from '../lib/auth.js';
import { PiApiError } from '../lib/pi.js';
import { approve, complete, resolveIncomplete, RuleError } from '../lib/paymentRules.js';
import { paymentDeps } from '../lib/stores.js';

export const paymentsRouter = Router();
paymentsRouter.use(requireAuth);

const idSchema = z.object({ paymentId: z.string().min(5).max(200) });

async function run(res: Response, fn: () => Promise<unknown>) {
  try {
    res.json(await fn());
  } catch (e) {
    if (e instanceof z.ZodError) return res.status(400).json({ error: 'requete_invalide' });
    if (e instanceof RuleError) return res.status(e.status).json({ error: e.code });
    if (e instanceof PiApiError) return res.status(502).json({ error: 'erreur_pi', code: e.code });
    console.error('payments:', (e as Error).message);
    res.status(500).json({ error: 'erreur_serveur' });
  }
}

// Étape 1 — approbation : le montant exigé est recalculé ici à partir de la base.
paymentsRouter.post('/approve', (req, res) =>
  run(res, async () => {
    const { paymentId } = idSchema.parse(req.body);
    await approve(paymentDeps, req.user!, paymentId);
    await audit(req.user!.id, 'payment.approve', 'payment', paymentId);
    return { ok: true };
  }),
);

// Étape 3 — finalisation : vérifiée auprès de Pi puis confirmée en une opération atomique.
paymentsRouter.post('/complete', (req, res) =>
  run(res, async () => {
    const { paymentId, txid } = idSchema.extend({ txid: z.string().min(5).max(200) }).parse(req.body);
    const r = await complete(paymentDeps, req.user!, paymentId, txid);
    if (!r.already) await audit(req.user!.id, 'payment.complete', 'payment', paymentId, { txid });
    return { ok: true, already: r.already, kind: r.kind };
  }),
);

paymentsRouter.post('/cancel', (req, res) =>
  run(res, async () => {
    const { paymentId } = idSchema.parse(req.body);
    await paymentDeps.store.cancelPayment(paymentId, req.user!.id);
    return { ok: true };
  }),
);

// Paiement resté incomplet, retrouvé à la connexion : l'état réel est relu chez Pi.
paymentsRouter.post('/incomplete', (req, res) =>
  run(res, async () => {
    const { payment } = z.object({ payment: z.object({ identifier: z.string().min(5) }).passthrough() }).parse(req.body);
    return { ok: true, resolved: await resolveIncomplete(paymentDeps, req.user!, payment.identifier) };
  }),
);

paymentsRouter.get('/mine', async (req, res) => {
  const { data } = await db
    .from('payments')
    .select('id, kind, amount_units, status, txid, created_at, completed_at')
    .eq('user_id', req.user!.id)
    .order('created_at', { ascending: false });
  res.json({ payments: data ?? [] });
});
