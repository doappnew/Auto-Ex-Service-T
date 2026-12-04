import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';

type Data = {
  served: number; max: number; closed: boolean; enabled: boolean; paymentsOk: number;
  payouts: { username: string; status: string; created_at: string }[];
};
const STATUS: Record<string, string> = { PENDING: 'En cours', COMPLETED: 'Reçu', FAILED: 'Échec' };

export default function AdminTests() {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const load = () => api<Data>('/admin/tests').then(setD).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

  const close = async () => {
    if (!window.confirm('Clôturer les tests ? Tous les boutons et messages de test disparaîtront pour tout le monde.')) return;
    try { await api('/admin/tests/close', { body: {} }); await load(); } catch (e) { setError(errorText(e)); }
  };

  if (error) return <p role="alert" className="text-red-300">{error}</p>;
  if (!d) return <p className="text-steel-400">Chargement…</p>;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link to="/admin" className="text-sm text-steel-300 underline">← Retour</Link>
      <h1 className="text-xl font-extrabold">Tests Testnet</h1>
      <div className="grid grid-cols-2 gap-3">
        <div className="card"><p className="text-xs text-steel-400">Pionniers servis</p><p className="text-2xl font-extrabold">{d.served} / {d.max}</p></div>
        <div className="card"><p className="text-xs text-steel-400">Paiements de test réussis</p><p className="text-2xl font-extrabold">{d.paymentsOk}</p></div>
      </div>
      <p className="text-sm text-steel-300">
        Test de réception : {d.closed ? 'clos' : d.enabled ? 'actif' : 'désactivé (TESTNET_PAYOUT ≠ 1)'}
      </p>
      <div className="space-y-2">
        {d.payouts.map((p, i) => (
          <div key={i} className="card flex items-center justify-between gap-2">
            <div><p className="font-bold">{p.username}</p><p className="text-xs text-steel-400">{new Date(p.created_at).toLocaleString('fr-FR')}</p></div>
            <span className="rounded-full bg-gold-500/15 px-2 py-0.5 text-xs font-semibold text-gold-400">{STATUS[p.status] ?? p.status}</span>
          </div>
        ))}
        {d.payouts.length === 0 && <p className="card text-center text-steel-400">Aucun envoi pour le moment.</p>}
      </div>
      <button className="btn-gold" onClick={close} disabled={d.closed}>{d.closed ? 'Tests clôturés' : 'Clôturer les tests'}</button>
    </div>
  );
}
