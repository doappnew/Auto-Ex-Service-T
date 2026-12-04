import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localDate, periodBounds, summarizePayments, type PayRow } from '../lib/accountingCore.js';
import { sniffImage } from '../lib/imageSniff.js';
import { buildQuotePdf, buildReceiptPdf, buildReportPdf } from '../lib/pdfDocs.js';
import { signDocLink, signInvoiceLink, verifyDocLink } from '../lib/signedLink.js';

const S = 'a'.repeat(40);
const ID = '11111111-1111-4111-8111-111111111111';
const U = 10_000_000;

test('liens signés : chaque type de document est lié à son identifiant', () => {
  for (const kind of ['quote', 'receipt', 'invoice'] as const) {
    const t = signDocLink(S, kind, ID, 120);
    assert.deepEqual(verifyDocLink(S, t), { kind, id: ID });
  }
  assert.deepEqual(verifyDocLink(S, signDocLink(S, 'report', '2026-12-01_2026-12-07', 120)), { kind: 'report', id: '2026-12-01_2026-12-07' });
});

test('liens signés : ancien jeton de facture toujours valide, expiré / falsifié / mauvais secret refusés', () => {
  assert.deepEqual(verifyDocLink(S, signInvoiceLink(S, ID, 120)), { kind: 'invoice', id: ID });
  const now = Date.now();
  assert.equal(verifyDocLink(S, signDocLink(S, 'quote', ID, 120, now - 200_000)), null);
  assert.equal(verifyDocLink('b'.repeat(40), signDocLink(S, 'quote', ID, 120)), null);
  const t = signDocLink(S, 'receipt', ID, 120);
  // un jeton de reçu ne peut pas être transformé en jeton de devis
  const forged = t.replace('receipt:', 'quote:');
  assert.equal(verifyDocLink(S, forged), null);
  assert.equal(verifyDocLink(S, signInvoiceLink(S, 'autre:truc', 120)), null);
});

test('période : 7 jours et 1 mois, bornes locales (UTC+1), jours inclus', () => {
  const w = periodBounds('2026-12-01', '2026-12-07', 60)!;
  assert.equal(w.days, 7);
  assert.equal(w.startIso, '2026-11-30T23:00:00.000Z');
  assert.equal(w.endIso, '2026-12-07T23:00:00.000Z');
  assert.equal(periodBounds('2026-11-01', '2026-11-30', 60)!.days, 30);
  assert.equal(periodBounds('2026-12-05', '2026-12-05', 0)!.days, 1);
});

test('période invalide : format, ordre, date inexistante, trop longue', () => {
  assert.equal(periodBounds('2026-12-07', '2026-12-01', 60), null);
  assert.equal(periodBounds('2026-02-30', '2026-03-01', 60), null);
  assert.equal(periodBounds('12/01/2026', '2026-12-07', 60), null);
  assert.equal(periodBounds('2025-01-01', '2026-12-31', 60), null);
  assert.equal(periodBounds('2026-01-01', '2026-12-31', 60)!.days, 365);
});

test('bilan : totaux entiers exacts, par service et par jour (heure locale)', () => {
  const rows: PayRow[] = [
    { kind: 'quote_fee', amount_units: U / 2, completed_at: '2026-12-01T10:00:00Z', service: null },
    { kind: 'service', amount_units: 3 * U, completed_at: '2026-12-01T23:30:00Z', service: 'Programmation de clés' }, // 00h30 le 02 (UTC+1)
    { kind: 'service', amount_units: 7 * U, completed_at: '2026-12-02T09:00:00Z', service: 'Programmation de clés' },
    { kind: 'service', amount_units: U / 10, completed_at: '2026-12-02T09:05:00Z', service: 'Diagnostic électronique' },
  ];
  const r = summarizePayments(rows, 60);
  assert.equal(r.totalUnits, U / 2 + 3 * U + 7 * U + U / 10);
  assert.equal(r.feeUnits, U / 2);
  assert.equal(r.serviceUnits, 10 * U + U / 10);
  assert.equal(r.paymentsCount, 4);
  assert.equal(r.byService[0].title, 'Programmation de clés');
  assert.equal(r.byService[0].units, 10 * U);
  assert.deepEqual(r.byDay.map((d) => [d.date, d.units]), [['2026-12-01', U / 2], ['2026-12-02', 10 * U + U / 10 + 0 + 0]].map(([d, u]) => [d, u]));
  assert.equal(localDate('2026-12-01T23:30:00Z', 60), '2026-12-02');
  assert.equal(summarizePayments([], 60).totalUnits, 0);
});

test('bilan : montant invalide refusé', () => {
  assert.throws(() => summarizePayments([{ kind: 'service', amount_units: -1, completed_at: '2026-12-01T10:00:00Z', service: null }], 60));
  assert.throws(() => summarizePayments([{ kind: 'service', amount_units: 1.5, completed_at: '2026-12-01T10:00:00Z', service: null }], 60));
});

test('image : le contenu réel est vérifié, pas le type annoncé', () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]);
  assert.equal(sniffImage(jpg)?.type, 'image/jpeg');
  assert.equal(sniffImage(png)?.type, 'image/png');
  assert.equal(sniffImage(webp)?.type, 'image/webp');
  assert.equal(sniffImage(Buffer.from('<svg onload="alert(1)"></svg>')), null);
  assert.equal(sniffImage(Buffer.from('<html><script>x</script></html>')), null);
  assert.equal(sniffImage(Buffer.alloc(0)), null);
});

test('PDF : devis, reçu et bilan sont générés (fichiers PDF valides)', async () => {
  const quote = await buildQuotePdf({
    number: 'DEV-1', status: 'sent', date: '2026-12-04T10:00:00Z', validUntil: '2026-12-11T10:00:00Z', customer: 'client', requestNumber: 'REQ-1',
    service: 'Programmation de clés', vehicle: 'Peugeot 308 2018', conditions: 'Valable 7 jours — éé',
    items: [{ label: 'Clé électronique', quantity: 1, unit: 'unité', unitPriceUnits: 3 * U }], totalUnits: 3 * U,
  });
  const receipt = await buildReceiptPdf({
    number: 'REC-1', date: '2026-12-04T10:00:00Z', customer: 'client', kindLabel: 'Paiement de la prestation', amountUnits: U, txid: 'abc',
    requestNumber: 'REQ-1', quoteNumber: 'DEV-1', quoteTotalUnits: 3 * U, paidToDateUnits: U,
  });
  const report = await buildReportPdf({
    from: '2026-12-01', to: '2026-12-07', totalUnits: 5 * U, feeUnits: U, serviceUnits: 4 * U, paymentsCount: 2,
    byService: [{ title: 'Programmation de clés', units: 4 * U, count: 1 }], byDay: [{ date: '2026-12-02', units: 5 * U, count: 2 }],
    quotesSent: 1, quotesAccepted: 1, quotesDeclined: 0, requestsReceived: 2, servicesDone: 1, invoicesIssued: 1, outstandingUnits: 0, outstandingCount: 0,
  });
  for (const pdf of [quote, receipt, report]) {
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.length > 1500);
  }
});
