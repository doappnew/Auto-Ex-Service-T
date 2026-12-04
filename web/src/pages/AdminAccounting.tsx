import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { downloadPdf } from '../lib/pdf';
import { formatPi } from '../lib/money';

type Report = {
  from: string; to: string; totalUnits: number; feeUnits: number; serviceUnits: number; paymentsCount: number;
  byService: { title: string; units: number; count: number }[]; byDay: { date: string; units: number; count: number }[];
  quotesSent: number; quotesAccepted: number; quotesDeclined: number; requestsReceived: number; servicesDone: number;
  invoicesIssued: number; outstandingUnits: number; outstandingCount: number;
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
const monthStart = () => { const d = new Date(); d.setDate(1); return ymd(d); };
const fr = (s: string) => s.split('-').reverse().join('/');

const PRESETS = [
  { id: '7', label: '7 jours', range: () => [daysAgo(6), ymd(new Date())] },
  { id: '30', label: '1 mois (30 jours)', range: () => [daysAgo(29), ymd(new Date())] },
  { id: 'month', label: 'Ce mois-ci', range: () => [monthStart(), ymd(new Date())] },
  { id: 'custom', label: 'Choisir les dates', range: () => [daysAgo(6), ymd(new Date())] },
] as const;

export default function AdminAccounting() {
  const [preset, setPreset] = useState<string>('7');
  const [[from, to], setRange] = useState<[string, string]>(() => PRESETS[0].range() as [string, string]);
  const [r, setR] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    api<{ report: Report }>(`/admin/accounting?from=${from}&to=${to}`).then((x) => setR(x.report)).catch((e) => { setR(null); setError(errorText(e)); });
  }, [from, to]);
  useEffect(load, [load]);

  const pick = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id)!;
    if (id !== 'custom') setRange(p.range() as [string, string]);
  };
  const pdf = async () => {
    setBusy(true); setError('');
    try { await downloadPdf('/invoices/reports/link', { from, to }); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link to="/admin" className="text-sm text-steel-300 underline">← Tableau de bord</Link>
      <h1 className="text-xl font-extrabold">Bilan comptable</h1>

      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button key={p.id} onClick={() => pick(p.id)} className={`rounded-full border px-3 py-1.5 text-sm font-semibold ${preset === p.id ? 'border-gold-500 bg-gold-500/15 text-gold-400' : 'border-night-700 text-steel-300'}`}>{p.label}</button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="card grid grid-cols-2 gap-3">
          <label className="text-sm text-steel-300">Du<input type="date" className="input mt-1" value={from} max={to} onChange={(e) => setRange([e.target.value, to])} /></label>
          <label className="text-sm text-steel-300">Au<input type="date" className="input mt-1" value={to} min={from} onChange={(e) => setRange([from, e.target.value])} /></label>
        </div>
      )}
      <p className="text-sm text-steel-300">Période : du {fr(from)} au {fr(to)} (jours inclus)</p>
      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}

      {r && (
        <>
          <div className="card text-center">
            <p className="text-xs text-steel-400">Total encaissé</p>
            <p className="text-3xl font-extrabold text-gold-400">{formatPi(r.totalUnits)}</p>
            <p className="text-xs text-steel-400">{r.paymentsCount} paiement{r.paymentsCount > 1 ? 's' : ''} confirmé{r.paymentsCount > 1 ? 's' : ''}</p>
          </div>
          <Table title="Encaissements" rows={[['Frais de devis', formatPi(r.feeUnits)], ['Paiements de prestations', formatPi(r.serviceUnits)]]} />
          <Table title="Activité" rows={[
            ['Demandes reçues', String(r.requestsReceived)], ['Devis envoyés', String(r.quotesSent)], ['Devis acceptés', String(r.quotesAccepted)],
            ['Devis déclinés', String(r.quotesDeclined)], ['Prestations terminées', String(r.servicesDone)], ['Factures émises', String(r.invoicesIssued)],
          ]} />
          <Table title="À encaisser (à ce jour)" rows={[['Devis acceptés non soldés', String(r.outstandingCount)], ['Montant restant dû', formatPi(r.outstandingUnits)]]} />
          <Table title="Par service" rows={r.byService.map((s) => [`${s.title} (${s.count})`, formatPi(s.units)])} empty="Aucun encaissement sur la période." />
          <Table title="Par jour" rows={r.byDay.map((d) => [`${fr(d.date)} (${d.count})`, formatPi(d.units)])} empty="Aucun encaissement sur la période." />
          <button className="btn-gold" disabled={busy} onClick={pdf}>{busy ? 'Préparation…' : 'Télécharger le bilan (PDF)'}</button>
        </>
      )}
    </div>
  );
}

function Table({ title, rows, empty }: { title: string; rows: string[][]; empty?: string }) {
  return (
    <section className="card space-y-1 text-sm">
      <h2 className="font-bold">{title}</h2>
      {rows.length === 0 && <p className="text-steel-400">{empty}</p>}
      {rows.map(([k, v], i) => (
        <p key={i} className="flex justify-between gap-3 text-steel-200"><span>{k}</span><span className="font-semibold">{v}</span></p>
      ))}
    </section>
  );
}
