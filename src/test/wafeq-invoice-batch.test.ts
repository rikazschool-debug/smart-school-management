import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  tables: {} as Record<string, unknown>,
  testBackend: true,
  enabled: true,
  cursor: null as string | null,
  ors: [] as string[][],
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: m.rpc, from: m.from },
}));
vi.mock("@/lib/connection-test-policy", () => ({
  isConnectionTestBackend: () => m.testBackend,
}));
import {
  processWafeqInvoiceBatch,
  readWafeqInvoiceBacklog,
  runScheduledWafeqFinancialWorker,
} from "@/lib/wafeq-financial.server";
const year = "year-1",
  connection = "connection-1",
  org = "org-1",
  actor = "owner-1";
beforeEach(() => {
  vi.clearAllMocks();
  m.enabled = true;
  m.cursor = null;
  m.testBackend = true;
  m.ors = [];
  m.tables = {
    wf_connections: {
      id: connection,
      org_id: org,
      financial_posting_enabled: true,
      posting_year_ids: [year],
      status: "connected",
      environment: "demo",
    },
    wf_school_links: [{ school_id: "school-1" }],
    academic_years: { id: year },
    sf_obligations: [
      {
        id: "obligation-1",
        amount: 1000,
        student_id: "student-1",
        school_id: "school-1",
      },
    ],
    wf_operations: [
      {
        source_id: "obligation-1",
        state: "succeeded",
        wafeq_id: "inv_saved",
        last_error: null,
      },
    ],
  };
  m.rpc.mockImplementation(async (name: string) => ({
    data: name === "_wf_owner" || name === "_wf_connection_authorize" ? true : null,
    error: null,
  }));
  m.from.mockImplementation((table: string) => {
    const q: Record<string, unknown> = {};
    let filtered: unknown;
    for (const method of ["select", "eq", "in", "is", "order"]) q[method] = () => q;
    q["or"] = (...args: string[]) => {
      m.ors.push(args);
      return q;
    };
    q["not"] = (column: string, operator: string, value: unknown) => {
      if (table === "wf_operations" && column === "wafeq_id" && operator === "is" && value === null)
        filtered = (m.tables[table] as { wafeq_id: unknown }[]).filter(
          (row) => row.wafeq_id != null,
        );
      return q;
    };
    q["gt"] = (_column: string, value: string) => {
      m.cursor = value;
      return q;
    };
    q["limit"] = () => q;
    q["single"] = async () => ({ data: m.tables[table], error: null });
    q["maybeSingle"] = async () => ({ data: m.tables[table], error: null });
    q["then"] = (resolve: (value: unknown) => unknown) =>
      resolve({ data: filtered ?? m.tables[table] ?? [], error: null });
    return q;
  });
});
describe("owner-confirmed invoice batches", () => {
  it("reuses a successful saved operation and never stages or claims it again", async () => {
    const result = await processWafeqInvoiceBatch(
      actor,
      org,
      connection,
      year,
      null,
      "اعتماد الدفعة",
      10,
    );
    expect(result).toMatchObject({
      scanned: 1,
      sent: 0,
      review: 0,
      done: true,
    });
    expect(result.items[0]).toMatchObject({
      state: "succeeded",
      documentId: "inv_saved",
      reused: true,
    });
    expect(m.rpc.mock.calls.map(([name]) => name)).not.toContain("_wf_source_projection");
    expect(m.rpc.mock.calls.map(([name]) => name)).not.toContain("_wf_fin_claim");
  });
  it("uses the cursor and refuses a closed connection before reading candidates", async () => {
    const result = await processWafeqInvoiceBatch(
      actor,
      org,
      connection,
      year,
      "previous-id",
      "اعتماد الدفعة",
      1,
    );
    expect(m.cursor).toBe("previous-id");
    expect(result.done).toBe(false);
    m.tables["wf_connections"] = {
      ...(m.tables["wf_connections"] as object),
      financial_posting_enabled: false,
    };
    await expect(
      processWafeqInvoiceBatch(actor, org, connection, year, null, "اعتماد الدفعة"),
    ).rejects.toThrow("financial_posting_disabled");
  });
  it("backlog excludes only official successes and never treats a simulation success as an invoice", async () => {
    expect(await readWafeqInvoiceBacklog(actor, org, connection, year)).toMatchObject({
      pending: 0,
      amount: 0,
    });
    m.tables["wf_operations"] = [{ source_id: "obligation-1", state: "succeeded", wafeq_id: null }];
    expect(await readWafeqInvoiceBacklog(actor, org, connection, year)).toMatchObject({
      pending: 1,
      amount: 1000,
    });
  });
  it("scheduled processing has no source staging when there is no live connection", async () => {
    m.tables["wf_connections"] = [];
    expect(await runScheduledWafeqFinancialWorker()).toMatchObject({
      connections: 0,
      processed: 0,
      stagedSourcesOnly: true,
    });
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("outside the test backend pauses only financial work without touching data", async () => {
    m.testBackend = false;
    expect(await runScheduledWafeqFinancialWorker()).toMatchObject({
      enabled: false,
      processed: 0,
      reason: "wafeq_test_backend_required",
    });
    expect(m.from).not.toHaveBeenCalled();
    expect(m.rpc).not.toHaveBeenCalled();
    await expect(
      processWafeqInvoiceBatch(actor, org, connection, year, null, "اعتماد الدفعة"),
    ).rejects.toThrow("wafeq_test_backend_required");
    expect(m.from).not.toHaveBeenCalled();
  });
  it("a nonowner cannot read candidates or send an invoice batch", async () => {
    m.rpc.mockResolvedValue({ data: false, error: null });
    await expect(
      processWafeqInvoiceBatch(actor, org, connection, year, null, "اعتماد الدفعة"),
    ).rejects.toThrow("owner_required");
    expect(m.from).not.toHaveBeenCalled();
  });
  it("an unapproved year cannot send even when the connection is open", async () => {
    m.tables["wf_connections"] = {
      ...(m.tables["wf_connections"] as object),
      posting_year_ids: ["another-year"],
    };
    await expect(
      processWafeqInvoiceBatch(actor, org, connection, year, null, "اعتماد الدفعة"),
    ).rejects.toThrow("posting_year_not_approved");
    expect(m.from.mock.calls.map(([table]) => table)).not.toContain("sf_obligations");
  });
  it("scheduler holds connections with no recorded opening owner", async () => {
    m.tables["wf_connections"] = [{ id: connection, org_id: org }];
    m.tables["wf_audit"] = null;
    expect(await runScheduledWafeqFinancialWorker()).toMatchObject({
      connections: 1,
      processed: 0,
      deferred: 1,
    });
    expect(m.rpc).not.toHaveBeenCalled();
  });
  it("scheduler holds an opener who no longer has owner authority", async () => {
    m.tables["wf_connections"] = [{ id: connection, org_id: org }];
    m.tables["wf_audit"] = { actor };
    m.rpc.mockResolvedValue({ data: false, error: null });
    expect(await runScheduledWafeqFinancialWorker()).toMatchObject({
      processed: 0,
      deferred: 1,
    });
    expect(m.rpc.mock.calls.map(([name]) => name)).toEqual(["_wf_owner"]);
  });
  it("scheduled queue excludes future retries before claiming any operation", async () => {
    m.tables["wf_connections"] = [
      {
        id: connection,
        org_id: org,
        financial_posting_enabled: true,
        posting_year_ids: [year],
        status: "connected",
        environment: "demo",
      },
    ];
    m.tables["wf_audit"] = { actor };
    m.tables["wf_operations"] = [];
    expect(await runScheduledWafeqFinancialWorker()).toMatchObject({
      enabled: true,
      connections: 1,
      processed: 0,
      deferred: 0,
    });
    expect(
      m.ors.flat().some((value) => value.startsWith("next_retry_at.is.null,next_retry_at.lte.")),
    ).toBe(true);
    expect(m.rpc.mock.calls.map(([name]) => name)).not.toContain("_wf_fin_claim");
  });
});
