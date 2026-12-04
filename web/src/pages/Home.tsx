import { useEffect, useState } from 'react';
import { api, errorText } from '../lib/api';
import { useAuth } from '../lib/auth';
import { TestnetBanner } from '../components/TestnetBlocks';
import CompanyCard from '../components/CompanyCard';
import HeroSlideshow from '../components/HeroSlideshow';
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
      <HeroSlideshow name={user?.pi_username} />

      <TestnetBanner />
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Nos services">
        <h2 className="font-bold sm:col-span-2 lg:col-span-3">Nos services</h2>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        {!services && !error && <p className="text-steel-400">Chargement…</p>}
        {services?.map((s) => <ServiceCard key={s.id} s={s} />)}
      </section>

      <CompanyCard />
    </div>
  );
}
