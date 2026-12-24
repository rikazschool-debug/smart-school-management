/** Explicitly approved corrective plans; never writes Rikaz balances or invents document IDs. */
import { validateContract, type DocumentKind, type JsonRow } from "./financial";
export type CorrectiveAction =
  | "advance"
  | "unallocated"
  | "customerRefund"
  | "supplierRefund"
  | "creditApply"
  | "debitApply"
  | "invoiceCorrection"
  | "collectionCancellation"
  | "withdrawal"
  | "feeAdjustment"
  | "opening"
  | "intercompany"
  | "custodySettlement";
export interface CorrectivePlan {
  action: CorrectiveAction;
  policies: Record<string, { approved: boolean; value: JsonRow }>;
  original?: { id: string; kind: DocumentKind; organization: string };
  organization: string;
  payload: JsonRow;
}
const requirements: Record<CorrectiveAction, string[]> = {
  advance: ["D10"],
  unallocated: ["D10", "D22"],
  customerRefund: ["D10", "D11"],
  supplierRefund: ["D11", "D13"],
  creditApply: ["D10"],
  debitApply: ["D11"],
  invoiceCorrection: ["D11"],
  collectionCancellation: ["D11"],
  withdrawal: ["D11", "D21"],
  feeAdjustment: ["D11", "D21"],
  opening: ["D09"],
  intercompany: ["D01", "D04"],
  custodySettlement: ["D12", "D16"],
};
const kinds: Record<CorrectiveAction, DocumentKind> = {
  advance: "payment",
  unallocated: "payment",
  customerRefund: "payment",
  supplierRefund: "payment",
  creditApply: "creditApply",
  debitApply: "debitApply",
  invoiceCorrection: "credit",
  collectionCancellation: "credit",
  withdrawal: "credit",
  feeAdjustment: "credit",
  opening: "journal",
  intercompany: "journal",
  custodySettlement: "journal",
};
export function prepareCorrectivePlan(plan: CorrectivePlan): {
  kind: DocumentKind;
  payload: JsonRow;
  blockers: string[];
} {
  const blockers = requirements[plan.action]
    .filter((k) => plan.policies[k]?.approved !== true)
    .map((k) => `policy:${k}`);
  if (plan.policies["D18"]?.approved !== true || plan.policies["D18"].value["period_open"] !== true)
    blockers.push("financial_period_unapproved_or_closed");
  const originalRequired = ![
    "advance",
    "unallocated",
    "opening",
    "intercompany",
    "custodySettlement",
  ].includes(plan.action);
  if (originalRequired && (!plan.original?.id || plan.original.organization !== plan.organization))
    blockers.push("original_document_required");
  const payload = { ...plan.payload };
  if (plan.action === "creditApply" && plan.original) {
    if (plan.original.kind !== "invoice") blockers.push("original_document_kind");
    else payload["invoice"] = plan.original.id;
  }
  if (plan.action === "debitApply" && plan.original) {
    if (plan.original.kind !== "bill") blockers.push("original_document_kind");
    else payload["bill"] = plan.original.id;
  }
  if (plan.action === "customerRefund" || plan.action === "supplierRefund") {
    const expected = plan.action === "customerRefund" ? "credit" : "debit";
    const key = expected === "credit" ? "credit_note_payments" : "debit_note_payments";
    const idKey = expected === "credit" ? "credit_note" : "debit_note";
    if (plan.original?.kind !== expected) blockers.push("original_document_kind");
    const allocations = payload[key];
    if (
      !Array.isArray(allocations) ||
      allocations.length !== 1 ||
      allocations[0]?.[idKey] !== plan.original?.id
    )
      blockers.push("original_refund_allocation_required");
  }
  // New credit notes must carry their explicitly linked invoice, never just a free-text reference.
  if (
    ["invoiceCorrection", "collectionCancellation", "withdrawal", "feeAdjustment"].includes(
      plan.action,
    )
  ) {
    if (plan.original?.kind !== "invoice") blockers.push("original_document_kind");
    // Application to the original invoice is a separate creditApply dependency.
    if (!plan.original?.id) blockers.push("original_invoice_link_required");
  }
  if (
    plan.action === "opening" &&
    plan.policies["D09"]?.value["opening_mode"] !== "approved_opening_journal"
  )
    blockers.push("existing_debt_not_new_revenue");
  if (
    (plan.action === "intercompany" &&
      plan.policies["D01"]?.value["organization_model"] !== "multiple") ||
    (plan.action === "intercompany" &&
      plan.policies["D04"]?.value["intercompany_approved"] !== true)
  )
    blockers.push("intercompany_policy_required");
  const kind = kinds[plan.action];
  let safe: JsonRow = {};
  try {
    safe = validateContract(kind, payload);
  } catch {
    blockers.push("invalid_corrective_contract");
  }
  return { kind, payload: safe, blockers: [...new Set(blockers)] };
}
