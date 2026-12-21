import { describe, expect, it } from 'vitest';
import { officialReceipt, statementExportRows } from '@/lib/wafeq/official-documents';
import { officialReceiptHtml, officialStatementHtml } from '@/components/student-finance/wafeq-official-docs';
const payment = { id: 'pay_1', payment_number: 'PAY-0007', reference: 'ref', date: '2026-12-20', amount: '500.05', currency: 'SAR', journal: 'jou_1', contact: { id: 'c1', name: 'الطالبة أ' }, paid_through_account: { id: 'acc', name_ar: 'مدى — الضاحية' }, invoice_payments: [{ invoice: 'inv_1', amount: '300.05' }, { invoice: { id: 'inv_2', invoice_number: 'INV-2' }, amount: '200.00' }] };
const invoices = [{ id: 'inv_1', invoice_number: 'INV-1' }];
const who = { school: 'مدارس الضاحية الأهلية للبنات', student: 'الطالبة أ', studentNumber: '0002' };
describe('receipt in the Rikaz design from the confirmed Wafeq payment', () => {
  it('copies every financial field from Wafeq unchanged', () => {
    const r = officialReceipt(payment, invoices, 'عمّ الطالبة');
    expect(r).toMatchObject({ confirmed: true, number: 'PAY-0007', date: '2026-12-20', customer: 'الطالبة أ', amount: '500.05', currency: 'SAR', method: 'مدى — الضاحية', payerName: null, missing: [] });
    expect(officialReceiptHtml(r, who)).not.toContain('عمّ الطالبة');
    expect(r.allocations).toEqual([{ invoice: 'INV-1', amount: '300.05' }, { invoice: 'INV-2', amount: '200.00' }]);
    const html = officialReceiptHtml(r, who);
    for (const value of ['PAY-0007', '2026-12-20', '500.05', 'ريال سعودي', 'مدى — الضاحية', 'INV-1', '300.05', 'INV-2', '200.00', '0002', 'العميل في وافق']) expect(html).toContain(value);
  });
  it('leaves the Wafeq number empty and says waiting until the payment is confirmed', () => {
    for (const p of [null, { ...payment, journal: null }]) {
      const r = officialReceipt(p, invoices, 'عمّ الطالبة');
      expect(r).toMatchObject({ confirmed: false, number: null, amount: null });
      const html = officialReceiptHtml(r, who);
      expect(html).toContain('بانتظار تأكيد وافق'); expect(html).not.toContain('PAY-0007');
    }
  });
  it('names a field the source did not return instead of inventing it', () => {
    const r = officialReceipt({ ...payment, paid_through_account: 'acc', contact: 'c1' }, invoices, null);
    expect(r.missing).toEqual(['customer', 'method']);
    expect(officialReceiptHtml(r, who)).toContain('حقول غير متاحة من المصدر');
  });
  it('never displays technical payment and invoice IDs as official document numbers', () => {
    const r = officialReceipt({ ...payment, payment_number: null, reference: 'pay_technical', invoice_payments: [{ invoice: 'inv_missing', amount: '500.05' }] }, []);
    expect(r.number).toBeNull();
    expect(r.missing).toContain('number');
    expect(r.allocations[0]?.invoice).toBe('غير متاح من وافق');
    const html = officialReceiptHtml(r, who);
    expect(html).not.toContain('pay_technical');
    expect(html).not.toContain('inv_missing');
  });
});
describe('statement in the Rikaz design from Wafeq movements', () => {
  const lines = [
    { date: '2026-12-17', kind: 'فاتورة', reference: 'INV-1', description: 'رسوم', debit: '1000.00', credit: '0.00', balance: '1000.00' },
    { date: '2026-12-20', kind: 'سند قبض', reference: 'PAY-0007', description: 'سداد', debit: '0.00', credit: '500.05', balance: '499.95' },
  ];
  it('uses the same order, references and exact amounts on screen, print/PDF and Excel', () => {
    const rows = statementExportRows(lines);
    expect(rows).toEqual([['2026-12-17', 'فاتورة', 'INV-1', 'رسوم', '1000.00', '0.00', '1000.00'], ['2026-12-20', 'سند قبض', 'PAY-0007', 'سداد', '0.00', '500.05', '499.95']]);
    const html = officialStatementHtml({ ...who, period: 'من البداية — حتى آخر حركة', opening: '0.00', closing: '499.95', providerClosing: '499.95', matched: true, lines });
    expect(html.indexOf('INV-1')).toBeLessThan(html.indexOf('PAY-0007'));
    for (const row of rows) for (const cell of row) expect(html).toContain(cell);
    expect(html).toContain('0002'); expect(html).toContain('499.95');
  });
});
