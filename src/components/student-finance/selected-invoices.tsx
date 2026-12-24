import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getWafeqStudentConnections } from "@/lib/wafeq-phase2.functions";
import {
  issueStudentInvoiceBatch,
  previewStudentInvoiceBatch,
} from "@/lib/wafeq-selected-invoices.functions";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { useSession, arabicError } from "@/lib/session";
export function SelectedStudentInvoices({
  schoolId,
  yearId,
  resolveIds,
}: {
  schoolId: string;
  yearId: string | null;
  resolveIds: () => Promise<string[]>;
}) {
  const { active } = useSession();
  const qc = useQueryClient();
  const connections = useServerFn(getWafeqStudentConnections),
    preview = useServerFn(previewStudentInvoiceBatch),
    issue = useServerFn(issueStudentInvoiceBatch);
  const [open, setOpen] = useState(false),
    [ids, setIds] = useState<string[]>([]),
    [connection, setConnection] = useState(""),
    [links, setLinks] = useState<Awaited<ReturnType<typeof connections>>>([]),
    [result, setResult] = useState<Awaited<ReturnType<typeof preview>> | null>(null),
    [error, setError] = useState("");
  const m = useMutation({
    mutationFn: async (work: () => Promise<void>) => work(),
    onError: (e) => setError(arabicError(e)),
  });
  const base =
    active?.orgId && yearId && connection
      ? {
          orgId: active.orgId,
          schoolId,
          yearId,
          connectionId: connection,
          studentIds: ids,
        }
      : null;
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={!yearId || m.isPending}
        onClick={() => {
          setError("");
          m.mutate(async () => {
            const chosen = [...new Set(await resolveIds())];
            if (!chosen.length || chosen.length > 100)
              throw new Error("حدّد من طالب واحد إلى 100 طالب");
            const available = await connections({
              data: { studentId: chosen[0]! },
            });
            setLinks(available.filter((c) => c.canPreview));
            setConnection(
              available.filter((c) => c.canPreview).length === 1
                ? available.filter((c) => c.canPreview)[0]!.id
                : "",
            );
            setIds(chosen);
            setResult(null);
            setOpen(true);
          });
        }}
      >
        إصدار الفواتير
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>إصدار فواتير الطلاب المحددين</DialogTitle>
          </DialogHeader>
          <p className="rounded-lg bg-muted p-3 text-sm">
            المستحقات محفوظة في ركاز. نراجع الفواتير القائمة والمتوقفة قبل الإصدار. التحقق الحالي
            بمحاكاة معزولة فقط؛ الإرسال الفعلي بانتظار الموافقة.
          </p>
          <label>
            اتصال وافق
            <select
              className={selectCls("w-full")}
              value={connection}
              onChange={(e) => {
                setConnection(e.target.value);
                setResult(null);
              }}
            >
              <option value="">اختر الاتصال</option>
              {links.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={!base || m.isPending}
            onClick={() =>
              m.mutate(async () => {
                if (base) setResult(await preview({ data: base }));
              })
            }
          >
            فحص الاستحقاقات والفواتير القائمة
          </Button>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {result && (
            <>
              <p role="status">
                جديدة {result.newCount} · موجودة سيتم تجاوزها {result.existingCount} · متوقفة أو غير
                محسومة {result.blockedCount}
              </p>
              <ul className="divide-y text-sm">
                {result.items.map((i) => (
                  <li key={i.sourceId} className="py-2">
                    <bdi>{i.sourceId}</bdi> · {i.state === "new" ? "مسودة جديدة" : i.reason}
                    {i.documentId && (
                      <p>
                        معرّف الفاتورة القائمة <bdi>{i.documentId}</bdi>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              <Button
                disabled={!base || !result.newCount || m.isPending}
                onClick={() =>
                  m.mutate(async () => {
                    if (base) {
                      setResult(await issue({ data: { ...base, simulation: true } }));
                      void qc.invalidateQueries({ queryKey: ["wafeq"] });
                    }
                  })
                }
              >
                تأكيد إصدار المسودات بالمحاكاة
              </Button>
              <Button disabled variant="outline">
                الإصدار الفعلي — بانتظار الموافقة
              </Button>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
