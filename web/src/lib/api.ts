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
  const token = getToken();
  const res = await fetch(`/api${path}`, {
    method: init.method ?? (init.body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'erreur_serveur');
  return data as T;
}

const MESSAGES: Record<string, string> = {
  non_authentifie: 'Veuillez vous reconnecter.',
  session_invalide: 'Session expirée, reconnectez-vous.',
  verification_pi_impossible: 'Vérification Pi impossible. Réessayez dans le Pi Browser.',
  droit_acces_a_confirmer: 'Vous devez confirmer votre droit d’accès au véhicule.',
  vehicule_introuvable: 'Véhicule introuvable.',
  montant_incorrect: 'Le montant ne correspond pas au devis.',
  devis_expire: 'Ce devis a expiré.',
  deja_paye: 'Ce devis est déjà payé.',
  paiement_deja_en_cours: 'Un paiement est déjà en cours pour ce devis.',
};
export const errorText = (e: unknown) =>
  e instanceof ApiError ? MESSAGES[e.code] ?? 'Une erreur est survenue. Réessayez.' : 'Une erreur est survenue. Réessayez.';
