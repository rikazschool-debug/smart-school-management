import type { Row } from '@/components/crud-page';
import { displayAcademicYear } from '@/lib/academic-year';

/** Historical documents must distinguish stored Hijri years from similarly formatted Gregorian ones. */
export function receiptYearLabel(name: string): string {
  const first = Number(name.match(/\d{4}/)?.[0]);
  const display = displayAcademicYear(name);
  return first > 0 && first < 1700 ? `${name} هـ (${display})` : display;
}

/** Frozen fee years take precedence over the academic year containing the payment date. */
export function receiptAcademicYears(receipt: Row): string[] {
  const snapshot = receipt['snapshot'] ?? {};
  const years = (snapshot['allocations'] ?? []).map((a: Row) => a['year']).filter(Boolean);
  return [...new Set<string>(years.length ? years : snapshot['year'] ? [snapshot['year']] : receipt['fee_years'] ?? [])];
}

export function receiptInReadableYears(receipt: Row, readableNames: readonly string[]): boolean {
  const years = receiptAcademicYears(receipt);
  return years.length > 0 && years.every(year => readableNames.includes(year));
}

/** Read existing per-year accounts through the caller's RPC client; never manufacture collections. */
export async function readStudentCollectionHistory(
  years: Row[],
  allowed: (id: string) => Promise<boolean>,
  read: (id: string) => Promise<{ collections: Row[] }>,
) {
  const readable = (await Promise.all(years.map(async year => await allowed(String(year['id'])) ? year : null))).filter((year): year is Row => year !== null);
  const accounts = await Promise.all(readable.map(async year => ({ year, account: await read(String(year['id'])) })));
  const collections = new Map<string, Row>();
  for (const { year, account } of accounts) for (const collection of account.collections) {
    const id = String(collection['id']);
    const previous = collections.get(id);
    collections.set(id, { ...collection, fee_years: [...new Set([...(previous?.['fee_years'] ?? []), String(year['name'])])] });
  }
  return { readableNames: readable.map(year => String(year['name'])), collections: [...collections.values()].sort((a, b) => String(b['created_at'] ?? b['paid_at']).localeCompare(String(a['created_at'] ?? a['paid_at']))) };
}