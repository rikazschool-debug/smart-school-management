import { expect, it } from "vitest";
import {
  courseItemAccounting,
  courseItemPayload,
  courseItemProof,
  itemWriteAuthority,
} from "@/lib/wafeq-phase2-items.server";
import { WAFEQ_PHASE2_ORGANIZATION } from "@/lib/wafeq-phase2-map";
import { unmappedWorkbookItems } from "@/lib/wafeq-phase2-workbook";

const accounts = [
  {
    id: "acc_417",
    account_code: "417",
    classification: "REVENUE",
    is_posting: true,
  },
];
const rates = [{ id: "tax_15", rate: 0.15, tax_type: "SALES", is_active: true }];

it("creates only the two approved active course services with account 417 and 15% VAT and no provider price", () => {
  for (const sku of ["DHB-COURSE-ACH", "DHB-COURSE-APT"]) {
    const payload = courseItemPayload(sku, accounts, rates);
    expect(payload).toMatchObject({
      sku,
      revenue_account: "acc_417",
      revenue_tax_rate: "tax_15",
      is_active: true,
      is_tracked_inventory: false,
    });
    expect(payload).not.toHaveProperty("unit_price");
  }
  expect(() => courseItemPayload("DHB-TRN-FAR", accounts, rates)).toThrow("خارج الصنفين");
});

it("uses the official shared item-write rule without inventing an items.write scope or widening connections", () => {
  const secret = {
    environment: "demo",
    status: "connected",
    wafeq_organization_id: WAFEQ_PHASE2_ORGANIZATION,
    auth_method: "oauth",
    scopes: ["contacts.write"],
    access_token: "synthetic",
  };
  expect(() => itemWriteAuthority(secret, "b95a27b8-6adc-4f04-b752-1b8e1d7850f5")).not.toThrow();
  expect(() =>
    itemWriteAuthority(
      { ...secret, scopes: ["contacts.read"] },
      "b95a27b8-6adc-4f04-b752-1b8e1d7850f5",
    ),
  ).toThrow("كتابة");
  expect(() => itemWriteAuthority(secret, "another-connection")).toThrow("غير مصرح");
});

it("requires unique current accounting references and an exact created-item readback", () => {
  expect(() => courseItemAccounting([], rates)).toThrow("417");
  expect(() =>
    courseItemAccounting(accounts, [...rates, { ...rates[0]!, id: "tax_other" }]),
  ).toThrow("فريدان");
  const payload = courseItemPayload("DHB-COURSE-ACH", accounts, rates);
  const item = { ...payload, id: "itm_verified" };
  expect(courseItemProof("DHB-COURSE-ACH", [item], accounts, rates)).toBe("itm_verified");
  expect(courseItemProof("DHB-COURSE-ACH", [{ ...item, external_id: "" }], accounts, rates)).toBe(
    "itm_verified",
  );
  expect(
    courseItemProof("DHB-COURSE-ACH", [{ ...item, revenue_tax_rate: "tax_zero" }], accounts, rates),
  ).toBeUndefined();
  expect(courseItemProof("DHB-COURSE-ACH", [item, item], accounts, rates)).toBeUndefined();
});

it("Items(3) reconciliation exposes provider-only rows, including a blank SKU, without using or duplicating them", () => {
  const rows = unmappedWorkbookItems([
    { id: "blank", sku: "", name: "صنف خارج الملف", is_active: true },
    { id: "unknown", sku: "UNKNOWN", name: "غير معتمد", is_active: true },
  ]);
  expect(rows.map((r) => r.id)).toEqual(["blank", "unknown"]);
  expect(rows.every((r) => r.state === "unmapped" && r.reason.includes("لا يُقبل"))).toBe(true);
});
