// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  rpc: vi.fn(),
  from: vi.fn(),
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
vi.mock("@/lib/wafeq-phase2.server", () => ({ phase2Access: mocks.access }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: mocks.rpc, from: mocks.from },
}));
import { getWafeqPhase2Readiness } from "@/lib/wafeq-phase2.functions";
const read = getWafeqPhase2Readiness as unknown as (input: {
  data: { orgId: string; connectionId: string };
  context: { userId: string };
}) => Promise<Record<string, unknown>>;
const input = {
  data: { orgId: "org", connectionId: "connection" },
  context: { userId: "owner" },
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.access.mockResolvedValue({});
  mocks.rpc.mockResolvedValue({
    data: { total: 261, ready: 259, conflicts: 0 },
    error: null,
  });
  mocks.from.mockImplementation((table: string) => {
    let documented = false;
    const result = () =>
      table === "wf_connections"
        ? { data: { wafeq_organization_id: "al-raa" }, error: null }
        : table === "students"
          ? {
              data: [
                {
                  id: "5a055a4b-ec58-4286-8806-666fdded1f57",
                  csmart_no: null,
                  national_id: null,
                },
                {
                  id: "630090f1-9b34-45bd-8295-f7500a9ee55c",
                  csmart_no: null,
                  national_id: null,
                },
              ],
              error: null,
            }
          : { count: documented ? 260 : 261, data: null, error: null };
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "is", "in", "not"])
      chain[method] = (...args: unknown[]) => {
        mocks.calls.push({ table, method, args });
        if (method === "not") documented = true;
        return chain;
      };
    chain["single"] = () => Promise.resolve(result());
    chain["then"] = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return chain;
  });
});
it("owner-authorized readiness performs scoped SELECTs only and returns separate current counts", async () => {
  expect(await read(input)).toMatchObject({
    ready: 259,
    linked: 261,
    documented: 260,
    undocumented: 1,
    incompleteTestRecords: 2,
  });
  expect(mocks.rpc).toHaveBeenCalledWith("_wf_p2_readiness", {
    _actor: "owner",
    _org: "org",
    _connection: "connection",
  });
  expect(
    mocks.calls.filter(
      (c) => c.table === "wf_customer_links" && c.method === "eq" && c.args[0] === "connection_id",
    ),
  ).toHaveLength(2);
  expect(
    mocks.calls.some(
      (c) => c.method === "eq" && c.args[0] === "wafeq_organization_id" && c.args[1] === "al-raa",
    ),
  ).toBe(true);
  expect(mocks.calls.every((c) => ["select", "eq", "is", "in", "not"].includes(c.method))).toBe(
    true,
  );
});
it("SQL owner refusal prevents all new aggregate table reads", async () => {
  mocks.rpc.mockResolvedValue({
    data: null,
    error: { message: "owner_required" },
  });
  await expect(read(input)).rejects.toThrow("تعذر قراءة جاهزية الطلاب");
  expect(mocks.from).not.toHaveBeenCalled();
});
it("failed count reads never turn unavailable indicators into a false zero", async () => {
  mocks.from.mockReturnValue({
    select: () => ({
      eq: () => ({
        eq: () => ({
          single: async () => ({
            data: null,
            error: { message: "unavailable" },
          }),
        }),
      }),
    }),
  });
  await expect(read(input)).rejects.toThrow("تعذر إثبات منشأة الاتصال");
});
