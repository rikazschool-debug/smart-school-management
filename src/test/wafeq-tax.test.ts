import { describe, expect, it } from "vitest";
import {
  isPrivateEducationRate,
  PRIVATE_EDUCATION_CITIZEN_REASON,
  resolveSourceTax,
  TAX_SCHEMA_VERSION,
  taxSnapshot,
} from "../lib/wafeq/tax";
import { buildSourcePreview, validateContract } from "../lib/wafeq/financial";

const verified = {
  tax_citizenship: "saudi",
  tax_identity_verified: true,
  tax_identity_verified_at: "2026-12-14T00:00:00Z",
};
const mapping = {
  tax_schema_version: TAX_SCHEMA_VERSION,
  tax_rate_id: "tax-standard",
  citizen_tax_rate_id: "tax-education",
  citizen_exemption_reason: PRIVATE_EDUCATION_CITIZEN_REASON,
  _mapping_id: "map-1",
  _mapping_revision: 3,
};

describe("student and service tax decisions", () => {
  it("uses the documented private-education code only for a verified Saudi tuition line paid by the citizen", () => {
    const result = resolveSourceTax({ ...verified, kind: "tuition" }, mapping, "guardian");
    expect(result.blockers).toEqual([]);
    expect(result.decision).toMatchObject({
      treatment: "private_education_citizen",
      taxRateId: "tax-education",
      exemptionReason: "VATEX-SA-EDU",
    });
  });
  it("does not treat a sponsor-paid supply as citizen-borne education", () => {
    expect(
      resolveSourceTax({ ...verified, kind: "tuition" }, mapping, "sponsor").decision,
    ).toMatchObject({
      treatment: "general_service",
      taxRateId: "tax-standard",
    });
  });
  it("uses the independent general rule for non-Saudi tuition", () => {
    expect(
      resolveSourceTax(
        { ...verified, tax_citizenship: "non_saudi", kind: "tuition" },
        mapping,
        "guardian",
      ).decision,
    ).toMatchObject({
      treatment: "general_service",
      taxRateId: "tax-standard",
    });
    expect(
      resolveSourceTax(
        { ...verified, tax_citizenship: "non_saudi", kind: "tuition" },
        { ...mapping, general_exemption_reason: "VATEX-SA-30" },
        "guardian",
      ).decision,
    ).toMatchObject({ exemptionReason: "VATEX-SA-30" });
  });
  it("never applies the education rule to school transport", () => {
    expect(
      resolveSourceTax({ ...verified, kind: "transport" }, mapping, "guardian").decision,
    ).toMatchObject({
      treatment: "general_service",
      taxRateId: "tax-standard",
    });
  });
  it("does not require citizenship proof for transport taxed identically for everyone", () => {
    const result = resolveSourceTax({ kind: "transport" }, mapping, "student");
    expect(result.blockers).toEqual([]);
    expect(result.decision).toMatchObject({
      treatment: "general_service",
      taxRateId: "tax-standard",
    });
    expect(
      resolveSourceTax({ kind: "transport" }, { ...mapping, tax_rate_id: "" }, "student").blockers,
    ).toEqual(["general_tax_mapping_required"]);
  });
  it.each([
    [{ kind: "tuition" }, "tax_identity_verification_required"],
    [
      { ...verified, tax_identity_verified: false, kind: "tuition" },
      "tax_identity_verification_required",
    ],
    [
      { ...verified, tax_citizenship: "unknown", kind: "tuition" },
      "tax_identity_verification_required",
    ],
  ])("fails closed for missing or unverified identity", (source, blocker) => {
    expect(resolveSourceTax(source, mapping, "guardian").blockers).toContain(blocker);
  });
  it("requires both general and citizen mappings instead of silently using zero or exempt", () => {
    expect(
      resolveSourceTax(
        { ...verified, kind: "tuition" },
        { ...mapping, citizen_tax_rate_id: "" },
        "guardian",
      ).blockers,
    ).toContain("citizen_education_tax_mapping_required");
    expect(
      resolveSourceTax(
        { ...verified, tax_citizenship: "non_saudi", kind: "tuition" },
        { ...mapping, tax_rate_id: "" },
        "guardian",
      ).blockers,
    ).toContain("general_tax_mapping_required");
    expect(
      resolveSourceTax(
        { ...verified, kind: "tuition" },
        { ...mapping, citizen_exemption_reason: "EXEMPT" },
        "guardian",
      ).blockers,
    ).toContain("citizen_education_reason_required");
  });
  it("recognizes only the actual zero-rated domestic sales reference", () => {
    expect(
      isPrivateEducationRate({
        name: "Zero-Rated Domestic Sales",
        tax_type: "SALES",
        rate: 0,
      }),
    ).toBe(true);
    expect(isPrivateEducationRate({ name: "Exempt", tax_type: "SALES", rate: 0 })).toBe(false);
    expect(
      isPrivateEducationRate({
        name: "Zero-Rated Domestic Sales",
        tax_type: "SALES",
        rate: 0.15,
      }),
    ).toBe(false);
  });
  it("stores the historical decision internally but never sends it as a provider field", () => {
    const decision = resolveSourceTax(
      { ...verified, kind: "tuition" },
      mapping,
      "guardian",
    ).decision!;
    const internal = taxSnapshot(decision);
    expect(internal).toMatchObject({
      treatment: "private_education_citizen",
      mappingRevision: 3,
    });
    const payload = {
      contact: "c",
      currency: "SAR",
      invoice_date: "2026-12-14",
      invoice_due_date: "2026-12-14",
      invoice_number: "I",
      line_items: [
        {
          description: "Tuition",
          quantity: 1,
          unit_amount: "100",
          account: "a",
          tax_rate: decision.taxRateId,
          tax_exemption_reason: decision.exemptionReason,
        },
        {
          description: "Transport",
          quantity: 1,
          unit_amount: "50",
          account: "a",
          tax_rate: "tax-standard",
        },
      ],
    };
    expect(validateContract("invoice", payload)["line_items"]).toEqual(payload.line_items);
    expect(
      Object.fromEntries(
        Object.entries({ ...payload, _tax_snapshot: internal }).filter(
          ([key]) => !key.startsWith("_"),
        ),
      ),
    ).not.toHaveProperty("_tax_snapshot");
  });
});

describe("persisted invoice tax and discounts", () => {
  const source = {
    id: "o1",
    source_type: "sf_obligations",
    school_id: "s1",
    student_id: "student",
    kind: "tuition",
    original: "100",
    approved_gross: "100",
    amount: "80",
    status: "pending",
    date: "2026-12-14",
    tax_rules_required: true,
    ...verified,
    discounts: [
      { discount_id: "individual", amount: "10" },
      { discount_id: "siblings", amount: "10" },
    ],
  };
  const snapshot = {
    school_link: { approved: true, branch_id: "branch" },
    mappings: [
      {
        id: "policy-customer",
        category: "policy",
        key: "D02",
        approved: true,
        value: { customer_type: "guardian" },
      },
      {
        id: "policy-invoice",
        category: "policy",
        key: "D03",
        approved: true,
        value: { invoice_type: "standard" },
      },
      {
        id: "policy-currency",
        category: "policy",
        key: "D04",
        approved: true,
        value: { currency: "SAR" },
      },
      {
        id: "policy-issue",
        category: "policy",
        key: "D06",
        approved: true,
        value: { issue_mode: "draft_only" },
      },
      {
        id: "policy-discount",
        category: "policy",
        key: "D08",
        approved: true,
        value: { discount_mode: "approved_rikaz_source" },
      },
      {
        id: "policy-recognition",
        category: "policy",
        key: "D21",
        approved: true,
        value: { recognition_mode: "approved_obligation" },
      },
      {
        id: "policy-tax",
        category: "policy",
        key: "D05",
        approved: true,
        value: { tax_amount_type: "TAX_EXCLUSIVE" },
      },
      {
        id: "policy-number",
        category: "policy",
        key: "D17",
        approved: true,
        value: { invoice_prefix: "INV" },
      },
      {
        id: "policy-period",
        category: "policy",
        key: "D18",
        approved: true,
        value: { period_open: true },
      },
      {
        id: "map-customer",
        category: "revenue",
        key: "customer.student",
        approved: true,
        value: { contact_id: "contact" },
      },
      {
        id: "map-service",
        category: "revenue",
        key: "revenue.tuition",
        approved: true,
        revision: 4,
        value: { account_id: "revenue", ...mapping },
      },
      {
        id: "discount-1",
        category: "revenue",
        key: "discount.individual",
        approved: true,
        value: { account_id: "discount" },
      },
      {
        id: "discount-2",
        category: "revenue",
        key: "discount.siblings",
        approved: true,
        value: { account_id: "discount" },
      },
    ],
  };
  it("keeps gross, individual and sibling discounts, and the citizen tax treatment in one historical snapshot", () => {
    const preview = buildSourcePreview(source, snapshot);
    expect(preview.blockers).toEqual([]);
    expect(preview.payload).toMatchObject({
      discount_amount: "20.00",
      discount_account: "discount",
      discount_tax_rate: "tax-education",
      discount_tax_exemption_reason: "VATEX-SA-EDU",
    });
    expect(preview.payload["line_items"]).toEqual([
      expect.objectContaining({
        unit_amount: "100",
        tax_rate: "tax-education",
        tax_exemption_reason: "VATEX-SA-EDU",
      }),
    ]);
    expect(preview.payload["_tax_snapshot"]).toMatchObject({
      treatment: "private_education_citizen",
      mappingRevision: 4,
      discount_amount: "20.00",
      discount_ids: ["individual", "siblings"],
    });
  });
  it.each(["TAX_INCLUSIVE", "TAX_EXCLUSIVE"])(
    "preserves the approved %s pricing mode without repricing history",
    (mode) => {
      const changed = structuredClone(snapshot);
      changed.mappings.find((row) => row.key === "D05")!.value = {
        tax_amount_type: mode,
      };
      const preview = buildSourcePreview(source, changed);
      expect(preview.payload["tax_amount_type"]).toBe(mode);
      expect(preview.payload["discount_amount"]).toBe("20.00");
      expect(preview.payload["line_items"]).toEqual([
        expect.objectContaining({ unit_amount: "100" }),
      ]);
    },
  );
  it("does not silently combine discounts posted to different accounts", () => {
    const changed = structuredClone(snapshot);
    changed.mappings.find((row) => row.key === "discount.siblings")!.value = {
      account_id: "other-discount",
    };
    expect(buildSourcePreview(source, changed).blockers).toContain(
      "discount_accounts_require_separate_review",
    );
  });
  it("selects only the approved pricing policy for the source service", () => {
    const changed = structuredClone(snapshot);
    changed.mappings.find((row) => row.key === "D05")!.value = {
      service_kind: "tuition",
      tax_amount_type: "TAX_EXCLUSIVE",
    } as never;
    changed.mappings.push({
      id: "transport-pricing",
      category: "policy",
      key: "D05",
      approved: true,
      value: { service_kind: "transport", tax_amount_type: "TAX_INCLUSIVE" },
    } as never);
    expect(buildSourcePreview(source, changed).payload["tax_amount_type"]).toBe("TAX_EXCLUSIVE");
    const tr = { ...source, kind: "transport", discounts: [], amount: "100" };
    changed.mappings.push({
      id: "transport-revenue",
      category: "revenue",
      key: "revenue.transport",
      approved: true,
      value: { account_id: "transport", ...mapping },
    } as never);
    expect(buildSourcePreview(tr, changed).payload["tax_amount_type"]).toBe("TAX_INCLUSIVE");
  });
  it("extends the existing item policy for the approved year without repricing other years", () => {
    const changed = structuredClone(snapshot);
    changed.mappings.find((row) => row.key === "D05")!.value = {
      item_id: "uniform",
      tax_amount_type: "TAX_INCLUSIVE",
      pricing_by_year: {
        target: {
          tuition: "TAX_EXCLUSIVE",
          transport: "TAX_INCLUSIVE",
          extra: "TAX_INCLUSIVE",
        },
      },
    } as never;
    expect(
      buildSourcePreview({ ...source, year_id: "target" }, changed).payload["tax_amount_type"],
    ).toBe("TAX_EXCLUSIVE");
    expect(buildSourcePreview({ ...source, year_id: "previous" }, changed).blockers).toContain(
      "tax_policy_required",
    );
  });
  it("blocks an unmapped discount instead of dropping it from the invoice", () => {
    const changed = structuredClone(snapshot);
    changed.mappings = changed.mappings.filter((row) => row.key !== "discount.siblings");
    expect(buildSourcePreview(source, changed).blockers).toContain("discount_mapping_required");
  });
  it("applies an inclusive policy only to the selected item and school", () => {
    const extra = {
      ...source,
      kind: "extra:uniform",
      service_key: "revenue.extra.uniform",
      discounts: [],
      amount: "250",
      approved_gross: "250",
    };
    const options = {
      ...snapshot,
      mappings: [
        ...snapshot.mappings,
        {
          id: "uniform",
          category: "revenue",
          key: "revenue.extra.uniform",
          approved: true,
          value: {
            item_id: "uniform-item",
            account_id: "415",
            tax_rate_id: "tax-standard",
          },
        },
        {
          id: "uniform-pricing",
          category: "policy",
          key: "D05",
          school_id: "s1",
          approved: true,
          value: { item_id: "uniform-item", tax_amount_type: "TAX_INCLUSIVE" },
        },
      ],
    };
    const girls = buildSourcePreview(extra, options);
    expect(girls.blockers).toEqual([]);
    expect(girls.payload).toMatchObject({
      tax_amount_type: "TAX_INCLUSIVE",
      status: "DRAFT",
      line_items: [expect.objectContaining({ item: "uniform-item", unit_amount: "250" })],
    });
    expect(
      buildSourcePreview({ ...extra, school_id: "s2" }, options).payload["tax_amount_type"],
    ).toBe("TAX_EXCLUSIVE");
    expect(buildSourcePreview(source, options).payload["tax_amount_type"]).toBe("TAX_EXCLUSIVE");
    const withoutGeneral = {
      ...options,
      mappings: options.mappings.filter((m) => m.id !== "policy-tax"),
    };
    expect(buildSourcePreview(source, withoutGeneral).blockers).toContain("tax_policy_required");
  });
});
