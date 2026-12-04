import PDFDocument from 'pdfkit';
import { formatPi } from './money.js';

export type InvoiceData = {
  number: string;
  issuedAt: string;
  customer: string;
  requestNumber: string;
  vehicle: string;
  service: string;
  items: { label: string; quantity: number; unit: string; unitPriceUnits: number }[];
  totalUnits: number;
  paidUnits: number;
  payments: { date: string; kind: string; amountUnits: number; ref: string }[];
};

type Col = { title: string; width: number; align?: 'left' | 'right' };
export const NAVY = '#0B1530';
export const GOLD = '#D99A00';

export function table(doc: PDFKit.PDFDocument, title: string, cols: Col[], rows: string[][]) {
  const x0 = 40;
  const rowH = 22;
  const totalW = cols.reduce((s, c) => s + c.width, 0);
  if (doc.y + rowH * (rows.length + 3) > 780) doc.addPage();
  doc.moveDown(0.6).font('Helvetica-Bold').fontSize(12).fillColor(NAVY).text(title, x0, doc.y);
  let y = doc.y + 6;

  // en-tête
  doc.rect(x0, y, totalW, rowH).fill(NAVY);
  let x = x0;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF');
  for (const c of cols) {
    doc.text(c.title, x + 6, y + 7, { width: c.width - 12, align: c.align ?? 'left', lineBreak: false });
    x += c.width;
  }
  y += rowH;

  doc.font('Helvetica').fontSize(9).fillColor('#111111');
  rows.forEach((r, i) => {
    if (y + rowH > 800) { doc.addPage(); y = 50; }
    if (i % 2 === 1) doc.rect(x0, y, totalW, rowH).fill('#F1F3F7');
    doc.fillColor('#111111');
    let cx = x0;
    r.forEach((cell, ci) => {
      doc.text(cell, cx + 6, y + 7, { width: cols[ci].width - 12, align: cols[ci].align ?? 'left', lineBreak: false, ellipsis: true });
      cx += cols[ci].width;
    });
    doc.moveTo(x0, y + rowH).lineTo(x0 + totalW, y + rowH).strokeColor('#D5D9E2').lineWidth(0.5).stroke();
    y += rowH;
  });
  doc.y = y + 4;
}

export function buildInvoicePdf(d: InvoiceData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, info: { Title: `Facture ${d.number}`, Author: 'AUTO EXPERT SERVICES' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.rect(0, 0, 595, 80).fill(NAVY);
    doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF').text('AUTO EXPERT', 40, 24, { continued: true }).fillColor('#F5B301').text(' SERVICES');
    doc.font('Helvetica').fontSize(10).fillColor('#C3CAD6').text('Programmation · Serrurerie · Diagnostic · Assistance automobile', 40, 52);

    doc.fillColor(NAVY).font('Helvetica-Bold').fontSize(16).text(`FACTURE ${d.number}`, 40, 100);
    doc.font('Helvetica').fontSize(10).fillColor('#333333');
    doc.text(`Date : ${new Date(d.issuedAt).toLocaleDateString('fr-FR')}`, 40, 124);
    doc.text(`Client : ${d.customer}`);
    doc.text(`Demande : ${d.requestNumber}   ·   Service : ${d.service}`);
    doc.text(`Véhicule : ${d.vehicle}`);
    doc.y += 4;

    table(
      doc,
      'Prestations et équipements',
      [
        { title: 'Désignation', width: 215 },
        { title: 'Qté', width: 45, align: 'right' },
        { title: 'Unité', width: 70 },
        { title: 'Prix unitaire', width: 95, align: 'right' },
        { title: 'Total', width: 90, align: 'right' },
      ],
      d.items.map((i) => [i.label, String(i.quantity), i.unit, formatPi(i.unitPriceUnits), formatPi(i.quantity * i.unitPriceUnits)]),
    );

    table(
      doc,
      'Récapitulatif',
      [
        { title: 'Libellé', width: 385 },
        { title: 'Montant', width: 130, align: 'right' },
      ],
      [
        ['Total du devis', formatPi(d.totalUnits)],
        ['Total payé', formatPi(d.paidUnits)],
        ['Solde restant dû', formatPi(d.totalUnits - d.paidUnits)],
      ],
    );

    table(
      doc,
      'Paiements',
      [
        { title: 'Date', width: 90 },
        { title: 'Type', width: 110 },
        { title: 'Référence', width: 185 },
        { title: 'Montant', width: 130, align: 'right' },
      ],
      d.payments.length
        ? d.payments.map((p) => [new Date(p.date).toLocaleDateString('fr-FR'), p.kind, p.ref, formatPi(p.amountUnits)])
        : [['—', 'Aucun paiement', '—', formatPi(0)]],
    );

    doc.moveDown(1).font('Helvetica-Oblique').fontSize(8).fillColor(GOLD).text('Tous les montants sont exprimés et réglés en Pi.', 40, doc.y);
    doc.end();
  });
}
