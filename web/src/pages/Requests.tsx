import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';

type Req = {
  id: string;
  number: string;
  status: string;
  created_at: string;
  services: { title: string } | null;
  vehicles: { brand: string; model: string; year: number | null } | null;
};

export const STATUS_LABELS: Record<string, string> = {
  received: 'Demande reçue',
  analysis: 'Analyse en cours',
  quote_sent: 'Devis envoyé',
  quote_accepted: 'Devis accepté',
  payment_pending: 'Paiement en attente',
  payment_confirmed: 'Paiement confirmé',
  scheduled: 'Intervention programmée',
  in_progress: 'Intervention en cours',
  done: 'Intervention terminée',
  closed: 'Intervention clôturée',
  refused: 'Refusée',
  cancelled: 'Annulée',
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
    <div className="space-y-3">
      <h1 className="text-xl font-extrabold">Mes demandes</h1>
      {items.map((r) => (
        <div key={r.id} className="card">
          <div className="flex items-center justify-between">
            <span className="font-bold">{r.services?.title ?? 'Service'}</span>
            <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-xs font-semibold text-gold-400">{STATUS_LABELS[r.status] ?? r.status}</span>
          </div>
          <p className="mt-1 text-sm text-steel-400">
            {r.vehicles ? `${r.vehicles.brand} ${r.vehicles.model} ${r.vehicles.year ?? ''}` : ''} · {r.number}
          </p>
        </div>
      ))}
      {items.length === 0 && (
        <div className="card text-center">
          <p className="text-steel-300">Vous n’avez encore aucune demande.</p>
          <Link to="/services" className="btn-gold mt-3">Voir les services</Link>
        </div>
      )}
    </div>
  );
}
