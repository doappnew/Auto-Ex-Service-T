import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { STATUS_LABELS } from '../lib/labels';
import { formatPi } from '../lib/money';

type Stats = {
  clients: number; requests: number; pending: number; inProgress: number; done: number;
  quotesSent: number; paymentsConfirmed: number;
  revenue: { feeUnits: number; serviceUnits: number; totalUnits: number };
};
type Req = {
  id: string; number: string; status: string; created_at: string;
  services: { title: string } | null; vehicles: { brand: string; model: string } | null;
  customers: { users: { pi_username: string } | null } | null;
};

export default function Admin() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api<Stats>('/admin/stats'), api<{ requests: Req[] }>('/admin/requests')])
      .then(([s, r]) => { setStats(s); setReqs(r.requests); })
      .catch((e) => setError(errorText(e)));
  }, []);

  if (error) return <p role="alert" className="text-red-300">{error}</p>;
  if (!stats || !reqs) return <p className="text-steel-400">Chargement…</p>;

  const tiles: [string, string][] = [
    ['Clients', String(stats.clients)],
    ['Demandes', String(stats.requests)],
    ['En attente', String(stats.pending)],
    ['En cours', String(stats.inProgress)],
    ['Terminées', String(stats.done)],
    ['Devis envoyés', String(stats.quotesSent)],
    ['Paiements confirmés', String(stats.paymentsConfirmed)],
  ];

  return (
    <div className="space-y-5">
      <h1 className="text-xl font-extrabold">Espace administrateur</h1>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Link to="/admin/comptabilite" className="btn-gold text-center">Bilan comptable</Link>
        <Link to="/admin/services" className="btn-ghost text-center">Services et photos</Link>
        <Link to="/admin/profil-entreprise" className="btn-ghost text-center">Profil de l’entreprise</Link>
      </div>
      <Link to="/admin/tests" className="btn-ghost">Tests Testnet</Link>
      <div className="grid grid-cols-2 gap-3">
        {tiles.map(([k, v]) => (
          <div key={k} className="card">
            <p className="text-xs text-steel-400">{k}</p>
            <p className="text-2xl font-extrabold">{v}</p>
          </div>
        ))}
      </div>

      <section className="card space-y-2">
        <h2 className="font-bold">Revenus</h2>
        <Row k="Frais de devis" v={formatPi(stats.revenue.feeUnits)} />
        <Row k="Paiements de prestation" v={formatPi(stats.revenue.serviceUnits)} />
        <div className="border-t border-night-700 pt-2"><Row k="Total encaissé" v={formatPi(stats.revenue.totalUnits)} bold /></div>
      </section>

      <section className="space-y-3">
        <h2 className="font-bold">Demandes</h2>
        {reqs.map((r) => (
          <Link key={r.id} to={`/admin/demandes/${r.id}`} className="card block">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold">{r.services?.title}</span>
              <span className="shrink-0 rounded-full bg-gold-500/15 px-2 py-0.5 text-xs font-semibold text-gold-400">{STATUS_LABELS[r.status] ?? r.status}</span>
            </div>
            <p className="mt-1 text-sm text-steel-400">
              {r.customers?.users?.pi_username} · {r.vehicles ? `${r.vehicles.brand} ${r.vehicles.model}` : ''} · {r.number}
            </p>
          </Link>
        ))}
        {reqs.length === 0 && <p className="card text-center text-steel-400">Aucune demande pour le moment.</p>}
      </section>
    </div>
  );
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between text-sm ${bold ? 'font-bold' : 'text-steel-300'}`}><span>{k}</span><span>{v}</span></div>
  );
}
