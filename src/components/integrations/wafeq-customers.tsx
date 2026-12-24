import { WafeqSection as Card, WafeqActions, WafeqDetailPanel } from "./wafeq-ui";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { wafeqSearch } from "@/lib/wafeq-model";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { WafeqMatchingReadiness } from "./wafeq-matching-readiness";

/** «مطابقة وربط العملاء»: Rikaz students (the only accounting customer model) ↔ synced Wafeq customers.
 * Suggestions come only from strong identifiers (Rikaz reference, national ID, mobile, email) — never the name. */
const BASIS: Record<string, string> = {
  external_id: "مرجع ركاز",
  national_id: "رقم الهوية",
  phone: "الجوال",
  email: "البريد",
  manual: "ربط يدوي",
  create: "إنشاء عميل جديد",
};
const FILTERS: [string, string][] = [
  ["all", "الكل"],
  ["suggested", "مقترح ربطه"],
  ["unmatched", "بلا مطابقة"],
  ["conflict", "متعارض"],
  ["linked", "مرتبط"],
  ["pending", "بانتظار الإنشاء"],
];
const rpc = async (fn: string, args: Row) => {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown as Row;
};

export function WafeqCustomerMatching({
  orgId,
  connectionId,
  owner,
  customers,
  title,
}: {
  orgId: string;
  connectionId: string;
  owner: boolean;
  customers: Row[];
  title?: string;
}) {
  const qc = useQueryClient();
  const filters = wafeqSearch(useSearch({ strict: false }) as Record<string, unknown>),
    navigate = useNavigate();
  const q = filters.wf_q ?? "",
    filter = filters.wf_filter?.startsWith("customer:") ? filters.wf_filter.slice(9) : "all",
    page = Math.max(0, Math.floor((Number(filters.wf_offset) || 0) / 50));
  const update = (values: Record<string, string>) =>
    void navigate({
      to: "/app/finance",
      search: ((prev: Record<string, unknown>) => ({
        ...prev,
        ...values,
      })) as never,
    });
  const setQ = (v: string) => update({ wf_q: v, wf_offset: "" }),
    setFilter = (v: string) => update({ wf_filter: `customer:${v}`, wf_offset: "" }),
    setPage = (v: number) => update({ wf_offset: String(v * 50) });
  const [showStudents, setShowStudents] = useState(!title);
  const key = ["wafeq", orgId, connectionId, "customer-matches", q, filter, page];
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      rpc("wf_customer_matches", {
        _org: orgId,
        _conn: connectionId,
        _q: q || null,
        _filter: filter,
        _limit: 50,
        _offset: page * 50,
      }),
  });
  const m = useMutation({
    mutationFn: ({ fn, args }: { fn: string; args: Row }) => rpc(fn, args),
    onSuccess: () => {
      toast.success("تم الحفظ");
      void qc.invalidateQueries({
        queryKey: ["wafeq", orgId, connectionId, "customer-matches"],
      });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  const d = list.data;
  const link = async (r: Row, contact: string, basis: string) => {
    let reason: string | null = null;
    if (basis === "manual") {
      reason = await askText("سبب الربط اليدوي (لا يكفي تطابق الاسم)", {
        ok: "ربط",
      });
      if (!reason) return;
    } else if (!(await ask(`ربط «${r["name"]}» بعميل وافق؟ أساس الربط: ${BASIS[basis]}`))) return;
    m.mutate({
      fn: "wf_customer_link",
      args: {
        _org: orgId,
        _conn: connectionId,
        _kind: r["kind"],
        _party: r["id"],
        _contact: contact || null,
        _basis: basis,
        _reason: reason,
      },
    });
  };
  return (
    <Card title={title ?? "مطابقة وربط العملاء"} defaultOpen={!title}>
      <p className="text-xs text-muted-foreground">
        {d ? `${String(d["total"] ?? 0)} طالبًا ضمن النطاق المصرح` : "جارٍ قراءة الطلاب"} · نموذج
        العميل المحاسبي: الطالب
      </p>
      <div className="space-y-3 p-4 pt-0">
        <p className="text-xs text-muted-foreground">
          عميل مستقل لكل طالب؛ المطابقة بمرجع ركاز أو هوية الطالب فقط، لا بالاسم أو بيانات ولي
          الأمر.
        </p>
        {list.error && !showStudents && (
          <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
        )}
        {owner && <WafeqMatchingReadiness orgId={orgId} connectionId={connectionId} />}
        {d && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-muted px-3 py-1">
              الطلاب: {String(d["total"] ?? 0)}
            </span>
            {!owner && (
              <span className="rounded-full bg-muted px-3 py-1">
                جاهزون من حيث البيانات: {String((d["counts"] as Row)?.["ready"] ?? "—")}
              </span>
            )}
            <span className="rounded-full bg-muted px-3 py-1">
              مرتبطون فعليًا: {String((d["counts"] as Row)?.["linked"] ?? 0)}
            </span>
            <span className="rounded-full bg-muted px-3 py-1">
              غير مرتبطين: {String((d["counts"] as Row)?.["unmatched"] ?? 0)}
            </span>
            <span className="rounded-full bg-muted px-3 py-1">
              نواقص معاينة المطابقة: {String((d["counts"] as Row)?.["missing"] ?? "—")}
            </span>
            <span className="rounded-full bg-muted px-3 py-1">
              متعارضون: {String((d["counts"] as Row)?.["conflict"] ?? 0)}
            </span>
            <span className="rounded-full bg-muted px-3 py-1">
              عملاء وافق المتزامنون: {String(d["wafeq_customers"])} — غير مرتبطين:{" "}
              {String(d["wafeq_unlinked"])}
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={!d || list.isFetching}
            onClick={() => {
              setFilter("all");
              setPage(0);
              setShowStudents(false);
              void list.refetch();
            }}
          >
            معاينة المطابقة
          </Button>
          <Button variant="outline" onClick={() => setShowStudents((v) => !v)}>
            {showStudents ? "إخفاء الطلاب" : "عرض الطلاب"}
          </Button>
        </div>
        {d && (
          <p role="status" className="rounded-lg border bg-muted/40 p-3 text-sm">
            نتيجة المعاينة: {String(d["total"] ?? 0)} طالبًا في النتائج الحالية؛ هذه المعاينة لا
            تحفظ أي ربط.
          </p>
        )}
        {showStudents && (
          <>
            <div className="flex flex-wrap gap-2 text-xs">
              {FILTERS.map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setFilter(k);
                    setPage(0);
                  }}
                  className={`rounded-full border px-3 py-1 ${filter === k ? "bg-primary text-primary-foreground" : ""}`}
                >
                  {l} ({String((d?.["counts"] as Row)?.[k] ?? 0)})
                </button>
              ))}
            </div>
            <Input
              placeholder="بحث برقم الطالب أو مرجعه أو هويته"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
            {list.isLoading ? (
              <LoadingState rows={3} />
            ) : list.error ? (
              <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
            ) : (
              <>
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs">
                      <tr>
                        {[
                          "الطالب",
                          "مرجع ركاز",
                          "هوية الطالب",
                          "ولي الأمر",
                          "هوية ولي الأمر",
                          "المدرسة",
                          "الحالة",
                          "عميل وافق",
                          "آخر مزامنة",
                          "إجراء",
                        ].map((h) => (
                          <th key={h} className="p-2 text-start">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {((d?.["rows"] as Row[]) ?? []).map((r) => (
                        <MatchRow
                          key={r["id"]}
                          r={r}
                          customers={customers}
                          busy={m.isPending}
                          onLink={link}
                          onUnlink={async () => {
                            const reason = await askText("سبب فك الربط", {
                              ok: "فك الربط",
                            });
                            if (reason)
                              m.mutate({
                                fn: "wf_customer_unlink",
                                args: {
                                  _org: orgId,
                                  _link: r["link_id"],
                                  _reason: reason,
                                },
                              });
                          }}
                        />
                      ))}
                    </tbody>
                  </table>
                  {!((d?.["rows"] as Row[]) ?? []).length && (
                    <p className="p-6 text-center text-sm text-muted-foreground">
                      لا توجد سجلات في هذا التصنيف.
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span>{String(d?.["total"] ?? 0)} سجل</span>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={page === 0}
                      onClick={() => setPage(page - 1)}
                    >
                      السابق
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={(page + 1) * 50 >= Number(d?.["total"] ?? 0)}
                      onClick={() => setPage(page + 1)}
                    >
                      التالي
                    </Button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function MatchRow({
  r,
  customers,
  busy,
  onLink,
  onUnlink,
}: {
  r: Row;
  customers: Row[];
  busy: boolean;
  onLink: (r: Row, contact: string, basis: string) => void;
  onUnlink: () => void;
}) {
  const [manual, setManual] = useState("");
  const sug = (r["suggestions"] as Row[]) ?? [];
  const status =
    r["status"] === "linked"
      ? "مرتبط"
      : r["status"] === "pending_create"
        ? "بانتظار الإنشاء"
        : r["conflict"]
          ? "متعارض — مراجعة يدوية"
          : sug.length
            ? "مقترح"
            : "بلا مطابقة";
  return (
    <tr className="border-t align-top">
      <td className="p-2 font-medium">{r["name"]}</td>
      <td className="p-2 text-[10px]" dir="ltr">
        {String(r["ref"] ?? "").slice(0, 13)}…
      </td>
      <td className="p-2 text-xs" dir="ltr">
        {r["nid"] ?? "—"}
      </td>
      <td className="p-2 text-xs">{r["guardian_name"] ?? "—"}</td>
      <td className="p-2 text-xs" dir="ltr">
        {r["guardian_nid"] ?? "—"}
      </td>
      <td className="p-2 text-xs">{r["school"]}</td>
      <td className="p-2 text-xs">
        {status}
        {r["basis"] ? (
          <span className="block text-muted-foreground">{BASIS[r["basis"]]}</span>
        ) : null}
      </td>
      <td className="p-2 text-xs">
        {r["linked_name"] ??
          (r["status"] === "pending_create"
            ? "سيُنشأ عند تفعيل الترحيل"
            : sug.map((s) => (
                <span key={s["id"]} className="block">
                  {s["name"]}{" "}
                  <span className="text-muted-foreground">
                    ({BASIS[s["basis"]]}
                    {s["taken"] ? " — مرتبط بطالب آخر" : ""}
                    {s["shared"] ? " — مقترح لأكثر من طالب" : ""})
                  </span>
                </span>
              )))}
        {r["wafeq_contact_id"] ? (
          <span className="block text-[10px] text-muted-foreground" dir="ltr">
            {r["wafeq_contact_id"]}
          </span>
        ) : null}
      </td>
      <td className="p-2 text-xs">{r["synced_at"] ? String(r["synced_at"]).slice(0, 10) : "—"}</td>
      <td className="p-2">
        <WafeqActions>
          {r["status"] ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={onUnlink}>
              فك الربط
            </Button>
          ) : (
            <>
              {sug
                .filter((s) => !s["taken"] && !s["shared"])
                .map((s) => (
                  <Button
                    key={s["id"]}
                    size="sm"
                    disabled={busy}
                    onClick={() => onLink(r, s["id"], s["basis"])}
                  >
                    فحص/اعتماد المقترح
                  </Button>
                ))}
              <WafeqDetailPanel title="خيارات متقدمة — الربط اليدوي">
                <label className="grid gap-1 text-xs">
                  اختيار عميل للربط اليدوي
                  <select
                    aria-label="ربط يدوي بعميل"
                    className={selectCls("w-full")}
                    value={manual}
                    onChange={(e) => setManual(e.target.value)}
                  >
                    <option value="">اختر عميلًا</option>
                    {customers.map((c) => (
                      <option key={c["external_id"] ?? c["id"]} value={c["external_id"] ?? c["id"]}>
                        {c["name_ar"] ?? c["name"] ?? c["display_name"] ?? c["id"]}
                      </option>
                    ))}
                  </select>
                </label>
                {manual && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => onLink(r, manual, "manual")}
                  >
                    ربط يدوي
                  </Button>
                )}
              </WafeqDetailPanel>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => onLink(r, "", "create")}
              >
                إنشاء/استكمال العميل
              </Button>
            </>
          )}
        </WafeqActions>
      </td>
    </tr>
  );
}
