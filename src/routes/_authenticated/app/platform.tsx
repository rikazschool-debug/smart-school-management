import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { db, type Row } from "@/components/crud-page";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
} from "@/components/states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { arabicError, useSession } from "@/lib/session";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { askText } from "@/components/confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SECTION_LABELS, useOrgSections, type SectionKey } from "@/components/owner-portal";
import { tr } from "@/i18n";
import { loc } from "@/i18n/ws24";

export const Route = createFileRoute("/_authenticated/app/platform")({
  head: () => ({
    meta: [
      { title: tr("ws24.platform.1619") },
      { name: "description", content: tr("ws24.platform.1620") },
    ],
  }),
  component: Page,
});

function Page() {
  const { active } = useSession();
  const ok = active?.role === "platform_admin";
  const q = useQuery({
    queryKey: ["platform-orgs"],
    enabled: ok,
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_orgs");
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const [showTest, setShowTest] = useState(false);
  if (!ok) return <ForbiddenState />;
  const rows = (q.data ?? []).filter((o) => showTest || !o["is_test"]);
  const testCount = (q.data ?? []).filter((o) => o["is_test"]).length;
  return (
    <>
      <PageHeader title={tr("ws24.platform.1621")} desc={tr("ws24.platform.1622")} />
      <PlatformOverview />
      <CleanupHealth />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={tr("ws24.platform.1623")} />
      ) : (
        <div className="rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b p-3 text-sm">
            <span className="font-semibold">
              {tr("ws24.platform.1650")}
              {rows.length})
            </span>
            {testCount > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setShowTest((v) => !v)}>
                {showTest ? tr("ws24.platform.1624") : tr("ws24.platform.1625", { testCount })}
              </Button>
            )}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">{tr("ws24.platform.1651")}</TableHead>
                <TableHead className="text-start">{tr("ws24.platform.1652")}</TableHead>
                <TableHead className="text-start">{tr("ws24.platform.1653")}</TableHead>
                <TableHead className="text-start">{tr("ws24.calls.774")}</TableHead>
                <TableHead className="text-start">{tr("ws24.panels.226")}</TableHead>
                <TableHead className="text-start">{tr("ws24.permissions.1583")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((o) => (
                <TableRow key={o["id"]}>
                  <TableCell className="align-top font-semibold">
                    {o["name"]}
                    {o["is_test"] && (
                      <span className="ms-1 text-xs font-normal text-muted-foreground">
                        {tr("ws24.platform.1654")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="align-top text-sm">
                    {(o["owners"] ?? []).length ? (
                      (o["owners"] as Row[]).map((w, i) => (
                        <div key={i}>
                          {w["name"]}
                          <span className="block text-xs text-muted-foreground" dir="ltr">
                            {w["email"]}
                          </span>
                          <span className="block text-xs">
                            {tr("ws24.platform.1655")}{" "}
                            <span dir="ltr">{w["national_id"] ?? "—"}</span>{" "}
                            {tr("ws24.platform.1656")} <span dir="ltr">{w["phone"] ?? "—"}</span>
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="text-muted-foreground">{tr("ws24.platformhome.558")}</span>
                    )}
                  </TableCell>
                  <TableCell className="align-top text-sm">
                    <span className="font-semibold">{o["schools"]?.length ?? 0}</span>
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {((o["schools"] as Row[]) ?? []).map((s) => (
                        <li key={s["id"]}>
                          {s["name"]}
                          {s["city"] ? ` — ${s["city"]}` : ""}
                          {!s["is_active"] && (
                            <span className="text-destructive"> {tr("ws24.platform.1657")}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                  <TableCell>
                    {new Date(o["created_at"]).toLocaleDateString(loc("ar-SA"))}
                  </TableCell>
                  <TableCell>
                    {o["is_active"] ? tr("ws24.platformhome.559") : tr("ws24.platformhome.560")}
                  </TableCell>
                  <TableCell className="space-y-1">
                    <EditOrgDialog org={o} />
                    <SectionsDialog org={o} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

type Ov = Record<string, Record<string, { on: number; off: number }>>;
/** Platform-wide counts per section (no organization names or records). */
function PlatformOverview() {
  const q = useQuery({
    queryKey: ["platform-overview"],
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_overview");
      if (error) throw error;
      return data as Ov;
    },
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  const av = d["availability"] ?? {};
  const cards: {
    key: string;
    title: string;
    note?: string;
    items: [string, unknown][];
  }[] = [
    {
      key: "school_admin",
      title: tr("ws24.ownerportal.351"),
      items: [
        [tr("ws24.platform.1626"), d["schools"]?.["orgs"]],
        [tr("ws24.platform.1627"), d["schools"]?.["active"]],
        [tr("ws24.ownerportal.427"), d["schools"]?.["paused"]],
      ],
    },
    {
      key: "finance",
      title: tr("ws24.ownerportal.353"),
      items: [
        [tr("ws24.platform.1628"), d["finance"]?.["open_custodies"]],
        [tr("ws24.platform.1629"), d["finance"]?.["pending_requests"]],
      ],
    },
    {
      key: "operations",
      title: tr("ws24.platform.1630"),
      items: [
        [tr("ws24.platform.1631"), d["operations"]?.["school_open"]],
        [tr("ws24.platform.1632"), d["operations"]?.["bus_open"]],
        [tr("ws24.platform.1633"), d["operations"]?.["overdue"]],
        [tr("ws24.platform.1634"), d["operations"]?.["buses"]],
        [tr("ws24.platform.1635"), d["operations"]?.["buses_stopped"]],
      ],
    },
    {
      key: "hr",
      title: tr("ws24.ownerportal.355"),
      note: tr("ws24.permtree.538"),
      items: [],
    },
    {
      key: "users",
      title: tr("ws24.platform.1636"),
      items: [
        [tr("ws24.platform.1637"), d["users"]?.["staff"]],
        [tr("ws24.calls.684"), d["users"]?.["guardians"]],
        [tr("ws24.panels.185"), d["users"]?.["students"]],
        [tr("ws24.platform.1638"), d["users"]?.["pending_invites"]],
      ],
    },
  ];
  return (
    <section className="mb-6" aria-label={tr("ws24.platform.1639")}>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="font-bold">{tr("ws24.platform.1658")}</h2>
        <span className="text-xs text-muted-foreground">
          {tr("ws24.platform.1659")} {t(d["at"])}
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((c) => (
          <div key={c.key} className="rounded-xl border bg-card p-4 text-sm">
            <p className="font-semibold">
              {c.title}{" "}
              {c.note && (
                <span className="text-xs font-normal text-muted-foreground">({c.note})</span>
              )}
            </p>
            {av[c.key] && (
              <p className="mt-0.5 text-xs text-muted-foreground">
                {tr("ws24.platform.1660")} {av[c.key]?.["on"]} {tr("ws24.platform.1661")}{" "}
                {av[c.key]?.["off"]}
              </p>
            )}
            {c.items.length ? (
              <dl className="mt-3 grid grid-cols-2 gap-2">
                {c.items.map(([l, v]) => (
                  <div key={l} className="rounded-lg bg-secondary/50 px-3 py-2">
                    <dd className="font-display text-lg leading-none">{String(v ?? 0)}</dd>
                    <dt className="mt-1 text-xs text-muted-foreground">{l}</dt>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-3 text-muted-foreground">{tr("ws24.platform.1662")}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

const KIND: Record<string, string> = {
  get stale() {
    return tr("ws24.platform.1640");
  },
  get stuck() {
    return tr("ws24.platform.1641");
  },
  get failing() {
    return tr("ws24.platform.1642");
  },
};
const t = (v: unknown) => (v ? new Date(String(v)).toLocaleString(loc("ar")) : "—");

/** Live state of the scheduled file cleanup; checked independently every hour by its own scheduled monitor. */
function CleanupHealth() {
  const q = useQuery({
    queryKey: ["cleanup-health"],
    queryFn: async () => {
      const { data, error } = await db.rpc("cleanup_health");
      if (error) throw error;
      return data as Row;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const h = q.data!;
  const last = h["last_run"] as Row | null;
  const alerts = (h["open_alerts"] ?? []) as Row[];
  return (
    <section className="mb-6 rounded-xl border bg-card p-4 text-sm">
      <h2 className="mb-2 font-bold">{tr("ws24.platform.1663")}</h2>
      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{tr("ws24.platform.1664")}</dt>
          <dd>{t(h["last_start"])}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr("ws24.platform.1665")}</dt>
          <dd>{t(h["last_success"])}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr("ws24.platform.1666")}</dt>
          <dd>{t(h["last_failure"])}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr("ws24.platform.1667")}</dt>
          <dd>
            {last
              ? tr("ws24.platform.1643", {
                  v0: last["marked"],
                  v1: last["rows_removed"],
                  v2: last["delete_requests"],
                  v3: last["failed"],
                })
              : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{tr("ws24.platform.1668")}</dt>
          <dd>{String(h["stuck_files"] ?? 0)}</dd>
        </div>
      </dl>
      <p className={"mt-3 " + (alerts.length ? "text-destructive" : "text-muted-foreground")}>
        {alerts.length
          ? alerts
              .map((a) =>
                tr("ws24.platform.1644", {
                  v0: KIND[a["kind"]] ?? a["kind"],
                  v1: t(a["opened_at"]),
                }),
              )
              .join(" • ")
          : tr("ws24.platform.1645")}
      </p>
    </section>
  );
}

/** Per-organization section availability. Toggling needs a reason; history is append-only on the server. */
function SectionsDialog({ org }: { org: Row }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const s = useOrgSections(open ? org["id"] : null);
  const log = useQuery({
    queryKey: ["section-log", org["id"]],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await db.rpc("platform_section_log", {
        _org: org["id"],
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  async function toggle(k: SectionKey, enabled: boolean) {
    const reason = await askText(
      tr("ws24.platform.1647", {
        v0: enabled ? tr("ws24.keys.30") : tr("ws24.platform.1646"),
        v1: SECTION_LABELS[k],
      }),
      {
        required: true,
        ok: enabled ? tr("ws24.keys.30") : tr("ws24.platform.1646"),
      },
    );
    if (!reason) return;
    const { error } = await db.rpc("platform_set_section", {
      _org: org["id"],
      _section: k,
      _enabled: enabled,
      _reason: reason,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    toast.success(tr("ws24.calls.728"));
    qc.invalidateQueries({ queryKey: ["org-sections", org["id"]] });
    log.refetch();
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {tr("ws24.platform.1669")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {tr("ws24.platform.1670")} {org["name"]}
          </DialogTitle>
        </DialogHeader>
        {s.isLoading ? (
          <LoadingState rows={2} />
        ) : s.error ? (
          <ErrorState message={arabicError(s.error)} />
        ) : (
          <ul className="divide-y rounded-xl border">
            {(Object.keys(SECTION_LABELS) as SectionKey[]).map((k) => {
              const r = s.data?.[k];
              const on = r?.["enabled"] !== false;
              return (
                <li key={k} className="flex items-center gap-3 p-3 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">
                      {SECTION_LABELS[k]}{" "}
                      {k === "hr" && (
                        <span className="text-xs font-normal text-muted-foreground">
                          {tr("ws24.platform.1671")}
                        </span>
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {on ? tr("ws24.whatsappextr.1363") : tr("ws24.permissions.1585")}
                      {r?.["reason"] ? ` — ${r["reason"]}` : ""}
                      {r?.["changed_at"]
                        ? ` • ${r["changed_by_name"] ?? ""} ${t(r["changed_at"])}`
                        : ""}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant={on ? "outline" : "default"}
                    onClick={() => toggle(k, !on)}
                  >
                    {on ? tr("ws24.platform.1646") : tr("ws24.keys.30")}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
        <h3 className="mt-2 text-sm font-bold">{tr("ws24.permissions.1544")}</h3>
        <ul className="max-h-48 space-y-1 overflow-auto text-xs text-muted-foreground">
          {!log.data?.length ? (
            <li>{tr("ws24.resources.317")}</li>
          ) : (
            log.data.map((l, i) => (
              <li key={i}>
                {t(l["at"])} — {l["actor"]}: {SECTION_LABELS[l["section"] as SectionKey]}{" "}
                {l["after"] ? tr("ws24.panels.166") : tr("ws24.platform.1648")} ({l["reason"]})
              </li>
            ))
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Platform owner edits the organization name and its owner's name, ID number and mobile (used for ID + code sign-in). Saved only via platform_org_save. */
function EditOrgDialog({ org }: { org: Row }) {
  const qc = useQueryClient();
  const owner = ((org["owners"] ?? []) as Row[])[0];
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", owner: "", nid: "", phone: "" });
  const [busy, setBusy] = useState(false);
  function start(v: boolean) {
    if (v)
      setF({
        name: org["name"] ?? "",
        owner: owner?.["name"] === "—" ? "" : (owner?.["name"] ?? ""),
        nid: owner?.["national_id"] ?? "",
        phone: owner?.["phone"] ?? "",
      });
    setOpen(v);
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await db.rpc("platform_org_save", {
      _org: org["id"],
      _name: f.name,
      _owner: owner?.["user_id"] ?? null,
      _owner_name: f.owner,
      _nid: f.nid,
      _phone: f.phone,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("ws24.platform.1649"));
    setOpen(false);
    void qc.invalidateQueries({ queryKey: ["platform-orgs"] });
  }
  return (
    <Dialog open={open} onOpenChange={start}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          {tr("ws24.platform.1672")}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {tr("ws24.platform.1673")} {org["name"]}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="o-name">{tr("ws24.platform.1674")}</Label>
            <Input
              id="o-name"
              value={f.name}
              maxLength={150}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
          </div>
          {owner ? (
            <>
              <p className="pt-2 text-sm font-semibold">
                {tr("ws24.platform.1675")}{" "}
                <span className="text-xs font-normal text-muted-foreground" dir="ltr">
                  {owner["email"]}
                </span>
              </p>
              <div className="space-y-1">
                <Label htmlFor="o-owner">{tr("ws24.platform.1676")}</Label>
                <Input
                  id="o-owner"
                  value={f.owner}
                  maxLength={120}
                  onChange={(e) => setF({ ...f, owner: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="o-nid">{tr("ws24.platform.1677")}</Label>
                <Input
                  id="o-nid"
                  dir="ltr"
                  inputMode="numeric"
                  maxLength={10}
                  value={f.nid}
                  onChange={(e) => setF({ ...f, nid: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="o-phone">{tr("ws24.platform.1678")}</Label>
                <Input
                  id="o-phone"
                  dir="ltr"
                  inputMode="tel"
                  maxLength={16}
                  placeholder="05xxxxxxxx"
                  value={f.phone}
                  onChange={(e) => setF({ ...f, phone: e.target.value })}
                />
              </div>
              <p className="text-xs text-muted-foreground">{tr("ws24.platform.1679")}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{tr("ws24.platform.1680")}</p>
          )}
          <Button className="w-full" disabled={busy}>
            {busy ? tr("ws24.schoolprofil.633") : tr("ws24.panels.235")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
