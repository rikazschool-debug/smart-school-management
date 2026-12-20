import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/components/crud-page', () => ({ db: { rpc: mock.rpc } }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock('@/components/student-finance/collection-progress',()=>({CollectionProgress:()=>null}));
vi.mock('@/lib/wafeq-financial.functions', () => ({requalifyWafeqRejectedInvoice:vi.fn(), processRecordedStudentCollection: vi.fn() }));
vi.mock('@/components/student-finance/wafeq-invoices', () => ({ WafeqStudentInvoices: () => null }));
vi.mock('@/components/student-finance/statement', () => ({ StatementButton: () => null }));
vi.mock('@/components/school-logo', () => ({ useSchoolLogo: () => ({ data: null }) }));
vi.mock('@/lib/workspace-year', () => ({ useWorkspaceYear: () => null }));
import { ReceiptsList } from '@/components/student-finance/finance-tools';
import { StudentFinance, type Fin } from '@/components/student-finance/student-finance';
import { money } from '@/components/student-finance/sf-i18n';
const receipt = { id: 'receipt', school_id: 'school', collection_id: 'collection', number: 'RC-000022', status: 'valid', issued_at: '2026-12-16T18:36:21Z', snapshot: { year: '1449/1450', school: 'المدرسة', student: { name: 'أريام', csmart_no: '10021' }, paid_at: '2026-12-16', amount: 100, method: 'mada', allocations: [{ year: '1449/1450', kind: 'tuition', term: 1, amount: 100 }], after: { remaining: 150, recorded: 100 } } };
const years = [{ id: 'old', name: '1449/1450' }, { id: 'current', name: '2027/2028', is_current: true }];
const base: Fin = { student: { id: 'aryam', name: 'أريام', school_id: 'school' }, caps: {}, years, obligations: [], previous: [], credit_moves: [], transport: [], discounts: [], collections: [], summary: { annual: { recorded: 0, remaining: 0 } }, events: [], available_discounts: [], buses: [] };
function setup(allowed = true) {
  mock.rpc.mockReset();
  mock.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => ({ data: name === 'year_allowed' ? args['_year'] !== 'old' || allowed : name === 'sf_get' ? { ...base, collections: args['_year'] === 'old' ? [{ id: 'collection', amount: 100, method: 'mada', status: 'pending_accounting', paid_at: '2026-12-16' }] : [] } : name === 'sf_student_receipts' ? [receipt] : name === 'sf_receipts' ? args['_year'] === null ? [receipt] : [] : [], error: null }));
}
function provider(children: React.ReactNode) { return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>; }
afterEach(cleanup);
it('opens the saved historical receipt from student account while the current year remains selected', async () => {
  setup(); render(provider(<StudentFinance studentId="aryam" initialYear="current" />));
  expect(await screen.findByText('RC-000022')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'العام الدراسي' })).toHaveValue('current');
  fireEvent.click(screen.getByRole('button', { name: 'عرض السند' }));
  expect(await screen.findByTestId('receipt-preview')).toHaveTextContent('10021');
  expect(screen.getByTestId('receipt-preview')).toHaveTextContent(money(150));
  expect(screen.getByTestId('receipt-preview')).toHaveTextContent('1449/1450');
  expect(mock.rpc.mock.calls.some(([name]) => name === 'sf_collect')).toBe(false);
});
it('hides historical collections for a user without that year permission', async () => {
  setup(false); render(provider(<StudentFinance studentId="aryam" initialYear="current" />));
  await waitFor(() => expect(mock.rpc.mock.calls.some(([name]) => name === 'year_allowed')).toBe(true));
  expect(screen.queryByText('RC-000022')).not.toBeInTheDocument();
  expect(mock.rpc.mock.calls.some(([name, args]) => name === 'sf_get' && args['_year'] === 'old')).toBe(false);
});
it('all-years register ignores the current-year prop and switches only when its own filter changes', async () => {
  setup();
  function Register() { const [allYears, setAllYears] = useState(true); return <ReceiptsList schoolId="school" yearId="current" yearName="2027/2028" allYears={allYears} onAllYearsChange={setAllYears} />; }
  render(provider(<Register />));
  expect(await screen.findByText('RC-000022')).toBeInTheDocument();
  expect(mock.rpc.mock.calls.find(([name]) => name === 'sf_receipts')?.[1]['_year']).toBeNull();
  fireEvent.click(screen.getByRole('checkbox', { name: 'كل الأعوام الدراسية' }));
  await waitFor(() => expect(screen.queryByText('RC-000022')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('checkbox', { name: 'كل الأعوام الدراسية' }));
  expect(await screen.findByText('RC-000022')).toBeInTheDocument();
});

it('shows and opens the server-authorized carried-arrears receipt without closed-year access', async () => {
  setup(false);
  const original = mock.rpc.getMockImplementation()!;
  mock.rpc.mockImplementation(async (name, args) => {
    const result = await original(name, args);
    if (name === 'sf_get' && args['_year'] === 'current') result.data = { ...base, collections: [{ id: 'collection', amount: 100, method: 'mada', status: 'pending_accounting', paid_at: '2026-12-16' }] };
    return result;
  });
  render(provider(<StudentFinance studentId="aryam" initialYear="current" />));
  expect(await screen.findByText('RC-000022')).toBeInTheDocument();
  await waitFor(() => expect(mock.rpc.mock.calls.some(([name]) => name === 'year_allowed')).toBe(true));
  expect(mock.rpc.mock.calls.some(([name, args]) => name === 'sf_get' && args['_year'] === 'old')).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'عرض السند' }));
  expect(await screen.findByTestId('receipt-preview')).toHaveTextContent('1449/1450');
  expect(screen.getByTestId('receipt-preview')).toHaveTextContent(money(150));
  expect(mock.rpc.mock.calls.some(([name]) => name === 'sf_collect')).toBe(false);
});

it('selected-current-year register retains server-authorized carried receipt and its year-scoped amount', async () => {
  setup(false);
  const original = mock.rpc.getMockImplementation()!;
  mock.rpc.mockImplementation(async (name, args) => name === 'sf_receipts' ? { data: [{ ...receipt, year_amount: 40 }], error: null } : original(name, args));
  render(provider(<ReceiptsList schoolId="school" yearId="current" yearName="2027/2028" allYears={false} onAllYearsChange={() => {}} />));
  expect(await screen.findByText('RC-000022')).toBeInTheDocument();
  expect(screen.getAllByText(money(40)).length).toBeGreaterThan(0);
  expect(mock.rpc.mock.calls.find(([name]) => name === 'sf_receipts')?.[1]['_year']).toBe('current');
  fireEvent.click(screen.getByRole('button', { name: 'عرض السند' }));
  expect(await screen.findByTestId('receipt-preview')).toHaveTextContent('1449/1450');
});

it('receipt RPC rejection never displays a receipt from a denied response', async () => {
  setup(false);
  const original = mock.rpc.getMockImplementation()!;
  mock.rpc.mockImplementation(async (name, args) => name === 'sf_receipts' ? { data: null, error: { message: 'غير مصرح' } } : original(name, args));
  render(provider(<ReceiptsList schoolId="school" yearId="current" yearName="2027/2028" allYears onAllYearsChange={() => {}} />));
  expect(await screen.findByText('غير مصرح')).toBeInTheDocument();
  expect(screen.queryByText('RC-000022')).not.toBeInTheDocument();
});

it('opens one saved preview per receipt and keeps equal-amount collections distinct without writes', async () => {
  setup();
  mock.rpc.mockResolvedValue({ data: [receipt, { ...receipt, id: 'receipt-two', collection_id: 'collection-two', number: 'RC-000023' }], error: null });
  render(provider(<ReceiptsList schoolId="school" yearId="current" yearName="2027/2028" allYears onAllYearsChange={() => {}} />));
  await screen.findByText('RC-000023');
  const actions = screen.getAllByRole('button', { name: 'عرض السند' });
  expect(actions).toHaveLength(2);
  fireEvent.click(actions[0]!);
  expect(await screen.findByTestId('receipt-preview')).toHaveTextContent('RC-000022');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByText('collection', { exact: true })).toBeInTheDocument();
  expect(screen.queryByText('collection-two', { exact: true })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(actions[1]!);
  expect(await screen.findByTestId('receipt-preview')).toHaveTextContent('RC-000023');
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByText('collection-two', { exact: true })).toBeInTheDocument();
  expect(mock.rpc.mock.calls.every(([name]) => name === 'sf_receipts')).toBe(true);
});
