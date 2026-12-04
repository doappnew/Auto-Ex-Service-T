import { api } from './api';
import { unitsToPi } from './money';

declare global {
  interface Window {
    Pi?: any;
  }
}

let initialised = false;

/** Le SDK Pi n'existe que dans le Pi Browser. */
export const isPiBrowser = () => typeof window !== 'undefined' && !!window.Pi;

function initPi() {
  if (initialised) return;
  window.Pi.init({ version: '2.0' });
  initialised = true;
}

// Paiement interrompu retrouvé par le SDK : on le mémorise, puis on le transmet au serveur
// une fois la session ouverte (/auth/pi terminé). Le serveur relit l'état réel chez Pi.
let pendingIncomplete: { identifier?: string } | null = null;
const onIncompletePaymentFound = (payment: { identifier?: string }) => {
  pendingIncomplete = payment;
};

/** À appeler quand la session est établie (jeton enregistré) : résout le paiement interrompu mémorisé. */
export async function resumeIncomplete(): Promise<void> {
  const payment = pendingIncomplete;
  if (!payment?.identifier) return;
  pendingIncomplete = null;
  await api('/payments/incomplete', { body: { payment } }).catch(() => {});
}

/** Connexion : droit « username » seulement. Seul le jeton d'accès est envoyé au serveur, qui le vérifie auprès de Pi. */
export async function piLogin(): Promise<{ token: string; user: { id: string; pi_username: string; role: string } }> {
  if (!isPiBrowser()) throw new Error('hors_pi_browser');
  initPi();
  const auth = await window.Pi.authenticate(['username'], onIncompletePaymentFound);
  return api('/auth/pi', { body: { accessToken: auth.accessToken } });
}

/** Droit « payments » demandé uniquement au moment de payer. */
async function ensurePaymentsScope(): Promise<void> {
  await window.Pi.authenticate(['username', 'payments'], onIncompletePaymentFound);
  await resumeIncomplete(); // la session existe déjà : on règle tout de suite un éventuel paiement interrompu
}

export type PayTarget =
  | { kind: 'quote_fee'; requestId: string; amountUnits: number; memo: string }
  | { kind: 'service'; quoteId: string; amountUnits: number; memo: string };

/**
 * Test de réception : demande en plus le droit « wallet_address », UNIQUEMENT au clic sur le bouton.
 * La connexion normale reste ['username'].
 */
export async function requestWalletAddress(): Promise<void> {
  if (!isPiBrowser()) throw new Error('hors_pi_browser');
  initPi();
  await window.Pi.authenticate(['username', 'payments', 'wallet_address'], onIncompletePaymentFound);
  await resumeIncomplete();
}

/**
 * Paiement en Pi. Le montant affiché vient du serveur, mais c'est le serveur qui
 * recalcule et refuse tout montant différent avant d'approuver.
 */
export async function pay(t: PayTarget): Promise<void> {
  if (!isPiBrowser()) throw new Error('hors_pi_browser');
  initPi();
  await ensurePaymentsScope();
  return new Promise((resolve, reject) => {
    const metadata = t.kind === 'quote_fee' ? { kind: t.kind, requestId: t.requestId } : { kind: t.kind, quoteId: t.quoteId };
    window.Pi.createPayment(
      { amount: unitsToPi(t.amountUnits), memo: t.memo, metadata },
      {
        onReadyForServerApproval: (paymentId: string) => {
          api('/payments/approve', { body: { paymentId } }).catch(reject);
        },
        onReadyForServerCompletion: (paymentId: string, txid: string) => {
          api('/payments/complete', { body: { paymentId, txid } })
            .then(() => resolve())
            .catch(reject);
        },
        onCancel: (paymentId: string) => {
          api('/payments/cancel', { body: { paymentId } }).catch(() => {});
          reject(new Error('annule'));
        },
        onError: (error: Error) => reject(error),
      },
    );
  });
}
