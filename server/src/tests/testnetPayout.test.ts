import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_PIONEERS, PayoutError, isAvailable, runTestnetPayout,
  type A2UPorts, type ClaimResult, type Gate, type PayoutStatus, type PayoutStore,
} from '../lib/testnetPayout.js';

class MemPayouts implements PayoutStore {
  rows = new Map<string, { status: PayoutStatus; piPaymentId?: string; txid?: string; units: number }>();
  closed = false;
  async isClosed() { return this.closed; }
  async countActive() { return [...this.rows.values()].filter((r) => r.status !== 'FAILED').length; }
  async getStatus(u: string) { return this.rows.get(u)?.status ?? null; }
  async claim(u: string, units: number, max: number): Promise<ClaimResult> {
    const ex = this.rows.get(u);
    if (ex && ex.status !== 'FAILED') return 'exists';
    const others = [...this.rows.entries()].filter(([k, r]) => k !== u && r.status !== 'FAILED').length;
    if (others >= max) return 'full';
    this.rows.set(u, { status: 'PENDING', units });
    return 'ok';
  }
  async finish(u: string, patch: { status: PayoutStatus; piPaymentId?: string; txid?: string }) {
    const r = this.rows.get(u); if (r) Object.assign(r, patch);
  }
}

const on: Gate = { enabled: true, hasApiKey: true, hasSeed: true };
const ports = (over: Partial<A2UPorts> = {}): A2UPorts & { calls: string[] } => {
  const calls: string[] = [];
  return {
    calls,
    createPayment: async (p) => { calls.push(`create:${p.units}`); return { identifier: `pay-${p.uid}`, network: 'Pi Testnet', to_address: 'GX' }; },
    submit: async () => { calls.push('submit'); return 'tx123'; },
    complete: async () => { calls.push('complete'); },
    cancel: async () => { calls.push('cancel'); },
    ...over,
  };
};
const go = (s: MemPayouts, n: number, g: Gate = on, p: A2UPorts = ports(), units = 1_000_000) =>
  runTestnetPayout({ userId: `u${n}`, piUid: `p${n}`, units }, g, s, p);
const fails = async (fn: () => Promise<unknown>, status: number) =>
  assert.rejects(fn, (e: unknown) => e instanceof PayoutError && e.status === status);

test('plafond de 5 pionniers : le 6e est refusé (403) et Pi n\'est pas appelé', async () => {
  const s = new MemPayouts();
  for (let i = 1; i <= MAX_PIONEERS; i++) await go(s, i);
  const p = ports();
  await fails(() => go(s, 6, on, p), 403);
  assert.deepEqual(p.calls, []);
  assert.equal(await s.countActive(), 5);
});

test('un seul envoi par compte (409) ; deux requêtes simultanées : un seul appel à Pi', async () => {
  const s = new MemPayouts();
  const p = ports();
  const [a, b] = await Promise.allSettled([go(s, 1, on, p), go(s, 1, on, p)]);
  assert.equal([a, b].filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(p.calls.filter((c) => c.startsWith('create')).length, 1);
  await fails(() => go(s, 1), 409);
});

test('un envoi échoué libère la place et permet un nouvel essai', async () => {
  const s = new MemPayouts();
  await fails(() => go(s, 1, on, ports({ submit: async () => { throw new Error('boom secret'); } })), 502);
  assert.equal(s.rows.get('u1')?.status, 'FAILED');
  assert.equal(await s.countActive(), 0);
  await go(s, 1);
  assert.equal(s.rows.get('u1')?.status, 'COMPLETED');
  assert.equal(s.rows.get('u1')?.txid, 'tx123');
});

test('route fermée sans configuration (désactivé, sans clé API, sans portefeuille)', async () => {
  for (const g of [{ ...on, enabled: false }, { ...on, hasApiKey: false }, { ...on, hasSeed: false }]) {
    const s = new MemPayouts();
    const p = ports();
    await fails(() => go(s, 1, g, p), 404);
    assert.deepEqual(p.calls, []);
    assert.equal(s.rows.size, 0);
    assert.equal(await isAvailable(g, s), false);
  }
});

test('route fermée après clôture par l\'administrateur', async () => {
  const s = new MemPayouts();
  s.closed = true;
  await fails(() => go(s, 1), 404);
  assert.equal(await isAvailable(on, s), false);
});

test('après réception, le bouton est masqué (statut COMPLETED, plus de place pour ce compte)', async () => {
  const s = new MemPayouts();
  assert.equal(await isAvailable(on, s), true);
  await go(s, 1);
  assert.equal(await s.getStatus('u1'), 'COMPLETED'); // le serveur répond received=true, available=false
  await fails(() => go(s, 1), 409);
});

test('le bouton disparaît pour tous quand les 5 pionniers sont servis', async () => {
  const s = new MemPayouts();
  for (let i = 1; i <= 5; i++) await go(s, i);
  assert.equal(await isAvailable(on, s), false);
});

test('plafond de montant : jamais plus de 1 Pi, refus avant tout appel à Pi', async () => {
  const s = new MemPayouts();
  const p = ports();
  await assert.rejects(() => go(s, 1, on, p, 10_000_001), (e: unknown) => e instanceof PayoutError);
  await assert.rejects(() => go(s, 2, on, p, 0), (e: unknown) => e instanceof PayoutError);
  assert.deepEqual(p.calls, []);
  await go(s, 3, on, p, 10_000_000); // 1 Pi exactement : accepté
});

test('réseau autre que Pi Testnet : paiement annulé, aucune transaction', async () => {
  const s = new MemPayouts();
  const p = ports({ createPayment: async () => ({ identifier: 'x', network: 'Pi Network', to_address: 'GX' }) });
  const calls: string[] = [];
  const wrapped = { ...p, cancel: async () => { calls.push('cancel'); }, submit: async () => { calls.push('submit'); return 't'; } };
  await fails(() => go(s, 1, on, wrapped), 500);
  assert.deepEqual(calls, ['cancel']);
  assert.equal(s.rows.get('u1')?.status, 'FAILED');
});

test('l\'erreur renvoyée ne contient aucun détail interne', async () => {
  const s = new MemPayouts();
  await assert.rejects(
    () => go(s, 1, on, ports({ createPayment: async () => { throw new Error('SSECRETSEED api-key'); } })),
    (e: unknown) => e instanceof PayoutError && !String(e.message).includes('SECRET'),
  );
});

test('échec après création du paiement chez Pi : annulation chez Pi dans tous les cas, puis FAILED', async () => {
  const cases: [string, Partial<A2UPorts>][] = [
    ['soumission', { submit: async () => { throw new Error('refus'); } }],
    ['finalisation', { complete: async () => { throw new Error('refus'); } }],
  ];
  for (const [name, over] of cases) {
    const s = new MemPayouts();
    const p = ports(over);
    await assert.rejects(() => go(s, 1, on, p), (e: unknown) => e instanceof PayoutError, name);
    assert.ok(p.calls.length > 0);
    const cancelled: string[] = [];
    const s2 = new MemPayouts();
    await assert.rejects(() => go(s2, 1, on, { ...ports(over), cancel: async (id) => { cancelled.push(id); } }));
    assert.deepEqual(cancelled, ['pay-p1'], name);
    assert.equal(s2.rows.get('u1')?.status, 'FAILED', name);
  }
});

test('échec de la création du paiement : rien à annuler chez Pi, statut FAILED', async () => {
  const s = new MemPayouts();
  const cancelled: string[] = [];
  const p = { ...ports({ createPayment: async () => { throw new Error('refus'); } }), cancel: async (id: string) => { cancelled.push(id); } };
  await fails(() => go(s, 1, on, p), 502);
  assert.deepEqual(cancelled, []);
  assert.equal(s.rows.get('u1')?.status, 'FAILED');
});
