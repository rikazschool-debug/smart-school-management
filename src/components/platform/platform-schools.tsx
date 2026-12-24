import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowLeft, Building2, Search } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { arabicError, useSession } from "@/lib/session";
import { tr } from "@/i18n";

/** Platform owner: every group and its branches; opening one switches into that group's/branch's context (full group menu). */
export function PlatformSchools() {
  const { contexts, setActive } = useSession();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const orgs = useQuery({
    queryKey: ["platform-orgs"],
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_orgs");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  if (orgs.isLoading) return <LoadingState rows={3} />;
  if (orgs.error)
    return <ErrorState message={arabicError(orgs.error)} onRetry={() => orgs.refetch()} />;
  const term = q.trim();
  const rows = (orgs.data ?? [])
    .filter((o) => !o["is_test"])
    .filter(
      (o) =>
        !term ||
        String(o["name"]).includes(term) ||
        ((o["schools"] ?? []) as Row[]).some((s) => String(s["name"]).includes(term)),
    );
  function open(schoolId: string) {
    const c = contexts.find((x) => x.key === `admin:${schoolId}`);
    if (!c) return;
    setActive(c.key);
    void navigate({ to: "/app" });
  }
  return (
    <>
      <PageHeader title={tr("ws24.platformhome.551")} desc={tr("ws24.platformscho.590")} />
      <div className="relative mb-4 max-w-sm">
        <Search className="absolute start-3 top-2.5 size-4 text-muted-foreground" />
        <Input
          className="ps-9"
          placeholder={tr("ws24.platformscho.591")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {!rows.length ? (
        <EmptyState title={tr("ws24.platformscho.592")} />
      ) : (
        <div className="space-y-5">
          {rows.map((o) => {
            const sc = (o["schools"] ?? []) as Row[];
            const owner = ((o["owners"] ?? []) as Row[])[0];
            return (
              <section key={o["id"]} className="rounded-2xl border bg-card shadow-sm">
                <header className="flex flex-wrap items-center gap-3 border-b p-4">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary font-bold text-primary-foreground">
                    {String(o["name"]).slice(0, 1)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{o["name"]}</p>
                    <p className="text-xs text-muted-foreground">
                      {tr("ws24.platformhome.564")} {owner?.["name"] ?? tr("ws24.platformhome.558")}{" "}
                      · {sc.length} {tr("ws24.platformhome.565")}
                    </p>
                  </div>
                  <span
                    className={
                      "rounded-full px-2.5 py-0.5 text-xs font-semibold " +
                      (o["is_active"]
                        ? "bg-primary/10 text-primary"
                        : "bg-destructive/10 text-destructive")
                    }
                  >
                    {o["is_active"] ? tr("ws24.platformhome.559") : tr("ws24.platformhome.560")}
                  </span>
                  {sc[0] && (
                    <Button size="sm" onClick={() => open(sc[0]!["id"])}>
                      {tr("ws24.platformscho.593")}
                    </Button>
                  )}
                </header>
                {!sc.length ? (
                  <p className="p-4 text-sm text-muted-foreground">{tr("ws24.platformscho.594")}</p>
                ) : (
                  <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
                    {sc.map((s) => (
                      <button
                        key={s["id"]}
                        type="button"
                        onClick={() => open(s["id"])}
                        className="group flex items-center gap-3 rounded-xl border p-3 text-start transition hover:border-primary hover:shadow-sm"
                      >
                        <Building2 className="size-5 shrink-0 text-primary" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{s["name"]}</span>
                          <span className="block text-xs text-muted-foreground">
                            {s["city"] ?? "—"}
                            {!s["is_active"] && (
                              <span className="text-destructive">
                                {" "}
                                {tr("ws24.platformscho.595")}
                              </span>
                            )}
                          </span>
                        </span>
                        <ArrowLeft className="size-4 text-muted-foreground transition rtl:group-hover:-translate-x-1 ltr:group-hover:translate-x-1 group-hover:text-primary ltr:rotate-180" />
                      </button>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
