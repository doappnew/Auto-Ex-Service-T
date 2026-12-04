import { db } from './db.js';
import { CLOSED_KEY, type PayoutStore } from './testnetPayout.js';

export const supabasePayoutStore: PayoutStore = {
  async isClosed() {
    const { data } = await db.from('app_settings').select('value').eq('key', CLOSED_KEY).maybeSingle();
    return data?.value === '1';
  },
  async countActive() {
    const { count } = await db.from('testnet_payouts').select('user_id', { count: 'exact', head: true }).neq('status', 'FAILED');
    return count ?? 0;
  },
  async getStatus(userId) {
    const { data } = await db.from('testnet_payouts').select('status').eq('user_id', userId).maybeSingle();
    return (data?.status as any) ?? null;
  },
  async claim(userId, units, max) {
    const { data, error } = await db.rpc('claim_testnet_payout', { p_user: userId, p_amount: units, p_max: max });
    if (error) throw new Error('claim_testnet_payout');
    return data as 'ok' | 'exists' | 'full';
  },
  async finish(userId, patch) {
    await db.from('testnet_payouts').update({
      status: patch.status,
      ...(patch.piPaymentId ? { pi_payment_id: patch.piPaymentId } : {}),
      ...(patch.txid ? { txid: patch.txid } : {}),
    }).eq('user_id', userId);
  },
};
