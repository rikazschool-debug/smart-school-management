import { wafeqNames, type WafeqRow } from "./wafeq-display";

export const WAFEQ_SETUP_TABS = [
  { value: "connection", label: "الاتصال والفروع" },
  { value: "contacts", label: "جهات الاتصال" },
  { value: "services", label: "الخدمات والفواتير" },
  { value: "receipts", label: "وسائل القبض والتسويات" },
  { value: "logs", label: "المزامنة والسجلات" },
] as const;
/** An explicit selection is never replaced; an implicit default must be unambiguous. */
export function setupConnection(
  connections: WafeqRow[],
  selected: string | undefined,
  adding = false,
) {
  if (selected) return connections.find((c) => c["id"] === selected);
  if (adding) return undefined;
  const verified = connections.filter((c) => setupConnectionReady(c));
  return verified.length === 1
    ? verified[0]
    : connections.length === 1
      ? connections[0]
      : undefined;
}
export function setupConnectionReady(connection: WafeqRow | undefined) {
  return (
    connection?.["environment"] === "demo" &&
    connection["status"] === "connected" &&
    connection["last_test_ok"] === true &&
    !!connection["wafeq_organization_id"]
  );
}
export const ORIGINAL_BRANCH_MAP = [
  { code: "DHB", name: "الضاحية بنين", id: "br_cDY2eGjheTXXkRaPN5tXoc" },
  { code: "DHG", name: "الضاحية بنات", id: "br_bhDpZ7MTuYeSsj9pv2FWg4" },
  { code: "AJY", name: "أجيال المعالي", id: "br_UvTqqAd37eZLzd3ErTg6vP" },
  { code: "QAN", name: "قناديل الشرق", id: "br_PAwMrUQ4stQfCZCJAfpow2" },
] as const;
// Official GET /organization + complete GET /branches verified on 2026-12-15.
// These IDs are an organization-specific map, never a name-matching fallback.
const VERIFIED_BRANCHES: Record<string, Record<string, string>> = {
  org_jCBmR86vFM3esU: {
    DHB: "br_EzCPeqNu7EVPLympkWD7WH",
    DHG: "br_PXkHQUgRqcUirChVrviAuL",
    AJY: "br_FfTzYcDxGLzNWWFKPraxUT",
    QAN: "br_Sk6MtzZAjvE8SAgjGBejj2",
  },
};
export function branchVerification(organization: string, branches: WafeqRow[]) {
  return ORIGINAL_BRANCH_MAP.map((item) => {
    const id = VERIFIED_BRANCHES[organization]?.[item.code] ?? item.id;
    const branch = branches.find(
      (row) => row["external_id"] === id && !row["removed_at"] && row["is_active"] !== false,
    );
    return {
      ...item,
      id,
      verified: !!organization && !!branch,
      actualName: branch ? wafeqNames(branch).primary : "",
    };
  });
}
export function usableBranchLink(
  link: WafeqRow,
  connection: WafeqRow,
  branches: WafeqRow[],
  today: string,
) {
  return (
    connection["status"] === "connected" &&
    connection["last_test_ok"] === true &&
    !!connection["wafeq_organization_id"] &&
    link["connection_id"] === connection["id"] &&
    link["approved"] === true &&
    !link["cancelled_at"] &&
    String(link["effective_from"] ?? "") <= today &&
    (!link["effective_to"] || String(link["effective_to"]) >= today) &&
    branches.some(
      (branch) =>
        branch["external_id"] === link["branch_id"] &&
        !branch["removed_at"] &&
        branch["is_active"] !== false,
    )
  );
}
export type Phase1Reference = {
  external_id: string;
  resource: string;
  name: string | { ar?: string; en?: string } | null;
  name_ar: string | null;
  name_en: string | null;
  sku: string | null;
  account_code: string | null;
  synced_at: string;
};
export type Phase1ReferencePage = {
  items: Phase1Reference[];
  total: number;
  organization: string | null;
};
export type Phase1Summary = {
  counts: {
    service: { linked: number; total: number };
    payment: { linked: number; total: number };
  };
  missing: { kind: string; label: string; school_name: string }[];
  review: number;
  organization: string | null;
};
