import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { customerRouter } from './routes/customer.js';
import { invoicesRouter } from './routes/invoices.js';
import { paymentsRouter } from './routes/payments.js';
import { testnetAdminRouter, testnetRouter } from './routes/testnet.js';

const app = express();
app.set('trust proxy', 1);
// En-têtes de sécurité stricts : désactivés par défaut (le Pi Browser les gère mal), activés avec STRICT_HEADERS=1.
if (process.env.STRICT_HEADERS === '1') {
  // CSP désactivée : le Pi SDK est chargé depuis sdk.minepi.com dans le Pi Browser.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
}
app.use(cors(config.appOrigin ? { origin: config.appOrigin } : undefined));
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true, network: config.piNetwork }));
app.use('/api/auth', authRouter);
app.use('/api', catalogRouter);
app.use('/api/payments', paymentsRouter);
app.use('/api/admin', testnetAdminRouter);
app.use('/api/admin', adminRouter);
app.use('/api/invoices', invoicesRouter);
app.use('/api', testnetRouter);
app.use('/api', customerRouter);

// Frontend compilé (inclut /validation-key.txt pour la vérification du domaine Pi)
const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(here, '../../web/dist');
app.use(express.static(webDist));
app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(webDist, 'index.html')));

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('erreur non gérée:', err.message);
  res.status(500).json({ error: 'erreur_serveur' });
});

app.listen(config.port, () => console.log(`API prête sur le port ${config.port} (${config.piNetwork})`));
