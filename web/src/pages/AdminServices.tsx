import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText } from '../lib/api';

export type AdminService = {
  id: string; title: string; description: string; conditions: string | null; image_url: string | null;
  requires_ownership_check: boolean; is_active: boolean; position: number; category_id: string;
};
export type Category = { id: string; name: string };

export default function AdminServices() {
  const nav = useNavigate();
  const [d, setD] = useState<{ services: AdminService[]; categories: Category[] } | null>(null);
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => api<{ services: AdminService[]; categories: Category[] }>('/admin/services').then((r) => { setD(r); setCategoryId((c) => c || r.categories[0]?.id || ''); }).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

  const toggle = async (s: AdminService) => {
    setBusy(true); setError('');
    try { await api(`/admin/services/${s.id}`, { method: 'PATCH', body: { isActive: !s.is_active } }); await load(); }
    catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const create = async () => {
    setBusy(true); setError('');
    try { const r = await api<{ id: string }>('/admin/services/new', { body: { title, categoryId } }); nav(`/admin/services/${r.id}`); }
    catch (e) { setError(errorText(e)); setBusy(false); }
  };

  if (!d) return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-steel-400">Chargement…</p>;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link to="/admin" className="text-sm text-steel-300 underline">← Tableau de bord</Link>
      <h1 className="text-xl font-extrabold">Services et photos</h1>
      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
      {d.services.map((s) => (
        <div key={s.id} className="card flex items-center gap-3">
          {s.image_url ? <img src={s.image_url} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" /> : <div className="h-16 w-16 shrink-0 rounded-lg bg-night-800" />}
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight">{s.title}</p>
            <p className={`text-xs ${s.is_active ? 'text-green-300' : 'text-amber-300'}`}>{s.is_active ? 'Visible par les clients' : 'Masqué'}</p>
          </div>
          <div className="flex shrink-0 flex-col gap-1">
            <Link to={`/admin/services/${s.id}`} className="btn-ghost !px-3 !py-1 text-sm">Modifier</Link>
            <button className="text-xs text-steel-300 underline" disabled={busy} onClick={() => toggle(s)}>{s.is_active ? 'Masquer' : 'Afficher'}</button>
          </div>
        </div>
      ))}
      <div className="card space-y-2">
        <h2 className="font-bold">Ajouter un service</h2>
        <input className="input" placeholder="Nom du service" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="btn-gold" disabled={busy || !title.trim() || !categoryId} onClick={create}>Créer et modifier</button>
        <p className="text-xs text-steel-400">Le nouveau service reste masqué tant que vous ne l’avez pas affiché.</p>
      </div>
    </div>
  );
}
