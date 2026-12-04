import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, errorText, uploadImage } from '../lib/api';
import { shrinkImage } from '../lib/image';
import type { AdminService, Category } from './AdminServices';

export default function AdminServiceEdit() {
  const { id } = useParams();
  const [svc, setSvc] = useState<AdminService | null>(null);
  const [cats, setCats] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [conditions, setConditions] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [ownership, setOwnership] = useState(false);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ services: AdminService[]; categories: Category[] }>('/admin/services').then((r) => {
      const s = r.services.find((x) => x.id === id);
      if (!s) return setError('Service introuvable.');
      setSvc(s); setCats(r.categories); setTitle(s.title); setDescription(s.description); setConditions(s.conditions ?? '');
      setCategoryId(s.category_id); setOwnership(s.requires_ownership_check); setActive(s.is_active);
    }).catch((e) => setError(errorText(e)));
  }, [id]);

  const save = async () => {
    setBusy(true); setError(''); setOk('');
    try {
      await api(`/admin/services/${id}`, { method: 'PATCH', body: { title, description, conditions: conditions.trim() || null, categoryId, requiresOwnershipCheck: ownership, isActive: active } });
      setOk('Modifications enregistrées.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };

  const onPhoto = async (f?: File) => {
    if (!f) return;
    setBusy(true); setError(''); setOk('');
    try {
      const r = await uploadImage<{ imageUrl: string }>(`/admin/services/${id}/image`, await shrinkImage(f));
      setSvc((s) => (s ? { ...s, image_url: r.imageUrl } : s));
      setOk('Photo enregistrée.');
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); if (file.current) file.current.value = ''; }
  };

  if (!svc) return error ? <p role="alert" className="text-red-300">{error}</p> : <p className="text-steel-400">Chargement…</p>;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <Link to="/admin/services" className="text-sm text-steel-300 underline">← Services</Link>
      <h1 className="text-xl font-extrabold">Modifier le service</h1>
      {error && <p role="alert" className="rounded-xl bg-red-950/60 p-3 text-sm text-red-200">{error}</p>}
      {ok && <p role="status" className="rounded-xl bg-green-700 p-3 text-center font-bold text-white">{ok}</p>}

      <div className="card space-y-3">
        <h2 className="font-bold">Photo</h2>
        {svc.image_url ? <img src={svc.image_url} alt="" className="aspect-video w-full rounded-xl object-cover" /> : <div className="aspect-video w-full rounded-xl bg-night-800" />}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => onPhoto(e.target.files?.[0])} />
        <button className="btn-ghost" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Envoi…' : 'Changer la photo'}</button>
        <p className="text-xs text-steel-400">La photo est réduite automatiquement avant l’envoi.</p>
      </div>

      <div className="card space-y-3">
        <input className="input" placeholder="Nom du service" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <textarea className="input min-h-28" placeholder="Description" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} />
        <textarea className="input" placeholder="Conditions (facultatif)" value={conditions} maxLength={1000} onChange={(e) => setConditions(e.target.value)} />
        <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ownership} onChange={(e) => setOwnership(e.target.checked)} /> Exiger la confirmation du droit d’accès au véhicule</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Visible par les clients</label>
        <button className="btn-gold" disabled={busy || !title.trim()} onClick={save}>Enregistrer</button>
      </div>
    </div>
  );
}
