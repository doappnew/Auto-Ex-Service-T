import { config } from '../config.js';
import { db } from './db.js';
import { periodBounds, summarizePayments, type PayRow, type Report } from './accountingCore.js';

export class BadPeriod extends Error {}

/** Bilan financier d'une période (jours locaux, bornes incluses). Base : paiements confirmés. */
export async function buildReport(from: string, to: string): Promise<Report> {
  const b = periodBounds(from, to, config.reportUtcOffsetMinutes);
  if (!b) throw new BadPeriod();
  const { startIso, endIso } = b;
  const count = async (table: string, f: (q: any) => any) => {
    const { count: n, error } = await f(db.from(table).select('id', { count: 'exact', head: true }));
    if (error) throw new Error('lecture_impossible');
    return n ?? 0;
  };

  const { data: pays, error } = await db
    .from('payments')
    .select('kind, amount_units, completed_at, quotes(service_requests(services(title))), service_requests(services(title))')
    .eq('status', 'completed')
    .gte('completed_at', startIso)
    .lt('completed_at', endIso);
  if (error) throw new Error('lecture_impossible');
  const rows: PayRow[] = (pays ?? []).map((p: any) => ({
    kind: p.kind,
    amount_units: Number(p.amount_units),
    completed_at: p.completed_at,
    service: p.quotes?.service_requests?.services?.title ?? p.service_requests?.services?.title ?? null,
  }));

  const [quotesSent, quotesAccepted, quotesDeclined, requestsReceived, servicesDone, invoicesIssued] = await Promise.all([
    count('quotes', (q) => q.gte('sent_at', startIso).lt('sent_at', endIso)),
    count('quotes', (q) => q.in('status', ['accepted', 'partially_paid', 'paid']).gte('answered_at', startIso).lt('answered_at', endIso)),
    count('quotes', (q) => q.eq('status', 'refused').gte('answered_at', startIso).lt('answered_at', endIso)),
    count('service_requests', (q) => q.eq('fee_paid', true).gte('created_at', startIso).lt('created_at', endIso)),
    count('service_requests', (q) => q.in('status', ['done', 'closed']).gte('updated_at', startIso).lt('updated_at', endIso)),
    count('invoices', (q) => q.gte('issued_at', startIso).lt('issued_at', endIso)),
  ]);

  // Soldes restant dus à ce jour (devis acceptés, pas encore entièrement payés)
  const { data: open } = await db.from('quotes').select('total_units, paid_units').in('status', ['accepted', 'partially_paid']);
  const outstandingUnits = (open ?? []).reduce((s: number, q: any) => s + (Number(q.total_units) - Number(q.paid_units)), 0);

  return {
    from, to, ...summarizePayments(rows, config.reportUtcOffsetMinutes),
    quotesSent, quotesAccepted, quotesDeclined, requestsReceived, servicesDone, invoicesIssued,
    outstandingUnits, outstandingCount: (open ?? []).length,
  };
}
