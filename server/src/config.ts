import { createHmac } from 'node:crypto';
import { parsePi } from './lib/money.js';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
}

function intEnv(name: string, def: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return def;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${name} doit être un entier entre ${min} et ${max}`);
  return n;
}

const jwtSecret = (() => {
  const s = required('JWT_SECRET');
  if (s.length < 32) throw new Error('JWT_SECRET doit faire au moins 32 caractères');
  return s;
})();

export const config = {
  port: Number(process.env.PORT ?? 3000),
  piNetwork: (process.env.PI_NETWORK ?? 'testnet') as 'testnet' | 'mainnet',
  piApiKey: required('PI_API_KEY'),
  supabaseUrl: required('SUPABASE_URL'),
  supabaseServiceKey: required('SUPABASE_SERVICE_KEY'),
  jwtSecret,
  /** Secret des liens de téléchargement : dérivé de JWT_SECRET, aucune clé de plus à gérer. */
  downloadSecret: createHmac('sha256', jwtSecret).update('download-links-v1').digest('hex'),
  adminPiUsernames: (process.env.ADMIN_PI_USERNAMES ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  appOrigin: process.env.APP_ORIGIN ?? '',
  /** Frais de devis en unités entières (1 Pi = 10^7 unités). 0 = pas de frais. */
  quoteFeeUnits: parsePi(process.env.QUOTE_FEE_PI ?? '0.5'),
  /** Acompte : pourcentage entier du total du devis. */
  depositPercent: intEnv('DEPOSIT_PERCENT', 30, 1, 99),
  invoiceLinkTtlSeconds: intEnv('INVOICE_LINK_TTL_SECONDS', 120, 10, 3600),
  /** Décalage horaire des bilans (minutes par rapport à UTC) : 60 = Bénin (UTC+1). */
  reportUtcOffsetMinutes: intEnv('REPORT_UTC_OFFSET_MINUTES', 60, -720, 840),
  /** Test de réception Testnet (A2U) : désactivé tant que TESTNET_PAYOUT != '1'. */
  testnetPayoutEnabled: process.env.TESTNET_PAYOUT === '1',
  /** Portefeuille de l'application (secret S...) : variable Render uniquement, jamais journalisée. */
  piWalletSeed: process.env.PI_WALLET_SEED ?? '',
  /** Montant de l'envoi de test, fixé par le serveur : 0,1 par défaut, jamais plus de 1 Pi. */
  testnetPayoutUnits: Math.min(parsePi(process.env.TESTNET_PAYOUT_AMOUNT ?? '0.1'), parsePi('1')),
  testnetMaxPioneers: 5,
};
