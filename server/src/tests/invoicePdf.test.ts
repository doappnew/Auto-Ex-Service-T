import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { buildInvoicePdf, type InvoiceData } from '../lib/invoicePdf.js';

export const sample: InvoiceData = {
  number: 'FAC-261204-00042', issuedAt: '2026-12-04T10:00:00Z', customer: 'jean_dupont',
  requestNumber: 'REQ-261204-12345', service: 'Programmation de clés', vehicle: 'Toyota Corolla 2021',
  items: [
    { label: 'Clé électronique compatible', quantity: 2, unit: 'pièce', unitPriceUnits: 120_000_000 },
    { label: 'Programmation et appairage', quantity: 1, unit: 'forfait', unitPriceUnits: 50_000_000 },
    { label: 'Déplacement', quantity: 1, unit: 'forfait', unitPriceUnits: 12_500_000 },
  ],
  totalUnits: 302_500_000, paidUnits: 90_750_000,
  payments: [{ date: '2026-12-04T10:30:00Z', kind: 'Prestation', amountUnits: 90_750_000, ref: 'a1b2c3d4e5f6a1b2c3…' }],
};

test('la facture PDF est générée (tableaux : prestations, récapitulatif, paiements)', async () => {
  const pdf = await buildInvoicePdf(sample);
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  assert.ok(pdf.length > 1500);
  if (process.env.WRITE_SAMPLE_PDF) writeFileSync(process.env.WRITE_SAMPLE_PDF, pdf);
});
