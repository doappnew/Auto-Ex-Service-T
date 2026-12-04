import { Router } from 'express';
import { config } from '../config.js';
import { audit, db } from '../lib/db.js';
import { requireAuth } from '../lib/auth.js';
import { buildInvoicePdf, type InvoiceData } from '../lib/invoicePdf.js';
import { signDocLink, signInvoiceLink, verifyDocLink, type DocKind } from '../lib/signedLink.js';
import { BadPeriod, buildReport } from '../lib/accounting.js';
import { buildQuotePdf, buildReceiptPdf, buildReportPdf } from '../lib/pdfDocs.js';

export const invoicesRouter = Router();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadInvoiceData(invoiceId: string): Promise<InvoiceData | null> {
  const { data: inv } = await db
    .from('invoices')
    .select('id, number, issued_at, quote_id, total_units, customers(users(pi_username))')
    .eq('id', invoiceId)
    .maybeSingle();
  if (!inv) return null;
  const { data: quote } = await db
    .from('quotes')
    .select('id, paid_units, service_requests(number, services(title), vehicles(brand, model, year)), quote_items(label, quantity, unit, unit_price_units, position)')
    .eq('id', inv.quote_id)
    .single();
  if (!quote) return null;
  const { data: payments } = await db
    .from('payments')
    .select('kind, amount_units, txid, completed_at')
    .eq('quote_id', inv.quote_id)
    .eq('status', 'completed')
    .order('completed_at');
  const sr: any = (quote as any).service_requests;
  const items = [...((quote as any).quote_items as any[])].sort((a, b) => a.position - b.position);
  return {
    number: inv.number,
    issuedAt: inv.issued_at,
    customer: (inv as any).customers?.users?.pi_username ?? '—',
    requestNumber: sr?.number ?? '—',
    service: sr?.services?.title ?? '—',
    vehicle: sr?.vehicles ? `${sr.vehicles.brand} ${sr.vehicles.model} ${sr.vehicles.year ?? ''}`.trim() : '—',
    items: items.map((i) => ({ label: i.label, quantity: i.quantity, unit: i.unit, unitPriceUnits: Number(i.unit_price_units) })),
    totalUnits: Number(inv.total_units),
    paidUnits: Number(quote.paid_units),
    payments: (payments ?? []).map((p) => ({
      date: p.completed_at as string,
      kind: p.kind === 'quote_fee' ? 'Frais de devis' : 'Prestation',
      amountUnits: Number(p.amount_units),
      ref: p.txid ? `${String(p.txid).slice(0, 18)}…` : '—',
    })),
  };
}

async function loadQuoteDoc(quoteId: string) {
  const { data: q } = await db
    .from('quotes')
    .select('id, number, status, total_units, conditions, valid_until, sent_at, created_at, customers(user_id, users(pi_username)), service_requests(number, services(title), vehicles(brand, model, year)), quote_items(label, quantity, unit, unit_price_units, position)')
    .eq('id', quoteId)
    .maybeSingle();
  if (!q) return null;
  const sr: any = (q as any).service_requests;
  const items = [...((q as any).quote_items as any[])].sort((a, b) => a.position - b.position);
  return {
    ownerUserId: (q as any).customers?.user_id as string | undefined,
    status: q.status as string,
    pdf: {
      number: q.number as string, status: q.status as string, date: (q.sent_at ?? q.created_at) as string, validUntil: q.valid_until as string | null,
      customer: (q as any).customers?.users?.pi_username ?? '—', requestNumber: sr?.number ?? '—', service: sr?.services?.title ?? '—',
      vehicle: sr?.vehicles ? `${sr.vehicles.brand} ${sr.vehicles.model} ${sr.vehicles.year ?? ''}`.trim() : '—',
      conditions: q.conditions as string | null,
      items: items.map((i) => ({ label: i.label, quantity: i.quantity, unit: i.unit, unitPriceUnits: Number(i.unit_price_units) })),
      totalUnits: Number(q.total_units),
    },
  };
}

async function loadReceiptDoc(paymentId: string) {
  const { data: p } = await db
    .from('payments')
    .select('id, user_id, kind, amount_units, txid, completed_at, status, quote_id, users(pi_username), service_requests(number), quotes(number, total_units, service_requests(number))')
    .eq('id', paymentId)
    .maybeSingle();
  if (!p || p.status !== 'completed') return null;
  const q: any = (p as any).quotes;
  let paidToDate: number | null = null;
  if (p.kind === 'service' && p.quote_id) {
    const { data: all } = await db.from('payments').select('amount_units, completed_at').eq('quote_id', p.quote_id).eq('status', 'completed');
    paidToDate = (all ?? []).filter((x: any) => x.completed_at <= p.completed_at).reduce((t: number, x: any) => t + Number(x.amount_units), 0);
  }
  return {
    ownerUserId: p.user_id as string,
    pdf: {
      number: `REC-${String(p.id).slice(0, 8).toUpperCase()}`, date: p.completed_at as string,
      customer: (p as any).users?.pi_username ?? '—', kindLabel: p.kind === 'quote_fee' ? 'Frais de devis' : 'Paiement de la prestation',
      amountUnits: Number(p.amount_units), txid: p.txid as string | null,
      requestNumber: (p as any).service_requests?.number ?? q?.service_requests?.number ?? '—',
      quoteNumber: q?.number ?? null, quoteTotalUnits: q ? Number(q.total_units) : null, paidToDateUnits: paidToDate,
    },
  };
}

const sendPdf = (res: any, pdf: Buffer, name: string) =>
  res.status(200).set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}.pdf"`, 'Cache-Control': 'private, no-store' }).send(pdf);

// Téléchargement par lien signé et temporaire : pas de session, le lien suffit (il est lié à UNE facture).
invoicesRouter.get('/download', async (req, res) => {
  const token = typeof req.query.t === 'string' ? req.query.t : '';
  const doc = verifyDocLink(config.downloadSecret, token);
  if (!doc) return res.status(403).json({ error: 'lien_invalide_ou_expire' });

  if (doc.kind === 'report') {
    const [from, to] = doc.id.split('_');
    try {
      return sendPdf(res, await buildReportPdf(await buildReport(from, to)), `bilan-${from}-${to}`);
    } catch (e) {
      return res.status(e instanceof BadPeriod ? 400 : 500).json({ error: e instanceof BadPeriod ? 'periode_invalide' : 'erreur_serveur' });
    }
  }
  if (!UUID.test(doc.id)) return res.status(403).json({ error: 'lien_invalide_ou_expire' });
  if (doc.kind === 'quote') {
    const q = await loadQuoteDoc(doc.id);
    if (!q) return res.status(404).json({ error: 'devis_introuvable' });
    return sendPdf(res, await buildQuotePdf(q.pdf), q.pdf.number);
  }
  if (doc.kind === 'receipt') {
    const r = await loadReceiptDoc(doc.id);
    if (!r) return res.status(404).json({ error: 'recu_introuvable' });
    return sendPdf(res, await buildReceiptPdf(r.pdf), r.pdf.number);
  }
  const data = await loadInvoiceData(doc.id);
  if (!data) return res.status(404).json({ error: 'facture_introuvable' });
  return sendPdf(res, await buildInvoicePdf(data), data.number);
});

invoicesRouter.use(requireAuth);

const linkUrl = (kind: DocKind, id: string) =>
  `/api/invoices/download?t=${encodeURIComponent(signDocLink(config.downloadSecret, kind, id, config.invoiceLinkTtlSeconds))}`;

// Bilan comptable : prestataire uniquement.
invoicesRouter.post('/reports/link', async (req, res) => {
  if (req.user!.role !== 'admin') return res.status(403).json({ error: 'acces_refuse' });
  const from = typeof req.body?.from === 'string' ? req.body.from : '';
  const to = typeof req.body?.to === 'string' ? req.body.to : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return res.status(400).json({ error: 'periode_invalide' });
  try { await buildReport(from, to); } catch (e) { return res.status(e instanceof BadPeriod ? 400 : 500).json({ error: e instanceof BadPeriod ? 'periode_invalide' : 'erreur_serveur' }); }
  await audit(req.user!.id, 'report.link', 'report', `${from}_${to}`);
  res.json({ url: linkUrl('report', `${from}_${to}`), expiresInSeconds: config.invoiceLinkTtlSeconds });
});

// Génère un lien valable 2 minutes (configurable) pour une facture du client (ou n'importe laquelle pour le prestataire).
invoicesRouter.post('/:id/link', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'facture_introuvable' });
  const { data: inv } = await db
    .from('invoices')
    .select('id, customers(user_id)')
    .eq('id', req.params.id)
    .maybeSingle();
  const isOwner = (inv as any)?.customers?.user_id === req.user!.id;
  if (!inv || (!isOwner && req.user!.role !== 'admin')) return res.status(404).json({ error: 'facture_introuvable' });

  const token = signInvoiceLink(config.downloadSecret, inv.id, config.invoiceLinkTtlSeconds);
  await audit(req.user!.id, 'invoice.link', 'invoice', inv.id);
  res.json({ url: `/api/invoices/download?t=${encodeURIComponent(token)}`, expiresInSeconds: config.invoiceLinkTtlSeconds });
});

// ───── Liens signés pour devis, reçus et bilans ─────
// Devis : le prestataire (admin) voit tous les devis ; le client, seulement les siens déjà envoyés.
invoicesRouter.post('/quotes/:id/link', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'devis_introuvable' });
  const q = await loadQuoteDoc(req.params.id);
  const isAdmin = req.user!.role === 'admin';
  if (!q || (!isAdmin && (q.ownerUserId !== req.user!.id || q.status === 'draft'))) return res.status(404).json({ error: 'devis_introuvable' });
  await audit(req.user!.id, 'quote.pdf_link', 'quote', req.params.id);
  res.json({ url: linkUrl('quote', req.params.id), expiresInSeconds: config.invoiceLinkTtlSeconds });
});

// Reçu : le payeur (ou le prestataire), pour un paiement confirmé.
invoicesRouter.post('/payments/:id/link', async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: 'recu_introuvable' });
  const r = await loadReceiptDoc(req.params.id);
  if (!r || (r.ownerUserId !== req.user!.id && req.user!.role !== 'admin')) return res.status(404).json({ error: 'recu_introuvable' });
  await audit(req.user!.id, 'receipt.link', 'payment', req.params.id);
  res.json({ url: linkUrl('receipt', req.params.id), expiresInSeconds: config.invoiceLinkTtlSeconds });
});
