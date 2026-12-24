import { useQuery } from "@tanstack/react-query";
import type { Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { CR_KEY, crRpc, TRANSPORT } from "@/lib/continuation";
import { TransportPlacementActions } from "./transport-placement-actions";
import { useRowSelect } from "@/components/student-finance/row-select";
import { Button } from "@/components/ui/button";
import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { toast } from "sonner";

export function TransportWorkspace({ tab }: { tab: "buses" | "students" }) {
  const { active } = useSession();
  const q = useQuery({
    queryKey: [...CR_KEY, "workspace", active?.orgId],
    enabled: !!active?.orgId,
    queryFn: () => crRpc<Row>("cr_transport_workspace", { _org: active?.orgId }),
    retry: false,
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const rows = (q.data?.[tab] ?? []) as Row[];
  const students = (q.data?.["students"] ?? []) as Row[];
  if (tab === "students")
    return (
      <StudentRoster
        key={`${active?.orgId}:${active?.schoolId}:${rows.map((r) => r["id"]).join(",")}`}
        rows={rows}
      />
    );
  const headers = ["الباص", "المدرسة", "اللوحة", "السعة", "الطلاب المسكنون"];
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold">الباصات</h2>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              {headers.map((h) => (
                <th key={h} className="whitespace-nowrap p-3 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => (
              <tr key={r["id"]}>
                {[
                  r["code"],
                  r["school"],
                  r["plate"],
                  r["capacity"],
                  new Set(
                    students.filter((s) => s["bus_id"] === r["id"]).map((s) => s["student_id"]),
                  ).size,
                ].map((value, i) => (
                  <td key={i} className="p-3">
                    {value ?? "—"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-6 text-center text-muted-foreground">لا توجد سجلات في نطاقك</p>
        )}
      </div>
    </section>
  );
}

function StudentRoster({ rows }: { rows: Row[] }) {
  const selection = useRowSelect(rows.length);
  const [headers, data] = rosterData(rows);
  const selected = selection.pick(data);
  const meta = {
    title: "الطلاب المسكنون في الباصات",
    filters: [],
    note: `عدد اشتراكات الفصول: ${selected.length}`,
  };
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">الطلاب المسكنون في الباصات</h2>
        <div className="flex flex-wrap items-center gap-2">
          {selection.note}
          <Button
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() => exportXlsx(meta, headers, selected)}
          >
            <FileSpreadsheet className="size-4" />
            Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() =>
              void exportPdf(meta, headers, selected).catch((e) => toast.error(arabicError(e)))
            }
          >
            <Download className="size-4" />
            PDF
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!rows.length}
            onClick={() => printReport(meta, headers, selected)}
          >
            <Printer className="size-4" />
            طباعة
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted">
            <tr>
              <th className="p-3">{selection.head}</th>
              {headers.map((h) => (
                <th key={h} className="whitespace-nowrap p-3 text-start">
                  {h}
                </th>
              ))}
              <th className="p-3 text-start">الإجراءات</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r, index) => (
              <tr key={r["id"]}>
                <td className="p-3">{selection.cell(index)}</td>
                {data[index]?.map((value, column) => (
                  <td key={column} className="p-3">
                    {value}
                  </td>
                ))}
                <td className="p-3">
                  <TransportPlacementActions row={r} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-6 text-center text-muted-foreground">لا توجد سجلات في نطاقك</p>
        )}
      </div>
    </section>
  );
}

function rosterData(rows: Row[]): [string[], string[][]] {
  return [
    [
      "الطالب",
      "المدرسة",
      "المرحلة / الصف / الشعبة",
      "الباص",
      "العام",
      "الفصل",
      "الاشتراك",
      "العنوان",
    ],
    rows.map((r) =>
      [
        r["student"],
        r["school"],
        [r["stage"], r["grade"], r["section"]].filter(Boolean).join(" / "),
        r["bus"],
        r["year"],
        r["term"] === 1 ? "الأول" : "الثاني",
        TRANSPORT[String(r["transport_type"])],
        r["address"] || "—",
      ].map((value) => String(value ?? "—")),
    ),
  ];
}
