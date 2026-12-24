// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  render: vi.fn(),
  contacts: vi.fn(),
  sync: vi.fn(),
  financial: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc },
}));
vi.mock("@/lib/au-files.server", () => ({ renderPendingFiles: mocks.render }));
vi.mock("@/lib/message-delivery.server", () => ({ sendAutomatic: vi.fn() }));
vi.mock("@/lib/wafeq-status.server", () => ({
  runWafeqContactAutoWorker: mocks.contacts,
  runWafeqSyncWorker: mocks.sync,
}));
vi.mock("@/lib/wafeq-financial.server", () => ({
  runScheduledWafeqFinancialWorker: mocks.financial,
}));

import { handleAutomationWorker } from "@/lib/au-worker.server";

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.render.mockReset();
  mocks.contacts.mockReset();
  mocks.sync.mockReset();
  mocks.financial.mockReset();
  mocks.financial.mockResolvedValue({
    enabled: false,
    processed: 0,
    deferred: 0,
    stagedSourcesOnly: true,
  });
});

it("refuses missing and invalid worker credentials before any queued work runs", async () => {
  mocks.rpc.mockResolvedValue({ data: false, error: null });
  for (const authorization of [null, "Bearer invalid"]) {
    const init: RequestInit = {
      method: "POST",
      ...(authorization ? { headers: { authorization } } : {}),
    };
    const response = await handleAutomationWorker(
      new Request("https://preview.test/api/public/automation/worker", init),
    );
    expect(response.status).toBe(401);
    await expect(response.text()).resolves.toBe("unauthorized");
  }
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.render).not.toHaveBeenCalled();
  expect(mocks.contacts).not.toHaveBeenCalled();
  expect(mocks.sync).not.toHaveBeenCalled();
});

it("valid scheduler credentials invoke the shared worker once without enabling financial posting", async () => {
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.render.mockResolvedValue({ completed: 0 });
  mocks.contacts.mockResolvedValue({
    completed: 1,
    review: 0,
    financialPostingEnabled: false,
  });
  mocks.sync.mockResolvedValue({
    completed: 0,
    deferred: 0,
    noBalanceChanges: true,
    financialPostingEnabled: false,
  });
  const response = await handleAutomationWorker(
    new Request("https://preview.test/api/public/automation/worker", {
      method: "POST",
      headers: { authorization: "Bearer synthetic-test-only" },
    }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    contacts: { completed: 1, financialPostingEnabled: false },
    wafeq: { noBalanceChanges: true, financialPostingEnabled: false },
    financial: { processed: 0, stagedSourcesOnly: true },
  });
  expect(mocks.contacts).toHaveBeenCalledTimes(1);
  expect(mocks.sync).toHaveBeenCalledTimes(1);
  expect(mocks.financial).toHaveBeenCalledWith(5);
});
it("credential-check failure and authenticated wrong method cannot execute queued work", async () => {
  mocks.rpc.mockResolvedValueOnce({
    data: null,
    error: { message: "unavailable" },
  });
  expect(
    (
      await handleAutomationWorker(
        new Request("https://preview.test/api/public/automation/worker", {
          method: "POST",
        }),
      )
    ).status,
  ).toBe(401);
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  expect(
    (
      await handleAutomationWorker(
        new Request("https://preview.test/api/public/automation/worker", {
          method: "GET",
          headers: { authorization: "Bearer synthetic-test-only" },
        }),
      )
    ).status,
  ).toBe(405);
  expect(mocks.render).not.toHaveBeenCalled();
  expect(mocks.contacts).not.toHaveBeenCalled();
  expect(mocks.sync).not.toHaveBeenCalled();
  expect(mocks.financial).not.toHaveBeenCalled();
});
it("a paused test-only financial worker preserves successful shared scheduler work", async () => {
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.render.mockResolvedValue({ completed: 0 });
  mocks.contacts.mockResolvedValue({ completed: 0 });
  mocks.sync.mockResolvedValue({ completed: 0 });
  mocks.financial.mockResolvedValue({
    enabled: false,
    connections: 0,
    processed: 0,
    deferred: 0,
    stagedSourcesOnly: true,
    reason: "wafeq_test_backend_required",
  });
  const response = await handleAutomationWorker(
    new Request("https://preview.test/api/public/automation/worker", {
      method: "POST",
      headers: { authorization: "Bearer synthetic-test-only" },
    }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    wafeq: { completed: 0 },
    financial: { enabled: false, processed: 0 },
  });
  expect(mocks.sync).toHaveBeenCalledTimes(1);
});
