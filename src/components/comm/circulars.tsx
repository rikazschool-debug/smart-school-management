import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ask, askText } from "@/components/confirm";
import { selectCls } from "@/components/ui/native-select";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Paperclip } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ExportButtons } from "@/components/list-tools";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { arabicError, type AppContext } from "@/lib/session";
import { canPublishCircularWith } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { DeptPicker } from "@/components/comm/dept-picker";
import { BUCKET, SafeText, openFile } from "@/lib/comm";
import { PRIORITY_LABEL, ROLE_AR, fmtDateOnly, fmtDateTime } from "@/i18n/ws23";
import { MemberPicker } from "@/components/comm/member-picker";

import { useT, tr } from "@/i18n";
const sel = selectCls("w-full");
const STATUS = (): Record<string, string> => ({
  draft: tr("ws23.circs.1"),
  published: tr("ws23.circs.2"),
  archived: tr("ws23.circs.3"),
});
const SCOPE = (): Record<string, string> => ({
  school: tr("ws23.circs.4"),
  branches: tr("ws23.circs.5"),
  org: tr("ws23.circs.6"),
});
function useSchools(orgId: string | undefined) {
  return useQuery({
    queryKey: ["org-schools", orgId],
    enabled: !!orgId,
    queryFn: async () =>
      ((
        await db
          .from("schools")
          .select("id, name")
          .eq("org_id", orgId!)
          .eq("is_active", true)
          .order("name")
      ).data ?? []) as Row[],
  });
}
function scopeText(c: Row, schools: Row[] | undefined) {
  const names = ((c["target_schools"] as string[]) ?? [])
    .map((id) => schools?.find((s) => s["id"] === id)?.["name"])
    .filter(Boolean);
  return c["scope"] === "school"
    ? tr("ws23.circs.7", { p0: names[0] ? `: ${names[0]}` : "" })
    : tr("ws23.circs.8", { p0: SCOPE()[c["scope"]] ?? "", p1: names.length });
}

// orgWide (hub, opened from the owner home): list and target the whole organization; the last visited school is only a default, never a limit.
export function CircularsTab({
  ctx,
  focus,
  onFocus,
  orgWide = false,
}: {
  ctx: AppContext & { schoolId: string };
  focus: string | undefined;
  onFocus: (id: string | undefined) => void;
  orgWide?: boolean;
}) {
  const t = useT();
  const manager = canPublishCircularWith(ctx.role, useSchoolPerms(ctx.schoolId));
  const [editing, setEditing] = useState<Row | null>(null);
  const q = useQuery({
    queryKey: ["circulars", orgWide ? `org:${ctx.orgId}` : ctx.schoolId],
    queryFn: async () => {
      const base = db
        .from("circulars")
        .select(
          "*, circular_recipients(user_id, opened_at, ack_required_version, first_version), circular_acks(user_id, version)",
        );
      const { data, error } = await (
        orgWide && ctx.orgId
          ? base.eq("org_id", ctx.orgId)
          : base.or(`school_id.eq.${ctx.schoolId},target_schools.cs.{${ctx.schoolId}}`)
      ).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const { data: auth } = useQuery({
    queryKey: ["me"],
    queryFn: async () => (await db.auth.getUser()).data.user,
  });
  const me = auth?.id;
  const schools = useSchools(ctx.orgId ?? undefined);
  const [f, setF] = useState({
    q: "",
    status: "",
    scope: "",
    branch: "",
    from: "",
    to: "",
  });
  const list = (q.data ?? []).filter(
    (c) =>
      (!f.q || `${c["title"]} ${c["publisher_label"]}`.includes(f.q)) &&
      (!f.status || c["status"] === f.status) &&
      (!f.scope || c["scope"] === f.scope) &&
      (!f.branch || ((c["target_schools"] as string[]) ?? []).includes(f.branch)) &&
      (!f.from || (c["published_at"] ?? c["created_at"]) >= f.from) &&
      (!f.to || (c["published_at"] ?? c["created_at"]).slice(0, 10) <= f.to),
  );
  if (editing)
    return (
      <CircularEditor
        ctx={ctx}
        orgWide={orgWide}
        initial={editing}
        onDone={() => {
          setEditing(null);
          q.refetch();
        }}
      />
    );
  const current = focus ? q.data?.find((c) => c["id"] === focus) : undefined;
  if (current)
    return (
      <CircularView
        c={current}
        me={me}
        manager={manager}
        onBack={() => onFocus(undefined)}
        onChanged={() => q.refetch()}
        onEdit={() => setEditing(current)}
      />
    );
  return (
    <div className="space-y-3">
      {manager && (
        <Button size="sm" onClick={() => setEditing({})}>
          {t("ws23.circs.9")}
        </Button>
      )}
      <div className="grid gap-2 text-sm sm:grid-cols-3 lg:grid-cols-6">
        <Input
          aria-label={t("ws23.circs.10")}
          placeholder={t("ws23.circs.11")}
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
        <select
          aria-label={t("ws23.circs.12")}
          className={sel}
          value={f.status}
          onChange={(e) => setF({ ...f, status: e.target.value })}
        >
          <option value="">{t("ws23.circs.13")}</option>
          {Object.entries(STATUS()).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label={t("ws23.circs.14")}
          className={sel}
          value={f.scope}
          onChange={(e) => setF({ ...f, scope: e.target.value })}
        >
          <option value="">{t("ws23.circs.15")}</option>
          {Object.entries(SCOPE()).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label={t("ws23.circs.16")}
          className={sel}
          value={f.branch}
          onChange={(e) => setF({ ...f, branch: e.target.value })}
        >
          <option value="">{t("ws23.circs.17")}</option>
          {(schools.data ?? []).map((s) => (
            <option key={s["id"]} value={s["id"]}>
              {s["name"]}
            </option>
          ))}
        </select>
        <Input
          aria-label={t("ws23.circs.18")}
          type="date"
          value={f.from}
          onChange={(e) => setF({ ...f, from: e.target.value })}
        />
        <Input
          aria-label={t("ws23.circs.19")}
          type="date"
          value={f.to}
          onChange={(e) => setF({ ...f, to: e.target.value })}
        />
      </div>
      {list.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {list.length} {t("ws23.circs.20")}
          </span>
          <ExportButtons
            title={t("ws23.circs.21")}
            school={ctx.schoolName}
            filters={
              [
                f.q && t("ws23.circs.22", { p0: f.q }),
                f.status && t("ws23.circs.23", { p0: STATUS()[f.status] ?? "" }),
                f.scope && t("ws23.circs.24", { p0: SCOPE()[f.scope] ?? "" }),
                f.from && t("ws23.circs.25", { p0: f.from }),
                f.to && t("ws23.circs.26", { p0: f.to }),
              ].filter(Boolean) as string[]
            }
            headers={[
              t("ws23.circs.27"),
              t("ws23.circs.28"),
              t("ws23.circs.12"),
              t("ws23.circs.29"),
              t("ws23.circs.30"),
              t("ws23.circs.31"),
              t("ws23.circs.32"),
            ]}
            rows={() =>
              list.map((c) => {
                const r = (c["circular_recipients"] ?? []) as Row[];
                return [
                  c["title"],
                  c["publisher_label"] ?? "",
                  STATUS()[c["status"]] ?? c["status"],
                  SCOPE()[c["scope"]] ?? c["scope"],
                  String(c["published_at"] ?? "").slice(0, 10),
                  r.length,
                  r.filter((x) => x["opened_at"]).length,
                ];
              })
            }
          />
        </div>
      )}
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <div className="space-y-2">
          <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
          <Button size="sm" variant="outline" onClick={() => q.refetch()}>
            {t("ws23.circs.33")}
          </Button>
        </div>
      ) : !list.length ? (
        <EmptyState title={q.data?.length ? t("ws23.circs.34") : t("ws23.circs.35")} />
      ) : (
        <ul className="space-y-2">
          {list.map((c) => {
            const mine = (c["circular_recipients"] as Row[]).find((r) => r["user_id"] === me);
            const needAck =
              mine?.["ack_required_version"] &&
              !(c["circular_acks"] as Row[]).some(
                (a) => a["user_id"] === me && a["version"] >= mine?.["ack_required_version"],
              );
            return (
              <li key={c["id"]}>
                <button
                  className="w-full rounded-xl border bg-card p-3 text-start hover:bg-muted"
                  onClick={() => onFocus(c["id"])}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-1 font-semibold">{c["title"]}</span>
                    {c["priority"] !== "normal" && (
                      <span className="rounded-full bg-destructive/10 px-2 text-xs text-destructive">
                        {PRIORITY_LABEL[c["priority"]]}
                      </span>
                    )}
                    {needAck && (
                      <span className="rounded-full bg-primary/10 px-2 text-xs text-primary">
                        {t("ws23.circs.36")}
                      </span>
                    )}
                    {mine && !mine?.["opened_at"] && (
                      <span
                        className="size-2 rounded-full bg-primary"
                        aria-label={t("ws23.circs.37")}
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c["publisher_label"]} • {scopeText(c, schools.data)} • {STATUS()[c["status"]]}
                    {c["requires_ack"]
                      ? t("ws23.circs.38", {
                          p0: c["ack_due"] ? t("ws23.circs.39", { p0: c["ack_due"] }) : "",
                        })
                      : ""}
                    {c["version"] > 1 ? t("ws23.circs.40", { p0: c["version"] }) : ""}
                    {c["published_at"] ? ` • ${fmtDateOnly(c["published_at"])}` : ""}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function useFiles(id: string) {
  return useQuery({
    queryKey: ["circ-files", id],
    queryFn: async () =>
      ((await db.from("files").select("*").eq("source_type", "circular").eq("source_id", id))
        .data ?? []) as Row[],
  });
}

function CircularView({
  c,
  me,
  manager: schoolManager,
  onBack,
  onChanged,
  onEdit,
}: {
  c: Row;
  me: string | undefined;
  manager: boolean;
  onBack: () => void;
  onChanged: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const perm = useQuery({
    queryKey: ["circ-can", c["id"]],
    queryFn: async () => !!(await db.rpc("can_manage_circular", { _c: c["id"] })).data,
  });
  const manager = !!perm.data;
  // the actual person behind the publishing body is shown only to those allowed to manage this circular
  const actual = useQuery({
    queryKey: ["circ-publisher", c["id"], c["version"]],
    enabled: manager && c["status"] !== "draft",
    queryFn: async () => {
      const { data: v } = await db
        .from("circular_versions")
        .select("published_by")
        .eq("circular_id", c["id"])
        .eq("version", c["version"])
        .maybeSingle();
      if (!v) return null;
      const { data: p } = await db
        .from("profiles")
        .select("full_name, email")
        .eq("id", (v as Row)["published_by"])
        .maybeSingle();
      return ((p as Row | null)?.["full_name"] || (p as Row | null)?.["email"]) ?? null;
    },
  });
  const [busy, setBusy] = useState(false);
  const files = useFiles(c["id"]);
  const mine = (c["circular_recipients"] as Row[]).find((r) => r["user_id"] === me);
  const acked = mine?.["ack_required_version"]
    ? (c["circular_acks"] as Row[]).find(
        (a) => a["user_id"] === me && a["version"] >= mine?.["ack_required_version"],
      )
    : null;
  useEffect(() => {
    if (mine && !mine?.["opened_at"] && c["status"] !== "draft")
      db.rpc("open_circular", { _id: c["id"] }).then(onChanged);
  }, [c["id"]]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pub, setPub] = useState<{ fp: string; rows: Row[] } | null>(null);
  const [rev, setRev] = useState<{
    title: string;
    body: string;
    ack: boolean;
  } | null>(null);
  return (
    <article className="space-y-3 rounded-2xl border bg-card p-4">
      <Button size="sm" variant="ghost" onClick={onBack}>
        {t("ws23.circs.41")}
      </Button>
      <h2 className="text-xl font-bold">{c["title"]}</h2>
      <p className="text-xs text-muted-foreground">
        {c["publisher_label"]}
        {actual.data ? t("ws23.circs.42", { p0: actual.data }) : ""} •{" "}
        {PRIORITY_LABEL[c["priority"]]} • {STATUS()[c["status"]]} {t("ws23.circs.43")}{" "}
        {c["version"] || "—"}
        {c["ack_due"] ? t("ws23.circs.44", { p0: c["ack_due"] }) : ""}
      </p>
      {mine && c["version"] > (mine["first_version"] ?? 1) && (
        <p className="rounded-md bg-muted p-2 text-xs">
          {t("ws23.circs.45")} {c["version"]}).
          {acked ? "" : mine["ack_required_version"] === c["version"] ? t("ws23.circs.46") : ""}
        </p>
      )}
      <div className="text-sm">
        <SafeText text={c["body"]} />
      </div>
      {files.data && files.data.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {files.data.map((f) => (
            <li key={f["id"]}>
              <button
                onClick={() => openFile(f)}
                className="flex items-center gap-1 rounded-full border px-3 py-1 text-xs hover:bg-muted"
              >
                <Paperclip className="size-3" />
                {f["name"]}
              </button>
            </li>
          ))}
        </ul>
      )}
      {mine?.["ack_required_version"] &&
        c["status"] === "published" &&
        (acked ? (
          <p className="flex items-center gap-2 text-sm text-primary">
            <CheckCircle2 className="size-4" /> {t("ws23.circs.47")} {acked["version"]}
          </p>
        ) : (
          <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">
            <p>
              {t("ws23.circs.48")} {c["version"]}.
            </p>
            <Button
              size="sm"
              className="mt-2"
              onClick={async () => {
                const { error } = await db.rpc("ack_circular", {
                  _id: c["id"],
                });
                if (error) return void toast.error(arabicError(error));
                toast.success(t("ws23.circs.49"));
                onChanged();
                qc.invalidateQueries({ queryKey: ["notif-unread"] });
              }}
            >
              {t("ws23.circs.50")}
            </Button>
          </div>
        ))}
      {manager && (
        <div className="space-y-3 border-t pt-3">
          <div className="flex flex-wrap gap-2">
            {c["status"] === "draft" && (
              <Button size="sm" variant="outline" onClick={onEdit}>
                {t("ws23.circs.51")}
              </Button>
            )}
            {c["status"] === "draft" && (
              <Button
                size="sm"
                onClick={async () => {
                  if (busy) return;
                  setBusy(true);
                  const pv = await db.rpc("circular_draft_preview", {
                    _id: c["id"],
                  });
                  setBusy(false);
                  if (pv.error) return void toast.error(arabicError(pv.error));
                  setPub(pv.data as { fp: string; rows: Row[] });
                }}
                disabled={busy}
              >
                {busy ? t("ws23.circs.52") : t("ws23.circs.53")}
              </Button>
            )}
            {c["status"] === "published" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  setRev({
                    title: c["title"],
                    body: c["body"],
                    ack: c["requires_ack"],
                  })
                }
              >
                {t("ws23.circs.54")}
              </Button>
            )}
            {c["status"] === "published" && c["requires_ack"] && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const { data, error } = await db.rpc("remind_circular_ack", {
                    _id: c["id"],
                  });
                  if (error) toast.error(arabicError(error));
                  else toast.success(t("ws23.circs.55", { p0: data }));
                }}
              >
                {t("ws23.circs.56")}
              </Button>
            )}
            {c["status"] === "archived" && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  const { error } = await db.rpc("reopen_circular", {
                    _id: c["id"],
                  });
                  if (error) toast.error(arabicError(error));
                  else {
                    toast.success(t("ws23.circs.57"));
                    onChanged();
                  }
                }}
              >
                {t("ws23.circs.58")}
              </Button>
            )}
            {c["status"] === "published" && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (!(await ask(t("ws23.circs.59"), { ok: t("ws23.circs.60") }))) return;
                  const { error } = await db.rpc("archive_circular", {
                    _id: c["id"],
                  });
                  if (error) toast.error(arabicError(error));
                  else onChanged();
                }}
              >
                {t("ws23.circs.60")}
              </Button>
            )}
          </div>
          {pub && c["status"] === "draft" && (
            <div className="space-y-2 rounded-lg border p-3">
              <p className="font-semibold">{t("ws23.circs.61")}</p>
              <PreviewList
                rows={pub.rows}
                categories={audienceCategories((c["audience"] ?? {}) as Row)}
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy || !pub.rows.some((r) => r["included"])}
                  onClick={async () => {
                    setBusy(true);
                    const { data, error } = await db.rpc("publish_circular_checked", {
                      _id: c["id"],
                      _fp: pub.fp,
                    });
                    setBusy(false);
                    if (error) {
                      toast.error(arabicError(error));
                      setPub(null);
                    } else {
                      toast.success(t("ws23.circs.62", { p0: data }));
                      setPub(null);
                      onChanged();
                    }
                  }}
                >
                  {busy ? t("ws23.circs.63") : t("ws23.circs.64")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPub(null)}>
                  {t("ws23.circs.65")}
                </Button>
              </div>
            </div>
          )}
          {rev && (
            <form
              className="space-y-2 rounded-lg border p-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const { data, error } = await db.rpc("revise_circular", {
                  _id: c["id"],
                  _title: rev.title,
                  _body: rev.body,
                  _requires_new_ack: rev.ack,
                });
                if (error) return void toast.error(arabicError(error));
                toast.success(t("ws23.circs.66", { p0: data }));
                setRev(null);
                onChanged();
              }}
            >
              <p className="text-xs text-muted-foreground">{t("ws23.circs.67")}</p>
              <Input
                aria-label={t("ws23.circs.27")}
                value={rev.title}
                onChange={(e) => setRev({ ...rev, title: e.target.value })}
              />
              <Textarea
                aria-label={t("ws23.circs.68")}
                rows={5}
                value={rev.body}
                onChange={(e) => setRev({ ...rev, body: e.target.value })}
              />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={rev.ack}
                  onChange={(e) => setRev({ ...rev, ack: e.target.checked })}
                />{" "}
                {t("ws23.circs.69")}
              </label>
              <div className="flex gap-2">
                <Button size="sm">{t("ws23.circs.70")}</Button>
                <Button size="sm" type="button" variant="ghost" onClick={() => setRev(null)}>
                  {t("ws23.circs.65")}
                </Button>
              </div>
            </form>
          )}
          {c["status"] !== "draft" && <Versions id={c["id"]} />}
        </div>
      )}
      {(manager || schoolManager) && c["status"] !== "draft" && (
        <Stats id={c["id"]} title={c["title"]} />
      )}
    </article>
  );
}

function Stats({ id, title }: { id: string; title: string }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["circ-stats", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("circular_stats", { _id: id });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [f, setF] = useState({ branch: "", role: "", version: "" });
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return (
      <div className="space-y-2">
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
        <Button size="sm" variant="outline" onClick={() => q.refetch()}>
          {t("ws23.circs.33")}
        </Button>
      </div>
    );
  const all = q.data ?? [];
  const branches = [...new Map(all.map((r) => [r["school_id"], r["school_name"]])).entries()];
  const rolesSet = [
    ...new Set(
      all.flatMap((r) =>
        String(r["role"] ?? "")
          .split(",")
          .filter(Boolean),
      ),
    ),
  ];
  const filtered = all.filter(
    (r) =>
      (!f.branch || r["school_id"] === f.branch) &&
      (!f.role ||
        String(r["role"] ?? "")
          .split(",")
          .includes(f.role)) &&
      (!f.version || String(r["acked_version"] ?? "") === f.version),
  );
  const rows = filtered.filter((r) => r["eligible"]);
  const gone = filtered.filter((r) => !r["eligible"]);
  const opened = rows.filter((r) => r["opened_at"]).length;
  const need = rows.filter((r) => r["ack_required_version"]);
  const acked = need.filter(
    (r) => r["acked_version"] != null && r["acked_version"] >= r["ack_required_version"],
  ).length;
  const ackText = (r: Row) =>
    !r["ack_required_version"]
      ? t("ws23.circs.71")
      : r["acked_at"]
        ? t("ws23.circs.72", {
            p0: fmtDateTime(r["acked_at"]),
            p1: r["acked_version"],
            p2: r["acked_version"] < r["ack_required_version"] ? t("ws23.circs.73") : "",
          })
        : t("ws23.circs.74");
  function exportCsv() {
    const esc = (x: unknown) => {
      const v = String(x ?? "");
      return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replaceAll('"', '""')}"`;
    };
    const lines = [
      [
        t("ws23.circs.75"),
        t("ws23.circs.16"),
        t("ws23.circs.76"),
        t("ws23.circs.77"),
        t("ws23.circs.78"),
        t("ws23.circs.79"),
        t("ws23.circs.80"),
      ]
        .map(esc)
        .join(","),
    ].concat(
      filtered.map((r) =>
        [
          r["full_name"],
          r["school_name"],
          r["role"],
          r["eligible"] ? t("ws23.circs.81") : t("ws23.circs.82"),
          r["added_reason"] === "manual" ? t("ws23.circs.83") : t("ws23.circs.84"),
          r["opened_at"] ?? "",
          ackText(r),
        ]
          .map(esc)
          .join(","),
      ),
    );
    const url = URL.createObjectURL(
      new Blob(["\ufeff" + lines.join("\n")], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = t("ws23.circs.85", { p0: title });
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <section className="space-y-2 border-t pt-3 text-sm">
      <h3 className="font-bold">
        {t("ws23.circs.86")} {rows.length} {t("ws23.circs.87")} {opened}
        {need.length ? t("ws23.circs.88", { p0: acked, p1: need.length - acked }) : ""}
        {gone.length ? t("ws23.circs.89", { p0: gone.length }) : ""}
      </h3>
      <div className="flex flex-wrap gap-2">
        {branches.length > 1 && (
          <select
            aria-label={t("ws23.circs.90")}
            className={sel + " w-auto"}
            value={f.branch}
            onChange={(e) => setF({ ...f, branch: e.target.value })}
          >
            <option value="">{t("ws23.circs.17")}</option>
            {branches.map(([k, n]) => (
              <option key={k} value={k}>
                {n}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t("ws23.circs.91")}
          className={sel + " w-auto"}
          value={f.role}
          onChange={(e) => setF({ ...f, role: e.target.value })}
        >
          <option value="">{t("ws23.circs.92")}</option>
          {rolesSet.map((r) => (
            <option key={r} value={r}>
              {ROLE_AR[r] ?? r}
            </option>
          ))}
        </select>
        <select
          aria-label={t("ws23.circs.93")}
          className={sel + " w-auto"}
          value={f.version}
          onChange={(e) => setF({ ...f, version: e.target.value })}
        >
          <option value="">{t("ws23.circs.94")}</option>
          {[...new Set(all.map((r) => r["acked_version"]).filter((x) => x != null))].map((v) => (
            <option key={v} value={String(v)}>
              {t("ws23.circs.95")} {v}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" onClick={exportCsv}>
          {t("ws23.circs.96")}
        </Button>
        <ExportButtons
          title={t("ws23.circs.97", { p0: title })}
          headers={[
            t("ws23.circs.75"),
            t("ws23.circs.16"),
            t("ws23.circs.76"),
            t("ws23.circs.77"),
            t("ws23.circs.79"),
            t("ws23.circs.80"),
          ]}
          filters={
            [
              f.branch &&
                t("ws23.circs.98", {
                  p0: branches.find(([k]) => k === f.branch)?.[1] ?? "",
                }),
              f.role && t("ws23.circs.99", { p0: ROLE_AR[f.role] ?? f.role }),
              f.version && t("ws23.circs.100", { p0: f.version }),
            ].filter(Boolean) as string[]
          }
          rows={() =>
            filtered.map((r) => [
              r["full_name"],
              r["school_name"],
              String(r["role"] ?? "")
                .split(",")
                .map((x) => ROLE_AR[x] ?? x)
                .join(tr("ws23.sep")),
              r["eligible"] ? t("ws23.circs.81") : t("ws23.circs.82"),
              r["opened_at"] ? fmtDateTime(r["opened_at"]) : "",
              ackText(r),
            ])
          }
        />
      </div>
      <div className="max-h-72 overflow-auto rounded-lg border">
        <table className="w-full text-xs">
          <thead className="bg-muted">
            <tr>
              <th className="p-2 text-start">{t("ws23.circs.75")}</th>
              <th className="p-2 text-start">{t("ws23.circs.16")}</th>
              <th className="p-2 text-start">{t("ws23.circs.76")}</th>
              <th className="p-2 text-start">{t("ws23.circs.79")}</th>
              <th className="p-2 text-start">{t("ws23.circs.80")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r["user_id"]} className="border-t">
                <td className="p-2">
                  {r["full_name"]}
                  {r["added_reason"] === "manual" ? t("ws23.circs.101") : ""}
                </td>
                <td className="p-2">{r["school_name"]}</td>
                <td className="p-2">
                  {String(r["role"] ?? "")
                    .split(",")
                    .map((x) => ROLE_AR[x] ?? x)
                    .join(tr("ws23.sep"))}
                </td>
                <td className="p-2">{r["opened_at"] ? fmtDateTime(r["opened_at"]) : "—"}</td>
                <td className="p-2">{ackText(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {gone.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            {t("ws23.circs.102")}
            {gone.length}
            {t("ws23.circs.103")}
          </summary>
          <ul className="mt-1 list-disc ps-5 text-xs">
            {gone.map((r) => (
              <li key={r["user_id"]}>
                {r["full_name"]} — {r["school_name"]} — {ackText(r)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Versions({ id }: { id: string }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["circ-versions", id],
    queryFn: async () =>
      ((
        await db
          .from("circular_versions")
          .select("version, title, body, published_at, requires_ack, publisher_label")
          .eq("circular_id", id)
          .order("version", { ascending: false })
      ).data ?? []) as Row[],
  });
  if (!q.data || q.data.length < 2) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-semibold">
        {t("ws23.circs.104")}
        {q.data.length})
      </summary>
      <ul className="mt-2 space-y-2">
        {q.data.map((v) => (
          <li key={v["version"]} className="rounded border p-2">
            <b>
              {t("ws23.circs.95")} {v["version"]}
            </b>{" "}
            — {fmtDateTime(v["published_at"])}
            {v["publisher_label"] ? ` — ${v["publisher_label"]}` : ""}
            <p className="font-semibold">{v["title"]}</p>
            <p className="whitespace-pre-wrap text-muted-foreground">{v["body"]}</p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function CircularEditor({
  ctx,
  initial,
  onDone,
  orgWide = false,
}: {
  ctx: AppContext & { schoolId: string };
  initial: Row;
  onDone: () => void;
  orgWide?: boolean;
}) {
  const t = useT();
  const a = (initial["audience"] ?? {}) as Row;
  const [v, setV] = useState({
    title: initial["title"] ?? "",
    body: initial["body"] ?? "",
    priority: initial["priority"] ?? "normal",
    requires_ack: !!initial["requires_ack"],
    ack_due: initial["ack_due"] ?? "",
  });
  const [roles, setRoles] = useState<string[]>(a["roles"] ?? []);
  const [depts, setDepts] = useState<string[]>(a["departments"] ?? []);
  const [groups, setGroups] = useState<string[]>(a["groups"] ?? []);
  const [users, setUsers] = useState<string[]>(a["users"] ?? []);
  const [titles, setTitles] = useState<string[]>(a["titles"] ?? []);
  const [family, setFamily] = useState<string[]>(a["family"] ?? []);
  const [stages, setStages] = useState<string[]>(a["stages"] ?? []);
  const [grades, setGrades] = useState<string[]>(a["grades"] ?? []);
  const [sections, setSections] = useState<string[]>(a["sections"] ?? []);
  const [id, setId] = useState<string | null>(initial["id"] ?? null);
  const [preview, setPreview] = useState<Row[] | null>(null);
  const isOwner = ctx.role === "org_owner";
  const [scope, setScope] = useState<string>(
    initial["scope"] ?? (orgWide && isOwner ? "org" : "school"),
  );
  const [home, setHome] = useState<string>(initial["school_id"] ?? ctx.schoolId);
  const [targets, setTargets] = useState<string[]>(
    initial["scope"] === "branches" ? (initial["target_schools"] ?? []) : [],
  );
  const schools = useSchools(ctx.orgId ?? undefined);
  const deptSchools =
    scope === "school"
      ? [home]
      : scope === "branches"
        ? targets
        : (schools.data ?? []).map((x) => x["id"] as string);
  // Groups of every selected branch; membership eligibility is still decided by _circular_audience on the server.
  const groupOpts = useQuery({
    queryKey: ["circ-groups", deptSchools],
    enabled: deptSchools.length > 0,
    queryFn: async () =>
      ((
        await db
          .from("conversations")
          .select("id, title, school_id, group_type")
          .eq("kind", "group")
          .in("school_id", deptSchools)
          .eq("status", "active")
          .order("title")
      ).data ?? []) as Row[],
  });
  const schoolName = (sid: string) =>
    (schools.data ?? []).find((x) => x["id"] === sid)?.["name"] ??
    (sid === ctx.schoolId ? ctx.schoolName : t("ws23.circs.105"));
  const titleCount = new Map<string, number>();
  for (const g of groupOpts.data ?? [])
    titleCount.set(g["title"], (titleCount.get(g["title"]) ?? 0) + 1);
  const groupsBySchool = deptSchools
    .map((sid) => [sid, (groupOpts.data ?? []).filter((g) => g["school_id"] === sid)] as const)
    .filter(([, l]) => l.length);
  const staleGroups = groups.filter(
    (g) => groupOpts.data && !groupOpts.data.some((x) => x["id"] === g),
  );
  const files = useFiles(id ?? "none");
  const opts = useQuery({
    queryKey: ["circ-aud-opts", deptSchools],
    enabled: deptSchools.length > 0,
    queryFn: async () => {
      const { data, error } = await db.rpc("circular_audience_options", {
        _schools: deptSchools,
      });
      if (error) throw error;
      return data as {
        titles: Row[];
        stages: Row[];
        grades: Row[];
        sections: Row[];
      };
    },
  });
  const audience = {
    roles,
    titles,
    family,
    stages: family.length ? stages : [],
    grades: family.length ? grades : [],
    sections: family.length ? sections : [],
    departments: depts,
    groups,
    users,
  };
  const categories = audienceCategories(audience);
  const toggle = (arr: string[], set: (x: string[]) => void, x: string) =>
    set(arr.includes(x) ? arr.filter((y) => y !== x) : [...arr, x]);
  async function save() {
    const { data, error } = await db.rpc("save_circular", {
      _id: id,
      _school: home,
      _title: v.title,
      _body: v.body,
      _publisher: null,
      _priority: v.priority,
      _requires_ack: v.requires_ack,
      _ack_due: v.ack_due || null,
      _aud: audience,
      _scope: scope,
      _schools: scope === "branches" ? targets : null,
    });
    if (error) {
      toast.error(arabicError(error));
      return null;
    }
    setId(data);
    return data as string;
  }
  return (
    <div className="space-y-3 rounded-2xl border bg-card p-4 text-sm">
      <h2 className="font-bold">{id ? t("ws23.circs.106") : t("ws23.circs.9")}</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="ct">{t("ws23.circs.27")}</Label>
          <Input id="ct" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="cb">{t("ws23.circs.68")}</Label>
          <Textarea
            id="cb"
            rows={6}
            value={v.body}
            onChange={(e) => setV({ ...v, body: e.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="cp">{t("ws23.circs.107")}</Label>
          <Input
            id="cp"
            readOnly
            value={
              scope === "school"
                ? t("ws23.circs.108", { p0: schoolName(home) })
                : t("ws23.circs.109", { p0: ctx.orgName })
            }
          />
          <p className="text-xs text-muted-foreground">{t("ws23.circs.110")}</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="cpr">{t("ws23.circs.111")}</Label>
          <select
            id="cpr"
            className={sel}
            value={v.priority}
            onChange={(e) => setV({ ...v, priority: e.target.value })}
          >
            {Object.entries(PRIORITY_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={v.requires_ack}
            onChange={(e) => setV({ ...v, requires_ack: e.target.checked })}
          />{" "}
          {t("ws23.circs.112")}
        </label>
        {v.requires_ack && (
          <div className="space-y-1">
            <Label htmlFor="cd">{t("ws23.circs.113")}</Label>
            <Input
              id="cd"
              type="date"
              value={v.ack_due}
              onChange={(e) => setV({ ...v, ack_due: e.target.value })}
            />
          </div>
        )}
      </div>
      <fieldset className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 font-semibold">{t("ws23.circs.114")}</legend>
        {isOwner ? (
          <div className="flex flex-wrap gap-3">
            {Object.entries(SCOPE()).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1">
                <input
                  type="radio"
                  name="scope"
                  checked={scope === k}
                  onChange={() => {
                    setScope(k);
                    setPreview(null);
                  }}
                />
                {k === "school"
                  ? orgWide
                    ? t("ws23.circs.115")
                    : t("ws23.circs.116")
                  : k === "org"
                    ? t("ws23.circs.117")
                    : t("ws23.circs.118")}
              </label>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground">{t("ws23.circs.119")}</p>
        )}
        {scope === "school" && isOwner && orgWide && (
          <select
            aria-label={t("ws23.circs.120")}
            className={sel}
            value={home}
            onChange={(e) => {
              setHome(e.target.value);
              setGroups([]);
              setPreview(null);
            }}
          >
            {(schools.data ?? []).map((s) => (
              <option key={s["id"]} value={s["id"]}>
                {s["name"]}
              </option>
            ))}
          </select>
        )}
        {scope === "branches" && (
          <div className="flex flex-wrap gap-3">
            {(schools.data ?? []).map((s) => (
              <label key={s["id"]} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={targets.includes(s["id"])}
                  onChange={() => toggle(targets, setTargets, s["id"])}
                />
                {s["name"]}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      <fieldset className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 font-semibold">{t("ws23.circs.121")}</legend>
        <p className="text-xs text-muted-foreground">
          {t("ws23.circs.122")}
          {scope !== "school" ? t("ws23.circs.123") : ""}
        </p>
        <div className="space-y-1">
          <span className="font-semibold">
            {t("ws23.circs.124")} {scope === "school" ? t("ws23.circs.16") : t("ws23.circs.125")}
          </span>
          {opts.isLoading ? (
            <p className="text-xs text-muted-foreground">{t("ws23.circs.126")}</p>
          ) : !(opts.data?.titles ?? []).length ? (
            <p className="text-xs text-muted-foreground">{t("ws23.circs.127")}</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {(opts.data?.titles ?? []).map((t) => (
                <label key={t["title"]} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={titles.includes(t["title"])}
                    onChange={() => {
                      toggle(titles, setTitles, t["title"]);
                      setPreview(null);
                    }}
                  />
                  {t["title"]} <span className="text-xs text-muted-foreground">({t["count"]})</span>
                </label>
              ))}
            </div>
          )}
          {roles.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {t("ws23.circs.128")} {roles.map((r) => ROLE_AR[r] ?? r).join(tr("ws23.sep"))}{" "}
              <button type="button" className="underline" onClick={() => setRoles([])}>
                {t("ws23.circs.129")}
              </button>
            </p>
          )}
        </div>
        <div className="space-y-2 rounded border p-2">
          <span className="font-semibold">{t("ws23.circs.130")}</span>
          <div className="flex flex-wrap gap-3">
            {(
              [
                ["student", t("ws23.circs.131")],
                ["guardian", t("ws23.circs.132")],
              ] as const
            ).map(([k, l]) => (
              <label key={k} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={family.includes(k)}
                  onChange={() => {
                    toggle(family, setFamily, k);
                    setPreview(null);
                  }}
                />
                {l}
              </label>
            ))}
          </div>
          {family.length > 0 && (
            <div className="space-y-2 text-xs">
              <p className="text-muted-foreground">
                {t("ws23.circs.133")}
                {family.includes("guardian") ? t("ws23.circs.134") : ""}.
              </p>
              {deptSchools.map((sid) => {
                const st = (opts.data?.stages ?? []).filter((x) => x["school_id"] === sid);
                if (!st.length) return null;
                return (
                  <div key={sid} className="rounded border p-2">
                    <p className="mb-1 font-semibold">{schoolName(sid)}</p>
                    {st.map((x) => {
                      const gs = (opts.data?.grades ?? []).filter((g) => g["stage_id"] === x["id"]);
                      return (
                        <div key={x["id"]} className="mb-1">
                          <label className="flex items-center gap-1 font-medium">
                            <input
                              type="checkbox"
                              checked={stages.includes(x["id"])}
                              onChange={() => {
                                toggle(stages, setStages, x["id"]);
                                setPreview(null);
                              }}
                            />
                            {x["name"]}
                          </label>
                          <div className="ms-5 flex flex-wrap gap-3">
                            {gs.map((g) => (
                              <span key={g["id"]} className="flex flex-wrap items-center gap-2">
                                <label className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={grades.includes(g["id"])}
                                    onChange={() => {
                                      toggle(grades, setGrades, g["id"]);
                                      setPreview(null);
                                    }}
                                  />
                                  {g["name"]}
                                </label>
                                {(opts.data?.sections ?? [])
                                  .filter((se) => se["grade_id"] === g["id"])
                                  .map((se) => (
                                    <label
                                      key={se["id"]}
                                      className="flex items-center gap-1 text-muted-foreground"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={sections.includes(se["id"])}
                                        onChange={() => {
                                          toggle(sections, setSections, se["id"]);
                                          setPreview(null);
                                        }}
                                      />
                                      {t("ws23.circs.135")} {se["name"]}
                                    </label>
                                  ))}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="space-y-1">
          <span className="text-muted-foreground">{t("ws23.circs.136")}</span>
          <DeptPicker
            org={ctx.orgId ?? null}
            schools={deptSchools}
            value={depts}
            onChange={setDepts}
          />
        </div>
        {groupsBySchool.length > 0 && (
          <div className="space-y-1">
            <span className="text-muted-foreground">{t("ws23.circs.137")}</span>
            {groupsBySchool.map(([sid, list]) => (
              <div key={sid} className="rounded border p-2">
                <p className="mb-1 text-xs font-semibold">{schoolName(sid)}</p>
                <div className="flex flex-wrap gap-3">
                  {list.map((g) => (
                    <label key={g["id"]} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={groups.includes(g["id"])}
                        onChange={() => {
                          toggle(groups, setGroups, g["id"]);
                          setPreview(null);
                        }}
                      />
                      {g["title"]}
                      {(titleCount.get(g["title"]) ?? 0) > 1 && (
                        <span className="text-xs text-muted-foreground">({schoolName(sid)})</span>
                      )}
                      {g["group_type"] === "course" && (
                        <span className="text-xs text-muted-foreground">{t("ws23.circs.138")}</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>
            ))}
            {staleGroups.length > 0 && (
              <p className="text-xs text-warning">
                {staleGroups.length} {t("ws23.circs.139")}
              </p>
            )}
          </div>
        )}
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            {t("ws23.circs.140")}
            {users.length})
          </summary>
          <MemberPicker
            schoolId={scope === "school" ? home : null}
            orgId={ctx.orgId}
            value={users}
            onChange={setUsers}
          />
        </details>
        <Button
          size="sm"
          variant="outline"
          type="button"
          onClick={async () => {
            const { data, error } = await db.rpc("preview_circular_audience", {
              _school: home,
              _aud: audience,
              _scope: scope,
              _schools: scope === "branches" ? targets : null,
            });
            if (error) return void toast.error(arabicError(error));
            setPreview(data as Row[]);
          }}
        >
          {t("ws23.circs.141")}
        </Button>
        {preview && <PreviewList rows={preview} categories={categories} />}
      </fieldset>
      {id && (
        <div className="space-y-1">
          <p className="font-semibold">{t("ws23.circs.142")}</p>
          <ul className="flex flex-wrap gap-2">
            {(files.data ?? []).map((f) => (
              <li key={f["id"]} className="rounded-full border px-3 py-1 text-xs">
                {f["name"]}
              </li>
            ))}
          </ul>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-3 py-1 text-xs hover:bg-muted">
            <Paperclip className="size-3" /> {t("ws23.circs.143")}
            <input
              type="file"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const { data, error } = await db.rpc("create_circular_file", {
                  _circular: id,
                  _name: f.name,
                  _mime: f.type || "application/octet-stream",
                  _size: f.size,
                });
                if (error) return void toast.error(arabicError(error));
                const rec = (data as Row[])[0]!;
                const up = await db.storage
                  .from(BUCKET)
                  .upload(rec["storage_path"], f, { contentType: f.type });
                if (up.error) {
                  await db.from("files").delete().eq("id", rec["id"]);
                  return void toast.error(t("ws23.circs.144"));
                }
                toast.success(t("ws23.circs.145"));
                files.refetch();
              }}
            />
          </label>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          onClick={async () => {
            if (await save()) toast.success(t("ws23.circs.146"));
          }}
        >
          {t("ws23.circs.147")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t("ws23.circs.148")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("ws23.circs.149")}</p>
    </div>
  );
}

export function audienceCategories(a: Row): string[] {
  const c: string[] = [];
  if (a["titles"]?.length || a["roles"]?.length) c.push(tr("ws23.circs.150"));
  if (a["family"]?.includes("student")) c.push(tr("ws23.circs.131"));
  if (a["family"]?.includes("guardian")) c.push(tr("ws23.circs.132"));
  if (a["departments"]?.length) c.push(tr("ws23.circs.151"));
  if (a["groups"]?.length) c.push(tr("ws23.circs.152"));
  if (a["users"]?.length) c.push(tr("ws23.circs.153"));
  return c;
}

function PreviewList({ rows, categories = [] }: { rows: Row[]; categories?: string[] }) {
  const t = useT();
  const inc = rows.filter((r) => r["included"]);
  const exc = rows.filter((r) => !r["included"]);
  const counts = new Map<string, number>();
  for (const r of inc) counts.set(r["school_name"], (counts.get(r["school_name"]) ?? 0) + 1);
  const byBranch = [...counts];
  return (
    <div className="space-y-1 text-xs">
      {categories.length > 1 && (
        <p role="alert" className="rounded-md border border-warning/50 bg-warning/10 p-2">
          {t("ws23.circs.154")} {categories.join(tr("ws23.sep"))}
          {t("ws23.circs.155")}
        </p>
      )}
      <p className="font-semibold">
        {t("ws23.circs.156")} {inc.length} {t("ws23.circs.157")}
        {byBranch.length > 1
          ? ` — ${byBranch.map(([n, c]) => `${n}: ${c}`).join(tr("ws23.sep"))}`
          : ""}
      </p>
      <ul className="max-h-48 overflow-auto rounded border p-2">
        {inc.map((r) => (
          <li key={r["user_id"]}>
            {r["full_name"]} — {r["school_name"]} —{" "}
            {String(r["role"] ?? "")
              .split(",")
              .map((x) => ROLE_AR[x] ?? x)
              .join(tr("ws23.sep"))}
            {r["reason"] ? ` (${r["reason"]})` : ""}
          </li>
        ))}
      </ul>
      {exc.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            {t("ws23.circs.158")}
            {exc.length})
          </summary>
          <ul className="ps-4">
            {exc.map((r) => (
              <li key={r["user_id"]}>
                {r["full_name"]} — {r["school_name"]}: {r["reason"]}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
