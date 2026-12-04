import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';
import { STATUS_LABELS } from '../lib/labels';

type Req = {
  id: string;
  number: string;
  status: string;
  created_at: string;
  services: { title: string } | null;
  vehicles: { brand: string; model: string; year: number | null } | null;
};

export default function Requests() {
  const [items, setItems] = useState<Req[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ requests: Req[] }>('/requests')
      .then((r) => setItems(r.requests))
      .catch((e) => setError(errorText(e)));
  }, []);

  if (error) return <p role="alert" className="text-red-300">{error}</p>;
  if (!items) return <p className="text-steel-400">Chargement…</p>;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-3">
      <h1 className="text-xl font-extrabold">Mes demandes</h1>
      {items.map((r) => (
        <Link key={r.id} to={`/demandes/${r.id}`} className="card block">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold">{r.services?.title ?? 'Service'}</span>
            <span className="shrink-0 rounded-full bg-gold-500/15 px-2 py-0.5 text-xs font-semibold text-gold-400">
              {STATUS_LABELS[r.status] ?? r.status}
            </span>
          </div>
          <p className="mt-1 text-sm text-steel-400">
            {r.vehicles ? `${r.vehicles.brand} ${r.vehicles.model} ${r.vehicles.year ?? ''}` : ''} · {r.number}
          </p>
        </Link>
      ))}
      {items.length === 0 && (
        <div className="card text-center">
          <p className="text-steel-300">Vous n’avez encore aucune demande.</p>
          <Link to="/" className="btn-gold mt-3">Voir les services</Link>
        </div>
      )}
    </div>
  );
}
