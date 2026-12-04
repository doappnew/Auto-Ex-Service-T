import { useEffect, useState } from 'react';
import { api, errorText } from '../lib/api';
import ServiceCard, { type Service } from '../components/ServiceCard';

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
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <h1 className="text-xl font-extrabold sm:col-span-2 lg:col-span-3">Nos services</h1>
      {services.map((s) => <ServiceCard key={s.id} s={s} />)}
      {services.length === 0 && <p className="text-steel-400">Aucun service disponible pour le moment.</p>}
    </div>
  );
}
