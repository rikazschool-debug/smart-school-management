import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  ClipboardList,
  Inbox,
  ShieldCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { tr } from "@/i18n";

const STATUS: Record<string, string> = {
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

/** Platform owner home: real totals from platform_orgs / platform_overview / platform_signup_requests (all platform-admin-only RPCs). */
export function PlatformHome() {
  const orgs = useQuery({
    queryKey: ["platform-orgs"],
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_orgs");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const ov = useQuery({
    queryKey: ["platform-overview"],
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_overview");
      if (error) throw error;
      return data as Row;
    },
  });
  const req = useQuery({
    queryKey: ["signup-requests"],
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_signup_requests");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  if (orgs.isLoading || ov.isLoading) return <LoadingState rows={3} />;
  const err = orgs.error ?? ov.error;
  if (err)
    return (
      <ErrorState
        message={arabicError(err)}
        onRetry={() => {
          orgs.refetch();
          ov.refetch();
        }}
      />
    );
  const real = (orgs.data ?? []).filter((o) => !o["is_test"]);
  const schools = real.flatMap((o) => (o["schools"] ?? []) as Row[]);
  const u = (ov.data?.["users"] ?? {}) as Row;
  const reqs = req.data ?? [];
  const fresh = reqs.filter((r) => r["status"] === "new");

  const stats: {
    label: string;
    value: number;
    sub: string;
    icon: LucideIcon;
    to: string;
    main?: boolean;
  }[] = [
    {
      label: tr("ws24.platformhome.549"),
      value: real.length,
      sub: tr("ws24.platformhome.550", {
        v0: real.filter((o) => o["is_active"]).length,
      }),
      icon: ShieldCheck,
      to: "/app/platform",
      main: true,
    },
    {
      label: tr("ws24.platformhome.551"),
      value: schools.length,
      sub: tr("ws24.platformhome.552", {
        v0: schools.filter((s) => !s["is_active"]).length,
      }),
      icon: Building2,
      to: "/app/schools",
    },
    {
      label: tr("ws24.platformhome.553"),
      value: fresh.length,
      sub: tr("ws24.platformhome.554", { length: reqs.length }),
      icon: Inbox,
      to: "/app/signup-requests",
    },
    {
      label: tr("ws24.platformhome.555"),
      value: Number(u["staff"] ?? 0) + Number(u["guardians"] ?? 0) + Number(u["students"] ?? 0),
      sub: tr("ws24.platformhome.556", {
        v0: u["staff"] ?? 0,
        v1: u["students"] ?? 0,
      }),
      icon: UsersRound,
      to: "/app/platform",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((s) => (
          <Link
            key={s.label}
            to={s.to}
            className={
              "group relative overflow-hidden rounded-2xl border p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md " +
              (s.main ? "bg-primary text-primary-foreground" : "bg-card")
            }
          >
            <s.icon className={"absolute -bottom-3 -start-3 size-20 opacity-10"} />
            <div className="flex items-center gap-2 text-sm font-semibold">
              <s.icon className="size-4" />
              {s.label}
            </div>
            <p className="mt-3 font-display text-4xl leading-none">{s.value}</p>
            <p
              className={
                "mt-2 text-xs " + (s.main ? "text-primary-foreground/80" : "text-muted-foreground")
              }
            >
              {s.sub}
            </p>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-2xl border bg-card shadow-sm lg:col-span-2">
          <header className="flex items-center justify-between border-b p-4">
            <h2 className="font-bold">{tr("ws24.platformhome.561")}</h2>
            <Link
              to="/app/platform"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              {tr("ws24.platformhome.562")} <ArrowLeft className="size-4 ltr:rotate-180" />
            </Link>
          </header>
          {!real.length ? (
            <p className="p-6 text-sm text-muted-foreground">{tr("ws24.platformhome.563")}</p>
          ) : (
            <ul className="divide-y">
              {real.slice(0, 8).map((o) => {
                const sc = (o["schools"] ?? []) as Row[];
                const owner = ((o["owners"] ?? []) as Row[])[0];
                return (
                  <li key={o["id"]} className="flex items-center gap-3 p-4">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary font-bold text-primary">
                      {String(o["name"] ?? tr("ws24.platformhome.557")).slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{o["name"]}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {tr("ws24.platformhome.564")}{" "}
                        {owner?.["name"] ?? tr("ws24.platformhome.558")} · {sc.length}{" "}
                        {tr("ws24.platformhome.565")}
                        {sc.length
                          ? ` — ${sc.map((s) => s["name"]).join(tr("ws24.panels.201"))}`
                          : ""}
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
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border bg-card shadow-sm">
          <header className="flex items-center justify-between border-b p-4">
            <h2 className="flex items-center gap-2 font-bold">
              <ClipboardList className="size-4 text-primary" />
              {tr("ws24.platformhome.566")}
            </h2>
            <Link
              to="/app/signup-requests"
              className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
            >
              {tr("ws24.panels.237")} <ArrowLeft className="size-4 ltr:rotate-180" />
            </Link>
          </header>
          {req.isLoading ? (
            <LoadingState rows={2} />
          ) : !reqs.length ? (
            <p className="p-6 text-sm text-muted-foreground">{tr("ws24.platformhome.567")}</p>
          ) : (
            <ul className="divide-y">
              {reqs.slice(0, 6).map((r) => (
                <li key={r["id"]} className="p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{r["org_name"]}</span>
                    <span className="text-xs text-muted-foreground" dir="ltr">
                      {r["ref"]}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {r["contact_name"]} · {r["city"] ?? "—"}
                    </span>
                    <span
                      className={
                        "rounded-full px-2 py-0.5 " +
                        (r["status"] === "new"
                          ? "bg-accent text-accent-foreground"
                          : "bg-secondary")
                      }
                    >
                      {STATUS[r["status"]] ?? r["status"]}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
