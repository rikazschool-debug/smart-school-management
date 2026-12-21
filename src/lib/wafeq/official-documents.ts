/** View models for Rikaz-designed documents whose financial facts come only from verified Wafeq reads. */
import { wafeqVisibleReference } from './statement';
type Row = Record<string, unknown>;
const row = (v: unknown): Row => v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {};
const rows = (v: unknown): Row[] => Array.isArray(v) ? v.map(row) : [];
const idOf = (v: unknown) => String(row(v)['id'] ?? (typeof v === 'string' ? v : ''));
const text = (v: unknown) => v === null || v === undefined || v === '' ? null : String(v);
export const UNAVAILABLE = 'غير متاح من وافق';
export type OfficialReceipt = {
  confirmed: boolean; number: string | null; documentId: string | null; date: string | null; customer: string | null; amount: string | null; currency: string | null;
  method: string | null; allocations: { invoice: string; amount: string | null }[]; payerName: string | null; missing: string[];
};
/** A payment is official only with its own id and a posted journal; otherwise the Wafeq number stays empty. */
export function officialReceipt(payment: Row | null, invoices: Row[], _rikazPayer: string | null = null): OfficialReceipt {
  const posted = !!payment && !!text(payment['id']) && !!idOf(payment['journal']);
  if (!payment || !posted) return { confirmed: false, number: null, documentId: null, date: null, customer: null, amount: null, currency: null, method: null, allocations: [], payerName: null, missing: ['payment_unconfirmed'] };
  const account = row(payment['paid_through_account']);
  const model: OfficialReceipt = {
    confirmed: true, documentId: String(payment['id']), number: text(wafeqVisibleReference(payment['payment_number'] ?? payment['reference'])), date: text(payment['date']),
    customer: text(row(payment['contact'])['name']), amount: text(payment['amount']), currency: text(payment['currency']),
    method: text(account['name_ar']) ?? text(account['name']) ?? text(account['name_en']),
    allocations: rows(payment['invoice_payments']).map(a => { const id = idOf(a['invoice']); const invoice = invoices.find(i => i['id'] === id); return { invoice: text(wafeqVisibleReference(row(a['invoice'])['invoice_number'] ?? invoice?.['invoice_number'])) ?? UNAVAILABLE, amount: text(a['amount']) }; }),
    payerName: text(payment['payer_name']), missing: [],
  };
  for (const [key, value] of [['number', model.number], ['date', model.date], ['customer', model.customer], ['amount', model.amount], ['currency', model.currency], ['method', model.method]] as const) if (!value) model.missing.push(key);
  return model;
}
export const RECEIPT_FIELD: Record<string, string> = { number: 'رقم السند', date: 'التاريخ', customer: 'اسم العميل', amount: 'المبلغ', currency: 'العملة', method: 'طريقة السداد', payment_unconfirmed: 'تأكيد السند' };
export type OfficialStatementLine = { date: string; kind: string; reference: string; description: string; debit: string; credit: string; balance: string };
/** One projection for screen, print, PDF and Excel: exact decimal strings in source order. */
export function statementExportRows(lines: OfficialStatementLine[]) {
  return lines.map(l => [l.date, l.kind, l.reference, l.description, l.debit, l.credit, l.balance]);
}
