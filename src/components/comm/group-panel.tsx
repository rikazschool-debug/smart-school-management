import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PresenceBadge, usePresenceConv, usePresenceMyConvs, type Presence } from "@/lib/presence";
import { ask, askText } from "@/components/confirm";
import { selectCls } from "@/components/ui/native-select";
import { useState } from "react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { arabicError, useSession } from "@/lib/session";
import { GROUP_TYPE_LABEL, fmtDateTime } from "@/i18n/ws23";
import { PeoplePicker } from "@/components/people-picker";

import { useT, tr } from "@/i18n";
const sel = selectCls("w-full", true);
const ACTION = (): Record<string, string> => ({
  group_create: tr("ws23.gp.1"),
  member_add: tr("ws23.gp.2"),
  member_remove: tr("ws23.gp.3"),
  member_leave: tr("ws23.gp.4"),
  role_change: tr("ws23.gp.5"),
  owner_transfer: tr("ws23.gp.6"),
  group_archive: tr("ws23.gp.7"),
  group_reopen: tr("ws23.gp.8"),
  settings_update: tr("ws23.gp.9"),
  derived_add: tr("ws23.gp.10"),
  derived_remove: tr("ws23.gp.11"),
  moderate_delete: tr("ws23.gp.12"),
});

export function GroupPanel({
  convId,
  myRole,
  onChanged,
}: {
  convId: string;
  myRole: string | null;
  onChanged: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const { user, active } = useSession();
  const conv = useQuery({
    queryKey: ["conv", convId],
    queryFn: async () => {
      const { data, error } = await db
        .from("conversations")
        .select("*, departments(name)")
        .eq("id", convId)
        .single();
      if (error) throw error;
      return data as Row;
    },
  });
  const people = useQuery({
    queryKey: ["people", convId],
    queryFn: async () => {
      const { data, error } = await db.rpc("conversation_people", {
        _conv: convId,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const pres = usePresenceConv(convId);
  const audit = useQuery({
    queryKey: ["audit", convId],
    queryFn: async () => {
      const { data } = await db
        .from("comm_audit")
        .select("id, action, details, created_at, actor")
        .eq("conversation_id", convId)
        .order("created_at", { ascending: false })
        .limit(50);
      return (data ?? []) as Row[];
    },
  });
  const [adding, setAdding] = useState<string[]>([]);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["conv", convId] });
    qc.invalidateQueries({ queryKey: ["people", convId] });
    qc.invalidateQueries({ queryKey: ["audit", convId] });
    onChanged();
  };
  const call = async (fn: string, args: Row, ok: string) => {
    const { error } = await db.rpc(fn, args);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(ok);
      refresh();
    }
  };
  if (conv.isLoading || people.isLoading) return <LoadingState />;
  if (conv.error)
    return <ErrorState message={arabicError(conv.error)} onRetry={() => conv.refetch()} />;
  const c = conv.data!;
  const isAdmin = myRole === "owner" || myRole === "moderator" || myRole === null;
  const isOwner = myRole === "owner" || myRole === null;
  // Adding members by hand is administrative (owner of the organization, or the principal of this school) — mirrors add_group_members.
  const canAddMembers =
    !!active &&
    (active.role === "org_owner"
      ? active.orgId === c["org_id"]
      : active.role === "principal" && !!c["school_id"] && active.schoolId === c["school_id"]);
  const names = Object.fromEntries((people.data ?? []).map((p) => [p["user_id"], p["full_name"]]));

  return (
    <div className="space-y-5 text-sm">
      <section className="rounded-xl border bg-card p-3">
        <h3 className="font-bold">{c["title"]}</h3>
        {c["description"] && <p className="mt-1 text-muted-foreground">{c["description"]}</p>}
        <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
          <li>
            {t("ws23.gp.13")} {GROUP_TYPE_LABEL[c["group_type"]] ?? "—"}
          </li>
          <li>
            {t("ws23.gp.14")}{" "}
            {c["membership_mode"] === "derived"
              ? t("ws23.gp.15", { p0: c["departments"]?.name ?? "" })
              : t("ws23.gp.16")}
          </li>
          <li>
            {t("ws23.gp.17")} {c["post_policy"] === "all" ? t("ws23.gp.18") : t("ws23.gp.19")}
          </li>
          <li>
            {t("ws23.gp.20")} {c["history_policy"] === "full" ? t("ws23.gp.21") : t("ws23.gp.22")}
          </li>
          <li>
            {t("ws23.gp.23")} {c["allow_attachments"] ? t("ws23.gp.24") : t("ws23.gp.25")}
          </li>
          <li>
            {t("ws23.gp.26")} {c["status"] === "archived" ? t("ws23.gp.27") : t("ws23.gp.28")}
            {c["expires_at"] ? t("ws23.gp.29", { p0: c["expires_at"] }) : ""}
          </li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {myRole && myRole !== "owner" && c["membership_mode"] === "manual" && (
            <Button
              size="sm"
              variant="outline"
              onClick={async () =>
                (await ask(t("ws23.gp.30"), { ok: t("ws23.gp.31") })) &&
                call("leave_group", { _conv: convId }, t("ws23.gp.32"))
              }
            >
              {t("ws23.gp.31")}
            </Button>
          )}
          {isOwner && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                call(
                  "set_group_status",
                  {
                    _conv: convId,
                    _status: c["status"] === "archived" ? "active" : "archived",
                  },
                  c["status"] === "archived" ? t("ws23.gp.33") : t("ws23.gp.34"),
                )
              }
            >
              {c["status"] === "archived" ? t("ws23.gp.8") : t("ws23.gp.35")}
            </Button>
          )}
        </div>
      </section>

      {isAdmin && <Settings c={c} onSaved={refresh} />}

      <section>
        <h3 className="mb-2 font-bold">
          {t("ws23.gp.36")}
          {people.data?.length ?? 0})
        </h3>
        <ul className="divide-y rounded-xl border bg-card">
          {(people.data ?? []).map((p) => (
            <li key={p["user_id"]} className="flex flex-wrap items-center gap-2 p-2">
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate">
                  {p["full_name"]} {p["user_id"] === user.id && t("ws23.gp.37")}
                </span>
                <PresenceBadge compact p={pres.data?.get(p["user_id"])} />
              </span>
              <span className="text-xs text-muted-foreground">
                {p["role"] === "owner"
                  ? t("ws23.gp.38")
                  : p["role"] === "moderator"
                    ? t("ws23.gp.39")
                    : t("ws23.gp.40")}
                {p["source"] === "derived" ? t("ws23.gp.41") : ""}
              </span>
              {isOwner && p["role"] !== "owner" && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      call(
                        "set_group_role",
                        {
                          _conv: convId,
                          _user: p["user_id"],
                          _role: p["role"] === "moderator" ? "member" : "moderator",
                        },
                        t("ws23.gp.42"),
                      )
                    }
                  >
                    {p["role"] === "moderator" ? t("ws23.gp.43") : t("ws23.gp.44")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () =>
                      (await ask(t("ws23.gp.45", { p0: p["full_name"] }), {
                        ok: t("ws23.gp.46"),
                      })) &&
                      call(
                        "transfer_group_owner",
                        { _conv: convId, _user: p["user_id"] },
                        t("ws23.gp.47"),
                      )
                    }
                  >
                    {t("ws23.gp.6")}
                  </Button>
                </>
              )}
              {isAdmin &&
                p["role"] !== "owner" &&
                p["source"] !== "derived" &&
                p["user_id"] !== user.id && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    onClick={async () =>
                      (await ask(t("ws23.gp.48", { p0: p["full_name"] }), {
                        destructive: true,
                        ok: t("ws23.gp.49"),
                      })) &&
                      call(
                        "remove_group_member",
                        { _conv: convId, _user: p["user_id"] },
                        t("ws23.gp.50"),
                      )
                    }
                  >
                    {t("ws23.gp.49")}
                  </Button>
                )}
            </li>
          ))}
        </ul>
      </section>

      {canAddMembers && c["membership_mode"] === "manual" && c["status"] === "active" && (
        <section className="space-y-2 rounded-xl border bg-card p-3">
          <h3 className="font-bold">{t("ws23.gp.51")}</h3>
          <p className="text-xs text-muted-foreground">
            {t("ws23.gp.52")} {c["history_policy"] === "full" ? t("ws23.gp.53") : t("ws23.gp.54")}
          </p>
          <PeoplePicker
            purpose="group"
            school={c["school_id"]}
            org={c["org_id"]}
            label={t("ws23.gp.51")}
            exclude={(people.data ?? []).map((p) => p["user_id"])}
            value={adding}
            onChange={setAdding}
          />
          <Button
            size="sm"
            disabled={!adding.length}
            onClick={async () => {
              await call(
                "add_group_members",
                { _conv: convId, _users: adding },
                t("ws23.gp.55", { p0: adding.length }),
              );
              setAdding([]);
            }}
          >
            {t("ws23.gp.56")} {adding.length || ""}
          </Button>
        </section>
      )}

      {isAdmin && (
        <section>
          <h3 className="mb-2 font-bold">{t("ws23.gp.57")}</h3>
          {!audit.data?.length ? (
            <p className="text-xs text-muted-foreground">{t("ws23.gp.58")}</p>
          ) : (
            <ul className="space-y-1 text-xs">
              {audit.data.map((a) => (
                <li key={a["id"]} className="rounded bg-muted/50 px-2 py-1">
                  {fmtDateTime(a["created_at"])} — {ACTION()[a["action"]] ?? a["action"]}
                  {a["details"]?.user ? `: ${names[a["details"].user] ?? t("ws23.gp.59")}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Settings({ c, onSaved }: { c: Row; onSaved: () => void }) {
  const t = useT();
  const [v, setV] = useState({
    title: c["title"],
    description: c["description"] ?? "",
    post_policy: c["post_policy"],
    allow_attachments: c["allow_attachments"],
    history_policy: c["history_policy"],
    expires_at: c["expires_at"] ?? "",
  });
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        {t("ws23.gp.9")}
      </Button>
    );
  return (
    <form
      className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const { error } = await db.rpc("update_group_settings", {
          _conv: c["id"],
          _expected: c["updated_at"],
          _title: v.title,
          _description: v.description,
          _post_policy: v.post_policy,
          _allow_attachments: v.allow_attachments,
          _history_policy: v.history_policy,
          _expires_at: v.expires_at || null,
        });
        if (error) return void toast.error(arabicError(error));
        toast.success(t("ws23.gp.60"));
        setOpen(false);
        onSaved();
      }}
    >
      <div className="space-y-1">
        <Label htmlFor="gt">{t("ws23.gp.61")}</Label>
        <Input id="gt" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="ge">{t("ws23.gp.62")}</Label>
        <Input
          id="ge"
          type="date"
          value={v.expires_at}
          onChange={(e) => setV({ ...v, expires_at: e.target.value })}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor="gd">{t("ws23.gp.63")}</Label>
        <Input
          id="gd"
          value={v.description}
          onChange={(e) => setV({ ...v, description: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="gp">{t("ws23.gp.64")}</Label>
        <select
          id="gp"
          className={sel}
          value={v.post_policy}
          onChange={(e) => setV({ ...v, post_policy: e.target.value })}
        >
          <option value="all">{t("ws23.gp.18")}</option>
          <option value="moderators">{t("ws23.gp.19")}</option>
        </select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="gh">{t("ws23.gp.65")}</Label>
        <select
          id="gh"
          className={sel}
          value={v.history_policy}
          onChange={(e) => setV({ ...v, history_policy: e.target.value })}
        >
          <option value="from_join">{t("ws23.gp.66")}</option>
          <option value="full">{t("ws23.gp.67")}</option>
        </select>
      </div>
      <label className="flex items-center gap-2 sm:col-span-2">
        <input
          type="checkbox"
          checked={v.allow_attachments}
          onChange={(e) => setV({ ...v, allow_attachments: e.target.checked })}
        />{" "}
        {t("ws23.gp.68")}
      </label>
      <p className="text-xs text-muted-foreground sm:col-span-2">{t("ws23.gp.69")}</p>
      <div className="flex gap-2 sm:col-span-2">
        <Button size="sm">{t("ws23.gp.70")}</Button>
        <Button size="sm" type="button" variant="ghost" onClick={() => setOpen(false)}>
          {t("ws23.gp.71")}
        </Button>
      </div>
    </form>
  );
}
