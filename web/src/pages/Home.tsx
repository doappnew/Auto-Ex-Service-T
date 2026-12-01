import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';

const categories = [
  { icon: '🔑', label: 'Programmation de clés' },
  { icon: '🔒', label: 'Serrurerie automobile' },
  { icon: '🩺', label: 'Diagnostic électronique' },
  { icon: '🚚', label: 'Assistance automobile' },
];

export default function Home() {
  const { user } = useAuth();
  return (
    <div className="space-y-5">
      <section className="card bg-gradient-to-br from-night-800 to-night-900">
        <p className="text-sm text-steel-400">Bonjour {user?.pi_username}</p>
        <h1 className="mt-1 text-2xl font-extrabold leading-tight">
          Bienvenue sur <span className="text-gold-500">AUTO EXPERT SERVICES</span>
        </h1>
        <p className="mt-2 text-sm text-steel-300">Des services automobiles experts, rapides et fiables.</p>
        <Link to="/demande/nouvelle" className="btn-gold mt-4">Demander une intervention →</Link>
      </section>

      <section>
        <h2 className="mb-3 font-bold">Nos services principaux</h2>
        <div className="grid grid-cols-2 gap-3">
          {categories.map((c) => (
            <Link key={c.label} to="/services" className="card flex flex-col items-center gap-2 py-4 text-center text-sm font-semibold">
              <span className="text-2xl">{c.icon}</span>
              {c.label}
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
