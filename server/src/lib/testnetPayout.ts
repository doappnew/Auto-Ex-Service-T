import { formatPi } from './money.js';

export const MAX_PIONEERS = 5;
export const CLOSED_KEY = 'testnet_tests_closed';
export const PI_TESTNET = 'Pi Testnet';

export type PayoutStatus = 'PENDING' | 'COMPLETED' | 'FAILED';
export type ClaimResult = 'ok' | 'exists' | 'full';

/** Accès aux données (Supabase en production, mémoire dans les tests). */
export interface PayoutStore {
  isClosed(): Promise<boolean>;
  countActive(): Promise<number>;
  getStatus(userId: string): Promise<PayoutStatus | null>;
  claim(userId: string, units: number, max: number): Promise<ClaimResult>;
  finish(userId: string, patch: { status: PayoutStatus; piPaymentId?: string; txid?: string }): Promise<void>;
}

export type A2UPayment = { identifier: string; network: string; to_address: string; from_address?: string };

/** API de paiement Pi (A2U) et blockchain : injectées pour pouvoir tester sans réseau. */
export interface A2UPorts {
  createPayment(p: { uid: string; units: number; memo: string; metadata: Record<string, unknown> }): Promise<A2UPayment>;
  submit(p: A2UPayment, units: number): Promise<string>; // signe avec le portefeuille de l'app, renvoie le txid
  complete(paymentId: string, txid: string): Promise<void>;
  cancel(paymentId: string): Promise<void>;
}

export type Gate = { enabled: boolean; hasApiKey: boolean; hasSeed: boolean };

export class PayoutError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

/** Le test est-il proposé ? (affichage et route partagent cette règle) */
export async function isAvailable(gate: Gate, store: PayoutStore) {
  if (!gate.enabled || !gate.hasApiKey || !gate.hasSeed) return false;
  if (await store.isClosed()) return false;
  return (await store.countActive()) < MAX_PIONEERS;
}

export async function runTestnetPayout(
  input: { userId: string; piUid: string; units: number },
  gate: Gate,
  store: PayoutStore,
  ports: A2UPorts,
): Promise<{ txid: string; amount: string }> {
  if (!gate.enabled || !gate.hasApiKey || !gate.hasSeed || (await store.isClosed())) throw new PayoutError(404, 'indisponible');
  // Plafond de montant : le serveur décide, jamais le navigateur.
  if (!Number.isInteger(input.units) || input.units <= 0 || input.units > 10_000_000) throw new PayoutError(500, 'montant_invalide');

  // 1) Réservation AVANT tout appel à Pi : bloque le double envoi et le dépassement du plafond.
  const claim = await store.claim(input.userId, input.units, MAX_PIONEERS);
  if (claim === 'exists') throw new PayoutError(409, 'deja_recu');
  if (claim === 'full') throw new PayoutError(403, 'plafond_atteint');

  let paymentId: string | undefined;
  try {
    const p = await ports.createPayment({
      uid: input.piUid,
      units: input.units,
      memo: 'Envoi de test Testnet',
      metadata: { kind: 'testnet_payout' },
    });
    paymentId = p.identifier;
    if (p.network !== PI_TESTNET) throw new PayoutError(500, 'reseau_non_testnet');
    const txid = await ports.submit(p, input.units);
    await ports.complete(p.identifier, txid);
    await store.finish(input.userId, { status: 'COMPLETED', piPaymentId: p.identifier, txid });
    return { txid, amount: formatPi(input.units) };
  } catch (e) {
    // Tout échec après la création du paiement chez Pi : on l'annule chez Pi, puis on marque FAILED.
    if (paymentId) await ports.cancel(paymentId).catch(() => {});
    await store.finish(input.userId, { status: 'FAILED', piPaymentId: paymentId }).catch(() => {});
    if (e instanceof PayoutError) throw e;
    throw new PayoutError(502, 'envoi_impossible'); // aucun détail interne dans la réponse
  }
}
