import { Link } from 'react-router-dom';

export type Service = {
  id: string;
  slug: string;
  title: string;
  description: string;
  conditions: string | null;
  image_url: string | null;
  indicative_price_pi: number | null;
  requires_ownership_check: boolean;
  service_categories: { name: string } | null;
};

export default function ServiceCard({ s }: { s: Service }) {
  return (
    <article className="card overflow-hidden p-0">
      {s.image_url && (
        <img src={s.image_url} alt={s.title} loading="lazy" className="h-44 w-full object-cover" />
      )}
      <div className="space-y-2 p-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-steel-500">{s.service_categories?.name}</div>
        <h2 className="text-lg font-bold">{s.title}</h2>
        <p className="text-sm text-steel-300">{s.description}</p>
        {s.conditions && <p className="text-xs text-steel-500">{s.conditions}</p>}
        {s.indicative_price_pi != null && (
          <p className="font-bold text-gold-500">À partir de {s.indicative_price_pi} Pi</p>
        )}
        <Link to={`/demande/nouvelle?service=${s.id}`} className="btn-gold mt-2">
          Demander un devis
        </Link>
      </div>
    </article>
  );
}
