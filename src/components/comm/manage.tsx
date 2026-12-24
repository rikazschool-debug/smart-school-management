import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ask, askText } from "@/components/confirm";
import { selectCls } from "@/components/ui/native-select";
import { useState } from "react";
import { toast } from "sonner";
import { db, useOptions, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { arabicError, type AppContext } from "@/lib/session";
import { GROUP_TYPE_LABEL, ROLE_AR, fmtDateTime } from "@/i18n/ws23";
import { PeoplePicker, usePeopleByIds } from "@/components/people-picker";
import { GroupPanel } from "@/components/comm/group-panel";
import { canCreateGroupWith } from "@/lib/roles";
import { useSchoolPerms } from "@/lib/school-perms";
import { XbranchSettings } from "@/components/comm/xbranch";

import { useT, tr } from "@/i18n";
const sel = selectCls("w-full");

export function ManageTab({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const t = useT();
  const [view, setView] = useState<"groups" | "new" | "settings" | "reports">("groups");
  const canNew = canCreateGroupWith(ctx.role, useSchoolPerms(ctx.schoolId));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["groups", t("ws23.manage.1")],
            ...(canNew ? ([["new", t("ws23.manage.2")]] as const) : []),
            ["reports", t("ws23.manage.3")],
            ["settings", t("ws23.manage.4")],
          ] as const
        ).map(([k, l]) => (
          <Button
            key={k}
            size="sm"
            variant={view === k ? "default" : "outline"}
            onClick={() => setView(k)}
          >
            {l}
          </Button>
        ))}
      </div>
      {view === "groups" && <GroupsList ctx={ctx} />}
      {view === "new" && canNew && <GroupWizard ctx={ctx} onDone={() => setView("groups")} />}
      {view === "settings" && (
        <CommSettings
          schoolId={ctx.schoolId}
          orgId={ctx.role === "org_owner" ? (ctx.orgId ?? null) : null}
        />
      )}
      {view === "settings" && ctx.role === "org_owner" && ctx.orgId && (
        <XbranchSettings orgId={ctx.orgId} />
      )}
      {view === "reports" && <Reports ctx={ctx} />}
    </div>
  );
}

function GroupsList({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const t = useT();
  const perms = useSchoolPerms(ctx.schoolId);
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["admin-groups", ctx.schoolId, ctx.orgId],
    queryFn: async () => {
      const { data, error } = await db
        .from("conversations")
        .select("id, title, group_type, membership_mode, status, school_id, created_at")
        .eq("kind", "group")
        .or(`school_id.eq.${ctx.schoolId},and(school_id.is.null,org_id.eq.${ctx.orgId})`)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data?.length)
    return (
      <EmptyState
        title={t("ws23.manage.5")}
        hint={canCreateGroupWith(ctx.role, perms) ? t("ws23.manage.6") : t("ws23.manage.7")}
      />
    );
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t("ws23.manage.8")}</p>
      {q.data.map((g) => (
        <div key={g["id"]} className="rounded-xl border bg-card">
          <button
            className="flex w-full flex-wrap items-center gap-2 p-3 text-start"
            onClick={() => setOpen(open === g["id"] ? null : g["id"])}
          >
            <span className="flex-1 font-semibold">{g["title"]}</span>
            <span className="text-xs text-muted-foreground">
              {GROUP_TYPE_LABEL[g["group_type"]]} •{" "}
              {g["membership_mode"] === "derived" ? t("ws23.manage.9") : t("ws23.manage.10")} •{" "}
              {g["school_id"] ? t("ws23.manage.11") : t("ws23.manage.12")} •{" "}
              {g["status"] === "archived" ? t("ws23.manage.13") : t("ws23.manage.14")}
            </span>
          </button>
          {open === g["id"] && (
            <div className="border-t p-3">
              <GroupPanel convId={g["id"]} myRole={null} onChanged={() => q.refetch()} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function GroupWizard({
  ctx,
  onDone,
}: {
  ctx: AppContext & { schoolId: string };
  onDone: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const canCross = ctx.role === "org_owner"; // principals stay inside their own school (server: _can_create_group)
  const [step, setStep] = useState(1);
  const [key] = useState(() => crypto.randomUUID());
  const [v, setV] = useState({
    title: "",
    description: "",
    scope: "school" as "school" | "org",
    group_type: "committee",
    membership_mode: "manual",
    department: "",
    post_policy: "all",
    allow_attachments: true,
    history_policy: "from_join",
    expires_at: "",
    year: "",
  });
  const [members, setMembers] = useState<string[]>([]);
  const [mods, setMods] = useState<string[]>([]);
  const [owner, setOwner] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const depts = useOptions("departments", "name", ctx.schoolId);
  const years = useOptions("academic_years", "name", ctx.schoolId);
  const schoolScope = v.scope === "school" ? ctx.schoolId : null;
  const picked = usePeopleByIds({ purpose: "group", school: schoolScope, org: ctx.orgId }, [
    ...owner,
    ...mods,
    ...members,
  ]);
  const nameOf = (id: string) => picked.data?.get(id)?.full_name ?? "—";
  const derivedPreview = useQuery({
    queryKey: ["derived-preview", v.department],
    enabled: v.membership_mode === "derived" && !!v.department,
    queryFn: async () => {
      const { data } = await db
        .from("teachers")
        .select("full_name, user_id")
        .eq("department_id", v.department)
        .eq("status", "active")
        .not("user_id", "is", null);
      return (data ?? []) as Row[];
    },
  });
  const set = (p: Partial<typeof v>) => setV({ ...v, ...p });
  const steps = [
    t("ws23.manage.15"),
    t("ws23.manage.16"),
    t("ws23.manage.17"),
    t("ws23.manage.18"),
    t("ws23.manage.19"),
  ];
  const needsDept =
    v.scope === "school" && (v.membership_mode === "derived" || v.group_type === "department");
  const blockReason =
    step === 1 && v.title.trim().length < 2
      ? t("ws23.manage.20")
      : step === 2 && needsDept && !v.department
        ? t("ws23.manage.21")
        : step === 3 && v.membership_mode === "manual" && members.length + mods.length === 0
          ? t("ws23.manage.22")
          : null;
  const canNext = !blockReason;
  return (
    <div className="space-y-4 rounded-2xl border bg-card p-4">
      <ol className="flex flex-wrap gap-2 text-xs">
        {steps.map((s, i) => (
          <li
            key={s}
            className={`rounded-full px-3 py-1 ${step === i + 1 ? "bg-primary text-primary-foreground" : "bg-muted"}`}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>
      {step === 1 && (
        <div className="grid gap-3">
          <div className="space-y-1">
            <Label htmlFor="wn">{t("ws23.manage.23")}</Label>
            <Input
              id="wn"
              placeholder={t("ws23.manage.24")}
              value={v.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="wd">{t("ws23.manage.25")}</Label>
            <Input
              id="wd"
              value={v.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>
        </div>
      )}
      {step === 2 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="ws">{t("ws23.manage.26")}</Label>
            <select
              id="ws"
              className={sel}
              value={v.scope}
              onChange={(e) => {
                set({
                  scope: e.target.value as "school" | "org",
                  membership_mode: "manual",
                });
                setMembers([]);
                setMods([]);
                setOwner([]);
              }}
            >
              <option value="school">
                {ctx.schoolName} {t("ws23.manage.27")}
              </option>
              {canCross && (
                <option value="org">
                  {t("ws23.manage.28")} {ctx.orgName}
                </option>
              )}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="wt">{t("ws23.manage.29")}</Label>
            <select
              id="wt"
              className={sel}
              value={v.group_type}
              onChange={(e) => set({ group_type: e.target.value })}
            >
              {Object.entries(GROUP_TYPE_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          {v.scope === "school" && (
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="wm">{t("ws23.manage.30")}</Label>
              <select
                id="wm"
                className={sel}
                value={v.membership_mode}
                onChange={(e) => set({ membership_mode: e.target.value })}
              >
                <option value="manual">{t("ws23.manage.31")}</option>
                <option value="derived">{t("ws23.manage.32")}</option>
              </select>
            </div>
          )}
          {(v.membership_mode === "derived" || v.group_type === "department") &&
            v.scope === "school" && (
              <div className="space-y-1">
                <Label htmlFor="wdp">{t("ws23.manage.33")}</Label>
                <select
                  id="wdp"
                  className={sel}
                  value={v.department}
                  onChange={(e) => set({ department: e.target.value })}
                >
                  <option value="">{t("ws23.manage.34")}</option>
                  {depts.data?.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          <div className="space-y-1">
            <Label htmlFor="wy">{t("ws23.manage.35")}</Label>
            <select
              id="wy"
              className={sel}
              value={v.year}
              onChange={(e) => set({ year: e.target.value })}
            >
              <option value="">—</option>
              {years.data?.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="we">{t("ws23.manage.36")}</Label>
            <Input
              id="we"
              type="date"
              value={v.expires_at}
              onChange={(e) => set({ expires_at: e.target.value })}
            />
          </div>
        </div>
      )}
      {step === 3 && (
        <div className="space-y-4">
          <div>
            <h4 className="mb-1 text-sm font-semibold">{t("ws23.manage.37")}</h4>
            <PeoplePicker
              purpose="group"
              school={schoolScope}
              org={ctx.orgId}
              label={t("ws23.manage.38")}
              value={owner}
              onChange={setOwner}
              single
              compact
            />
          </div>
          <div>
            <h4 className="mb-1 text-sm font-semibold">{t("ws23.manage.39")}</h4>
            <PeoplePicker
              purpose="group"
              school={schoolScope}
              org={ctx.orgId}
              label={t("ws23.manage.39")}
              exclude={owner}
              value={mods}
              onChange={setMods}
              compact
            />
          </div>
          {v.membership_mode === "manual" ? (
            <div>
              <h4 className="mb-1 text-sm font-semibold">{t("ws23.manage.17")}</h4>
              <PeoplePicker
                purpose="group"
                school={schoolScope}
                org={ctx.orgId}
                label={t("ws23.manage.17")}
                exclude={[...owner, ...mods]}
                value={members}
                onChange={setMembers}
              />
            </div>
          ) : (
            <p className="rounded-lg bg-muted p-3 text-sm">
              {t("ws23.manage.40")} {derivedPreview.data?.length ?? 0} {t("ws23.manage.41")}
              {derivedPreview.data?.length
                ? ` (${derivedPreview.data.map((t) => t["full_name"]).join(tr("ws23.sep"))})`
                : ""}
              .
            </p>
          )}
        </div>
      )}
      {step === 4 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="wp">{t("ws23.manage.42")}</Label>
            <select
              id="wp"
              className={sel}
              value={v.post_policy}
              onChange={(e) => set({ post_policy: e.target.value })}
            >
              <option value="all">{t("ws23.manage.43")}</option>
              <option value="moderators">{t("ws23.manage.44")}</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="wh">{t("ws23.manage.45")}</Label>
            <select
              id="wh"
              className={sel}
              value={v.history_policy}
              onChange={(e) => set({ history_policy: e.target.value })}
            >
              <option value="from_join">{t("ws23.manage.46")}</option>
              <option value="full">{t("ws23.manage.47")}</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              checked={v.allow_attachments}
              onChange={(e) => set({ allow_attachments: e.target.checked })}
            />{" "}
            {t("ws23.manage.48")}
            {v.scope === "org" && t("ws23.manage.49")}
          </label>
        </div>
      )}
      {step === 5 && (
        <div className="space-y-2 text-sm">
          <p>
            <b>{v.title}</b> — {GROUP_TYPE_LABEL[v.group_type]} —{" "}
            {v.scope === "school" ? ctx.schoolName : t("ws23.manage.50", { p0: ctx.orgName })}
          </p>
          {v.description && <p className="text-muted-foreground">{v.description}</p>}
          <p>
            {t("ws23.manage.51")} {owner[0] ? nameOf(owner[0]) : t("ws23.manage.52")}{" "}
            {t("ws23.manage.53")} {mods.map(nameOf).join(tr("ws23.sep")) || "—"}
          </p>
          <p>
            {t("ws23.manage.54")}{" "}
            {v.membership_mode === "derived"
              ? t("ws23.manage.55", { p0: derivedPreview.data?.length ?? 0 })
              : `${members.length}: ${members.map(nameOf).join(tr("ws23.sep")) || "—"}`}
          </p>
          <p>
            {t("ws23.manage.56")}{" "}
            {v.post_policy === "all" ? t("ws23.manage.57") : t("ws23.manage.39")}{" "}
            {t("ws23.manage.58")}{" "}
            {v.history_policy === "full" ? t("ws23.manage.59") : t("ws23.manage.60")}{" "}
            {t("ws23.manage.61")} {v.allow_attachments ? t("ws23.manage.62") : t("ws23.manage.63")}
            {v.expires_at ? t("ws23.manage.64", { p0: v.expires_at }) : ""}
          </p>
        </div>
      )}
      {blockReason && (
        <p className="text-xs text-muted-foreground" role="status">
          {blockReason}
        </p>
      )}
      <div className="flex gap-2">
        {step > 1 && (
          <Button variant="outline" onClick={() => setStep(step - 1)}>
            {t("ws23.manage.65")}
          </Button>
        )}
        {step < 5 ? (
          <Button disabled={!canNext} onClick={() => setStep(step + 1)}>
            {t("ws23.manage.66")}
          </Button>
        ) : (
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const { error } = await db.rpc("create_group", {
                _org: ctx.orgId,
                _school: schoolScope,
                _title: v.title,
                _description: v.description,
                _group_type: v.group_type,
                _membership_mode: v.membership_mode,
                _department: v.department || null,
                _post_policy: v.post_policy,
                _allow_attachments: v.allow_attachments,
                _history_policy: v.history_policy,
                _expires_at: v.expires_at || null,
                _year: v.year || null,
                _members: members,
                _moderators: mods,
                _owner: owner[0] ?? null,
                _request_key: key,
              });
              setBusy(false);
              if (error) return void toast.error(arabicError(error));
              toast.success(t("ws23.manage.67"));
              qc.invalidateQueries({ queryKey: ["admin-groups"] });
              qc.invalidateQueries({ queryKey: ["convs"] });
              onDone();
            }}
          >
            {busy ? t("ws23.manage.68") : t("ws23.manage.69")}
          </Button>
        )}
      </div>
    </div>
  );
}

function CommSettings({ schoolId, orgId }: { schoolId: string; orgId: string | null }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["comm-settings", schoolId],
    queryFn: async () => {
      const { data } = await db
        .from("comm_settings")
        .select("*")
        .eq("school_id", schoolId)
        .maybeSingle();
      return (data ?? {
        staff_direct_enabled: true,
        edit_window_minutes: 15,
        dept_head_groups: false,
        family_admin_roles: ["principal", "vice_principal", "student_affairs"],
      }) as Row;
    },
  });
  const [v, setV] = useState<Row | null>(null);
  const cur = v ?? q.data;
  if (!cur) return <LoadingState />;
  const roles = ["principal", "vice_principal", "student_affairs", "counselor"];
  return (
    <form
      className="space-y-3 rounded-2xl border bg-card p-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!orgId) return;
        const { data: sch } = await db.from("schools").select("id").eq("org_id", orgId);
        const ids = ((sch ?? []) as Row[]).map((x) => x["id"] as string);
        if (!ids.includes(schoolId)) ids.push(schoolId);
        const { error } = await db.from("comm_settings").upsert(
          ids.map((school_id) => ({
            school_id,
            staff_direct_enabled: cur["staff_direct_enabled"],
            edit_window_minutes: Number(cur["edit_window_minutes"]),
            dept_head_groups: cur["dept_head_groups"],
            family_admin_roles: cur["family_admin_roles"],
            updated_at: new Date().toISOString(),
          })),
        );
        if (error) return void toast.error(arabicError(error));
        toast.success(t("ws23.manage.70"));
        q.refetch();
        setV(null);
      }}
    >
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={cur["staff_direct_enabled"]}
          onChange={(e) => setV({ ...cur, staff_direct_enabled: e.target.checked })}
        />{" "}
        {t("ws23.manage.71")}
      </label>
      <div className="flex items-center gap-2">
        <Label htmlFor="ew">{t("ws23.manage.72")}</Label>
        <Input
          id="ew"
          type="number"
          min={0}
          max={1440}
          className="w-24"
          value={cur["edit_window_minutes"]}
          onChange={(e) => setV({ ...cur, edit_window_minutes: e.target.value })}
        />
      </div>
      <fieldset>
        <legend className="font-medium">{t("ws23.manage.73")}</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {roles.map((r) => (
            <label key={r} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={(cur["family_admin_roles"] as string[]).includes(r)}
                onChange={(e) =>
                  setV({
                    ...cur,
                    family_admin_roles: e.target.checked
                      ? [...cur["family_admin_roles"], r]
                      : (cur["family_admin_roles"] as string[]).filter((x) => x !== r),
                  })
                }
              />
              {ROLE_AR[r]}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-muted-foreground">{t("ws23.manage.74")}</p>
      {orgId ? (
        <Button size="sm">{t("ws23.manage.75")}</Button>
      ) : (
        <p className="text-xs text-muted-foreground">{t("ws23.manage.76")}</p>
      )}
    </form>
  );
}

function Reports({ ctx }: { ctx: AppContext & { schoolId: string } }) {
  const t = useT();
  const q = useQuery({
    queryKey: ["reports", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db
        .from("message_reports")
        .select("*")
        .eq("school_id", ctx.schoolId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  if (!q.data?.length) return <EmptyState title={t("ws23.manage.77")} />;
  return (
    <ul className="space-y-2">
      {q.data.map((r) => (
        <ReportItem key={r["id"]} r={r} onDone={() => q.refetch()} />
      ))}
    </ul>
  );
}

function ReportItem({ r, onDone }: { r: Row; onDone: () => void }) {
  const t = useT();
  const [detail, setDetail] = useState<Row | null>(null);
  const [decision, setDecision] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <li className="rounded-xl border bg-card p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1">
          {t("ws23.manage.78")} {r["reason"]}
        </span>
        <span className="text-xs text-muted-foreground">
          {fmtDateTime(r["created_at"])} •{" "}
          {r["status"] === "open"
            ? t("ws23.manage.79")
            : r["status"] === "resolved"
              ? t("ws23.manage.80")
              : t("ws23.manage.81")}
        </span>
      </div>
      {r["decision"] && (
        <p className="mt-1 text-xs">
          {t("ws23.manage.82")} {r["decision"]}
        </p>
      )}
      {!detail ? (
        <Button
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={async () => {
            const { data, error } = await db.rpc("report_detail", {
              _id: r["id"],
            });
            if (error) return void toast.error(arabicError(error));
            setDetail((data as Row[])[0] ?? {});
          }}
        >
          {t("ws23.manage.83")}
        </Button>
      ) : (
        <div className="mt-2 space-y-2 rounded-lg bg-muted/50 p-2">
          <p className="text-xs text-muted-foreground">
            {detail["sender"]} • {detail["conversation_title"]} •{" "}
            {detail["sent_at"] && fmtDateTime(detail["sent_at"])}
            {detail["deleted"] ? t("ws23.manage.84") : ""}
          </p>
          <p className="whitespace-pre-wrap">{detail["body"]}</p>
          {r["status"] === "open" && (
            <>
              <Input
                placeholder={t("ws23.manage.85")}
                aria-label={t("ws23.manage.86")}
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
              />
              {decision.trim().length < 3 && (
                <p className="text-xs text-muted-foreground" role="status">
                  {t("ws23.manage.87")}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {[
                  ["resolved", true, t("ws23.manage.88")],
                  ["resolved", false, t("ws23.manage.89")],
                  ["dismissed", false, t("ws23.manage.90")],
                ].map(([s, h, l]) => (
                  <Button
                    key={String(l)}
                    size="sm"
                    className="min-h-10"
                    variant={h ? "destructive" : "outline"}
                    disabled={busy || decision.trim().length < 3}
                    onClick={async () => {
                      if (
                        !(await ask(t("ws23.manage.91", { p0: String(l) }), {
                          destructive: !!h,
                          ok: String(l),
                        }))
                      )
                        return;
                      setBusy(true);
                      const { error } = await db.rpc("decide_report", {
                        _id: r["id"],
                        _status: s,
                        _decision: decision.trim(),
                        _hide: h,
                      });
                      setBusy(false);
                      if (error) toast.error(arabicError(error));
                      else {
                        toast.success(t("ws23.manage.92"));
                        onDone();
                      }
                    }}
                  >
                    {busy ? t("ws23.manage.93") : String(l)}
                  </Button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}
