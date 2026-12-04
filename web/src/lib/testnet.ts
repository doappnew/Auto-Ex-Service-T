import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export type TestnetStatus = { available: boolean; received: boolean; closed: boolean };

/** État des tests Testnet : pilote l'affichage des blocs, de la bannière et du bouton. */
export function useTestnetStatus() {
  const [status, setStatus] = useState<TestnetStatus | null>(null);
  const reload = useCallback(() => {
    api<TestnetStatus>('/testnet-status').then(setStatus).catch(() => setStatus(null));
  }, []);
  useEffect(reload, [reload]);
  return { status, reload };
}
