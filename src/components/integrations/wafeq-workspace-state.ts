import { setupConnection } from "@/lib/wafeq-phase1";
import type { WafeqRow } from "@/lib/wafeq-display";
import type { WafeqFilters } from "@/lib/wafeq-model";

/** IDs from the caller-bound overview are the only selectable pool. Names never select. */
export function resolveWorkspaceConnection(
  connections: WafeqRow[],
  explicit?: string,
  saved?: string,
  adding = false,
) {
  const requested = explicit || saved;
  const connection = setupConnection(connections, requested, adding);
  return { connection, unavailable: !!requested && !connection && !adding };
}
export function connectionPreferenceKey(user: string, org: string) {
  return `rikaz.wafeq.display:${user}:${org}`;
}
export function changedConnectionFilters(filters: WafeqFilters, id: string): WafeqFilters {
  return {
    wf_connection: id,
    ...(filters.wf_tab ? { wf_tab: filters.wf_tab } : {}),
  };
}
export const FINANCE_DESTINATIONS = [
  { value: "overview", label: "المتابعة" },
  { value: "setup", label: "الإعداد المحاسبي" },
  { value: "customers", label: "العملاء والموردون" },
  { value: "operations", label: "العمليات والمطابقة" },
];
export const ACCOUNTING_PANELS = [
  { value: "accounts", label: "الحسابات ومراكز التكلفة" },
  { value: "services", label: "الرسوم والخدمات والأصناف" },
  { value: "payments", label: "ربط القبض بوافق" },
  { value: "tax", label: "الضرائب والأهلية" },
  { value: "policies", label: "السياسات والفترات" },
];
export const OPERATION_PANELS = [
  { value: "operations", label: "العمليات" },
  { value: "sync", label: "المستندات والفروقات" },
  { value: "audit", label: "التدقيق المالي" },
];
export const WAFEQ_SIDEBAR_GROUPS = [
  { heading: "", items: [{ value: "overview", label: "المتابعة" }] },
  { heading: "الإعداد المحاسبي", items: ACCOUNTING_PANELS },
  { heading: "", items: [{ value: "customers", label: "العملاء والموردون" }] },
  { heading: "العمليات والمطابقة", items: OPERATION_PANELS },
] as const;
/** Main-sidebar navigation keeps the authorized scope and filters, but closes an open operation detail. */
export function wafeqSidebarSearch(previous: Record<string, unknown>, panel: string) {
  const kept = Object.fromEntries(
    Object.entries(previous).filter(
      ([key]) =>
        key.startsWith("wf_") ||
        key.startsWith("ch_") ||
        key === "dues_tab" ||
        key === "y" ||
        key === "b",
    ),
  );
  return { ...kept, v: "wafeq", wf_tab: panel, wf_detail: "" };
}
export function financePanel(tab?: string) {
  if (tab === "contacts") return "customers";
  if (tab === "receipts") return "payments";
  if (tab === "logs") return "sync";
  if (tab === "setup") return "accounts";
  return [...ACCOUNTING_PANELS, ...OPERATION_PANELS, ...FINANCE_DESTINATIONS].some(
    (p) => p.value === tab,
  )
    ? tab!
    : "overview";
}
export function financeDestination(tab: string) {
  if (ACCOUNTING_PANELS.some((p) => p.value === tab)) return "setup";
  if (OPERATION_PANELS.some((p) => p.value === tab)) return "operations";
  return tab === "customers" ? "customers" : "overview";
}
export function readinessTarget(code: string) {
  const key = code.toLowerCase();
  if (key === "connection") return "connection";
  if (key === "school_link") return "schools";
  if (key.includes("policy") || /^d\d\d$/.test(key)) return "policies";
  if (key.includes("tax")) return "tax";
  if (key.includes("outlet") || key.includes("channel_setup") || key.includes("method_setup"))
    return "channels";
  if (key.includes("payment")) return "payments";
  if (key.includes("service") || key.includes("item") || key.includes("revenue")) return "services";
  if (key.includes("customer") || key.includes("contact")) return "customers";
  if (key.includes("credit") || key.includes("obligation")) return "customers";
  return "accounts";
}

/** Filters/simulations and independently managed dialogs are not workspace editor drafts. */
export function isWafeqEditorChange(target: HTMLElement) {
  return (
    !!target.closest("form") && !target.closest("[data-wafeq-filters], [data-wafeq-managed-draft]")
  );
}
