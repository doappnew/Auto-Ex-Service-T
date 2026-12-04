import { useEffect, useState } from 'react';

const SLIDES = [
  ['programmation-cles', 'Programmation de clés'],
  ['ouverture-vehicules-bloques', 'Ouverture de véhicules'],
  ['diagnostic-electronique', 'Diagnostic électronique'],
  ['fabrication-cles-perdues', 'Clés perdues'],
  ['programmation-telecommande', 'Télécommande'],
  ['diagnostic-antidemarrage', 'Antidémarrage'],
  ['reparation-serrure', 'Réparation de serrure'],
  ['programmation-calculateur', 'Calculateur'],
  ['reproduction-cles', 'Reproduction de clés'],
  ['assistance-automobile', 'Assistance automobile'],
] as const;

const DURATION = 3800;

/** Petite démonstration animée : les images des services défilent en fondu, avec un léger zoom. */
export default function HeroSlideshow({ name }: { name?: string }) {
  const [i, setI] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % SLIDES.length), DURATION);
    return () => clearInterval(t);
  }, []);

  return (
    <section className="relative -mx-4 h-56 overflow-hidden bg-night-950 sm:mx-0 sm:h-72 sm:rounded-2xl md:h-80" aria-label="Démonstration de nos services">
      {SLIDES.map(([slug], k) => (
        <img
          key={slug}
          src={`/services/${slug}.jpg`}
          alt=""
          loading={k < 2 ? 'eager' : 'lazy'}
          className={`kenburns absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${k === i ? 'opacity-100' : 'opacity-0'}`}
          style={{ animationDuration: `${DURATION * 2}ms` }}
        />
      ))}
      <div className="absolute inset-0 bg-gradient-to-t from-night-950/90 via-night-950/25 to-night-950/40" />
      <div className="absolute inset-x-0 top-0 p-4">
        {name && <p className="text-xs text-steel-300 drop-shadow">Bonjour, {name}</p>}
        <h1 className="text-lg font-extrabold leading-tight drop-shadow sm:text-2xl">
          <span className="text-gold-500">AUTO EXPERT</span> SERVICES
        </h1>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4">
        <p className="rounded-full bg-night-950/60 px-3 py-1 text-xs font-semibold backdrop-blur">{SLIDES[i][1]}</p>
        <div className="flex gap-1" aria-hidden>
          {SLIDES.map((_, k) => (
            <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? 'w-5 bg-gold-500' : 'w-1.5 bg-white/50'}`} />
          ))}
        </div>
      </div>
    </section>
  );
}
