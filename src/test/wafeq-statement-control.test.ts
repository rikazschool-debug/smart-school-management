import { expect, it } from 'vitest';
import { wafeqStatementControl, wafeqStatementDateView, wafeqStatementMovementKind } from '@/lib/wafeq/statement';

const documents = {
  invoices: [{ id: 'inv_1', invoice_number: 'INV-1', status: 'PARTIALLY_PAID', currency: 'SAR', balance: '150.00' }],
  payments: [{ id: 'pay_1', reference: 'PAY-1', currency: 'SAR', amount: '100.00', invoice_payments: [{ invoice: 'inv_1', amount: '100.00' }] }],
  credits: [],
};

it('uses issued invoice balances as an independent closing control and keeps advances separate', () => {
  expect(wafeqStatementControl(documents)).toEqual({ providerClosing: '150.00', totalDue: '150.00', unallocated: '0.00', missing: [] });
  expect(wafeqStatementControl({ ...documents, invoices: [], payments: [{ id: 'advance', amount: '75.00', currency: 'SAR', invoice_payments: [] }] })).toMatchObject({ providerClosing: '0.00', unallocated: '75.00' });
});

it('fails closed on incomplete documents, invalid allocations and non-SAR controls', () => {
  expect(wafeqStatementControl({ ...documents, paymentError: 'read failed' }).missing).toContain('statement_payments_unavailable');
  expect(wafeqStatementControl({ ...documents, paymentScopeNotice: 'hidden mixed payment' }).missing).toContain('statement_payment_scope_incomplete');
  expect(wafeqStatementControl({ ...documents, payments: [{ id: 'bad', amount: '1.00', currency: 'SAR', invoice_payments: [{ amount: '2.00' }] }] }).missing).toContain('statement_payment_allocation_invalid');
  expect(wafeqStatementControl({ ...documents, invoices: [{ ...documents.invoices[0]!, currency: 'USD' }] }).missing).toContain('statement_invoice_balance_unverified');
});

it('classifies only exact official references and preserves the opening balance for date filters', () => {
  expect(wafeqStatementMovementKind('INV-1', documents)).toBe('invoice');
  expect(wafeqStatementMovementKind('PAY-1', documents)).toBe('payment');
  expect(wafeqStatementMovementKind('INV', documents)).toBe('adjustment');
  expect(wafeqStatementMovementKind('journal-1', { ...documents, invoices: [{ ...documents.invoices[0]!, journal: 'journal-1' }] })).toBe('invoice');
  const lines = [
    { id: 'invoice', date: '2026-12-14', debit: '250.00', credit: '0.00', balance: '250.00', description: 'فاتورة' },
    { id: 'payment', date: '2026-12-16', debit: '0.00', credit: '100.00', balance: '150.00', description: 'سداد' },
  ];
  expect(wafeqStatementDateView('0.00', lines, '2026-12-16', '2026-12-16')).toMatchObject({ opening: '250.00', closing: '150.00' });
  expect(wafeqStatementDateView('0.00', lines, '2026-12-15', '2026-12-15')).toMatchObject({ opening: '250.00', closing: '250.00', lines: [] });
  expect(() => wafeqStatementDateView('0.00', lines, '2026-12-17', '2026-12-16')).toThrow('invalid_statement_period');
});
