import { db } from './db.js';
import { formatPi } from './money.js';
import { notifyAdmins, notifyUser } from './notify.js';
import { piClient } from './pi.js';
import type { ConfirmResult, Deps, PaymentRow, QuoteRow, RequestRow, Store } from './paymentRules.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const supabaseStore: Store = {
  async getRequest(id) {
    if (!UUID.test(id)) return null;
    const { data } = await db
      .from('service_requests')
      .select('id, status, fee_units, fee_paid, customers!inner(user_id)')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    return {
      id: data.id, status: data.status, fee_units: Number(data.fee_units), fee_paid: data.fee_paid,
      owner_user_id: (data as any).customers.user_id,
    } as RequestRow;
  },

  async getQuote(id) {
    if (!UUID.test(id)) return null;
    const { data } = await db
      .from('quotes')
      .select('id, request_id, status, total_units, paid_units, deposit_units, payment_mode, customers!inner(user_id)')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    return {
      id: data.id, request_id: data.request_id, status: data.status,
      total_units: Number(data.total_units), paid_units: Number(data.paid_units),
      deposit_units: data.deposit_units == null ? null : Number(data.deposit_units),
      payment_mode: data.payment_mode, owner_user_id: (data as any).customers.user_id,
    } as QuoteRow;
  },

  async getPayment(piId) {
    const { data } = await db
      .from('payments')
      .select('id, pi_payment_id, user_id, kind, request_id, quote_id, amount_units, status')
      .eq('pi_payment_id', piId)
      .maybeSingle();
    return data ? ({ ...data, amount_units: Number(data.amount_units) } as PaymentRow) : null;
  },

  async insertPayment(row) {
    const { error } = await db.from('payments').insert({
      pi_payment_id: row.pi_payment_id, user_id: row.user_id, kind: row.kind,
      request_id: row.request_id, quote_id: row.quote_id, amount_units: row.amount_units,
      network: row.network, status: 'created',
    });
    if (!error) return 'ok';
    if (error.code === '23505') return 'conflict'; // index uniques : doublon / paiement déjà en cours
    throw new Error(`insertPayment: ${error.message}`);
  },

  async markApproved(piId) {
    await db.from('payments').update({ status: 'approved' }).eq('pi_payment_id', piId).eq('status', 'created');
  },

  async cancelPayment(piId, userId) {
    await db
      .from('payments')
      .update({ status: 'cancelled' })
      .eq('pi_payment_id', piId)
      .eq('user_id', userId)
      .in('status', ['created', 'approved']);
  },

  async confirm(piId, txid) {
    const { data, error } = await db.rpc('confirm_payment', { p_pi_payment_id: piId, p_txid: txid });
    if (error) throw new Error(`confirm_payment: ${error.message}`);
    return data as ConfirmResult;
  },

  notify: notifyUser,
  notifyAdmins,
};

export const paymentDeps: Deps = { store: supabaseStore, pi: piClient, format: formatPi };
