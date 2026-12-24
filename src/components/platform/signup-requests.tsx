import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { askText } from "@/components/confirm";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { arabicError } from "@/lib/session";
import { tr } from "@/i18n";
import { loc } from "@/i18n/ws24";

const ST: Record<string, string> = {
  get new() {
    return tr("ws24.platformhome.546");
  },
  get contacted() {
    return tr("ws24.platformhome.547");
  },
  get accepted() {
    return tr("ws24.platformhome.548");
  },
  get rejected() {
    return tr("ws24.panels.173");
  },
};
const STG: Record<string, string> = {
  get kg() {
    return tr("ws24.signupreques.615");
  },
  get primary() {
    return tr("ws24.signupreques.616");
  },
  get middle() {
    return tr("ws24.signupreques.617");
  },
  get secondary() {
    return tr("ws24.signupreques.618");
  },
  get intl() {
    return tr("ws24.signupreques.619");
  },
};

/** Platform owner: public school-registration requests, newest first. */
export function SignupRequests() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["signup-requests"],
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_signup_requests");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  async function setStatus(r: Row, status: string) {
    const note = await askText(
      tr("ws24.signupreques.620", { v0: r["ref"], v1: ST[status] ?? "" }),
      { long: true },
    );
    if (note === null) return;
    const { error } = await db.rpc("platform_signup_set", {
      _id: r["id"],
      _status: status,
      _note: note ?? "",
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    toast.success(tr("ws24.signupreques.621"));
    qc.invalidateQueries({ queryKey: ["signup-requests"] });
  }
  const rows = q.data ?? [];
  const fresh = rows.filter((r) => r["status"] === "new").length;
  return (
    <section className="mb-6 rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b p-3 text-sm">
        <span className="font-semibold">
          {tr("ws24.signupreques.624")}
          {rows.length})
          {fresh > 0 && (
            <span className="ms-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
              {fresh} {tr("ws24.platformhome.546")}
            </span>
          )}
        </span>
      </div>
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={tr("ws24.signupreques.622")} />
      ) : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r["id"]} className="grid gap-2 p-4 text-sm md:grid-cols-[110px_1fr_auto]">
              <div>
                <p className="font-display text-lg text-primary" dir="ltr">
                  {r["ref"]}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(r["created_at"]).toLocaleDateString(loc("ar-SA"))}
                </p>
              </div>
              <div className="space-y-1">
                <p className="font-semibold">
                  {r["org_name"]}
                  {r["city"] ? ` — ${r["city"]}` : ""}
                </p>
                <p>
                  {r["contact_name"]}
                  {r["job_title"] ? ` (${r["job_title"]})` : ""} •{" "}
                  <span dir="ltr">{r["phone"]}</span>
                  {r["email"] ? (
                    <>
                      {" "}
                      • <span dir="ltr">{r["email"]}</span>
                    </>
                  ) : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tr("ws24.signupreques.625")} {r["schools_count"] ?? "—"}{" "}
                  {tr("ws24.signupreques.626")} {r["students_count"] ?? "—"}{" "}
                  {tr("ws24.signupreques.627")}{" "}
                  {(r["stages"] as string[]).map((s) => STG[s]).join(tr("ws24.panels.201")) || "—"}
                </p>
                {r["notes"] && <p className="rounded bg-muted p-2 text-xs">{r["notes"]}</p>}
                {r["admin_note"] && (
                  <p className="text-xs">
                    {tr("ws24.signupreques.628")} {r["admin_note"]}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-start gap-1 md:flex-col">
                <span className="rounded-full border px-2 py-0.5 text-xs">{ST[r["status"]]}</span>
                {(["contacted", "accepted", "rejected"] as const)
                  .filter((s) => s !== r["status"])
                  .map((s) => (
                    <Button key={s} size="sm" variant="ghost" onClick={() => setStatus(r, s)}>
                      {ST[s]}
                    </Button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** /app/signup-requests page (platform admin only; RPCs re-check). */
export function SignupRequestsPage() {
  const { active } = useSession();
  if (active?.role !== "platform_admin") return <ForbiddenState />;
  return (
    <>
      <PageHeader title={tr("ws24.platformhome.566")} desc={tr("ws24.signupreques.623")} />
      <SignupRequests />
    </>
  );
}
