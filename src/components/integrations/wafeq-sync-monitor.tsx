import { WafeqSection as Card, WafeqRecords } from "./wafeq-ui";
import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { ask } from "@/components/confirm";
import { getWafeqSyncMonitor, setWafeqAutoSync } from "@/lib/wafeq.functions";
import { syncLabel, syncSummary, type SyncStat } from "@/lib/wafeq-sync-stats";
import { readApprovalIsCurrent } from "@/lib/wafeq/read-approval-duration";
import { fmt } from "./shared";

type Run = {
  id: string;
  trigger: string;
  started_at: string;
  finished_at: string | null;
  ok: boolean | null;
  stats: Record<string, SyncStat>;
  error: string | null;
};
type Props = {
  defaultOpen?: boolean;
  onOpenDocument?: (resource?: string, id?: string) => void;
  orgId: string;
  connectionId: string;
  owner: boolean;
  busy: boolean;
  run: (work: () => Promise<unknown>, message?: string) => Promise<void>;
};
const TRIGGER: Record<string, string> = {
  manual: "يدوية",
  auto: "تلقائية",
  periodic: "تلقائية",
};
/** Polls the sync monitor once a minute; when a new run finishes, every open Wafeq list refetches. */
export function useWafeqLiveRefresh(orgId: string, connectionId: string, enabled: boolean) {
  const get = useServerFn(getWafeqSyncMonitor);
  const cache = useQueryClient();
  const q = useQuery({
    queryKey: ["wafeq-monitor", orgId, connectionId],
    enabled: enabled && !!connectionId,
    queryFn: () => get({ data: { orgId, connectionId } }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const runs = (q.data?.["runs"] ?? []) as unknown as Run[];
  const latest = runs.find((r) => r.finished_at)?.id;
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (latest && seen.current && latest !== seen.current)
      void cache.invalidateQueries({ queryKey: ["wafeq", orgId] });
    seen.current = latest;
  }, [latest, cache, orgId]);
  return q;
}
/** Sync monitor; polls once a minute and refreshes open lists when a new run finishes. */
export function WafeqSyncMonitor(p: Props) {
  const toggle = useServerFn(setWafeqAutoSync);
  const base = { orgId: p.orgId, connectionId: p.connectionId };
  const q = useWafeqLiveRefresh(p.orgId, p.connectionId, true);
  const m = (q.data ?? {}) as Record<string, unknown>;
  const runs = (m["runs"] ?? []) as Run[];
  const enabled = m["sync_enabled"] === true;
  const expires = m["approval_expires_at"] as string | null | undefined;
  const indefinite = m["approval_duration"] === "until_revoked" && expires === null;
  const expired = !readApprovalIsCurrent({
    duration: m["approval_duration"],
    expiresAt: expires ?? null,
  });
  const last = runs[0];
  return (
    <Card title="مراقبة المزامنة" defaultOpen={p.defaultOpen ?? false}>
      <Button
        variant="outline"
        onClick={() => {
          if (p.onOpenDocument) {
            p.onOpenDocument();
            return;
          }
          const root = document.getElementById("wafeq-document-register");
          root?.scrollIntoView({ block: "start", behavior: "smooth" });
        }}
      >
        عرض المستندات المقروءة والمطابقة
      </Button>
      <p className="text-xs text-muted-foreground">
        أعداد الدورة أدناه مستقلة عن الحالة المالية. قائمة المستندات تعرض الوضع الحالي؛ المعرفات
        أدناه تُسجل بعد حفظ الصفحة في الدورات الجديدة؛ السجلات القديمة لا تُستكمل بالتخمين، ووقت
        المزامنة لا يثبت المنشأ.
      </p>
      {q.isError ? (
        <p className="text-sm text-destructive">تعذر تحميل حالة المزامنة.</p>
      ) : (
        <>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt>المزامنة التلقائية</dt>
            <dd>
              {enabled
                ? expired
                  ? "مفعّلة لكنها متوقفة: تصريح القراءة منتهٍ"
                  : "مفعّلة كل 10 دقائق من الخادم"
                : "متوقفة"}
            </dd>
            <dt>تصريح القراءة</dt>
            <dd>
              {indefinite
                ? "مستمر حتى الإلغاء"
                : expires
                  ? `${expired ? "انتهى" : "ساري حتى"} ${fmt(expires)}`
                  : "لا يوجد"}
            </dd>
            <dt>آخر مزامنة ناجحة</dt>
            <dd>{m["last_success_at"] ? fmt(String(m["last_success_at"])) : "لم تتم بعد"}</dd>
            <dt>المزامنة التالية</dt>
            <dd>
              {enabled && !expired && m["next_attempt_at"]
                ? fmt(String(m["next_attempt_at"]))
                : enabled && !expired
                  ? "خلال دقائق"
                  : "—"}
            </dd>
            <dt>آخر نتيجة</dt>
            <dd>
              {last
                ? `${last.ok === false ? "فشلت" : last.ok ? "نجحت" : "جارية"} — ${syncSummary(last.stats)}${last.error && !Object.values(last.stats ?? {}).some((s) => s.reason) ? ` — ${last.error}` : ""}`
                : "—"}
            </dd>
            <dt>مراجع أُزيلت من وافق</dt>
            <dd>{String(m["removed"] ?? 0)} (تُخفى من القوائم وتبقى في السجلات والتعيينات)</dd>
          </dl>
          {p.owner && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant={enabled ? "outline" : "default"}
                disabled={p.busy}
                onClick={() =>
                  void p.run(async () => {
                    if (
                      !(await ask(
                        enabled
                          ? "إيقاف المزامنة التلقائية لهذا الاتصال؟"
                          : "تفعيل المزامنة التلقائية كل 10 دقائق للقراءة فقط طوال مدة تصريح القراءة؟",
                      ))
                    )
                      return null;
                    await toggle({ data: { ...base, enabled: !enabled } });
                    await q.refetch();
                    return enabled
                      ? "أُوقفت المزامنة التلقائية."
                      : "فُعّلت المزامنة التلقائية؛ تبدأ أول دورة خلال دقيقة.";
                  })
                }
              >
                {enabled ? "إيقاف المزامنة التلقائية" : "تفعيل المزامنة التلقائية"}
              </Button>
            </div>
          )}
          {runs.length > 0 &&
            (p.defaultOpen ? (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground">
                      <th className="p-2 text-start">الوقت</th>
                      <th className="p-2 text-start">النوع</th>
                      <th className="p-2 text-start">النتيجة</th>
                      <th className="p-2 text-start">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.id} className="border-t align-top">
                        <td className="p-2 whitespace-nowrap">{fmt(r.started_at)}</td>
                        <td className="p-2">{TRIGGER[r.trigger] ?? r.trigger}</td>
                        <td className="p-2">{r.ok === null ? "جارية" : r.ok ? "نجحت" : "فشلت"}</td>
                        <td className="p-2">
                          {syncSummary(r.stats)}
                          <div className="text-xs text-muted-foreground">
                            {Object.entries(r.stats ?? {})
                              .filter(
                                ([, s]) => (s.new ?? 0) + (s.updated ?? 0) + (s.removed ?? 0) > 0,
                              )
                              .map(
                                ([k, s]) =>
                                  `${syncLabel(k)}: +${s.new ?? 0} / ~${s.updated ?? 0} / −${s.removed ?? 0}`,
                              )
                              .join(" · ")}
                          </div>
                          {Object.entries(r.stats ?? {}).flatMap(([resource, stat]) =>
                            (stat.documents ?? []).map((doc) => (
                              <Button
                                key={`${resource}:${doc.id}`}
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                  p.onOpenDocument
                                    ? p.onOpenDocument(resource, doc.id)
                                    : window.dispatchEvent(
                                        new CustomEvent("wafeq-document-open", {
                                          detail: {
                                            connectionId: p.connectionId,
                                            resource,
                                            id: doc.id,
                                          },
                                        }),
                                      )
                                }
                              >
                                {doc.change === "new" ? "مستند جديد" : "مستند محدث"} — فتح التفاصيل
                              </Button>
                            )),
                          )}
                          {Object.values(r.stats ?? {}).some((s) => s.documentsTruncated) && (
                            <p className="text-xs">عُرضت أول1000 معرف؛ القائمة ليست كاملة.</p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <WafeqRecords label="عرض سجل المزامنة">
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-muted-foreground">
                        <th className="p-2 text-start">الوقت</th>
                        <th className="p-2 text-start">النوع</th>
                        <th className="p-2 text-start">النتيجة</th>
                        <th className="p-2 text-start">التفاصيل</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.map((r) => (
                        <tr key={r.id} className="border-t align-top">
                          <td className="p-2 whitespace-nowrap">{fmt(r.started_at)}</td>
                          <td className="p-2">{TRIGGER[r.trigger] ?? r.trigger}</td>
                          <td className="p-2">
                            {r.ok === null ? "جارية" : r.ok ? "نجحت" : "فشلت"}
                          </td>
                          <td className="p-2">
                            {syncSummary(r.stats)}
                            <div className="text-xs text-muted-foreground">
                              {Object.entries(r.stats ?? {})
                                .filter(
                                  ([, s]) => (s.new ?? 0) + (s.updated ?? 0) + (s.removed ?? 0) > 0,
                                )
                                .map(
                                  ([k, s]) =>
                                    `${syncLabel(k)}: +${s.new ?? 0} / ~${s.updated ?? 0} / −${s.removed ?? 0}`,
                                )
                                .join(" · ")}
                            </div>
                            {Object.entries(r.stats ?? {}).flatMap(([resource, stat]) =>
                              (stat.documents ?? []).map((doc) => (
                                <Button
                                  key={`${resource}:${doc.id}`}
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    p.onOpenDocument
                                      ? p.onOpenDocument(resource, doc.id)
                                      : window.dispatchEvent(
                                          new CustomEvent("wafeq-document-open", {
                                            detail: {
                                              connectionId: p.connectionId,
                                              resource,
                                              id: doc.id,
                                            },
                                          }),
                                        )
                                  }
                                >
                                  {doc.change === "new" ? "مستند جديد" : "مستند محدث"} — فتح
                                  التفاصيل
                                </Button>
                              )),
                            )}
                            {Object.values(r.stats ?? {}).some((s) => s.documentsTruncated) && (
                              <p className="text-xs">عُرضت أول1000 معرف؛ القائمة ليست كاملة.</p>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </WafeqRecords>
            ))}
        </>
      )}
    </Card>
  );
}
