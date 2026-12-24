// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  admin: vi.fn(),
  scoped: vi.fn(),
  rpc: vi.fn(),
  payments: vi.fn(),
  calls: [] as { table: string; method: string; args: unknown[] }[],
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (handler: unknown) => handler,
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.admin, rpc: mocks.rpc },
}));
vi.mock("@/lib/wafeq-phase2.server", () => ({ phase2Read: mocks.payments }));
import { getWafeqReceiptConnections } from "@/lib/wafeq-phase2.functions";
const read = getWafeqReceiptConnections as unknown as (input: {
  data: { schoolId: string; studentIds: string[] };
  context: { userId: string; supabase: { from: typeof mocks.scoped } };
}) => Promise<unknown[]>;
const input = {
  data: { schoolId: "school", studentIds: ["linked", "unlinked", "private"] },
  context: { userId: "actor", supabase: { from: mocks.scoped } },
};
function query(table: string, result: unknown) {
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "not", "in"])
    chain[method] = (...args: unknown[]) => {
      mocks.calls.push({ table, method, args });
      return chain;
    };
  chain["single"] = async () => result;
  chain["then"] = (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  mocks.scoped.mockImplementation((table) =>
    query(table, {
      data: table === "schools" ? { org_id: "org" } : [{ id: "linked" }, { id: "unlinked" }],
      error: null,
    }),
  );
  mocks.admin.mockImplementation((table) =>
    query(table, {
      data:
        table === "wf_connections"
          ? [
              {
                id: "connection",
                org_id: "org",
                wafeq_organization_id: "provider",
              },
            ]
          : [{ party_id: "linked" }],
      error: null,
    }),
  );
  mocks.rpc.mockResolvedValue({ data: { family: false }, error: null });
});
it("discovers verified linked students in one bounded read instead of probing unlinked students", async () => {
  expect(await read(input)).toEqual([{ studentId: "linked", id: "connection", orgId: "org" }]);
  expect(mocks.rpc).toHaveBeenCalledTimes(2);
  expect(mocks.payments).not.toHaveBeenCalled();
  expect(mocks.rpc).toHaveBeenCalledWith("_wf_p2_authorize", {
    _actor: "actor",
    _org: "org",
    _connection: "connection",
    _student: "linked",
    _action: "read",
  });
  expect(mocks.calls).toContainEqual({
    table: "wf_customer_links",
    method: "in",
    args: ["party_id", ["linked", "unlinked"]],
  });
  for (const [field, value] of [
    ["org_id", "org"],
    ["connection_id", "connection"],
    ["wafeq_organization_id", "provider"],
    ["status", "linked"],
  ])
    expect(mocks.calls).toContainEqual({
      table: "wf_customer_links",
      method: "eq",
      args: [field, value],
    });
  expect(mocks.calls).toContainEqual({
    table: "wf_customer_links",
    method: "is",
    args: ["ended_at", null],
  });
  expect(mocks.calls).toContainEqual({
    table: "wf_customer_links",
    method: "not",
    args: ["verified_at", "is", null],
  });
});
it("does not return a linked identity when its live document permission is refused", async () => {
  mocks.rpc.mockImplementation(async (name) => ({
    data: false,
    error: name === "_wf_owner" ? null : { message: "denied" },
  }));
  expect(await read(input)).toEqual([]);
});
it("uses the complete owner-authorized Wafeq payment index to skip students without receipts", async () => {
  mocks.rpc.mockImplementation(async (name) => ({
    data: name === "_wf_owner" ? true : {},
    error: null,
  }));
  mocks.payments.mockResolvedValue([{ contact: { id: "payer-contact" } }]);
  mocks.admin.mockImplementation((table) =>
    query(table, {
      data:
        table === "wf_connections"
          ? [
              {
                id: "connection",
                org_id: "org",
                wafeq_organization_id: "provider",
              },
            ]
          : [
              { party_id: "linked", wafeq_contact_id: "payer-contact" },
              { party_id: "unlinked", wafeq_contact_id: "no-payments" },
            ],
      error: null,
    }),
  );
  expect(await read(input)).toEqual([{ studentId: "linked", id: "connection", orgId: "org" }]);
  expect(mocks.payments).toHaveBeenCalledWith("actor", "org", "connection", "payments", "payments");
  expect(mocks.rpc.mock.calls.filter(([name]) => name === "_wf_p2_authorize")).toHaveLength(1);
});
it("does not certify completeness when the owner payment index fails", async () => {
  mocks.rpc.mockResolvedValue({ data: true, error: null });
  mocks.payments.mockRejectedValue(new Error("قراءة غير مكتملة"));
  await expect(read(input)).rejects.toThrow("قراءة غير مكتملة");
});
it("fails visibly on discovery failure rather than returning an apparently complete empty register", async () => {
  mocks.admin.mockImplementation((table) =>
    query(table, { data: null, error: { message: "unavailable" } }),
  );
  await expect(read(input)).rejects.toThrow("تعذر قراءة اتصالات وافق");
});
it("never discovers privileged links for a school the caller cannot read", async () => {
  mocks.scoped.mockImplementation((table) =>
    query(table, { data: null, error: { message: "denied" } }),
  );
  await expect(read(input)).rejects.toThrow("تعذر قراءة نطاق الطلاب");
  expect(mocks.admin).not.toHaveBeenCalled();
});
