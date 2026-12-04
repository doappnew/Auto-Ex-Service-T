import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { audit, db } from '../lib/db.js';
import { PiApiError, verifyAccessToken } from '../lib/pi.js';
import { getOrCreateCustomerId, requireAuth, signSession } from '../lib/auth.js';
import { notifyTestnetOnce } from '../lib/notify.js';
import { isAvailable } from '../lib/testnetPayout.js';
import { supabasePayoutStore } from '../lib/testnetStore.js';

export const authRouter = Router();

// Seul le jeton d'accès vient du navigateur : l'identité est confirmée auprès de Pi.
authRouter.post('/pi', async (req, res) => {
  const parsed = z.object({ accessToken: z.string().min(10).max(4000) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'requete_invalide' });

  try {
    const piUser = await verifyAccessToken(parsed.data.accessToken);
    const isBootstrapAdmin = config.adminPiUsernames.includes(piUser.username.toLowerCase());

    const { data: existing } = await db.from('users').select('id, role').eq('pi_uid', piUser.uid).maybeSingle();
    let userId: string;
    if (existing) {
      userId = existing.id;
      const patch: Record<string, unknown> = {
        pi_username: piUser.username,
        last_login_at: new Date().toISOString(),
      };
      if (isBootstrapAdmin && existing.role !== 'admin') patch.role = 'admin';
      await db.from('users').update(patch).eq('id', userId);
    } else {
      const { data, error } = await db
        .from('users')
        .insert({
          pi_uid: piUser.uid,
          pi_username: piUser.username,
          role: isBootstrapAdmin ? 'admin' : 'customer',
          last_login_at: new Date().toISOString(),
        })
        .select('id')
        .single();
      if (error || !data) throw new Error('creation_utilisateur_impossible');
      userId = data.id;
    }
    await getOrCreateCustomerId(userId);
    await audit(userId, 'login', 'user', userId);
    // Notification des tests Testnet : une seule fois par compte, jamais si clos / plafond / désactivé.
    await notifyTestnetOnce(
      userId,
      await isAvailable(
        { enabled: config.testnetPayoutEnabled, hasApiKey: !!config.piApiKey, hasSeed: !!config.piWalletSeed },
        supabasePayoutStore,
      ),
    ).catch(() => {});

    const { data: user } = await db.from('users').select('id, pi_username, role').eq('id', userId).single();
    res.json({ token: signSession(userId), user });
  } catch (e) {
    if (e instanceof PiApiError) return res.status(401).json({ error: 'verification_pi_impossible' });
    console.error('auth:', (e as Error).message);
    res.status(500).json({ error: 'erreur_serveur' });
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  const { id, pi_username, role } = req.user!;
  res.json({ user: { id, pi_username, role } });
});
