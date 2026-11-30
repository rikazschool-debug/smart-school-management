import { t as tx, fmtNumber, fmtDate, getLang, localeOf } from "@/i18n";
import { num, type Obligation } from "@/lib/student-finance/labels";

/** Module-level label tables must not freeze the language at import time: these proxies rebuild on every read, so they follow the current language. */
export function lazyMap<T extends object>(f: () => T): T {
  return new Proxy({} as T, {
    get: (_, k) => (f() as Record<string | symbol, unknown>)[k],
    has: (_, k) => k in f(),
    ownKeys: () => Reflect.ownKeys(f()),
    getOwnPropertyDescriptor: (_, k) => ({ enumerable: true, configurable: true, value: (f() as Record<string | symbol, unknown>)[k] }),
  });
}
export function lazyList<T>(f: () => T[]): T[] {
  return new Proxy([] as T[], {
    get: (_, k) => { const a = f() as unknown as Record<string | symbol, unknown>; const v = a[k]; return typeof v === "function" ? (v as (...x: unknown[]) => unknown).bind(a) : v; },
    has: (_, k) => k in f(),
  });
}

/** Amount with the currency in the current language («ر.س» / «SAR»); Latin digits in both. */
export const money = (v: unknown) => `${fmtNumber(num(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${tx("sf.sar")}`;
export const KIND_LABEL: Record<string, string> = lazyMap(() => ({ tuition: tx("sf.052"), transport: tx("sf.053"), both: tx("sf.196") }));
export const TRANSPORT_LABEL: Record<string, string> = lazyMap(() => ({ round_trip: tx("sf.245"), outbound: tx("sf.246"), return: tx("sf.247") }));
export const TRANSPORT_TYPES = lazyList(() => [{ value: "round_trip", label: tx("sf.245") }, { value: "outbound", label: tx("sf.246") }, { value: "return", label: tx("sf.247") }] as const);
export const METHODS = lazyList(() => [{ value: "cash", label: tx("sf.251") }, { value: "bank", label: tx("sf.252") }, { value: "mada", label: tx("sf.253") }, { value: "credit_card", label: tx("sf.254") }, { value: "electronic", label: tx("sf.255") }, { value: "other", label: tx("sf.256") }] as const);
export const METHOD_LABEL: Record<string, string> = lazyMap(() => Object.fromEntries(METHODS.map((m) => [m.value, m.label])));
export const PRICE_STATUS: Record<string, string> = lazyMap(() => ({ draft: tx("sf.pdraft"), approved: tx("sf.papproved"), inactive: tx("sf.391") }));
export const DISCOUNT_STATUS: Record<string, string> = lazyMap(() => ({ active: tx("sf.388"), scheduled: tx("sf.dscheduled"), expired: tx("sf.dexpired"), disabled: tx("sf.ddisabled") }));
export const COLLECTION_STATUS: Record<string, string> = lazyMap(() => ({ pending_accounting: tx("sf.cpending"), reversed: tx("sf.399") }));
export const TERM_LABEL = (t: number) => (t === 1 ? tx("sf.095") : tx("sf.096"));
/** Locale-aware date-time (Riyadh time), numbers stay Latin. */
export const fmtDateTime = (d: Date | string | number) => new Intl.DateTimeFormat(localeOf(getLang()), { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" }).format(new Date(d));
export { fmtDate };
/** Name sort that follows the interface language. */
export const cmpName = (a: string, b: string) => a.localeCompare(b, getLang());
/** Same states as lib/student-finance/labels paymentState, in the current language. */
export function paymentState(o: Pick<Obligation, "status" | "balance"> | null | undefined): string {
  if (!o) return tx("sf.pnotset");
  if (o.status === "exempt") return tx("sf.pexempt");
  if (o.status === "void") return tx("sf.90");
  const b = o.balance;
  if (num(b.credit) > 0) return tx("sf.pcredit");
  if (num(b.net) === 0) return tx("sf.pexempt");
  if (num(b.remaining) === 0) return tx("sf.338");
  if (num(b.recorded) > 0) return tx("sf.296");
  return tx("sf.297");
}
