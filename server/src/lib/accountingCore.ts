// Calculs du bilan comptable : fonctions pures (sans base de données), donc testables.
// Tous les montants sont des entiers (1 Pi = 10 000 000 unités).

export type PayRow = { kind: 'quote_fee' | 'service'; amount_units: number; completed_at: string; service: string | null };

export type Report = {
  from: string;
  to: string;
  totalUnits: number;
  feeUnits: number;
  serviceUnits: number;
  paymentsCount: number;
  byService: { title: string; units: number; count: number }[];
  byDay: { date: string; units: number; count: number }[];
  quotesSent: number;
  quotesAccepted: number;
  quotesDeclined: number;
  requestsReceived: number;
  servicesDone: number;
  invoicesIssued: number;
  outstandingUnits: number;
  outstandingCount: number;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 366;

const dayStartUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null; // date inexistante
  return t;
};

/** Bornes d'une période en heure locale (décalage en minutes par rapport à UTC). `to` est inclus. */
export function periodBounds(from: string, to: string, offsetMin: number) {
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) return null;
  const a = dayStartUtc(from);
  const b = dayStartUtc(to);
  if (a === null || b === null || a > b) return null;
  const days = Math.round((b - a) / 86_400_000) + 1;
  if (days > MAX_DAYS) return null;
  return {
    startIso: new Date(a - offsetMin * 60_000).toISOString(),
    endIso: new Date(b + 86_400_000 - offsetMin * 60_000).toISOString(),
    days,
  };
}

/** Date locale (AAAA-MM-JJ) d'un instant UTC. */
export const localDate = (iso: string, offsetMin: number) => new Date(new Date(iso).getTime() + offsetMin * 60_000).toISOString().slice(0, 10);

export function summarizePayments(rows: PayRow[], offsetMin: number) {
  let total = 0, fee = 0, service = 0;
  const bySvc = new Map<string, { units: number; count: number }>();
  const byDay = new Map<string, { units: number; count: number }>();
  for (const r of rows) {
    const u = Number(r.amount_units);
    if (!Number.isSafeInteger(u) || u < 0) throw new Error('montant_invalide');
    total += u;
    if (r.kind === 'quote_fee') fee += u; else service += u;
    const title = r.kind === 'quote_fee' ? 'Frais de devis' : r.service ?? 'Prestation';
    const s = bySvc.get(title) ?? { units: 0, count: 0 };
    s.units += u; s.count += 1; bySvc.set(title, s);
    const day = localDate(r.completed_at, offsetMin);
    const d = byDay.get(day) ?? { units: 0, count: 0 };
    d.units += u; d.count += 1; byDay.set(day, d);
  }
  if (!Number.isSafeInteger(total)) throw new Error('montant_invalide');
  return {
    totalUnits: total, feeUnits: fee, serviceUnits: service, paymentsCount: rows.length,
    byService: [...bySvc.entries()].map(([title, v]) => ({ title, ...v })).sort((a, b) => b.units - a.units),
    byDay: [...byDay.entries()].map(([date, v]) => ({ date, ...v })).sort((a, b) => (a.date < b.date ? -1 : 1)),
  };
}
