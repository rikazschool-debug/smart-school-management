import { WafeqSection as Card, WafeqActions, WafeqDetailPanel, WafeqRecords } from "./wafeq-ui";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useState } from "react";
import { toast } from "sonner";
import { arabicError } from "@/lib/session";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SELECT } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import {
  executeWafeqStudentContact,
  syncWafeqStudentReferences,
  getWafeqPhase2Readiness,
  getWafeqRegisteredSuppliers,
  lookupWafeqRegisteredSupplier,
  simulateWafeqStudentContact,
  readWafeqPhase2Simulation,
  getWafeqPhase2Suppliers,
  getWafeqPhase2Catalog,
  getWafeqPhase2Students,
  lookupWafeqStudent,
  saveWafeqStudentReference,
  simulateWafeqPhase2,
  simulateWafeqSupplier,
} from "@/lib/wafeq-phase2.functions";
import {
  p2Rows,
  p2Row,
  studentMissing,
  studentContactMissing,
  STUDENT_REQUIRED,
  type P2Row,
} from "@/lib/wafeq-phase2";
import { wafeqSearch } from "@/lib/wafeq-model";
import { WafeqMatchingReadinessValues } from "./wafeq-matching-readiness";
type Scope = { orgId: string; connectionId: string };
function usePhase2Filters() {
  const search = useSearch({ strict: false }),
    navigate = useNavigate(),
    filters = wafeqSearch(search as Record<string, unknown>);
  const update = (values: Record<string, string>) =>
    void navigate({
      to: search.v === "wafeq" ? "/app/finance" : "/app/integrations",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...values,
      })) as never,
      replace: true,
    });
  return { filters, update };
}
export function WafeqPhase2Contacts({
  orgId,
  connectionId,
  onDirty,
}: Scope & { onDirty: (v: boolean) => void }) {
  const executeContact = useServerFn(executeWafeqStudentContact),
    syncRefs = useServerFn(syncWafeqStudentReferences),
    readinessFn = useServerFn(getWafeqPhase2Readiness);
  const simulateContact = useServerFn(simulateWafeqStudentContact),
    readSimulation = useServerFn(readWafeqPhase2Simulation);
  const catalogFn = useServerFn(getWafeqPhase2Catalog),
    rosterFn = useServerFn(getWafeqPhase2Students),
    lookup = useServerFn(lookupWafeqStudent),
    save = useServerFn(saveWafeqStudentReference),
    supplierFn = useServerFn(simulateWafeqSupplier);
  const [supplier, setSupplier] = useState("");
  const cache = useQueryClient(),
    base = { orgId, connectionId };
  const { filters, update } = usePhase2Filters();
  const q = filters.wf_q ?? "",
    offset = Math.max(0, Math.min(1000000, Number(filters.wf_offset) || 0));
  const setOffset = (value: number) => update({ wf_offset: String(value) });
  const [preview, setPreview] = useState(false);
  const [showStudents, setShowStudents] = useState(true);
  const [draft, setDraft] = useState<{
    student: P2Row;
    number: string;
    address: string;
  }>();
  const catalog = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-catalog"],
    queryFn: async () => p2Row(JSON.parse(await catalogFn({ data: base }))),
    retry: false,
  });
  const roster = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-roster", q, offset, preview],
    enabled: showStudents || preview,
    queryFn: async () =>
      p2Row(JSON.parse(await rosterFn({ data: { ...base, q, offset, preview } }))),
    retry: false,
  });
  const readiness = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-readiness"],
    queryFn: async () => p2Row(await readinessFn({ data: base })),
    retry: false,
  });
  const action = useMutation({
    mutationFn: (work: () => Promise<unknown>) => work(),
    onError: (e) =>
      toast.error(arabicError(e), {
        description: "تحقق من صلاحية الاتصال وبيانات المطابقة قبل المحاولة مجددًا.",
        duration: 5000,
        closeButton: true,
      }),
    onSuccess: () =>
      void cache.invalidateQueries({
        queryKey: ["wafeq", orgId, connectionId],
      }),
  });
  const run = (work: () => Promise<unknown>) => action.mutate(work);
  const ready = catalog.data?.["studentFieldReady"] === true;
  const rows = p2Rows(roster.data?.["students"])
    .filter((s) => !filters.wf_school || s["school_id"] === filters.wf_school)
    .filter((s) =>
      filters.wf_filter === "match:address"
        ? !String(s["address"] ?? "").trim()
        : !filters.wf_filter?.startsWith("match:") ||
          (p2Row(s["match"])["category"] ?? p2Row(s["match"])["state"]) ===
            filters.wf_filter.slice(6),
    );
  return (
    <div className="space-y-4">
      <Card title="الطلاب والعملاء" defaultOpen>
        {filters.wf_school && (
          <p className="text-xs text-muted-foreground">
            تصفية المدرسة تخص الصفحة الحالية من قائمة الطلاب؛ البحث والترقيم من المصدر الحالي.
          </p>
        )}
        {readiness.isError ? (
          <ErrorState message="تعذر التحقق من عدد الطلاب الجاهزين" />
        ) : (
          readiness.data && <WafeqMatchingReadinessValues data={readiness.data} />
        )}

        <p className="text-xs text-muted-foreground">
          المطابقة برقم C-Smart أو هوية الطالب الموثقة؛ المعاينة لا تنشئ عميلًا ولا تحفظ ربطًا. حفظ
          الربط داخل ركاز مختلف عن إنشاء جهة اتصال في وافق؛ كل إجراء يحتاج تأكيده المستقل.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={action.isPending || !!draft || roster.isFetching}
            onClick={() => {
              setPreview(true);
              if (preview) void roster.refetch();
            }}
          >
            معاينة المطابقة
          </Button>
          <Button
            variant="outline"
            disabled={!!draft}
            onClick={() => setShowStudents(!showStudents)}
          >
            {showStudents ? "إخفاء الطلاب" : "عرض الطلاب"}
          </Button>
        </div>
        {preview && roster.data && (
          <p role="status" className="text-sm">
            اكتملت معاينة {String(roster.data["total"] ?? 0)} طالبًا؛ لم يُحفظ أي ربط.
          </p>
        )}
        {showStudents && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                aria-label="بحث طلاب المطابقة"
                placeholder="بحث بالاسم أو هوية الطالب أو رقم C-Smart"
                value={q}
                disabled={!!draft}
                onChange={(e) => update({ wf_q: e.target.value, wf_offset: "" })}
              />
              <select
                className={SELECT}
                aria-label="تصنيف مطابقة الطلاب"
                disabled={!!draft}
                value={filters.wf_filter?.startsWith("match:") ? filters.wf_filter : ""}
                onChange={(e) => {
                  setPreview(true);
                  update({ wf_filter: e.target.value, wf_offset: "" });
                }}
              >
                <option value="">كل التصنيفات في الصفحة</option>
                <option value="match:linked">مرتبط مسبقًا</option>
                <option value="match:ready">مطابق وجاهز للربط</option>
                <option value="match:missing">غير موجود في وافق</option>
                <option value="match:conflict">بيانات متعارضة</option>
                <option value="match:review">يحتاج مراجعة</option>
                <option value="match:address">ناقص عنوان في الصفحة</option>
              </select>
            </div>
            {roster.isPending ? (
              <LoadingState />
            ) : roster.isError ? (
              <ErrorState message="تعذر قراءة الطلاب أو إكمال مطابقتهم؛ لا تعني النتيجة عدم وجودهم في وافق" />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[800px] text-sm">
                    <thead>
                      <tr>
                        {[
                          "الطالب",
                          "رقم الطالب",
                          "المدرسة",
                          "حالة المطابقة والبيانات",
                          "الإجراء",
                        ].map((l) => (
                          <th key={l} className="p-3 text-start">
                            {l}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((s) => {
                        const match = p2Row(s["match"]),
                          missing = studentMissing(s),
                          contactMissing = studentContactMissing(s);
                        return (
                          <tr key={String(s["id"])} className="border-t">
                            <td className="p-3">{String(s["name"])}</td>
                            <td className="p-3">
                              <bdi>{String(s["student_number"] || "غير محدد")}</bdi>
                            </td>
                            <td className="p-3">
                              {String(s["school"])}
                              {p2Rows(s["guardians"]).map((g, n) => (
                                <p key={n} className="text-xs text-muted-foreground">
                                  ولي الأمر: {String(g["name"])} · {String(g["phone"])}
                                </p>
                              ))}
                            </td>
                            <td className="p-3">
                              {missing.length
                                ? `بانتظار استكمال البيانات: ${missing.join("، ")}`
                                : String(match["reason"] || "لم تُنفذ المعاينة")}
                            </td>
                            <td className="p-3">
                              <WafeqActions>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={
                                    !!draft ||
                                    action.isPending ||
                                    !ready ||
                                    contactMissing.length > 0
                                  }
                                  onClick={() =>
                                    run(async () => {
                                      const result = await lookup({
                                        data: {
                                          ...base,
                                          studentId: String(s["id"]),
                                          save: false,
                                        },
                                      });
                                      toast.info(result.reason, {
                                        duration: 5000,
                                        closeButton: true,
                                      });
                                      return null;
                                    })
                                  }
                                >
                                  فحص المطابقة
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={
                                    !!draft ||
                                    action.isPending ||
                                    !ready ||
                                    !["ready", "linked"].includes(String(match["state"]))
                                  }
                                  onClick={() =>
                                    run(async () => {
                                      if (
                                        !(await ask(
                                          "حفظ الربط المتحقق محليًا دون تعديل بيانات وافق؟",
                                        ))
                                      )
                                        return null;
                                      const result = await lookup({
                                        data: {
                                          ...base,
                                          studentId: String(s["id"]),
                                          save: true,
                                        },
                                      });
                                      toast.success(result.reason, {
                                        duration: 5000,
                                        closeButton: true,
                                      });
                                      return null;
                                    })
                                  }
                                >
                                  حفظ الربط المتحقق
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={
                                    !!draft ||
                                    action.isPending ||
                                    !ready ||
                                    contactMissing.length > 0 ||
                                    s["referenceConflict"] === true
                                  }
                                  onClick={() =>
                                    run(async () => {
                                      if (
                                        !(await ask(
                                          "إنشاء أو استكمال عميل هذا الطالب فعليًا في وافق بعد فحص الهوية والتفرد والصلاحية؟ لا تُنشأ مستندات مالية.",
                                        ))
                                      )
                                        return null;
                                      const result = await executeContact({
                                        data: {
                                          ...base,
                                          studentId: String(s["id"]),
                                          confirmed: true,
                                        },
                                      });
                                      toast.success(result.reason, {
                                        duration: 5000,
                                        closeButton: true,
                                      });
                                      return null;
                                    })
                                  }
                                >
                                  إنشاء أو استكمال العميل فعليًا
                                </Button>
                                <WafeqDetailPanel title="خيارات متقدمة">
                                  <div className="grid gap-2">
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!!draft || action.isPending}
                                      onClick={() => {
                                        setDraft({
                                          student: s,
                                          number: String(s["student_number"] ?? ""),
                                          address: String(s["address"] ?? ""),
                                        });
                                        onDirty(true);
                                      }}
                                    >
                                      تعديل المرجع
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={
                                        !!draft ||
                                        action.isPending ||
                                        !ready ||
                                        contactMissing.length > 0
                                      }
                                      onClick={() =>
                                        run(async () => {
                                          if (
                                            !(await ask(
                                              "محاكاة إنشاء العميل أو استكمال مرجعيه اعتمادًا على سجل الطالب، دون تعديل وافق أو حفظ ربط حقيقي؟",
                                            ))
                                          )
                                            return null;
                                          const r = p2Row(
                                            JSON.parse(
                                              await simulateContact({
                                                data: {
                                                  ...base,
                                                  studentId: String(s["id"]),
                                                },
                                              }),
                                            ),
                                          );
                                          toast.info(
                                            r["replayed"]
                                              ? "استُرجعت المحاكاة المحفوظة نفسها؛ لم يُنشأ عميل في وافق"
                                              : "اكتملت المحاكاة المعزولة؛ لا تُعد ربطًا أو إنشاءً فعليًا في وافق",
                                            {
                                              duration: 5000,
                                              closeButton: true,
                                            },
                                          );
                                          return null;
                                        })
                                      }
                                    >
                                      محاكاة إنشاء أو استكمال العميل
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={!!draft || action.isPending}
                                      onClick={() =>
                                        run(async () => {
                                          const results = [];
                                          for (const operation of [
                                            "student.create",
                                            "student.repair",
                                          ] as const) {
                                            const value = JSON.parse(
                                              await readSimulation({
                                                data: {
                                                  ...base,
                                                  studentId: String(s["id"]),
                                                  sourceId: String(s["id"]),
                                                  operation,
                                                },
                                              }),
                                            );
                                            if (value) results.push(value);
                                          }
                                          toast.info(
                                            results.length
                                              ? "استُرجعت نتيجة محاكاة محفوظة؛ لم يُحفظ ربط حقيقي"
                                              : "لا توجد محاكاة محفوظة لهذا الطالب",
                                            {
                                              duration: 5000,
                                              closeButton: true,
                                            },
                                          );
                                          return null;
                                        })
                                      }
                                    >
                                      استرجاع محاكاة العميل
                                    </Button>
                                  </div>
                                </WafeqDetailPanel>
                              </WafeqActions>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {!rows.length && <EmptyState title="لا توجد سجلات مطابقة" />}
                <div className="mt-3 flex items-center gap-3">
                  <Button
                    variant="outline"
                    disabled={!offset || !!draft}
                    onClick={() => setOffset(Math.max(0, offset - 50))}
                  >
                    السابق
                  </Button>
                  <span>{String(roster.data?.["total"] ?? 0)} طالبًا</span>
                  <Button
                    variant="outline"
                    disabled={offset + 50 >= Number(roster.data?.["total"]) || !!draft}
                    onClick={() => setOffset(offset + 50)}
                  >
                    التالي
                  </Button>
                </div>
              </>
            )}
          </>
        )}
        {draft && (
          <Dialog
            open
            onOpenChange={async (o) => {
              if (!o && !action.isPending && (await ask("إغلاق المرجع دون حفظ التغييرات؟"))) {
                setDraft(undefined);
                onDirty(false);
              }
            }}
          >
            <DialogContent dir="rtl" className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>تعديل المرجع</DialogTitle>
                <DialogDescription>رقم الطالب ثابت؛ تعديل العنوان فقط.</DialogDescription>
              </DialogHeader>
              <form
                className="mt-3 grid gap-3 rounded-lg border p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(async () => {
                    if (
                      !(await ask(
                        "حفظ عنوان المرجع المحاسبي مع رقم C-Smart الثابت؟ لا تُعدل بيانات وافق.",
                      ))
                    )
                      return null;
                    await save({
                      data: {
                        ...base,
                        studentId: String(draft.student["id"]),
                        number: draft.number,
                        address: draft.address,
                      },
                    });
                    setDraft(undefined);
                    onDirty(false);
                    toast.success("حُفظ المرجع محليًا؛ لم يُنشأ عميل في وافق", {
                      duration: 5000,
                      closeButton: true,
                    });
                    return null;
                  });
                }}
              >
                <strong>{String(draft.student["name"])}</strong>
                <label className="grid gap-1">
                  رقم الطالب النصي
                  <Input
                    dir="ltr"
                    required
                    pattern="[A-Za-z0-9-]{1,40}"
                    disabled
                    value={draft.number}
                    onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                  />
                </label>
                <label className="grid gap-1">
                  عنوان الطالب
                  <Input
                    value={draft.address}
                    disabled={action.isPending}
                    maxLength={1000}
                    onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                  />
                </label>
                <div className="flex gap-2">
                  <Button disabled={action.isPending}>حفظ التغييرات</Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() => {
                      setDraft(undefined);
                      onDirty(false);
                    }}
                  >
                    إلغاء
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </Card>
      <Card title="الموردون">
        <WafeqPhase2Suppliers orgId={orgId} connectionId={connectionId} />
        <WafeqRegisteredSuppliers orgId={orgId} connectionId={connectionId} />
      </Card>
      <Card title="خيارات متقدمة — المراجع والمحاكاة">
        {" "}
        <section>
          <h3 className="font-bold">ضوابط المرجع الأساسي</h3>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <dt>الحقل المرجعي في ركاز</dt>
            <dd>رقم الطالب الداخلي — نص ثابت يحتفظ بالأصفار</dd>
            <dt>المرجع في وافق</dt>
            <dd>معرّف الفوترة code والمرجع الخارجي وحقل «رقم الطالب»</dd>
            <dt>المطابقة الأولية القديمة</dt>
            <dd>هوية الطالب أو إقامته فقط</dd>
            <dt>منع التكرار</dt>
            <dd>مفعّل؛ لا إعادة ترقيم تلقائية أو إعادة استخدام</dd>
          </dl>
          <p className="mt-3 text-sm" role="status">
            {catalog.isPending
              ? "جارٍ التحقق من حقل رقم الطالب"
              : catalog.isError
                ? "تعذر قراءة إعدادات الحقل؛ لا يمكن إثبات الجاهزية"
                : String(catalog.data?.["studentFieldReason"])}
          </p>
          {!catalog.isPending && !catalog.isError && (
            <>
              <p className="mt-2 text-sm" role="status">
                {String(catalog.data?.["termFieldReason"] ?? "لم يُتحقق من حقل الفصل الدراسي")}
              </p>
              <p className="mt-2 text-sm" role="status">
                {String(
                  catalog.data?.["academicYearFieldReason"] ?? "لم يُتحقق من حقل العام الدراسي",
                )}
              </p>
            </>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            رقم C-Smart هو المرجع المعتمد؛ يُحفظ تلقائيًا كما هو بعد التحقق من تفرده وثباته، مع
            الحفاظ على الأصفار الأولى. الطالب الجديد يدخل طابور المطابقة أو الإنشاء التلقائي في
            اتصال الاختبار المصرح به، ولا تُعاد كتابة غير محسومة تلقائيًا. العنوان اختياري ولا يمنع
            جهة الاتصال أو الفاتورة؛ لا تُنشأ أرقام أو عناوين بديلة. بيانات أولياء الأمور تبقى
            مستقلة.
          </p>
        </section>
        <Button
          variant="outline"
          disabled={action.isPending || !!draft}
          onClick={() =>
            run(async () => {
              if (
                !(await ask(
                  "تثبيت أرقام C-Smart الحالية كمرجع ثابت بعد فحص التفرد، دون تغيير أي رقم أو إرسال إلى وافق؟",
                ))
              )
                return null;
              const r = p2Row(await syncRefs({ data: base }));
              toast.success(
                `مراجع مثبتة: ${String(r["saved"])}؛ بلا رقم: ${String(r["missing"])}؛ تعارضات: ${String(r["conflicts"])}`,
                { duration: 5000, closeButton: true },
              );
              return null;
            })
          }
        >
          تثبيت المراجع من C-Smart
        </Button>{" "}
        <section>
          <h3 className="font-bold">مطابقة حقول جهة الاتصال والفاتورة</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {["حقل ركاز", "حقل وافق أو موضع الاحتفاظ", "النوع", "الإلزام"].map((l) => (
                    <th key={l} className="p-3 text-start">
                      {l}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Object.entries(STUDENT_REQUIRED).map(([key, label]) => (
                  <tr key={key} className="border-t">
                    <td className="p-3">{label}</td>
                    <td className="p-3">
                      {key === "student_number"
                        ? "معرّف الفوترة code + المرجع الخارجي + حقل رقم الطالب"
                        : key.startsWith("guardian")
                          ? "في ركاز؛ وحقول المبيعات المخصصة عند دعمها"
                          : key === "national_id"
                            ? "تعريف الهوية — ليس التسجيل الضريبي"
                            : label}
                    </td>
                    <td className="p-3">نص</td>
                    <td className="p-3">
                      {key === "address"
                        ? "اختياري؛ غير مطلوب رسميًا لإنشاء الفاتورة"
                        : "إلزامي قبل الإرسال"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            المورد مستقل؛ لا تُفرض عليه بيانات الطلاب أو أولياء الأمور.
          </p>
        </section>
        <section>
          <h3 className="font-bold">محاكاة المورد</h3>
          <form
            data-wafeq-filters
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                if (!(await ask("محاكاة إنشاء مورد دون إرسال أي بيانات إلى وافق؟"))) return null;
                const r = await supplierFn({
                  data: { ...base, name: supplier },
                });
                toast.info(
                  r.outcome === "succeeded"
                    ? r.replayed
                      ? "استُرجعت محاكاة المورد المحفوظة؛ لم يُنشأ مورد فعلي"
                      : "نجحت محاكاة المورد وحُفظت نتيجتها؛ لم يُنشأ مورد فعلي في وافق"
                    : "لم تنجح محاكاة المورد",
                  { duration: 5000, closeButton: true },
                );
                return null;
              });
            }}
          >
            <label className="grid gap-1">
              اسم المورد
              <Input
                required
                maxLength={200}
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
              />
            </label>
            <Button disabled={!supplier.trim() || action.isPending || !!draft}>
              محاكاة إنشاء مورد
            </Button>
          </form>
        </section>
      </Card>
    </div>
  );
}
export function WafeqPhase2Items({ orgId, connectionId }: Scope) {
  const get = useServerFn(getWafeqPhase2Catalog),
    simulate = useServerFn(simulateWafeqPhase2),
    { filters, update } = usePhase2Filters();
  const q = filters.wf_q ?? "",
    filter = ["verified", "missing", "conflict"].includes(filters.wf_operation ?? "")
      ? filters.wf_operation!
      : "all";
  const setQ = (value: string) => update({ wf_q: value }),
    setFilter = (value: string) => update({ wf_operation: value === "all" ? "" : value });
  const simulation = useMutation({
    mutationFn: () => simulate({ data: { orgId, connectionId } }),
  });
  const query = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-catalog"],
    queryFn: async () => p2Row(JSON.parse(await get({ data: { orgId, connectionId } }))),
    retry: false,
  });
  const additional = p2Rows(query.data?.["additionalItems"]);
  const unmapped = p2Rows(query.data?.["unmappedItems"]);
  const items = p2Rows(query.data?.["items"]),
    shown = items.filter(
      (i) =>
        (!q || `${i["sku"]} ${i["name_ar"]}`.includes(q)) &&
        (filter === "all" || i["state"] === filter),
    );
  return (
    <Card title="خريطة الأصناف المعتمدة">
      <p className="mb-3 text-sm">
        الأسعار من إعدادات ركاز، والأصناف من وافق للقراءة فقط. لا يعتمد تشابه الأسماء؛ أي اختلاف في
        معرّف الخريطة أو الرمز يمنع استخدام الصنف.
      </p>
      <WafeqDetailPanel title="خيارات متقدمة — المحاكاة">
        <Button
          variant="outline"
          disabled={simulation.isPending}
          onClick={() => simulation.mutate()}
        >
          اختبار محاكاة المرحلة الثانية
        </Button>
        {simulation.isError && <ErrorState message="تعذر تشغيل المحاكاة المعزولة" />}
        {simulation.data && (
          <div className="my-3 rounded-lg border p-3 text-sm">
            <p>محاكاة فقط — ليست تحققًا حيًا من وافق. لم تُرسل مستندات مالية.</p>
            {simulation.data.results.map((r) => (
              <p key={r.name}>
                {r.name}: {r.passed ? "نجح في المحاكاة" : "غير متحقق"}
              </p>
            ))}
          </div>
        )}
      </WafeqDetailPanel>
      <div className="my-3 grid gap-2 sm:grid-cols-2">
        <Input aria-label="بحث خريطة الأصناف" value={q} onChange={(e) => setQ(e.target.value)} />
        <select
          className={SELECT}
          aria-label="حالة خريطة الأصناف"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">الكل</option>
          <option value="verified">متحقق</option>
          <option value="missing">ناقص</option>
          <option value="conflict">متعارض</option>
        </select>
      </div>
      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message="تعذر التحقق من أصناف وافق" />
      ) : (
        <>
          <p>
            {items.filter((i) => i["state"] === "verified").length +
              additional.filter((i) => i["state"] === "present").length}{" "}
            / 66 صنفًا متحققًا
          </p>
          {additional.length > 0 && (
            <section
              className="my-3 rounded-lg border p-3 text-sm"
              aria-label="الأصناف الإضافية في Items.xlsx"
            >
              <h3 className="font-semibold">أربعة أصناف إضافية في ملف Items(3).xlsx</h3>
              <p>
                صنفا الدورتين متحققان بالحساب والضريبة؛ لا يُربطان إلا بمصدر رسوم فعلي في ركاز،
                وصنفا النقل البعيد يبقيان معطّلين.
              </p>
              <ul className="mt-2 space-y-2">
                {additional.map((i) => (
                  <li key={String(i["sku"])}>
                    <bdi>{String(i["sku"])}</bdi> — {String(i["name_ar"])} —{" "}
                    {i["active"] === true ? "مفعّل في الملف" : "معطّل في الملف"} —{" "}
                    {i["state"] === "missing"
                      ? "غير موجود في وافق"
                      : i["state"] === "conflict"
                        ? "يحتاج مراجعة"
                        : "موجود؛ غير معتمد للاستخدام"}{" "}
                    — {String(i["reason"] ?? "")}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {unmapped.length > 0 && (
            <section
              className="my-3 rounded-lg border p-3 text-sm"
              aria-label="أصناف خارج ملف Items(3)"
            >
              <h3 className="font-semibold">أصناف موجودة في وافق وخارج Items(3).xlsx</h3>
              <ul className="mt-2 space-y-2">
                {unmapped.map((i) => (
                  <li key={String(i["id"])}>
                    <bdi>{String(i["sku"] || "بلا SKU")}</bdi> — {String(i["name"] || "بلا اسم")} —{" "}
                    {String(i["reason"])}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <WafeqRecords label="عرض الأصناف">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {["الفرع", "الصنف", "رمز الصنف", "حالة الربط"].map((l) => (
                      <th key={l} className="p-3 text-start">
                        {l}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((i) => (
                    <tr key={String(i["sku"])} className="border-t">
                      <td className="p-3">
                        <bdi>{String(i["branch_code"])}</bdi>
                      </td>
                      <td className="p-3">{String(i["name_ar"])}</td>
                      <td className="p-3">
                        <bdi>{String(i["sku"])}</bdi>
                      </td>
                      <td className="p-3">
                        {i["state"] === "verified"
                          ? "متحقق"
                          : i["state"] === "conflict"
                            ? "متعارض — يحتاج مراجعة"
                            : "غير موجود في المنشأة المتصلة"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </WafeqRecords>
        </>
      )}
    </Card>
  );
}
function WafeqPhase2Suppliers({ orgId, connectionId }: Scope) {
  const get = useServerFn(getWafeqPhase2Suppliers),
    [q, setQ] = useState(""),
    [search, setSearch] = useState(""),
    [started, setStarted] = useState(false);
  const query = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-suppliers", search],
    queryFn: async () => p2Row(JSON.parse(await get({ data: { orgId, connectionId, q: search } }))),
    enabled: started,
    retry: false,
  });
  return (
    <section className="space-y-3">
      <h3 className="font-bold">بحث في وافق</h3>
      <p className="mb-2 text-sm">
        البحث للقراءة فقط؛ المورد مستقل عن الطلاب والمطابقة بمرجعه المسجل.
      </p>
      <form
        data-wafeq-filters
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q);
          setStarted(true);
          if (q === search && started) void query.refetch();
        }}
      >
        <Input
          aria-label="بحث موردي وافق"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
          placeholder="الاسم أو الرمز أو المرجع الخارجي"
        />
        <Button disabled={query.isFetching}>قراءة الموردين</Button>
      </form>
      {started &&
        (query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message="تعذر قراءة الموردين؛ تحقق من تصريح القراءة. لا تعني النتيجة عدم وجودهم." />
        ) : (
          <>
            <p className="my-2">{String(query.data?.["total"] ?? 0)} موردًا؛ تعرض أول 50 نتيجة</p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {["المورد", "الرمز", "المرجع الخارجي", "العنوان"].map((label) => (
                      <th className="p-2 text-start" key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p2Rows(query.data?.["suppliers"]).map((s) => (
                    <tr className="border-t" key={String(s["id"])}>
                      {["name", "code", "external_id", "address"].map((k) => (
                        <td className="p-2" key={k}>
                          {String(s[k] || "غير متاح")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ))}
    </section>
  );
}

function WafeqRegisteredSuppliers({ orgId, connectionId }: Scope) {
  const get = useServerFn(getWafeqRegisteredSuppliers),
    lookup = useServerFn(lookupWafeqRegisteredSupplier),
    cache = useQueryClient();
  const [started, setStarted] = useState(false);
  const registry = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "registered-suppliers"],
    enabled: started,
    retry: false,
    queryFn: async () => p2Row(JSON.parse(await get({ data: { orgId, connectionId } }))),
  });
  const action = useMutation({
    mutationFn: async (input: {
      supplierId: string;
      action: "preview" | "link" | "simulate" | "create";
    }) => p2Row(JSON.parse(await lookup({ data: { orgId, connectionId, ...input } }))),
    onError: (e) =>
      toast.error(arabicError(e), {
        description: "راجع صلاحية الاتصال وسجل المورد؛ لم يُعد إرسال أي عملية تلقائيًا.",
        duration: 5000,
        closeButton: true,
      }),
    onSuccess: (r, input) => {
      const message = String(
          r["reason"] ?? (r["replayed"] ? "استُرجعت المحاكاة المحفوظة" : "اكتملت العملية"),
        ),
        contact =
          typeof r["contactId"] === "string"
            ? `معرف جهة المورد في وافق: ${r["contactId"]}`
            : undefined;
      (input.action === "preview" || input.action === "simulate" || r["alreadyExists"] === true
        ? toast.info
        : toast.success)(message, {
        duration: 5000,
        closeButton: true,
        ...(contact ? { description: contact } : {}),
      });
      void cache.invalidateQueries({
        queryKey: ["wafeq", orgId, connectionId, "registered-suppliers"],
      });
    },
  });
  const run = async (supplierId: string, operation: "preview" | "link" | "simulate" | "create") => {
    if (
      operation !== "preview" &&
      !(await ask(
        operation === "link"
          ? "الخطوة 3: حفظ ربط المورد المتحقق في ركاز فقط، دون أي إرسال أو تعديل في وافق؟"
          : operation === "create"
            ? "الخطوة 2: إنشاء جهة اتصال مورد واحدة فقط في وافق بمرجع المورد المسجل، مع منع التكرار والتحقق من معرفها بالقراءة؟ لن يُحفظ الربط في ركاز ولن يُنشأ أي مستند مالي."
            : "محاكاة إنشاء المورد المسجل دون إرسال إلى وافق؟",
      ))
    )
      return;
    action.mutate({ supplierId, action: operation });
  };
  return (
    <section className="space-y-3 border-t pt-4">
      <h3 className="font-bold">الموردون المسجلون في ركاز</h3>
      <p className="text-sm">إنشاء جهة المورد وحفظ الربط خطوتان منفصلتان؛ لكل خطوة تأكيد مستقل.</p>
      <Button
        variant="outline"
        disabled={registry.isFetching}
        onClick={() => {
          setStarted(true);
          if (started) void registry.refetch();
        }}
      >
        قراءة سجل الموردين للربط
      </Button>
      {started &&
        (registry.isPending ? (
          <LoadingState />
        ) : registry.isError ? (
          <ErrorState message="تعذر قراءة سجل الموردين؛ تحقق من صلاحيتك واتصال الاختبار." />
        ) : !p2Rows(registry.data?.["suppliers"]).length ? (
          <EmptyState title="لا يوجد مورد مسجل ومفعّل للربط" />
        ) : (
          <div>
            {p2Rows(registry.data?.["suppliers"]).map((s) => (
              <div className="rounded border p-3" key={String(s["id"])}>
                <p>
                  {String(s["name"])} · {String(s["code"])} ·{" "}
                  {p2Rows(registry.data?.["links"]).some((l) => l["supplier_id"] === s["id"])
                    ? "له ربط محفوظ؛ أعد التحقق من المنشأة"
                    : "غير مرتبط"}
                </p>
                <WafeqActions>
                  <Button
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() => void run(String(s["id"]), "preview")}
                  >
                    معاينة مطابقة المورد
                  </Button>
                  <Button
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() => void run(String(s["id"]), "create")}
                  >
                    الخطوة 2: إنشاء جهة المورد في وافق فقط
                  </Button>
                  <Button
                    variant="outline"
                    disabled={action.isPending}
                    onClick={() => void run(String(s["id"]), "link")}
                  >
                    الخطوة 3: حفظ الربط في ركاز فقط
                  </Button>
                  <WafeqDetailPanel title="خيارات متقدمة">
                    <Button
                      variant="outline"
                      disabled={action.isPending}
                      onClick={() => void run(String(s["id"]), "simulate")}
                    >
                      محاكاة المورد المسجل
                    </Button>
                  </WafeqDetailPanel>
                </WafeqActions>
              </div>
            ))}
          </div>
        ))}
    </section>
  );
}
