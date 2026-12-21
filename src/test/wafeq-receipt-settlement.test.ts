import { beforeEach, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: mocks.from } }));
import { supplementReceiptPayments } from '@/lib/wafeq-phase2.server';
const payment = { id: 'pay-1', amount: '500.00', payment_number: 'SYS-CUS-PAY-10' };
const collection = { id: 'collection-1', wafeq_id: 'pay-1', amount: '500.00', accounting_confirmed: true, status: 'pending_accounting', payload: {}, school_id: 'school', paid_at: '2026-12-21' };
const snapshot = { payer_name: 'اسم المسدد المحفوظ', allocations: [{ kind: 'tuition', year: '2025/2026', amount: '500.00' }] };
function query(data: unknown, error: unknown = null) {
  const q = { select: vi.fn(() => q), eq: vi.fn(() => q), neq: vi.fn(() => q), in: vi.fn(() => q), then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data, error }).then(resolve) };
  return q;
}
beforeEach(() => mocks.from.mockReset());
function clientFor(operation: unknown[] = [{ source_id: 'collection-1', wafeq_id: 'pay-1' }], denied = false) {
  const collections = query([collection], denied ? { message: 'denied' } : null);
  const receipts = query([{ collection_id: 'collection-1', snapshot }]);
  const years = query([{ school_id: 'school', name: '2025/2026', start_date: '2025-08-01', end_date: '2026-07-01' }, { school_id: 'school', name: '2026/2027', start_date: '2026-08-01', end_date: '2027-07-01' }]);
  const operations = query(operation);
  mocks.from.mockReturnValue(operations);
  const from = vi.fn((table: string) => table === 'sf_collections' ? collections : table === 'sf_receipts' ? receipts : years);
  return { client: { from } as unknown as SupabaseClient<Database>, collections, receipts, operations };
}
it('uses caller-bound student/org scope and the exact same-connection succeeded operation', async () => {
  const c = clientFor();
  const result = await supplementReceiptPayments(c.client, 'org', 'connection', 'student', [payment]);
  expect(c.collections.eq).toHaveBeenCalledWith('student_id', 'student');
  expect(c.collections.eq).toHaveBeenCalledWith('org_id', 'org');
  expect(c.operations.eq).toHaveBeenCalledWith('connection_id', 'connection');
  expect(c.operations.eq).toHaveBeenCalledWith('state', 'succeeded');
  expect(result[0]).toMatchObject({ ...payment, rikaz_settlement: { payerName: 'اسم المسدد المحفوظ', lines: [{ description: 'رسوم مرحلة من عام سابق — رسوم دراسية — 2025/2026', amount: '500.00' }] } });
});
it('does not attach local details without matching operation proof or caller read access', async () => {
  for (const scenario of [{ operations: [], denied: false }, { operations: [{ source_id: 'collection-1', wafeq_id: 'other-payment' }], denied: false }, { operations: [{ source_id: 'collection-1', wafeq_id: 'pay-1' }], denied: true }]) {
    const c = clientFor(scenario.operations, scenario.denied);
    expect(await supplementReceiptPayments(c.client, 'org', 'connection', 'student', [payment])).toEqual([payment]);
  }
});