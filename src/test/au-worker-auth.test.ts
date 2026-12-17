// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), render: vi.fn(), contacts: vi.fn(), sync: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: mocks.rpc } }));
vi.mock('@/lib/au-files.server', () => ({ renderPendingFiles: mocks.render }));
vi.mock('@/lib/message-delivery.server', () => ({ sendAutomatic: vi.fn() }));
vi.mock('@/lib/wafeq-status.server', () => ({ runWafeqContactAutoWorker: mocks.contacts, runWafeqSyncWorker: mocks.sync }));

import { handleAutomationWorker } from '@/lib/au-worker.server';

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.render.mockReset();
  mocks.contacts.mockReset();
  mocks.sync.mockReset();
});

it('refuses missing and invalid worker credentials before any queued work runs', async () => {
  mocks.rpc.mockResolvedValue({ data: false, error: null });
  for (const authorization of [null, 'Bearer invalid']) {
    const init: RequestInit = { method: 'POST', ...(authorization ? { headers: { authorization } } : {}) };
    const response = await handleAutomationWorker(new Request('https://preview.test/api/public/automation/worker', init));
    expect(response.status).toBe(401);
    await expect(response.text()).resolves.toBe('unauthorized');
  }
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.render).not.toHaveBeenCalled();
  expect(mocks.contacts).not.toHaveBeenCalled();
  expect(mocks.sync).not.toHaveBeenCalled();
});
