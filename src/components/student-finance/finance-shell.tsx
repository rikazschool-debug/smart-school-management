import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { t as tx } from "@/i18n";
import { lazyMap } from "./sf-i18n";

/** Student-accounts sub-pages (sidebar groups and page switch share this list). */
export const SF_GROUPS = [
  { label: "sf.212", items: [["dashboard", "sf.213"], ["accounts", "sf.214"], ["invoices", "الفواتير"]] },
  { label: "التقارير المالية", items: [["reports", "sf.215"], ["outlet_report", "تقرير منافذ القبض"], ["posting_report", "تقرير الترحيل المحاسبي"]] },
  { label: "sf.216", items: [["collect", "sf.217"], ["receipts", "sf.099"], ["statements", "sf.218"], ["boxes", "الصناديق وأجهزة نقاط البيع"]] },
  { label: "sf.219", items: [["arrears", "sf.220"], ["previous", "sf.012"], ["adjustments", "sf.221"]] },
  { label: "sf.222", items: [["discounts", "sf.223"], ["transport", "sf.224"], ["buses", "sf.225"]] },
  { label: "sf.226", items: [["pending", "تهيئة المستحقات"], ["pay", "روابط الدفع للفروع"], ["channels", "وسائل ومنافذ القبض"]] },
  { label: "التكامل المحاسبي", items: [["wafeq", "التكامل المحاسبي — وافق"]] },
] as const;
export type SfView = (typeof SF_GROUPS)[number]["items"][number][0] | "bulk";
/** Owner-only setup pages (carry-forward, payment links, fee creation); hidden from granted staff. */
export const SF_OWNER_VIEWS: SfView[] = ["previous", "pay", "pending", "bulk", "channels"];
const ITEMS = SF_GROUPS.flatMap((g) => g.items as readonly (readonly [SfView, string])[]);
export const SF_VIEWS: SfView[] = [...ITEMS.map((i) => i[0]), "bulk"];
export const SF_VIEW_LABEL = lazyMap(() => ({ ...Object.fromEntries(ITEMS.map(([k, key]) => [k, tx(key)])), bulk: "تهيئة المستحقات" })) as Record<SfView, string>;
/** Group and page labels are dictionary keys; call tx(label) when rendering. */

/** Academic years of the branch from the academic structure (no separate year registry). */
export function useFinanceYears(schoolId: string | null) {
  return useQuery({ enabled: !!schoolId, queryKey: ["sf-years", schoolId], refetchInterval: 10_000, queryFn: async () => {
    if (!schoolId) return [];
    const { data, error } = await db.from("academic_years").select("id,name,is_current,start_date").eq("school_id", schoolId).order("start_date", { ascending: false });
    if (error) throw error;
    const rows = data as Row[];
    const allowed = await Promise.all(rows.map(async (row) => { const result = await db.rpc("year_allowed", { _year: row["id"] }); if (result.error) throw result.error; return result.data === true; }));
    return rows.filter((_, index) => allowed[index]);
  } });
}
export const defaultYearId = (years: Row[] | undefined) => String((years?.find((y) => y["is_current"]) ?? years?.[0])?.["id"] ?? "");
