import { api } from './api';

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
  let accessToken = '';
  const auth = await window.Pi.authenticate(['username', 'payments'], (payment: unknown) => {
    // Paiement interrompu retrouvé : le serveur relit l'état réel chez Pi.
    api('/payments/incomplete', { body: { payment } }).catch(() => {});
  });
  accessToken = auth.accessToken;
  return api('/auth/pi', { body: { accessToken } });
}

/** Paiement en Pi d'un devis. Le montant est celui du devis, relu côté serveur. */
export function payQuote(quote: { id: string; number: string; total_pi: number }): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!isPiBrowser()) return reject(new Error('hors_pi_browser'));
    initPi();
    window.Pi.createPayment(
      { amount: Number(quote.total_pi), memo: `Devis ${quote.number}`, metadata: { quoteId: quote.id } },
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
