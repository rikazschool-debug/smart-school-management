import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { WafeqRow } from "@/lib/wafeq-display";
import { STATUS_LABELS, type WafeqFilters } from "@/lib/wafeq-model";
import { SELECT } from "@/components/ui/native-select";
import { fmt } from "./shared";
import { readApprovalIsCurrent } from "@/lib/wafeq/read-approval-duration";
import { WAFEQ_LOGO } from "@/lib/wafeq-model";
import { connectionPreferenceKey, resolveWorkspaceConnection } from "./wafeq-workspace-state";

export function useWafeqConnectionScope(
  orgId: string,
  connections: WafeqRow[],
  explicit?: string,
  adding = false,
) {
  const [preference, setPreference] = useState<{
    org: string;
    key: string;
    saved: string;
  }>({ org: "", key: "", saved: "" });
  useEffect(() => {
    let active = true;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const key = data.session?.user.id
          ? connectionPreferenceKey(data.session.user.id, orgId)
          : "";
        let saved = "";
        try {
          saved = key ? (localStorage.getItem(key) ?? "") : "";
        } catch {
          /* Display preferences are optional. */
        }
        setPreference({ org: orgId, key, saved });
      })
      .catch(() => {
        if (active) setPreference({ org: orgId, key: "", saved: "" });
      });
    return () => {
      active = false;
    };
  }, [orgId]);
  const loaded = preference.org === orgId;
  const resolved = resolveWorkspaceConnection(
    connections,
    explicit,
    loaded ? preference.saved : undefined,
    adding || (!explicit && !loaded),
  );
  useEffect(() => {
    const id = resolved.connection?.["id"];
    if (!loaded || !id || !preference.key) return;
    try {
      localStorage.setItem(preference.key, String(id));
      if (preference.saved !== String(id))
        setPreference((current) => ({ ...current, saved: String(id) }));
    } catch {
      /* Never block navigation on storage. */
    }
  }, [loaded, preference.key, resolved.connection?.["id"]]);
  return { ...resolved, loaded };
}
export function WafeqConnectionIdentity({ connection }: { connection: WafeqRow }) {
  return (
    <p className="text-xs text-muted-foreground">
      {String(connection["name"] ?? "—")} ·{" "}
      {String(connection["wafeq_organization_name"] || "لم تُتحقق المنشأة")} ·{" "}
      {connection["environment"] === "demo"
        ? "بيئة تجريبية"
        : connection["environment"] === "live"
          ? "بيئة الإنتاج"
          : "بيئة اختبار"}{" "}
      · آخر مزامنة: {fmt(connection["last_sync_at"] as string | null)}
    </p>
  );
}
export function approvalPresentation(
  monitor?: WafeqRow,
  pending = false,
  failed = false,
  now = Date.now(),
) {
  if (pending) return "جارٍ التحقق";
  if (failed || !monitor) return "تعذر التحقق";
  const approval = {
    duration: monitor["approval_duration"],
    expiresAt: monitor["approval_expires_at"],
  };
  if (readApprovalIsCurrent(approval, now))
    return approval.duration === "until_revoked" ? "ساري حتى الإلغاء" : "ساري";
  return typeof approval.expiresAt === "string" && Number.isFinite(Date.parse(approval.expiresAt))
    ? "منتهٍ — يتطلب مدير النظام"
    : "غير متاح — يتطلب مدير النظام";
}
export function WafeqWorkspaceHeader({
  area,
  connection,
  connections,
  schools,
  filters,
  onConnection,
  onSchool,
  disabled,
  delegated = false,
  monitor,
  pending,
  failed,
}: {
  area: "technical" | "financial";
  connection?: WafeqRow | undefined;
  connections: WafeqRow[];
  schools: WafeqRow[];
  filters: WafeqFilters;
  onConnection: (id: string) => void;
  onSchool: (id: string) => void;
  disabled?: boolean;
  delegated?: boolean;
  monitor?: WafeqRow | undefined;
  pending?: boolean;
  failed?: boolean;
}) {
  const status = String(connection?.["status"] ?? "");
  const read = approvalPresentation(monitor, pending, failed);
  const posting = connection?.["financial_posting_enabled"];
  return (
    <header
      data-testid="wafeq-workspace-header"
      className="space-y-4 rounded-xl border border-primary/20 bg-card p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            {area === "technical" ? "مركز التكاملات / وافق" : "المالية / وافق"}
          </p>
          <h2 className="text-xl font-bold">
            {area === "technical" ? "إدارة اتصال وافق" : "التكامل المحاسبي — وافق"}
          </h2>
        </div>
        <img src={WAFEQ_LOGO} alt="وافق" className="h-8 w-24 object-contain" />
      </div>
      <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <label className="grid gap-1 text-sm">
          الاتصال
          <select
            className={SELECT}
            disabled={disabled}
            value={String(connection?.["id"] ?? "")}
            onChange={(e) => onConnection(e.target.value)}
          >
            <option value="">اختر الاتصال</option>
            {connections.map((c) => (
              <option key={String(c["id"])} value={String(c["id"])}>
                {String(c["name"])}
              </option>
            ))}
          </select>
        </label>
        <WafeqSchoolPicker schools={schools} value={filters.wf_school ?? ""} onChange={onSchool} />
        {connection && !delegated && (
          <WafeqCrossLink area={area} filters={filters} connectionId={String(connection["id"])} />
        )}
      </div>
      {connection && (
        <>
          <WafeqConnectionIdentity connection={connection} />
          <dl aria-label="حالات الربط المستقلة" className="grid gap-3 border-t pt-3 sm:grid-cols-4">
            {[
              {
                label: "الاتصال",
                value: STATUS_LABELS[status as keyof typeof STATUS_LABELS] ?? "تعذر التحقق",
                ok: status === "connected",
              },
              {
                label: "تصريح القراءة",
                value: read,
                ok: read.startsWith("ساري"),
              },
              {
                label: "آخر اختبار",
                value: `${connection["last_test_ok"] === true ? "نجح" : connection["last_test_ok"] === false ? "لم ينجح" : "تعذر التحقق"} · ${fmt(connection["last_test_at"] as string | null)}`,
                ok: connection["last_test_ok"] === true,
              },
              {
                label: "الإرسال المالي",
                value:
                  posting === true
                    ? "مفتوح ضمن النطاق المعتمد"
                    : posting === false
                      ? "مغلق"
                      : "تعذر التحقق",
                ok: posting === true,
              },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-xs text-muted-foreground">{item.label}</dt>
                <dd className="mt-1 flex items-center gap-2 text-sm font-medium">
                  <span
                    aria-hidden
                    className={`size-2 shrink-0 rounded-full ${item.ok ? "bg-success" : "bg-muted-foreground"}`}
                  />
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            فتح الصفحات والبحث لا يرسل مستندات مالية.
            {delegated ? " إدارة الاتصال والتعيينات تتطلب مدير النظام." : ""}
          </p>
        </>
      )}
    </header>
  );
}
export function WafeqUnavailableConnection() {
  return (
    <p
      role="alert"
      className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive"
    >
      الاتصال المطلوب أو المحفوظ غير متاح أو غير مصرح به. اختر اتصالًا جديدًا؛ لم يتم التبديل إلى
      اتصال آخر.
    </p>
  );
}
export function WafeqCrossLink({
  area,
  filters,
  connectionId,
  panel = "overview",
  children,
}: {
  area: "technical" | "financial";
  filters: WafeqFilters;
  connectionId: string;
  panel?: string;
  children?: React.ReactNode;
}) {
  const cls =
    "inline-flex min-h-11 items-center rounded-md border px-4 py-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-ring";
  return area === "technical" ? (
    <Link
      className={cls}
      to="/app/finance"
      search={
        ((previous: Record<string, unknown>) => ({
          ...previous,
          ...filters,
          v: "wafeq",
          wf_connection: connectionId,
          wf_tab: panel,
        })) as never
      }
    >
      {children ?? "فتح التكامل المحاسبي"}
    </Link>
  ) : (
    <Link
      className={cls}
      to="/app/integrations"
      search={
        ((previous: Record<string, unknown>) => ({
          ...previous,
          ...filters,
          tab: "services",
          svc: "wafeq",
          wf_connection: connectionId,
          wf_tab: panel === "overview" ? "connection" : panel,
        })) as never
      }
    >
      {children ?? "فتح إعدادات الاتصال"}
    </Link>
  );
}
export function WafeqSchoolPicker({
  schools,
  value,
  onChange,
}: {
  schools: WafeqRow[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <label className="grid max-w-xl gap-1 text-sm">
      نطاق المدرسة
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">كل المدارس المصرح بها</option>
        {value && !schools.some((s) => s["id"] === value) && (
          <option value={value}>مدرسة غير متاحة — اختر نطاقًا جديدًا</option>
        )}
        {schools.map((s) => (
          <option key={String(s["id"])} value={String(s["id"])}>
            {String(s["name"])}
          </option>
        ))}
      </select>
    </label>
  );
}
