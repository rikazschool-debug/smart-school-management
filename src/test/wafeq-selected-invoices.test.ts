import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({
  tables: {} as Record<string, unknown[]>,
  prior: {} as Record<string, unknown>,
  rpc: vi.fn(),
  official: {} as Record<string, unknown[] | Error>,
  simulate: vi.fn(),
  worker: vi.fn(),
  stage: vi.fn(),
  blockers: {} as Record<string, string[]>,
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const query = (table: string) => {
    const q: Record<string, unknown> = {};
    let source = "";
    for (const k of ["select", "in", "order", "limit"]) q[k] = () => q;
    q["eq"] = (column: string, value: string) => {
      if (column === "source_id") source = value;
      return q;
    };
    q["single"] = async () => ({
      data: (m.tables[table] ?? [])[0],
      error: null,
    });
    q["maybeSingle"] = async () => ({
      data: table === "wf_operations" ? (m.prior[source] ?? null) : null,
      error: null,
    });
    q["then"] = (ok: (v: unknown) => unknown) => ok({ data: m.tables[table] ?? [], error: null });
    return q;
  };
  return {
    supabaseAdmin: {
      from: query,
      rpc: (fn: string, args: Record<string, unknown>) => {
        m.rpc(fn, args);
        return Promise.resolve({
          data:
            fn === "_wf_source_projection"
              ? {
                  source: { id: args["_id"] },
                  mapping_snapshot: {},
                  source_hash: "h",
                }
              : true,
          error: null,
        });
      },
    },
  };
});
vi.mock("@/lib/wafeq-phase2.server", () => ({
  phase2Documents: async (_a: string, _o: string, _c: string, student: string) => {
    const v = m.official[student];
    if (v instanceof Error) throw v;
    return { invoices: v ?? [] };
  },
}));
vi.mock("@/lib/wafeq/financial", () => ({
  buildSourcePreview: (source: { id: string }) => ({
    payload: { status: "DRAFT" },
    blockers: [...(m.blockers[source.id] ?? [])],
  }),
}));
vi.mock("@/lib/wafeq-service-item.server", () => ({
  applyServiceItem: async () => undefined,
}));
vi.mock("@/lib/wafeq-guardian-fields.server", () => ({
  applyInvoiceGuardianFields: async () => undefined,
}));
vi.mock("@/lib/wafeq-financial.server", () => ({
  stageWafeqSourceJourney: m.stage,
  runExternalWafeqWorker: m.worker,
}));
vi.mock("@/lib/wafeq-phase2-execution.server", () => ({
  phase2SimulateDraft: m.simulate,
}));
import {
  issueSelectedInvoices,
  previewSelectedInvoices,
} from "@/lib/wafeq-selected-invoices.server";
const input = {
  orgId: "org",
  connectionId: "conn",
  schoolId: "school",
  yearId: "year",
  studentIds: ["s1", "s2"],
};
const due = (id: string, student: string, wafeq: string | null = null) => ({
  id,
  student_id: student,
  wafeq_id: wafeq,
  status: "pending",
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://czoaudsfbinpkwqsmhrd.supabase.co");
  m.tables = {
    schools: [{ org_id: "org" }],
    students: [{ id: "s1" }, { id: "s2" }],
    sf_obligations: [due("a", "s1"), due("b", "s1"), due("c", "s2")],
  };
  m.prior = {};
  m.official = {};
  m.blockers = {};
  m.simulate.mockResolvedValue({ replayed: false });
});
describe("issuing invoices for selected students", () => {
  it("counts new, existing and stopped items before confirmation", async () => {
    m.official["s1"] = [
      {
        id: "inv_draft",
        status: "DRAFT",
        external_id: "rikaz:sf_obligations:a",
      },
    ];
    m.blockers["c"] = ["customer_mapping_required"];
    const r = await previewSelectedInvoices("actor", input);
    expect(r).toMatchObject({ newCount: 1, existingCount: 1, blockedCount: 1 });
    expect(r.items.find((i) => i.sourceId === "a")).toMatchObject({
      state: "existing",
      documentId: "inv_draft",
    });
    expect(r.items.find((i) => i.sourceId === "b")?.state).toBe("new");
    expect(r.items.find((i) => i.sourceId === "c")?.state).toBe("blocked");
  });
  it("reuses an approved invoice of the same source too, and keeps separate dues of one student separate", async () => {
    m.official["s1"] = [{ id: "inv_sent", status: "SENT", external_id: "rikaz:sf_obligations:a" }];
    const r = await previewSelectedInvoices("actor", input);
    expect(r.items.filter((i) => i.studentId === "s1").map((i) => i.state)).toEqual([
      "existing",
      "new",
    ]);
  });
  it('never treats a failed Wafeq read or an earlier attempt as "no invoice"', async () => {
    m.official["s1"] = new Error("timeout");
    m.prior["c"] = { state: "unknown", wafeq_id: null, attempts: 1 };
    const r = await previewSelectedInvoices("actor", input);
    expect(r.newCount).toBe(0);
    expect(r.items.every((i) => i.state === "unknown")).toBe(true);
    expect(r.items[0]?.reason).toContain("بانتظار التحقق من وافق");
  });
  it("refuses a student outside the chosen school", async () => {
    m.tables["students"] = [{ id: "s1" }];
    await expect(previewSelectedInvoices("actor", input)).rejects.toThrow("خارج المدرسة");
  });
  it("simulation creates one draft per new source and opens no real sending", async () => {
    m.official["s1"] = [
      {
        id: "inv_draft",
        status: "DRAFT",
        external_id: "rikaz:sf_obligations:a",
      },
    ];
    const r = await issueSelectedInvoices("actor", input, true);
    expect(m.simulate.mock.calls.map((c) => c[3].obligationIds)).toEqual([["b"], ["c"]]);
    expect(r.items.filter((i) => i.state === "simulated")).toHaveLength(2);
    expect(m.rpc.mock.calls.map((c) => c[0])).not.toContain("_wf_request_student_invoices");
    expect(m.worker).not.toHaveBeenCalled();
    expect(m.stage).not.toHaveBeenCalled();
  });
  it("a repeated or double-clicked batch replays the same simulated drafts", async () => {
    m.simulate.mockResolvedValue({ replayed: true });
    const [first, second] = await Promise.all([
      issueSelectedInvoices("actor", input, true),
      issueSelectedInvoices("actor", input, true),
    ]);
    for (const r of [first, second])
      expect(r.items.map((i) => [i.state, i.reason])).toEqual(
        Array(3).fill(["simulated", "استُرجعت مسودة المحاكاة نفسها"]),
      );
    expect(new Set(m.simulate.mock.calls.map((c) => JSON.stringify(c[3]))).size).toBe(3);
  });
  it("a later run skips a source whose invoice now exists in Wafeq", async () => {
    m.official["s2"] = [{ id: "inv_c", status: "DRAFT", external_id: "rikaz:sf_obligations:c" }];
    await issueSelectedInvoices("actor", input, true);
    expect(m.simulate.mock.calls.map((c) => c[3].obligationIds[0])).toEqual(["a", "b"]);
  });
  it("a real request with a lost reply stays undecided and is not retried", async () => {
    m.stage.mockRejectedValue(new Error("response_lost"));
    m.tables["students"] = [{ id: "s2" }];
    m.tables["sf_obligations"] = [due("c", "s2")];
    const r = await issueSelectedInvoices("actor", { ...input, studentIds: ["s2"] }, false);
    expect(r.items[0]).toMatchObject({ state: "unknown" });
    expect(r.items[0]?.reason).toContain("بانتظار التحقق من وافق");
    expect(m.stage).toHaveBeenCalledTimes(1);
  });
});
