/** Montants en entiers : 1 Pi = 10 000 000 unités. Le serveur reste seul juge des montants. */
export const UNITS_PER_PI = 10_000_000;

export function formatPi(units: number): string {
  const int = Math.trunc(units / UNITS_PER_PI);
  const frac = String(units % UNITS_PER_PI).padStart(7, '0').replace(/0+$/, '');
  return `${frac ? `${int},${frac}` : int} Pi`;
}

/** "12,5" → 125000000, ou null si invalide. Lit le texte, sans décimal. */
export function parsePi(input: string): number | null {
  const s = input.trim().replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,7})?$/.test(s)) return null;
  const [i, f = ''] = s.split('.');
  return Number(i) * UNITS_PER_PI + Number(f.padEnd(7, '0'));
}

export const unitsToPi = (units: number) => units / UNITS_PER_PI;
