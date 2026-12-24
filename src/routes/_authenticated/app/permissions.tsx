import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { ErrorState, ForbiddenState, LoadingState, PageHeader, Section } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import { PeoplePicker } from "@/components/people-picker";
import { arabicError, useSession } from "@/lib/session";
import { permissionRoleLabel, ROLE_LABELS, type Role } from "@/lib/roles";
import { PermTree } from "@/components/perm-tree";
import { PersonPanel, confirmDiscard } from "@/components/perm-person";
import { StaffWizard } from "@/components/staff-wizard";
import { PasswordInput } from "@/components/password-input";
import { resetStaffPassword } from "@/lib/accounts.functions";
import { useServerFn } from "@tanstack/react-start";
import { BASE_TABS, peopleForTab, type PermPerson } from "@/lib/perm-tabs";
import { menuOrderedCatalog } from "@/lib/perm-order";
import { tr } from "@/i18n";
import { arw, loc } from "@/i18n/ws24";

export const Route = createFileRoute("/_authenticated/app/permissions")({
  head: () => ({
    meta: [
      { title: tr("ws24.permissions.1539") },
      { name: "description", content: tr("ws24.permissions.1540") },
      { property: "og:title", content: tr("ws24.permissions.1539") },
      { property: "og:description", content: tr("ws24.permissions.1541") },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

type Sec = {
  key: string;
  label: string;
  parent: string;
  actions: string[];
  scopes: string[];
  labels?: Record<string, string>;
  sensitive?: boolean;
};
type Catalog = {
  areas: { key: string; label: string; soon?: boolean }[];
  sections: Sec[];
  actions: Record<string, string>;
  scopes: Record<string, string>;
  locked: string[];
};
type Grant = { section: string; action: string; scope: string };
const actLabel = (c: Catalog, section: string, a: string) =>
  c.sections.find((s) => s.key === section)?.labels?.[a] ?? c.actions[a];
const grantText = (c: Catalog, gs: Grant[]) =>
  gs
    .map((g) => `${actLabel(c, g.section, g.action)} (${c.scopes[g.scope]})`)
    .join(tr("ws24.panels.201"));

async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown;
}

function Page() {
  const { active } = useSession();
  if (!active) return null;
  if (active.role !== "org_owner" || !active.orgId) return <ForbiddenState />;
  return (
    <>
      <PageHeader title={tr("ws24.ownerportal.420")} desc={tr("ws24.permissions.1542")} />
      <p className="mb-4 text-sm">
        <Link to="/app/members" className="text-primary underline">
          {tr("ws24.permissions.1587")}
        </Link>{" "}
        {tr("ws24.permissions.1588")}
      </p>
      <Tabs org={active.orgId} school={active.schoolId} />
    </>
  );
}

function Tabs({ org, school }: { org: string; school: string | null }) {
  const cat = useCatalog();
  const [tab, setTab] = useState<"users" | "roles" | "log">("users");
  const [sub, setSub] = useState<"actions" | "templates">("actions");
  const [wiz, setWiz] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const gt = (g: Grant[]) => (cat.data ? grantText(cat.data, g) : "");
  const T = (k: string, label: string, on: boolean, fn: () => void) => (
    <button
      key={k}
      type="button"
      role="tab"
      aria-selected={on}
      onClick={fn}
      className={
        "min-h-9 rounded-lg px-4 text-sm " +
        (on ? "bg-primary font-semibold text-primary-foreground" : "hover:bg-muted")
      }
    >
      {label}
    </button>
  );
  return (
    <div className="space-y-5">
      <div role="tablist" className="flex flex-wrap gap-1 rounded-xl border bg-card p-1">
        {T("users", tr("ws24.permissions.1543"), tab === "users", () => setTab("users"))}
        {T("roles", tr("ws24.ownerportal.424"), tab === "roles", () => setTab("roles"))}
        {T("log", tr("ws24.permissions.1544"), tab === "log", () => setTab("log"))}
      </div>
      {tab === "users" && cat.data && <UsersBySection org={org} c={cat.data} />}
      {tab === "roles" && (
        <div className="space-y-4">
          <div role="tablist" className="flex flex-wrap gap-2">
            {[
              ["actions", tr("ws24.permissions.1545")],
              ["templates", tr("ws24.permissions.1546")],
            ].map(([k, l]) => (
              <Button
                key={k}
                size="sm"
                role="tab"
                aria-selected={sub === k}
                variant={sub === k ? "default" : "outline"}
                onClick={() => setSub(k as "actions" | "templates")}
              >
                {l}
              </Button>
            ))}
          </div>
          {sub === "templates" ? (
            <Roles org={org} />
          ) : wiz && cat.data ? (
            <StaffWizard
              org={org}
              school={school}
              grantText={gt}
              catalog={cat.data as never}
              onCancel={() => setWiz(false)}
              onDone={(uid) => {
                setWiz(false);
                setFocus(uid);
              }}
            />
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setWiz(true)}
                  className="rounded-xl border bg-card p-4 text-start hover:border-primary/40"
                >
                  <span className="block font-bold">{tr("ws24.permissions.1589")}</span>
                  <span className="text-xs text-muted-foreground">
                    {tr("ws24.permissions.1590")}
                  </span>
                </button>
                <a
                  href="#edit-staff"
                  className="rounded-xl border bg-card p-4 text-start hover:border-primary/40"
                >
                  <span className="block font-bold">{tr("ws24.permissions.1591")}</span>
                  <span className="text-xs text-muted-foreground">
                    {tr("ws24.permissions.1592")}
                  </span>
                </a>
              </div>
              <div id="edit-staff">
                <People key={focus ?? ""} org={org} school={school} initialUser={focus} />
              </div>
            </>
          )}
        </div>
      )}
      {tab === "log" && <Log org={org} />}
    </div>
  );
}

function useDisabled(org: string) {
  return useQuery({
    queryKey: ["perm-disabled", org],
    queryFn: async () => (await call("perm_disabled_areas", { _org: org })) as string[],
  });
}

function useCatalog() {
  return useQuery({
    queryKey: ["perm-catalog"],
    queryFn: async () =>
      menuOrderedCatalog((await call("perm_catalog", {})) as never) as unknown as Catalog,
  });
}

function Roles({ org }: { org: string }) {
  const qc = useQueryClient();
  const cat = useCatalog();
  const roles = useQuery({
    queryKey: ["perm-roles", org],
    queryFn: async () => (await call("perm_roles_list", { _org: org })) as Row[],
  });
  const [edit, setEdit] = useState<{
    id: string | null;
    name: string;
    description: string;
    grants: Grant[];
  } | null>(null);
  const dis = useDisabled(org);
  if (roles.isLoading || cat.isLoading) return <LoadingState />;
  if (roles.error || cat.error)
    return <ErrorState message={arabicError(roles.error ?? cat.error)} />;
  const c = cat.data!;
  async function save() {
    if (!edit) return;
    const reason = await askText(tr("ws24.members.1501"), {
      required: true,
      ok: tr("ws24.panels.235"),
    });
    if (!reason) return;
    try {
      await call("perm_role_save", {
        _org: org,
        _id: edit.id,
        _name: edit.name,
        _description: edit.description,
        _grants: edit.grants,
        _reason: reason,
      });
      toast.success(tr("ws24.permissions.1547"));
      setEdit(null);
      qc.invalidateQueries({ queryKey: ["perm-roles", org] });
      qc.invalidateQueries({ queryKey: ["perm-eff"] });
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  async function archive(r: Row, on: boolean) {
    const reason = await askText(on ? tr("ws24.permissions.1548") : tr("ws24.permissions.1549"), {
      required: true,
    });
    if (!reason) return;
    try {
      await call("perm_role_archive", {
        _org: org,
        _id: r["id"],
        _archive: on,
        _reason: reason,
      });
      qc.invalidateQueries({ queryKey: ["perm-roles", org] });
      qc.invalidateQueries({ queryKey: ["perm-people", org] });
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  return (
    <Section title={tr("ws24.permissions.1550")}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          onClick={() => setEdit({ id: null, name: "", description: "", grants: [] })}
        >
          {tr("ws24.permissions.1593")}
        </Button>
        <select
          aria-label={tr("ws24.permissions.1551")}
          className={selectCls("min-w-0")}
          value=""
          onChange={(e) => {
            const r = roles.data!.find((x) => x["id"] === e.target.value);
            if (r)
              setEdit({
                id: null,
                name: tr("ws24.permissions.1552", { v0: r["name"] }),
                description: r["description"] ?? "",
                grants: r["grants"] as Grant[],
              });
          }}
        >
          <option value="">{tr("ws24.permissions.1594")}</option>
          {roles
            .data!.filter((r) => r["system"])
            .map((r) => (
              <option key={r["id"]} value={r["id"]}>
                {permissionRoleLabel(r)}
              </option>
            ))}
        </select>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{tr("ws24.permissions.1595")}</p>
      <ul className="divide-y rounded-xl border bg-card">
        {roles.data!.map((r) => (
          <li key={r["id"]} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">
                {permissionRoleLabel(r)}{" "}
                <span className="text-xs font-normal text-muted-foreground">
                  {r["system"] ? tr("ws24.permissions.1553") : tr("ws24.permissions.1554")}
                  {r["archived"] ? tr("ws24.permissions.1555") : ""} • {r["holders"]}{" "}
                  {tr("ws24.permissions.1596")}
                </span>
              </span>
              <span className="block text-xs text-muted-foreground">
                {grantText(c, r["grants"] as Grant[]) || tr("ws24.permissions.1556")}
              </span>
            </span>
            {r["system"] ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setEdit({
                    id: null,
                    name: tr("ws24.permissions.1557", { v0: r["name"] }),
                    description: r["description"] ?? "",
                    grants: r["grants"] as Grant[],
                  })
                }
              >
                {tr("ws24.permissions.1597")}
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setEdit({
                      id: r["id"],
                      name: r["name"],
                      description: r["description"] ?? "",
                      grants: r["grants"] as Grant[],
                    })
                  }
                >
                  {tr("ws24.keys.27")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => archive(r, !r["archived"])}>
                  {r["archived"] ? tr("ws24.permissions.1558") : tr("ws24.permissions.1559")}
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
      {edit && (
        <div className="mt-4 space-y-3 rounded-xl border bg-card p-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              placeholder={tr("ws24.permissions.1560")}
              value={edit.name}
              onChange={(e) => setEdit({ ...edit, name: e.target.value })}
            />
            <Input
              placeholder={tr("ws24.keys.92")}
              value={edit.description}
              onChange={(e) => setEdit({ ...edit, description: e.target.value })}
            />
          </div>
          <PermTree
            c={c}
            value={edit.grants}
            onChange={(g) => setEdit({ ...edit, grants: g })}
            disabledAreas={dis.data ?? []}
          />
          <p className="text-xs text-muted-foreground">
            {tr("ws24.permissions.1598")} {c.locked.join(tr("ws24.permissions.1561"))}.
          </p>
          <p className="rounded-lg bg-secondary/50 p-2 text-xs">
            {tr("ws24.permissions.1599")} {grantText(c, edit.grants) || tr("ws24.permissions.1562")}
            . {edit.id ? tr("ws24.permissions.1563") : ""}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={save}>
              {tr("ws24.panels.235")}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEdit(null)}>
              {tr("ws24.keys.31")}
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}

function People({
  org,
  school,
  initialUser = null,
}: {
  org: string;
  school: string | null;
  initialUser?: string | null;
}) {
  const qc = useQueryClient();
  const cat = useCatalog();
  const roles = useQuery({
    queryKey: ["perm-roles", org],
    queryFn: async () => (await call("perm_roles_list", { _org: org })) as Row[],
  });
  const people = useQuery({
    queryKey: ["perm-people", org],
    queryFn: async () => (await call("perm_people", { _org: org })) as PermPerson[],
  });
  const [tab, setTab] = useState("all");
  const [user, setUser] = useState<string | null>(initialUser);
  const [branch, setBranch] = useState("");
  const [state, setState] = useState("");
  const logins = useQuery({
    queryKey: ["staff-logins", org],
    queryFn: async () =>
      (await call("staff_logins_list", { _org: org })) as {
        user_id: string;
        username: string;
        pending: boolean;
      }[],
  });
  const [q, setQ] = useState("");
  const [add, setAdd] = useState<string[]>([]);
  if (roles.isLoading || people.isLoading || cat.isLoading) return <LoadingState />;
  if (roles.error || people.error || cat.error)
    return <ErrorState message={arabicError(roles.error ?? people.error ?? cat.error)} />;
  const all = people.data!;
  const tabs = [
    { key: "all", label: tr("ws24.calls.755"), n: all.length },
    ...BASE_TABS.map((r) => ({
      key: `base:${r}`,
      label: ROLE_LABELS[r],
      n: peopleForTab(all, `base:${r}`).length,
    })).filter((t) => t.n > 0),
    ...roles
      .data!.filter((r) => !r["archived"])
      .map((r) => ({
        key: `role:${r["id"]}`,
        label: permissionRoleLabel(r),
        n: Number(r["holders"]),
        extra: true,
      })),
  ];
  const cur = tabs.find((t) => t.key === tab) ?? tabs[0]!;
  const branchNames = [
    ...new Set(all.flatMap((p) => p.base.map((b) => b.school).filter(Boolean))),
  ] as string[];
  const login = (id: string) => logins.data?.find((l) => l.user_id === id);
  const list = peopleForTab(all, cur.key).filter(
    (p) =>
      (!q.trim() ||
        p.name.includes(q.trim()) ||
        (login(p.user_id)?.username ?? "").includes(q.trim().toLowerCase())) &&
      (!branch || p.base.some((b) => b.school === branch)) &&
      (!state ||
        (state === "active"
          ? p.base.some((b) => b.active) && !login(p.user_id)?.pending
          : state === "pending"
            ? !!login(p.user_id)?.pending
            : !p.base.some((b) => b.active) && !login(p.user_id)?.pending)),
  );
  const sel = user ? all.find((p) => p.user_id === user) : null;
  const roleId = cur.key.startsWith("role:") ? cur.key.slice(5) : null;
  async function assignToRole() {
    if (!roleId || !add[0]) return;
    const reason = await askText(tr("ws24.permissions.1564"), {
      required: true,
    });
    if (!reason) return;
    try {
      await call("perm_assign", {
        _org: org,
        _user: add[0],
        _role: roleId,
        _assign: true,
        _school_ids: null,
        _limit: null,
        _reason: reason,
      });
      toast.success(tr("ws24.permissions.1565"));
      setAdd([]);
      qc.invalidateQueries({ queryKey: ["perm-people", org] });
      qc.invalidateQueries({ queryKey: ["perm-roles", org] });
      qc.invalidateQueries({ queryKey: ["perm-log", org] });
      qc.invalidateQueries({ queryKey: ["perm-eff"] });
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  return (
    <Section title={tr("ws24.permissions.1566")}>
      <div className="grid gap-4 md:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label={tr("ws24.permperson.486")} className={`${sel ? "hidden md:block" : ""}`}>
          <ul className="flex gap-2 overflow-x-auto pb-2 md:flex-col md:gap-1 md:overflow-visible md:pb-0">
            {tabs.map((t, i) => (
              <li key={t.key} className="shrink-0">
                {"extra" in t && !("extra" in (tabs[i - 1] ?? {})) && (
                  <p className="mb-1 mt-3 hidden px-2 text-xs font-semibold text-muted-foreground md:block">
                    {tr("ws24.permissions.1600")}
                  </p>
                )}
                <button
                  type="button"
                  aria-current={t.key === cur.key ? "true" : undefined}
                  onClick={async () => {
                    if (!(await confirmDiscard())) return;
                    setTab(t.key);
                    setUser(null);
                  }}
                  className={`flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-sm md:border-transparent ${t.key === cur.key ? "border-primary bg-primary/10 font-semibold text-primary" : "bg-card hover:bg-secondary md:bg-transparent"}`}
                >
                  <span className="truncate">{t.label}</span>
                  <span className="text-xs text-muted-foreground">{t.n}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          {sel ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  if (await confirmDiscard()) setUser(null);
                }}
                className="mb-3 inline-flex items-center gap-1 text-sm text-primary"
              >
                <ArrowRight className="size-4 ltr:rotate-180" />
                {cur.label}
              </button>
              {login(sel.user_id) && (
                <ResetPassword
                  org={org}
                  user={sel.user_id}
                  username={login(sel.user_id)!.username}
                />
              )}
              <PersonPanel
                key={sel.user_id}
                org={org}
                user={sel.user_id}
                name={sel.name}
                c={cat.data!}
                roles={roles.data!}
              />
            </>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Input
                  aria-label={tr("ws24.permissions.1567")}
                  placeholder={tr("ws24.permissions.1568")}
                  className="w-full sm:w-64"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
                {branchNames.length > 1 && (
                  <select
                    aria-label={tr("ws24.calls.666")}
                    className={selectCls("w-40")}
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    <option value="">{tr("ws24.calls.754")}</option>
                    {branchNames.map((b) => (
                      <option key={b}>{b}</option>
                    ))}
                  </select>
                )}
                <select
                  aria-label={tr("ws24.permissions.1569")}
                  className={selectCls("w-40")}
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                >
                  <option value="">{tr("ws24.calls.757")}</option>
                  <option value="active">{tr("ws24.platformsubs.610")}</option>
                  <option value="pending">{tr("ws24.permissions.1582")}</option>
                  <option value="stopped">{tr("ws24.resources.294")}</option>
                </select>
                {roleId && (
                  <p className="text-xs text-muted-foreground">
                    {tr("ws24.permissions.1601")}{" "}
                    {grantText(
                      cat.data!,
                      (roles.data!.find((r) => r["id"] === roleId)?.["grants"] as Grant[]) ?? [],
                    ) || tr("ws24.permissions.1556")}
                  </p>
                )}
              </div>
              {roleId && (
                <div className="mb-3 flex flex-wrap items-end gap-2 rounded-xl border bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <PeoplePicker
                      purpose="perm"
                      school={school}
                      org={org}
                      single
                      value={add}
                      onChange={setAdd}
                      label={tr("ws24.permissions.1570")}
                      showBranch
                    />
                  </div>
                  <Button size="sm" disabled={!add[0]} onClick={assignToRole}>
                    {tr("ws24.handling.917")}
                  </Button>
                </div>
              )}
              {!list.length ? (
                <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                  {tr("ws24.permissions.1602")}
                </p>
              ) : (
                <ul className="divide-y rounded-xl border bg-card">
                  {list.map((p) => (
                    <li key={p.user_id}>
                      <button
                        type="button"
                        onClick={() => setUser(p.user_id)}
                        className="flex min-h-12 w-full items-center gap-3 p-3 text-start text-sm hover:bg-secondary/50"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">
                            {p.name}
                            {login(p.user_id) && (
                              <span
                                dir="ltr"
                                className="ms-2 font-mono text-xs font-normal text-muted-foreground"
                              >
                                {login(p.user_id)!.username}
                              </span>
                            )}
                            {login(p.user_id)?.pending && (
                              <span className="ms-2 rounded bg-warning/15 px-1.5 text-xs font-normal">
                                {tr("ws24.permissions.1582")}
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {p.base
                              .map(
                                (b) =>
                                  `${ROLE_LABELS[b.role] ?? b.role}${b.school ? ` — ${b.school}` : ""}${b.active ? "" : tr("ws24.permissions.1571")}`,
                              )
                              .join(tr("ws24.panels.201")) || "—"}
                            {p.roles.length
                              ? ` • ${p.roles
                                  .map((id) => roles.data!.find((r) => r["id"] === id)?.["name"])
                                  .filter(Boolean)
                                  .join(tr("ws24.panels.201"))}`
                              : ""}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs text-primary">
                          {tr("ws24.permissions.1603")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </Section>
  );
}

const ACT: Record<string, string> = {
  get role_create() {
    return tr("ws24.permissions.1572");
  },
  get role_update() {
    return tr("ws24.permissions.1573");
  },
  get role_archive() {
    return tr("ws24.permissions.1574");
  },
  get role_restore() {
    return tr("ws24.permissions.1575");
  },
  get assign() {
    return tr("ws24.permissions.1576");
  },
  get unassign() {
    return tr("ws24.permissions.1577");
  },
  get override() {
    return tr("ws24.permissions.1578");
  },
};
function Log({ org }: { org: string }) {
  const q = useQuery({
    queryKey: ["perm-log", org],
    queryFn: async () => (await call("perm_log_list", { _org: org })) as Row[],
  });
  return (
    <Section title={tr("ws24.members.1535")}>
      {q.isLoading ? (
        <LoadingState rows={2} />
      ) : !q.data?.length ? (
        <p className="text-sm text-muted-foreground">{tr("ws24.resources.317")}</p>
      ) : (
        <ul className="max-h-72 space-y-1 overflow-auto rounded-xl border bg-card p-3 text-xs">
          {q.data.map((l, i) => (
            <li key={i}>
              {new Date(l["at"]).toLocaleString(loc("ar-SA"), {
                timeZone: "Asia/Riyadh",
              })}{" "}
              — {l["actor"]}: {ACT[l["action"]] ?? l["action"]} {l["role"] ?? ""}{" "}
              {l["target"] ? `${arw()} ${l["target"]}` : ""} ({l["reason"]})
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function ResetPassword({ org, user, username }: { org: string; user: string; username: string }) {
  const run = useServerFn(resetStaffPassword);
  const qc = useQueryClient();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  async function go() {
    const reason = await askText(tr("ws24.permissions.1579"), {
      required: true,
    });
    if (!reason) return;
    setBusy(true);
    try {
      await run({ data: { orgId: org, userId: user, password: pw, reason } });
      setPw("");
      toast.success(tr("ws24.permissions.1580"));
      qc.invalidateQueries({ queryKey: ["staff-logins", org] });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mb-4 space-y-2 rounded-xl border bg-card p-4 text-sm">
      <p className="font-bold">{tr("ws24.permissions.1604")}</p>
      <p className="text-xs text-muted-foreground">
        {tr("ws24.permissions.1605")}{" "}
        <span dir="ltr" className="font-mono">
          {username}
        </span>{" "}
        {tr("ws24.permissions.1606")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-64">
          <PasswordInput
            aria-label={tr("ws24.permissions.1581")}
            placeholder={tr("ws24.permissions.1581")}
            autoComplete="new-password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
          />
        </div>
        <Button size="sm" variant="outline" disabled={busy || pw.length < 8} onClick={go}>
          {tr("ws24.permissions.1607")}
        </Button>
      </div>
    </div>
  );
}

/** «إدارة المستخدمين»: main areas → sections → the people who actually hold access there (each person once per section). */
function UsersBySection({ org, c }: { org: string; c: Catalog }) {
  const people = useQuery({
    queryKey: ["perm-people", org],
    queryFn: async () => (await call("perm_people", { _org: org })) as PermPerson[],
  });
  // One section per request, at most 3 at a time: each request stays well under the database time limit
  // (one request over every section timed out on a real organization). The list itself never waits for these counts.
  const secQ = useQuery({
    queryKey: ["perm-sections", org, c.sections.length],
    retry: 1,
    queryFn: async () => {
      const keys = c.sections.filter((s) => s.actions.length).map((s) => s.key);
      const out: { user_id: string; sections: string[] }[] = [];
      const worker = async () => {
        for (let k = keys.shift(); k; k = keys.shift())
          out.push(
            ...(((await call("perm_section_people", {
              _org: org,
              _sections: [k],
            })) ?? []) as { user_id: string; sections: string[] }[]),
          );
      };
      await Promise.all([worker(), worker(), worker()]);
      return out;
    },
  });
  const secQs = [secQ];
  const secsLoading = secQ.isPending;
  const secsError = secQ.error ?? null;
  const roles = useQuery({
    queryKey: ["perm-roles", org],
    queryFn: async () => (await call("perm_roles_list", { _org: org })) as Row[],
  });
  const logins = useQuery({
    queryKey: ["staff-logins", org],
    queryFn: async () =>
      (await call("staff_logins_list", { _org: org })) as {
        user_id: string;
        username: string;
        pending: boolean;
      }[],
  });
  const dis = useDisabled(org);
  const [area, setArea] = useState("all");
  const [sec, setSec] = useState("");
  const [role, setRole] = useState("");
  const [branch, setBranch] = useState("");
  const [state, setState] = useState("");
  const [q, setQ] = useState("");
  const [user, setUser] = useState<string | null>(null);
  if (people.error || roles.error)
    return <ErrorState message={arabicError(people.error ?? roles.error)} />;
  if (!people.data || !roles.data) return <LoadingState />;
  const all = people.data;
  const has = new Map<string, Set<string>>();
  for (const q of secQs)
    for (const x of q.data ?? []) {
      const s = has.get(x.user_id) ?? new Set<string>();
      for (const k of x.sections ?? []) s.add(k);
      has.set(x.user_id, s);
    }
  const inArea = (p: PermPerson, a: string) =>
    c.sections.some((s) => s.parent === a && has.get(p.user_id)?.has(s.key));
  const login = (id: string) => logins.data?.find((l) => l.user_id === id);
  const status = (p: PermPerson) =>
    login(p.user_id)?.pending ? "pending" : p.base.some((b) => b.active) ? "active" : "stopped";
  const branches = [
    ...new Set(all.flatMap((p) => p.base.map((b) => b.school).filter(Boolean))),
  ] as string[];
  const list = all.filter(
    (p) =>
      (area === "all" || inArea(p, area)) &&
      (!sec || has.get(p.user_id)?.has(sec)) &&
      (!role ||
        (role.startsWith("base:")
          ? p.base.some((b) => b.role === role.slice(5))
          : p.roles.includes(role))) &&
      (!branch || p.base.some((b) => b.school === branch)) &&
      (!state || status(p) === state) &&
      (!q.trim() ||
        p.name.includes(q.trim()) ||
        (login(p.user_id)?.username ?? "").includes(q.trim().toLowerCase())),
  );
  const sel = user ? all.find((p) => p.user_id === user) : null;
  const ST: Record<string, string> = {
    active: tr("ws24.platformsubs.610"),
    pending: tr("ws24.permissions.1582"),
    stopped: tr("ws24.resources.294"),
  };
  if (sel)
    return (
      <div>
        <button
          type="button"
          onClick={() => setUser(null)}
          className="mb-3 inline-flex items-center gap-1 text-sm text-primary"
        >
          <ArrowRight className="size-4 ltr:rotate-180" />
          {tr("ws24.platformhome.555")}
        </button>
        {login(sel.user_id) && (
          <ResetPassword org={org} user={sel.user_id} username={login(sel.user_id)!.username} />
        )}
        <PersonPanel org={org} user={sel.user_id} name={sel.name} c={c} roles={roles.data!} />
      </div>
    );
  return (
    <div className="grid gap-4 md:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label={tr("ws24.permissions.1583")}>
        <ul className="flex gap-2 overflow-x-auto pb-2 md:flex-col md:gap-1 md:overflow-visible">
          {[
            { key: "all", label: tr("ws24.permissions.1584"), soon: false },
            ...c.areas.filter(
              (a) => a.soon || c.sections.some((s) => s.parent === a.key && s.actions.length),
            ),
          ].map((a) => {
            const n = a.key === "all" ? all.length : all.filter((p) => inArea(p, a.key)).length;
            const locked = dis.data?.includes(a.key);
            return (
              <li key={a.key} className="shrink-0">
                <button
                  type="button"
                  aria-current={area === a.key ? "true" : undefined}
                  onClick={() => {
                    setArea(a.key);
                    setSec("");
                  }}
                  className={
                    "flex w-full items-center justify-between gap-2 whitespace-nowrap rounded-lg border px-3 py-2 text-sm md:border-transparent " +
                    (area === a.key
                      ? "border-primary bg-primary/10 font-semibold text-primary"
                      : "bg-card hover:bg-secondary md:bg-transparent")
                  }
                >
                  <span className="truncate">{a.label}</span>
                  <span className="text-xs text-muted-foreground">
                    {a.soon
                      ? tr("ws24.permtree.538")
                      : locked
                        ? tr("ws24.permissions.1585")
                        : a.key !== "all" && secsLoading
                          ? "…"
                          : n}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
          <Input
            aria-label={tr("ws24.calls.670")}
            placeholder={tr("ws24.permissions.1568")}
            className="w-full sm:w-56"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {area !== "all" && (
            <select
              aria-label={tr("ws24.permissions.1586")}
              className={selectCls("w-44")}
              value={sec}
              onChange={(e) => setSec(e.target.value)}
            >
              <option value="">{tr("ws24.permissions.1608")}</option>
              {c.sections
                .filter((s) => s.parent === area && s.actions.length)
                .map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label} ({all.filter((p) => has.get(p.user_id)?.has(s.key)).length})
                  </option>
                ))}
            </select>
          )}
          <select
            aria-label={tr("ws24.members.1485")}
            className={selectCls("w-44")}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            <option value="">{tr("ws24.permissions.1609")}</option>
            {BASE_TABS.map((r) => (
              <option key={r} value={`base:${r}`}>
                {ROLE_LABELS[r]}
              </option>
            ))}
            {roles
              .data!.filter((r) => !r["archived"])
              .map((r) => (
                <option key={r["id"]} value={r["id"]}>
                  {permissionRoleLabel(r)}
                </option>
              ))}
          </select>
          {branches.length > 1 && (
            <select
              aria-label={tr("ws24.calls.666")}
              className={selectCls("w-40")}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            >
              <option value="">{tr("ws24.calls.754")}</option>
              {branches.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          )}
          <select
            aria-label={tr("ws24.permissions.1569")}
            className={selectCls("w-40")}
            value={state}
            onChange={(e) => setState(e.target.value)}
          >
            <option value="">{tr("ws24.calls.757")}</option>
            {Object.entries(ST).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        {secsError && (
          <p
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive"
          >
            {tr("ws24.permissions.1610")} {arabicError(secsError)}{" "}
            <button
              type="button"
              className="underline"
              onClick={() => secQs.forEach((q) => q.error && q.refetch())}
            >
              {tr("ws24.draftfiles.865")}
            </button>
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {list.length} {tr("ws24.permissions.1611")}
        </p>
        {!list.length ? (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
            {tr("ws24.permissions.1612")}
          </p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card">
            {list.map((p) => (
              <li key={p.user_id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {p.name}
                    {login(p.user_id) && (
                      <span
                        dir="ltr"
                        className="ms-2 font-mono text-xs font-normal text-muted-foreground"
                      >
                        {login(p.user_id)!.username}
                      </span>
                    )}
                    <span
                      className={
                        "ms-2 rounded px-1.5 text-xs font-normal " +
                        (status(p) === "active"
                          ? "bg-success/10 text-success"
                          : status(p) === "pending"
                            ? "bg-warning/15"
                            : "bg-muted text-muted-foreground")
                      }
                    >
                      {ST[status(p)]}
                    </span>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("ws24.permissions.1613")}{" "}
                    {[...new Set(p.base.map((b) => b.school).filter(Boolean))].join(
                      tr("ws24.panels.201"),
                    ) || "—"}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tr("ws24.permissions.1614")}{" "}
                    {[
                      ...new Set(p.base.map((b) => ROLE_LABELS[b.role] ?? b.role)),
                      ...p.roles
                        .map((id) => roles.data!.find((r) => r["id"] === id)?.["name"] as string)
                        .filter(Boolean),
                    ].join(tr("ws24.panels.201"))}
                  </span>
                </span>
                <Button size="sm" variant="outline" onClick={() => setUser(p.user_id)}>
                  {tr("ws24.permissions.1603")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
