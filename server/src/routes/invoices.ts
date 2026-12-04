import { Router } from 'express';
import { config } from '../config.js';
import { audit, db } from '../lib/db.js';
import { requireAuth } from '../lib/auth.js';
import { buildInvoicePdf, type InvoiceData } from '../lib/invoicePdf.js';
import { signInvoiceLink, verifyInvoiceLink } from '../lib/signedLink.js';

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

// Téléchargement par lien signé et temporaire : pas de session, le lien suffit (il est lié à UNE facture).
invoicesRouter.get('/download', async (req, res) => {
  const token = typeof req.query.t === 'string' ? req.query.t : '';
  const invoiceId = verifyInvoiceLink(config.downloadSecret, token);
  if (!invoiceId || !UUID.test(invoiceId)) return res.status(403).json({ error: 'lien_invalide_ou_expire' });
  const data = await loadInvoiceData(invoiceId);
  if (!data) return res.status(404).json({ error: 'facture_introuvable' });
  const pdf = await buildInvoicePdf(data);
  res
    .status(200)
    .set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${data.number}.pdf"`,
      'Cache-Control': 'private, no-store',
    })
    .send(pdf);
});

invoicesRouter.use(requireAuth);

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
