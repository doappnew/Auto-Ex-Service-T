/**
 * Montants en ENTIERS : 1 Pi = 10 000 000 unités (7 décimales de Pi).
 * Aucun calcul n'est fait sur des nombres décimaux.
 */
export const UNITS_PER_PI = 10_000_000;
const DECIMAL_RE = /^\d{1,9}(\.\d{1,7})?$/;

/** "0.5" ou "0,5" → 5000000. Lit le texte, sans passer par un décimal. */
export function parsePi(input: string): number {
  const s = String(input).trim().replace(',', '.');
  if (!DECIMAL_RE.test(s)) throw new Error('montant_invalide');
  const [int, frac = ''] = s.split('.');
  return Number(int) * UNITS_PER_PI + Number(frac.padEnd(7, '0'));
}

/** Montant renvoyé par l'API Pi (nombre) → unités entières, avec contrôle d'exactitude. */
export function piToUnits(amount: number): number {
  const units = Math.round(amount * UNITS_PER_PI);
  if (!Number.isSafeInteger(units) || Math.abs(units / UNITS_PER_PI - amount) > 1e-9) {
    throw new Error('montant_invalide');
  }
  return units;
}

/** Unités → nombre passé au SDK Pi (seul endroit où un décimal est inévitable). */
export const unitsToPi = (units: number): number => units / UNITS_PER_PI;

/** 5000000 → "0,5 Pi" */
export function formatPi(units: number): string {
  const int = Math.trunc(units / UNITS_PER_PI);
  const frac = String(units % UNITS_PER_PI).padStart(7, '0').replace(/0+$/, '');
  return `${frac ? `${int},${frac}` : int} Pi`;
}

export function lineTotal(quantity: number, unitPriceUnits: number): number {
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('quantite_invalide');
  const t = quantity * unitPriceUnits;
  if (!Number.isSafeInteger(t)) throw new Error('montant_invalide');
  return t;
}

/** Part de `total` en pourcentage entier, arrondie au-dessus, en arithmétique exacte. */
export function ceilPercent(total: number, percent: number): number {
  return Number((BigInt(total) * BigInt(percent) + 99n) / 100n);
}
