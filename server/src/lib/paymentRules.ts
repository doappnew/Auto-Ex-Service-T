/**
 * Règles de paiement — indépendantes de la base et de l'API Pi (injectées),
 * afin de pouvoir tester les scénarios de fraude sans rien payer pour de vrai.
 * Les montants sont des entiers (voir money.ts).
 */
import { piToUnits } from './money.js';

export class RuleError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export type PiPaymentDTO = {
  identifier: string;
  user_uid: string;
  amount: number;
  memo?: string;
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

export interface PiClient {
  getPayment(id: string): Promise<PiPaymentDTO>;
  approve(id: string): Promise<unknown>;
  complete(id: string, txid: string): Promise<PiPaymentDTO>;
  cancel(id: string): Promise<unknown>;
}

export type Kind = 'quote_fee' | 'service';
export type RequestRow = { id: string; owner_user_id: string; status: string; fee_units: number; fee_paid: boolean };
export type QuoteRow = {
  id: string;
  request_id: string;
  owner_user_id: string;
  status: string;
  total_units: number;
  paid_units: number;
  deposit_units: number | null;
  payment_mode: 'deposit' | 'full' | null;
};
export type PaymentRow = {
  id: string;
  pi_payment_id: string;
  user_id: string;
  kind: Kind;
  request_id: string | null;
  quote_id: string | null;
  amount_units: number;
  status: 'created' | 'approved' | 'completed' | 'cancelled' | 'failed';
};
export type ConfirmResult = {
  already: boolean;
  kind: Kind;
  user_id: string;
  request_id: string | null;
  quote_id?: string | null;
  amount_units: number;
  paid_units?: number;
  total_units?: number;
  invoice_id?: string | null;
};

export interface Store {
  getRequest(id: string): Promise<RequestRow | null>;
  getQuote(id: string): Promise<QuoteRow | null>;
  getPayment(piPaymentId: string): Promise<PaymentRow | null>;
  insertPayment(row: Omit<PaymentRow, 'id' | 'status'> & { network: string | null }): Promise<'ok' | 'conflict'>;
  markApproved(piPaymentId: string): Promise<void>;
  cancelPayment(piPaymentId: string, userId: string): Promise<void>;
  /** Atomique et idempotent : un second appel renvoie already = true sans rien modifier. */
  confirm(piPaymentId: string, txid: string): Promise<ConfirmResult>;
  notify(userId: string, title: string, body?: string): Promise<void>;
  notifyAdmins(title: string, body?: string): Promise<void>;
}

export type Deps = { store: Store; pi: PiClient; format: (units: number) => string };
export type Actor = { id: string; pi_uid: string };

/** Montant exigible pour un paiement de prestation, calculé UNIQUEMENT à partir du devis en base. */
export function serviceAmountDue(q: QuoteRow): number {
  if (q.status === 'paid') throw new RuleError(409, 'deja_paye');
  if (q.status !== 'accepted' && q.status !== 'partially_paid') throw new RuleError(409, 'devis_non_accepte');
  const remaining = q.total_units - q.paid_units;
  if (remaining <= 0) throw new RuleError(409, 'deja_paye');
  if (q.paid_units === 0 && q.payment_mode === 'deposit' && q.deposit_units) {
    return Math.min(q.deposit_units, remaining);
  }
  return remaining; // paiement total, ou solde après acompte
}

function unitsOf(p: PiPaymentDTO): number {
  try {
    return piToUnits(p.amount);
  } catch {
    throw new RuleError(409, 'montant_incorrect');
  }
}

// ───── Étape 1 : approbation ─────
export async function approve(deps: Deps, actor: Actor, paymentId: string): Promise<void> {
  const { store, pi } = deps;
  const p = await pi.getPayment(paymentId);
  if (p.user_uid !== actor.pi_uid) throw new RuleError(403, 'paiement_non_autorise');

  const kind = p.metadata?.kind;
  let expected: number;
  let requestId: string | null = null;
  let quoteId: string | null = null;

  if (kind === 'quote_fee') {
    requestId = String(p.metadata.requestId ?? '');
    const r = await store.getRequest(requestId);
    if (!r || r.owner_user_id !== actor.id) throw new RuleError(404, 'demande_introuvable');
    if (r.fee_paid || r.status !== 'awaiting_payment') throw new RuleError(409, 'frais_deja_payes');
    if (r.fee_units <= 0) throw new RuleError(409, 'aucun_frais');
    expected = r.fee_units;
  } else if (kind === 'service') {
    quoteId = String(p.metadata.quoteId ?? '');
    const q = await store.getQuote(quoteId);
    if (!q || q.owner_user_id !== actor.id) throw new RuleError(404, 'devis_introuvable');
    expected = serviceAmountDue(q);
  } else {
    throw new RuleError(400, 'type_paiement_inconnu');
  }

  if (unitsOf(p) !== expected) throw new RuleError(409, 'montant_incorrect');

  const existing = await store.getPayment(paymentId);
  if (existing) {
    const same =
      existing.user_id === actor.id &&
      existing.kind === kind &&
      existing.request_id === requestId &&
      existing.quote_id === quoteId &&
      existing.amount_units === expected;
    if (!same) throw new RuleError(403, 'paiement_non_autorise');
    if (existing.status === 'completed') throw new RuleError(409, 'deja_paye');
    if (existing.status !== 'created' && existing.status !== 'approved') throw new RuleError(409, 'paiement_clos');
  } else {
    const res = await store.insertPayment({
      pi_payment_id: paymentId,
      user_id: actor.id,
      kind: kind as Kind,
      request_id: requestId,
      quote_id: quoteId,
      amount_units: expected,
      network: p.network ?? null,
    });
    if (res === 'conflict') throw new RuleError(409, 'paiement_deja_en_cours');
  }

  try {
    await pi.approve(paymentId);
  } catch (e) {
    await store.cancelPayment(paymentId, actor.id); // libère le devis/la demande pour un nouvel essai
    throw e;
  }
  await store.markApproved(paymentId);
}

// ───── Étape 3 : finalisation (idempotente) ─────
export async function complete(deps: Deps, actor: Actor | null, paymentId: string, txid: string): Promise<ConfirmResult> {
  const { store, pi } = deps;
  const row = await store.getPayment(paymentId);
  if (!row) throw new RuleError(404, 'paiement_inconnu');
  if (actor && row.user_id !== actor.id) throw new RuleError(403, 'paiement_non_autorise');

  if (row.status === 'completed') {
    return store.confirm(paymentId, txid); // renvoie already = true, ne crée rien
  }
  if (row.status !== 'approved') throw new RuleError(409, 'paiement_non_approuve');

  const p = await pi.getPayment(paymentId);
  if (actor && p.user_uid !== actor.pi_uid) throw new RuleError(403, 'paiement_non_autorise');
  if (unitsOf(p) !== row.amount_units) throw new RuleError(409, 'montant_incorrect');
  if (p.transaction?.txid && p.transaction.txid !== txid) throw new RuleError(409, 'txid_incorrect');

  // Le paiement n'est confirmé qu'après vérification par le fournisseur.
  if (!p.status.developer_completed) {
    const done = await pi.complete(paymentId, txid);
    if (!done?.status?.developer_completed) throw new RuleError(502, 'paiement_non_verifie');
  } else if (!p.transaction?.verified) {
    throw new RuleError(409, 'paiement_non_verifie');
  }

  const res = await store.confirm(paymentId, txid);
  if (!res.already) await notifyConfirmed(deps, res);
  return res;
}

async function notifyConfirmed(deps: Deps, r: ConfirmResult) {
  const { store, format } = deps;
  if (r.kind === 'quote_fee') {
    await store.notify(r.user_id, 'Demande reçue', 'Frais de devis payés. Nous préparons votre devis.');
    await store.notifyAdmins('Nouvelle demande', 'Une demande de devis est prête à être traitée.');
  } else {
    const rest = (r.total_units ?? 0) - (r.paid_units ?? 0);
    await store.notify(
      r.user_id,
      'Paiement confirmé',
      rest > 0 ? `${format(r.amount_units)} reçus. Solde restant : ${format(rest)}.` : `${format(r.amount_units)} reçus. Devis entièrement payé.`,
    );
    await store.notify(r.user_id, 'Facture disponible', 'Votre facture est téléchargeable depuis le suivi de votre demande.');
    await store.notifyAdmins('Paiement confirmé', `${format(r.amount_units)} reçus.`);
  }
}

// ───── Paiement resté incomplet, repris à la connexion ─────
export async function resolveIncomplete(deps: Deps, actor: Actor, paymentId: string): Promise<'completed' | 'cancelled'> {
  const { store, pi } = deps;
  const p = await pi.getPayment(paymentId);
  if (p.user_uid !== actor.pi_uid) throw new RuleError(403, 'paiement_non_autorise');
  const row = await store.getPayment(paymentId);
  if (row && row.user_id !== actor.id) throw new RuleError(403, 'paiement_non_autorise');
  if (row?.status === 'completed') return 'completed';

  if (row && p.transaction?.txid) {
    await complete(deps, actor, paymentId, p.transaction.txid);
    return 'completed';
  }
  if (!p.status.cancelled && !p.status.developer_completed) await pi.cancel(paymentId);
  if (row) await store.cancelPayment(paymentId, actor.id);
  return 'cancelled';
}
