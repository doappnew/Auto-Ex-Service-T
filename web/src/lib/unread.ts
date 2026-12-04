import { useEffect, useState } from 'react';
import { api } from './api';

const EVENT = 'aes:notifications-changed';
/** À appeler après avoir lu/marqué des notifications : met la cloche à jour tout de suite. */
export const refreshUnread = () => window.dispatchEvent(new Event(EVENT));

/** Nombre de notifications non lues, mis à jour toutes les 15 secondes et au retour dans l'application. */
export function useUnreadCount(enabled: boolean) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let stop = false;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      api<{ count: number }>('/notifications/unread-count').then((r) => !stop && setCount(r.count)).catch(() => {});
    };
    load();
    const t = setInterval(load, 15_000);
    document.addEventListener('visibilitychange', load);
    window.addEventListener(EVENT, load);
    return () => {
      stop = true;
      clearInterval(t);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener(EVENT, load);
    };
  }, [enabled]);
  return count;
}
