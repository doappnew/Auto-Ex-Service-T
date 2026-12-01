import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../lib/api';

type Service = {
  id: string;
  slug: string;
  title: string;
  description: string;
  conditions: string | null;
  indicative_price_pi: number | null;
  service_categories: { name: string } | null;
};

export default function Services() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ services: Service[] }>('/services')
      .then((r) => setServices(r.services))
      .catch((e) => setError(errorText(e)));
  }, []);

  if (error) return <p role="alert" className="text-red-300">{error}</p>;
  if (!services) return <p className="text-steel-400">Chargement…</p>;

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-extrabold">Nos services</h1>
      {services.map((s) => (
        <article key={s.id} className="card space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wide text-steel-500">{s.service_categories?.name}</div>
          <h2 className="font-bold">{s.title}</h2>
          <p className="text-sm text-steel-300">{s.description}</p>
          {s.conditions && <p className="text-xs text-steel-500">{s.conditions}</p>}
          <div className="flex items-center justify-between pt-1">
            {s.indicative_price_pi != null ? (
              <span className="font-bold text-gold-500">À partir de {s.indicative_price_pi} Pi</span>
            ) : <span />}
            <Link to={`/demande/nouvelle?service=${s.id}`} className="rounded-full bg-gold-500 px-4 py-2 text-sm font-bold text-night-950">
              Demander ce service
            </Link>
          </div>
        </article>
      ))}
      {services.length === 0 && <p className="text-steel-400">Aucun service disponible pour le moment.</p>}
    </div>
  );
}
