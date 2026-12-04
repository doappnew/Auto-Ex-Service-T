import { api } from './api';
import { unitsToPi } from './money';
import { getPreview } from './preview';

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

/** Connexion : seul le jeton d'accès est envoyé au serveur, qui le vérifie auprès de Pi. */
export async function piLogin(): Promise<{ token: string; user: { id: string; pi_username: string; role: string } }> {
  if (!isPiBrowser()) throw new Error('hors_pi_browser');
  initPi();
  const auth = await window.Pi.authenticate(['username', 'payments'], (payment: unknown) => {
    // Paiement interrompu retrouvé : le serveur relit l'état réel chez Pi.
    api('/payments/incomplete', { body: { payment } }).catch(() => {});
  });
  return api('/auth/pi', { body: { accessToken: auth.accessToken } });
}

export type PayTarget =
  | { kind: 'quote_fee'; requestId: string; amountUnits: number; memo: string }
  | { kind: 'service'; quoteId: string; amountUnits: number; memo: string };

/**
 * Test de réception : demande en plus le droit « wallet_address », UNIQUEMENT au clic sur le bouton.
 * La connexion normale reste ['username', 'payments'].
 */
export async function requestWalletAddress(): Promise<void> {
  if (getPreview()) throw new Error('Mode aperçu : le test de réception est désactivé.');
  if (!isPiBrowser()) throw new Error('hors_pi_browser');
  initPi();
  await window.Pi.authenticate(['username', 'payments', 'wallet_address'], (payment: unknown) => {
    api('/payments/incomplete', { body: { payment } }).catch(() => {});
  });
}

/**
 * Paiement en Pi. Le montant affiché vient du serveur, mais c'est le serveur qui
 * recalcule et refuse tout montant différent avant d'approuver.
 */
export function pay(t: PayTarget): Promise<void> {
  return new Promise((resolve, reject) => {
    if (getPreview()) return reject(new Error('Mode aperçu : le paiement est désactivé.'));
    if (!isPiBrowser()) return reject(new Error('hors_pi_browser'));
    initPi();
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
