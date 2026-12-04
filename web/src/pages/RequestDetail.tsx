import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { downloadPdf } from '../lib/pdf';
import { api, errorText } from '../lib/api';
import { QUOTE_STATUS_LABELS, STATUS_LABELS } from '../lib/labels';
import { formatPi } from '../lib/money';
import { pay } from '../lib/pi';

type Item = { id: string; label: string; quantity: number; unit: string; unit_price_units: number };
type Detail = {
  request: {
    id: string; number: string; status: string; fee_units: number; fee_paid: boolean;
    services: { title: string } | null; vehicles: { brand: string; model: string; year: number | null } | null;
  };
  quote: {
    id: string; number: string; status: string; total_units: number; paid_units: number;
    payment_mode: 'deposit' | 'full' | null; conditions: string | null; valid_until: string | null;
    items: Item[]; due_units: number | null; deposit_preview_units: number;
  } | null;
  payments: { id: string; kind: string; amount_units: number; completed_at: string }[];
  invoice: { id: string; number: string } | null;
  deposit_percent: number;
};

export default function RequestDetail() {
  const { id } = useParams();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'deposit' | 'full'>('deposit');

  const load = useCallback(() => {
    return api<Detail>(`/requests/${id}`).then(setD).catch((e) => setError(errorText(e)));
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<void>, okMsg?: string) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await fn();
      if (okMsg) setNotice(okMsg);
    } catch (e) {
      setError((e as Error).message === 'hors_pi_browser' ? 'Ouvrez cette application dans le Pi Browser pour payer.' : errorText(e));
    } finally {
      await load();
      setBusy(false);
    }
  };

  if (error && !d) return <p role="alert" className="text-red-300">{error}</p>;
  if (!d) return <p className="text-steel-400">Chargement…</p>;
  const { request: r, quote: q } = d;

  const payFee = () =>
    act(() => pay({ kind: 'quote_fee', requestId: r.id, amountUnits: r.fee_units, memo: `Frais de devis ${r.number}` }), 'Frais payés. Demande transmise.');

  const acceptAndPay = () =>
    act(async () => {
      await api(`/quotes/${q!.id}/accept`, { body: { mode } });
      const fresh = await api<Detail>(`/requests/${r.id}`); // montant exigible fixé par le serveur
      if (fresh.quote?.due_units) await pay({ kind: 'service', quoteId: q!.id, amountUnits: fresh.quote.due_units, memo: `Devis ${q!.number}` });
    }, 'Paiement confirmé.');

  const decline = () => act(async () => { await api(`/quotes/${q!.id}/decline`, { body: {} }); }, 'Devis décliné.');

  const payDue = () =>
    act(() => pay({ kind: 'service', quoteId: q!.id, amountUnits: q!.due_units!, memo: `Devis ${q!.number}` }), 'Paiement confirmé.');

  const downloadInvoice = () =>
    act(async () => {
      const l = await api<{ url: string }>(`/invoices/${d.invoice!.id}/link`, { body: {} });
      window.location.assign(l.url); // lien signé, valable 2 minutes
    });

  const downloadQuote = () => act(() => downloadPdf(`/invoices/quotes/${q!.id}/link`));
  const downloadReceipt = (paymentId: string) => act(() => downloadPdf(`/invoices/payments/${paymentId}/link`));

  const remaining = q ? q.total_units - q.paid_units : 0;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link to="/demandes" className="text-sm text-steel-400">← Mes demandes</Link>
      <div className="card">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-extrabold">{r.services?.title}</h1>
          <span className="shrink-0 rounded-full bg-gold-500/15 px-2 py-0.5 text-xs font-semibold text-gold-400">{STATUS_LABELS[r.status] ?? r.status}</span>
        </div>
        <p className="mt-1 text-sm text-steel-400">
          {r.vehicles ? `${r.vehicles.brand} ${r.vehicles.model} ${r.vehicles.year ?? ''}` : ''} · {r.number}
        </p>
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-green-950/60 p-3 text-sm text-green-200">{notice}</p>}

      {/* 2. Frais de devis */}
      {r.status === 'awaiting_payment' && (
        <div className="card space-y-3 border-gold-500/50">
          <p className="font-bold">Frais de devis à payer : {formatPi(r.fee_units)}</p>
          <p className="text-sm text-steel-300">Votre demande sera transmise à notre équipe dès que les frais sont payés.</p>
          <button className="btn-gold" onClick={payFee} disabled={busy}>{busy ? 'Paiement…' : `Payer ${formatPi(r.fee_units)}`}</button>
        </div>
      )}
      {r.status === 'new' && !q && <p className="card text-sm text-steel-300">Demande reçue. Nous préparons votre devis.</p>}

      {/* 4. Devis */}
      {q && (
        <section className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Devis {q.number}</h2>
            <span className="text-xs text-steel-400">{QUOTE_STATUS_LABELS[q.status] ?? q.status}</span>
          </div>
          <div className="overflow-hidden rounded-xl border border-night-700 text-sm">
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 bg-night-800 px-3 py-2 text-xs font-semibold text-steel-300">
              <span>Désignation</span><span className="text-right">Qté</span><span className="text-right">Total</span>
            </div>
            {q.items.map((i) => (
              <div key={i.id} className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-t border-night-700 px-3 py-2">
                <span>{i.label}<span className="block text-xs text-steel-500">{formatPi(i.unit_price_units)} / {i.unit}</span></span>
                <span className="text-right">{i.quantity} {i.unit}</span>
                <span className="text-right font-semibold">{formatPi(i.quantity * i.unit_price_units)}</span>
              </div>
            ))}
          </div>
          <div className="space-y-1 text-sm">
            <Line k="Total" v={formatPi(q.total_units)} bold />
            {q.paid_units > 0 && <Line k="Déjà payé" v={formatPi(q.paid_units)} />}
            {q.paid_units > 0 && <Line k="Solde restant" v={formatPi(remaining)} />}
          </div>
          {q.conditions && <p className="text-xs text-steel-500">{q.conditions}</p>}
          {q.valid_until && q.status === 'sent' && <p className="text-xs text-steel-500">Valable jusqu’au {new Date(q.valid_until).toLocaleDateString('fr-FR')}</p>}

          {q.status === 'sent' && (
            <div className="space-y-3 border-t border-night-700 pt-3">
              <fieldset className="space-y-2">
                <legend className="label">Comment souhaitez-vous payer ?</legend>
                <Choice checked={mode === 'deposit'} onChange={() => setMode('deposit')} title={`Acompte (${d.deposit_percent} %)`} amount={formatPi(Math.min(q.deposit_preview_units, q.total_units))} />
                <Choice checked={mode === 'full'} onChange={() => setMode('full')} title="Totalité" amount={formatPi(q.total_units)} />
              </fieldset>
              <button className="btn-gold" onClick={acceptAndPay} disabled={busy}>{busy ? 'Paiement…' : 'Payer maintenant'}</button>
              <button className="btn-ghost" onClick={decline} disabled={busy}>Décliner</button>
            </div>
          )}

          <button className="btn-ghost" onClick={downloadQuote} disabled={busy}>Télécharger le devis {q.number} (PDF)</button>

          {(q.status === 'accepted' || q.status === 'partially_paid') && q.due_units != null && (
            <button className="btn-gold" onClick={payDue} disabled={busy}>
              {busy ? 'Paiement…' : q.paid_units > 0 ? `Payer le solde ${formatPi(q.due_units)}` : `Payer ${formatPi(q.due_units)}`}
            </button>
          )}
        </section>
      )}

      {/* Paiements et facture */}
      {d.payments.length > 0 && (
        <section className="card space-y-2 text-sm">
          <h2 className="font-bold">Paiements</h2>
          {d.payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-3 text-steel-300">
              <span>{p.kind === 'quote_fee' ? 'Frais de devis' : 'Prestation'} · {new Date(p.completed_at).toLocaleDateString('fr-FR')}</span>
              <span className="flex items-center gap-3">
                <span>{formatPi(p.amount_units)}</span>
                <button className="rounded-lg border border-night-700 px-2 py-1 text-xs font-semibold text-gold-400" onClick={() => downloadReceipt(p.id)} disabled={busy}>Reçu PDF</button>
              </span>
            </div>
          ))}
        </section>
      )}
      {d.invoice && (
        <button className="btn-ghost" onClick={downloadInvoice} disabled={busy}>Télécharger la facture {d.invoice.number} (PDF)</button>
      )}
    </div>
  );
}

function Line({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${bold ? 'font-bold' : 'text-steel-300'}`}>
      <span>{k}</span><span>{v}</span>
    </div>
  );
}

function Choice({ checked, onChange, title, amount }: { checked: boolean; onChange: () => void; title: string; amount: string }) {
  return (
    <label className={`flex cursor-pointer items-center justify-between rounded-xl border px-3 py-3 text-sm ${checked ? 'border-gold-500 bg-gold-500/10' : 'border-night-700 bg-night-800'}`}>
      <span className="flex items-center gap-2">
        <input type="radio" name="mode" checked={checked} onChange={onChange} className="accent-yellow-500" />
        {title}
      </span>
      <span className="font-bold">{amount}</span>
    </label>
  );
}
