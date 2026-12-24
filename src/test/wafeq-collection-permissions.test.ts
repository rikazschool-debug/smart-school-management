import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  process: vi.fn(),
  rpc: vi.fn(),
  eq: vi.fn(),
  single: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const b: Record<string, (v?: unknown) => unknown> = {};
    b["middleware"] = () => b;
    b["inputValidator"] = () => b;
    b["handler"] = (fn) => fn;
    return b;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/lib/wafeq-financial.server", () => ({
  processRecordedCollection: mocks.process,
}));
import { processRecordedStudentCollection } from "@/lib/wafeq-financial.functions";
const studentId = "630090f1-9b34-45bd-8295-f7500a9ee55c",
  collectionId = "b76d5167-cc61-422e-b43c-36784d8a83c4",
  owner = "d3e704be-32b4-4cce-9b8b-7e459d143783";
let method: string, collect: boolean, approve: boolean, available: boolean;
beforeEach(() => {
  vi.clearAllMocks();
  method = "mada";
  collect = true;
  approve = false;
  available = true;
  mocks.process.mockResolvedValue({ postingEnabled: false, queued: true });
  mocks.rpc.mockImplementation(async (name, args) =>
    name === "sf_get"
      ? {
          data: {
            collections: available
              ? [
                  {
                    id: collectionId,
                    student_id: studentId,
                    org_id: "org-from-record",
                    school_id: "school",
                    method,
                  },
                ]
              : [],
          },
          error: null,
        }
      : { data: args._action === "collect" ? collect : approve, error: null },
  );
});
function run() {
  const invoke = processRecordedStudentCollection as unknown as (args: unknown) => Promise<unknown>;
  return invoke({
    data: { studentId, collectionId },
    context: {
      userId: owner,
      supabase: {
        from: () => {
          throw Error("RPC-only finance tables");
        },
        rpc: mocks.rpc,
      },
    },
  });
}
it("ordinary authorized collection calls the worker with persisted organization and no approval request", async () => {
  await run();
  expect(mocks.rpc).toHaveBeenCalledWith("sf_get", { _student: studentId });
  expect(mocks.process).toHaveBeenCalledWith(owner, "org-from-record", collectionId);
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
});
it("approve permission is not a substitute for ordinary collection permission", async () => {
  collect = false;
  approve = true;
  await expect(run()).rejects.toThrow("غير مصرح");
  expect(mocks.process).not.toHaveBeenCalled();
});
it("a bank-review approver may resume only the bank collection path", async () => {
  method = "bank";
  collect = false;
  approve = true;
  await run();
  expect(mocks.rpc).toHaveBeenCalledWith("sf_can", {
    _school: "school",
    _action: "approve",
  });
  expect(mocks.process).toHaveBeenCalledTimes(1);
});
it("a bank approver without either permission cannot start processing", async () => {
  method = "bank";
  collect = false;
  await expect(run()).rejects.toThrow("غير مصرح");
  expect(mocks.process).not.toHaveBeenCalled();
});
it("an unavailable or different student collection is rejected before privileged processing", async () => {
  available = false;
  await expect(run()).rejects.toThrow("السداد غير متاح");
  expect(mocks.process).not.toHaveBeenCalled();
  expect(mocks.rpc).toHaveBeenCalledTimes(1);
});
it("another student in an unexpected account payload cannot authorize the collection", async () => {
  mocks.rpc.mockResolvedValue({
    data: {
      collections: [
        {
          id: collectionId,
          student_id: "other",
          org_id: "org",
          school_id: "school",
        },
      ],
    },
    error: null,
  });
  await expect(run()).rejects.toThrow("السداد غير متاح");
  expect(mocks.process).not.toHaveBeenCalled();
});
