import { useQuery } from "@tanstack/react-query";
import type { Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { CR_KEY, crRpc, TRANSPORT } from "@/lib/continuation";
import { TransportPlacementActions } from "./transport-placement-actions";

export function TransportWorkspace({ tab }: { tab: "buses" | "students" }) {
  const { active } = useSession();
  const q = useQuery({ queryKey: [...CR_KEY, "workspace", active?.orgId], enabled: !!active?.orgId, queryFn: () => crRpc<Row>("cr_transport_workspace", { _org: active?.orgId }), retry: false });
  if (q.isLoading) return <LoadingState />; if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const rows = (q.data?.[tab] ?? []) as Row[];
  const students = (q.data?.["students"] ?? []) as Row[];
  const headers = tab === "buses" ? ["الباص", "المدرسة", "اللوحة", "السعة", "الطلاب المسكنون"] : ["الطالب", "المدرسة", "المرحلة / الصف", "الباص", "العام", "الفصل", "الاشتراك", "الإجراءات"];
  return <section className="space-y-4"><h2 className="text-lg font-bold">{tab === "buses" ? "الباصات" : "الطلاب المسكنون في الباصات"}</h2><div className="overflow-x-auto rounded-lg border"><table className="w-full text-sm"><thead className="bg-muted"><tr>{headers.map((h) => <th key={h} className="whitespace-nowrap p-3 text-start">{h}</th>)}</tr></thead><tbody className="divide-y">{rows.map((r) => <tr key={r["id"]}>{(tab === "buses" ? [r["code"], r["school"], r["plate"], r["capacity"], new Set(students.filter((s) => s["bus_id"] === r["id"]).map((s) => s["student_id"])).size] : [r["student"], r["school"], [r["stage"], r["grade"]].filter(Boolean).join(" / "), r["bus"], r["year"], r["term"] === 1 ? "الأول" : "الثاني", TRANSPORT[String(r["transport_type"])]]).map((value, i) => <td key={i} className="p-3">{value ?? "—"}</td>)}{tab === "students" && <td className="p-3"><TransportPlacementActions row={r} /></td>}</tr>)}</tbody></table>{!rows.length && <p className="p-6 text-center text-muted-foreground">لا توجد سجلات في نطاقك</p>}</div></section>;
}