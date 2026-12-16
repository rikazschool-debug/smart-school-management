// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), access: vi.fn(), read: vi.fn(), fetch: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: mocks.rpc, from: mocks.from } }));
vi.mock('@/lib/wafeq-phase2.server', () => ({ phase2Access: mocks.access, phase2Read: mocks.read }));
vi.mock('@/lib/wafeq-phase2-execution.server', () => ({ savePhase2Simulation: vi.fn() }));
import { executePhase2Supplier } from '@/lib/wafeq-phase2-suppliers.server';
const connection = 'b95a27b8-6adc-4f04-b752-1b8e1d7850f5';
const supplier = { id: 'supplier', name: 'Synthetic registered supplier', code: 'SYN', active: true };
const contact = { id: 'co_supplier', name: supplier.name, is_supplier: true, external_id: 'rikaz:supplier:supplier' };
let available = false;
beforeEach(() => {
  vi.clearAllMocks(); available = false;
  mocks.access.mockResolvedValue({ wafeq_organization_id: 'provider', revision: 1, environment: 'demo', status: 'connected', auth_method: 'api_key', api_key: 'synthetic' });
  mocks.read.mockImplementation(async () => available ? [contact] : []);
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === '_wf_p2_supplier_claim' ? { id: 'run', dispatch: true } : name === '_wf_p2_supplier_link' ? 'saved-link' : null, error: null }));
  mocks.from.mockImplementation((table: string) => {
    const result = { data: table === 'pc_suppliers' ? [supplier] : [], error: null };
    const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, single: async () => ({ data: { supplier_id: 'supplier', contact_id: 'co_supplier', organization: 'provider', connection_revision: 1, verified_at: '2026-12-16' }, error: null }), then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve) };
    return q;
  });
  mocks.fetch.mockImplementation(async () => { available = true; return new Response('{}', { status: 201 }); });
  vi.stubGlobal('fetch', mocks.fetch);
});

it('creates one exact registered supplier, rereads it and persists the verified link without any financial document', async () => {
  const result = await executePhase2Supplier('owner', 'org', connection, 'supplier');
  expect(result).toMatchObject({ created: true, persistenceVerified: true, contactId: 'co_supplier', noFinancialDocuments: true });
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  const [url, init] = mocks.fetch.mock.calls[0]!;
  expect(url).toBe('https://api.wafeq.com/v1/contacts/'); expect(init.method).toBe('POST');
  expect(JSON.parse(init.body)).toMatchObject({ is_supplier: true, external_id: 'rikaz:supplier:supplier' });
  expect(mocks.rpc).toHaveBeenCalledWith('_wf_p2_supplier_finish', expect.objectContaining({ _state: 'succeeded', _contact: 'co_supplier' }));
});

it('an uncertain supplier response is stored as unknown and is never automatically retried', async () => {
  mocks.fetch.mockResolvedValue(new Response('', { status: 500 }));
  await expect(executePhase2Supplier('owner', 'org', connection, 'supplier')).rejects.toThrow('لن يُعاد الإرسال');
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).toHaveBeenCalledWith('_wf_p2_supplier_finish', expect.objectContaining({ _state: 'unknown' }));
  expect(mocks.rpc).not.toHaveBeenCalledWith('_wf_p2_supplier_link', expect.anything());
});
