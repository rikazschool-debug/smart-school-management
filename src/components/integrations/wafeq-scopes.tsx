import { isConnectionTestClient, isProductionPaymentClient } from "@/lib/connection-test-policy";
import { WafeqSection as Card } from "./wafeq-ui";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ask, askText } from "@/components/confirm";
import { formatAcademicYear } from "@/lib/academic-year";
import { db, type Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";

/** «صلاحيات الاتصال بوافق»: granted OAuth scopes (wf_scope_status, no secrets) vs scopes the approved operations need.
 * Scope names verified from docs.wafeq.com/accounting/reference/authorization are marked verified; others need confirmation before being requested. */
type Need = { scope: string; label: string; ops: string; verified: boolean };
const NEEDS: Need[] = [
  {
    scope: "contacts.read",
    label: "قراءة جهات الاتصال",
    ops: "مطابقة الطلاب مع عملاء وافق",
    verified: true,
  },
  {
    scope: "contacts.write",
    label: "كتابة جهات الاتصال",
    ops: "إنشاء الطالب كعميل وتحديث بياناته",
    verified: true,
  },
  {
    scope: "invoices.read",
    label: "قراءة فواتير المبيعات",
    ops: "مراجعة المستندات السابقة والتحقق قبل إعادة الإرسال",
    verified: true,
  },
  {
    scope: "invoices.write",
    label: "كتابة فواتير المبيعات",
    ops: "فواتير الرسوم الدراسية والنقل والرسوم الإضافية",
    verified: true,
  },
  {
    scope: "payments.read",
    label: "قراءة المدفوعات",
    ops: "مطابقة السدادات والتحقق قبل إعادة الإرسال",
    verified: true,
  },
  {
    scope: "payments.write",
    label: "كتابة المدفوعات",
    ops: "تسجيل السداد الكلي والجزئي وإلغاؤه",
    verified: true,
  },
  {
    scope: "chart_of_accounts.read",
    label: "قراءة دليل الحسابات",
    ops: "التعيينات المحاسبية وجاهزية المنافذ",
    verified: true,
  },
  {
    scope: "tax_rates.read",
    label: "قراءة الضرائب",
    ops: "المعاملة الضريبية للرسوم والعمولات",
    verified: true,
  },
  {
    scope: "bank_accounts.read",
    label: "قراءة الحسابات البنكية",
    ops: "حسابات الإيداع والتسويات",
    verified: true,
  },
  {
    scope: "journals.read",
    label: "قراءة القيود",
    ops: "التحقق من القيود الناتجة",
    verified: true,
  },
  {
    scope: "journals.write",
    label: "كتابة القيود اليدوية",
    ops: "التحويل بين الصناديق، الإيداع، تسويات الأجهزة، العمولات، العجز والزيادة",
    verified: true,
  },
];

export function WafeqScopes({
  orgId,
  connectionId,
  postingOnly = false,
}: {
  orgId: string;
  connectionId: string;
  postingOnly?: boolean;
}) {
  const q = useQuery({
    queryKey: ["wafeq", orgId, connectionId, "scopes"],
    queryFn: async () => {
      const { data, error } = await db.rpc(
        "wf_scope_status" as never,
        { _org: orgId, _conn: connectionId } as never,
      );
      if (error) throw error;
      return data as unknown as Row;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const have = new Set((d["scopes"] as string[]) ?? []);
  const missing = NEEDS.filter((n) => !have.has(n.scope));
  if (postingOnly)
    return d["is_owner"] === true ? (
      <Card title="الإرسال التلقائي إلى وافق">
        <PostingSwitch key={connectionId} orgId={orgId} connectionId={connectionId} d={d} />
      </Card>
    ) : null;
  return (
    <Card title="صلاحيات الاتصال بوافق">
      <div className="grid gap-2 text-sm sm:grid-cols-3">
        <p>
          الاتصال: <b>{d["name"]}</b> — {d["status"] === "connected" ? "متصل" : String(d["status"])}
        </p>
        <p>
          المنشأة: <b>{d["organization"] ?? "—"}</b>
        </p>
        <p>
          آخر تحقق:{" "}
          {d["last_test_at"] ? String(d["last_test_at"]).slice(0, 16).replace("T", " ") : "—"}{" "}
          {d["last_test_ok"] ? "(ناجح)" : ""}
        </p>
        <p>
          انتهاء التفويض: {d["token_expires_at"] ? String(d["token_expires_at"]).slice(0, 10) : "—"}
        </p>
        <p>
          الترحيل المالي العام: <b>{d["posting_enabled"] ? "مفعّل" : "معطّل"}</b>
        </p>
      </div>
      <PostingSwitch key={connectionId} orgId={orgId} connectionId={connectionId} d={d} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground">
              <th className="p-2 text-start">الصلاحية</th>
              <th className="p-2 text-start">الوظيفة</th>
              <th className="p-2 text-start">العمليات المتأثرة</th>
              <th className="p-2 text-start">الحالة</th>
            </tr>
          </thead>
          <tbody>
            {NEEDS.map((n) => (
              <tr key={n.scope} className="border-t">
                <td className="p-2 text-xs" dir="ltr">
                  {n.scope}
                </td>
                <td className="p-2 text-xs">{n.label}</td>
                <td className="p-2 text-xs">{n.ops}</td>
                <td className="p-2 text-xs">
                  {have.has(n.scope)
                    ? "ممنوحة"
                    : n.verified
                      ? "ناقصة"
                      : "ناقصة — اسمها غير مؤكد في التوثيق الرسمي"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {missing.length ? (
        <p className="rounded-xl bg-amber-50 p-3 text-xs">
          لاستكمال التفويض: فعّل الصلاحيات الناقصة في تطبيق OAuth ببوابة مطوري وافق، ثم أعد التفويض
          للاتصال نفسه «{String(d["name"])}» دون إنشاء اتصال جديد. الناقص:{" "}
          {missing.map((m) => m.scope).join("، ")}.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">جميع الصلاحيات المطلوبة ممنوحة.</p>
      )}
      <p className="text-xs text-muted-foreground">
        لا يذكر التوثيق الرسمي صلاحية مستقلة للإشعارات الدائنة؛ لم يُثبت بعد أنها مشمولة في كتابة
        الفواتير.
      </p>
    </Card>
  );
}

type YearOption = { id: string; name: string; school: string; status?: string };
/** «مفتاح الإرسال العام»: wf_posting_set is the only writer (org owner, reason, approved years, logged). */
function PostingSwitch({
  orgId,
  connectionId,
  d,
}: {
  orgId: string;
  connectionId: string;
  d: Row;
}) {
  const cache = useQueryClient();
  const on = d["posting_enabled"] === true;
  const options = (d["year_options"] as YearOption[] | undefined) ?? [];
  const approved = (d["posting_years"] as YearOption[] | undefined) ?? [];
  const [years, setYears] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (d["is_owner"] !== true) return null;
  const eligible = isProductionPaymentClient()
    ? !isConnectionTestClient() && d["environment"] === "live"
    : d["environment"] === "demo";
  const label = (y: YearOption) => `${y.school} — ${formatAcademicYear(y.name)}`;
  // Retain saved years even if a later reference refresh omits them from new choices.
  const choices = [...options, ...approved.filter((y) => !options.some((o) => o.id === y.id))];
  const set = async (enable: boolean) => {
    if (busy || (enable && !years.length)) return;
    const updating = enable && on && editing;
    const picked = choices
      .filter((y) => years.includes(y.id))
      .map(label)
      .join("، ");
    const removed = approved
      .filter((y) => !years.includes(y.id))
      .map(label)
      .join("، ");
    const confirmed = await ask(
      enable
        ? updating
          ? `سيبقى الإرسال مفتوحًا عبر الاتصال «${String(d["name"])}» للأعوام: ${picked}.${removed ? ` سيتوقف الإرسال للأعوام المحذوفة من الاختيار: ${removed}.` : ""} المستندات المرسلة سابقًا تبقى كما هي.`
          : `سيُفتح إرسال فواتير وسدادات الطلاب إلى وافق عبر الاتصال «${String(d["name"])}» للأعوام: ${picked}. المستندات المرسلة لا تُحذف من وافق بسهولة.`
        : `سيُغلق الإرسال العام إلى وافق عبر الاتصال «${String(d["name"])}». ما أُرسل سابقًا يبقى كما هو.`,
      {
        ok: updating ? "حفظ التعديل" : enable ? "فتح الإرسال" : "إغلاق الإرسال",
        destructive: enable,
      },
    );
    if (!confirmed) return;
    const reason = await askText(
      updating ? "سبب تعديل المدارس والأعوام" : enable ? "سبب فتح الإرسال" : "سبب إغلاق الإرسال",
      { required: true },
    );
    if (!reason) return;
    setBusy(true);
    const { error } = await db.rpc(
      "wf_posting_set" as never,
      {
        _org: orgId,
        _connection: connectionId,
        _enable: enable,
        _years: enable ? years : [],
        _reason: reason,
      } as never,
    );
    setBusy(false);
    if (error) {
      toast.error(arabicError(error), { duration: 5000, closeButton: true });
      return;
    }
    toast.success(
      updating
        ? "حُدثت المدارس والأعوام دون إغلاق الإرسال"
        : enable
          ? "فُتح الإرسال للأعوام المحددة"
          : "أُغلق الإرسال العام",
      { duration: 5000, closeButton: true },
    );
    setYears([]);
    setEditing(false);
    await cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
  };
  return (
    <section aria-label="مفتاح الإرسال العام" className="space-y-3 rounded-xl border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold">مفتاح الإرسال العام — مدير النظام فقط</h4>
        <span
          className={`rounded-full px-3 py-1 text-xs font-medium ${on ? "bg-success/15 text-success" : "bg-muted text-muted-foreground"}`}
        >
          {on ? "الإرسال مفتوح" : "الإرسال مغلق"}
        </span>
      </div>
      {on ? (
        <>
          <p>
            الأعوام المسموح إرسالها: <b>{approved.length ? approved.map(label).join("، ") : "—"}</b>
          </p>
          <p className="text-xs text-muted-foreground">
            تُرسل فواتير وسدادات الطلاب لهذه الأعوام فقط؛ أي مستند لعام آخر يبقى موقوفًا.
          </p>
          {editing ? (
            <>
              <p className="text-xs text-muted-foreground">
                المدارس والأعوام الحالية محددة مسبقًا. أضف المدرسة الجديدة مع إبقاء الحالية محددة؛
                لا يتغير الإرسال حتى تحفظ وتؤكد. إزالة اختيار توقف إرساله بعد الحفظ فقط.
              </p>
              <fieldset className="space-y-2">
                <legend className="font-medium">المدارس والأعوام المسموح إرسالها</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {choices.map((y) => (
                    <label key={y.id} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={years.includes(y.id)}
                        onChange={(e) =>
                          setYears(
                            e.target.checked ? [...years, y.id] : years.filter((id) => id !== y.id),
                          )
                        }
                      />
                      {label(y)}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy || !years.length} onClick={() => void set(true)}>
                  حفظ المدارس والأعوام دون إغلاق الإرسال
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEditing(false);
                    setYears([]);
                  }}
                >
                  إلغاء التعديل
                </Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              {eligible && d["status"] === "connected" && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setYears(approved.map((y) => y.id));
                    setEditing(true);
                  }}
                >
                  تعديل المدارس والأعوام المسموح إرسالها
                </Button>
              )}
              <Button variant="outline" disabled={busy} onClick={() => void set(false)}>
                إغلاق الإرسال
              </Button>
            </div>
          )}
        </>
      ) : !eligible || d["status"] !== "connected" ? (
        <p className="text-xs text-muted-foreground">
          يتطلب الإرسال اتصالًا متحققًا في البيئة الحالية.
        </p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            افتح الإرسال بعد نجاح تجربة الفاتورة والسداد. اختر الأعوام الدراسية التي تُرسل
            مستنداتها؛ غير المحدد يبقى موقوفًا.
          </p>
          {options.length ? (
            <fieldset className="space-y-2">
              <legend className="font-medium">الأعوام المسموح إرسالها</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {options.map((y) => (
                  <label key={y.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={years.includes(y.id)}
                      onChange={(e) =>
                        setYears(
                          e.target.checked ? [...years, y.id] : years.filter((id) => id !== y.id),
                        )
                      }
                    />
                    {label(y)}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="text-xs text-muted-foreground">لا توجد مدارس مرتبطة بهذا الاتصال بعد.</p>
          )}
          <Button disabled={busy || !years.length} onClick={() => void set(true)}>
            فتح الإرسال للأعوام المحددة
          </Button>
        </>
      )}
    </section>
  );
}
