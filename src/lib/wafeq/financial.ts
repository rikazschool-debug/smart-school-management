/** Pure Accounting API contracts. No transport, keys, or operational ledger writes. */
import { createHash } from "node:crypto";
import { resourcePayload } from "./writable-fields";
import { resolveSourceTax, taxSnapshot } from "./tax";
import { money, moneyText } from "./money";
export { money, moneyText } from "./money";
export const FINANCIAL_CONTRACTS = {
  contact: {
    path: "/contacts/",
    required: ["name"],
    reference: "contacts_create",
  },
  item: { path: "/items/", required: ["name"], reference: "items_create" },
  invoice: {
    path: "/invoices/",
    required: [
      "contact",
      "currency",
      "invoice_date",
      "invoice_due_date",
      "invoice_number",
      "line_items",
    ],
    reference: "invoices_create",
  },
  simplified: {
    path: "/simplified-invoices/",
    required: ["currency", "invoice_date", "line_items", "paid_through_account"],
    reference: "simplified_invoices_create",
  },
  payment: {
    path: "/payments/",
    required: ["amount", "currency", "date", "paid_through_account"],
    reference: "payments_create",
  },
  credit: {
    path: "/credit-notes/",
    required: ["contact", "currency", "credit_note_date", "credit_note_number", "line_items"],
    reference: "credit_notes_create",
  },
  creditApply: {
    path: "/invoice-credit-notes/",
    required: ["credit_note", "invoice", "amount"],
    reference: "invoice_credit_notes_create",
  },
  debit: {
    path: "/debit-notes/",
    required: ["contact", "currency", "debit_note_date", "debit_note_number", "line_items"],
    reference: "debit_notes_create",
  },
  debitApply: {
    path: "/bill-debit-notes/",
    required: ["debit_note", "bill", "amount"],
    reference: "bill_debit_notes_create",
  },
  bill: {
    path: "/bills/",
    required: ["currency", "bill_date", "bill_due_date", "bill_number", "line_items"],
    reference: "bills_create",
  },
  expense: {
    path: "/expenses/",
    required: ["account", "paid_through_account", "amount", "currency", "date", "description"],
    reference: "expenses_create",
  },
  purchaseOrder: {
    path: "/purchase-orders/",
    required: ["currency", "line_items"],
    reference: "purchase_orders_create",
  },
  journal: {
    path: "/manual-journals/",
    required: ["date", "line_items"],
    reference: "manual_journals_create",
  },
} as const;
export type DocumentKind = keyof typeof FINANCIAL_CONTRACTS;
export type JsonRow = Record<string, unknown>;
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
export function requestHash(value: unknown): string {
  return createHash("sha256").update(canonical(value)).digest("hex");
}
export function permanentIdentity(
  connection: string,
  type: string,
  id: string,
  operation: string,
): string {
  if (![connection, type, id, operation].every((x) => x && !/[\r\n]/.test(x)))
    throw new Error("invalid_identity");
  // Request keys, event IDs and provider retention windows deliberately excluded.
  return requestHash([connection, type, id, operation]);
}
const row = (x: unknown): JsonRow =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as JsonRow) : {};
const list = (x: unknown): JsonRow[] => (Array.isArray(x) ? x.map(row) : []);
const present = (x: unknown) => x !== null && x !== undefined && x !== "";
/** Explicit outbound allowlists remove keys, school person identifiers and unrelated PII. */
const lineAllowed = new Set([
  "description",
  "quantity",
  "unit_amount",
  "item",
  "account",
  "tax_rate",
  "cost_center",
  "amount",
  "amount_to_bcy",
  "currency",
  "discount",
  "discount_amount",
  "discount_account",
  "discount_tax_rate",
  "tax_exemption_reason",
]);
export function validateContract(
  kind: DocumentKind,
  input: JsonRow,
  method: "POST" | "PATCH" = "POST",
): JsonRow {
  const out = resourcePayload(kind, input);
  const contract = FINANCIAL_CONTRACTS[kind];
  const prepayment = kind === "invoice" && out["type"] === "PREPAYMENT";
  if (prepayment) {
    if (input["prepayments"] !== undefined) throw new Error("prepayment_cannot_deduct_prepayment");
    for (const key of [
      "discount_amount",
      "discount_account",
      "discount_cost_center",
      "discount_tax_rate",
      "discount_tax_exemption_reason",
      "retention",
      "revenue_recognition",
    ])
      if (input[key] !== undefined && input[key] !== null)
        throw new Error("prepayment_discount_or_recognition_forbidden");
  }
  for (const key of method === "POST" ? contract.required : [])
    if (!present(out[key])) throw new Error(`required:${key}`);
  if (!Object.keys(out).length) throw new Error("empty_document");
  if (out["amount"] !== undefined && money(out["amount"]) <= 0n)
    throw new Error("positive_amount_required");
  if (out["line_items"] !== undefined) {
    const lines = list(out["line_items"]);
    if (!lines.length) throw new Error("lines_required");
    out["line_items"] = lines.map((l) => {
      const safe = Object.fromEntries(
        Object.entries(l).filter(
          ([k]) =>
            (lineAllowed.has(k) || (k === "custom_fields" && kind === "invoice")) &&
            (k !== "discount" || kind === "invoice"),
        ),
      );
      if (
        safe["custom_fields"] !== undefined &&
        (safe["custom_fields"] === null ||
          typeof safe["custom_fields"] !== "object" ||
          Array.isArray(safe["custom_fields"]) ||
          Object.entries(row(safe["custom_fields"])).some(
            ([key, value]) =>
              !/^cf_[A-Za-z0-9_]+$/.test(key) ||
              !["string", "number"].includes(typeof value) ||
              (typeof value === "number" && !Number.isFinite(value)),
          ))
      )
        throw new Error("invalid_line_custom_fields");
      if (prepayment && safe["discount"] !== undefined)
        throw new Error("prepayment_discount_or_recognition_forbidden");
      if (
        safe["discount"] !== undefined &&
        (typeof safe["discount"] !== "number" ||
          !Number.isFinite(safe["discount"]) ||
          safe["discount"] < 0 ||
          safe["discount"] > 100)
      )
        throw new Error("invalid_line_discount");
      for (const key of kind === "journal"
        ? ["account", "amount", "amount_to_bcy", "currency", "description"]
        : ["description", "quantity", "unit_amount"])
        if (!present(safe[key])) throw new Error(`line_required:${key}`);
      if (
        kind !== "journal" &&
        (Number(safe["quantity"]) <= 0 ||
          !Number.isFinite(Number(safe["quantity"])) ||
          money(safe["unit_amount"]) < 0n)
      )
        throw new Error("invalid_line");
      return safe;
    });
    if (
      kind === "journal" &&
      (out["line_items"] as JsonRow[]).reduce((a, l) => a + money(l["amount_to_bcy"]), 0n) !== 0n
    )
      throw new Error("unbalanced_journal");
  }
  for (const key of [
    "invoice_payments",
    "bill_payments",
    "credit_note_payments",
    "debit_note_payments",
  ])
    if (out[key] !== undefined) {
      const idKey = key.replace("_payments", "");
      out[key] = list(out[key]).map((a) => {
        if (!present(a[idKey]) || money(a["amount"]) <= 0n || money(a["amount_to_pcy"]) <= 0n)
          throw new Error("invalid_allocation");
        return {
          [idKey]: a[idKey],
          amount: a["amount"],
          amount_to_pcy: a["amount_to_pcy"],
        };
      });
    }
  for (const key of ["credit_notes", "debit_notes"])
    if (out[key] !== undefined) {
      if (!Array.isArray(out[key]) || (out[key] as unknown[]).length === 0)
        throw new Error("advance_lines_required");
      out[key] = list(out[key]).map((a) => {
        if (money(a["amount"]) <= 0n) throw new Error("positive_advance_required");
        return {
          amount: a["amount"],
          ...(a["currency"] ? { currency: a["currency"] } : {}),
          ...(a["exchange_rate"] ? { exchange_rate: a["exchange_rate"] } : {}),
        };
      });
    }
  if (out["prepayments"] !== undefined) {
    if (!Array.isArray(out["prepayments"])) throw new Error("invalid_prepayments");
    out["prepayments"] = list(out["prepayments"]).map((a) => {
      if (
        !a["prepayment_invoice"] ||
        money(a["amount"]) <= 0n ||
        !Object.hasOwn(a, "tax_rate") ||
        (a["tax_rate"] !== null && typeof a["tax_rate"] !== "string")
      )
        throw new Error("invalid_prepayment");
      return {
        prepayment_invoice: a["prepayment_invoice"],
        amount: a["amount"],
        tax_rate: a["tax_rate"],
      };
    });
  }
  // Only the official prepayment cycle may create a finalized invoice here. Ordinary source journeys stay DRAFT-only.
  const officialFinalizedCycle =
    kind === "invoice" &&
    out["status"] === "FINALIZED" &&
    (prepayment ||
      list(out["prepayments"]).length > 0 ||
      (method === "PATCH" && Object.keys(out).length === 1));
  if (out["status"] !== undefined && out["status"] !== "DRAFT" && !officialFinalizedCycle)
    throw new Error("posting_disabled");
  if (input["_tax_snapshot"] !== undefined) out["_tax_snapshot"] = input["_tax_snapshot"];
  return out;
}
export function collectionEligibility(source: JsonRow): string[] {
  const blockers: string[] = [];
  if (source["status"] === "reversed") blockers.push("collection_reversed");
  else if (!["pending_accounting", "confirmed", "completed"].includes(String(source["status"])))
    blockers.push("collection_not_completed");
  if (source["accounting_confirmed"] === true || present(source["wafeq_id"]))
    blockers.push("already_accounted");
  if (
    ["bank_transfer", "transfer", "bank"].includes(String(source["method"])) &&
    source["transfer_approved"] !== true
  )
    blockers.push("accountant_approval_required");
  if (source["bank_linked"] === true && source["bank_approved"] !== true)
    blockers.push("bank_matching_approval_required");
  return blockers;
}
export interface FinancialPreview {
  operation: string;
  kind: DocumentKind | null;
  payload: JsonRow;
  blockers: string[];
  source: JsonRow;
  mappingSnapshot: JsonRow;
  simulationOnly: true;
  realPostingEnabled: false;
}
export function buildSourcePreview(source: JsonRow, snapshot: JsonRow): FinancialPreview {
  const maps = list(snapshot["mappings"]);
  const school = String(source["school_id"] ?? "");
  const blockers: string[] = [];
  const find = (
    category: string,
    key: string,
    applies: (value: JsonRow) => boolean = () => true,
  ): JsonRow => {
    const eligible = maps.filter(
      (m) =>
        m["category"] === category &&
        (m["key"] === key || m["key"] === `${category}.${key}`) &&
        (m["school_id"] == null || String(m["school_id"]) === school) &&
        applies(row(m["value"])),
    );
    const scoped = eligible.filter((m) => String(m["school_id"]) === school);
    const pool = scoped.length ? scoped : eligible;
    if (pool.length !== 1 || pool[0]?.["approved"] !== true) {
      blockers.push(`mapping:${category}.${key}`);
      return {};
    }
    return {
      ...row(pool[0]["value"]),
      _mapping_id: String(pool[0]["id"] ?? ""),
      _mapping_revision: Number(pool[0]["revision"] ?? 0),
    };
  };
  const policy = (key: string) =>
    find("policy", key, (value) => key !== "D05" || !present(value["item_id"]));
  const link = row(snapshot["school_link"]);
  if (link["approved"] !== true) blockers.push("school_link_approval");
  const currency = String(policy("D04")["currency"] ?? "");
  if (!/^[A-Z]{3}$/.test(currency)) blockers.push("currency_required");
  if (policy("D18")["period_open"] !== true) blockers.push("financial_period_unapproved_or_closed");
  const sourceType = String(source["source_type"]);
  const common: JsonRow = {
    currency,
    external_id: `rikaz:${sourceType}:${source["id"]}`,
    ...(link["branch_id"] ? { branch: link["branch_id"] } : {}),
  };
  let payload: JsonRow = {};
  let kind: DocumentKind | null = null;
  let operation = "opening.review";
  if (sourceType === "sf_obligations" && source["opening_balance"] === true) {
    operation = "opening.review";
    blockers.push("carry_is_existing_debt_not_new_revenue");
    const receivable = find("receivable", "receivable.opening");
    payload = {
      ...common,
      amount: source["amount"],
      account: receivable["account_id"],
      no_new_revenue: true,
      no_new_tax: true,
    };
  } else if (sourceType === "sf_obligations") {
    operation = "invoice.create";
    const p = policy("D03");
    kind =
      p["invoice_type"] === "standard"
        ? "invoice"
        : p["invoice_type"] === "simplified"
          ? "simplified"
          : null;
    if (source["date"] == null || source["date"] === "") blockers.push("source_due_date_required");
    if (!kind) blockers.push("invoice_type_required");
    if (source["accounting_confirmed"] === true || present(source["wafeq_id"]))
      blockers.push("already_accounted");
    if (
      source["status"] === "cancelled" ||
      source["status"] === "inactive" ||
      source["status"] === "void"
    )
      blockers.push("obligation_inactive");
    const linkedCustomer = row(snapshot["linked_student_customer"]);
    const customerPolicy =
      linkedCustomer["status"] === "linked" && linkedCustomer["student_id"] === source["student_id"]
        ? { customer_type: "student" }
        : policy("D02");
    const customerKey = customerPolicy["customer_type"];
    if (!["student", "guardian", "sponsor"].includes(String(customerKey)))
      blockers.push("customer_identity_policy");
    const customer =
      linkedCustomer["status"] === "linked" && linkedCustomer["student_id"] === source["student_id"]
        ? linkedCustomer
        : find("revenue", `customer.${source["student_id"]}`);
    if (!customer["contact_id"]) blockers.push("customer_mapping_required");
    const serviceKey = String(source["service_key"] ?? `revenue.${source["kind"]}`);
    const typeService = maps.some(
      (m) => m["category"] === "revenue" && m["key"] === serviceKey && m["approved"] === true,
    );
    let service = find(
      "revenue",
      serviceKey.startsWith("revenue.extra.") && !typeService ? "revenue.extra" : serviceKey,
    );
    if (serviceKey.startsWith("revenue.extra.")) {
      const taxKey = serviceKey.replace(/^revenue\./, "tax.");
      const separateTax = maps.some(
        (m) => m["category"] === "tax" && m["key"] === taxKey && m["approved"] === true,
      );
      const typeTax = separateTax ? find("tax", taxKey) : typeService ? service : {};
      if (!typeTax["tax_rate_id"]) blockers.push(`tax_mapping_missing:${taxKey}`);
      service = {
        ...service,
        tax_rate_id: typeTax["tax_rate_id"],
        general_exemption_reason: typeTax["general_exemption_reason"],
        tax_schema_version: 2,
      };
    }
    // Item-specific policies retain precedence; a service policy must never leak to another service.
    const taxPolicies = maps.filter(
      (m) =>
        m["category"] === "policy" &&
        m["key"] === "D05" &&
        (m["school_id"] == null || String(m["school_id"]) === school),
    );
    const priceKind = String(source["kind"]).startsWith("extra:")
      ? "extra"
      : String(source["kind"]);
    const yearPricing = (value: JsonRow) =>
      row(row(value["pricing_by_year"])[String(source["year_id"])]);
    const hasItemPolicy = taxPolicies.some(
      (m) => row(m["value"])["item_id"] === service["item_id"] && present(service["item_id"]),
    );
    const hasYearPolicy = taxPolicies.some((m) => present(yearPricing(row(m["value"]))[priceKind]));
    const hasServicePolicy = taxPolicies.some(
      (m) => row(m["value"])["service_kind"] === source["kind"],
    );
    const tax = find("policy", "D05", (value) =>
      hasItemPolicy
        ? value["item_id"] === service["item_id"]
        : hasYearPolicy
          ? present(yearPricing(value)[priceKind])
          : hasServicePolicy
            ? !present(value["item_id"]) && value["service_kind"] === source["kind"]
            : !present(value["item_id"]) && !present(value["service_kind"]),
    );
    const yearMode = yearPricing(tax)[priceKind];
    if (yearMode != null) tax["tax_amount_type"] = yearMode;
    const taxResolution =
      source["tax_rules_required"] === true
        ? resolveSourceTax(source, service, customerPolicy["customer_type"])
        : { decision: undefined, blockers: [] };
    blockers.push(...taxResolution.blockers);
    if (!["TAX_INCLUSIVE", "TAX_EXCLUSIVE"].includes(String(tax["tax_amount_type"])))
      blockers.push("tax_policy_required");
    const numbering = policy("D17");
    const documentNumber = (prefix: unknown) =>
      prefix ? `${String(prefix)}-${String(source["id"])}` : undefined;
    if (!numbering["invoice_number"] && !numbering["invoice_prefix"])
      blockers.push("numbering_policy_required");
    if (money(source["amount"]) === 0n && policy("D07")["zero_invoice"] !== true)
      blockers.push("zero_or_exempt_policy_required");
    const selectedTax = taxResolution.decision;
    const discounts = list(source["discounts"]);
    const discountTotal = discounts.reduce((sum, d) => sum + money(d["amount"] ?? "0"), 0n);
    const discountMaps = discounts.map((d) =>
      find("revenue", `discount.${String(d["discount_id"] ?? "")}`),
    );
    const discountAccounts = [
      ...new Set(discountMaps.map((d) => String(d["account_id"] ?? "")).filter(Boolean)),
    ];
    if (
      discountTotal > 0n &&
      (discountMaps.length !== discounts.length || discountMaps.some((d) => !d["account_id"]))
    )
      blockers.push("discount_mapping_required");
    if (discountAccounts.length > 1) blockers.push("discount_accounts_require_separate_review");
    const gross = discountTotal > 0n ? source["approved_gross"] : source["amount"];
    if (discountTotal > 0n && money(gross) - discountTotal !== money(source["amount"]))
      blockers.push("discount_total_mismatch");
    const issueMode = policy("D06")["issue_mode"];
    payload = {
      ...common,
      ...(issueMode === "draft_only" ? { status: "DRAFT" } : {}),
      contact: customer["contact_id"],
      invoice_date: source["date"],
      invoice_due_date: source["date"],
      invoice_number: documentNumber(numbering["invoice_prefix"] ?? numbering["invoice_number"]),
      tax_amount_type: tax["tax_amount_type"],
      line_items: [
        {
          description: String(source["kind"]),
          quantity: 1,
          unit_amount: gross,
          account: service["account_id"],
          ...(service["item_id"] ? { item: service["item_id"] } : {}),
          ...(selectedTax
            ? { tax_rate: selectedTax.taxRateId }
            : service["tax_rate_id"]
              ? { tax_rate: service["tax_rate_id"] }
              : {}),
          ...(selectedTax?.exemptionReason
            ? { tax_exemption_reason: selectedTax.exemptionReason }
            : {}),
          ...(link["cost_center_id"] ? { cost_center: link["cost_center_id"] } : {}),
        },
      ],
      ...(discountTotal > 0n && discountAccounts.length === 1
        ? {
            discount_amount: moneyText(discountTotal),
            discount_account: discountAccounts[0],
            ...(selectedTax
              ? { discount_tax_rate: selectedTax.taxRateId }
              : service["tax_rate_id"]
                ? { discount_tax_rate: service["tax_rate_id"] }
                : {}),
            ...(selectedTax?.exemptionReason
              ? { discount_tax_exemption_reason: selectedTax.exemptionReason }
              : {}),
          }
        : {}),
      ...(selectedTax
        ? {
            _tax_snapshot: {
              ...taxSnapshot(selectedTax),
              discount_amount: moneyText(discountTotal),
              discount_ids: discounts.map((d) => String(d["discount_id"] ?? "")),
            },
          }
        : {}),
    };
    if (source["guardian_name"] || source["guardian_national_id"]) {
      if (!source["guardian_name"] || !source["guardian_national_id"])
        blockers.push("guardian_invoice_fields_required");
      if (kind !== "simplified")
        payload["custom_fields"] = {
          "اسم ولي الأمر": source["guardian_name"] ?? "",
          "رقم هوية ولي الأمر": source["guardian_national_id"] ?? "",
        };
      else blockers.push("guardian_separate_fields_require_standard_invoice");
    } else if (source["synthetic"] === true) blockers.push("guardian_invoice_fields_required");
    if (kind === "simplified") {
      const payment = find("payment", String(p["payment_method"] ?? ""));
      payload["paid_through_account"] = payment["account_id"];
    }
    policy("D08");
    policy("D21");
  } else if (sourceType === "sf_collections") {
    kind = "payment";
    operation = "payment.create";
    blockers.push(...collectionEligibility(source));
    const outlet = row(snapshot["collection_outlet"]);
    const payment = source["outlet_id"] ? outlet : find("payment", String(source["method"]));
    if (
      source["outlet_id"] &&
      (outlet["id"] !== source["outlet_id"] ||
        outlet["school_id"] !== school ||
        outlet["active"] !== true ||
        outlet["account_valid"] !== true)
    )
      blockers.push("collection_outlet_not_ready");
    const allocations = list(source["allocations"]);
    if (allocations.some((a) => !present(a["wafeq_id"])))
      blockers.push("invoice_dependency_unresolved");
    if (allocations.some((a) => String(a["school_id"]) !== school))
      blockers.push("cross_school_allocation");
    const allocated = allocations.reduce((sum, a) => sum + money(a["amount"]), 0n);
    if (allocated > money(source["amount"])) blockers.push("allocation_exceeds_collection");
    const remainder = money(source["amount"]) - allocated;
    if (remainder > 0n) {
      const advance = policy("D10");
      const mode = String(advance["remainder_mode"] ?? "");
      if (mode === "unallocated" && policy("D22")["unallocated_mode"] !== "credit_note")
        blockers.push("unallocated_policy_required");
      if (!["advance", "unallocated"].includes(mode))
        blockers.push("advance_or_unallocated_policy_path");
    }
    const customer = row(snapshot["linked_student_customer"]);
    if (
      customer["status"] !== "linked" ||
      customer["student_id"] !== source["student_id"] ||
      !customer["contact_id"]
    )
      blockers.push("payment_contact_mismatch");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(source["date"] ?? "")))
      blockers.push("payment_date_required");
    payload = {
      ...common,
      amount: source["amount"],
      date: source["date"],
      ...(customer["contact_id"] ? { contact: customer["contact_id"] } : {}),
      paid_through_account: payment["account_id"],
      ...(allocations.length
        ? {
            invoice_payments: allocations.map((a) => ({
              invoice: a["wafeq_id"] ?? "__wf_dependency__",
              amount: a["amount"],
              amount_to_pcy: a["amount"],
            })),
          }
        : {}),
      ...(remainder > 0n ? { credit_notes: [{ amount: moneyText(remainder) }] } : {}),
    };
  } else if (sourceType === "pc_expenses") {
    const p = policy("D13");
    kind =
      p["document_type"] === "bill" ? "bill" : p["document_type"] === "expense" ? "expense" : null;
    operation = kind === "bill" ? "bill.create" : "expense.create";
    if (!kind) blockers.push("procurement_document_policy_required");
    if (source["status"] !== "approved") blockers.push("expense_not_approved");
    if (source["own_funds"] === true) {
      const reimbursement = policy("D23");
      if (
        !["approved_reimbursement", "liability_pending_payment"].includes(
          String(reimbursement["reimbursement_policy"]),
        ) ||
        kind !== "bill"
      )
        blockers.push("employee_reimbursement_policy_path");
    }
    const expense = find("expense", "default"),
      tax = policy("D05");
    if (kind === "bill") {
      const inclusive = tax["tax_amount_type"] === "TAX_INCLUSIVE";
      if (!["TAX_INCLUSIVE", "TAX_EXCLUSIVE"].includes(String(tax["tax_amount_type"])))
        blockers.push("tax_policy_required");
      if (money(source["vat"] ?? "0") !== 0n && !expense["tax_rate_id"])
        blockers.push("purchase_tax_mapping_required");
      payload = {
        ...common,
        bill_date: source["date"],
        bill_due_date: source["date"],
        bill_number: policy("D17")["bill_prefix"]
          ? `${String(policy("D17")["bill_prefix"])}-${String(source["id"])}`
          : policy("D17")["bill_number"],
        tax_amount_type: tax["tax_amount_type"],
        ...(expense["contact_id"] ? { contact: expense["contact_id"] } : {}),
        line_items: list(source["lines"]).map((l) => ({
          description: l["description"],
          quantity: 1,
          unit_amount: inclusive ? l["total"] : l["net"],
          account: expense["account_id"],
          ...(money(l["vat"] ?? "0") !== 0n && expense["tax_rate_id"]
            ? { tax_rate: expense["tax_rate_id"] }
            : {}),
        })),
      };
    } else
      payload = {
        ...common,
        date: source["date"],
        amount: source["amount"],
        account: expense["account_id"],
        paid_through_account: find("payment", "expense")["account_id"],
        description: "مصروف معتمد",
      };
    if (source["corrects_id"]) {
      policy("D11");
      kind = "debit";
      operation = "debit.create";
      if (money(source["amount"]) >= 0n) blockers.push("corrective_negative_source_required");
      payload = {
        ...common,
        contact: expense["contact_id"] ?? "__wf_dependency__",
        debit_note_date: source["date"],
        debit_note_number: policy("D17")["debit_note_prefix"]
          ? `${String(policy("D17")["debit_note_prefix"])}-${String(source["id"])}`
          : undefined,
        tax_amount_type: tax["tax_amount_type"],
        line_items: list(source["lines"]).map((l) => ({
          description: l["description"],
          quantity: 1,
          unit_amount: moneyText(
            -money(tax["tax_amount_type"] === "TAX_INCLUSIVE" ? l["total"] : l["net"]),
          ),
          account: expense["account_id"],
          ...(money(l["vat"] ?? "0") !== 0n && expense["tax_rate_id"]
            ? { tax_rate: expense["tax_rate_id"] }
            : {}),
        })),
      };
    }
  } else if (sourceType === "students" || sourceType === "guardians") {
    kind = "contact";
    operation = "contact.create";
    const buyer = policy("D02")["customer_type"];
    if (
      (sourceType === "students" && buyer !== "student") ||
      (sourceType === "guardians" && buyer !== "guardian")
    )
      blockers.push("customer_identity_policy");
    if (source["status"] === "withdrawn") blockers.push("inactive_person");
    payload = { ...common, name: source["name"], is_customer: true };
  } else if (sourceType === "pc_requests") {
    kind = "purchaseOrder";
    operation = "purchaseOrder.create";
    policy("D13");
    policy("D16");
    if (
      source["kind"] !== "purchase" ||
      !["approved", "done"].includes(String(source["status"])) ||
      (source["status"] === "done" && !source["approved_by"])
    )
      blockers.push("purchase_order_requires_approved_purchase");
    const account = find("expense", String(source["category_id"] ?? "default"));
    payload = {
      ...common,
      purchase_order_date: source["date"],
      purchase_order_number: policy("D17")["purchase_order_prefix"]
        ? `${String(policy("D17")["purchase_order_prefix"])}-${String(source["id"])}`
        : policy("D17")["purchase_order_number"],
      line_items: [
        {
          description: "طلب شراء معتمد",
          quantity: 1,
          unit_amount: source["amount"],
          account: account["account_id"],
        },
      ],
    };
  } else if (sourceType === "pc_disb" || sourceType === "pc_custodies") {
    kind = "journal";
    operation = "journal.create";
    const custodyPolicy = policy("D12");
    const journal =
      sourceType === "pc_disb"
        ? custodyPolicy
        : {
            debit_account: custodyPolicy["settlement_debit_account"],
            credit_account: custodyPolicy["settlement_credit_account"],
          };
    policy("D16");
    policy("D21");
    if (sourceType === "pc_disb" && (source["commissioned"] !== true || source["paid"] !== true))
      blockers.push("disbursement_not_commissioned_and_paid");
    if (sourceType === "pc_custodies" && source["closed"] !== true)
      blockers.push("custody_settlement_not_closed");
    if (!journal["debit_account"] || !journal["credit_account"])
      blockers.push("explicit_journal_accounts_required");
    const amount = money(source["amount"]);
    if (amount <= 0n) blockers.push("positive_amount_required");
    const str = (value: bigint) => {
      const abs = value < 0n ? -value : value;
      return `${value < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
    };
    payload = {
      date: source["date"],
      external_id: common["external_id"],
      line_items: [
        {
          account: journal["debit_account"],
          amount: str(amount),
          amount_to_bcy: str(amount),
          currency,
          description: "قيد اصطناعي وفق سياسة معتمدة",
        },
        {
          account: journal["credit_account"],
          amount: str(-amount),
          amount_to_bcy: str(-amount),
          currency,
          description: "قيد اصطناعي وفق سياسة معتمدة",
        },
      ],
    };
  } else if (sourceType === "pc_refunds") {
    kind = "debit";
    operation = "debit.create";
    policy("D11");
    policy("D16");
    const original = find("expense", `refund.${source["expense_id"]}`);
    if (source["status"] !== "collected") blockers.push("supplier_refund_not_collected");
    if (!original["contact_id"] || !original["bill_id"])
      blockers.push("original_supplier_bill_mapping_required");
    payload = {
      ...common,
      contact: original["contact_id"],
      debit_note_date: source["date"],
      debit_note_number: policy("D17")["debit_note_prefix"]
        ? `${String(policy("D17")["debit_note_prefix"])}-${String(source["id"])}`
        : policy("D17")["debit_note_number"],
      line_items: [
        {
          description: "استرداد مورد معتمد",
          quantity: 1,
          unit_amount: source["amount"],
          account: original["account_id"],
        },
      ],
    };
  } else if (sourceType === "pc_moves") {
    kind = "journal";
    operation = "journal.create";
    const p = policy("D12");
    policy("D16");
    const movement = String(source["kind"]);
    if (!["disburse", "topup", "return", "carry_in", "carry_out", "adjust"].includes(movement))
      blockers.push("movement_has_own_document");
    if (!p["debit_account"] || !p["credit_account"])
      blockers.push("explicit_journal_accounts_required");
    const amount = money(source["amount"]);
    payload = {
      date: source["date"],
      external_id: common["external_id"],
      line_items: [
        {
          account: p["debit_account"],
          amount: moneyText(amount),
          amount_to_bcy: moneyText(amount),
          currency,
          description: `حركة عهدة معتمدة: ${movement}`,
        },
        {
          account: p["credit_account"],
          amount: moneyText(-amount),
          amount_to_bcy: moneyText(-amount),
          currency,
          description: `حركة عهدة معتمدة: ${movement}`,
        },
      ],
    };
  } else if (sourceType === "sf_credit_moves") {
    const creditPolicy = policy("D10");
    policy("D11");
    const original = find("revenue", `credit.${source["source_obligation_id"]}`);
    if (!original["credit_note_id"]) blockers.push("original_corrective_document_mapping_required");
    if (source["kind"] === "apply") {
      kind = "creditApply";
      operation = "credit.apply";
      const target = find("revenue", `obligation.${source["target_obligation_id"]}`);
      if (creditPolicy["credit_mode"] !== "apply")
        blockers.push("credit_application_policy_required");
      if (!target["invoice_id"]) blockers.push("original_invoice_mapping_required");
      payload = {
        credit_note: original["credit_note_id"],
        invoice: target["invoice_id"],
        amount: source["amount"],
      };
    } else if (source["kind"] === "refund") {
      kind = "payment";
      operation = "payment.create";
      if (creditPolicy["credit_mode"] !== "refund") blockers.push("credit_refund_policy_required");
      payload = {
        ...common,
        date: source["date"],
        amount: source["amount"],
        paid_through_account: find("payment", String(source["method"]))["account_id"],
        credit_note_payments: [
          {
            credit_note: original["credit_note_id"],
            amount: source["amount"],
            amount_to_pcy: source["amount"],
          },
        ],
      };
    } else blockers.push("unsupported_credit_move");
  } else if (sourceType === "sf_carries") {
    const opening = policy("D09");
    if (opening["opening_mode"] !== "approved_opening_journal")
      blockers.push("carry_is_existing_debt_not_new_revenue");
    else {
      kind = "journal";
      operation = "journal.create";
      if (!opening["debit_account"] || !opening["credit_account"])
        blockers.push("explicit_journal_accounts_required");
      if (
        typeof opening["opening_date"] !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(opening["opening_date"])
      )
        blockers.push("opening_date_required");
      if (!["debit", "credit"].includes(String(source["direction"])))
        blockers.push("opening_direction_required");
      const amount = money(source["amount"]);
      if (amount <= 0n) blockers.push("positive_amount_required");
      const signed = source["direction"] === "credit" ? -amount : amount;
      payload = {
        date: opening["opening_date"],
        external_id: common["external_id"],
        line_items: [
          {
            account: opening["debit_account"],
            amount: moneyText(signed),
            amount_to_bcy: moneyText(signed),
            currency,
            description: "رصيد سابق — قيد افتتاحي معتمد",
          },
          {
            account: opening["credit_account"],
            amount: moneyText(-signed),
            amount_to_bcy: moneyText(-signed),
            currency,
            description: "رصيد سابق — قيد افتتاحي معتمد",
          },
        ],
      };
    }
  } else blockers.push("unsupported_source");
  if (kind)
    try {
      payload = validateContract(kind, payload);
    } catch (error) {
      blockers.push(error instanceof Error ? error.message : "invalid_contract");
    }
  return {
    operation,
    kind,
    payload,
    blockers: [...new Set(blockers)],
    source,
    mappingSnapshot: snapshot,
    simulationOnly: true,
    realPostingEnabled: false,
  };
}
export interface ComparedDocument {
  id: string;
  externalId: string;
  organization: string;
  amount: string;
  currency: string;
  status: string;
  allocations?: unknown;
}
export function reconcileDocuments(
  local: ComparedDocument[],
  remote: ComparedDocument[],
): { kind: string; source: string; remote: string | null }[] {
  const findings: { kind: string; source: string; remote: string | null }[] = [];
  const seen = new Set<string>();
  for (const l of local) {
    const matches = remote.filter((r) => r.externalId === l.externalId);
    matches.forEach((r) => seen.add(r.id));
    const r = matches[0];
    const kind =
      matches.length > 1
        ? "duplicate"
        : !r
          ? "rikaz_only"
          : r.organization !== l.organization
            ? "organization_mismatch"
            : money(r.amount) !== money(l.amount) || r.currency !== l.currency
              ? "amount_mismatch"
              : r.status !== l.status
                ? "status_mismatch"
                : requestHash(r.allocations ?? null) !== requestHash(l.allocations ?? null)
                  ? "allocation_mismatch"
                  : "matched";
    findings.push({ kind, source: l.id, remote: r?.id ?? null });
  }
  for (const r of remote)
    if (!seen.has(r.id)) findings.push({ kind: "wafeq_only", source: "", remote: r.id });
  return findings;
}
export function recoverUnknown(expected: ComparedDocument, remote: ComparedDocument[]) {
  const candidates = remote.filter((r) => r.externalId === expected.externalId);
  const exact = candidates.filter(
    (r) =>
      r.organization === expected.organization &&
      r.currency === expected.currency &&
      money(r.amount) === money(expected.amount) &&
      requestHash(r.allocations ?? null) === requestHash(expected.allocations ?? null),
  );
  return candidates.length === 1 && exact.length === 1
    ? { state: "linked" as const, id: exact[0]!.id }
    : { state: "needs_review" as const, id: null };
}
export function retryDecision(status: number, attempt: number, retryAfterSeconds = 0) {
  if (status >= 500) return { state: "unknown", delaySeconds: 0 };
  if (status === 429)
    return {
      state: attempt >= 5 ? "dead_letter" : "retry",
      delaySeconds: Math.max(retryAfterSeconds, Math.min(3600, 2 ** attempt)),
    };
  return {
    state: status === 409 ? "needs_review" : "dead_letter",
    delaySeconds: 0,
  };
}
