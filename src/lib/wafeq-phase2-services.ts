import { WAFEQ_PHASE2_ITEMS } from "./wafeq-phase2-map";
import { WAFEQ_WORKBOOK_ADDITIONAL } from "./wafeq-phase2-workbook";
import { p2Row, type P2Row } from "./wafeq-phase2";
import { money } from "./wafeq/money";
export const ORIGINAL_BRANCHES = {
  DHB: "br_cDY2eGjheTXXkRaPN5tXoc",
  DHG: "br_bhDpZ7MTuYeSsj9pv2FWg4",
  AJY: "br_UvTqqAd37eZLzd3ErTg6vP",
  QAN: "br_PAwMrUQ4stQfCZCJAfpow2",
} as const;
// Verified existing phase-one links, not replacements or school-link writes.
export const WAFEQ_PHASE2_BRANCHES = {
  DHB: "br_EzCPeqNu7EVPLympkWD7WH",
  DHG: "br_PXkHQUgRqcUirChVrviAuL",
  AJY: "br_FfTzYcDxGLzNWWFKPraxUT",
  QAN: "br_Sk6MtzZAjvE8SAgjGBejj2",
} as const;
export function serviceDimension(sku: string) {
  const base = WAFEQ_PHASE2_ITEMS.find((i) => i.sku === sku),
    extra = WAFEQ_WORKBOOK_ADDITIONAL.find((i) => i.active && i.sku === sku);
  if (!base && !extra) throw new Error("الصنف ليس في الخريطة المعتمدة");
  const map = base ?? { ...extra!, branch_code: "DHB" },
    parts = sku.split("-");
  return {
    ...map,
    kind: parts[1] === "TUI" ? "tuition" : parts[1] === "COURSE" ? "extra" : "transport",
    stageCode: parts[1] === "TUI" ? parts[2] : "",
    level: parts[1] === "TUI" ? parts[3] : "",
    transportOption: parts[1] === "TRN" ? `${parts[2]}-${parts[3]}` : "",
  };
}
export type ServiceSourceSelector = {
  branchCode: string;
  stageName?: string;
  gradeName?: string;
  transportType?: string;
  extraFeeName?: string;
};
/** Exact structural mapping from the approved workbook; no fuzzy name or provider-price inference. */
export function serviceSkuForSource(source: ServiceSourceSelector) {
  const branch = source.branchCode;
  if (!["DHB", "DHG", "AJY", "QAN"].includes(branch)) return null;
  if (source.extraFeeName !== undefined) {
    const sku =
      source.extraFeeName === "دورة التحصيلي"
        ? "DHB-COURSE-ACH"
        : source.extraFeeName === "دورة القدرات"
          ? "DHB-COURSE-APT"
          : "";
    return branch === "DHB" && WAFEQ_WORKBOOK_ADDITIONAL.some((i) => i.active && i.sku === sku)
      ? sku
      : null;
  }
  if (source.transportType !== undefined) {
    const prefix =
      source.transportType === "round_trip"
        ? "RT"
        : ["outbound", "return"].includes(source.transportType)
          ? "OW"
          : "";
    const sku = prefix ? `${branch}-TRN-${prefix}-BASE` : "";
    return WAFEQ_PHASE2_ITEMS.some((i) => i.sku === sku) ? sku : null;
  }
  const stage = String(source.stageName ?? "").replace(/[أإآ]/g, "ا");
  const stageCode = stage.includes("رياض")
    ? "KG"
    : stage.includes("متوسط")
      ? "MID"
      : stage.includes("ثانوي")
        ? "SEC"
        : stage.includes("ابتدائي")
          ? branch === "DHG"
            ? "EARLY"
            : "PRI"
          : "";
  const grade = String(source.gradeName ?? "")
    .trim()
    .toLocaleLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/\s+/g, " ")
    .split(" ")
    .map((part) => part.replace(/^ال/, ""))
    .join(" ");
  const levels: Record<string, number> = {
    اول: 1,
    "اول متوسط": 1,
    ثاني: 2,
    "الثاني متوسط": 2,
    "ثاني متوسط": 2,
    ثالث: 3,
    "الثالث متوسط": 3,
    "ثالث متوسط": 3,
    رابع: 4,
    خامس: 5,
    سادس: 6,
    kg1: 1,
    kg2: 2,
    kg3: 3,
  };
  const level = levels[grade];
  const sku =
    stageCode && level ? `${branch}-TUI-${stageCode}-${String(level).padStart(2, "0")}` : "";
  return WAFEQ_PHASE2_ITEMS.some((i) => i.sku === sku) ? sku : null;
}
export function extraFeeMapping(branchCode: string, feeName: string) {
  const sku = serviceSkuForSource({ branchCode, extraFeeName: feeName });
  return sku
    ? { mode: "workbook" as const, sku }
    : { mode: "approved-mapping" as const, sku: null };
}
/** Non-workbook extra fees reuse their approved per-type accounting mapping and a live exact item proof. */
export function mappedExtraItemProof(item: P2Row | undefined, expectedItemId: unknown) {
  const expected = String(expectedItemId ?? "");
  if (!expected || !item || item["id"] !== expected || item["is_active"] === false)
    return {
      blocker: "يلزم صنف وافق النشط المرتبط بنوع الرسم الإضافي المعتمد",
    };
  return { itemId: expected };
}
export function serviceBinding(
  source: P2Row,
  enrollment: P2Row,
  links: P2Row[],
  organization: unknown,
  revision: unknown,
  liveItems: P2Row[],
  extraFeeId = "",
) {
  const school = source["school_id"],
    year = source["year_id"],
    kind =
      source["kind"] === "extra" || String(source["kind"]).startsWith("extra:")
        ? "extra"
        : source["kind"];
  const transport = p2Row(source["transport"]);
  const type = String(transport["type"] ?? "");
  const matches = links.filter(
    (l) =>
      l["school_id"] === school &&
      l["year_id"] === year &&
      l["kind"] === kind &&
      (kind === "tuition"
        ? l["stage_id"] === enrollment["stage_id"] && l["grade_id"] === enrollment["grade_id"]
        : kind === "extra"
          ? l["source_extra_fee_id"] === extraFeeId
          : l["source_transport_type"] === type && !!type),
  );
  if (matches.length !== 1 || matches[0]?.["approved"] !== true)
    return {
      blocker: "يلزم ربط الخدمة حسب الفرع والعام والمرحلة والصف أو خيار النقل أو الرسم الإضافي",
    };
  const link = matches[0]!,
    item = liveItems.find((i) => i["sku"] === link["sku"] && i["state"] === "verified");
  if (
    link["wafeq_organization_id"] !== organization ||
    link["connection_revision"] !== revision ||
    item?.["itemId"] !== link["wafeq_item_id"]
  )
    return { blocker: "ربط الخدمة غير متحقق أو تغيرت المنشأة أو المراجع" };
  return {
    itemId: String(link["wafeq_item_id"]),
    description: serviceDimension(String(link["sku"])).name_ar.split(" | ").slice(1).join(" | "),
  };
}
export function serviceCoverage(
  school: string,
  year: string,
  grades: P2Row[],
  transportTypes: string[],
  links: P2Row[],
  organization: unknown,
  revision: unknown,
  items: P2Row[],
  extraFees: P2Row[] = [],
) {
  const sources = [
    ...grades.map((g) => ({
      kind: "tuition",
      stage_id: g["stage_id"],
      grade_id: g["id"],
      source_transport_type: "",
      source_extra_fee_id: null,
      label: String(g["name"]),
    })),
    ...[...new Set(transportTypes)].filter(Boolean).map((type) => ({
      kind: "transport",
      stage_id: null,
      grade_id: null,
      source_transport_type: type,
      source_extra_fee_id: null,
      label: `خيار النقل المسجل: ${type}`,
    })),
    ...extraFees.map((f) => ({
      kind: "extra",
      stage_id: null,
      grade_id: null,
      source_transport_type: "",
      source_extra_fee_id: f["id"],
      label: `الرسم الإضافي: ${String(f["name"])}`,
    })),
  ];
  return sources.map((source) => {
    const matches = links.filter(
      (l) =>
        l["school_id"] === school &&
        l["year_id"] === year &&
        l["kind"] === source.kind &&
        (source.kind === "tuition"
          ? l["stage_id"] === source.stage_id && l["grade_id"] === source.grade_id
          : source.kind === "extra"
            ? l["source_extra_fee_id"] === source.source_extra_fee_id
            : l["source_transport_type"] === source.source_transport_type),
    );
    const link = matches[0];
    const stale =
      !!link &&
      (link["wafeq_organization_id"] !== organization ||
        link["connection_revision"] !== revision ||
        !items.some(
          (i) =>
            i["state"] === "verified" &&
            i["sku"] === link["sku"] &&
            i["itemId"] === link["wafeq_item_id"],
        ));
    const state = !matches.length
      ? "unlinked"
      : matches.length > 1 || stale
        ? "conflict"
        : link?.["approved"] !== true
          ? "draft"
          : "verified";
    return {
      ...source,
      state,
      sku: link?.["sku"] ?? "",
      reason:
        state === "unlinked"
          ? "لا يوجد ربط لهذا المصدر؛ لا استنتاج من الاسم"
          : matches.length > 1
            ? "أكثر من صنف مرتبط بالمصدر نفسه؛ يلزم حسم التعارض"
            : stale
              ? "الصنف أو المنشأة أو إصدار الاتصال غير متحقق"
              : state === "draft"
                ? "مسودة غير معتمدة؛ لا تستخدم في الفاتورة"
                : "الربط المعتمد يطابق المصدر والأصناف الحالية؛ السعر يتطلب استحقاق ركاز",
    };
  });
}
export function familyIssuedDocument(document: P2Row) {
  const journal = p2Row(document["journal"])["id"] ?? document["journal"];
  return (
    document["status"] === "SENT" ||
    (["PAID", "PARTIALLY_PAID", "FINALIZED"].includes(String(document["status"])) &&
      typeof journal === "string" &&
      journal.length > 0)
  );
}
export function readableDocument(
  document: P2Row,
  contact: string,
  family: boolean,
  branchIds: string[],
  organization: string,
) {
  const docContact = String(p2Row(document["contact"])["id"] ?? document["contact"]);
  const branch = String(
    document["_display_branch"] ?? p2Row(document["branch"])["id"] ?? document["branch"],
  );
  const explicitOrg = document["organization"] ?? document["organization_id"];
  const docOrg = explicitOrg ? String(p2Row(explicitOrg)["id"] ?? explicitOrg) : organization;
  return (
    docContact === contact &&
    docOrg === organization &&
    branchIds.includes(branch) &&
    (!family || familyIssuedDocument(document))
  );
}
/** Payments have no branch/status fields: derive visibility from their actual linked invoices, never assume one. */
export function readableStudentPayment(
  payment: P2Row,
  contact: string,
  invoices: P2Row[],
  family: boolean,
  organization: string,
) {
  const explicitOrg = payment["organization"] ?? payment["organization_id"];
  if (
    String(p2Row(payment["contact"])["id"] ?? payment["contact"]) !== contact ||
    (explicitOrg && String(p2Row(explicitOrg)["id"] ?? explicitOrg) !== organization)
  )
    return false;
  if (family && !payment["journal"]) return false;
  const allocations = Array.isArray(payment["invoice_payments"]) ? payment["invoice_payments"] : [];
  // A genuine issued customer advance has no invoice yet; never expose other parties' payment blocks.
  const advances = Array.isArray(payment["credit_notes"]) ? payment["credit_notes"] : [];
  if (
    !allocations.length &&
    payment["payment_type"] === "CUSTOMER_ADVANCE" &&
    payment["journal"] &&
    advances.length === 1 &&
    ![
      "bill_payments",
      "credit_note_payments",
      "debit_note_payments",
      "payslip_payments",
      "debit_notes",
    ].some((k) => Array.isArray(payment[k]) && (payment[k] as unknown[]).length > 0)
  ) {
    const advance = p2Row(advances[0]);
    if (advance["currency"] && advance["currency"] !== payment["currency"]) return false;
    try {
      return money(advance["amount"]) > 0n && money(advance["amount"]) === money(payment["amount"]);
    } catch {
      return false;
    }
  }
  if (
    !allocations.length ||
    [
      "bill_payments",
      "credit_note_payments",
      "debit_note_payments",
      "payslip_payments",
      "credit_notes",
      "debit_notes",
    ].some((k) => Array.isArray(payment[k]) && (payment[k] as unknown[]).length > 0)
  )
    return false;
  return allocations.every((value) => {
    const allocation = p2Row(value),
      id = String(p2Row(allocation["invoice"])["id"] ?? allocation["invoice"]);
    return invoices.some((i) => i["id"] === id);
  });
}
