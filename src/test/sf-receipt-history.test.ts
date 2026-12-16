import { expect, it, vi } from 'vitest';
import { readStudentCollectionHistory, receiptAcademicYears, receiptInReadableYears } from '@/lib/student-finance/receipt-history';

const years = [{ id: 'old', name: '1449/1450' }, { id: 'current', name: '2027/2028' }, { id: 'denied', name: '1448/1449' }];
const receipt = { number: 'RC-000022', snapshot: { year: '1449/1450', amount: 100, allocations: [{ year: '1449/1450', amount: 100 }] }, collection_year: '2027/2028' };
it('retains the original fee year rather than borrowing the workspace or payment-date year', () => {
  expect(receiptAcademicYears(receipt)).toEqual(['1449/1450']);
  expect(receiptInReadableYears(receipt, ['2027/2028', '1449/1450'])).toBe(true);
  expect(receiptInReadableYears(receipt, ['2027/2028'])).toBe(false);
});
it('reads authorized old collections while current-year account totals remain separate', async () => {
  const read = vi.fn(async (year: string) => ({ collections: year === 'old' ? [{ id: 'saved-100', amount: 100 }] : [] }));
  const result = await readStudentCollectionHistory(years, async id => id !== 'denied', read);
  expect(result.collections).toEqual([{ id: 'saved-100', amount: 100, fee_years: ['1449/1450'] }]);
  expect(read.mock.calls.map(call => call[0])).toEqual(['old', 'current']);
  expect(result.readableNames).toEqual(['1449/1450', '2027/2028']);
});
it('deduplicates a receipt allocated across two readable years without doubling its amount', async () => {
  const result = await readStudentCollectionHistory(years.slice(0, 2), async () => true, async () => ({ collections: [{ id: 'one', amount: 100 }] }));
  expect(result.collections).toEqual([{ id: 'one', amount: 100, fee_years: ['1449/1450', '2027/2028'] }]);
});
it('fails closed when year permission checks fail rather than treating failure as all-years access', async () => {
  const read = vi.fn();
  await expect(readStudentCollectionHistory(years, async () => { throw new Error('permission unavailable'); }, read)).rejects.toThrow('permission unavailable');
  expect(read).not.toHaveBeenCalled();
});
it('does not expose a mixed-year receipt when one original fee year is unreadable', () => {
  expect(receiptInReadableYears({ snapshot: { allocations: [{ year: '1449/1450' }, { year: '1448/1449' }] } }, ['1449/1450'])).toBe(false);
});