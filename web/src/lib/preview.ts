// Mode aperçu : navigation de démonstration, 100 % côté navigateur.
// Aucun jeton, aucune écriture en base, aucun paiement. Les données affichées sont fictives
// (sauf le catalogue des services, lu normalement). Réservé à la vérification visuelle.
const KEY = 'aes_preview';

export type PreviewRole = 'customer' | 'admin';

export const getPreview = (): PreviewRole | null => {
  try {
    const v = sessionStorage.getItem(KEY);
    return v === 'customer' || v === 'admin' ? v : null;
  } catch {
    return null;
  }
};
export const setPreview = (r: PreviewRole | null) => {
  try {
    if (r) sessionStorage.setItem(KEY, r);
    else sessionStorage.removeItem(KEY);
  } catch {
    /* stockage indisponible */
  }
};

export const previewUser = (r: PreviewRole) => ({
  id: 'apercu',
  pi_username: r === 'admin' ? 'apercu_admin' : 'apercu_client',
  role: r,
});

const U = 10_000_000; // 1 Pi en unités
const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();
const vehicle = { brand: 'Peugeot', model: '308', year: 2018 };

const quote = {
  id: 'q1', number: 'DV-0001', status: 'sent', total_units: 12 * U, paid_units: 0, payment_mode: null,
  conditions: 'Devis valable 7 jours. Intervention après confirmation du paiement.', valid_until: iso(-60 * 24 * 7),
  items: [
    { id: 'i1', label: 'Programmation de la clé', quantity: 1, unit: 'unité', unit_price_units: 8 * U },
    { id: 'i2', label: 'Clé électronique vierge', quantity: 1, unit: 'unité', unit_price_units: 3 * U },
    { id: 'i3', label: 'Déplacement', quantity: 1, unit: 'forfait', unit_price_units: 1 * U },
  ],
  due_units: null, deposit_preview_units: Math.ceil(12 * U * 0.3),
};

const requests = [
  { id: 'r1', number: 'DEM-0001', status: 'quote_sent', created_at: iso(120), services: { title: 'Programmation de clés' }, vehicles: vehicle },
  { id: 'r2', number: 'DEM-0002', status: 'in_progress', created_at: iso(60 * 30), services: { title: 'Diagnostic électronique' }, vehicles: { brand: 'Renault', model: 'Clio', year: 2015 } },
  { id: 'r3', number: 'DEM-0003', status: 'awaiting_payment', created_at: iso(10), services: { title: 'Ouverture de véhicules bloqués' }, vehicles: vehicle },
];

const detail = (id: string) => {
  const r = requests.find((x) => x.id === id) ?? requests[0];
  return {
    request: { ...r, fee_units: U / 2, fee_paid: r.status !== 'awaiting_payment' },
    quote: r.status === 'quote_sent' ? quote : null,
    payments: r.status === 'awaiting_payment' ? [] : [{ id: 'p1', kind: 'quote_fee', amount_units: U / 2, completed_at: iso(110) }],
    invoice: null,
    deposit_percent: 30,
  };
};

const adminReqs = requests.map((r) => ({ ...r, customers: { users: { pi_username: 'apercu_client' } } }));

export function previewResponse(path: string): unknown | undefined {
  const role = getPreview();
  if (!role) return undefined;
  const p = path.split('?')[0];
  if (p === '/services' || p === '/categories') return undefined; // vraies données
  if (p === '/auth/me') return { user: previewUser(role) };
  if (p === '/vehicles') return { vehicles: [{ id: 'v1', ...vehicle }] };
  if (p === '/requests') return { requests };
  if (p.startsWith('/requests/')) return detail(p.split('/')[2]);
  if (p === '/notifications')
    return { notifications: [
      { id: 'n1', title: 'Devis reçu', body: 'Votre devis DV-0001 est disponible.', is_read: false, created_at: iso(30) },
      { id: 'n2', title: 'Demande reçue', body: 'Votre demande DEM-0002 a bien été reçue.', is_read: true, created_at: iso(60 * 29) },
    ] };
  if (p === '/testnet-status') return { available: true, received: false, closed: false };
  if (p === '/admin/tests')
    return { served: 2, max: 5, closed: false, enabled: true, paymentsOk: 3,
      payouts: [{ username: 'pionnier_1', status: 'COMPLETED', created_at: iso(300) }, { username: 'pionnier_2', status: 'PENDING', created_at: iso(5) }] };
  if (p === '/admin/stats')
    return { clients: 12, requests: 27, pending: 4, inProgress: 3, done: 15, quotesSent: 9, paymentsConfirmed: 18,
      revenue: { feeUnits: 9 * U, serviceUnits: 140 * U, totalUnits: 149 * U } };
  if (p === '/admin/requests') return { requests: adminReqs };
  if (p.startsWith('/admin/requests/') && !p.endsWith('/status'))
    return { request: { ...adminReqs[0], urgency: 'normal', intervention_type: 'Sur site', description: 'Clé perdue, besoin d’une clé neuve.', location_text: 'Cotonou', desired_date: null, ownership_confirmed: true },
      quote: null, transitions: ['analysis', 'refused'] };
  return {}; // actions (envoi, statut…) : aucune écriture en mode aperçu
}
