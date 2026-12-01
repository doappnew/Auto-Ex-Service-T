import { config } from '../config.js';

const BASE = 'https://api.minepi.com/v2';

export class PiApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    where: string,
  ) {
    super(`API Pi ${where} ${status} ${code}`);
  }
}

async function call(where: string, url: string, init: RequestInit) {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* réponse non JSON */
  }
  if (!res.ok) {
    // On journalise uniquement le statut et le code d'erreur, jamais de clé ni de jeton.
    const code = data?.error ?? data?.error_message ?? 'unknown';
    console.error(`payments: ${where} ${res.status} ${code}`);
    throw new PiApiError(res.status, String(code), where);
  }
  return data;
}

const keyHeaders = () => ({
  Authorization: `Key ${config.piApiKey}`,
  'Content-Type': 'application/json',
});

export type PiUser = { uid: string; username: string };

/** Vérifie le jeton d'accès d'un utilisateur auprès de Pi (aucune clé API requise). */
export async function verifyAccessToken(accessToken: string): Promise<PiUser> {
  const data = await call('GET /me', `${BASE}/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!data?.uid || !data?.username) throw new PiApiError(502, 'invalid_me_response', 'GET /me');
  return { uid: String(data.uid), username: String(data.username) };
}

export type PiPayment = {
  identifier: string;
  user_uid: string;
  amount: number;
  memo: string;
  metadata: Record<string, unknown>;
  network?: string;
  status: {
    developer_approved: boolean;
    transaction_verified: boolean;
    developer_completed: boolean;
    cancelled: boolean;
    user_cancelled: boolean;
  };
  transaction: { txid: string; verified: boolean } | null;
};

export const getPayment = (id: string): Promise<PiPayment> =>
  call('GET /payments/{id}', `${BASE}/payments/${encodeURIComponent(id)}`, { headers: keyHeaders() });

export const approvePayment = (id: string) =>
  call('POST /approve', `${BASE}/payments/${encodeURIComponent(id)}/approve`, {
    method: 'POST',
    headers: keyHeaders(),
  });

export const completePayment = (id: string, txid: string) =>
  call('POST /complete', `${BASE}/payments/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    headers: keyHeaders(),
    body: JSON.stringify({ txid }),
  });

export const cancelPayment = (id: string) =>
  call('POST /cancel', `${BASE}/payments/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    headers: keyHeaders(),
  });
