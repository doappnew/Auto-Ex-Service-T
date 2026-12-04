import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { downloadPdf } from '../lib/pdf';
import { QUOTE_STATUS_LABELS, STATUS_LABELS } from '../lib/labels';
import { formatPi, parsePi, UNITS_PER_PI } from '../lib/money';

type Line = { label: string; quantity: string; unit: string; unitPrice: string };
type Detail = {
  request: {
    id: string; number: string; status: string; urgency: string; intervention_type: string; description: string;
    location_text: string | null; desired_date: string | null; ownership_confirmed: boolean;
    services: { title: string } | null; vehicles: { brand: string; model: string; year: number | null } | null;
    customers: { users: { pi_username: string } | null } | null;
  };
  quote: {
    id: string; number: string; status: string; total_units: number; paid_units: number; conditions: string | null;
    items: { label: string; quantity: number; unit: string; unit_price_units: number }[];
  } | null;
  transitions: string[];
};

const emptyLine = (): Line => ({ label: '', quantity: '1', unit: 'unité', unitPrice: '' });
const priceText = (units: number) => String(units / UNITS_PER_PI).replace('.', ',');

export default function AdminRequest() {
  const { id } = useParams();
  const [d, setD] = useState<Detail | null>(null);
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [conditions, setConditions] = useState('');
  const [validDays, setValidDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentBanner, setSentBanner] = useState(false);
  const [draftBanner, setDraftBanner] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<Detail>(`/admin/requests/${id}`);
      setD(r);
      if (r.quote?.status === 'draft') {
        setLines(r.quote.items.map((i) => ({ label: i.label, quantity: String(i.quantity), unit: i.unit, unitPrice: priceText(i.unit_price_units) })));
        setConditions(r.quote.conditions ?? '');
      }
    } catch (e) {
      setError(errorText(e));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (error && !d) return <p role="alert" className="text-red-300">{error}</p>;
  if (!d) return <p className="text-steel-400">Chargement…</p>;
  const { request: r, quote: q } = d;

  const editable = !q || ['draft', 'refused', 'expired'].includes(q.status);
  const feeOk = r.status !== 'awaiting_payment';

  // Aperçu du total (affichage seulement : le serveur recalcule tout en entiers)
  let previewTotal = 0;
  let valid = lines.length > 0;
  for (const l of lines) {
    const price = parsePi(l.unitPrice);
    const qty = Number(l.quantity);
    if (!l.label.trim() || price === null || !Number.isInteger(qty) || qty < 1) { valid = false; continue; }
    previewTotal += qty * price;
  }

  const setLine = (i: number, patch: Partial<Line>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  const save = async (send: boolean) => {
    setBusy(true); setError(''); setSentBanner(false); setDraftBanner(false);
    try {
      await api('/admin/quotes', {
        body: {
          requestId: r.id, send, conditions: conditions || undefined, validDays: Number(validDays) || 7,
          items: lines.map((l) => ({ label: l.label.trim(), quantity: Number(l.quantity), unit: l.unit.trim() || 'unité', unitPrice: l.unitPrice.trim().replace(',', '.') })),
        },
      });
      if (send) setSentBanner(true);
      else setDraftBanner(true);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const quotePdf = async () => {
    setBusy(true); setError('');
    try { await downloadPdf(`/invoices/quotes/${q!.id}/link`); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const move = async (status: string) => {
    setBusy(true); setError('');
    try {
      await api(`/admin/requests/${r.id}/status`, { body: { status } });
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link to="/admin" className="text-sm text-steel-400">← Tableau de bord</Link>
      <div className="card space-y-1 text-sm">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-extrabold">{r.services?.title}</h1>
          <span className="shrink-0 rounded-full bg-gold-500/15 px-2 py-0.5 text-xs font-semibold text-gold-400">{STATUS_LABELS[r.status] ?? r.status}</span>
        </div>
        <p className="text-steel-400">{r.customers?.users?.pi_username} · {r.number}</p>
        <p>{r.vehicles ? `${r.vehicles.brand} ${r.vehicles.model} ${r.vehicles.year ?? ''}` : ''}</p>
        <p className="text-steel-300">{r.intervention_type === 'onsite' ? `Déplacement — ${r.location_text ?? ''}` : 'En atelier'} · urgence : {r.urgency}</p>
        {r.desired_date && <p className="text-steel-300">Date souhaitée : {r.desired_date}</p>}
        {r.description && <p className="text-steel-200">{r.description}</p>}
        {r.ownership_confirmed && <p className="text-xs text-green-300">Droit d’accès au véhicule confirmé par le client</p>}
      </div>

      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
      {sentBanner && <p role="status" className="rounded-xl bg-green-700 p-3 text-center font-bold text-white">Devis envoyé au client</p>}
      {draftBanner && <p role="status" className="rounded-xl bg-amber-600 p-3 text-center font-bold text-white">Brouillon enregistré : le client ne l'a PAS reçu. Appuyez sur « Envoyer au client ».</p>}

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Devis {q ? q.number : ''}</h2>
          {q && <span className="text-xs text-steel-400">{QUOTE_STATUS_LABELS[q.status]}</span>}
        </div>

        {editable ? (
          <>
            {lines.map((l, i) => (
              <div key={i} className="space-y-2 rounded-xl border border-night-700 p-3">
                <input className="input" placeholder="Désignation" value={l.label} maxLength={200} onChange={(e) => setLine(i, { label: e.target.value })} />
                <div className="grid grid-cols-3 gap-2">
                  <input className="input" placeholder="Qté" inputMode="numeric" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value.replace(/\D/g, '') })} />
                  <input className="input" placeholder="Unité" value={l.unit} maxLength={30} onChange={(e) => setLine(i, { unit: e.target.value })} />
                  <input className="input" placeholder="Prix (Pi)" inputMode="decimal" value={l.unitPrice} onChange={(e) => setLine(i, { unitPrice: e.target.value })} />
                </div>
                {lines.length > 1 && (
                  <button type="button" className="text-xs text-red-300 underline" onClick={() => setLines(lines.filter((_, k) => k !== i))}>Supprimer la ligne</button>
                )}
              </div>
            ))}
            <button type="button" className="text-sm text-gold-400 underline" onClick={() => setLines([...lines, emptyLine()])}>+ Ajouter une ligne</button>
            <textarea className="input" placeholder="Conditions (facultatif)" value={conditions} maxLength={2000} onChange={(e) => setConditions(e.target.value)} />
            <label className="flex items-center gap-2 text-sm text-steel-300">Validité (jours)
              <input className="input !w-20" inputMode="numeric" value={validDays} onChange={(e) => setValidDays(e.target.value.replace(/\D/g, ''))} />
            </label>
            <p className="flex justify-between font-bold"><span>Total</span><span>{valid ? formatPi(previewTotal) : '—'}</span></p>
            {!feeOk && <p className="text-sm text-red-300">Les frais de devis ne sont pas encore payés : le devis est impossible.</p>}
            {q?.status === 'draft' && !draftBanner && (
              <p className="rounded-xl bg-amber-600/90 p-3 text-center text-sm font-bold text-white">Brouillon non envoyé : le client ne voit pas encore ce devis.</p>
            )}
            <button className="btn-gold" disabled={busy || !valid || !feeOk} onClick={() => save(true)}>{busy ? 'Envoi…' : 'Envoyer au client'}</button>
            <button className="btn-ghost" disabled={busy || !valid || !feeOk} onClick={() => save(false)}>Enregistrer sans envoyer</button>
          </>
        ) : (
          q && (
            <div className="space-y-2 text-sm">
              {q.items.map((i, k) => (
                <p key={k} className="flex justify-between gap-3"><span>{i.label} ({i.quantity} {i.unit})</span><span>{formatPi(i.quantity * i.unit_price_units)}</span></p>
              ))}
              <p className="flex justify-between font-bold"><span>Total</span><span>{formatPi(q.total_units)}</span></p>
              {q.paid_units > 0 && <p className="flex justify-between text-steel-300"><span>Payé</span><span>{formatPi(q.paid_units)}</span></p>}
            </div>
          )
        )}
        {q && <button className="btn-ghost" disabled={busy} onClick={quotePdf}>Télécharger le devis {q.number} (PDF)</button>}
      </section>

      {d.transitions.length > 0 && (
        <section className="card space-y-2">
          <h2 className="font-bold">Faire avancer la demande</h2>
          {d.transitions.map((t) => (
            <button key={t} className="btn-ghost" disabled={busy} onClick={() => move(t)}>{STATUS_LABELS[t] ?? t}</button>
          ))}
          <p className="text-xs text-steel-500">Chaque changement notifie le client.</p>
        </section>
      )}
    </div>
  );
}
