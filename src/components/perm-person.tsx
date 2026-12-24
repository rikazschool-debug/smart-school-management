import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Minus, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { PermTree, type Grant, type PermCatalog } from "@/components/perm-tree";
import { arabicError } from "@/lib/session";
import { permissionRoleLabel, ROLE_LABELS, type Role } from "@/lib/roles";
import { tr } from "@/i18n";
import { arw } from "@/i18n/ws24";

/** Unsaved draft in the open employee panel; the picker asks before discarding it. */
export const permDraft = { dirty: false };
export async function confirmDiscard() {
  return (
    !permDraft.dirty ||
    (await ask(tr("ws24.permperson.455"), {
      destructive: true,
      ok: tr("ws24.permperson.456"),
    }))
  );
}
export type Eff = {
  section: string;
  action: string;
  scope: string | null;
  allowed_schools: string[];
  base_schools: string[];
  source: string | null;
};
export type Effective = {
  is_owner: boolean;
  base_roles: { role: string; school: string | null }[];
  roles: {
    id: string;
    name: string;
    school_ids: string[] | null;
    approval_limit: number | null;
  }[];
  overrides: {
    section: string;
    action: string;
    effect: string;
    scope: string | null;
  }[];
  effective: Eff[];
};
type Changes = {
  assign: {
    role_id: string;
    school_ids: string[] | null;
    limit: number | null;
  }[];
  unassign: string[];
  overrides: {
    section: string;
    action: string;
    effect: string | null;
    scope: string | null;
  }[];
};
export const SOURCE: Record<string, string> = {
  get owner() {
    return tr("ws24.permperson.457");
  },
  get role() {
    return tr("ws24.permperson.458");
  },
  get override() {
    return tr("ws24.permperson.459");
  },
  get deny() {
    return tr("ws24.permperson.460");
  },
  get base() {
    return tr("ws24.permperson.461");
  },
};

async function call(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as unknown;
}
/** Is the action actually allowed (deny wins; procurement by scope, school sections by branches)? */
export const isOn = (e: Eff) =>
  e.source !== "deny" && (e.section === "procurement" ? !!e.scope : e.allowed_schools.length > 0);
const where = (c: PermCatalog, e: Eff) =>
  e.section === "procurement"
    ? e.scope
      ? c.scopes[e.scope]
      : ""
    : e.allowed_schools.join(tr("ws24.panels.201"));
export const toGrants = (eff: Eff[]): Grant[] =>
  eff.filter(isOn).map((e) => ({
    section: e.section,
    action: e.action,
    scope: e.scope ?? "branch",
  }));

/**
 * One employee: draft role and section changes locally, preview «before / after» on the server (rolled back), then save all at once.
 * Nothing changes for the account until «حفظ التغييرات».
 */
export function PersonPanel({
  org,
  user,
  name,
  c,
  roles,
}: {
  org: string;
  user: string;
  name: string;
  c: PermCatalog;
  roles: Row[];
}) {
  const qc = useQueryClient();
  const eff = useQuery({
    queryKey: ["perm-eff", org, user],
    queryFn: async () => (await call("perm_effective", { _org: org, _user: user })) as Effective,
  });
  const dis = useQuery({
    queryKey: ["perm-disabled", org],
    queryFn: async () => (await call("perm_disabled_areas", { _org: org })) as string[],
  });
  const schools = useQuery({
    queryKey: ["org-schools", org],
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id,name,is_active")
        .eq("org_id", org)
        .order("name");
      if (error) throw error;
      return data as Row[];
    },
  });
  const [add, setAdd] = useState<Changes["assign"]>([]);
  const [drop, setDrop] = useState<string[]>([]);
  const [tree, setTree] = useState<Grant[] | null>(null);
  const [undeny, setUndeny] = useState<string[]>([]);
  const [pick, setPick] = useState("");
  const [limit, setLimit] = useState("");
  const [scopeIds, setScopeIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<{
    before: Effective;
    after: Effective;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const orig = useMemo(
    () => (Array.isArray(eff.data?.effective) ? toGrants(eff.data.effective) : []),
    [eff.data],
  );
  useEffect(
    () => () => {
      permDraft.dirty = false;
    },
    [],
  );
  if (eff.error) return <ErrorState message={arabicError(eff.error)} />;
  // isPending (not isLoading): a paused or not-yet-started fetch has no data either
  if (eff.isPending) return <LoadingState />;
  if (!eff.data || !Array.isArray(eff.data.effective))
    return <ErrorState message={tr("ws24.permperson.462")} />;
  const e = eff.data;
  const cur = tree ?? orig;

  const draft = draftOverrides(e.effective, orig, cur, undeny);
  function overrides(): Changes["overrides"] {
    return draft.overrides;
  }
  const changes = (): Changes => ({
    assign: add,
    unassign: drop,
    overrides: overrides(),
  });
  const dirty = add.length > 0 || drop.length > 0 || overrides().length > 0;
  permDraft.dirty = dirty;
  const reset = () => {
    setAdd([]);
    setDrop([]);
    setTree(null);
    setUndeny([]);
    setPreview(null);
  };
  async function restoreDefaults() {
    const personal = e.effective.filter((x) => x.source === "deny" || x.source === "override");
    if (!personal.length) {
      toast.info(tr("ws24.permperson.463"));
      return;
    }
    if (
      !(await ask(tr("ws24.permperson.464", { length: personal.length }), {
        ok: tr("ws24.permperson.465"),
      }))
    )
      return;
    setTree(
      orig.filter(
        (g) =>
          e.effective.find((x) => `${x.section}.${x.action}` === `${g.section}.${g.action}`)
            ?.source !== "override",
      ),
    );
    setUndeny(
      e.effective.filter((x) => x.source === "deny").map((x) => `${x.section}.${x.action}`),
    );
    setPreview(null);
  }

  async function doPreview() {
    setBusy(true);
    try {
      setPreview(
        (await call("perm_preview", {
          _org: org,
          _user: user,
          _changes: changes(),
        })) as { before: Effective; after: Effective },
      );
    } catch (er) {
      toast.error(arabicError(er));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const reason = await askText(tr("ws24.permperson.466"), {
      required: true,
      ok: tr("ws24.permperson.467"),
    });
    if (!reason) return;
    setBusy(true);
    try {
      // someone else may have changed this employee while we edited: never write over it
      const fresh = (await call("perm_effective", {
        _org: org,
        _user: user,
      })) as Effective;
      if (
        JSON.stringify(fresh.effective) !== JSON.stringify(e.effective) ||
        JSON.stringify(fresh.roles) !== JSON.stringify(e.roles)
      ) {
        toast.error(tr("ws24.permperson.468"));
        reset();
        qc.invalidateQueries({ queryKey: ["perm-eff", org, user] });
        return;
      }
      await call("perm_apply", {
        _org: org,
        _user: user,
        _changes: changes(),
        _reason: reason,
      });
      toast.success(tr("ws24.permperson.469"));
      reset();
      for (const k of [
        ["perm-eff", org, user],
        ["perm-roles", org],
        ["perm-log", org],
        ["perm-people", org],
        ["perm-sections", org],
      ])
        qc.invalidateQueries({ queryKey: k });
    } catch (er) {
      toast.error(arabicError(er));
    } finally {
      setBusy(false);
    }
  }
  const live = roles.filter((r) => !r["archived"]);
  const sname = (id: string) => schools.data?.find((s) => s["id"] === id)?.["name"] ?? "—";
  const roleName = (id: string, fallback = "—") => {
    const template = roles.find((r) => r["id"] === id);
    return template ? permissionRoleLabel(template) : fallback;
  };

  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-base font-bold">{name}</p>
        <p className="text-xs text-muted-foreground">
          {tr("ws24.permperson.482")}{" "}
          {e.base_roles
            .map(
              (b) => `${ROLE_LABELS[b.role as Role] ?? b.role}${b.school ? ` — ${b.school}` : ""}`,
            )
            .join(tr("ws24.panels.201")) || "—"}
        </p>
        <p className="text-xs text-muted-foreground">
          {tr("ws24.permperson.483")}{" "}
          {e.roles.map((r) => roleName(r.id, r.name)).join(tr("ws24.panels.201")) ||
            tr("ws24.permperson.470")}
        </p>
        <p className="text-xs text-muted-foreground">{tr("ws24.permperson.484")}</p>
      </div>
      {e.is_owner ? (
        <p className="rounded-lg bg-secondary/50 p-3">{tr("ws24.permperson.485")}</p>
      ) : (
        <>
          <section>
            <p className="mb-2 font-bold">{tr("ws24.permperson.486")}</p>
            <ul className="space-y-1">
              {e.roles.map((r) => {
                const gone = drop.includes(r.id);
                return (
                  <li
                    key={r.id}
                    className={
                      "flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1 " +
                      (gone ? "border-destructive/40 bg-destructive/5 line-through" : "")
                    }
                  >
                    <span className="min-w-0 flex-1">
                      {roleName(r.id, r.name)}
                      <span className="ms-2 text-xs text-muted-foreground">
                        {r.school_ids?.length
                          ? r.school_ids.map(sname).join(tr("ws24.panels.201"))
                          : tr("ws24.permperson.471")}
                        {r.approval_limit != null &&
                          tr("ws24.permperson.472", {
                            approval_limit: r.approval_limit,
                          })}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setDrop(gone ? drop.filter((x) => x !== r.id) : [...drop, r.id]);
                        setPreview(null);
                      }}
                    >
                      {gone ? tr("ws24.permperson.473") : tr("ws24.permperson.474")}
                    </Button>
                  </li>
                );
              })}
              {add.map((a) => (
                <li
                  key={a.role_id}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-2 py-1"
                >
                  <span className="min-w-0 flex-1">
                    {roleName(a.role_id)}{" "}
                    <span className="text-xs text-muted-foreground">
                      {tr("ws24.permperson.487")}{" "}
                      {a.school_ids?.length
                        ? a.school_ids.map(sname).join(tr("ws24.panels.201"))
                        : tr("ws24.permperson.471")}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setAdd(add.filter((x) => x.role_id !== a.role_id));
                      setPreview(null);
                    }}
                  >
                    {tr("ws24.permperson.488")}
                  </Button>
                </li>
              ))}
              {!e.roles.length && !add.length && (
                <li className="text-muted-foreground">{tr("ws24.permperson.489")}</li>
              )}
            </ul>
            <div className="mt-2 space-y-2 rounded-lg border border-dashed p-2">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={tr("ws24.permperson.475")}
                  className={selectCls("min-w-0 flex-1")}
                  value={pick}
                  onChange={(ev) => setPick(ev.target.value)}
                >
                  <option value="">{tr("ws24.permperson.490")}</option>
                  {live
                    .filter(
                      (r) =>
                        !e.roles.some((x) => x.id === r["id"]) &&
                        !add.some((x) => x.role_id === r["id"]),
                    )
                    .map((r) => (
                      <option key={r["id"]} value={r["id"]}>
                        {permissionRoleLabel(r)}
                      </option>
                    ))}
                </select>
                <Input
                  className="w-36"
                  inputMode="decimal"
                  placeholder={tr("ws24.permperson.476")}
                  aria-label={tr("ws24.permperson.476")}
                  value={limit}
                  onChange={(ev) => setLimit(ev.target.value)}
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!pick}
                  onClick={() => {
                    setAdd([
                      ...add,
                      {
                        role_id: pick,
                        school_ids: scopeIds.length ? scopeIds : null,
                        limit: limit ? Number(limit) : null,
                      },
                    ]);
                    setPick("");
                    setLimit("");
                    setScopeIds([]);
                    setPreview(null);
                  }}
                >
                  <Plus className="size-4" />
                  {tr("ws24.panels.199")}
                </Button>
              </div>
              {pick && (schools.data?.length ?? 0) > 1 && (
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="font-semibold">{tr("ws24.permperson.491")}</span>
                  {schools.data!.map((s) => (
                    <label key={s["id"]} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={scopeIds.includes(s["id"])}
                        onChange={() =>
                          setScopeIds(
                            scopeIds.includes(s["id"])
                              ? scopeIds.filter((x) => x !== s["id"])
                              : [...scopeIds, s["id"]],
                          )
                        }
                      />
                      {s["name"]}
                    </label>
                  ))}
                  <span className="text-muted-foreground">{tr("ws24.permperson.492")}</span>
                </div>
              )}
            </div>
          </section>
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">{tr("ws24.permperson.493")}</p>
              <span className="flex flex-wrap gap-1">
                {(tree || undeny.length > 0) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setTree(null);
                      setUndeny([]);
                      setPreview(null);
                    }}
                  >
                    {tr("ws24.permperson.494")}
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={restoreDefaults}>
                  <RotateCcw className="size-4" />
                  {tr("ws24.permperson.465")}
                </Button>
              </span>
            </div>
            <p className="mb-2 text-xs text-muted-foreground">{tr("ws24.permperson.495")}</p>
            <PermTree
              c={c}
              value={cur}
              onChange={(g) => {
                setTree(g);
                setPreview(null);
              }}
              disabledAreas={dis.data ?? []}
              denied={draft.denied}
              sources={draft.sources}
              orig={orig}
              personal={Object.fromEntries(
                e.effective
                  .filter((x) => x.source === "override" || x.source === "deny")
                  .map((x) => [`${x.section}.${x.action}`, x.source!]),
              )}
              onUndeny={(k) => {
                const o = orig.find((g) => `${g.section}.${g.action}` === k);
                if (o && !cur.some((g) => `${g.section}.${g.action}` === k)) setTree([...cur, o]);
                else setUndeny([...undeny, k]);
                setPreview(null);
              }}
            />
          </section>
          <div className="flex flex-wrap gap-2 border-t pt-3">
            <Button variant="outline" disabled={!dirty || busy} onClick={doPreview}>
              <Eye className="size-4" />
              {tr("ws24.permperson.496")}
            </Button>
            <Button disabled={!dirty || busy || !preview} onClick={save}>
              {busy ? "…" : tr("ws24.permperson.467")}
            </Button>
            {dirty && (
              <Button variant="ghost" onClick={reset}>
                {tr("ws24.permperson.456")}
              </Button>
            )}
            {!preview && dirty && (
              <span className="self-center text-xs text-muted-foreground">
                {tr("ws24.permperson.497")}
              </span>
            )}
          </div>
          {preview && <Diff c={c} p={preview} />}
        </>
      )}
    </div>
  );
}

/**
 * Draft personal changes against the current effective access.
 * New tick → grant; untick of own grant → back to role rules (no deny); untick of role/base access → explicit deny (shown);
 * «رفع المنع» on an existing deny → removal of the override.
 */
export function draftOverrides(effective: Eff[], orig: Grant[], cur: Grant[], undeny: string[]) {
  const key = (g: { section: string; action: string }) => `${g.section}.${g.action}`;
  const src = new Map(effective.map((x) => [key(x), x.source]));
  const out: Changes["overrides"] = [];
  const o = new Map(orig.map((g) => [key(g), g])),
    n = new Map(cur.map((g) => [key(g), g]));
  for (const [k, g] of n) {
    const was = o.get(k);
    if (!was || was.scope !== g.scope)
      out.push({
        section: g.section,
        action: g.action,
        effect: "grant",
        scope: g.scope,
      });
  }
  for (const [k, g] of o)
    if (!n.has(k))
      out.push({
        section: g.section,
        action: g.action,
        effect: src.get(k) === "override" ? null : "deny",
        scope: null,
      });
  for (const k of undeny)
    if (!n.has(k)) {
      const [section, action] = k.split(".");
      out.push({
        section: section!,
        action: action!,
        effect: null,
        scope: null,
      });
    }
  const denied = [
    ...effective
      .filter((x) => x.source === "deny")
      .map(key)
      .filter((k) => !undeny.includes(k) && !n.has(k)),
    ...out.filter((x) => x.effect === "deny").map(key),
  ];
  const sources: Record<string, string> = {};
  for (const [k] of n)
    sources[k] = o.has(k) ? (SOURCE[src.get(k) ?? ""] ?? "") : tr("ws24.permperson.477");
  return { overrides: out, denied, sources };
}

/** Before/after: additions, removals and scope changes with their source, plus the employee's menu (permissions only, no personal data). */
export function Diff({ c, p }: { c: PermCatalog; p: { before: Effective; after: Effective } }) {
  const k = (e: Eff) => `${e.section}.${e.action}`;
  const b = new Map(p.before.effective.map((e) => [k(e), e]));
  const rows = p.after.effective
    .map((a) => ({ a, b: b.get(k(a))! }))
    .filter(
      ({ a, b: x }) =>
        isOn(a) !== isOn(x) ||
        ((isOn(a) || isOn(x)) && (where(c, a) !== where(c, x) || a.source !== x.source)) ||
        (a.source === "deny") !== (x.source === "deny"),
    );
  const sec = (key: string) => c.sections.find((s) => s.key === key)!;
  const act = (e: Eff) => sec(e.section).labels?.[e.action] ?? c.actions[e.action];
  const menu = c.areas
    .map((ar) => ({
      ar,
      secs: c.sections.filter(
        (s) => s.parent === ar.key && p.after.effective.some((e) => e.section === s.key && isOn(e)),
      ),
    }))
    .filter((x) => x.secs.length);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="rounded-xl border p-3">
        <p className="mb-2 font-bold">{tr("ws24.permperson.498")}</p>
        {!p.after.base_roles.length && (
          <p className="mb-2 rounded bg-warning/15 p-2 text-xs">{tr("ws24.permperson.499")}</p>
        )}
        <p className="mb-2 text-xs text-muted-foreground">{tr("ws24.permperson.500")}</p>
        {!rows.length ? (
          <p className="text-muted-foreground">{tr("ws24.permperson.501")}</p>
        ) : (
          <ul className="space-y-1">
            {rows.map(({ a, b: x }) => {
              const on = isOn(a),
                was = isOn(x);
              return (
                <li
                  key={k(a)}
                  className={
                    "flex flex-wrap items-start gap-2 rounded-lg p-2 " +
                    (on && !was
                      ? "bg-success/10"
                      : !on && was
                        ? "bg-destructive/5"
                        : "bg-secondary/40")
                  }
                >
                  {on && !was ? (
                    <Plus className="mt-0.5 size-4 text-success" />
                  ) : !on && was ? (
                    <Minus className="mt-0.5 size-4 text-destructive" />
                  ) : (
                    <RotateCcw className="mt-0.5 size-4 text-primary" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">
                      {sec(a.section).label} {arw()} {act(a)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {tr("ws24.permperson.502")}{" "}
                      {was
                        ? `${where(c, x)} (${SOURCE[x.source ?? ""] ?? ""})`
                        : x.source === "deny"
                          ? tr("ws24.permperson.478")
                          : tr("ws24.permperson.479")}
                    </span>
                    <span className="block text-xs">
                      {tr("ws24.permperson.503")}{" "}
                      {on
                        ? `${where(c, a)} (${SOURCE[a.source ?? ""] ?? ""})`
                        : a.source === "deny"
                          ? tr("ws24.permperson.480")
                          : tr("ws24.permperson.479")}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">{tr("ws24.permperson.504")}</p>
      </div>
      <div className="rounded-xl border p-3">
        <p className="font-bold">{tr("ws24.permperson.505")}</p>
        <p className="mb-2 text-xs text-muted-foreground">{tr("ws24.permperson.506")}</p>
        <ul className="space-y-2 text-sm">
          <li className="rounded bg-secondary/50 px-2 py-1">{tr("ws24.permperson.507")}</li>
          {menu.map(({ ar, secs }) => (
            <li key={ar.key}>
              <p className="text-xs font-semibold text-primary">{ar.label}</p>
              <ul className="ms-2">
                {secs.map((s) => (
                  <li key={s.key}>• {s.label}</li>
                ))}
              </ul>
            </li>
          ))}
          <li className="text-xs text-muted-foreground">
            {tr("ws24.permperson.508")}
            {p.after.base_roles.some((r) => r.role !== "teacher") ? tr("ws24.permperson.481") : ""}
          </li>
        </ul>
      </div>
    </div>
  );
}
