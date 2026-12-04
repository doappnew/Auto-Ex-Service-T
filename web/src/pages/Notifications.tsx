import { useEffect, useState } from 'react';
import { api, errorText } from '../lib/api';
import { refreshUnread } from '../lib/unread';

type N = { id: string; title: string; body: string | null; is_read: boolean; created_at: string };

export default function Notifications() {
  const [items, setItems] = useState<N[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ notifications: N[] }>('/notifications')
      .then((r) => {
        setItems(r.notifications);
        if (r.notifications.some((n) => !n.is_read)) api('/notifications/read', { body: {} }).then(refreshUnread).catch(() => {});
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  if (error) return <p role="alert" className="text-red-300">{error}</p>;
  if (!items) return <p className="text-steel-400">Chargement…</p>;
  return (
    <div className="mx-auto w-full max-w-2xl space-y-3">
      <h1 className="text-xl font-extrabold">Notifications</h1>
      {items.map((n) => (
        <div key={n.id} className={`card ${n.is_read ? '' : 'border-gold-500/60'}`}>
          <p className="font-bold">{n.title}</p>
          {n.body && <p className="text-sm text-steel-300">{n.body}</p>}
          <p className="mt-1 text-xs text-steel-500">{new Date(n.created_at).toLocaleString('fr-FR')}</p>
        </div>
      ))}
      {items.length === 0 && <p className="card text-center text-steel-400">Aucune notification.</p>}
    </div>
  );
}
