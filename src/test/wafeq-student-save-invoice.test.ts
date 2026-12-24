import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  allowed: true,
  rpc: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "order", "limit"]) q[k] = () => q;
    q["then"] = (ok: (v: unknown) => unknown) => ok({ data: m.tables[table] ?? [], error: null });
    return q;
  };
  return {
    supabaseAdmin: {
      from: query,
      rpc: (fn: string, args: unknown) => {
        m.rpc(fn, args);
        return Promise.resolve({ data: m.allowed, error: null });
      },
    },
  };
});
vi.mock("@/lib/connection-test-policy", () => ({
  isConnectionTestBackend: () => true,
}));
import { issueStudentInvoices } from "@/lib/wafeq-financial.server";
const year = "7c8b1afe-0000-4000-8000-000000000001",
  org = "a9a4b7e2-0000-4000-8000-000000000001",
  actor = "b0000000-0000-4000-8000-000000000001",
  student = "c0000000-0000-4000-8000-000000000001";
const obligation = {
  id: "d0000000-0000-4000-8000-000000000001",
  year_id: year,
  wafeq_id: null,
  status: "open",
};
const connection = (on: boolean, years: string[]) => ({
  financial_posting_enabled: on,
  posting_year_ids: years,
  status: "connected",
  environment: "demo",
});
describe("automatic invoice after saving a student", () => {
  beforeEach(() => {
    m.rpc.mockClear();
    m.allowed = true;
    m.tables = {
      sf_obligations: [obligation],
      wf_connections: [connection(true, [year])],
    };
  });
  it("sends nothing while the owner keeps sending closed", async () => {
    m.tables["wf_connections"] = [connection(false, [])];
    expect(await issueStudentInvoices(actor, org, student)).toEqual({
      state: "closed",
      total: 1,
      sent: 0,
    });
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("holds an invoice whose academic year the owner did not approve", async () => {
    m.tables["wf_connections"] = [connection(true, ["e0000000-0000-4000-8000-000000000009"])];
    expect((await issueStudentInvoices(actor, org, student)).state).toBe("year_not_approved");
  });
  it("holds the invoice when neither the registrar nor whoever opened sending holds Wafeq authority", async () => {
    m.allowed = false;
    m.tables["wf_audit"] = [{ actor: "f0000000-0000-4000-8000-000000000001", connection_id: "x" }];
    expect((await issueStudentInvoices(actor, org, student)).state).toBe("waiting_authority");
    expect(m.rpc.mock.calls.map((c) => c[0])).toEqual(["_wf_allowed", "_wf_allowed"]);
  });
  it("holds the invoice when no opening of the switch is on record", async () => {
    m.allowed = false;
    expect((await issueStudentInvoices(actor, org, student)).state).toBe("waiting_authority");
    expect(m.rpc.mock.calls.some((c) => c[0] === "_wf_audit")).toBe(false);
  });
  it("skips invoices already issued in Wafeq", async () => {
    m.tables["sf_obligations"] = [{ ...obligation, wafeq_id: "inv_1" }];
    expect((await issueStudentInvoices(actor, org, student)).state).toBe("none");
  });
});
