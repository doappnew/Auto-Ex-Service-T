import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ceilPercent, formatPi, lineTotal, parsePi, piToUnits } from '../lib/money.js';

test('parsePi : lecture exacte du texte, virgule ou point', () => {
  assert.equal(parsePi('0.5'), 5_000_000);
  assert.equal(parsePi('0,5'), 5_000_000);
  assert.equal(parsePi('12'), 120_000_000);
  assert.equal(parsePi('0.0000001'), 1);
});

test('pas d\'erreur de décimaux : 0,1 + 0,2 = 0,3', () => {
  assert.equal(parsePi('0.1') + parsePi('0.2'), parsePi('0.3'));
  assert.notEqual(0.1 + 0.2, 0.3); // c'est ce que l'on évite
});

test('parsePi refuse les valeurs invalides', () => {
  for (const bad of ['', 'abc', '-1', '1.23456789', '1e3', '1..2', '0.5 Pi']) {
    assert.throws(() => parsePi(bad), /montant_invalide/, bad);
  }
});

test('piToUnits : montant du fournisseur converti en entier, sinon refusé', () => {
  assert.equal(piToUnits(0.5), 5_000_000);
  assert.equal(piToUnits(0.1234567), 1_234_567);
  assert.throws(() => piToUnits(0.12345678), /montant_invalide/);
  assert.throws(() => piToUnits(Number.NaN), /montant_invalide/);
});

test('formatPi : affichage en français', () => {
  assert.equal(formatPi(5_000_000), '0,5 Pi');
  assert.equal(formatPi(120_000_000), '12 Pi');
  assert.equal(formatPi(1), '0,0000001 Pi');
  assert.equal(formatPi(0), '0 Pi');
});

test('lineTotal : quantité entière uniquement', () => {
  assert.equal(lineTotal(3, 25_000_000), 75_000_000);
  assert.throws(() => lineTotal(1.5, 100), /quantite_invalide/);
  assert.throws(() => lineTotal(0, 100), /quantite_invalide/);
});

test('ceilPercent : acompte arrondi au-dessus, sans décimal', () => {
  assert.equal(ceilPercent(100_000_000, 30), 30_000_000);
  assert.equal(ceilPercent(10, 30), 3);
  assert.equal(ceilPercent(11, 30), 4); // 3,3 → 4
  assert.equal(ceilPercent(1, 30), 1);
});
