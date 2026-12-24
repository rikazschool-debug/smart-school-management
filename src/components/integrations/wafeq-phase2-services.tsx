import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { WafeqRecords, WafeqSection } from "./wafeq-ui";
import { useState } from "react";
import { toast } from "sonner";
import { arabicError } from "@/lib/session";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { SELECT } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { ask } from "@/components/confirm";
import {
  getWafeqPhase2Services,
  saveWafeqPhase2Service,
  approveWafeqPhase2ServiceMatches,
} from "@/lib/wafeq-phase2.functions";
import { WAFEQ_PHASE2_ITEMS } from "@/lib/wafeq-phase2-map";
import { p2Row, p2Rows } from "@/lib/wafeq-phase2";
import { wafeqSearch } from "@/lib/wafeq-model";
export function WafeqPhase2ServiceBindings({
  orgId,
  connectionId,
  onDirty,
}: {
  orgId: string;
  connectionId: string;
  onDirty: (dirty: boolean) => void;
}) {
  const get = useServerFn(getWafeqPhase2Services),
    save = useServerFn(saveWafeqPhase2Service),
    approveMatches = useServerFn(approveWafeqPhase2ServiceMatches),
    cache = useQueryClient();
  const navigate = useNavigate(),
    search = useSearch({ strict: false }),
    filters = wafeqSearch(search as Record<string, unknown>);
  const coverageFilter = filters.wf_filter?.startsWith("service:")
    ? filters.wf_filter.slice(8)
    : "";
  const [school, setSchool] = useState(filters.wf_school ?? ""),
    [year, setYear] = useState(""),
    [stage, setStage] = useState(""),
    [grade, setGrade] = useState(""),
    [branch, setBranch] = useState("DHB"),
    [kind, setKind] = useState("tuition"),
    [sku, setSku] = useState(""),
    [transportType, setTransportType] = useState("outbound"),
    [approved, setApproved] = useState(false);
  const query = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "phase2-services", school, year],
    queryFn: async () =>
      p2Row(
        JSON.parse(
          await get({
            data: {
              orgId,
              connectionId,
              ...(school ? { schoolId: school } : {}),
              ...(year ? { yearId: year } : {}),
            },
          }),
        ),
      ),
    retry: false,
  });
  const [editing, setEditing] = useState(false),
    [dirty, setDirty] = useState(false);
  const close = async () => {
    if (mutation.isPending) return;
    if (!dirty || (await ask("إغلاق ربط الخدمة دون حفظ التغييرات؟"))) {
      setEditing(false);
      reset();
      setDirty(false);
    }
  };
  const change = () => {
    setDirty(true);
    onDirty(true);
    setApproved(false);
  };
  const mutation = useMutation({
    mutationFn: () =>
      save({
        data: {
          orgId,
          connectionId,
          school_id: school,
          year_id: year,
          stage_id: kind === "tuition" ? stage : null,
          grade_id: kind === "tuition" ? grade : null,
          source_transport_type:
            kind === "transport" ? (transportType as "outbound" | "return" | "round_trip") : "",
          sku,
          approved,
        },
      }),
    onSuccess: async (result) => {
      setEditing(false);
      setDirty(false);
      onDirty(false);
      setSku("");
      setApproved(false);
      await cache.invalidateQueries({
        queryKey: ["wafeq", orgId, connectionId, "phase2-services"],
      });
      toast.success(
        `حُفظ ${result.approved ? "الربط المتحقق" : "ربط مسودة غير فعال"}؛ لم يتغير أي صنف أو فرع في وافق`,
        { duration: 5000, closeButton: true },
      );
    },
    onError: (e) =>
      toast.error(arabicError(e), {
        description: "راجع الصلاحية والمرجع المختار ثم أعد المحاولة.",
        duration: 5000,
        closeButton: true,
      }),
  });
  const bulkMutation = useMutation({
    mutationFn: () =>
      approveMatches({
        data: { orgId, connectionId, schoolId: school, yearId: year },
      }),
    onSuccess: async (result) => {
      onDirty(false);
      await cache.invalidateQueries({
        queryKey: ["wafeq", orgId, connectionId, "phase2-services"],
      });
      toast.success(
        `اعتُمد ${result.approved} رابطًا؛ تُرك ${result.skipped} مصدرًا بلا مطابقة حتمية.`,
        { duration: 5000, closeButton: true },
      );
    },
    onError: (e) =>
      toast.error(arabicError(e), {
        description: "تحقق من تطابق الصنف والفرع ثم أعد المحاولة.",
        duration: 5000,
        closeButton: true,
      }),
  });
  const reset = () => {
    setSchool("");
    setYear("");
    setStage("");
    setGrade("");
    setSku("");
    setApproved(false);
    onDirty(false);
  };
  const names = (key: string, id: unknown) =>
    String(p2Rows(query.data?.[key]).find((r) => r["id"] === id)?.["name"] ?? "غير متحقق");
  return (
    <WafeqSection
      title="ربط الخدمات حسب الفرع والمرحلة والصف وخيار النقل"
      description="حفظ المسودة لا يفعّلها؛ تظل المراجع والروابط ظاهرة للمراجعة."
    >
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          اربط مصدر الخدمة بصنف معتمد؛ حفظ المسودة لا يفعّلها.
        </p>
        <Button onClick={() => setEditing(true)}>إضافة ربط خدمة</Button>
        {query.isPending ? (
          <LoadingState />
        ) : query.isError ? (
          <ErrorState message="تعذر قراءة إعداد الخدمات" />
        ) : (
          <>
            <Dialog
              open={editing}
              onOpenChange={(o) => {
                if (!o) void close();
              }}
            >
              <DialogContent
                dir="rtl"
                className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto"
              >
                <DialogHeader>
                  <DialogTitle>ربط خدمة</DialogTitle>
                  <DialogDescription>اختر المصدر والصنف؛ لا تُعدل أسعار وافق.</DialogDescription>
                </DialogHeader>
                <form
                  className="grid gap-3 sm:grid-cols-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (
                      await ask(
                        approved
                          ? "اعتماد الربط المحلي بعد التحقق من المراجع الأصلية؟"
                          : "حفظ ربط مسودة غير فعال داخل ركاز فقط؟",
                      )
                    )
                      mutation.mutate();
                  }}
                >
                  <label className="grid gap-1">
                    المدرسة
                    <select
                      className={SELECT}
                      disabled={mutation.isPending}
                      value={school}
                      required
                      onChange={(e) => {
                        const next = e.target.value;
                        void (async () => {
                          if (
                            dirty &&
                            !(await ask(
                              "ترك مسودة الخدمة وتغيير المدرسة؟ لن تنتقل القيم إلى المدرسة الأخرى.",
                            ))
                          )
                            return;
                          setSchool(next);
                          setYear("");
                          setStage("");
                          setGrade("");
                          setSku("");
                          change();
                        })();
                      }}
                    >
                      <option value="">اختر المدرسة</option>
                      {p2Rows(query.data?.["schools"]).map((s) => (
                        <option key={String(s["id"])} value={String(s["id"])}>
                          {String(s["name"])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1">
                    عام ربط الخدمة
                    <select
                      className={SELECT}
                      value={year}
                      disabled={!school || mutation.isPending}
                      required
                      onChange={(e) => {
                        setYear(e.target.value);
                        setStage("");
                        setGrade("");
                        change();
                      }}
                    >
                      <option value="">اختر العام</option>
                      {p2Rows(query.data?.["years"]).map((y) => (
                        <option key={String(y["id"])} value={String(y["id"])}>
                          {String(y["name"])}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1">
                    فرع الخريطة
                    <select
                      className={SELECT}
                      value={branch}
                      disabled={mutation.isPending}
                      onChange={(e) => {
                        setBranch(e.target.value);
                        setSku("");
                        change();
                      }}
                    >
                      {["DHB", "DHG", "AJY", "QAN"].map((b) => (
                        <option key={b}>{b}</option>
                      ))}
                    </select>
                  </label>
                  <label className="grid gap-1">
                    نوع الخدمة
                    <select
                      className={SELECT}
                      value={kind}
                      disabled={mutation.isPending}
                      onChange={(e) => {
                        setKind(e.target.value);
                        setSku("");
                        change();
                      }}
                    >
                      <option value="tuition">الرسوم الدراسية</option>
                      <option value="transport">المواصلات المدرسية</option>
                    </select>
                  </label>
                  {kind === "transport" && (
                    <label className="grid gap-1">
                      خيار النقل المسجل في ركاز
                      <select
                        className={SELECT}
                        value={transportType}
                        disabled={mutation.isPending}
                        onChange={(e) => {
                          setTransportType(e.target.value);
                          setSku("");
                          change();
                        }}
                      >
                        <option value="outbound">ذهاب فقط</option>
                        <option value="return">عودة فقط</option>
                        <option value="round_trip">ذهاب وعودة</option>
                      </select>
                    </label>
                  )}
                  {kind === "tuition" && (
                    <>
                      <label className="grid gap-1">
                        مرحلة مصدر الخدمة
                        <select
                          className={SELECT}
                          value={stage}
                          required
                          disabled={!year || mutation.isPending}
                          onChange={(e) => {
                            setStage(e.target.value);
                            setGrade("");
                            change();
                          }}
                        >
                          <option value="">اختر المرحلة</option>
                          {p2Rows(query.data?.["stages"]).map((st) => (
                            <option key={String(st["id"])} value={String(st["id"])}>
                              {String(st["name"])}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1">
                        صف مصدر الخدمة
                        <select
                          className={SELECT}
                          value={grade}
                          required
                          disabled={!stage || mutation.isPending}
                          onChange={(e) => {
                            setGrade(e.target.value);
                            change();
                          }}
                        >
                          <option value="">اختر الصف</option>
                          {p2Rows(query.data?.["grades"])
                            .filter((g) => g["stage_id"] === stage)
                            .map((g) => (
                              <option key={String(g["id"])} value={String(g["id"])}>
                                {String(g["name"])}
                              </option>
                            ))}
                        </select>
                      </label>
                    </>
                  )}
                  <label className="grid gap-1 sm:col-span-2">
                    {kind === "tuition" ? "الصنف الدراسي من الخريطة" : "خيار النقل من الخريطة"}
                    <select
                      className={SELECT}
                      value={sku}
                      required
                      disabled={mutation.isPending}
                      onChange={(e) => {
                        setSku(e.target.value);
                        change();
                      }}
                    >
                      <option value="">اختر الصنف المحدد</option>
                      {WAFEQ_PHASE2_ITEMS.filter(
                        (i) =>
                          i.branch_code === branch &&
                          i.sku.includes(
                            kind === "tuition"
                              ? "-TUI-"
                              : transportType === "round_trip"
                                ? "-TRN-RT-"
                                : "-TRN-OW-",
                          ),
                      ).map((i) => (
                        <option key={i.sku} value={i.sku}>
                          {i.name_ar} — {i.sku}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={approved}
                      disabled={mutation.isPending}
                      onChange={(e) => {
                        setApproved(e.target.checked);
                        setDirty(true);
                        onDirty(true);
                      }}
                    />
                    طلب اعتماد الربط بعد التحقق الحقيقي، وليس مجرد حفظ مسودة
                  </label>
                  <div className="flex gap-2 sm:col-span-2">
                    <Button
                      disabled={
                        mutation.isPending ||
                        !school ||
                        !year ||
                        !sku ||
                        (kind === "tuition" && (!stage || !grade))
                      }
                    >
                      حفظ ربط الخدمة
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={mutation.isPending}
                      onClick={() => void close()}
                    >
                      إلغاء ربط الخدمة
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
            {year && (
              <section className="mt-4 space-y-2" aria-label="نواقص وتعارضات خدمات العام">
                <h3 className="font-bold">المصادر المتاحة وحالة ربطها</h3>
                <p className="text-xs text-muted-foreground">
                  الصفوف من هيكل العام وخيارات النقل من سجلاته الفعلية. التغطية لا تفترض سعرًا أو
                  تنشئ ربطًا.
                </p>
                <select
                  aria-label="حالة تغطية الخدمات"
                  className={SELECT}
                  value={coverageFilter}
                  onChange={(e) =>
                    void navigate({
                      to: search.v === "wafeq" ? "/app/finance" : "/app/integrations",
                      search: ((prev: Record<string, unknown>) => ({
                        ...prev,
                        wf_filter: e.target.value ? `service:${e.target.value}` : "",
                      })) as never,
                      replace: true,
                    })
                  }
                >
                  <option value="">كل المصادر</option>
                  <option value="unlinked">خدمات غير مرتبطة</option>
                  <option value="conflict">خدمات متعارضة</option>
                  <option value="draft">مسودات غير معتمدة</option>
                  <option value="verified">روابط متحققة</option>
                </select>
                {p2Rows(query.data?.["coverage"])
                  .filter((c) => !coverageFilter || c["state"] === coverageFilter)
                  .map((c, n) => (
                    <div className="rounded border p-2 text-sm" key={n}>
                      <b>{String(c["label"])}</b> · <bdi>{String(c["sku"])}</bdi>
                      <p>{String(c["reason"])}</p>
                    </div>
                  ))}
              </section>
            )}
            {school && year && (
              <section className="mt-4 rounded-lg border p-3" aria-label="اعتماد المطابقات الحتمية">
                <p className="mb-2 text-sm">
                  يعتمد هذا الإجراء الصفوف وخيارات النقل التي لها صنف واحد مطابق في الملف المعتمد،
                  مع إعادة قراءة كل رابط بعد حفظه. لا يغيّر الأصناف أو الفروع أو الأسعار.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  disabled={bulkMutation.isPending}
                  onClick={async () => {
                    if (
                      await ask(
                        "اعتماد جميع روابط الخدمات المطابقة لهذا العام بعد التحقق من الأصناف والفرع؟",
                      )
                    )
                      bulkMutation.mutate();
                  }}
                >
                  {bulkMutation.isPending
                    ? "جارٍ اعتماد الروابط والتحقق منها"
                    : "اعتماد الروابط المطابقة لهذا العام"}
                </Button>
              </section>
            )}
            <WafeqRecords label="عرض روابط الخدمات">
              {" "}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      {["المدرسة", "العام", "المرحلة والصف أو خيار النقل", "الصنف", "الحالة"].map(
                        (t) => (
                          <th className="p-2 text-start" key={t}>
                            {t}
                          </th>
                        ),
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {p2Rows(query.data?.["links"])
                      .filter((l) => !school || l["school_id"] === school)
                      .map((l) => (
                        <tr className="border-t" key={String(l["id"])}>
                          <td className="p-2">{names("schools", l["school_id"])}</td>
                          <td className="p-2">{names("years", l["year_id"])}</td>
                          <td className="p-2">
                            {l["kind"] === "tuition"
                              ? `${names("stages", l["stage_id"])} / ${names("grades", l["grade_id"])}`
                              : `${String(l["source_transport_type"])} → ${String(l["transport_option"])}`}
                          </td>
                          <td className="p-2">
                            <bdi>{String(l["sku"])}</bdi>
                          </td>
                          <td className="p-2">
                            {l["approved"]
                              ? "متحقق محليًا؛ يعاد فحصه عند المعاينة"
                              : "مسودة غير فعالة"}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </WafeqRecords>
          </>
        )}
      </div>
    </WafeqSection>
  );
}
