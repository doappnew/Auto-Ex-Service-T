import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approve, complete, resolveIncomplete, RuleError } from '../lib/paymentRules.js';
import { quote, setup } from './helpers.js';

const rejects = (p: Promise<unknown>, code: string) =>
  assert.rejects(p, (e: unknown) => e instanceof RuleError && e.code === code);

const FEE = 0.5; // 5 000 000 unités

// ───────────── Frais de devis : cas normal ─────────────
test('frais de devis : approbation puis confirmation → demande « nouvelle » + notifications', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  assert.deepEqual(pi.approveCalls, ['p1']);
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment'); // pas encore visible

  pi.payments.get('p1')!.transaction = { txid: 'tx1', verified: true };
  const res = await complete(deps, alice, 'p1', 'tx1');
  assert.equal(res.already, false);
  const r = store.requests.get('req-alice')!;
  assert.equal(r.status, 'new');
  assert.equal(r.fee_paid, true);
  assert.ok(store.notifications.some((n) => n.userId === alice.id && n.title === 'Demande reçue'));
  assert.ok(store.adminNotifications.includes('Nouvelle demande'));
});

// ───────────── FRAUDE : montant modifié ─────────────
test('FRAUDE montant modifié (frais) : 0,1 Pi au lieu de 0,5 → refusé, rien enregistré, jamais approuvé', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, 0.1, { kind: 'quote_fee', requestId: 'req-alice' });
  await rejects(approve(deps, alice, 'p1'), 'montant_incorrect');
  assert.equal(store.payments.length, 0);
  assert.equal(pi.approveCalls.length, 0);
});

test('FRAUDE montant modifié (prestation) : payer 1 Pi au lieu de l\'acompte → refusé', async () => {
  const { store, pi, deps, alice } = setup();
  store.quotes.set('q1', quote());
  pi.add('p1', alice.pi_uid, 1, { kind: 'service', quoteId: 'q1' }); // acompte exigé = 3 Pi
  await rejects(approve(deps, alice, 'p1'), 'montant_incorrect');
  assert.equal(pi.approveCalls.length, 0);
});

test('FRAUDE montant modifié : un montant NaN ou à trop de décimales est refusé', async () => {
  const { pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, 0.12345678, { kind: 'quote_fee', requestId: 'req-alice' });
  await rejects(approve(deps, alice, 'p1'), 'montant_incorrect');
});

test('FRAUDE montant modifié entre approbation et confirmation → refusé', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.payments.get('p1')!.amount = 0.2;
  pi.payments.get('p1')!.transaction = { txid: 'tx1', verified: true };
  await rejects(complete(deps, alice, 'p1', 'tx1'), 'montant_incorrect');
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment');
});

// ───────────── FRAUDE : paiement d'un autre client ─────────────
test('FRAUDE autre client : Bob paie la demande d\'Alice → refusé', async () => {
  const { store, pi, deps, bob } = setup();
  pi.add('p1', bob.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await rejects(approve(deps, bob, 'p1'), 'demande_introuvable');
  assert.equal(store.payments.length, 0);
});

test('FRAUDE autre client : Bob se présente avec le paiement Pi d\'Alice → refusé', async () => {
  const { pi, deps, alice, bob } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await rejects(approve(deps, bob, 'p1'), 'paiement_non_autorise');
});

test('FRAUDE autre client : Bob paie le devis d\'Alice → refusé', async () => {
  const { store, pi, deps, bob } = setup();
  store.quotes.set('q1', quote());
  pi.add('p1', bob.pi_uid, 3, { kind: 'service', quoteId: 'q1' });
  await rejects(approve(deps, bob, 'p1'), 'devis_introuvable');
});

test('FRAUDE autre client : Bob tente de finaliser le paiement d\'Alice → refusé, rien confirmé', async () => {
  const { store, pi, deps, alice, bob } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.payments.get('p1')!.transaction = { txid: 'tx1', verified: true };
  await rejects(complete(deps, bob, 'p1', 'tx1'), 'paiement_non_autorise');
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment');
});

// ───────────── FRAUDE : paiement non vérifié ─────────────
test('FRAUDE non vérifié : finaliser un paiement jamais approuvé → refusé', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await store.insertPayment({ pi_payment_id: 'p1', user_id: alice.id, kind: 'quote_fee', request_id: 'req-alice', quote_id: null, amount_units: 5_000_000, network: null });
  await rejects(complete(deps, alice, 'p1', 'txFAKE'), 'paiement_non_approuve');
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment');
});

test('FRAUDE non vérifié : le fournisseur ne valide pas la transaction → rien n\'est confirmé', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.completeBehaviour = false; // /complete répond sans « developer_completed »
  await rejects(complete(deps, alice, 'p1', 'txFAKE'), 'paiement_non_verifie');
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment');
  assert.equal(store.payments[0].status, 'approved');
  assert.equal(store.notifications.length, 0);
});

test('FRAUDE non vérifié : le fournisseur rejette /complete (erreur) → rien n\'est confirmé', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.completeBehaviour = 'throw';
  await assert.rejects(complete(deps, alice, 'p1', 'txFAKE'));
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment');
});

test('FRAUDE non vérifié : paiement déjà clos côté fournisseur mais transaction non vérifiée → refusé', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  const p = pi.payments.get('p1')!;
  p.status.developer_completed = true;
  p.transaction = { txid: 'tx1', verified: false };
  await rejects(complete(deps, alice, 'p1', 'tx1'), 'paiement_non_verifie');
  assert.equal(store.requests.get('req-alice')!.status, 'awaiting_payment');
});

test('FRAUDE txid falsifié : un autre identifiant de transaction que celui du fournisseur → refusé', async () => {
  const { pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.payments.get('p1')!.transaction = { txid: 'txREAL', verified: true };
  await rejects(complete(deps, alice, 'p1', 'txFAKE'), 'txid_incorrect');
});

// ───────────── Idempotence et doublons ─────────────
test('idempotence : confirmer deux fois ne crée rien de plus (une seule notification)', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.payments.get('p1')!.transaction = { txid: 'tx1', verified: true };
  const a = await complete(deps, alice, 'p1', 'tx1');
  const b = await complete(deps, alice, 'p1', 'tx1');
  assert.equal(a.already, false);
  assert.equal(b.already, true);
  assert.equal(store.notifications.filter((n) => n.title === 'Demande reçue').length, 1);
  assert.equal(store.adminNotifications.length, 1);
  assert.equal(pi.completeCalls.length, 1);
});

test('idempotence : approuver deux fois le même paiement ne crée qu\'une ligne', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  await approve(deps, alice, 'p1');
  assert.equal(store.payments.length, 1);
});

test('un seul paiement de frais confirmé par demande', async () => {
  const { pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.payments.get('p1')!.transaction = { txid: 'tx1', verified: true };
  await complete(deps, alice, 'p1', 'tx1');
  pi.add('p2', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await rejects(approve(deps, alice, 'p2'), 'frais_deja_payes');
});

test('deux paiements de frais simultanés : le second est refusé', async () => {
  const { pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  pi.add('p2', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  await rejects(approve(deps, alice, 'p2'), 'paiement_deja_en_cours');
});

test('échec de l\'approbation chez le fournisseur : la demande est libérée pour un nouvel essai', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  pi.failApprove = true;
  await assert.rejects(approve(deps, alice, 'p1'));
  assert.equal(store.payments[0].status, 'cancelled');
  pi.failApprove = false;
  pi.add('p2', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p2');
});

test('type de paiement inconnu ou métadonnées absentes → refusé', async () => {
  const { pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, {});
  await rejects(approve(deps, alice, 'p1'), 'type_paiement_inconnu');
});

// ───────────── Paiement de la prestation ─────────────
test('prestation : acompte (30 Pi sur 100 → 30), puis solde exact, puis plus rien à payer', async () => {
  const { store, pi, deps, alice } = setup();
  store.quotes.set('q1', quote({ total_units: 100_000_000, deposit_units: 30_000_000 })); // 10 Pi, acompte 3 Pi
  pi.add('d1', alice.pi_uid, 3, { kind: 'service', quoteId: 'q1' });
  await approve(deps, alice, 'd1');
  pi.payments.get('d1')!.transaction = { txid: 'txd', verified: true };
  const r1 = await complete(deps, alice, 'd1', 'txd');
  assert.equal(r1.paid_units, 30_000_000);
  assert.equal(store.quotes.get('q1')!.status, 'partially_paid');
  assert.ok(store.invoices.has('q1'));

  // le solde ne peut être que 7 Pi
  pi.add('b0', alice.pi_uid, 10, { kind: 'service', quoteId: 'q1' });
  await rejects(approve(deps, alice, 'b0'), 'montant_incorrect');
  pi.add('b1', alice.pi_uid, 7, { kind: 'service', quoteId: 'q1' });
  await approve(deps, alice, 'b1');
  pi.payments.get('b1')!.transaction = { txid: 'txb', verified: true };
  const r2 = await complete(deps, alice, 'b1', 'txb');
  assert.equal(r2.paid_units, 100_000_000);
  assert.equal(store.quotes.get('q1')!.status, 'paid');

  pi.add('x1', alice.pi_uid, 1, { kind: 'service', quoteId: 'q1' });
  await rejects(approve(deps, alice, 'x1'), 'deja_paye');
});

test('prestation : paiement total choisi → le total exact est exigé', async () => {
  const { store, pi, deps, alice } = setup();
  store.quotes.set('q1', quote({ payment_mode: 'full', deposit_units: null }));
  pi.add('p3', alice.pi_uid, 3, { kind: 'service', quoteId: 'q1' });
  await rejects(approve(deps, alice, 'p3'), 'montant_incorrect');
  pi.add('p10', alice.pi_uid, 10, { kind: 'service', quoteId: 'q1' });
  await approve(deps, alice, 'p10');
});

test('prestation : devis non accepté (envoyé, brouillon, refusé, expiré) → paiement refusé', async () => {
  for (const status of ['draft', 'sent', 'refused', 'expired']) {
    const { store, pi, deps, alice } = setup();
    store.quotes.set('q1', quote({ status }));
    pi.add('p1', alice.pi_uid, 3, { kind: 'service', quoteId: 'q1' });
    await rejects(approve(deps, alice, 'p1'), 'devis_non_accepte');
  }
});

test('prestation : un seul paiement en cours à la fois par devis', async () => {
  const { store, pi, deps, alice } = setup();
  store.quotes.set('q1', quote());
  pi.add('a', alice.pi_uid, 3, { kind: 'service', quoteId: 'q1' });
  pi.add('b', alice.pi_uid, 3, { kind: 'service', quoteId: 'q1' });
  await approve(deps, alice, 'a');
  await rejects(approve(deps, alice, 'b'), 'paiement_deja_en_cours');
});

// ───────────── Paiements restés incomplets, repris à la connexion ─────────────
test('incomplet sans transaction : annulé, le client peut recommencer', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  assert.equal(await resolveIncomplete(deps, alice, 'p1'), 'cancelled');
  assert.equal(store.payments[0].status, 'cancelled');
  pi.add('p2', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p2');
});

test('incomplet avec transaction : repris et confirmé après vérification', async () => {
  const { store, pi, deps, alice } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await approve(deps, alice, 'p1');
  pi.payments.get('p1')!.transaction = { txid: 'tx1', verified: false };
  assert.equal(await resolveIncomplete(deps, alice, 'p1'), 'completed');
  assert.equal(store.requests.get('req-alice')!.status, 'new');
});

test('incomplet : le paiement d\'un autre utilisateur ne peut pas être repris', async () => {
  const { pi, deps, alice, bob } = setup();
  pi.add('p1', alice.pi_uid, FEE, { kind: 'quote_fee', requestId: 'req-alice' });
  await rejects(resolveIncomplete(deps, bob, 'p1'), 'paiement_non_autorise');
});
