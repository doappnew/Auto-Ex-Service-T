import { createHmac, timingSafeEqual } from 'node:crypto';

const sign = (secret: string, payload: string) =>
  createHmac('sha256', secret).update(`invoice-download:${payload}`).digest('hex');

/** Jeton temporaire lié à UNE facture : `<factureId>.<expiration>.<signature>` */
export function signInvoiceLink(secret: string, invoiceId: string, ttlSeconds: number, nowMs = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${invoiceId}.${exp}`;
  return `${payload}.${sign(secret, payload)}`;
}

/** Retourne l'identifiant de facture si le jeton est valide et non expiré, sinon null. */
export function verifyInvoiceLink(secret: string, token: string, nowMs = Date.now()): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [invoiceId, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isInteger(exp) || exp * 1000 < nowMs) return null;
  const expected = Buffer.from(sign(secret, `${invoiceId}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return invoiceId;
}

export type DocKind = 'invoice' | 'quote' | 'receipt' | 'report';

/** Jeton temporaire pour un document : le sujet est `<type>:<id>` (une facture seule reste `<id>`). */
export const signDocLink = (secret: string, kind: DocKind, id: string, ttlSeconds: number, nowMs = Date.now()) =>
  signInvoiceLink(secret, kind === 'invoice' ? id : `${kind}:${id}`, ttlSeconds, nowMs);

export function verifyDocLink(secret: string, token: string, nowMs = Date.now()): { kind: DocKind; id: string } | null {
  const subject = verifyInvoiceLink(secret, token, nowMs);
  if (!subject) return null;
  const i = subject.indexOf(':');
  if (i < 0) return { kind: 'invoice', id: subject };
  const kind = subject.slice(0, i);
  if (kind !== 'quote' && kind !== 'receipt' && kind !== 'report') return null;
  return { kind, id: subject.slice(i + 1) };
}
