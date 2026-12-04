import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signInvoiceLink, verifyInvoiceLink } from '../lib/signedLink.js';

const SECRET = 'secret-de-test-secret-de-test-123456';
const INV = '3f2b1c9e-1111-2222-3333-444455556666';
const T0 = 1_700_000_000_000;

test('lien valide pendant 2 minutes, lié à la facture', () => {
  const t = signInvoiceLink(SECRET, INV, 120, T0);
  assert.equal(verifyInvoiceLink(SECRET, t, T0 + 119_000), INV);
});

test('lien expiré après 2 minutes', () => {
  const t = signInvoiceLink(SECRET, INV, 120, T0);
  assert.equal(verifyInvoiceLink(SECRET, t, T0 + 121_000), null);
});

test('lien falsifié : autre facture, expiration prolongée, mauvaise signature, mauvais secret', () => {
  const t = signInvoiceLink(SECRET, INV, 120, T0);
  const [, exp, sig] = t.split('.');
  assert.equal(verifyInvoiceLink(SECRET, `autre-facture.${exp}.${sig}`, T0), null);
  assert.equal(verifyInvoiceLink(SECRET, `${INV}.${Number(exp) + 3600}.${sig}`, T0), null);
  assert.equal(verifyInvoiceLink(SECRET, `${INV}.${exp}.${'0'.repeat(64)}`, T0), null);
  assert.equal(verifyInvoiceLink('autre-secret-autre-secret-autre-1', t, T0), null);
  assert.equal(verifyInvoiceLink(SECRET, 'nimportequoi', T0), null);
});
