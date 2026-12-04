import type {
  ConfirmResult, Deps, PaymentRow, PiClient, PiPaymentDTO, QuoteRow, RequestRow, Store,
} from '../lib/paymentRules.js';
import { formatPi } from '../lib/money.js';

/** Base en mémoire qui reproduit les règles SQL (index uniques + confirm_payment). */
export class MemoryStore implements Store {
  requests = new Map<string, RequestRow>();
  quotes = new Map<string, QuoteRow>();
  payments: PaymentRow[] = [];
  notifications: { userId: string; title: string }[] = [];
  adminNotifications: string[] = [];
  invoices = new Set<string>();
  private n = 0;

  async getRequest(id: string) { return this.requests.get(id) ?? null; }
  async getQuote(id: string) { return this.quotes.get(id) ?? null; }
  async getPayment(piId: string) { return this.payments.find((p) => p.pi_payment_id === piId) ?? null; }

  async insertPayment(row: Omit<PaymentRow, 'id' | 'status'> & { network: string | null }) {
    if (this.payments.some((p) => p.pi_payment_id === row.pi_payment_id)) return 'conflict' as const;
    const live = (s: string) => ['created', 'approved', 'completed'].includes(s);
    if (row.kind === 'quote_fee' && this.payments.some((p) => p.kind === 'quote_fee' && p.request_id === row.request_id && live(p.status)))
      return 'conflict' as const;
    if (row.kind === 'service' && this.payments.some((p) => p.kind === 'service' && p.quote_id === row.quote_id && ['created', 'approved'].includes(p.status)))
      return 'conflict' as const;
    this.payments.push({ ...row, id: `pay-${++this.n}`, status: 'created' });
    return 'ok' as const;
  }
  async markApproved(piId: string) {
    const p = this.payments.find((x) => x.pi_payment_id === piId);
    if (p && p.status === 'created') p.status = 'approved';
  }
  async cancelPayment(piId: string, userId: string) {
    const p = this.payments.find((x) => x.pi_payment_id === piId && x.user_id === userId);
    if (p && (p.status === 'created' || p.status === 'approved')) p.status = 'cancelled';
  }

  async confirm(piId: string, _txid: string): Promise<ConfirmResult> {
    const p = this.payments.find((x) => x.pi_payment_id === piId);
    if (!p) throw new Error('payment_not_found');
    if (p.status === 'completed')
      return { already: true, kind: p.kind, user_id: p.user_id, request_id: p.request_id, quote_id: p.quote_id, amount_units: p.amount_units };
    if (p.status !== 'approved') throw new Error('payment_not_approved');
    p.status = 'completed';
    if (p.kind === 'quote_fee') {
      const r = this.requests.get(p.request_id!)!;
      if (r.status === 'awaiting_payment') { r.fee_paid = true; r.status = 'new'; }
      return { already: false, kind: p.kind, user_id: p.user_id, request_id: p.request_id, amount_units: p.amount_units };
    }
    const q = this.quotes.get(p.quote_id!)!;
    const newPaid = q.paid_units + p.amount_units;
    if (newPaid > q.total_units) throw new Error('quotes_paid_le_total'); // contrainte SQL
    q.paid_units = newPaid;
    q.status = newPaid >= q.total_units ? 'paid' : 'partially_paid';
    this.invoices.add(q.id);
    return {
      already: false, kind: p.kind, user_id: p.user_id, request_id: q.request_id, quote_id: q.id,
      amount_units: p.amount_units, paid_units: newPaid, total_units: q.total_units, invoice_id: q.id,
    };
  }
  async notify(userId: string, title: string) { this.notifications.push({ userId, title }); }
  async notifyAdmins(title: string) { this.adminNotifications.push(title); }
}

/** Faux fournisseur de paiement : on contrôle ce qu'il répond. */
export class FakePi implements PiClient {
  payments = new Map<string, PiPaymentDTO>();
  approveCalls: string[] = [];
  completeCalls: string[] = [];
  failApprove = false;
  /** Ce que renvoie /complete : true = vérifié par le fournisseur, false = non vérifié, 'throw' = erreur */
  completeBehaviour: true | false | 'throw' = true;

  add(id: string, uid: string, amount: number, metadata: Record<string, unknown>, extra: Partial<PiPaymentDTO> = {}) {
    this.payments.set(id, {
      identifier: id, user_uid: uid, amount, metadata,
      status: { developer_approved: false, transaction_verified: false, developer_completed: false, cancelled: false, user_cancelled: false },
      transaction: null, ...extra,
    });
  }
  async getPayment(id: string) {
    const p = this.payments.get(id);
    if (!p) throw new Error('payment_not_found');
    return structuredClone(p);
  }
  async approve(id: string) {
    this.approveCalls.push(id);
    if (this.failApprove) throw new Error('pi_down');
  }
  async complete(id: string, _txid: string) {
    this.completeCalls.push(id);
    if (this.completeBehaviour === 'throw') throw new Error('pi_rejected');
    const p = this.payments.get(id)!;
    p.status.developer_completed = this.completeBehaviour;
    return structuredClone(p);
  }
  async cancel(id: string) { const p = this.payments.get(id); if (p) p.status.cancelled = true; }
}

export function setup() {
  const store = new MemoryStore();
  const pi = new FakePi();
  const deps: Deps = { store, pi, format: formatPi };
  const alice = { id: 'u-alice', pi_uid: 'pi-alice' };
  const bob = { id: 'u-bob', pi_uid: 'pi-bob' };
  store.requests.set('req-alice', { id: 'req-alice', owner_user_id: alice.id, status: 'awaiting_payment', fee_units: 5_000_000, fee_paid: false });
  store.requests.set('req-bob', { id: 'req-bob', owner_user_id: bob.id, status: 'awaiting_payment', fee_units: 5_000_000, fee_paid: false });
  return { store, pi, deps, alice, bob };
}

export const quote = (over: Partial<QuoteRow> = {}): QuoteRow => ({
  id: 'q1', request_id: 'req-alice', owner_user_id: 'u-alice', status: 'accepted',
  total_units: 100_000_000, paid_units: 0, deposit_units: 30_000_000, payment_mode: 'deposit', ...over,
});
