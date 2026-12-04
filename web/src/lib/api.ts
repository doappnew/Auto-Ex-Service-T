import { ERROR_TEXT } from './labels';
import { previewResponse } from './preview';

const TOKEN_KEY = 'aes_token';

export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
export const setToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* stockage indisponible */
  }
};

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const fake = previewResponse(path);
  if (fake !== undefined) return fake as T;
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'erreur_serveur');
  return data as T;
}

export const errorText = (e: unknown) =>
  e instanceof ApiError
    ? ERROR_TEXT[e.code] ?? 'Une erreur est survenue. Réessayez.'
    : (e as Error)?.message === 'annule'
      ? 'Paiement annulé.'
      : (e as Error)?.message?.startsWith('Mode aperçu')
        ? (e as Error).message
        : 'Une erreur est survenue. Réessayez.';
