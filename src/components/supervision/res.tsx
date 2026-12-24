import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  BarChart3,
  BookMarked,
  BriefcaseBusiness,
  FilePlus2,
  Inbox,
  Printer,
} from "lucide-react";
import { Portfolio } from "./pf";
import { Dashboard } from "./dash";
import { db, type Row } from "@/components/crud-page";
import { Uploader } from "@/components/homework/files";
import { MaterialFileViewer } from "@/components/comm/material-file-viewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { printReport } from "@/lib/export";
import {
  filterRes,
  INTERNAL_NOTE,
  OFFICIAL_CLAIM,
  RES_KIND,
  RES_LOG,
  RES_STATUS,
  resMissing,
  splitList,
  type Resource,
  type ResourceDetail,
  type ResView,
} from "./res-model";
import { type SvMe, type SvSearch } from "./model";
import { riyadhDT as riyadhText } from "@/i18n/ws29";
import { getLang, tl, tr } from "@/i18n";
import { sv4 as call } from "./pd-api";
import { useLo } from "./lo";
import { useT } from "@/i18n";
import { lc } from "@/i18n/ws19-locale";

type Go = (s: SvSearch, replace?: boolean) => void;
/** «الموارد والتقارير» — supervisory bulletins and resources (draft → review → publish, versioned). Every rule is enforced by sv5_res_*. */
export function Resources({ org, me, sp, go }: { org: string; me: SvMe; sp: SvSearch; go: Go }) {
  const tr = useT();
  const view: ResView = sp.rs ?? "library";
  const list = useLo<Resource[]>(["res", org], "sv5_res_list", { _org: org });
  const scopes = useLo<{ id: string | null; name: string }[]>(
    ["res-scopes", org],
    "sv5_res_scopes",
    { _org: org },
  );
  const canWrite = (scopes.data ?? []).length > 0;
  const lead = me.owner || me.schools.some((s) => s.principal);
  const open = (id?: string) => go({ tab: "resources", rs: view, ...(id ? { id } : {}) }, false);
  return (
    <div className="space-y-4">
      <nav aria-label={tr("ws19.res.1")} className="flex flex-wrap gap-2 border-b pb-3">
        <Button
          variant={view === "library" ? "default" : "ghost"}
          onClick={() => go({ tab: "resources", rs: "library" })}
        >
          <BookMarked />
          {tr("ws19.res.2")}
        </Button>
        {(canWrite || lead) && (
          <Button
            variant={view === "manage" ? "default" : "ghost"}
            onClick={() => go({ tab: "resources", rs: "manage" })}
          >
            <Inbox />
            {tr("ws19.res.3")}
          </Button>
        )}
        <Button
          variant={view === "portfolio" ? "default" : "ghost"}
          onClick={() => go({ tab: "resources", rs: "portfolio" })}
        >
          <BriefcaseBusiness />
          {tr("ws19.res.4")}
        </Button>
        <Button
          variant={view === "dashboard" ? "default" : "ghost"}
          onClick={() => go({ tab: "resources", rs: "dashboard" })}
        >
          <BarChart3 />
          {tr("ws19.res.5")}
        </Button>
      </nav>
      {view === "portfolio" ? (
        <Portfolio org={org} me={me} go={go} />
      ) : view === "dashboard" ? (
        <Dashboard org={org} go={go} />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {tr("ws19.res.6", { INTERNAL_NOTE: String(INTERNAL_NOTE()) })}
          </p>
          {list.isLoading ? (
            <LoadingState />
          ) : list.error ? (
            <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
          ) : sp.id ? (
            <ResourceDetailView id={sp.id} onBack={() => open()} onOpen={(id) => open(id)} />
          ) : view === "library" ? (
            <Library list={(list.data ?? []).filter((r) => r.status === "published")} open={open} />
          ) : (
            <Manage
              org={org}
              list={(list.data ?? []).filter((r) => r.status === "draft" || r.status === "review")}
              scopes={scopes.data ?? []}
              open={open}
            />
          )}
        </>
      )}
    </div>
  );
}

function Library({ list, open }: { list: Resource[]; open: (id: string) => void }) {
  const tr = useT();
  const [f, setF] = useState({
    kind: "",
    domain: "",
    subject: "",
    stage: "",
    q: "",
  });
  const uniq = (xs: string[]) =>
    [...new Set(xs)].filter(Boolean).sort((a, b) => a.localeCompare(b, lc("ar")));
  const rows = filterRes(list, f);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          className="w-64"
          aria-label={tr("ws19.res.7")}
          placeholder={tr("ws19.res.8")}
          value={f.q}
          onChange={(e) => setF({ ...f, q: e.target.value })}
        />
        <select
          className={selectCls()}
          aria-label={tr("ws19.res.9")}
          value={f.kind}
          onChange={(e) => setF({ ...f, kind: e.target.value })}
        >
          <option value="">{tr("ws19.res.10")}</option>
          {Object.entries(RES_KIND).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.res.11")}
          value={f.domain}
          onChange={(e) => setF({ ...f, domain: e.target.value })}
        >
          <option value="">{tr("ws19.res.12")}</option>
          {uniq(list.map((r) => r.domain)).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.res.13")}
          value={f.subject}
          onChange={(e) => setF({ ...f, subject: e.target.value })}
        >
          <option value="">{tr("ws19.res.14")}</option>
          {uniq(list.flatMap((r) => r.subjects)).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <select
          className={selectCls()}
          aria-label={tr("ws19.res.15")}
          value={f.stage}
          onChange={(e) => setF({ ...f, stage: e.target.value })}
        >
          <option value="">{tr("ws19.res.16")}</option>
          {uniq(list.flatMap((r) => r.stages)).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      {!rows.length ? (
        <EmptyState title={list.length ? tr("ws19.res.17") : tr("ws19.res.18")} />
      ) : (
        <ResCards rows={rows} open={open} />
      )}
    </div>
  );
}

function ResCards({ rows, open }: { rows: Resource[]; open: (id: string) => void }) {
  const tr = useT();
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-col gap-1 rounded-lg border bg-card p-3">
          <div className="flex flex-wrap justify-between gap-2">
            <b>{r.title}</b>
            <span className="rounded bg-muted px-2 text-xs leading-6">{RES_KIND[r.kind]}</span>
          </div>
          <p className="line-clamp-2 text-sm text-muted-foreground">{r.summary || "—"}</p>
          <p className="text-xs text-muted-foreground">
            {r.domain || tr("ws19.res.19")}
            {r.subjects.length ? ` · ${r.subjects.join(tr("ws19.res.20"))}` : ""}
            {r.stages.length ? ` · ${r.stages.join(tr("ws19.res.20"))}` : ""} · {r.scope}
          </p>
          <p className="text-xs">
            {tr("ws19.res.92", {
              p: String(RES_STATUS[r.status]),
              version: String(r.version),
              p2: String(r.files ? tr("ws19.res.22", { files: String(r.files) }) : ""),
            })}
          </p>
          {r.status === "draft" && r.review_note && (
            <p className="text-xs text-destructive">
              {tr("ws19.res.23", { review_note: String(r.review_note) })}
            </p>
          )}
          <Button
            size="sm"
            variant="outline"
            className="mt-auto self-start"
            onClick={() => open(r.id)}
          >
            {tr("ws19.res.24")}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Manage({
  org,
  list,
  scopes,
  open,
}: {
  org: string;
  list: Resource[];
  scopes: { id: string | null; name: string }[];
  open: (id: string) => void;
}) {
  const tr = useT();
  const [creating, setCreating] = useState(false);
  const review = list.filter((r) => r.can_publish);
  const mine = list.filter((r) => !r.can_publish);
  return (
    <div className="space-y-4">
      {!!scopes.length && !creating && (
        <Button onClick={() => setCreating(true)}>
          <FilePlus2 />
          {tr("ws19.res.25")}
        </Button>
      )}
      {creating && (
        <ResForm
          org={org}
          scopes={scopes}
          onDone={(id) => {
            setCreating(false);
            if (id) open(id);
          }}
        />
      )}
      <section aria-label={tr("ws19.res.26")}>
        <h4 className="mb-2 font-semibold">
          {tr("ws19.res.27", { length: String(review.length) })}
        </h4>
        {review.length ? (
          <ResCards rows={review} open={open} />
        ) : (
          <p className="text-sm text-muted-foreground">{tr("ws19.res.28")}</p>
        )}
      </section>
      <section aria-label={tr("ws19.res.29")}>
        <h4 className="mb-2 font-semibold">{tr("ws19.res.30", { length: String(mine.length) })}</h4>
        {mine.length ? (
          <ResCards rows={mine} open={open} />
        ) : (
          <p className="text-sm text-muted-foreground">{tr("ws19.res.31")}</p>
        )}
      </section>
    </div>
  );
}

/** Field label at module scope so inputs keep focus while typing. */
function F({ t, children }: { t: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{t}</span>
      {children}
    </label>
  );
}

function ResForm({
  org,
  scopes,
  r,
  onDone,
}: {
  org: string;
  scopes?: { id: string | null; name: string }[];
  r?: ResourceDetail;
  onDone: (id?: string) => void;
}) {
  const tr = useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState(() => ({
    school_id: r ? (r.school_id ?? "") : (scopes?.[0]?.id ?? ""),
    kind: r?.kind ?? "bulletin",
    title: r?.title ?? "",
    summary: r?.summary ?? "",
    body: r?.body ?? "",
    domain: r?.domain ?? "",
    subjects: r?.subjects.join(tr("ws19.res.20")) ?? "",
    stages: r?.stages.join(tr("ws19.res.20")) ?? "",
    keywords: r?.keywords.join(tr("ws19.res.20")) ?? "",
    source: r?.source ?? "",
    usage_rights: r?.usage_rights ?? "",
    no_personal_data: r?.no_personal_data ?? false,
  }));
  const set = (k: keyof typeof p, v: string | boolean) => setP((x) => ({ ...x, [k]: v }));
  const claim = OFFICIAL_CLAIM.test(`${p.title} ${p.summary}`);
  const miss = resMissing({ ...p, files: r?.file_list.length ?? 0 });
  async function save() {
    setBusy(true);
    try {
      const id = (await call(
        "sv5_res_save",
        {
          _id: r?.id ?? null,
          _rev: r?.rev ?? null,
          _p: {
            ...p,
            org_id: org,
            school_id: p.school_id || null,
            subjects: splitList(p.subjects),
            stages: splitList(p.stages),
            keywords: splitList(p.keywords),
          },
        },
        tr("ws19.res.32"),
      )) as string;
      await qc.invalidateQueries({ queryKey: ["sv5"] });
      onDone(id);
    } catch {
      /* shown; text kept */
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="space-y-3 rounded-lg border border-primary/40 p-3"
      aria-label={tr("ws19.res.33")}
    >
      <h4 className="font-semibold">
        {r ? tr("ws19.res.34", { version: String(r.version) }) : tr("ws19.res.25")}
      </h4>
      <div className="grid gap-3 md:grid-cols-3">
        {!r && scopes && (
          <F t={tr("ws19.res.35")}>
            <select
              aria-label={tr("ws19.res.35")}
              className={selectCls()}
              value={p.school_id}
              onChange={(e) => set("school_id", e.target.value)}
            >
              {scopes.map((s) => (
                <option key={s.id ?? "org"} value={s.id ?? ""}>
                  {s.name}
                </option>
              ))}
            </select>
          </F>
        )}
        <F t={tr("ws19.res.9")}>
          <select
            aria-label={tr("ws19.res.9")}
            className={selectCls()}
            value={p.kind}
            onChange={(e) => set("kind", e.target.value)}
          >
            {Object.entries(RES_KIND).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </F>
        <F t={tr("ws19.res.36")}>
          <Input
            aria-label={tr("ws19.res.36")}
            value={p.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </F>
        <F t={tr("ws19.res.11")}>
          <Input
            aria-label={tr("ws19.res.11")}
            placeholder={tr("ws19.res.37")}
            value={p.domain}
            onChange={(e) => set("domain", e.target.value)}
          />
        </F>
        <F t={tr("ws19.res.38")}>
          <Input
            aria-label={tr("ws19.res.39")}
            value={p.subjects}
            onChange={(e) => set("subjects", e.target.value)}
          />
        </F>
        <F t={tr("ws19.res.40")}>
          <Input
            aria-label={tr("ws19.res.41")}
            value={p.stages}
            onChange={(e) => set("stages", e.target.value)}
          />
        </F>
        <F t={tr("ws19.res.8")}>
          <Input
            aria-label={tr("ws19.res.8")}
            value={p.keywords}
            onChange={(e) => set("keywords", e.target.value)}
          />
        </F>
        <F t={tr("ws19.res.42")}>
          <Input
            aria-label={tr("ws19.res.42")}
            placeholder={tr("ws19.res.43")}
            value={p.source}
            onChange={(e) => set("source", e.target.value)}
          />
        </F>
        <F t={tr("ws19.res.44")}>
          <Input
            aria-label={tr("ws19.res.44")}
            placeholder={tr("ws19.res.45")}
            value={p.usage_rights}
            onChange={(e) => set("usage_rights", e.target.value)}
          />
        </F>
      </div>
      <F t={tr("ws19.res.46")}>
        <Textarea
          aria-label={tr("ws19.res.46")}
          rows={2}
          value={p.summary}
          onChange={(e) => set("summary", e.target.value)}
        />
      </F>
      <F t={tr("ws19.res.47")}>
        <Textarea
          aria-label={tr("ws19.res.48")}
          rows={6}
          value={p.body}
          onChange={(e) => set("body", e.target.value)}
        />
      </F>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={p.no_personal_data}
          onChange={(e) => set("no_personal_data", e.target.checked)}
        />
        {tr("ws19.res.49")}
      </label>
      {claim && <p className="text-sm text-destructive">{tr("ws19.res.50")}</p>}
      {!!miss.length && (
        <p className="text-sm text-muted-foreground">
          {tr("ws19.res.93", { p: String(miss.join(tr("ws19.res.20"))) })}
        </p>
      )}
      <div className="flex gap-2">
        <Button disabled={busy || p.title.trim().length < 3 || claim} onClick={save}>
          {tr("ws19.res.52")}
        </Button>
        <Button variant="ghost" onClick={() => onDone()}>
          {tr("ws19.res.53")}
        </Button>
      </div>
    </section>
  );
}

function ResourceDetailView({
  id,
  onBack,
  onOpen,
}: {
  id: string;
  onBack: () => void;
  onOpen: (id: string) => void;
}) {
  const tr = useT();
  const q = useLo<ResourceDetail>(["res-one", id], "sv5_res_get", { _id: id });
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const r = q.data;
  async function run(fn: string, args: Record<string, unknown>, msg: string) {
    setBusy(true);
    try {
      const out = await call(fn, args, msg);
      await qc.invalidateQueries({ queryKey: ["sv5"] });
      return out;
    } catch {
      await q.refetch();
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function withNote(fn: string, args: Record<string, unknown>, label: string, msg: string) {
    const n = await askText(label, { required: true, long: true });
    if (n !== null) await run(fn, { ...args, _note: n }, msg);
  }
  const print = () =>
    printReport(
      {
        title: `${RES_KIND[r.kind]}: ${r.title}`,
        school: r.scope,
        filters: [],
        count: false,
        details: [
          tr("ws19.res.54", {
            version: String(r.version),
            p: String(RES_STATUS[r.status]),
            p2: String(
              r.published_at ? tr("ws19.res.94", { p: String(riyadhText(r.published_at)) }) : "",
            ),
          }),
          tr("ws19.res.55", {
            domain: String(r.domain),
            p: String(r.subjects.join(tr("ws19.res.95")) || "—"),
            p2: String(r.stages.join(tr("ws19.res.95")) || "—"),
          }),
          tr("ws19.res.56", {
            source: String(r.source),
            usage_rights: String(r.usage_rights),
          }),
        ],
        note: INTERNAL_NOTE(),
      },
      [tr("ws19.res.57"), tr("ws19.res.58")],
      [
        [tr("ws19.res.46"), r.summary],
        ...r.body
          .split(/\n{2,}/)
          .filter(Boolean)
          .map((t, i) => [i ? "" : tr("ws19.res.48"), t] as string[]),
        ...r.file_list.map((f) => [tr("ws19.res.59"), f.name] as string[]),
      ],
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowRight />
          {tr("ws19.res.60")}
        </Button>
        <Button className="ms-auto" variant="outline" size="sm" onClick={print}>
          <Printer />
          {tr("ws19.res.61")}
        </Button>
      </div>
      <header className="rounded-lg border p-3">
        <div className="flex flex-wrap justify-between gap-2">
          <h3 className="text-lg font-bold">{r.title}</h3>
          <span className="rounded bg-muted px-2 text-sm leading-7">
            {tr("ws19.res.62", {
              p: String(RES_KIND[r.kind]),
              p2: String(RES_STATUS[r.status]),
              version: String(r.version),
            })}
          </span>
        </div>
        <p className="mt-1 rounded bg-muted px-2 py-1 text-xs">{INTERNAL_NOTE()}</p>
        <dl className="mt-2 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          {(
            [
              [tr("ws19.res.35"), r.scope],
              [tr("ws19.res.11"), r.domain || "—"],
              [tr("ws19.res.39"), r.subjects.join(tr("ws19.res.20")) || "—"],
              [tr("ws19.res.41"), r.stages.join(tr("ws19.res.20")) || "—"],
              [tr("ws19.res.8"), r.keywords.join(tr("ws19.res.20")) || "—"],
              [tr("ws19.res.42"), r.source || "—"],
              [tr("ws19.res.44"), r.usage_rights || "—"],
              [tr("ws19.res.63"), r.creator],
              [
                tr("ws19.res.64"),
                r.publisher ? `${r.publisher} — ${riyadhText(r.published_at)}` : tr("ws19.res.65"),
              ],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="inline font-medium">{k}: </dt>
              <dd className="inline">{v}</dd>
            </div>
          ))}
        </dl>
        {r.review_note && (
          <p className="mt-1 text-sm">
            {tr("ws19.res.66", { review_note: String(r.review_note) })}
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {r.can_edit && !edit && (
            <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
              {tr("ws19.res.67")}
            </Button>
          )}
          {r.can_edit && (
            <Button
              size="sm"
              disabled={busy || !!r.missing.length}
              title={
                r.missing.length
                  ? tr("ws19.res.69", {
                      p: String(r.missing.join(tr("ws19.res.95"))),
                    })
                  : undefined
              }
              onClick={() => run("sv5_res_submit", { _id: r.id, _rev: r.rev }, tr("ws19.res.70"))}
            >
              {tr("ws19.res.68")}
            </Button>
          )}
          {r.can_publish && (
            <>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  run(
                    "sv5_res_review",
                    { _id: r.id, _rev: r.rev, _decision: "publish", _note: "" },
                    tr("ws19.res.72"),
                  )
                }
              >
                {tr("ws19.res.71")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  withNote(
                    "sv5_res_review",
                    { _id: r.id, _rev: r.rev, _decision: "return" },
                    tr("ws19.res.74"),
                    tr("ws19.res.75"),
                  )
                }
              >
                {tr("ws19.res.73")}
              </Button>
            </>
          )}
          {r.can_version && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                const nid = await run("sv5_res_new_version", { _id: r.id }, tr("ws19.res.77"));
                if (typeof nid === "string") onOpen(nid);
              }}
            >
              {tr("ws19.res.76")}
            </Button>
          )}
          {r.can_retire && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                withNote(
                  "sv5_res_retire",
                  { _id: r.id, _rev: r.rev },
                  tr("ws19.res.79"),
                  tr("ws19.res.80"),
                )
              }
            >
              {tr("ws19.res.78")}
            </Button>
          )}
        </div>
        {r.can_edit && !!r.missing.length && (
          <p className="mt-1 text-xs text-muted-foreground">
            {tr("ws19.res.96", {
              p: String(r.missing.join(tr("ws19.res.20"))),
            })}
          </p>
        )}
      </header>
      {edit && <ResForm org={r.org_id} r={r} onDone={() => setEdit(false)} />}
      <section className="rounded-lg border p-3" aria-label={tr("ws19.res.48")}>
        <h4 className="mb-1 font-semibold">{tr("ws19.res.46")}</h4>
        <p className="text-sm">{r.summary || "—"}</p>
        {r.body && (
          <>
            <h4 className="mb-1 mt-3 font-semibold">{tr("ws19.res.48")}</h4>
            <p className="whitespace-pre-wrap text-sm leading-7">{r.body}</p>
          </>
        )}
      </section>
      <section className="space-y-2 rounded-lg border p-3" aria-label={tr("ws19.res.82")}>
        <h4 className="font-semibold">
          {tr("ws19.res.83", { length: String(r.file_list.length) })}
        </h4>
        {r.file_list.map((f) => (
          <MaterialFileViewer
            key={f.id}
            file={f as unknown as Row}
            onRemove={
              r.can_edit
                ? () =>
                    void run("sv5_res_remove_file", { _res: r.id, _file: f.id }, tr("ws19.res.84"))
                : undefined
            }
          />
        ))}
        {r.can_edit && (
          <Uploader
            label={tr("ws19.res.85")}
            create={async (f) => {
              const { data, error } = await db.rpc("sv5_res_add_file", {
                _res: r.id,
                _name: f.name,
                _mime: f.type,
                _size: f.size,
              });
              if (error) throw error;
              return data as { id: string; storage_path: string };
            }}
            release={async (fid) => {
              const { error } = await db.rpc("sv5_res_remove_file", {
                _res: r.id,
                _file: fid,
              });
              if (error) throw error;
            }}
            onDone={() => {
              void qc.invalidateQueries({ queryKey: ["sv5"] });
            }}
          />
        )}
        {r.version > 1 && r.can_edit && (
          <p className="text-xs text-muted-foreground">{tr("ws19.res.86")}</p>
        )}
      </section>
      {r.versions.length > 1 && (
        <section className="rounded-lg border p-3 text-sm" aria-label={tr("ws19.res.87")}>
          <h4 className="mb-1 font-semibold">{tr("ws19.res.87")}</h4>
          <ul className="flex flex-wrap gap-2">
            {r.versions.map((v) => (
              <li key={v.id}>
                <Button
                  size="sm"
                  variant={v.id === r.id ? "default" : "outline"}
                  onClick={() => onOpen(v.id)}
                >
                  {tr("ws19.res.88", {
                    version: String(v.version),
                    p: String(RES_STATUS[v.status]),
                  })}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <details className="rounded-lg border p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          {tr("ws19.res.89", { length: String(r.log.length) })}
        </summary>
        <ul className="mt-2 space-y-1">
          {r.log.map((g, i) => (
            <li key={i}>
              {riyadhText(g.at)} · {g.by}: {RES_LOG[g.action] ?? g.action}
              {g.note ? ` — ${g.note}` : ""}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Read-only shelf of published supervisory resources inside the existing digital library. */
export function SupervisionShelf({ org }: { org: string }) {
  const tr = useT();
  const list = useLo<Resource[]>(["res", org], "sv5_res_list", { _org: org });
  const nav = useNavigate();
  if (list.isLoading) return <LoadingState />;
  if (list.error) return <ErrorState message={arabicError(list.error)} />;
  const rows = (list.data ?? []).filter((r) => r.status === "published");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {tr("ws19.res.90", { INTERNAL_NOTE: String(INTERNAL_NOTE()) })}
      </p>
      {!rows.length ? (
        <EmptyState title={tr("ws19.res.91")} />
      ) : (
        <ResCards
          rows={rows}
          open={(id) =>
            void nav({
              to: "/app/supervision",
              search: { tab: "resources", rs: "library", id },
            })
          }
        />
      )}
    </div>
  );
}
