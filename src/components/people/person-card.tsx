import { Fragment, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bus, Clock, Pencil, Trash2, Wallet } from "lucide-react";
import { SF_KEY, TRANSPORT_LABEL, money, num } from "@/lib/student-finance/labels";
import { formatAcademicYear } from "@/lib/academic-year";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { ErrorState, LoadingState } from "@/components/states";
import { db, type Row } from "@/components/crud-page";
import { KIND_ONE, TagChip, pp, useTags, type PersonKind, type Tag } from "./shared";
import { useT, t as tt, localeOf } from "@/i18n";
import { lo } from "@/i18n/ws28";
import { getWafeqStudentSyncStatus } from "@/lib/wafeq-phase2.functions";

type Note = {
  id: string;
  body: string;
  school: string | null;
  by: string;
  at: string;
  edited: boolean;
  updated_at: string;
  can_edit: boolean;
};
type Ev = {
  at: string;
  type: string;
  title: string;
  by: string;
  status: string;
  link?: string;
};
type Card = {
  kind: PersonKind;
  id: string;
  full_name: string;
  display_name: string | null;
  status: string | null;
  schools: { id: string; name: string }[];
  has_login: boolean;
  account: { school: string; role: string; active: boolean }[] | null;
  categories: { school: string; title: string | null; category: string | null }[] | null;
  tags: { id: string; name: string; color: string }[];
  notes: Note[] | null;
  events: Ev[];
  caps: {
    notes_view: boolean;
    notes_add: boolean;
    note_schools: { id: string; name: string }[];
    tags_assign: boolean;
  };
};
const STATUS: Record<string, string> = {
  get active() {
    return tt("w28.1164");
  },
  get inactive() {
    return tt("w28.479");
  },
  get ended() {
    return tt("w28.1165");
  },
  get suspended() {
    return tt("w28.479");
  },
  get graduated() {
    return tt("w28.508");
  },
  get transferred() {
    return tt("w28.507");
  },
};
const EV_TITLE: Record<string, string> = {
  get student_placement() {
    return tt("w28.1166");
  },
  get account_setup_completed() {
    return tt("w28.1167");
  },
  get account_staged() {
    return tt("w28.1168");
  },
  get account_created() {
    return tt("w28.1169");
  },
  get guardian_link() {
    return tt("w28.1170");
  },
  get student_transfer() {
    return tt("w28.1171");
  },
};
const when = (s: string) =>
  new Date(s).toLocaleString(lo("ar-SA-u-nu-latn"), {
    dateStyle: "medium",
    timeStyle: "short",
  });

/** Side card for one person. Everything shown comes from pp_card, which applies the viewer's scope on the server. */
export function PersonCard({
  kind,
  id,
  org,
  onClose,
}: {
  kind: PersonKind;
  id: string | null;
  org: string | null | undefined;
  onClose: () => void;
}) {
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="left" dir="rtl" className="w-full overflow-y-auto sm:max-w-md">
        {id && <Body kind={kind} id={id} org={org} />}
      </SheetContent>
    </Sheet>
  );
}

function Body({ kind, id, org }: { kind: PersonKind; id: string; org: string | null | undefined }) {
  const tt = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["pp-card", kind, id],
    queryFn: () => pp<Card>("pp_card", { _kind: kind, _id: id }),
  });
  const c = q.data;
  const tags = useTags(org, !!c?.caps.tags_assign);
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["pp-card", kind, id] });
    void qc.invalidateQueries({ queryKey: ["pp-tag-ids"] });
    void qc.invalidateQueries({ queryKey: ["pp-row-tags"] });
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error || !c)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const free = (tags.data ?? []).filter(
    (t: Tag) => t.active && t.kinds.includes(kind) && !c.tags.some((x) => x.id === t.id),
  );
  async function tag(t: string, on: boolean) {
    try {
      await pp("pp_tag_set", { _kind: kind, _id: id, _tag: t, _on: on });
      refresh();
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  return (
    <div className="space-y-4">
      <SheetHeader className="text-start">
        <SheetTitle>{c.display_name || c.full_name}</SheetTitle>
        <SheetDescription>
          {c.full_name} · {KIND_ONE[kind]}
          {c.status ? ` · ${STATUS[c.status] ?? c.status}` : ""}
        </SheetDescription>
      </SheetHeader>
      {kind === "student" && <FinanceSummary id={id} />}
      {kind === "student" && <StudentWafeqSyncStatus id={id} />}

      <section className="space-y-3 rounded-2xl border bg-card p-4 text-sm">
        <h3 className="text-sm font-bold">{tt("w28.1172")}</h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
          <dt className="text-muted-foreground">{tt("w28.757")}</dt>
          <dd className="font-medium">{c.schools.map((s) => s.name).join(tt("w28.443")) || "—"}</dd>
          {c.categories?.map((x, i) => (
            <Fragment key={i}>
              <dt className="text-muted-foreground">{x.school}</dt>
              <dd>
                {x.category ?? tt("w28.1173")}
                {x.title ? ` — ${x.title}` : ""}
              </dd>
            </Fragment>
          ))}
          {kind === "student" && <StudyInfo id={id} />}
          <dt className="text-muted-foreground">{tt("w28.447")}</dt>
          <dd>
            <span
              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${c.has_login && c.account?.some((a) => a.active) !== false ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}
            >
              {!c.has_login
                ? tt("w28.395")
                : c.account?.length
                  ? c.account
                      .map((a) => `${a.active ? tt("w28.1164") : tt("w28.479")}`)
                      .join(tt("w28.443"))
                  : tt("w28.1174")}
            </span>
          </dd>
        </dl>
        <p className="text-xs text-muted-foreground">{tt("w28.1175")}</p>
        <div className="flex flex-wrap gap-2 text-xs">
          {kind === "employee" && (
            <Link className="text-primary hover:underline" to="/app/hr">
              {tt("w28.1176")}
            </Link>
          )}
          {kind === "teacher" && (
            <Link className="text-primary hover:underline" to="/app/teachers">
              {tt("w28.1177")}
            </Link>
          )}
          {kind === "student" && (
            <Link className="text-primary hover:underline" to="/app/students">
              {tt("w28.1178")}
            </Link>
          )}
          {kind === "guardian" && (
            <Link className="text-primary hover:underline" to="/app/guardians">
              {tt("w28.1179")}
            </Link>
          )}
        </div>
      </section>

      {(kind === "guardian" || kind === "student") && <Relations kind={kind} id={id} />}

      <section className="space-y-2 rounded-2xl border bg-card p-4">
        <h3 className="text-sm font-bold">
          {tt("w28.1180")}{" "}
          <span className="text-xs font-normal text-muted-foreground">{tt("w28.1181")}</span>
        </h3>
        <div className="flex flex-wrap gap-1">
          {c.tags.length ? (
            c.tags.map((t) => (
              <TagChip
                key={t.id}
                t={t}
                onRemove={
                  c.caps.tags_assign
                    ? async () => {
                        if (await ask(tt("w28.1182", { name: t.name }))) void tag(t.id, false);
                      }
                    : undefined
                }
              />
            ))
          ) : (
            <span className="text-xs text-muted-foreground">{tt("w28.1183")}</span>
          )}
        </div>
        {c.caps.tags_assign && free.length > 0 && (
          <select
            aria-label={tt("w28.1113")}
            className={selectCls("w-full")}
            value=""
            onChange={(e) => e.target.value && void tag(e.target.value, true)}
          >
            <option value="">{tt("w28.1184")}</option>
            {free.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
        {c.caps.tags_assign && tags.isSuccess && free.length === 0 && c.tags.length === 0 && (
          <p className="text-xs text-muted-foreground">{tt("w28.1185")}</p>
        )}
      </section>

      {c.caps.notes_view && <Notes c={c} kind={kind} id={id} onChange={refresh} />}

      <section className="space-y-2 rounded-2xl border bg-card p-4">
        <h3 className="flex items-center gap-1 text-sm font-bold">
          <Clock className="size-4" /> {tt("w28.1186")}
        </h3>
        {c.events.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tt("w28.1187")}</p>
        ) : (
          <ol className="space-y-2 border-s ps-3">
            {c.events.map((e, i) => (
              <li key={i} className="text-sm">
                <div className="font-medium">
                  {e.link ? (
                    <Link className="text-primary hover:underline" to={e.link}>
                      {EV_TITLE[e.title] ?? e.title}
                    </Link>
                  ) : (
                    (EV_TITLE[e.title] ?? e.title)
                  )}
                </div>
                <div className="text-xs text-muted-foreground">
                  {when(e.at)} · {e.by}
                  {e.status ? ` · ${e.status}` : ""}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function Notes({
  c,
  kind,
  id,
  onChange,
}: {
  c: Card;
  kind: PersonKind;
  id: string;
  onChange: () => void;
}) {
  const tt = useT();
  const [body, setBody] = useState("");
  const [school, setSchool] = useState(c.caps.note_schools[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    try {
      await pp("pp_note_add", {
        _kind: kind,
        _id: id,
        _school: school || null,
        _body: body,
      });
      setBody("");
      toast.success(tt("w28.1188"));
      onChange();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function edit(n: Note) {
    const v = await askText(tt("w28.1189"), {
      initial: n.body,
      long: true,
      ok: tt("w28.985"),
    });
    if (v == null) return;
    try {
      await pp("pp_note_edit", { _note: n.id, _body: v });
      onChange();
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  async function remove(n: Note) {
    const r = await askText(tt("w28.1190"), {
      ok: tt("w28.170"),
      required: true,
    });
    if (r == null) return;
    try {
      await pp("pp_note_edit", {
        _note: n.id,
        _body: null,
        _remove: true,
        _reason: r,
      });
      onChange();
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  return (
    <section className="space-y-2 rounded-2xl border bg-card p-4">
      <h3 className="text-sm font-bold">
        {tt("w28.1191")}{" "}
        <span className="text-xs font-normal text-muted-foreground">{tt("w28.1192")}</span>
      </h3>
      {c.caps.notes_add && (
        <div className="space-y-2 rounded-lg border p-2">
          <Textarea
            aria-label={tt("w28.1193")}
            rows={3}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={tt("w28.1194")}
          />
          <div className="flex gap-2">
            {c.caps.note_schools.length > 1 && (
              <select
                aria-label={tt("w28.1195")}
                className={selectCls("flex-1")}
                value={school}
                onChange={(e) => setSchool(e.target.value)}
              >
                {c.caps.note_schools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <Button size="sm" disabled={busy || !body.trim()} onClick={() => void add()}>
              {tt("w28.1053")}
            </Button>
          </div>
        </div>
      )}
      {(c.notes ?? []).length === 0 ? (
        <p className="text-xs text-muted-foreground">{tt("w28.1196")}</p>
      ) : (
        <ul className="space-y-2">
          {c.notes!.map((n) => (
            <li key={n.id} className="rounded-lg border bg-muted/30 p-2 text-sm">
              <p className="whitespace-pre-wrap">{n.body}</p>
              <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <span className="flex-1">
                  {n.by} · {when(n.at)}
                  {n.school ? ` · ${n.school}` : ""}
                  {n.edited ? tt("w28.1197") : ""}
                </span>
                {n.can_edit && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={tt("w28.1198")}
                      onClick={() => void edit(n)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={tt("w28.1199")}
                      onClick={() => void remove(n)}
                    >
                      <Trash2 className="size-3.5 text-destructive" />
                    </Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Opens the side card from screens that are not CrudTable lists (e.g. an HR employee file). */
export function PersonCardButton({
  kind,
  id,
  org,
  label = tt("w28.1200"),
}: {
  kind: PersonKind;
  id: string;
  org: string | null | undefined;
  label?: string;
}) {
  const tt = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <PersonCard kind={kind} id={open ? id : null} org={org} onClose={() => setOpen(false)} />
    </>
  );
}

const REL: Record<string, string> = {
  get father() {
    return tt("w28.864");
  },
  get mother() {
    return tt("w28.865");
  },
  get brother() {
    return tt("w28.866");
  },
  get sister() {
    return tt("w28.867");
  },
  get other() {
    return tt("w28.291");
  },
};
/** Linked children (guardian card) or linked guardians (student card); read through the viewer's RLS. */
function Relations({ kind, id }: { kind: "guardian" | "student"; id: string }) {
  const tt = useT();
  const g = kind === "guardian";
  const q = useQuery({
    queryKey: ["pp-rel", kind, id],
    queryFn: async () => {
      const sel = g
        ? "id, relationship, can_follow, can_pickup, verified, students(id, full_name, national_id, csmart_no, status, gender, enrollments(status, sections(name, grades(name, stages(name)))))"
        : "id, relationship, can_follow, can_pickup, verified, guardians(id, full_name, national_id, phone, email, user_id)";
      const { data, error } = await db
        .from("student_guardians")
        .select(sel)
        .eq(g ? "guardian_id" : "student_id", id);
      if (error) throw error;
      return data as unknown as Row[];
    },
  });
  const F = ({ k, v, ltr }: { k: string; v: unknown; ltr?: boolean }) => (
    <div>
      <span className="block text-[11px] text-muted-foreground">{k}</span>
      <span className="font-medium" dir={ltr ? "ltr" : undefined}>
        {(v as string) || "—"}
      </span>
    </div>
  );
  return (
    <section className="space-y-2 rounded-2xl border bg-card p-4">
      <h3 className="text-sm font-bold">
        {g ? tt("w28.1201") : tt("w28.869")}{" "}
        {q.data && (
          <span className="text-xs font-normal text-muted-foreground">({q.data.length})</span>
        )}
      </h3>
      {q.isLoading ? (
        <p className="text-xs text-muted-foreground">{tt("w28.373")}</p>
      ) : q.error ? (
        <p className="text-xs text-destructive">{arabicError(q.error)}</p>
      ) : !q.data?.length ? (
        <p className="text-xs text-muted-foreground">{g ? tt("w28.1202") : tt("w28.1203")}</p>
      ) : (
        <ul className="space-y-2">
          {q.data.map((l) => {
            const flags = (
              <div className="flex flex-wrap gap-1 text-[11px]">
                <span className="rounded-full bg-muted px-2 py-0.5">
                  {REL[l["relationship"]] ?? l["relationship"] ?? "—"}
                </span>
                {l["verified"] && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">
                    {tt("w28.1204")}
                  </span>
                )}
                {l["can_follow"] && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-primary">
                    {tt("w28.440")}
                  </span>
                )}
                {l["can_pickup"] && (
                  <span className="rounded-full bg-secondary px-2 py-0.5">{tt("w28.871")}</span>
                )}
              </div>
            );
            if (g) {
              const s = l["students"] ?? {};
              const e = (s["enrollments"] as Row[] | undefined)?.find(
                (x) => x["status"] === "active",
              );
              const sec = e?.["sections"];
              return (
                <li key={l["id"]} className="space-y-2 rounded-lg border p-3 text-sm">
                  <div className="font-bold">{s["full_name"]}</div>
                  {flags}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <F k={tt("w28.363")} v={sec?.grades?.stages?.name} />
                    <F k={tt("w28.376")} v={sec?.grades?.name} />
                    <F k={tt("w28.445")} v={sec?.name ?? (e ? "" : tt("w28.509"))} />
                    <F k={tt("w28.63")} v={STATUS[s["status"]] ?? s["status"]} />
                    <F k={tt("w28.862")} v={s["national_id"]} ltr />
                    <F k={tt("w28.1205")} v={s["csmart_no"]} ltr />
                  </div>
                </li>
              );
            }
            const p = l["guardians"] ?? {};
            return (
              <li key={l["id"]} className="space-y-2 rounded-lg border p-3 text-sm">
                <div className="font-bold">{p["full_name"]}</div>
                {flags}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <F k={tt("w28.862")} v={p["national_id"]} ltr />
                  <F k={tt("w28.387")} v={p["phone"]} ltr />
                  <F k={tt("w28.388")} v={p["email"]} ltr />
                  <F k={tt("w28.1047")} v={p["user_id"] ? tt("w28.872") : tt("w28.873")} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const SYNC_STATE: Record<string, string> = {
  succeeded: "تمت مزامنة جهة الاتصال والتحقق منها",
  pending: "بانتظار المزامنة",
  processing: "جارٍ التحقق من المزامنة",
  review: "تحتاج المزامنة إلى مراجعة",
  not_started: "لم تبدأ المزامنة",
};
function StudentWafeqSyncStatus({ id }: { id: string }) {
  const q = useQuery({
    queryKey: ["wafeq-student-sync", id],
    queryFn: () => getWafeqStudentSyncStatus({ data: { studentId: id } }),
    retry: false,
  });
  return (
    <section className="space-y-2 rounded-2xl border bg-card p-4 text-sm" aria-live="polite">
      <h3 className="text-sm font-bold">مزامنة وافق</h3>
      {q.isPending ? (
        <p className="text-xs text-muted-foreground">جارٍ قراءة حالة المزامنة…</p>
      ) : q.isError || !q.data ? (
        <p className="text-xs text-destructive">تعذر قراءة حالة المزامنة.</p>
      ) : (
        <>
          <p className="font-medium">{SYNC_STATE[q.data.state] ?? "تحتاج المزامنة إلى مراجعة"}</p>
          <p className="text-xs text-muted-foreground">آخر تحديث: {when(q.data.updated_at)}</p>
          {q.data.state === "review" && (
            <p className="text-xs text-muted-foreground">
              لم تُنشأ جهة بديلة ولم تُعد الكتابة غير المحسومة تلقائيًا.
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Quick fee summary from sf_get (server balances only); hidden when the viewer has no finance access. */
function FinanceSummary({ id }: { id: string }) {
  const tt = useT();
  // Current academic year of the student's branch + previous balances carried into it (same sf_get as the finance tab).
  const q = useQuery({
    queryKey: [...SF_KEY, "student-card", id],
    queryFn: async () => {
      const st = await db.from("students").select("school_id").eq("id", id).maybeSingle();
      if (st.error) throw st.error;
      const y = st.data
        ? await db
            .from("academic_years")
            .select("id")
            .eq("school_id", st.data["school_id"])
            .order("is_current", { ascending: false })
            .order("start_date", { ascending: false })
            .limit(1)
            .maybeSingle()
        : null;
      const { data, error } = await db.rpc("sf_get", {
        _student: id,
        _year: y?.data?.["id"] ?? null,
      });
      if (error) throw error;
      return data as {
        summary: Record<string, Row>;
        previous?: { obligation: { balance: Row } }[];
        transport?: Row[];
        obligations?: Row[];
      };
    },
    retry: false,
  });
  if (q.isLoading || q.error || !q.data) return null;
  const a = q.data.summary["annual"] ?? {};
  const net = num(a["net"]),
    paid = num(a["recorded"]);
  const prev = (q.data.previous ?? []).reduce(
    (s, p) => s + num(p.obligation.balance["remaining"]),
    0,
  );
  const rem = num(a["remaining"]) + prev;
  const pct = net > 0 ? Math.min(100, Math.round((paid * 100) / net)) : 0;
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-4">
      <h3 className="flex items-center gap-1 text-sm font-bold">
        <Wallet className="size-4" /> {tt("w28.1206")}
      </h3>
      <div className="grid grid-cols-3 gap-2 text-center">
        {(
          [
            [tt("w28.1207"), net, ""],
            [tt("w28.1208"), paid, "text-primary"],
            [tt("w28.339"), rem, rem > 0 ? "text-destructive" : "text-primary"],
          ] as const
        ).map(([l, v, c]) => (
          <div key={l} className="rounded-xl bg-muted/50 p-2">
            <div className="text-[11px] text-muted-foreground">{l}</div>
            <div className={`mt-0.5 text-sm font-bold tabular-nums ${c}`}>{money(v)}</div>
          </div>
        ))}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        {net > 0 ? tt("w28.1209", { pct }) : tt("w28.1210")}
        {prev > 0 ? tt("w28.1211", { p0: money(prev) }) : ""}
      </p>
      <BusStatus transport={q.data.transport ?? []} obligations={q.data.obligations ?? []} />
    </section>
  );
}

/** Current placement (year, stage, grade, section) read through the viewer's own access to enrollments. */
function StudyInfo({ id }: { id: string }) {
  const tt = useT();
  const q = useQuery({
    queryKey: ["pp-study", id],
    queryFn: async () => {
      const r = await db
        .from("enrollments")
        .select(
          "status, start_date, academic_years(name), sections(name, grades(name, stages(name)))",
        )
        .eq("student_id", id)
        .order("status", { ascending: true })
        .order("start_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (r.error) throw r.error;
      return r.data as Row | null;
    },
    retry: false,
  });
  if (q.isLoading) return null;
  const e = q.data;
  const sec = e?.["sections"];
  const gr = sec?.["grades"];
  const items: [string, string][] = e
    ? [
        [
          tt("w28.380"),
          e["academic_years"]?.["name"]
            ? formatAcademicYear(String(e["academic_years"]["name"]))
            : "—",
        ],
        [tt("w28.363"), gr?.["stages"]?.["name"] ?? "—"],
        [tt("w28.376"), gr?.["name"] ?? "—"],
        [tt("w28.1212"), sec?.["name"] ?? "—"],
      ]
    : [[tt("w28.1020"), tt("w28.509")]];
  if (e && e["status"] !== "active") items.push([tt("w28.1213"), tt("w28.1214")]);
  return (
    <>
      {items.map(([l, v]) => (
        <Fragment key={l}>
          <dt className="text-muted-foreground">{l}</dt>
          <dd className="font-medium">{v}</dd>
        </Fragment>
      ))}
    </>
  );
}

/** Bus subscription per term from sf_get, laid out like the tuition summary: type, bus, three amount boxes, progress bar. */
function BusStatus({ transport, obligations }: { transport: Row[]; obligations: Row[] }) {
  const tt = useT();
  const live = transport.filter((t) => t["active"] || t["exempt"]);
  if (!live.length)
    return (
      <p className="rounded-xl bg-muted/50 p-2 text-xs text-muted-foreground">{tt("w28.1215")}</p>
    );
  return (
    <div className="space-y-3 border-t pt-3">
      <h4 className="flex items-center gap-1 text-sm font-bold">
        <Bus className="size-4" /> {tt("w28.1216")}{" "}
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
          {tt("w28.1217")}
        </span>
      </h4>
      {[...live]
        .sort((a, b) => num(a["term"]) - num(b["term"]))
        .map((t) => {
          const o = obligations.find(
            (x) => x["kind"] === "transport" && x["term"] === t["term"] && x["status"] !== "void",
          );
          const b = o?.["balance"] ?? {};
          const net = num(b["net"]),
            paid = num(b["recorded"]),
            rem = num(b["remaining"]);
          const exempt = t["exempt"] || o?.["status"] === "exempt";
          const st = exempt
            ? tt("w28.1218")
            : !o
              ? tt("w28.1219")
              : rem <= 0
                ? tt("w28.1220")
                : paid > 0
                  ? tt("w28.1221")
                  : tt("w28.1222");
          const pct = net > 0 ? Math.min(100, Math.round((paid * 100) / net)) : 0;
          return (
            <div key={String(t["id"])} className="space-y-2">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <b>{t["term"] === 1 ? tt("w28.1223") : tt("w28.1224")}</b>
                <span className="text-muted-foreground">
                  · {TRANSPORT_LABEL[String(t["transport_type"])] ?? "—"}
                  {t["bus"]?.["code"] ? tt("w28.1225", { p0: t["bus"]["code"] }) : ""}
                </span>
                <span
                  className={`ms-auto rounded-full px-2 py-0.5 text-[11px] font-medium ${st === "مسدد" || st === "معفى" ? "bg-primary/10 text-primary" : "bg-destructive/10 text-destructive"}`}
                >
                  {st}
                </span>
              </div>
              {o && !exempt && (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {(
                      [
                        [tt("w28.1216"), net, ""],
                        [tt("w28.1208"), paid, "text-primary"],
                        [tt("w28.339"), rem, rem > 0 ? "text-destructive" : "text-primary"],
                      ] as const
                    ).map(([l, v, c]) => (
                      <div key={l} className="rounded-xl bg-muted/50 p-2">
                        <div className="text-[11px] text-muted-foreground">{l}</div>
                        <div className={`mt-0.5 text-sm font-bold tabular-nums ${c}`}>
                          {money(v)}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {tt("w28.1226")} {pct}
                    {tt("w28.1227")}
                  </p>
                </>
              )}
            </div>
          );
        })}
    </div>
  );
}
