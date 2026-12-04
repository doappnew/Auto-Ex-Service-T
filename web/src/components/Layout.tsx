import { Link, NavLink, Outlet } from 'react-router-dom';
import { Brand, Logo } from './Logo';
import { useAuth } from '../lib/auth';
import { useUnreadCount } from '../lib/unread';

const tabs = [
  { to: '/', label: 'Accueil', icon: '⌂' },
  { to: '/services', label: 'Services', icon: '▦' },
  { to: '/demandes', label: 'Demandes', icon: '☰' },
  { to: '/profil', label: 'Profil', icon: '☺' },
];

export default function Layout() {
  const { user } = useAuth();
  const unread = useUnreadCount(!!user);
  return (
    <div className="flex min-h-[100dvh] w-full flex-col">
      <header className="sticky top-0 z-20 border-b border-night-700 bg-night-950/95 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-3 py-2 md:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-2" aria-label="Accueil">
            <Logo size={40} />
            <span className="hidden min-[390px]:block"><Brand size="sm" /></span>
          </Link>
          <div className="flex min-w-0 items-center gap-2">
            {user && (
              <Link
                to="/profil"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-night-700 bg-night-800 px-3 py-1.5 text-xs font-semibold sm:text-sm"
                title="Mon profil"
              >
                <span aria-hidden className="text-gold-500">☺</span>
                <span>{user.pi_username}</span>
              </Link>
            )}
            <Link
              to="/notifications"
              aria-label={unread > 0 ? `Notifications : ${unread} non lue${unread > 1 ? 's' : ''}` : 'Notifications'}
              className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-night-700 bg-night-800 text-lg"
            >
              🔔
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[11px] font-extrabold leading-none text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-4 md:px-8">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-night-700 bg-night-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl justify-around py-2">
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
