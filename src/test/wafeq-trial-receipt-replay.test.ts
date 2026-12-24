import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  stage: vi.fn(),
  inspect: vi.fn(),
  execute: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
vi.mock("@/lib/wafeq-financial.server", () => ({
  stageWafeqSourceJourney: mocks.stage,
  inspectExistingWafeqPayment: mocks.inspect,
  runApprovedWafeqTestOperation: mocks.execute,
}));
import { continueSavedTrialReceipt } from "@/lib/wafeq-issued-repair.server";
import { issuedRepairStudent } from "@/lib/wafeq/issued-repair";
let saved: Record<string, unknown>;
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  vi.clearAllMocks();
  saved = {
    student_id: issuedRepairStudent,
    amount: 500,
    status: "pending_accounting",
    wafeq_id: "pay_saved",
    accounting_confirmed: true,
  };
  const q = {
    select: () => q,
    eq: () => q,
    single: async () => ({ data: saved, error: null }),
  };
  mocks.from.mockReturnValue(q);
  mocks.rpc.mockResolvedValue({ data: true, error: null });
});
it("a repeated continuation returns the saved receipt without staging, inspecting or sending again", async () => {
  expect(await continueSavedTrialReceipt("owner", "org")).toEqual({
    outcome: "succeeded",
    documentId: "pay_saved",
    replay: true,
  });
  expect(mocks.stage).not.toHaveBeenCalled();
  expect(mocks.inspect).not.toHaveBeenCalled();
  expect(mocks.execute).not.toHaveBeenCalled();
});
it.each([{ student_id: "another_student" }, { amount: 499 }, { status: "reversed" }])(
  "refuses altered collection identity %j",
  async (change) => {
    saved = { ...saved, ...change };
    await expect(continueSavedTrialReceipt("owner", "org")).rejects.toThrow(
      "saved_trial_collection_required",
    );
    expect(mocks.execute).not.toHaveBeenCalled();
  },
);
it("refuses an unauthorized actor even for an already confirmed receipt", async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: Error("denied") });
  await expect(continueSavedTrialReceipt("other", "org")).rejects.toThrow("غير مصرح");
  expect(mocks.execute).not.toHaveBeenCalled();
});
it("cannot run on production", async () => {
  vi.stubEnv("SUPABASE_URL", "https://production.invalid");
  await expect(continueSavedTrialReceipt("owner", "org")).rejects.toThrow("test_backend_required");
  expect(mocks.from).not.toHaveBeenCalled();
});
