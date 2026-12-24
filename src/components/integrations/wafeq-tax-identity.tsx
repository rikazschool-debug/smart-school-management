import { wafeqRecord, wafeqText } from "@/lib/wafeq-display";
import { WafeqSection as Card, WafeqActions } from "./wafeq-ui";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import { EmptyState, LoadingState, ErrorState } from "@/components/states";
import { getWafeqSetupSources, setWafeqTaxIdentity } from "@/lib/wafeq.functions";
import { Badge } from "./shared";

type Row = Record<string, unknown>;
type Run = (work: () => Promise<unknown>, message?: string) => Promise<void>;
export function WafeqTaxIdentityManager({
  orgId,
  connectionId,
  schools,
  disabled,
  run,
}: {
  orgId: string;
  connectionId: string;
  schools: Row[];
  disabled: boolean;
  run: Run;
}) {
  const [schoolId, setSchoolId] = useState(String(schools[0]?.["id"] ?? ""));
  const [search, setSearch] = useState("");
  const sources = useServerFn(getWafeqSetupSources);
  const verify = useServerFn(setWafeqTaxIdentity);
  const q = useQuery({
    queryKey: ["wafeq-tax-identities", orgId, connectionId, schoolId],
    enabled: !!schoolId,
    queryFn: () =>
      sources({
        data: { orgId, connectionId, kind: "customer", schoolId, yearId: null },
      }),
  });
  const students = (Array.isArray(q.data?.items) ? q.data.items : []).filter(
    (item: Row) =>
      item["source_type"] === "students" &&
      (!search.trim() ||
        `${wafeqText(item["label"])} ${item["secondary"] ?? ""}`.includes(search.trim())),
  );
  async function save(student: Row, citizenship: "saudi" | "non_saudi") {
    await run(async () => {
      const reason = await askText(
        `سبب توثيق «${wafeqText(student["label"])}» كـ${citizenship === "saudi" ? "مواطن سعودي مستحق للتعليم الأهلي" : "غير سعودي"}`,
        { required: true },
      );
      if (reason === null) return;
      await verify({
        data: {
          orgId,
          connectionId,
          studentId: String(student["id"]),
          citizenship,
          reason,
        },
      });
      await q.refetch();
    }, "حُفظ توثيق الهوية الضريبية وسُجل في التدقيق");
  }
  return (
    <Card title="توثيق أهلية الطالب للمعالجة الضريبية">
      <p className="mb-3 text-sm text-muted-foreground">
        راجع الهوية من مستندها المعتمد قبل التوثيق. لا يظهر رقم الهوية هنا، وتغييره في سجل الطالب
        يلغي التوثيق تلقائيًا. التوثيق لا يعتمد ضريبة ولا يرسل فاتورة.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span>المدرسة</span>
          <select className={SELECT} value={schoolId} onChange={(e) => setSchoolId(e.target.value)}>
            {schools.map((school) => (
              <option key={wafeqText(school["id"])} value={wafeqText(school["id"])}>
                {wafeqText(school["name"])}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span>بحث باسم الطالب</span>
          <Input value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>
      {q.isPending ? (
        <LoadingState rows={2} />
      ) : q.isError ? (
        <ErrorState message="تعذر تحميل سجلات الطلاب" onRetry={() => void q.refetch()} />
      ) : !students.length ? (
        <EmptyState title="لا توجد سجلات مطابقة" hint="أضف الطالب وهويته في سجلات الطلاب أولًا." />
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="p-2 text-start">الطالب</th>
                <th className="p-2 text-start">حالة التوثيق</th>
                <th className="p-2 text-start">إجراء بعد مراجعة المستند</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student: Row) => (
                <tr key={wafeqText(student["id"])} className="border-t">
                  <td className="p-2 font-medium">{wafeqText(student["label"])}</td>
                  <td className="p-2">
                    {student["tax_identity_verified"] ? (
                      <Badge cls="bg-success/15 text-success">
                        {student["tax_citizenship"] === "saudi"
                          ? "مواطن موثّق"
                          : "غير سعودي — موثّق"}
                      </Badge>
                    ) : (
                      <Badge>غير موثّق — يمنع الترحيل</Badge>
                    )}
                  </td>
                  <td className="p-2">
                    <WafeqActions>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={disabled}
                        onClick={() => void save(student, "saudi")}
                      >
                        توثيق كسعودي
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={disabled}
                        onClick={() => void save(student, "non_saudi")}
                      >
                        توثيق كغير سعودي
                      </Button>
                    </WafeqActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
