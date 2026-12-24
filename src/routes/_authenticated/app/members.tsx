import { createFileRoute } from "@tanstack/react-router";
import { ask, askText } from "@/components/confirm";
import { selectCls } from "@/components/ui/native-select";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { db, useOptions, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { RequireSchool } from "@/components/require-school";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ListTools, applyListTools, useListTools } from "@/components/list-tools";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABELS, invitableRoles, type Role } from "@/lib/roles";
import { arabicError, type AppContext } from "@/lib/session";
import { PresenceBadge, usePresenceOrg } from "@/lib/presence";
import { tr } from "@/i18n";
import { loc } from "@/i18n/ws24";

export const Route = createFileRoute("/_authenticated/app/members")({
  head: () => ({
    meta: [
      { title: tr("ws24.members.1472") },
      { name: "description", content: tr("ws24.members.1473") },
    ],
  }),
  component: Page,
});

const sel = selectCls("w-full");
const KIND: Record<string, string> = {
  get teacher() {
    return tr("ws24.members.1474");
  },
  get guardian() {
    return tr("ws24.calls.684");
  },
  get student() {
    return tr("ws24.panels.185");
  },
};
const ACTION: Record<string, string> = {
  get invite_create() {
    return tr("ws24.members.1475");
  },
  get invite_resend() {
    return tr("ws24.members.1476");
  },
  get invite_revoke() {
    return tr("ws24.members.1477");
  },
  get invite_review_reissue() {
    return tr("ws24.members.1478");
  },
  get invite_flag_review() {
    return tr("ws24.members.1479");
  },
  get membership_activate() {
    return tr("ws24.members.1480");
  },
  get membership_deactivate() {
    return tr("ws24.members.1481");
  },
  get membership_role_change() {
    return tr("ws24.members.1482");
  },
  get account_request_approve() {
    return tr("ws24.members.1483");
  },
  get account_request_reject() {
    return tr("ws24.members.1484");
  },
};

function Page() {
  // Server-enforced too: every action below is an owner-only RPC (is_org_owner) — the menu only mirrors it.
  return <RequireSchool nav="members">{(ctx) => <Members ctx={ctx} />}</RequireSchool>;
}

function Members({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const qc = useQueryClient();
  const roles = invitableRoles(ctx.role);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [dept, setDept] = useState("");
  const [editing, setEditing] = useState<{
    id: string;
    role: Role;
    dept: string;
  } | null>(null);
  const depts = useOptions("departments", "name", ctx.schoolId);
  const pres = usePresenceOrg(ctx.orgId);
  const refresh = () =>
    qc.invalidateQueries({
      predicate: (q) =>
        ["members", "invitations", "acct-req", "access-audit"].includes(q.queryKey[0] as string),
    });
  const mem = useQuery({
    queryKey: ["members", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("memberships")
        .select("id, role, is_active, user_id, department_id, departments(name)")
        .eq("school_id", ctx.schoolId)
        .order("role");
      if (error) throw error;
      const ids = (data as Row[]).map((m) => m["user_id"]);
      const { data: profs } = await db
        .from("profiles")
        .select("id, full_name, email")
        .in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
      const pm = new Map(((profs as Row[] | null) ?? []).map((p) => [p["id"], p]));
      return (data as Row[]).map((m) => ({
        ...m,
        profile: pm.get(m["user_id"]),
      })) as Row[];
    },
  });
  const inv = useQuery({
    queryKey: ["invitations", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("invitations")
        .select("*")
        .eq("school_id", ctx.schoolId)
        .is("accepted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const reqs = useQuery({
    queryKey: ["acct-req", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("account_requests")
        .select("*")
        .eq("school_id", ctx.schoolId)
        .eq("status", "pending")
        .order("created_at");
      if (error) throw error;
      return data as Row[];
    },
  });
  const audit = useQuery({
    queryKey: ["access-audit", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("access_audit")
        .select("*")
        .eq("school_id", ctx.schoolId)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return data as Row[];
    },
  });
  const mt = useListTools([
    {
      key: "role",
      label: tr("ws24.members.1485"),
      options: [...new Set((mem.data ?? []).map((m) => m["role"] as Role))].map((r) => ({
        value: r,
        label: ROLE_LABELS[r],
      })),
    },
    {
      key: "status",
      label: tr("ws24.panels.226"),
      options: [
        { value: "on", label: tr("ws24.platformsubs.610") },
        { value: "off", label: tr("ws24.resources.294") },
      ],
    },
  ]);
  const memRows = applyListTools(
    mt,
    mem.data ?? [],
    (m) => `${m["profile"]?.full_name ?? ""} ${m["profile"]?.email ?? ""}`,
    (m, k) => (k === "role" ? m["role"] : m["is_active"] ? "on" : "off"),
  );
  const it = useListTools([
    {
      key: "role",
      label: tr("ws24.members.1485"),
      options: [...new Set((inv.data ?? []).map((i) => i["role"] as Role))].map((r) => ({
        value: r,
        label: ROLE_LABELS[r],
      })),
    },
  ]);
  const invRows = applyListTools(
    it,
    inv.data ?? [],
    (i) => i["email"] ?? "",
    (i) => i["role"],
  );
  const rpc = async (fn: string, args: Record<string, unknown>, ok: string) => {
    const { error } = await (
      supabase.rpc as unknown as (
        f: string,
        a: Record<string, unknown>,
      ) => Promise<{ error: unknown }>
    )(fn, args);
    if (error) {
      toast.error(arabicError(error));
      return false;
    }
    toast.success(ok);
    refresh();
    return true;
  };

  return (
    <>
      <PageHeader title={tr("ws24.members.1486")} desc={tr("ws24.members.1487")} />
      <form
        className="mb-8 grid gap-3 rounded-2xl border bg-card p-5 sm:grid-cols-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!/^\S+@\S+\.\S+$/.test(email)) return void toast.error(tr("ws24.members.1488"));
          if (!role) return void toast.error(tr("ws24.members.1489"));
          const ok = await rpc(
            "invite_member",
            {
              _email: email,
              _school: ctx.schoolId,
              _role: role,
              ...(dept ? { _department: dept } : {}),
            },
            tr("ws24.members.1490"),
          );
          if (ok) {
            setEmail("");
            setRole("");
            setDept("");
          }
        }}
      >
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="em">{tr("ws24.members.1525")}</Label>
          <Input
            id="em"
            dir="ltr"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="rl">{tr("ws24.members.1485")}</Label>
          <select
            id="rl"
            className={sel}
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
          >
            <option value="">{tr("ws24.members.1526")}</option>
            {roles.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        {role === "dept_head" ? (
          <div className="space-y-1.5">
            <Label htmlFor="dp">{tr("ws24.resources.288")}</Label>
            <select id="dp" className={sel} value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">{tr("ws24.members.1526")}</option>
              {depts.data?.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div />
        )}
        <Button className="sm:col-span-4 sm:w-fit" disabled={roles.length === 0}>
          {tr("ws24.members.1527")}
        </Button>
      </form>

      {!!reqs.data?.length && (
        <section className="mb-8">
          <h2 className="mb-1 text-lg font-bold">{tr("ws24.members.1528")}</h2>
          <p className="mb-3 text-sm text-muted-foreground">{tr("ws24.members.1529")}</p>
          <ul className="space-y-2">
            {reqs.data.map((r) => (
              <li
                key={r["id"]}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2 text-sm"
              >
                <span>
                  {r["full_name"] ?? "—"} — {KIND[r["kind"]]}
                </span>
                <span dir="ltr">{r["email"]}</span>
                <span className="flex gap-1">
                  <Button
                    size="sm"
                    onClick={() =>
                      rpc(
                        "decide_account_request",
                        { _id: r["id"], _approve: true },
                        tr("ws24.members.1491"),
                      )
                    }
                  >
                    {tr("ws24.panels.241")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const n = await askText(tr("ws24.members.1492"));
                      if (n === null) return;
                      void rpc(
                        "decide_account_request",
                        { _id: r["id"], _approve: false, _note: n || null },
                        tr("ws24.members.1493"),
                      );
                    }}
                  >
                    {tr("ws24.panels.242")}
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="mb-3 text-lg font-bold">{tr("ws24.members.1530")}</h2>
      {mem.isLoading ? (
        <LoadingState />
      ) : mem.error ? (
        <ErrorState message={arabicError(mem.error)} onRetry={() => mem.refetch()} />
      ) : !mem.data?.length ? (
        <EmptyState title={tr("ws24.members.1494")} />
      ) : (
        <>
          <ListTools
            s={mt}
            placeholder={tr("ws24.members.1495")}
            count={memRows.length}
            exp={{
              title: tr("ws24.members.1486"),
              school: ctx.schoolName,
              headers: [
                tr("ws24.panels.230"),
                tr("ws24.members.1496"),
                tr("ws24.members.1485"),
                tr("ws24.resources.288"),
                tr("ws24.panels.226"),
              ],
              rows: () =>
                memRows.map((m) => [
                  m["profile"]?.full_name ?? "",
                  m["profile"]?.email ?? "",
                  ROLE_LABELS[m["role"] as Role],
                  m["departments"]?.name ?? "",
                  m["is_active"] ? tr("ws24.platformsubs.610") : tr("ws24.resources.294"),
                ]),
            }}
          />
          {!memRows.length ? (
            <EmptyState title={tr("ws24.members.1497")} hint={tr("ws24.members.1498")} />
          ) : (
            <div className="mb-8 overflow-x-auto rounded-xl border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">{tr("ws24.panels.230")}</TableHead>
                    <TableHead className="text-start">{tr("ws24.members.1496")}</TableHead>
                    <TableHead className="text-start">{tr("ws24.members.1485")}</TableHead>
                    <TableHead className="text-start">{tr("ws24.panels.226")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {memRows.map((m) => (
                    <TableRow key={m["id"]}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span>{m["profile"]?.full_name || "—"}</span>
                          <PresenceBadge p={pres.data?.get(m["user_id"])} />
                        </div>
                      </TableCell>
                      <TableCell dir="ltr" className="text-end">
                        {m["profile"]?.email ?? "—"}
                      </TableCell>
                      <TableCell>
                        {editing && editing.id === m["id"] ? (
                          (() => {
                            const ed = editing;
                            return (
                              <div className="flex flex-wrap items-center gap-1">
                                <select
                                  aria-label={tr("ws24.members.1499")}
                                  className={sel + " h-8 w-auto"}
                                  value={ed.role}
                                  onChange={(e) =>
                                    setEditing({
                                      ...ed,
                                      role: e.target.value as Role,
                                    })
                                  }
                                >
                                  {roles.map((r) => (
                                    <option key={r} value={r}>
                                      {ROLE_LABELS[r]}
                                    </option>
                                  ))}
                                </select>
                                {ed.role === "dept_head" && (
                                  <select
                                    aria-label={tr("ws24.members.1500")}
                                    className={sel + " h-8 w-auto"}
                                    value={ed.dept}
                                    onChange={(e) =>
                                      setEditing({
                                        ...ed,
                                        dept: e.target.value,
                                      })
                                    }
                                  >
                                    <option value="">{tr("ws24.members.1531")}</option>
                                    {depts.data?.map((d) => (
                                      <option key={d.value} value={d.value}>
                                        {d.label}
                                      </option>
                                    ))}
                                  </select>
                                )}
                                <Button
                                  size="sm"
                                  onClick={async () => {
                                    const reason = await askText(tr("ws24.members.1501"), {
                                      required: true,
                                    });
                                    if (reason === null) return;
                                    if (
                                      await rpc(
                                        "change_member_role",
                                        {
                                          _id: m["id"],
                                          _role: ed.role,
                                          _department: ed.dept || null,
                                          _reason: reason || null,
                                        },
                                        tr("ws24.members.1502"),
                                      )
                                    )
                                      setEditing(null);
                                  }}
                                >
                                  {tr("ws24.panels.235")}
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                                  {tr("ws24.keys.31")}
                                </Button>
                              </div>
                            );
                          })()
                        ) : (
                          <span className="flex items-center gap-2">
                            {ROLE_LABELS[m["role"] as Role]}
                            {m["departments"]?.name ? ` — ${m["departments"].name}` : ""}
                            {m["role"] !== "org_owner" && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setEditing({
                                    id: m["id"],
                                    role: m["role"],
                                    dept: m["department_id"] ?? "",
                                  })
                                }
                              >
                                {tr("ws24.members.1532")}
                              </Button>
                            )}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            const reason = await askText(
                              m["is_active"] ? tr("ws24.members.1503") : tr("ws24.members.1504"),
                              { required: true },
                            );
                            if (reason === null) return;
                            void rpc(
                              "set_membership_active",
                              {
                                _id: m["id"],
                                _active: !m["is_active"],
                                _reason: reason || null,
                              },
                              m["is_active"] ? tr("ws24.members.1505") : tr("ws24.members.1506"),
                            );
                          }}
                        >
                          {m["is_active"] ? tr("ws24.members.1507") : tr("ws24.members.1508")}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}
      <h2 className="mb-1 text-lg font-bold">{tr("ws24.members.1510")}</h2>
      <p className="mb-3 text-sm text-muted-foreground">{tr("ws24.members.1533")}</p>
      {inv.data?.length ? (
        <>
          <ListTools
            s={it}
            placeholder={tr("ws24.members.1509")}
            count={invRows.length}
            exp={{
              title: tr("ws24.members.1510"),
              school: ctx.schoolName,
              headers: [
                tr("ws24.members.1496"),
                tr("ws24.members.1485"),
                tr("ws24.panels.226"),
                tr("ws24.members.1511"),
              ],
              rows: () =>
                invRows.map((i) => [
                  i["email"],
                  ROLE_LABELS[i["role"] as Role],
                  i["needs_review"]
                    ? tr("ws24.members.1512")
                    : i["revoked_at"]
                      ? tr("ws24.calls.649")
                      : new Date(i["expires_at"]) <= new Date()
                        ? tr("ws24.members.1513")
                        : tr("ws24.members.1514"),
                  String(i["expires_at"]).slice(0, 10),
                ]),
            }}
          />
          {!invRows.length ? (
            <EmptyState title={tr("ws24.members.1497")} />
          ) : (
            <ul className="mb-8 space-y-2">
              {invRows.map((i) => {
                const review = !!i["needs_review"];
                const st = review
                  ? tr("ws24.members.1515")
                  : i["revoked_at"]
                    ? tr("ws24.calls.649")
                    : new Date(i["expires_at"]) <= new Date()
                      ? tr("ws24.members.1513")
                      : tr("ws24.members.1516") +
                        new Date(i["expires_at"]).toLocaleDateString(loc("ar"));
                const active =
                  !review && !i["revoked_at"] && new Date(i["expires_at"]) > new Date();
                const link = `${window.location.origin}/invite/${i["token"]}`;
                return (
                  <li
                    key={i["id"]}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-2 text-sm"
                  >
                    <span dir="ltr">{i["email"]}</span>
                    <span>{ROLE_LABELS[i["role"] as Role]}</span>
                    <span className={active ? "text-muted-foreground" : "text-destructive"}>
                      {st}
                    </span>
                    <span className="flex gap-1">
                      {active && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            await navigator.clipboard.writeText(link);
                            toast.success(tr("ws24.members.1517"));
                          }}
                        >
                          {tr("ws24.members.1534")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          rpc(
                            "resend_invitation",
                            { _id: i["id"] },
                            review ? tr("ws24.members.1518") : tr("ws24.members.1519"),
                          )
                        }
                      >
                        {review ? tr("ws24.members.1520") : tr("ws24.members.1521")}
                      </Button>
                      {(active || review) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            rpc("revoke_invitation", { _id: i["id"] }, tr("ws24.members.1522"))
                          }
                        >
                          {tr("ws24.keys.31")}
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <EmptyState title={tr("ws24.members.1523")} />
      )}

      <h2 className="mb-3 mt-8 text-lg font-bold">{tr("ws24.members.1535")}</h2>
      {audit.data?.length ? (
        <ul className="space-y-1 text-sm">
          {audit.data.map((a) => (
            <li key={a["id"]} className="rounded-lg border bg-card px-3 py-1.5">
              <b>{ACTION[a["action"]] ?? a["action"]}</b> —{" "}
              {new Date(a["created_at"]).toLocaleString(loc("ar"))}
              {a["before"] && (
                <span className="text-muted-foreground">
                  {" "}
                  {tr("ws24.members.1536")} {fmt(a["before"])}
                </span>
              )}
              {a["after"] && (
                <span className="text-muted-foreground">
                  {" "}
                  {tr("ws24.members.1537")} {fmt(a["after"])}
                </span>
              )}
              {a["reason"] && (
                <span>
                  {" "}
                  {tr("ws24.members.1538")} {a["reason"]}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={tr("ws24.members.1524")} />
      )}
    </>
  );
}

function fmt(v: Record<string, unknown>) {
  return Object.entries(v)
    .map(
      ([k, x]) =>
        `${k}: ${k === "role" && typeof x === "string" ? (ROLE_LABELS[x as Role] ?? x) : String(x)}`,
    )
    .join(tr("ws24.panels.201"));
}
