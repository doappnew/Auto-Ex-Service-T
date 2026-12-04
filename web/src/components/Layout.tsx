import { Link, NavLink, Outlet } from 'react-router-dom';
import { Brand, Logo } from './Logo';
import { useAuth } from '../lib/auth';

const tabs = [
  { to: '/', label: 'Accueil', icon: '⌂' },
  { to: '/services', label: 'Services', icon: '▦' },
  { to: '/demandes', label: 'Demandes', icon: '☰' },
  { to: '/profil', label: 'Profil', icon: '☺' },
];

export default function Layout() {
  const { user } = useAuth();
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col">
      <header className="relative flex items-center justify-center border-b border-night-800 px-4 py-3">
        <div className="flex items-center gap-2">
          <Logo size={36} />
          <Brand size="sm" />
        </div>
        <Link to="/notifications" aria-label="Notifications" className="absolute right-4 text-xl">🔔</Link>
      </header>
      <main className="flex-1 px-4 pb-24 pt-4">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-night-700 bg-night-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-md justify-around py-2">
          {tabs.map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-semibold ${isActive ? 'text-gold-500' : 'text-steel-400'}`
              }
            >
              <span className="text-lg leading-none">{t.icon}</span>
              {t.label}
            </NavLink>
          ))}
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={({ isActive }) => `flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-semibold ${isActive ? 'text-gold-500' : 'text-steel-400'}`}>
              <span className="text-lg leading-none">⚙</span>Admin
            </NavLink>
          )}
        </div>
      </nav>
    </div>
  );
}
