import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Check, X } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import {
  Field,
  Pager,
  Panel,
  SearchBox,
  TableCard,
  Toolbar,
  TD,
  TH,
  TRC,
} from "@/components/procurement/ui";
import { arabicError } from "@/lib/session";
import { formatAcademicYear } from "@/lib/academic-year";
import type { AdSearch } from "@/components/admissions/search";

const STATUS: Record<string, string> = {
  pending: "بانتظار القبول",
  accepted: "مقبول بانتظار السريان",
  completed: "منفّذ",
  rejected: "مرفوض",
  cancelled: "ملغى",
};
const EVENTS: Record<string, string> = {
  create: "إرسال طلب النقل",
  accept: "قبول المدرسة المستقبلة",
  reject: "رفض الطلب",
  cancel: "إلغاء الطلب",
  complete: "تنفيذ النقل",
};
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const fmt = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString("ar-SA-u-ca-gregory-nu-latn", {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

function StatusPill({ status }: { status: string }) {
  const tone =
    status === "completed"
      ? "bg-success/15 text-success"
      : status === "rejected" || status === "cancelled"
        ? "bg-muted text-muted-foreground"
        : status === "accepted"
          ? "bg-primary/10 text-primary"
          : "bg-warning/15 text-warning-foreground";
  return (
    <span className={`inline-flex rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>
      {STATUS[status] ?? status}
    </span>
  );
}

export function InternalTransferDialog({
  student,
  onClose,
}: {
  student: Row;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [school, setSchool] = useState("");
  const [effective, setEffective] = useState(today());
  const [reason, setReason] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const options = useQuery({
    queryKey: ["ad-transfer-create-options", student["id"]],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_transfer_create_options", {
        _student: student["id"],
      });
      if (error) throw error;
      return data as Row;
    },
  });
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await db.rpc("ad_transfer_create", {
        _student: student["id"],
        _to_school: school,
        _effective: effective,
        _reason: reason,
        _key: key,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      toast.success("أُرسل طلب النقل الداخلي");
      onClose();
      void navigate({
        to: "/app/admissions",
        search: { tab: "transfers", dir: "outgoing", tr: id },
      });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const info = options.data?.["student"] as Row | undefined;
  const schools = (options.data?.["schools"] ?? []) as Row[];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir="rtl" className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="size-5 text-primary" />
            نقل داخلي — {student["full_name"]}
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          يُرسل الطلب إلى المدرسة المستقبلة، ولا يتغيّر قيد الطالب إلا بعد قبولها وبلوغ تاريخ
          السريان.
        </p>
        {options.isLoading ? (
          <LoadingState />
        ) : options.error ? (
          <ErrorState message={arabicError(options.error)} />
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              المدرسة الحالية: <b>{info?.["school_name"]}</b>
            </div>
            {!info?.["has_active_enrollment"] && (
              <p className="text-sm text-destructive">
                لا يوجد قيد نشط للطالب، لذلك لا يمكن إرسال الطلب.
              </p>
            )}
            <Field label="المدرسة المستقبلة">
              <select
                aria-label="المدرسة المستقبلة"
                className={selectCls()}
                value={school}
                onChange={(e) => setSchool(e.target.value)}
              >
                <option value="">اختر المدرسة</option>
                {schools.map((s) => (
                  <option key={s["id"]} value={s["id"]}>
                    {s["name"]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="تاريخ السريان">
              <Input
                aria-label="تاريخ السريان"
                type="date"
                min={today()}
                value={effective}
                onChange={(e) => setEffective(e.target.value)}
              />
            </Field>
            <Field label="سبب النقل">
              <Textarea
                aria-label="سبب النقل"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: انتقال الأسرة إلى حي آخر"
              />
            </Field>
            <div className="flex gap-2">
              <Button
                disabled={
                  create.isPending ||
                  !school ||
                  !effective ||
                  reason.trim().length < 3 ||
                  !info?.["has_active_enrollment"]
                }
                onClick={() => create.mutate()}
              >
                إرسال طلب النقل
              </Button>
              <Button variant="outline" onClick={onClose}>
                إلغاء
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function InternalTransfers({
  orgId,
  sp,
  go,
}: {
  orgId: string;
  sp: AdSearch;
  go: (s: AdSearch) => void;
}) {
  const direction = sp.dir === "incoming" ? "incoming" : "outgoing";
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ["ad-transfers", orgId, direction, status, q, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_transfer_list", {
        _org: orgId,
        _direction: direction,
        _status: status || null,
        _q: q || null,
        _limit: 25,
        _offset: (page - 1) * 25,
      });
      if (error) throw error;
      return data as { total: number; rows: Row[] };
    },
  });
  const changeDirection = (dir: "outgoing" | "incoming") => {
    setPage(1);
    go({ tab: "transfers", dir });
  };
  return (
    <div className="space-y-4">
      <div
        className="flex flex-wrap gap-2 border-b border-border pb-3"
        role="tablist"
        aria-label="اتجاه طلبات النقل"
      >
        <Button
          role="tab"
          aria-selected={direction === "outgoing"}
          variant={direction === "outgoing" ? "default" : "outline"}
          className="min-h-10 flex-1 sm:flex-none"
          onClick={() => changeDirection("outgoing")}
        >
          <ArrowUpRight className="size-4" />
          الطلبات الصادرة
        </Button>
        <Button
          role="tab"
          aria-selected={direction === "incoming"}
          variant={direction === "incoming" ? "default" : "outline"}
          className="min-h-10 flex-1 sm:flex-none"
          onClick={() => changeDirection("incoming")}
        >
          <ArrowDownLeft className="size-4" />
          الطلبات الواردة
        </Button>
      </div>
      <Toolbar>
        <SearchBox
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder="ابحث باسم الطالب أو رقم الطلب"
        />
        <Field label="الحالة">
          <select
            aria-label="حالة طلب النقل"
            className={selectCls("w-48", true)}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">الكل</option>
            {Object.entries(STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
      </Toolbar>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.rows.length ? (
        <EmptyState
          title={direction === "outgoing" ? "لا توجد طلبات نقل صادرة" : "لا توجد طلبات نقل واردة"}
        />
      ) : (
        <TableCard caption={`${list.data.total} طلب`}>
          <table className="w-full text-sm">
            <thead>
              <tr>
                {[
                  "رقم الطلب",
                  "الطالب",
                  "المدرسة المرسلة",
                  "المدرسة المستقبلة",
                  "تاريخ السريان",
                  "الحالة",
                ].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.data.rows.map((r) => (
                <tr
                  key={r["id"]}
                  className={TRC}
                  onClick={() => go({ tab: "transfers", dir: direction, tr: r["id"] })}
                >
                  <td className={TD}>
                    <bdi dir="ltr">{r["ref"]}</bdi>
                  </td>
                  <td className={TD + " font-semibold"}>{r["student_name"]}</td>
                  <td className={TD}>{r["from_school_name"]}</td>
                  <td className={TD}>{r["to_school_name"]}</td>
                  <td className={TD}>
                    <bdi dir="ltr">{r["effective_date"]}</bdi>
                  </td>
                  <td className={TD}>
                    <StatusPill status={r["status"]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} total={list.data.total} size={25} setPage={setPage} />
        </TableCard>
      )}
    </div>
  );
}

export function InternalTransferDetail({
  id,
  direction,
  back,
}: {
  id: string;
  direction: "outgoing" | "incoming";
  back: () => void;
}) {
  const qc = useQueryClient();
  const [grade, setGrade] = useState("");
  const [section, setSection] = useState("");
  const [note, setNote] = useState("");
  useEffect(() => {
    setGrade("");
    setSection("");
    setNote("");
  }, [id]);
  const q = useQuery({
    queryKey: ["ad-transfer", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("ad_transfer_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const act = useMutation({
    mutationFn: async ({ action, p }: { action: string; p: Row }) => {
      const { data, error } = await db.rpc("ad_transfer_act", {
        _id: id,
        _rev: q.data!["transfer"]["rev"],
        _action: action,
        _p: p,
        _key: crypto.randomUUID(),
      });
      if (error) throw error;
      return data as Row;
    },
    onSuccess: (data) => {
      qc.setQueryData(["ad-transfer", id], data);
      void qc.invalidateQueries({ queryKey: ["ad-transfers"] });
      void qc.invalidateQueries({ queryKey: ["students"] });
      toast.success("تم حفظ إجراء النقل");
    },
    onError: (e) => {
      toast.error(arabicError(e));
      void q.refetch();
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={back} />;
  const t = q.data!["transfer"] as Row;
  const caps = q.data!["caps"] as Row;
  const options = q.data!["options"] as Row | null;
  const grades = (options?.["grades"] ?? []) as Row[];
  const sections = (grades.find((g) => g["id"] === grade)?.["sections"] ?? []) as Row[];
  const events = (q.data!["events"] ?? []) as Row[];
  const reasoned = async (action: "reject" | "cancel") => {
    const reason = await askText(
      action === "reject" ? "سبب رفض طلب النقل" : "سبب إلغاء طلب النقل",
      { required: true },
    );
    if (reason) act.mutate({ action, p: { reason } });
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 border-b border-border pb-4">
        <Button variant="ghost" size="sm" onClick={back}>
          رجوع إلى {direction === "outgoing" ? "الصادرة" : "الواردة"}
        </Button>
        <h2 className="text-lg font-bold">{t["student_name"]}</h2>
        <bdi dir="ltr" className="text-sm text-muted-foreground">
          {t["ref"]}
        </bdi>
        <StatusPill status={t["status"]} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="بيانات النقل" className="lg:col-span-2">
          <dl className="grid gap-x-4 gap-y-3 text-sm sm:grid-cols-2">
            {[
              [
                "معرّف الطالب",
                <bdi dir="ltr" key="id">
                  {t["student_id"]}
                </bdi>,
              ],
              ["المدرسة المرسلة", t["from_school_name"]],
              ["المدرسة المستقبلة", t["to_school_name"]],
              [
                "تاريخ السريان",
                <bdi dir="ltr" key="date">
                  {t["effective_date"]}
                </bdi>,
              ],
              ["القيد الحالي", `${t["from_grade_name"] ?? "—"} / ${t["from_section_name"] ?? "—"}`],
              ["العام المستقبل", t["to_year_name"] ? formatAcademicYear(t["to_year_name"]) : "—"],
              ["الصف المستقبل", t["to_grade_name"] ?? "—"],
              ["الشعبة المستقبلة", t["to_section_name"] ?? "—"],
              ["مقدم الطلب", t["requested_by_name"] ?? "—"],
              ["صاحب القرار", t["decided_by_name"] ?? "—"],
            ].map(([label, value], i) => (
              <div key={i} className="flex gap-2">
                <dt className="w-28 shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 rounded-lg bg-muted/50 p-3 text-sm">
            <b>سبب النقل:</b> {t["reason"]}
          </p>
          {t["decision_note"] && (
            <p className="mt-2 text-sm">
              <b>ملاحظة القرار:</b> {t["decision_note"]}
            </p>
          )}
          {t["status"] === "completed" && (
            <p className="mt-3 rounded-lg bg-success/10 p-3 text-sm text-success">
              تم نقل الطالب بالمعرّف نفسه، وأصبح غير موجود في المدرسة القديمة وموجودًا في المدرسة
              الجديدة.
            </p>
          )}
        </Panel>
        <Panel title="إجراءات الطلب">
          <div className="space-y-3">
            {caps["accept"] && options && (
              <>
                <Field label="العام الدراسي">
                  <Input disabled value={formatAcademicYear(options["year"]?.["name"])} />
                </Field>
                <Field label="الصف">
                  <select
                    aria-label="الصف المستقبل"
                    className={selectCls()}
                    value={grade}
                    onChange={(e) => {
                      setGrade(e.target.value);
                      setSection("");
                    }}
                  >
                    <option value="">اختر الصف</option>
                    {grades.map((g) => (
                      <option key={g["id"]} value={g["id"]}>
                        {g["name"]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="الشعبة">
                  <select
                    aria-label="الشعبة المستقبلة"
                    className={selectCls()}
                    disabled={!grade}
                    value={section}
                    onChange={(e) => setSection(e.target.value)}
                  >
                    <option value="">{grade ? "اختر الشعبة" : "اختر الصف أولًا"}</option>
                    {sections.map((s) => (
                      <option key={s["id"]} value={s["id"]}>
                        {s["name"]}
                        {s["capacity"] != null ? ` (${s["count"]}/${s["capacity"]})` : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="ملاحظة القبول">
                  <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
                <Button
                  className="w-full"
                  disabled={!section || act.isPending}
                  onClick={() => act.mutate({ action: "accept", p: { section, note } })}
                >
                  <Check className="size-4" />
                  قبول النقل وتسكين الطالب
                </Button>
              </>
            )}
            {caps["reject"] && (
              <Button
                className="w-full"
                variant="outline"
                disabled={act.isPending}
                onClick={() => void reasoned("reject")}
              >
                <X className="size-4" />
                رفض الطلب
              </Button>
            )}
            {caps["cancel"] && (
              <Button
                className="w-full"
                variant="outline"
                disabled={act.isPending}
                onClick={() => void reasoned("cancel")}
              >
                إلغاء طلب النقل
              </Button>
            )}
            {!caps["accept"] && !caps["reject"] && !caps["cancel"] && (
              <p className="text-sm text-muted-foreground">
                لا يوجد إجراء متاح لهذا الدور في الحالة الحالية.
              </p>
            )}
          </div>
        </Panel>
      </div>
      <Panel title="سجل الطلب" count={events.length}>
        <ol className="space-y-3 text-sm">
          {events.map((e) => (
            <li key={e["id"]} className="border-s-2 border-primary/30 ps-3">
              <div className="flex flex-wrap gap-2">
                <b>{EVENTS[e["action"]] ?? e["action"]}</b>
                <span className="text-xs text-muted-foreground">
                  {e["actor"] ?? "النظام"} · {fmt(e["at"])}
                </span>
              </div>
              {e["body"] && <p className="text-muted-foreground">{e["body"]}</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
