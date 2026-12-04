import { useEffect, useState } from 'react';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { TestnetBanner } from '../components/TestnetBlocks';
import ServiceCard, { type Service } from '../components/ServiceCard';

export default function Home() {
  const { user } = useAuth();
  const [services, setServices] = useState<Service[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ services: Service[] }>('/services')
      .then((r) => setServices(r.services))
      .catch((e) => setError(errorText(e)));
  }, []);

  return (
    <div className="space-y-5">
      <section className="card bg-gradient-to-br from-night-800 to-night-900">
        <p className="text-sm text-steel-400">Bonjour {user?.pi_username}</p>
        <h1 className="mt-1 text-2xl font-extrabold leading-tight">
          Bienvenue sur <span className="text-gold-500">AUTO EXPERT SERVICES</span>
        </h1>
        <p className="mt-2 text-sm text-steel-300">
          Choisissez un service et demandez votre devis : nous vous communiquons le prix en Pi avant toute intervention.
        </p>
      </section>

      <TestnetBanner />
      <section className="space-y-4" aria-label="Nos services">
        <h2 className="font-bold">Nos services</h2>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        {!services && !error && <p className="text-steel-400">Chargement…</p>}
        {services?.map((s) => <ServiceCard key={s.id} s={s} />)}
      </section>
    </div>
  );
}
