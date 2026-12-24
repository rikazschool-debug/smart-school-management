import { expect, it } from "vitest";
import { combinePhase2Previews, phase2CreditPreview } from "@/lib/wafeq-phase2-invoice.server";
import { readableDocument, serviceBinding, serviceDimension } from "@/lib/wafeq-phase2-services";
import { WAFEQ_PHASE2_ITEMS } from "@/lib/wafeq-phase2-map";
const rates = [
  { id: "edu", rate: 0, tax_type: "SALES" },
  { id: "sales", rate: 15, tax_type: "SALES" },
];
function invoice(id: string, amount: string, rate = "sales", type = "TAX_EXCLUSIVE") {
  return {
    studentName: "طالب",
    studentNumber: "000158",
    branchName: "فرع",
    yearName: "عام",
    term: 1,
    source: {
      id,
      school_id: "school",
      year_id: "year",
      student_id: "student",
      term: 1,
      approved_gross: amount,
      amount,
    },
    payload: {
      status: "DRAFT",
      contact: "contact",
      branch: "branch",
      currency: "SAR",
      tax_amount_type: type,
      discount_account: "discount-account",
      line_items: [
        {
          description: "رسوم",
          quantity: 1,
          unit_amount: amount,
          tax_rate: rate,
          ...(rate === "edu" ? { tax_exemption_reason: "VATEX-SA-EDU" } : {}),
        },
      ],
    },
    blockers: [],
  };
}
it("multi-line discounts preserve zero-rated education and taxable transport independently", () => {
  const r = combinePhase2Previews(
    [invoice("a", "100", "edu"), invoice("b", "200")],
    [],
    { kind: "fixed", value: "30" },
    rates,
  );
  expect(r.totals).toEqual({
    gross: "300.00",
    savedDiscount: "0.00",
    extraDiscount: "30.00",
    subtotal: "270.00",
    tax: "27.00",
    total: "297.00",
  });
  expect(r.lines.map((l) => l["discount_amount"])).toEqual(["10.00", "20.00"]);
  expect(r.lines.map((l) => l.tax)).toEqual(["0.00", "27.00"]);
  expect(r.payload.status).toBe("DRAFT");
  expect(r.realSendAllowed).toBe(false);
});
it("supports fixed/percent line discounts and limits invoice distribution to selected eligible lines", () => {
  const r = combinePhase2Previews(
    [invoice("a", "100"), invoice("b", "200")],
    [
      {
        obligationId: "a",
        quantity: "2",
        unitAmount: "50",
        eligible: false,
        discount: { kind: "percent", value: "10" },
      },
      { obligationId: "b", quantity: "1", unitAmount: "200", eligible: true },
    ],
    { kind: "fixed", value: "20" },
    rates,
  );
  expect(r.lines.map((l) => l["discount_amount"])).toEqual(["10.00", "20.00"]);
  expect(r.totals["total"]).toBe("310.50");
});
it("inclusive VAT is separated from the approved total without adding it again", () => {
  const r = combinePhase2Previews(
    [invoice("a", "100", "sales", "TAX_INCLUSIVE")],
    [],
    undefined,
    rates,
  );
  expect(r.totals).toMatchObject({
    subtotal: "86.96",
    tax: "13.04",
    total: "100.00",
  });
});
it.each([
  ["edu", "3350.00", "313.04"],
  ["sales", "3492.50", "455.54"],
])(
  "mixes exclusive tuition and inclusive transport for %s without repricing either source",
  (tuitionRate, total, tax) => {
    const tuition = invoice("tuition", "1000", tuitionRate),
      transport = invoice("transport", "2400", "sales", "TAX_INCLUSIVE");
    const r = combinePhase2Previews(
      [tuition, transport],
      [
        {
          obligationId: "tuition",
          quantity: "1",
          unitAmount: "1000",
          eligible: true,
          discount: { kind: "percent", value: "5" },
        },
      ],
      undefined,
      rates,
    );
    expect(r.blockers).toEqual([]);
    expect(r.totals).toMatchObject({ extraDiscount: "50.00", total, tax });
    expect(r.lines.map((l) => l.total)).toEqual([
      tuitionRate === "edu" ? "950.00" : "1092.50",
      "2400.00",
    ]);
    expect(r.payload.tax_amount_type).toBe("TAX_EXCLUSIVE");
    expect(r.payload.line_items[1]?.unit_amount).toBe("2086.96");
    expect(r.payload.line_items[1]?.discount).toBe(0);
    expect(r.lines[1]?.["unit_amount"]).toBe("2400");
    expect(r.payload.status).toBe("DRAFT");
    expect(r.realSendAllowed).toBe(false);
  },
);
it("refuses a mixed-pricing quantity conversion that would lose a source cent", () => {
  const r = combinePhase2Previews(
    [invoice("tuition", "1000", "edu"), invoice("transport", "2400", "sales", "TAX_INCLUSIVE")],
    [
      {
        obligationId: "transport",
        quantity: "3",
        unitAmount: "800",
        eligible: true,
      },
    ],
    undefined,
    rates,
  );
  expect(r.blockers).toContain(
    "البند transport: تحويل السعر الشامل لا يحفظ المبلغ والضريبة بدقة؛ الإرسال ممنوع",
  );
});
it("uses the official Wafeq fractional rate 0.15 as fifteen percent, not 0.15 percent", () => {
  const r = combinePhase2Previews([invoice("actual-transport", "1575")], [], undefined, [
    { id: "sales", rate: 0.15, tax_type: "SALES" },
  ]);
  expect(r.totals).toMatchObject({
    gross: "1575.00",
    subtotal: "1575.00",
    tax: "236.25",
    total: "1811.25",
  });
  expect(r.blockers).toEqual([]);
});
it("refuses duplicate or cross-student/year/branch lines and price splits that reprice existing source", () => {
  const a = invoice("a", "100");
  expect(() => combinePhase2Previews([a, a], [], undefined, rates)).toThrow("تكرار");
  expect(() =>
    combinePhase2Previews(
      [
        a,
        {
          ...invoice("b", "100"),
          source: { ...a.source, id: "b", year_id: "other" },
        },
      ],
      [],
      undefined,
      rates,
    ),
  ).toThrow("نفسها");
  expect(() =>
    combinePhase2Previews(
      [a],
      [{ obligationId: "a", quantity: "2", unitAmount: "100", eligible: true }],
      undefined,
      rates,
    ),
  ).toThrow("مبلغ ركاز");
  expect(() => combinePhase2Previews([a], [], { kind: "percent", value: "101" }, rates)).toThrow(
    "invalid_discount",
  );
});
it("missing official tax rates stay blocked while a native line percentage needs no document discount account", () => {
  const a = invoice("a", "100");
  const r = combinePhase2Previews(
    [{ ...a, payload: { ...a.payload, discount_account: undefined } }],
    [],
    { kind: "fixed", value: "10" },
    [],
  );
  expect(r.blockers).toEqual(["البند a: معدل الضريبة النظامي غير متحقق"]);
  expect(r.payload).not.toHaveProperty("discount_amount");
  expect(r.payload.line_items[0]?.discount).toBe(10);
});
it("recognizes every one of the64 exact service dimensions, including EARLY/SEC and far transport", () => {
  expect(WAFEQ_PHASE2_ITEMS.map((i) => serviceDimension(i.sku).wafeq_item_id)).toEqual(
    WAFEQ_PHASE2_ITEMS.map((i) => i.wafeq_item_id),
  );
  expect(serviceDimension("DHG-TUI-EARLY-06")).toMatchObject({
    stageCode: "EARLY",
    level: "06",
  });
  expect(serviceDimension("DHB-TRN-OW-FAR").transportOption).toBe("OW-FAR");
  expect(() => serviceDimension("made-up")).toThrow("الخريطة");
});
it("service choice is exact school/year/grade/subscription scope, never price or name matching", () => {
  const source = {
      school_id: "school",
      year_id: "year",
      kind: "transport",
      transport: { type: "outbound" },
    },
    map = serviceDimension("DHB-TRN-OW-FAR");
  const link = {
    school_id: "school",
    year_id: "year",
    kind: "transport",
    source_transport_type: "outbound",
    transport_option: "OW-FAR",
    approved: true,
    sku: map.sku,
    wafeq_item_id: map.wafeq_item_id,
    wafeq_organization_id: "org",
    connection_revision: 1,
  };
  const items = [{ sku: map.sku, state: "verified", itemId: map.wafeq_item_id }];
  expect(serviceBinding(source, {}, [link], "org", 1, items).itemId).toBe(map.wafeq_item_id);
  for (const changed of [
    { year_id: "other" },
    { approved: false },
    { wafeq_organization_id: "other" },
    { source_transport_type: "return" },
  ])
    expect(
      serviceBinding(source, {}, [{ ...link, ...changed }], "org", 1, items).blocker,
    ).toBeTruthy();
  expect(serviceBinding(source, {}, [link, link], "org", 1, items).blocker).toBeTruthy();
});
it("family cannot see drafts, another child/contact, another branch or another organization", () => {
  const document = {
    id: "invoice",
    contact: "student-contact",
    branch: "branch",
    status: "SENT",
    organization: "org",
  };
  expect(readableDocument(document, "student-contact", true, ["branch"], "org")).toBe(true);
  expect(
    readableDocument({ ...document, status: "DRAFT" }, "student-contact", true, ["branch"], "org"),
  ).toBe(false);
  expect(
    readableDocument(
      { ...document, status: "FINALIZED" },
      "student-contact",
      true,
      ["branch"],
      "org",
    ),
  ).toBe(false);
  expect(
    readableDocument({ ...document, status: "DRAFT" }, "student-contact", false, ["branch"], "org"),
  ).toBe(true);
  for (const changed of [{ contact: "sibling" }, { branch: "other" }, { organization: "other" }])
    expect(
      readableDocument({ ...document, ...changed }, "student-contact", true, ["branch"], "org"),
    ).toBe(false);
});

it("credit selects an original line, preserves its branch/tax and never reapplies the original discount", () => {
  const original = {
    id: "issued",
    status: "SENT",
    contact: "c",
    branch: "b",
    currency: "SAR",
    tax_amount_type: "TAX_EXCLUSIVE",
    amount: "300",
    line_items: [
      {
        item: "i",
        account: "a",
        tax_rate: "edu",
        tax_exemption_reason: "VATEX-SA-EDU",
        quantity: 1,
        unit_amount: "100",
        discount_amount: "10",
      },
      { item: "t", tax_rate: "sales", quantity: 1, unit_amount: "200" },
    ],
  };
  const r = phase2CreditPreview(original, "20", "سبب", "2026-12-15", "n", 0);
  expect(r.payload["branch"]).toBe("b");
  expect((r.payload["line_items"] as Record<string, unknown>[])[0]).toMatchObject({
    unit_amount: "20",
    tax_rate: "edu",
    tax_exemption_reason: "VATEX-SA-EDU",
  });
  expect((r.payload["line_items"] as Record<string, unknown>[])[0]).not.toHaveProperty(
    "discount_amount",
  );
  expect(() => phase2CreditPreview(original, "91", "سبب", "2026-12-15", "n", 0)).toThrow(
    "credit_exceeds_original",
  );
  expect(original.line_items[0]?.discount_amount).toBe("10");
});

it("uses the documented header discount for uniform tax and a separate discount account without doubling", () => {
  const r = combinePhase2Previews([invoice("a", "100")], [], { kind: "fixed", value: "10" }, rates);
  expect(r.lines[0]?.["discount_amount"]).toBe("10.00");
  expect(r.payload.line_items[0]).not.toHaveProperty("discount_amount");
  expect(r.payload.line_items[0]?.discount).toBe(0);
  expect(r.payload).toHaveProperty("discount_amount", "10.00");
  expect(r.blockers).toEqual([]);
});
