import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), ask: vi.fn(), askText: vi.fn() }));
vi.mock('@/components/crud-page', () => ({ db: { rpc: mock.rpc } }));
vi.mock('@/components/confirm', () => ({ ask: mock.ask, askText: mock.askText }));
import { WafeqScopes } from '@/components/integrations/wafeq-scopes';
const status = { is_owner: true, name: 'اختبار', environment: 'demo', status: 'connected', posting_enabled: false, scopes: [], year_options: [{ id: 'year-approved', school: 'الضاحية للبنات', name: '2027/2028' }, { id: 'other-year', school: 'فرع آخر', name: '2026/2027' }] };
function setup(overrides = {}) {
  mock.rpc.mockReset(); mock.ask.mockReset(); mock.askText.mockReset();
  mock.rpc.mockResolvedValue({ data: { ...status, ...overrides }, error: null });
  mock.ask.mockResolvedValue(true); mock.askText.mockResolvedValue('نجاح التجربة');
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><WafeqScopes orgId="org" connectionId="connection" postingOnly /></QueryClientProvider>);
}
afterEach(cleanup);
it('page opening only reads and requires an explicit selected year before opening', async () => {
  setup();
  const button = await screen.findByRole('button', { name: 'فتح الإرسال للأعوام المحددة' });
  expect(button).toBeDisabled();
  expect(mock.rpc.mock.calls.map(([name]) => name)).toEqual(['wf_scope_status']);
  fireEvent.click(screen.getByRole('checkbox', { name: /الضاحية للبنات/ }));
  expect(button).toBeEnabled();
  expect(mock.ask).not.toHaveBeenCalled();
});
it('cancelled confirmation never opens sending', async () => {
  setup(); mock.ask.mockResolvedValue(false);
  fireEvent.click(await screen.findByRole('checkbox', { name: /الضاحية للبنات/ }));
  fireEvent.click(screen.getByRole('button', { name: 'فتح الإرسال للأعوام المحددة' }));
  await waitFor(() => expect(mock.ask).toHaveBeenCalledOnce());
  expect(mock.askText).not.toHaveBeenCalled();
  expect(mock.rpc.mock.calls.every(([name]) => name === 'wf_scope_status')).toBe(true);
});
it('confirmed opening passes only selected years and reason to the existing authority', async () => {
  setup();
  fireEvent.click(await screen.findByRole('checkbox', { name: /الضاحية للبنات/ }));
  fireEvent.click(screen.getByRole('button', { name: 'فتح الإرسال للأعوام المحددة' }));
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledWith('wf_posting_set', { _org: 'org', _connection: 'connection', _enable: true, _years: ['year-approved'], _reason: 'نجاح التجربة' }));
  expect(mock.askText).toHaveBeenCalledOnce();
});
it('non-owner never receives the opening control', async () => {
  setup({ is_owner: false });
  await waitFor(() => expect(mock.rpc).toHaveBeenCalledOnce());
  expect(screen.queryByRole('button', { name: 'فتح الإرسال للأعوام المحددة' })).not.toBeInTheDocument();
  expect(mock.ask).not.toHaveBeenCalled();
});