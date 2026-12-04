import PDFDocument from 'pdfkit';
import { formatPi } from './money.js';
import { GOLD, NAVY, table } from './invoicePdf.js';
import type { Report } from './accountingCore.js';

const fr = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Africa/Porto-Novo' });

function make(title: string, draw: (doc: PDFKit.PDFDocument) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: title, Author: 'AUTO EXPERT SERVICES' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.rect(0, 0, 595, 80).fill(NAVY);
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF').text('AUTO EXPERT', 40, 24, { continued: true }).fillColor('#F5B301').text(' SERVICES');
    doc.font('Helvetica').fontSize(10).fillColor('#C3CAD6').text('Programmation · Serrurerie · Diagnostic · Assistance automobile', 40, 52);
    draw(doc);
    doc.moveDown(1).font('Helvetica-Oblique').fontSize(8).fillColor(GOLD).text('Tous les montants sont exprimés et réglés en Pi.', 40, doc.y);
    doc.end();
  });
}

const info = (doc: PDFKit.PDFDocument, title: string, lines: string[]) => {
  doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(title, 40, 100);
  doc.font('Helvetica').fontSize(10).fillColor('#333333');
  lines.forEach((l, i) => (i === 0 ? doc.text(l, 40, 124) : doc.text(l)));
  doc.y += 4;
};

// ───── Devis ─────
export type QuoteDoc = {
  number: string; status: string; date: string; validUntil: string | null; customer: string;
  requestNumber: string; service: string; vehicle: string; conditions: string | null;
  items: { label: string; quantity: number; unit: string; unitPriceUnits: number }[];
  totalUnits: number;
};

export const buildQuotePdf = (d: QuoteDoc) =>
  make(`Devis ${d.number}`, (doc) => {
    info(doc, `DEVIS ${d.number}${d.status === 'draft' ? ' (BROUILLON)' : ''}`, [
      `Date : ${fr(d.date)}${d.validUntil ? `   ·   Valable jusqu'au : ${fr(d.validUntil)}` : ''}`,
      `Client : ${d.customer}`,
      `Demande : ${d.requestNumber}   ·   Service : ${d.service}`,
      `Véhicule : ${d.vehicle}`,
    ]);
    table(doc, 'Prestations et équipements', [
      { title: 'Désignation', width: 215 }, { title: 'Qté', width: 45, align: 'right' }, { title: 'Unité', width: 70 },
      { title: 'Prix unitaire', width: 95, align: 'right' }, { title: 'Total', width: 90, align: 'right' },
    ], d.items.map((i) => [i.label, String(i.quantity), i.unit, formatPi(i.unitPriceUnits), formatPi(i.quantity * i.unitPriceUnits)]));
    table(doc, 'Total', [{ title: 'Libellé', width: 385 }, { title: 'Montant', width: 130, align: 'right' }], [['Total du devis', formatPi(d.totalUnits)]]);
    if (d.conditions?.trim()) {
      doc.moveDown(0.6).font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text('Conditions', 40, doc.y);
      doc.font('Helvetica').fontSize(9).fillColor('#333333').text(d.conditions.trim(), 40, doc.y + 2, { width: 515 });
    }
  });

// ───── Reçu de paiement ─────
export type ReceiptDoc = {
  number: string; date: string; customer: string; kindLabel: string; amountUnits: number; txid: string | null;
  requestNumber: string; quoteNumber: string | null; quoteTotalUnits: number | null; paidToDateUnits: number | null;
};

export const buildReceiptPdf = (d: ReceiptDoc) =>
  make(`Reçu ${d.number}`, (doc) => {
    info(doc, `REÇU DE PAIEMENT ${d.number}`, [
      `Date : ${fr(d.date)}`,
      `Client : ${d.customer}`,
      `Demande : ${d.requestNumber}${d.quoteNumber ? `   ·   Devis : ${d.quoteNumber}` : ''}`,
    ]);
    table(doc, 'Paiement reçu', [{ title: 'Libellé', width: 385 }, { title: 'Montant', width: 130, align: 'right' }], [[d.kindLabel, formatPi(d.amountUnits)]]);
    if (d.quoteTotalUnits != null && d.paidToDateUnits != null) {
      table(doc, 'Situation du devis', [{ title: 'Libellé', width: 385 }, { title: 'Montant', width: 130, align: 'right' }], [
        ['Total du devis', formatPi(d.quoteTotalUnits)],
        ['Total payé à ce jour', formatPi(d.paidToDateUnits)],
        ['Solde restant dû', formatPi(d.quoteTotalUnits - d.paidToDateUnits)],
      ]);
    }
    doc.moveDown(0.6).font('Helvetica').fontSize(9).fillColor('#333333').text(`Référence de transaction Pi : ${d.txid ?? '—'}`, 40, doc.y, { width: 515 });
  });

// ───── Bilan comptable ─────
export const buildReportPdf = (r: Report) =>
  make(`Bilan ${r.from} au ${r.to}`, (doc) => {
    info(doc, 'BILAN FINANCIER', [`Période : du ${r.from.split('-').reverse().join('/')} au ${r.to.split('-').reverse().join('/')}`, 'Base : paiements confirmés en Pi']);
    const two = [{ title: 'Libellé', width: 385 }, { title: 'Valeur', width: 130, align: 'right' as const }];
    table(doc, 'Encaissements', two, [
      ['Frais de devis', formatPi(r.feeUnits)],
      ['Paiements de prestations', formatPi(r.serviceUnits)],
      ['TOTAL ENCAISSÉ', formatPi(r.totalUnits)],
      ['Nombre de paiements', String(r.paymentsCount)],
    ]);
    table(doc, 'Activité', two, [
      ['Demandes reçues', String(r.requestsReceived)],
      ['Devis envoyés', String(r.quotesSent)],
      ['Devis acceptés', String(r.quotesAccepted)],
      ['Devis déclinés', String(r.quotesDeclined)],
      ['Prestations terminées', String(r.servicesDone)],
      ['Factures émises', String(r.invoicesIssued)],
    ]);
    table(doc, 'Soldes à encaisser (à ce jour)', two, [['Devis acceptés non soldés', String(r.outstandingCount)], ['Montant restant dû', formatPi(r.outstandingUnits)]]);
    table(doc, 'Encaissements par service', [
      { title: 'Service', width: 285 }, { title: 'Paiements', width: 100, align: 'right' }, { title: 'Montant', width: 130, align: 'right' },
    ], r.byService.length ? r.byService.map((s) => [s.title, String(s.count), formatPi(s.units)]) : [['—', '0', formatPi(0)]]);
    table(doc, 'Encaissements par jour', [
      { title: 'Date', width: 285 }, { title: 'Paiements', width: 100, align: 'right' }, { title: 'Montant', width: 130, align: 'right' },
    ], r.byDay.length ? r.byDay.map((s) => [s.date.split('-').reverse().join('/'), String(s.count), formatPi(s.units)]) : [['—', '0', formatPi(0)]]);
  });
