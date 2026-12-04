import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';

const FIELDS = [
  ['name', 'Nom de l’entreprise', 80], ['phone', 'Téléphone', 40], ['email', 'E-mail', 120],
  ['address', 'Adresse / zone d’intervention', 200], ['hours', 'Horaires', 120],
] as const;

export default function AdminCompany() {
  const [v, setV] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);

  useEffect(() => {
    api<{ company: Record<string, string> }>('/company').then((r) => setV(r.company ?? {})).catch((e) => setError(errorText(e))).finally(() => setLoaded(true));
  }, []);
  const save = async () => {
    setBusy(true); setError(''); setOk(false);
    try { await api('/admin/company', { method: 'PUT', body: v }); setOk(true); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  if (!loaded) return <p className="text-steel-400">Chargement…</p>;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link to="/admin" className="text-sm text-steel-300 underline">← Tableau de bord</Link>
      <h1 className="text-xl font-extrabold">Profil de l’entreprise</h1>
      <p className="text-sm text-steel-300">Ces informations s’affichent à l’accueil, dans « Nous contacter ».</p>
      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-700 p-3 text-center font-bold text-white">Profil enregistré.</p>}
      <div className="card space-y-3">
        {FIELDS.map(([k, label, max]) => (
          <label key={k} className="block text-sm text-steel-300">{label}
            <input className="input mt-1" value={v[k] ?? ''} maxLength={max} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </label>
        ))}
        <label className="block text-sm text-steel-300">Présentation
          <textarea className="input mt-1 min-h-24" value={v.about ?? ''} maxLength={1000} onChange={(e) => setV({ ...v, about: e.target.value })} />
        </label>
        <button className="btn-gold" disabled={busy} onClick={save}>Enregistrer</button>
      </div>
    </div>
  );
}
