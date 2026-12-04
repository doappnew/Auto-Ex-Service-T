import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config.js';
import { audit, db } from '../lib/db.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { realPorts } from '../lib/a2uPi.js';
import { CLOSED_KEY, PayoutError, isAvailable, runTestnetPayout, type Gate } from '../lib/testnetPayout.js';
import { supabasePayoutStore as store } from '../lib/testnetStore.js';
import { notifyUser } from '../lib/notify.js';

export const testnetRouter = Router();
testnetRouter.use(requireAuth);

const gate = (): Gate => ({
  enabled: config.testnetPayoutEnabled,
  hasApiKey: !!config.piApiKey,
  hasSeed: !!config.piWalletSeed,
});

// État pour piloter l'affichage : { available, received, closed }
testnetRouter.get('/testnet-status', async (req, res) => {
  const [closed, status] = await Promise.all([store.isClosed(), store.getStatus(req.user!.id)]);
  const received = status === 'COMPLETED';
  const pending = status === 'PENDING';
  const available = !received && !pending && (await isAvailable(gate(), store));
  res.json({ available, received, closed });
});

// 5 requêtes par heure et par compte
const limiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user!.id,
  validate: { keyGeneratorIpFallback: false },
  handler: (_req, res) => res.status(429).json({ error: 'trop_de_requetes' }),
});

testnetRouter.post('/testnet-payout', limiter, async (req, res) => {
  try {
    const out = await runTestnetPayout(
      { userId: req.user!.id, piUid: req.user!.pi_uid, units: config.testnetPayoutUnits },
      gate(), store, realPorts,
    );
    await audit(req.user!.id, 'testnet_payout', 'user', req.user!.id, { amount: out.amount });
    await notifyUser(req.user!.id, 'Envoi de test reçu', `Vous avez reçu ${out.amount} Pi sur Pi Testnet. Aucun Pi réel n'est utilisé.`);
    res.json({ ok: true, amount: out.amount });
  } catch (e) {
    if (e instanceof PayoutError) {
      const message =
        e.code === 'plafond_atteint' ? 'Le nombre maximal de pionniers du test est atteint.'
        : e.code === 'indisponible' ? 'Indisponible'
        : e.code === 'deja_recu' ? 'Envoi de test déjà reçu.'
        : 'Envoi impossible pour le moment.';
      return res.status(e.status).json({ error: e.code, message });
    }
    console.error('testnet-payout: erreur inattendue');
    res.status(500).json({ error: 'erreur_serveur' });
  }
});

// ───── Administration des tests ─────
export const testnetAdminRouter = Router();
testnetAdminRouter.use(requireAuth, requireRole('admin'));

testnetAdminRouter.get('/tests', async (_req, res) => {
  const [{ data: payouts }, { count: paid }, closed] = await Promise.all([
    db.from('testnet_payouts').select('status, created_at, users(pi_username)').order('created_at'),
    db.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
    store.isClosed(),
  ]);
  const list = (payouts ?? []).map((p: any) => ({
    username: p.users?.pi_username ?? '—', status: p.status, created_at: p.created_at,
  }));
  res.json({
    served: list.filter((p) => p.status !== 'FAILED').length,
    max: 5, closed, enabled: config.testnetPayoutEnabled,
    paymentsOk: paid ?? 0, payouts: list,
  });
});

testnetAdminRouter.post('/tests/close', async (req, res) => {
  await db.from('app_settings').upsert({ key: CLOSED_KEY, value: '1', updated_at: new Date().toISOString() });
  await audit(req.user!.id, 'testnet_close', 'app_settings', CLOSED_KEY);
  res.json({ ok: true });
});
