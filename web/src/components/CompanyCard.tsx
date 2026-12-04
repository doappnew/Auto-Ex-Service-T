import { useEffect, useState } from 'react';
import { api } from '../lib/api';

type Company = { name?: string; phone?: string; email?: string; address?: string; hours?: string; about?: string };

/** « Nous contacter » : profil de l'entreprise, modifiable par le prestataire. N'affiche rien tant qu'il est vide. */
export default function CompanyCard() {
  const [c, setC] = useState<Company | null>(null);
  useEffect(() => {
    api<{ company: Company }>('/company').then((r) => setC(r.company)).catch(() => setC(null));
  }, []);
  if (!c || !Object.values(c).some((v) => v && v.trim())) return null;
  return (
    <section className="card space-y-1 text-sm" aria-label="Nous contacter">
      <h2 className="font-bold">Nous contacter{c.name ? ` — ${c.name}` : ''}</h2>
      {c.about && <p className="text-steel-200">{c.about}</p>}
      {c.phone && <p className="text-steel-300">Téléphone : <a className="underline" href={`tel:${c.phone.replace(/[^+\d]/g, '')}`}>{c.phone}</a></p>}
      {c.email && <p className="text-steel-300">E-mail : {c.email}</p>}
      {c.address && <p className="text-steel-300">Adresse : {c.address}</p>}
      {c.hours && <p className="text-steel-300">Horaires : {c.hours}</p>}
    </section>
  );
}
