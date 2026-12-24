import { askText } from "@/components/confirm";
import { PresenceBadge, usePresenceConv, usePresenceMyConvs, type Presence } from "@/lib/presence";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { selectCls } from "@/components/ui/native-select";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { MessageSquare, Search, Settings2, Users, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { arabicError, type AppContext } from "@/lib/session";
import { Thread } from "@/components/comm/thread";
import { timeLabel } from "@/i18n/ws23";

import { useT, tr } from "@/i18n";
/** Section groups: one automatic group per section + year (students, assigned teachers, verified guardians, principal as moderator).
 *  Membership and settings change only through class_group_* RPCs; the principal/owner manages members with recorded reasons. */
export function ClassesTab({
  ctx,
  focus,
  only,
}: {
  ctx: AppContext & { schoolId: string };
  focus?: string | undefined;
  only?: string | undefined;
}) {
  const t = useT();
  const qc = useQueryClient();
  const teacher = ctx.role === "teacher";
  const simple = ctx.role === "student" || ctx.role === "guardian";
  const groups = useQuery({
    queryKey: ["class-groups", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_section_groups", {
        _school: ctx.schoolId,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const convs = useQuery({
    queryKey: ["convs", ctx.schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("my_conversations", {
        _school: ctx.schoolId,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [pick, setPick] = useState<string>(only ?? focus ?? "");
  // inside a digital classroom: exactly that class's group (the server still decides membership / principal access)
  const data = useMemo(
    () => (groups.data ?? []).filter((x) => !only || x["conversation_id"] === only),
    [groups.data, only],
  );
  const [open, setOpen] = useState<string | null>(null);
  const [side, setSide] = useState(false);
  useEffect(() => {
    if (!pick && data.length && (!simple || data.length === 1))
      setPick(data[0]!["conversation_id"]);
  }, [data, pick, simple]);
  const g = data.find((x) => x["conversation_id"] === pick);
  useEffect(() => {
    setOpen(g?.["conversation_id"] ?? null);
  }, [g?.["conversation_id"]]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = (convs.data ?? []).find((c) => c["id"] === open);
  const course = useQuery({
    queryKey: ["section-course", g?.["section_id"]],
    enabled: teacher && !!g,
    queryFn: async () =>
      ((await db.from("courses").select("id").eq("section_id", g!["section_id"]).limit(1))
        .data?.[0]?.["id"] ?? "") as string,
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["convs"] });
    qc.invalidateQueries({ queryKey: ["roster"] });
    qc.invalidateQueries({ queryKey: ["class-groups"] });
    qc.invalidateQueries({ queryKey: ["cg-members"] });
    qc.invalidateQueries({ queryKey: ["people"] });
  };

  if (groups.isLoading) return <LoadingState />;
  if (groups.error)
    return <ErrorState message={arabicError(groups.error)} onRetry={() => groups.refetch()} />;
  if (!data.length)
    return (
      <EmptyState
        title={only ? t("ws23.classes.1") : t("ws23.classes.2")}
        hint={t("ws23.classes.3")}
      />
    );

  if (simple && !g)
    return (
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.map((x) => (
          <li key={x["conversation_id"]}>
            <button
              onClick={() => setPick(x["conversation_id"])}
              className="w-full rounded-2xl border bg-card p-4 text-start hover:border-primary"
            >
              <span className="flex items-center gap-2">
                <span className="flex-1 font-bold">{x["section_label"]}</span>
                {x["unread"] > 0 && (
                  <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold leading-4 text-primary-foreground">
                    {x["unread"]}
                  </span>
                )}
              </span>
              {x["children"] && (
                <span className="block text-sm text-primary">
                  {t("ws23.classes.4")} {x["children"]}
                </span>
              )}
              <span className="block text-xs text-muted-foreground">
                {t("ws23.classes.5")} {x["teachers"] ?? t("ws23.classes.6")}
              </span>
              <span className="block text-[11px] text-muted-foreground">
                {t("ws23.classes.7")} {timeLabel(x["last_at"])}
              </span>
            </button>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center">
        {only ? null : simple ? (
          data.length > 1 && (
            <Button size="sm" variant="outline" className="self-start" onClick={() => setPick("")}>
              {t("ws23.classes.8")}
            </Button>
          )
        ) : (
          <div className="min-w-0 sm:w-72">
            <label className="sr-only" htmlFor="class-pick">
              {t("ws23.classes.9")}
            </label>
            <select
              id="class-pick"
              className={selectCls("w-full font-semibold")}
              value={pick}
              onChange={(e) => setPick(e.target.value)}
            >
              {data.map((x) => (
                <option key={x["conversation_id"]} value={x["conversation_id"]}>
                  {x["section_label"]}
                  {x["unread"] > 0 ? t("ws23.classes.10", { p0: x["unread"] }) : ""}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-xs">
          <span className="rounded-full bg-secondary px-2.5 py-1 font-medium text-secondary-foreground">
            {g?.["section_label"]}
          </span>
          {g?.["children"] && (
            <span className="rounded-full bg-primary/10 px-2.5 py-1 text-primary">
              {t("ws23.classes.4")} {g["children"]}
            </span>
          )}
          <span className="rounded-full bg-muted px-2.5 py-1">
            {g?.["students"] ?? 0} {t("ws23.classes.11")} {g?.["members"] ?? 0}{" "}
            {t("ws23.classes.12")}
          </span>
          <span className="rounded-full bg-muted px-2.5 py-1">
            {POST_LABEL()[g?.["post_policy"]] ?? ""}
          </span>
        </div>
        <div className="flex shrink-0 gap-2">
          {g?.["can_manage"] && current && <ClassSettings conv={current} onDone={refresh} />}
          {!simple && (
            <Button size="sm" variant="outline" className="md:hidden" onClick={() => setSide(true)}>
              <Users className="size-4" /> {t("ws23.classes.13")}
            </Button>
          )}
        </div>
      </div>
      {g && Number(g["members"]) <= 1 && (
        <p
          role="status"
          className="rounded-xl border border-dashed bg-muted/40 p-3 text-sm text-muted-foreground"
        >
          {t("ws23.classes.14")}
        </p>
      )}
      <div
        className={`grid h-[calc(100dvh-21rem)] min-h-[26rem] overflow-hidden rounded-2xl border bg-card shadow-sm ${simple ? "" : "md:grid-cols-[1fr_19rem]"}`}
      >
        <section className="flex min-h-0 min-w-0 flex-col">
          {open && open !== g?.["conversation_id"] && (
            <button
              className="border-b bg-muted/50 px-3 py-1.5 text-start text-xs text-primary underline"
              onClick={() => setOpen(g?.["conversation_id"] ?? null)}
            >
              {t("ws23.classes.15")}
            </button>
          )}
          {current ? (
            <Thread
              key={current["id"]}
              conv={current}
              onBack={() => setOpen(g?.["conversation_id"] ?? null)}
              onChanged={refresh}
            />
          ) : convs.isLoading ? (
            <LoadingState />
          ) : (
            <div className="p-6">
              <EmptyState
                title={g?.["can_manage"] ? t("ws23.classes.16") : t("ws23.classes.17")}
                hint={g?.["can_manage"] ? t("ws23.classes.18") : t("ws23.classes.19")}
              />
            </div>
          )}
        </section>
        {!simple && g && (
          <aside
            className={`${side ? "fixed inset-0 z-50 flex bg-background" : "hidden"} min-h-0 flex-col border-s md:static md:z-auto md:flex`}
          >
            {g["can_manage"] ? (
              <Members
                conv={g["conversation_id"]}
                onClose={() => setSide(false)}
                onChanged={refresh}
              />
            ) : (
              <Roster
                course={course.data ?? ""}
                teacher={teacher}
                active={open}
                onOpen={(id) => {
                  setOpen(id);
                  setSide(false);
                  refresh();
                }}
                onClose={() => setSide(false)}
              />
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

const POST_LABEL = (): Record<string, string> => ({
  all: tr("ws23.classes.20"),
  moderators: tr("ws23.classes.21"),
  staff_guardians: tr("ws23.classes.22"),
});
const REASON = (): Record<string, string> => ({
  principal: tr("ws23.classes.23"),
  teacher: tr("ws23.classes.24"),
  student: tr("ws23.classes.25"),
  guardian: tr("ws23.classes.26"),
  manual: tr("ws23.classes.27"),
});

function Members({
  conv,
  onClose,
  onChanged,
}: {
  conv: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const pres = usePresenceConv(conv);
  const m = useQuery({
    queryKey: ["cg-members", conv],
    queryFn: async () => {
      const { data, error } = await db.rpc("class_group_members", {
        _conv: conv,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const cand = useQuery({
    queryKey: ["cg-cand", conv, q],
    enabled: adding,
    queryFn: async () =>
      ((await db.rpc("class_group_candidates", { _conv: conv, _q: q })).data ?? []) as Row[],
  });
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    const { error } = await db.rpc(fn, { _conv: conv, ...args });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(ok);
    onChanged();
    cand.refetch();
  };
  const active = (m.data ?? []).filter(
    (x) => !x["removed"] && (!q.trim() || String(x["full_name"]).includes(q.trim())),
  );
  const removed = (m.data ?? []).filter((x) => x["removed"]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b p-3">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 font-bold">
            {t("ws23.classes.28")}{" "}
            <span className="text-xs font-normal text-muted-foreground">({active.length})</span>
          </h3>
          <Button
            size="sm"
            variant={adding ? "secondary" : "outline"}
            onClick={() => setAdding(!adding)}
          >
            {adding ? t("ws23.classes.13") : t("ws23.classes.29")}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="md:hidden"
            aria-label={t("ws23.classes.30")}
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </div>
        <div className="relative">
          <Search className="absolute start-2 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="ps-8"
            placeholder={t("ws23.classes.31")}
            aria-label={t("ws23.classes.31")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {adding ? (
          <ul className="divide-y">
            {(cand.data ?? []).map((c) => (
              <li key={c["user_id"]} className="flex items-center gap-2 p-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{c["full_name"]}</span>
                  <span className="text-[11px] text-muted-foreground">{c["label"]}</span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    const r = await askText(t("ws23.classes.32", { p0: c["full_name"] }), {
                      required: true,
                    });
                    if (r)
                      run(
                        "class_group_add_member",
                        { _user: c["user_id"], _reason: r },
                        t("ws23.classes.33"),
                      );
                  }}
                >
                  {t("ws23.classes.34")}
                </Button>
              </li>
            ))}
            {cand.data && !cand.data.length && (
              <li className="p-3">
                <EmptyState title={t("ws23.classes.35")} />
              </li>
            )}
            <li className="p-3 text-[11px] text-muted-foreground">{t("ws23.classes.36")}</li>
          </ul>
        ) : m.isLoading ? (
          <div className="p-3">
            <LoadingState />
          </div>
        ) : m.error ? (
          <div className="p-3">
            <ErrorState message={arabicError(m.error)} onRetry={() => m.refetch()} />
          </div>
        ) : (
          <ul className="divide-y">
            {active.map((x) => (
              <li key={x["user_id"]} className="space-y-1 p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 items-center gap-2">
                    <span className="truncate font-medium">{x["full_name"]}</span>
                    <PresenceBadge compact p={pres.data?.get(x["user_id"])} />
                  </span>
                  {x["role"] === "moderator" && (
                    <span className="rounded-full bg-primary/10 px-2 text-[10px] text-primary">
                      {t("ws23.classes.37")}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(x["reasons"] as string[]).map((r) => (
                    <span key={r} className="rounded bg-muted px-1.5 text-[10px]">
                      {REASON()[r] ?? r}
                    </span>
                  ))}
                </div>
                {!(x["reasons"] as string[]).includes("principal") && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs"
                      disabled={busy}
                      onClick={() =>
                        run(
                          "class_group_set_role",
                          {
                            _user: x["user_id"],
                            _role: x["role"] === "moderator" ? "member" : "moderator",
                          },
                          t("ws23.classes.38"),
                        )
                      }
                    >
                      {x["role"] === "moderator" ? t("ws23.classes.39") : t("ws23.classes.40")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-xs text-destructive"
                      disabled={busy}
                      onClick={async () => {
                        const r = await askText(t("ws23.classes.41", { p0: x["full_name"] }), {
                          required: true,
                        });
                        if (r)
                          run(
                            "class_group_remove_member",
                            { _user: x["user_id"], _reason: r },
                            t("ws23.classes.42"),
                          );
                      }}
                    >
                      {t("ws23.classes.43")}
                    </Button>
                    {x["overridden"] && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        disabled={busy}
                        onClick={() =>
                          run(
                            "class_group_restore_auto",
                            { _user: x["user_id"] },
                            t("ws23.classes.44"),
                          )
                        }
                      >
                        {t("ws23.classes.45")}
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
            {removed.length > 0 && (
              <li className="bg-muted/40 p-2 text-xs font-semibold">{t("ws23.classes.46")}</li>
            )}
            {removed.map((x) => (
              <li
                key={"r" + x["user_id"]}
                className="flex items-center gap-2 p-3 text-sm text-muted-foreground"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{x["full_name"]}</span>
                  <span className="text-[11px]">
                    {t("ws23.classes.47")} {x["override_reason"]}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    run("class_group_restore_auto", { _user: x["user_id"] }, t("ws23.classes.48"))
                  }
                >
                  {t("ws23.classes.49")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Roster({
  course,
  teacher,
  active,
  onOpen,
  onClose,
}: {
  course: string;
  teacher: boolean;
  active: string | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const r = useQuery({
    queryKey: ["roster", course],
    enabled: !!course,
    queryFn: async () => {
      const { data, error } = await db.rpc("course_roster", {
        _course: course,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const list = useMemo(
    () => (r.data ?? []).filter((s) => !q.trim() || String(s["full_name"]).includes(q.trim())),
    [r.data, q],
  );
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b p-3">
        <div className="flex items-center gap-2">
          <h3 className="flex-1 font-bold">
            {t("ws23.classes.50")}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              ({r.data?.length ?? 0})
            </span>
          </h3>
          <Button
            size="icon"
            variant="ghost"
            className="md:hidden"
            aria-label={t("ws23.classes.51")}
            onClick={onClose}
          >
            <X className="size-4" />
          </Button>
        </div>
        <div className="relative">
          <Search className="absolute start-2 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="ps-8"
            placeholder={t("ws23.classes.52")}
            aria-label={t("ws23.classes.52")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {r.isLoading ? (
          <div className="p-3">
            <LoadingState />
          </div>
        ) : r.error ? (
          <div className="p-3">
            <ErrorState message={arabicError(r.error)} onRetry={() => r.refetch()} />
          </div>
        ) : !list.length ? (
          <div className="p-3">
            <EmptyState title={r.data?.length ? t("ws23.classes.53") : t("ws23.classes.54")} />
          </div>
        ) : (
          <ul className="divide-y">
            {list.map((s) => (
              <li
                key={s["student_id"]}
                className={`flex items-center gap-2 p-3 text-sm ${active && active === s["conversation_id"] ? "bg-muted" : ""}`}
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  {String(s["full_name"]).slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${s["unread"] > 0 ? "font-bold" : ""}`}>
                    {s["full_name"]}
                  </span>
                  {!s["has_account"] && (
                    <span className="block text-[11px] text-muted-foreground">
                      {t("ws23.classes.55")}
                    </span>
                  )}
                </span>
                {s["unread"] > 0 && (
                  <span
                    className="rounded-full bg-primary px-1.5 text-[10px] font-bold leading-4 text-primary-foreground"
                    aria-label={t("ws23.classes.56")}
                  >
                    {s["unread"]}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ClassSettings({ conv, onDone }: { conv: Row; onDone: () => void }) {
  const t = useT();
  const set = async (patch: Partial<{ post: string; replies: boolean; files: boolean }>) => {
    const { error } = await db.rpc("set_class_group_settings", {
      _conv: conv["id"],
      _post_policy: patch.post ?? conv["post_policy"],
      _allow_replies: patch.replies ?? conv["allow_replies"],
      _allow_attachments: patch.files ?? conv["allow_attachments"],
    });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(t("ws23.classes.59"));
      onDone();
    }
  };
  const [busy, setBusy] = useState(false);
  const run = async (patch: Partial<{ post: string; replies: boolean; files: boolean }>) => {
    setBusy(true);
    await set(patch);
    setBusy(false);
  };
  return (
    <DropdownMenu dir="rtl">
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="outline" disabled={busy}>
          <Settings2 className="size-4" /> {t("ws23.classes.60")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs text-muted-foreground">
          {t("ws23.classes.61")}
        </DropdownMenuLabel>
        {Object.entries(POST_LABEL()).map(([k, l]) => (
          <DropdownMenuCheckboxItem
            key={k}
            checked={conv["post_policy"] === k}
            onCheckedChange={() => run({ post: k })}
          >
            {l}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={!!conv["allow_replies"]}
          onCheckedChange={(v) => run({ replies: v })}
        >
          {t("ws23.classes.62")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem
          checked={!!conv["allow_attachments"]}
          onCheckedChange={(v) => run({ files: v })}
        >
          {t("ws23.classes.63")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-[11px] text-muted-foreground">{t("ws23.classes.64")}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
