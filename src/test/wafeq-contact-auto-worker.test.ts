// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), execute: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc },
}));
vi.mock("@/lib/wafeq-phase2-contact.server", () => ({
  executePhase2Contact: mocks.execute,
}));
import { runWafeqContactAutoWorker } from "@/lib/wafeq-status.server";

beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.execute.mockReset();
});

it("processes new-student claims through the existing verified execution and marks failures for review without another dispatch", async () => {
  const claims = [
    {
      id: "one",
      lease: "lease-one",
      actor: "owner",
      org: "org",
      connection: "connection",
      student: "student-one",
    },
    {
      id: "two",
      lease: "lease-two",
      actor: "owner",
      org: "org",
      connection: "connection",
      student: "student-two",
    },
    null,
  ];
  mocks.rpc.mockImplementation(async (name: string) => ({
    data: name === "_wf_p2_contact_auto_claim" ? claims.shift() : null,
    error: null,
  }));
  mocks.execute
    .mockResolvedValueOnce({ persistenceVerified: true })
    .mockRejectedValueOnce(new Error("unknown"));
  await expect(runWafeqContactAutoWorker(10)).resolves.toEqual({
    completed: 1,
    review: 1,
    financialPostingEnabled: false,
  });
  expect(mocks.execute).toHaveBeenCalledTimes(2);
  expect(mocks.execute.mock.calls.every((call) => call[4] === true)).toBe(true);
  expect(
    mocks.rpc.mock.calls
      .filter(([name]) => name === "_wf_p2_contact_auto_finish")
      .map(([, args]) => args._state),
  ).toEqual(["succeeded", "review"]);
});
