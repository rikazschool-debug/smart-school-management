import { expect, it } from "vitest";
import { WAFEQ_PHASE2_ITEMS, WAFEQ_PHASE2_ORGANIZATION } from "@/lib/wafeq-phase2-map";
import { additionalWorkbookItems } from "@/lib/wafeq-phase2-workbook";
import { phase2Term, phase2TermField, verifyPhase2Items } from "@/lib/wafeq-phase2";
import {
  combinePhase2Previews,
  phase2OfficialDiscount,
  phase2CreditPreview,
} from "@/lib/wafeq-phase2-invoice.server";
import evidence from "./wafeq-phase2-refresh.fixture.json";
it("refresh: all64 exact live IDs match the owner workbook and preserve four missing rows", () => {
  expect(WAFEQ_PHASE2_ORGANIZATION).toBe(evidence.organization);
  expect(evidence.workbook).toHaveLength(68);
  expect(verifyPhase2Items(evidence.items).filter((i) => i.state === "verified")).toHaveLength(64);
  expect(
    evidence.workbook.filter((i) => !evidence.items.some((l) => l.sku === i.sku)).map((i) => i.sku),
  ).toEqual(["DHB-COURSE-ACH", "DHB-COURSE-APT", "DHB-TRN-FAR", "DHG-TRN-FAR"]);
  const additional = additionalWorkbookItems(evidence.items);
  expect(additional.map((i) => [i.sku, i.state, i.active, i.usable])).toEqual([
    ["DHB-COURSE-ACH", "missing", true, false],
    ["DHB-COURSE-APT", "missing", true, false],
    ["DHB-TRN-FAR", "missing", false, false],
    ["DHG-TRN-FAR", "missing", false, false],
  ]);
  expect(new Set(WAFEQ_PHASE2_ITEMS.map((i) => i.wafeq_item_id)).size).toBe(64);
});
it("refresh: duplicate SKUs or changed IDs never become usable mappings", () => {
  const first = evidence.items.find((i) => i.sku === WAFEQ_PHASE2_ITEMS[0]?.sku)!;
  expect(verifyPhase2Items([...evidence.items, first])[0]?.state).toBe("conflict");
  expect(
    verifyPhase2Items(evidence.items.map((i) => (i === first ? { ...i, id: "itm_other" } : i)))[0]
      ?.itemId,
  ).toBeNull();
});
const term = {
  id: "cf_newterm",
  name_ar: "الفصل الدراسي",
  apply_to: ["SALES"],
  is_active: true,
  is_line_item_field: false,
  config: {
    field_type: "SELECT",
    metadata: {
      choices: [
        { label: "الأول", value: "newfirst" },
        { label: "الثاني", value: "newsecond" },
        { label: "الثالث", value: "newthird" },
      ],
    },
  },
};
it("refresh: actual generated SELECT IDs are used without recreating the historical term field", () => {
  expect(phase2Term(phase2TermField([term]), 2, [1, 2])).toEqual({
    cf_newterm: "newsecond",
  });
  expect(phase2Term(term, 3, [1, 2])).toBeUndefined();
  expect(phase2TermField([term, term])).toBeUndefined();
  expect(phase2TermField([{ ...term, apply_to: ["CONTACTS"] }])).toBeUndefined();
  expect(
    phase2Term(
      {
        ...term,
        config: {
          ...term.config,
          metadata: {
            choices: [
              { label: "الأول", value: "a" },
              { label: "الأول", value: "b" },
            ],
          },
        },
      },
      1,
      [1, 2],
    ),
  ).toBeUndefined();
});
const rates = [
  { id: "edu", rate: 0, tax_type: "SALES" },
  { id: "sales", rate: 15, tax_type: "SALES" },
];
function line(id: string, amount: string, tax: string, type = "TAX_EXCLUSIVE") {
  return {
    source: {
      id,
      school_id: "s",
      year_id: "y",
      student_id: "student",
      term: 1,
      approved_gross: amount,
    },
    payload: {
      status: "DRAFT",
      contact: "c",
      branch: "b",
      currency: "SAR",
      tax_amount_type: type,
      discount_account: "revenue",
      line_items: [
        {
          description: id,
          account: "revenue",
          item: "itm",
          quantity: 1,
          unit_amount: amount,
          tax_rate: tax,
          ...(tax === "edu" ? { tax_exemption_reason: "VATEX-SA-EDU" } : {}),
        },
      ],
    },
    blockers: [],
  };
}
it("refresh: native percentages represent fixed multi-tax discount without header double-discount", () => {
  const r = combinePhase2Previews(
    [line("a", "100", "edu"), line("b", "200", "sales")],
    [],
    { kind: "fixed", value: "30" },
    rates,
  );
  expect(r.payload.line_items.map((l) => l["discount"])).toEqual([10, 10]);
  expect(r.totals).toMatchObject({
    subtotal: "270.00",
    tax: "27.00",
    total: "297.00",
  });
  expect(r.payload.line_items[0]).toHaveProperty("tax_exemption_reason", "VATEX-SA-EDU");
  expect(r.payload.line_items[1]).not.toHaveProperty("tax_exemption_reason");
  expect(r.payload).not.toHaveProperty("discount_amount");
  expect(r.blockers).toEqual([]);
  expect(r.realSendAllowed).toBe(false);
});
it("refresh: inclusive VAT and eligible-line allocations retain actual prices and totals", () => {
  const r = combinePhase2Previews(
    [line("a", "115", "sales", "TAX_INCLUSIVE"), line("b", "100", "edu", "TAX_INCLUSIVE")],
    [{ obligationId: "b", quantity: "2", unitAmount: "50", eligible: false }],
    { kind: "fixed", value: "11.50" },
    rates,
  );
  expect(r.payload.line_items.map((l) => l["discount"])).toEqual([10, 0]);
  expect(r.totals).toMatchObject({
    subtotal: "190.00",
    tax: "13.50",
    total: "203.50",
  });
  expect(r.blockers).toEqual([]);
});
it("refresh: fractional fixed amounts reproduce cents and unsafe precision stays blocked", () => {
  expect(phase2OfficialDiscount(300n, 1n)).toBe(0.33333333);
  expect(phase2OfficialDiscount(100n, 100n)).toBe(100);
  expect(phase2OfficialDiscount(10000000000000000n, 1n)).toBeUndefined();
  expect(() => phase2OfficialDiscount(100n, 101n)).toThrow("invalid_discount");
});
it("refresh: mixed-tax discounts remain on their own service through native line percentages", () => {
  const a = line("a", "100", "sales");
  const b = line("b", "100", "edu");
  const r = combinePhase2Previews(
    [a, b].map((l) => ({
      ...l,
      payload: { ...l.payload, discount_account: "separate" },
    })),
    [],
    { kind: "fixed", value: "20" },
    rates,
  );
  expect(r.payload.line_items[0]).toMatchObject({
    discount: 10,
    unit_amount: "100",
  });
  expect(r.payload.line_items[0]).not.toHaveProperty("discount_account");
  expect(r.blockers).toEqual([]);
  expect(r.payload.line_items.map((l) => l["discount"])).toEqual([10, 10]);
});
it("refresh: proportional uniform-tax discount preserves its separate account through official header fields", () => {
  const previews = [line("a", "100", "sales"), line("b", "200", "sales")].map((l) => ({
    ...l,
    payload: { ...l.payload, discount_account: "separate" },
  }));
  const r = combinePhase2Previews(previews, [], { kind: "fixed", value: "30" }, rates);
  expect(r.payload).toMatchObject({
    discount_amount: "30.00",
    discount_account: "separate",
    discount_tax_rate: "sales",
  });
  expect(r.payload.line_items.map((l) => l.discount)).toEqual([0, 0]);
  expect(r.totals).toMatchObject({
    subtotal: "270.00",
    tax: "40.50",
    total: "310.50",
  });
  expect(r.blockers).toEqual([]);
});
it("refresh: credits respect original native line discount and never inherit it", () => {
  const original = {
    id: "issued",
    status: "SENT",
    contact: "c",
    branch: "b",
    amount: "90",
    currency: "SAR",
    tax_amount_type: "TAX_EXCLUSIVE",
    line_items: [
      {
        item: "itm",
        account: "rev",
        tax_rate: "sales",
        quantity: 1,
        unit_amount: "100",
        discount: 10,
      },
    ],
  };
  expect(() =>
    phase2CreditPreview({ ...original, amount: "100" }, "91", "سبب", "2026-12-15", "n"),
  ).toThrow("credit_exceeds_original");
  const result = phase2CreditPreview(original, "20", "سبب", "2026-12-15", "n");
  expect((result.payload["line_items"] as Record<string, unknown>[])[0]).not.toHaveProperty(
    "discount",
  );
  expect(original.line_items[0]?.discount).toBe(10);
});
