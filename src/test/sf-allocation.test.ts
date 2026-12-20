import { describe, expect, it } from 'vitest';
import { distributeCollection } from '@/lib/student-finance/allocation';
const dues = [
  { id: 'books', kind: 'extra:books', remaining: '300.00', overdue: false },
  { id: 'tuition', kind: 'tuition', remaining: '1000.00', overdue: false },
  { id: 'transport', kind: 'transport', remaining: '400.00', overdue: false },
  { id: 'late', kind: 'tuition', remaining: '250.50', overdue: true },
];
describe('payment amount distribution', () => {
  it('pays overdue, then transport, then tuition, then books and other fees', () => {
    const r = distributeCollection('1000', dues);
    expect(r.rows.map(x => [x.id, x.allocated, x.after])).toEqual([['late', '250.50', '0.00'], ['transport', '400.00', '0.00'], ['tuition', '349.50', '650.50'], ['books', '0.00', '300.00']]);
    expect(r.excess).toBe('0.00'); expect(r.canConfirm).toBe(true);
  });
  it('counts an overdue fee once even when it is listed twice', () => {
    const r = distributeCollection('600', [...dues, dues[3]!]);
    expect(r.rows.filter(x => x.id === 'late')).toHaveLength(1);
    expect(r.rows.reduce((a, x) => a + Number(x.allocated), 0)).toBe(600);
  });
  it('shows the difference and refuses confirmation above the total due', () => {
    const r = distributeCollection('2000.00', dues);
    expect(r.excess).toBe('49.50'); expect(r.canConfirm).toBe(false);
  });
  it('keeps halalas exact and rejects malformed amounts', () => {
    expect(distributeCollection('0.01', dues).rows[0]).toMatchObject({ allocated: '0.01', after: '250.49' });
    expect(() => distributeCollection('10.005', dues)).toThrow();
    expect(distributeCollection('0', dues).canConfirm).toBe(false);
  });
});
