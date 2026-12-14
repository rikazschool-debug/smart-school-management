import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";

/** «صلاحيات الاتصال بوافق»: granted OAuth scopes (wf_scope_status, no secrets) vs scopes the approved operations need.
 * Scope names verified from docs.wafeq.com/accounting/reference/authorization are marked verified; others need confirmation before being requested. */
type Need = { scope: string; label: string; ops: string; verified: boolean };
const NEEDS: Need[] = [
  { scope: "contacts.read", label: "قراءة جهات الاتصال", ops: "مطابقة الطلاب مع عملاء وافق", verified: true },
  { scope: "contacts.write", label: "كتابة جهات الاتصال", ops: "إنشاء الطالب كعميل وتحديث بياناته", verified: true },
  { scope: "invoices.read", label: "قراءة فواتير المبيعات", ops: "مراجعة المستندات السابقة والتحقق قبل إعادة الإرسال", verified: true },
  { scope: "invoices.write", label: "كتابة فواتير المبيعات", ops: "فواتير الرسوم الدراسية والنقل والرسوم الإضافية", verified: true },
  { scope: "payments.read", label: "قراءة المدفوعات", ops: "مطابقة السدادات والتحقق قبل إعادة الإرسال", verified: true },
  { scope: "payments.write", label: "كتابة المدفوعات", ops: "تسجيل السداد الكلي والجزئي وإلغاؤه", verified: true },
  { scope: "chart_of_accounts.read", label: "قراءة دليل الحسابات", ops: "التعيينات المحاسبية وجاهزية المنافذ", verified: true },
  { scope: "tax_rates.read", label: "قراءة الضرائب", ops: "المعاملة الضريبية للرسوم والعمولات", verified: true },
  { scope: "bank_accounts.read", label: "قراءة الحسابات البنكية", ops: "حسابات الإيداع والتسويات", verified: true },
  { scope: "journals.read", label: "قراءة القيود", ops: "التحقق من القيود الناتجة", verified: true },
  { scope: "journals.write", label: "كتابة القيود اليدوية", ops: "التحويل بين الصناديق، الإيداع، تسويات الأجهزة، العمولات، العجز والزيادة", verified: true },
];

export function WafeqScopes({ orgId, connectionId }: { orgId: string; connectionId: string }) {
  const q = useQuery({ queryKey: ["wafeq", orgId, connectionId, "scopes"], queryFn: async () => { const { data, error } = await db.rpc("wf_scope_status" as never, { _org: orgId, _conn: connectionId } as never); if (error) throw error; return data as unknown as Row; } });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!; const have = new Set((d["scopes"] as string[]) ?? []);
  const missing = NEEDS.filter((n) => !have.has(n.scope));
  return <section aria-labelledby="wf-sc" className="space-y-3 rounded-2xl border bg-card p-4">
    <h3 id="wf-sc" className="font-bold">صلاحيات الاتصال بوافق</h3>
    <div className="grid gap-2 text-sm sm:grid-cols-3">
      <p>الاتصال: <b>{d["name"]}</b> — {d["status"] === "connected" ? "متصل" : String(d["status"])}</p>
      <p>المنشأة: <b>{d["organization"] ?? "—"}</b></p>
      <p>آخر تحقق: {d["last_test_at"] ? String(d["last_test_at"]).slice(0, 16).replace("T", " ") : "—"} {d["last_test_ok"] ? "(ناجح)" : ""}</p>
      <p>انتهاء التفويض: {d["token_expires_at"] ? String(d["token_expires_at"]).slice(0, 10) : "—"}</p>
      <p>الترحيل المالي العام: <b>{d["posting_enabled"] ? "مفعّل" : "معطّل"}</b></p>
    </div>
    <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-muted-foreground"><th className="p-2 text-start">الصلاحية</th><th className="p-2 text-start">الوظيفة</th><th className="p-2 text-start">العمليات المتأثرة</th><th className="p-2 text-start">الحالة</th></tr></thead>
      <tbody>{NEEDS.map((n) => <tr key={n.scope} className="border-t"><td className="p-2 text-xs" dir="ltr">{n.scope}</td><td className="p-2 text-xs">{n.label}</td><td className="p-2 text-xs">{n.ops}</td>
        <td className="p-2 text-xs">{have.has(n.scope) ? "ممنوحة" : n.verified ? "ناقصة" : "ناقصة — اسمها غير مؤكد في التوثيق الرسمي"}</td></tr>)}</tbody></table></div>
    {missing.length ? <p className="rounded-xl bg-amber-50 p-3 text-xs">لاستكمال التفويض: فعّل الصلاحيات الناقصة في تطبيق OAuth ببوابة مطوري وافق، ثم أعد التفويض للاتصال نفسه «{String(d["name"])}» دون إنشاء اتصال جديد. الناقص: {missing.map((m) => m.scope).join("، ")}.</p>
      : <p className="text-xs text-muted-foreground">جميع الصلاحيات المطلوبة ممنوحة.</p>}
    <p className="text-xs text-muted-foreground">لا يذكر التوثيق الرسمي صلاحية مستقلة للإشعارات الدائنة؛ لم يُثبت بعد أنها مشمولة في كتابة الفواتير.</p>
  </section>;
}
