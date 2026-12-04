import { Asset, BASE_FEE, Horizon, Keypair, Memo, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { config } from '../config.js';
import { PiApiError } from './pi.js';
import { PI_TESTNET, type A2UPayment, type A2UPorts } from './testnetPayout.js';

const BASE = 'https://api.minepi.com/v2';
const HORIZON = 'https://api.testnet.minepi.com';

const headers = () => ({ Authorization: `Key ${config.piApiKey}`, 'Content-Type': 'application/json' });

async function call(where: string, url: string, init: RequestInit) {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non JSON */ }
  if (!res.ok) {
    const code = data?.error ?? data?.error_message ?? 'unknown';
    console.error(`testnet-payout: ${where} ${res.status} ${code}`); // statut et code seulement
    throw new PiApiError(res.status, String(code), where);
  }
  return data;
}

/** Ports réels : A2U via l'API Pi puis transaction signée avec le portefeuille de l'application. */
export const realPorts: A2UPorts = {
  async createPayment({ uid, units, memo, metadata }) {
    const d = await call('POST /payments (A2U)', `${BASE}/payments`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ payment: { amount: units / 1e7, memo, metadata, uid } }),
    });
    const to = d?.to_address ?? d?.transaction?.to_address;
    if (!d?.identifier || !to) throw new PiApiError(502, 'reponse_paiement_invalide', 'POST /payments (A2U)');
    return { identifier: String(d.identifier), network: String(d.network ?? ''), to_address: String(to), from_address: d.from_address };
  },

  async submit(p: A2UPayment, units: number) {
    const kp = Keypair.fromSecret(config.piWalletSeed); // la clé ne quitte jamais le serveur
    if (p.from_address && p.from_address !== kp.publicKey()) throw new PiApiError(500, 'portefeuille_different', 'submit');
    const server = new Horizon.Server(HORIZON);
    const account = await server.loadAccount(kp.publicKey());
    const fee = String(await server.fetchBaseFee().catch(() => Number(BASE_FEE)));
    const tx = new TransactionBuilder(account, { fee, networkPassphrase: PI_TESTNET, timebounds: await server.fetchTimebounds(180) })
      .addOperation(Operation.payment({ destination: p.to_address, asset: Asset.native(), amount: (units / 1e7).toFixed(7) }))
      .addMemo(Memo.text(p.identifier))
      .build();
    tx.sign(kp);
    try {
      const r = await server.submitTransaction(tx);
      return r.hash;
    } catch (e: any) {
      console.error(`testnet-payout: submit ${e?.response?.status ?? 'erreur'}`);
      throw new PiApiError(502, 'soumission_refusee', 'submit');
    }
  },

  async complete(id, txid) {
    await call('POST /complete (A2U)', `${BASE}/payments/${encodeURIComponent(id)}/complete`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ txid }),
    });
  },
  async cancel(id) {
    await call('POST /cancel (A2U)', `${BASE}/payments/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: headers() });
  },
};
