import { beforeEach, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
const mocks = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: mocks.from },
}));
import { supplementReceiptPayments } from "@/lib/wafeq-phase2.server";
const payment = {
  id: "pay-1",
  amount: "500.00",
  payment_number: "SYS-CUS-PAY-10",
};
const collection = {
  id: "collection-1",
  org_id: "org",
  student_id: "student",
  wafeq_id: "pay-1",
  amount: "500.00",
  accounting_confirmed: true,
  status: "pending_accounting",
  payload: {},
  school_id: "school",
  paid_at: "2026-12-21",
};
const snapshot = {
  payer_name: "اسم المسدد المحفوظ",
  allocations: [{ kind: "tuition", year: "2025/2026", amount: "500.00" }],
};
function query(data: unknown, error: unknown = null) {
  const q = {
    select: vi.fn(() => q),
    eq: vi.fn(() => q),
    neq: vi.fn(() => q),
    in: vi.fn(() => q),
    then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data, error }).then(resolve),
  };
  return q;
}
beforeEach(() => mocks.from.mockReset());
function clientFor(
  operation: unknown[] = [
    {
      source_id: "collection-1",
      org_id: "org",
      student_id: "student",
      wafeq_id: "pay-1",
    },
  ],
  denied = false,
) {
  const collections = {
    data: { collections: [collection] },
    error: denied ? { message: "denied" } : null,
  };
  const receipts = {
    data: [
      {
        org_id: "org",
        student_id: "student",
        collection_id: "collection-1",
        snapshot,
      },
    ],
    error: null,
  };
  const years = query([
    {
      school_id: "school",
      name: "2025/2026",
      start_date: "2025-08-01",
      end_date: "2026-07-01",
    },
    {
      school_id: "school",
      name: "2026/2027",
      start_date: "2026-08-01",
      end_date: "2027-07-01",
    },
  ]);
  const operations = query(operation);
  mocks.from.mockReturnValue(operations);
  const from = vi.fn(() => years);
  const rpc = vi.fn(async (name: string) => (name === "sf_get" ? collections : receipts));
  return {
    client: { from, rpc } as unknown as SupabaseClient<Database>,
    collections,
    receipts,
    operations,
    rpc,
    from,
  };
}
it("uses caller-bound student/org scope and the exact same-connection succeeded operation", async () => {
  const c = clientFor();
  const result = await supplementReceiptPayments(c.client, "org", "connection", "student", [
    payment,
  ]);
  expect(c.rpc).toHaveBeenCalledWith("sf_get", { _student: "student" });
  expect(c.rpc).toHaveBeenCalledWith("sf_student_receipts", {
    _student: "student",
  });
  expect(c.from).not.toHaveBeenCalledWith("sf_collections");
  expect(c.from).not.toHaveBeenCalledWith("sf_receipts");
  expect(c.operations.eq).toHaveBeenCalledWith("connection_id", "connection");
  expect(c.operations.eq).toHaveBeenCalledWith("state", "succeeded");
  expect(result[0]).toMatchObject({
    ...payment,
    rikaz_settlement: {
      payerName: "اسم المسدد المحفوظ",
      lines: [
        {
          description: "رسوم مرحلة من عام سابق — رسوم دراسية — 2025/2026",
          amount: "500.00",
        },
      ],
    },
  });
});
it("does not attach local details without matching operation proof or caller read access", async () => {
  for (const scenario of [
    { operations: [], denied: false },
    {
      operations: [
        {
          source_id: "collection-1",
          org_id: "org",
          student_id: "student",
          wafeq_id: "other-payment",
        },
      ],
      denied: false,
    },
    {
      operations: [
        {
          source_id: "collection-1",
          org_id: "org",
          student_id: "student",
          wafeq_id: "pay-1",
        },
      ],
      denied: true,
    },
  ]) {
    const c = clientFor(scenario.operations, scenario.denied);
    expect(
      await supplementReceiptPayments(c.client, "org", "connection", "student", [payment]),
    ).toEqual([payment]);
  }
});
it("returns each frozen payer through RPCs even when private table SELECT is unavailable", async () => {
  for (const [amount, payer] of [
    ["100.00", "ام ليلي"],
    ["1000.00", "جاسم محمد رشيدان"],
  ]) {
    const c = clientFor();
    c.collections.data.collections[0] = { ...collection, amount: amount! };
    c.receipts.data[0]!.snapshot = {
      ...snapshot,
      payer_name: payer!,
      allocations: [{ kind: "tuition", year: "2025/2026", amount: amount! }],
    };
    expect(
      (
        await supplementReceiptPayments(c.client, "org", "connection", "student", [
          { ...payment, amount },
        ])
      )[0],
    ).toMatchObject({ rikaz_settlement: { payerName: payer } });
  }
});
it("rejects wrong organization, wrong student, reversed and unconfirmed collections", async () => {
  for (const change of [
    { org_id: "other" },
    { student_id: "other" },
    { status: "reversed" },
    { accounting_confirmed: false },
  ]) {
    const c = clientFor();
    c.collections.data.collections[0] = { ...collection, ...change };
    expect(
      await supplementReceiptPayments(c.client, "org", "connection", "student", [payment]),
    ).toEqual([payment]);
  }
});
it("rejects a receipt from a different student or organization even with a matching collection ID", async () => {
  for (const change of [{ org_id: "other" }, { student_id: "other" }]) {
    const c = clientFor();
    Object.assign(c.receipts.data[0]!, change);
    expect(
      await supplementReceiptPayments(c.client, "org", "connection", "student", [payment]),
    ).toEqual([payment]);
  }
});
