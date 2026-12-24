import { wafeqNames, type WafeqRow } from "./wafeq-display";
import { isPrivateEducationRate } from "./wafeq/tax";
import {
  MAPPING_FIELDS,
  type MappingField,
  type MappingKind,
  type WafeqResource,
} from "./wafeq-model";

export function mappingFields(kind: MappingKind, source: string): readonly MappingField[] {
  return MAPPING_FIELDS[kind].filter(
    (field) =>
      (field.key !== "citizen_tax_rate_id" || source === "revenue.tuition") &&
      !(kind === "revenue" && source === "revenue.extra" && field.resource === "taxRates"),
  );
}
export function mappingValues(
  kind: MappingKind,
  source: string,
  values: Record<string, unknown>,
): Record<string, unknown> {
  if (kind !== "revenue" || source !== "revenue.extra") return values;
  const result = { ...values };
  for (const key of [
    "tax_rate_id",
    "citizen_tax_rate_id",
    "citizen_exemption_reason",
    "general_exemption_reason",
  ])
    delete result[key];
  return result;
}

export type WafeqSetupItem = {
  id: string;
  key?: string;
  label: string;
  secondary?: string;
  source_type?: string;
  school_id?: string;
  year_id?: string;
};
export type WafeqSetupCatalog = {
  items: WafeqSetupItem[];
  years: { id: string; name: string; status: string }[];
  empty_reason: string | null;
  school_id: string;
  year_id: string | null;
};
export const PAYMENT_SOURCE_LABELS: Record<string, string> = {
  cash: "نقدي",
  mada: "شبكة مدى",
  bank: "حوالة بنكية",
  bank_transfer: "حوالة بنكية",
  transfer: "حوالة",
  credit_card: "بطاقة ائتمان",
  electronic: "دفع إلكتروني",
  expense: "سداد المصروفات",
  other: "طريقة أخرى",
};
export const FEE_SOURCE_LABELS: Record<string, string> = {
  tuition: "الرسوم الدراسية",
  transport: "رسوم النقل",
  previous: "الرصيد السابق",
  credit: "الرصيد الدائن",
  extra: "الرسوم الإضافية — التعيين العام",
  opening: "ذمم الأرصدة الافتتاحية",
};

export function mappingCategory(
  kind: MappingKind,
): "revenue" | "payment" | "expense" | "tax" | "receivable" {
  return ["customer", "service", "credit", "obligation", "discount"].includes(kind)
    ? "revenue"
    : (kind as "revenue" | "payment" | "expense" | "tax" | "receivable");
}
export function mappingKindOf(row: WafeqRow): MappingKind {
  if (
    row["category"] === "payment" ||
    row["category"] === "expense" ||
    row["category"] === "tax" ||
    row["category"] === "receivable"
  )
    return row["category"];
  const prefix = String(row["key"] ?? "").split(".")[0];
  return [
    "customer",
    "service",
    "revenue",
    "credit",
    "obligation",
    "discount",
    "receivable",
  ].includes(String(prefix))
    ? (prefix as MappingKind)
    : "revenue";
}
export function mappingSourceLabel(row: WafeqRow): string {
  const saved = String(row["source_label"] ?? "").trim();
  if (saved) return saved;
  const key = String(row["key"] ?? "");
  const [prefix, rest] = key.split(".", 2);
  if (key === "expense.pos_commission") return "عمولة نقاط البيع وضريبة مشترياتها";
  if (prefix === "payment" || row["category"] === "payment")
    return PAYMENT_SOURCE_LABELS[rest ?? key] ?? "طريقة سداد محفوظة";
  if (prefix === "revenue" || prefix === "service" || prefix === "tax" || prefix === "receivable")
    return FEE_SOURCE_LABELS[rest ?? ""] ?? "نوع رسم محفوظ";
  if (key === "default" || key === "expense.default") return "المصروفات العامة";
  return "مصدر سابق محفوظ";
}
export function mappingState(row: WafeqRow): {
  key: "cancelled" | "disabled" | "approved" | "draft";
  label: string;
} {
  if (row["cancelled_at"]) return { key: "cancelled", label: "ملغى — محفوظ للتاريخ" };
  if (row["disabled_at"]) return { key: "disabled", label: "معطّل مؤقتًا" };
  return row["approved"] === true
    ? { key: "approved", label: "معتمد" }
    : { key: "draft", label: "غير معتمد" };
}

export function compatibleMappingOptions(field: MappingField, options: WafeqRow[]): WafeqRow[] {
  return options.filter((option) => {
    const payload =
      option["payload"] && typeof option["payload"] === "object"
        ? (option["payload"] as WafeqRow)
        : option;
    if (
      field.classifications?.length &&
      !field.classifications.includes(String(payload["classification"] ?? ""))
    )
      return false;
    if (field.classifications?.length && payload["is_posting"] === false) return false;
    if (
      field.accountTypes?.length &&
      !field.accountTypes.includes(String(payload["account_type"] ?? ""))
    )
      return false;
    if (payload["is_active"] === false || option["removed_at"]) return false;
    if (field.taxTypes?.length && !field.taxTypes.includes(String(payload["tax_type"] ?? "")))
      return false;
    if (field.key === "citizen_tax_rate_id" && !isPrivateEducationRate(option)) return false;
    return true;
  });
}
export function paymentAccountOptions(options: WafeqRow[]): WafeqRow[] {
  const seen = new Set<string>();
  return options.filter((option) => {
    const id = String(option["wafeq_id"] ?? option["external_id"] ?? option["id"] ?? "");
    const payload =
      option["payload"] && typeof option["payload"] === "object"
        ? (option["payload"] as WafeqRow)
        : option;
    const resource = String(option["resource"] ?? "");
    if (resource !== "payment_accounts" && payload["is_payment_enabled"] !== true) return false;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
export function referenceOption(row: WafeqRow): {
  id: string;
  label: string;
  secondary: string;
  keywords: string;
} {
  const id = String(row["wafeq_id"] ?? row["external_id"] ?? row["id"] ?? "");
  const names = wafeqNames(row);
  const payload =
    row["payload"] && typeof row["payload"] === "object" ? (row["payload"] as WafeqRow) : row;
  const code = String(payload["account_code"] ?? "");
  return {
    id,
    label: names.primary || "مرجع بلا اسم",
    secondary: [names.secondary, code && `الرمز ${code}`].filter(Boolean).join(" · "),
    keywords: `${names.arabic} ${names.english} ${code}`,
  };
}
export function referenceEmptyReason(resource: WafeqResource): string {
  const label =
    resource === "costCenters"
      ? "مراكز التكلفة"
      : resource === "customers"
        ? "العملاء"
        : resource === "suppliers"
          ? "الموردين"
          : resource === "items"
            ? "الخدمات"
            : "هذا المورد";
  return `لم تُرجع وافق ${label} ضمن البيانات المتاحة. إن كان مطلوبًا، أضفه أو فعّله في وافق وتحقق من صلاحية القراءة، ثم استخدم «تحديث المراجع من وافق» في قسم المزامنة.`;
}
