import { TagsAdmin } from "@/components/people/tags-admin";
import { DisplayNamesPreview } from "@/components/display-names-preview";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link2, PauseCircle, PencilLine, PlayCircle, UserCog, Users } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { ask, askText } from "@/components/confirm";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
  Section,
} from "@/components/states";
import { useSchoolsOverview } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { arabicError, useSession } from "@/lib/session";
import { SchoolLogo } from "@/components/school-logo";
import { OrgLogoPicker } from "@/components/org-logo";
import { PlatformSchools } from "@/components/platform/platform-schools";
import { supabase } from "@/integrations/supabase/client";
import { SchoolResponsibilitiesDialog } from "@/components/school-responsibilities";
import { tr } from "@/i18n";
import { loc } from "@/i18n/ws24";

export const Route = createFileRoute("/_authenticated/app/schools")({
  validateSearch: (s: Record<string, unknown>): { new?: "school" | "branch" } =>
    s["new"] === "branch"
      ? { new: "branch" }
      : s["new"] === true || s["new"] === "true" || s["new"] === "school"
        ? { new: "school" }
        : {},
  head: () => ({
    meta: [
      { title: tr("ws24.schools.1681") },
      { name: "description", content: tr("ws24.schools.1682") },
      { property: "og:title", content: "المدارس والفروع — ركاز" },
      {
        property: "og:description",
        content: "إدارة المدارس والفروع غير التعليمية حسب الصلاحيات.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Page,
});

/** Staff roles linkable from this page (department heads need a department → members page). */
const LINK_ROLES: Role[] = [
  "principal",
  "vice_principal",
  "supervisor",
  "student_affairs",
  "teacher",
  "counselor",
  "nurse",
  "security",
];

const ACTIONS: Record<string, string> = {
  get school_create() {
    return tr("ws24.schools.1683");
  },
  get school_update() {
    return tr("ws24.schools.1684");
  },
  get school_suspend() {
    return tr("ws24.schools.1685");
  },
  get school_activate() {
    return tr("ws24.schools.1686");
  },
  get school_logo() {
    return tr("ws24.schools.1687");
  },
};

const GENDER: Record<string, string> = {
  get boys() {
    return tr("ws24.schools.1688");
  },
  get girls() {
    return tr("ws24.schools.1689");
  },
  get mixed() {
    return tr("ws24.schools.1690");
  },
};

type Draft = {
  id?: string;
  name: string;
  code: string;
  city: string;
  stage_type: string;
  student_gender: string;
  kind: "school" | "branch";
  activity: string;
};

function Page() {
  const { active: a0 } = useSession();
  if (a0?.role === "platform_admin" && !a0.orgId) return <PlatformSchools />;
  return <SchoolsPage />;
}

function SchoolsPage() {
  const { active, contexts, setActive, refresh } = useSession();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const orgId = active?.orgId ?? null;
  const allowed = !!active && (active.role === "org_owner" || active.role === "platform_admin");
  const q = useSchoolsOverview(allowed ? orgId : null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [link, setLink] = useState<Row | null>(null);
  const [resp, setResp] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (search.new) {
      setDraft({
        name: "",
        code: "",
        city: "",
        stage_type: "",
        student_gender: "",
        kind: search.new,
        activity: "",
      });
      navigate({ to: "/app/schools", search: {}, replace: true });
    }
  }, [search.new, navigate]);

  const log = useQuery({
    queryKey: ["school-log", orgId],
    enabled: allowed && !!orgId,
    queryFn: async () => {
      const { data, error } = await db
        .from("access_audit")
        .select("id, action, school_id, reason, before, after, created_at")
        .eq("org_id", orgId)
        .like("action", "school_%")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data as Row[];
    },
  });

  const done = () => {
    qc.invalidateQueries({ queryKey: ["schools-overview"] });
    qc.invalidateQueries({ queryKey: ["school-log"] });
    qc.invalidateQueries({ queryKey: ["school-gender"] });
    refresh();
  };

  const genders = useQuery({
    queryKey: ["school-gender", orgId],
    enabled: allowed && !!orgId,
    queryFn: async () => {
      const { data, error } = await db
        .from("schools")
        .select("id, student_gender, kind, activity")
        .eq("org_id", orgId);
      if (error) throw error;
      return Object.fromEntries((data as Row[]).map((x) => [x["id"], x])) as Record<string, Row>;
    },
  });

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const { error } = await db.rpc("org_school_save", {
        _org: orgId,
        _id: d.id ?? null,
        _name: d.name,
        _code: d.code,
        _city: d.city,
        _stage_type: d.stage_type,
      });
      if (error) throw error;
      let id = d.id;
      if (!id) {
        const { data: n } = await db
          .from("schools")
          .select("id")
          .eq("org_id", orgId)
          .eq("name", d.name.trim())
          .maybeSingle();
        id = (n as Row | null)?.["id"];
      }
      if (!id) return;
      if (d.id || d.student_gender) {
        const g = await db.rpc(
          "org_school_set_gender" as never,
          { _id: id, _gender: d.student_gender || null } as never,
        );
        if (g.error) throw g.error;
      }
      const cur = genders.data?.[id];
      if (
        !d.id
          ? d.kind === "branch"
          : (cur?.["kind"] ?? "school") !== d.kind || (cur?.["activity"] ?? "") !== d.activity
      ) {
        const k = await db.rpc(
          "org_school_set_kind" as never,
          {
            _id: id,
            _kind: d.kind,
            _activity: d.kind === "branch" ? d.activity : null,
          } as never,
        );
        if (k.error) throw k.error;
      }
    },
    onSuccess: () => {
      toast.success(tr("ws24.schoolprofil.629"));
      setDraft(null);
      done();
    },
    onError: (e) => toast.error(arabicError(e)),
  });

  async function toggle(s: Row) {
    if (s["is_active"]) {
      const reason = await askText(tr("ws24.schools.1691", { v0: s["name"] }), {
        required: true,
        ok: tr("ws24.schools.1692"),
      });
      if (!reason) return;
      const { data, error } = await db.rpc("org_school_set_active", {
        _id: s["id"],
        _active: false,
        _reason: reason,
      });
      if (error) return void toast.error(arabicError(error));
      toast.success(tr("ws24.schools.1693", { v0: data ?? 0 }));
    } else {
      if (
        !(await ask(tr("ws24.schools.1694", { v0: s["name"] }), {
          ok: tr("ws24.keys.30"),
        }))
      )
        return;
      const { data, error } = await db.rpc("org_school_set_active", {
        _id: s["id"],
        _active: true,
        _reason: null,
      });
      if (error) return void toast.error(arabicError(error));
      toast.success(tr("ws24.schools.1695", { v0: data ?? 0 }));
    }
    done();
  }

  function openMembers(schoolId: string) {
    const c = contexts.find(
      (x) => x.role === active?.role && x.orgId === orgId && x.schoolId === schoolId,
    );
    if (c) setActive(c.key);
    navigate({ to: "/app/members" });
  }

  if (!allowed) return <ForbiddenState />;
  if (!orgId) return <EmptyState title={tr("ws24.schools.1696")} />;
  const names = Object.fromEntries((q.data ?? []).map((s) => [s["id"], s["name"]]));

  return (
    <>
      <PageHeader
        title={tr("ws24.platformhome.551")}
        desc={tr("ws24.schools.1697", { orgName: active.orgName })}
        action={
          <OrgLogoPicker
            orgId={orgId}
            onDone={() => qc.invalidateQueries({ queryKey: ["org-logo", orgId] })}
          />
        }
      />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("ws24.schools.1698")} hint={tr("ws24.schools.1699")} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {q.data.map((s) => {
            const staff = Object.entries((s["staff"] ?? {}) as Record<string, number>);
            return (
              <article
                key={s["id"]}
                className={
                  "flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm " +
                  (s["is_active"] ? "" : "border-dashed")
                }
              >
                <div className="flex items-start justify-between gap-3">
                  <LogoPicker
                    schoolId={s["id"]}
                    onDone={() =>
                      qc.invalidateQueries({
                        queryKey: ["school-logo", s["id"]],
                      })
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-bold">{s["name"]}</h2>
                    <p className="text-sm text-muted-foreground">
                      {[
                        genders.data?.[s["id"]]?.["kind"] === "branch"
                          ? tr("ws24.schools.1700", {
                              v0: genders.data?.[s["id"]]?.["activity"]
                                ? ` (${genders.data?.[s["id"]]?.["activity"]})`
                                : "",
                            })
                          : "",
                        GENDER[genders.data?.[s["id"]]?.["student_gender"] ?? ""],
                        s["city"],
                        s["stage_type"],
                        s["code"],
                      ]
                        .filter(Boolean)
                        .join(" · ") || tr("ws24.schools.1701")}
                    </p>
                  </div>
                  <span
                    className={
                      "shrink-0 rounded-full px-2 py-0.5 text-xs " +
                      (s["is_active"]
                        ? "bg-success/10 text-success"
                        : "bg-muted text-muted-foreground")
                    }
                  >
                    {s["is_active"] ? tr("ws24.platformhome.559") : tr("ws24.platformhome.560")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {genders.data?.[s["id"]]?.["kind"] !== "branch" && (
                    <>
                      <span className="rounded-full bg-secondary px-2 py-1">
                        {s["staff_total"]} {tr("ws24.calls.685")}
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-1">
                        {s["students"]} {tr("ws24.panels.185")}
                      </span>
                    </>
                  )}
                  {Number(s["pending_invites"]) > 0 && (
                    <span className="rounded-full bg-warning/15 px-2 py-1">
                      {s["pending_invites"]} {tr("ws24.schools.1719")}
                    </span>
                  )}
                  {!s["is_active"] && Number(s["paused"]) > 0 && (
                    <span className="rounded-full bg-muted px-2 py-1">
                      {s["paused"]} {tr("ws24.schools.1720")}
                    </span>
                  )}
                </div>
                {staff.length > 0 && genders.data?.[s["id"]]?.["kind"] !== "branch" && (
                  <p className="text-xs text-muted-foreground">
                    {staff.map(([r, n]) => `${ROLE_LABELS[r as Role] ?? r}: ${n}`).join(" · ")}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setDraft({
                        id: s["id"],
                        name: s["name"] ?? "",
                        code: s["code"] ?? "",
                        city: s["city"] ?? "",
                        stage_type: s["stage_type"] ?? "",
                        student_gender: genders.data?.[s["id"]]?.["student_gender"] ?? "",
                        kind: genders.data?.[s["id"]]?.["kind"] === "branch" ? "branch" : "school",
                        activity: genders.data?.[s["id"]]?.["activity"] ?? "",
                      })
                    }
                  >
                    <PencilLine className="size-4" />
                    {tr("ws24.keys.27")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!s["is_active"]}
                    onClick={() => setLink(s)}
                  >
                    <Link2 className="size-4" />
                    {tr("ws24.schools.1721")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!s["is_active"]}
                    onClick={() => openMembers(s["id"])}
                  >
                    <Users className="size-4" />
                    {tr("ws24.schools.1722")}
                  </Button>
                  {active.role === "org_owner" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!s["is_active"]}
                      onClick={() => setResp({ id: s["id"], name: s["name"] })}
                    >
                      <UserCog className="size-4" />
                      {tr("ws24.schools.1723")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={s["is_active"] ? "ghost" : "default"}
                    onClick={() => toggle(s)}
                  >
                    {s["is_active"] ? (
                      <>
                        <PauseCircle className="size-4" />
                        {tr("ws24.schools.1692")}
                      </>
                    ) : (
                      <>
                        <PlayCircle className="size-4" />
                        {tr("ws24.schools.1724")}
                      </>
                    )}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Section title={tr("ws24.permissions.1544")} desc={tr("ws24.schools.1702")} className="mt-8">
        {log.isLoading ? (
          <LoadingState rows={2} />
        ) : !log.data?.length ? (
          <p className="text-sm text-muted-foreground">{tr("ws24.schools.1725")}</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-card text-sm">
            {log.data.map((l) => (
              <li
                key={l["id"]}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5"
              >
                <span className="font-semibold">{ACTIONS[l["action"]] ?? l["action"]}</span>
                <span>{names[l["school_id"]] ?? l["after"]?.name ?? "—"}</span>
                {l["reason"] && (
                  <span className="text-muted-foreground">
                    {tr("ws24.keys.87")} {l["reason"]}
                  </span>
                )}
                <time className="ms-auto text-xs text-muted-foreground" dir="ltr">
                  {new Date(l["created_at"]).toLocaleString(loc("ar-SA"), {
                    timeZone: "Asia/Riyadh",
                  })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {draft?.id
                ? draft.kind === "branch"
                  ? tr("ws24.schools.1703")
                  : tr("ws24.ownerportal.362")
                : draft?.kind === "branch"
                  ? tr("ws24.schools.1704")
                  : tr("ws24.schools.1683")}
            </DialogTitle>
          </DialogHeader>
          {draft && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate(draft);
              }}
            >
              {(
                [
                  ["name", tr("ws24.schools.1705")],
                  ["code", tr("ws24.panels.215")],
                  ["city", tr("ws24.schools.1706")],
                  ...(draft.kind === "school" ? [["stage_type", tr("ws24.schools.1707")]] : []),
                ] as ["name" | "code" | "city" | "stage_type", string][]
              ).map(([k, l]) => (
                <div key={k} className="space-y-1.5">
                  <Label htmlFor={`sc-${k}`}>
                    {l}
                    {k === "name" && " *"}
                  </Label>
                  <Input
                    id={`sc-${k}`}
                    value={draft[k]}
                    required={k === "name"}
                    onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                  />
                </div>
              ))}
              <div className="space-y-1.5">
                <Label htmlFor="sc-kind">{tr("ws24.calls.711")}</Label>
                <select
                  id="sc-kind"
                  className={selectCls()}
                  value={draft.kind}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      kind: e.target.value === "branch" ? "branch" : "school",
                    })
                  }
                >
                  <option value="school">{tr("ws24.schools.1726")}</option>
                  <option value="branch">{tr("ws24.platformhome.565")}</option>
                </select>
              </div>
              {draft.kind === "branch" && (
                <div className="space-y-1.5">
                  <Label htmlFor="sc-activity">{tr("ws24.schools.1727")}</Label>
                  <Input
                    id="sc-activity"
                    value={draft.activity}
                    placeholder={tr("ws24.schools.1708")}
                    onChange={(e) => setDraft({ ...draft, activity: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">{tr("ws24.schools.1728")}</p>
                </div>
              )}
              {draft.kind === "school" && (
                <div className="space-y-1.5">
                  <Label htmlFor="sc-gender">{tr("ws24.schools.1729")}</Label>
                  <select
                    id="sc-gender"
                    className={selectCls()}
                    value={draft.student_gender}
                    onChange={(e) => setDraft({ ...draft, student_gender: e.target.value })}
                  >
                    <option value="">{tr("ws24.schools.1730")}</option>
                    <option value="boys">{tr("ws24.schools.1688")}</option>
                    <option value="girls">{tr("ws24.schools.1689")}</option>
                    <option value="mixed">{tr("ws24.schools.1690")}</option>
                  </select>
                </div>
              )}
              {!draft.id && (
                <p className="text-xs text-muted-foreground">{tr("ws24.schools.1731")}</p>
              )}
              <div className="flex gap-2 pt-1">
                <Button disabled={save.isPending}>
                  {save.isPending ? tr("ws24.schoolprofil.633") : tr("ws24.panels.235")}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                  {tr("ws24.keys.31")}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {allowed && orgId && <DisplayNamesPreview org={orgId} />}
      {allowed && orgId && <TagsAdmin org={orgId} />}
      <LinkStaffDialog school={link} onClose={() => setLink(null)} onDone={done} />
      <SchoolResponsibilitiesDialog school={resp} org={orgId} onClose={() => setResp(null)} />
    </>
  );
}

function LinkStaffDialog({
  school,
  onClose,
  onDone,
}: {
  school: Row | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("teacher");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (school) {
      setEmail("");
      setRole("teacher");
    }
  }, [school]);
  return (
    <Dialog open={!!school} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl">
        <DialogHeader>
          <DialogTitle>
            {tr("ws24.schools.1732")}
            {school?.["name"]}»
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const { error } = await db.rpc("invite_member", {
              _email: email.trim(),
              _school: school?.["id"],
              _role: role,
            });
            setBusy(false);
            if (error) return void toast.error(arabicError(error));
            toast.success(tr("ws24.schools.1709"));
            onDone();
            onClose();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ls-email">{tr("ws24.schools.1733")}</Label>
            <Input
              id="ls-email"
              type="email"
              dir="ltr"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ls-role">{tr("ws24.schools.1734")}</Label>
            <select
              id="ls-role"
              className={selectCls("w-full")}
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
            >
              {LINK_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-muted-foreground">{tr("ws24.schools.1735")}</p>
          <div className="flex gap-2 pt-1">
            <Button disabled={busy}>
              {busy ? tr("ws24.schools.1710") : tr("ws24.schools.1711")}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tr("ws24.keys.31")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Click the square to upload/replace the school logo (owner or platform admin; checked on the server). */
function LogoPicker({ schoolId, onDone }: { schoolId: string; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  async function pick(f: File | undefined) {
    if (!f) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type))
      return void toast.error(tr("ws24.schools.1712"));
    if (f.size > 2 * 1024 * 1024) return void toast.error(tr("ws24.schools.1713"));
    setBusy(true);
    const path = `${schoolId}/${Date.now()}-${f.name.replace(/[^\w.-]/g, "_")}`;
    const up = await supabase.storage.from("school-logos").upload(path, f, { contentType: f.type });
    if (up.error) {
      setBusy(false);
      return void toast.error(arabicError(up.error));
    }
    const { error } = await db.rpc(
      "school_set_logo" as never,
      { _school: schoolId, _path: path } as never,
    );
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("ws24.schools.1714"));
    onDone();
  }
  return (
    <label className="shrink-0 cursor-pointer" title={tr("ws24.schools.1715")}>
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="sr-only"
        disabled={busy}
        aria-label={tr("ws24.schools.1716")}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <SchoolLogo
        schoolId={schoolId}
        className="size-12 rounded-xl border"
        fallback={
          <span className="grid size-12 place-items-center rounded-xl border border-dashed text-[10px] text-muted-foreground">
            {busy ? tr("ws24.schools.1717") : tr("ws24.schools.1718")}
          </span>
        }
      />
    </label>
  );
}
