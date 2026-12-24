import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Archive,
  ArrowRight,
  CopyPlus,
  ExternalLink,
  FilePlus2,
  GitCompare,
  Search,
  Send,
  Undo2,
  Upload,
} from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { Filler } from "./filler";
import { FormEditor } from "./form-editor";
import { FormAvailability } from "./form-availability";
import { formPrintHtml } from "./form-print";
import { PrintPreview, StepFiller } from "./form-ui";
import {
  APPROVAL,
  canUse,
  diffSpecs,
  DOMAINS,
  filterCards,
  formCards,
  formDomain,
  formPurpose,
  PURPOSES,
  type FormFilter,
} from "./forms-model";
import {
  FORM_STATUS,
  missingFields,
  riyadhText,
  type SvForm,
  type SvMe,
  type SvSearch,
  type SvSource,
} from "./model";
import { useT, tr } from "@/i18n";
import { lc } from "@/i18n/ws19-locale";
import { lz } from "@/i18n/lazy";

const ROLE_ROWS: [string, string][] = lz(() => [
  ["create", tr("ws19.forms.1")],
  ["edit", tr("ws19.forms.2")],
  ["review", tr("ws19.forms.3")],
  ["approve", tr("ws19.forms.4")],
  ["view", tr("ws19.forms.5")],
  ["export", tr("ws19.forms.6")],
]);
const REF_KIND: Record<string, string> = lz(() => ({
  saudi: tr("ws19.forms.7"),
  intl: tr("ws19.forms.8"),
  internal: tr("ws19.forms.9"),
}));
const day = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat(lc("ar-SA-u-ca-gregory-nu-latn"), {
        timeZone: "Asia/Riyadh",
        dateStyle: "medium",
      }).format(new Date(iso))
    : "—";
const srcLine = (s: SvSource) =>
  s.type === "official"
    ? tr("ws19.forms.10", { title: String(s.title), issuer: String(s.issuer) })
    : s.refs?.length
      ? tr("ws19.forms.11")
      : tr("ws19.forms.12");
type Go = (s: SvSearch, replace?: boolean) => void;

export function FormLibrary({ org, me, go }: { org: string; me: SvMe; go: Go }) {
  const tr = useT();
  const q = useQuery({
    queryKey: ["sv-forms", org],
    queryFn: async () => {
      const r = await db.rpc("sv_form_list", { _org: org });
      if (r.error) throw r.error;
      return r.data as SvForm[];
    },
  });
  const [open, setOpen] = useState<string | null>(null);
  const [flt, setFlt] = useState<FormFilter>({
    q: "",
    domain: "",
    purpose: "",
    approval: "",
  });
  const cards = useMemo(() => formCards(q.data ?? []), [q.data]);
  const shownCards = filterCards(cards, flt);
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const sel = (q.data ?? []).find((f) => f.id === open);
  if (sel)
    return (
      <FormDetail
        f={sel}
        all={q.data ?? []}
        me={me}
        org={org}
        go={go}
        onBack={() => setOpen(null)}
        onOpen={setOpen}
        refresh={() => q.refetch()}
      />
    );
  if (!cards.length) return <EmptyState title={tr("ws19.forms.13")} />;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{tr("ws19.forms.14")}</p>
      <div className="grid gap-2 rounded-2xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="relative block">
          <span className="sr-only">{tr("ws19.forms.15")}</span>
          <Search className="pointer-events-none absolute start-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label={tr("ws19.forms.16")}
            className="ps-8"
            placeholder={tr("ws19.forms.17")}
            value={flt.q}
            onChange={(e) => setFlt({ ...flt, q: e.target.value })}
          />
        </label>
        <select
          aria-label={tr("ws19.forms.18")}
          className={selectCls("w-full")}
          value={flt.domain}
          onChange={(e) => setFlt({ ...flt, domain: e.target.value })}
        >
          <option value="">{tr("ws19.forms.19")}</option>
          {Object.entries(DOMAINS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("ws19.forms.20")}
          className={selectCls("w-full")}
          value={flt.purpose}
          onChange={(e) => setFlt({ ...flt, purpose: e.target.value })}
        >
          <option value="">{tr("ws19.forms.21")}</option>
          {PURPOSES.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          aria-label={tr("ws19.forms.22")}
          className={selectCls("w-full")}
          value={flt.approval}
          onChange={(e) => setFlt({ ...flt, approval: e.target.value })}
        >
          <option value="">{tr("ws19.forms.23")}</option>
          {Object.entries(APPROVAL).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {tr("ws19.forms.24", {
          length: String(shownCards.length),
          length2: String(cards.length),
        })}
      </p>
      {!shownCards.length ? (
        <EmptyState title={tr("ws19.forms.25")} hint={tr("ws19.forms.26")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {shownCards.map((c) => {
            const f = c.main;
            return (
              <li key={c.key} className="flex flex-col rounded-2xl border bg-card p-4">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold">{f.title}</h3>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {DOMAINS[formDomain(f.kind)]} · {formPurpose(f.kind)}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 flex-1 text-sm text-muted-foreground">
                  {f.purpose}
                </p>
                <dl className="mt-3 space-y-0.5 text-xs">
                  <div className="flex gap-1">
                    <dt className="text-muted-foreground">{tr("ws19.forms.27")}</dt>
                    <dd
                      className={
                        c.approval === "adopted" || c.approval === "branch"
                          ? "font-semibold text-primary"
                          : "font-semibold"
                      }
                    >
                      {APPROVAL[c.approval]}
                      {f.school ? ` (${f.school})` : ""}
                      {c.pending.length
                        ? ` · ${c.pending.map((p) => tr("ws19.forms.28", { version: String(p.version), p: String(FORM_STATUS[p.status]) })).join(tr("ws19.forms.29"))}`
                        : ""}
                    </dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-muted-foreground">{tr("ws19.forms.30")}</dt>
                    <dd>{srcLine(f.source)}</dd>
                  </div>
                  <div className="flex gap-1">
                    <dt className="text-muted-foreground">{tr("ws19.forms.31")}</dt>
                    <dd>
                      {tr("ws19.forms.99", {
                        version: String(f.version),
                        p: String(day(f.adopted_at ?? f.published_at ?? null)),
                        p2: String(
                          c.newerTemplate
                            ? tr("ws19.forms.33", {
                                version: String(c.newerTemplate.version),
                              })
                            : "",
                        ),
                      })}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setOpen(f.id)}>
                    {tr("ws19.forms.34")}
                  </Button>
                  {canUse(f) && (
                    <Button size="sm" onClick={() => go({ tab: "records", use: f.key })}>
                      <FilePlus2 className="size-4" />
                      {tr("ws19.forms.35")}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type Tab = "preview" | "print" | "versions" | "source" | "edit";
function FormDetail({
  f,
  all,
  me,
  org,
  go,
  onBack,
  onOpen,
  refresh,
}: {
  f: SvForm;
  all: SvForm[];
  me: SvMe;
  org: string;
  go: Go;
  onBack: () => void;
  onOpen: (id: string) => void;
  refresh: () => void;
}) {
  const tr = useT();
  const [tab, setTab] = useState<Tab>(f.can_edit ? "edit" : "preview");
  const [preview, setPreview] = useState<Record<string, unknown>>({});
  const [busy, setBusy] = useState(false);
  const versions = all
    .filter((x) => x.key === f.key)
    .sort((a, b) => (a.org_id ? 1 : 0) - (b.org_id ? 1 : 0) || b.version - a.version);
  const card = formCards(all).find((c) => c.key === f.key);
  const principalOf = me.schools.filter((s) => s.principal);
  async function run(p: PromiseLike<{ error: unknown; data?: unknown }>, msg: string) {
    setBusy(true);
    try {
      const r = await p;
      if (r.error) throw r.error;
      toast.success(msg);
      refresh();
      return r.data;
    } catch (e) {
      toast.error(arabicError(e));
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  async function draftFrom(from: string, school: string | null, msg: string) {
    const id = await run(db.rpc("sv_form_draft", { _org: org, _from: from, _school: school }), msg);
    if (typeof id === "string") onOpen(id);
  }
  const tabs: [Tab, string, boolean][] = [
    ["edit", tr("ws19.forms.36"), f.can_edit],
    ["preview", tr("ws19.forms.37"), true],
    ["print", tr("ws19.forms.38"), true],
    ["versions", tr("ws19.forms.39", { length: String(versions.length) }), true],
    ["source", tr("ws19.forms.40"), true],
  ];
  const html = useMemo(
    () =>
      formPrintHtml(
        f.spec,
        {},
        {
          title: f.title,
          version: f.version,
          branch: f.school ?? "—",
          blank: true,
          source: srcLine(f.source),
        },
      ),
    [f],
  );
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowRight className="size-4" />
        {tr("ws19.forms.41")}
      </Button>
      <header className="rounded-2xl border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-lg font-bold">{f.title}</h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
            {tr("ws19.forms.100", {
              version: String(f.version),
              p: String(f.is_template ? tr("ws19.forms.43") : FORM_STATUS[f.status]),
            })}
          </span>
          {f.school && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
              {tr("ws19.forms.44", { school: String(f.school) })}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm">{f.purpose}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          <b>{tr("ws19.forms.30")}</b> {srcLine(f.source)} · <b>{tr("ws19.forms.27")}</b>{" "}
          {f.is_template
            ? tr("ws19.forms.45")
            : f.status === "published"
              ? f.adopter
                ? tr("ws19.forms.46", {
                    adopter: String(f.adopter),
                    p: String(riyadhText(f.adopted_at ?? null)),
                  })
                : f.publisher
                  ? tr("ws19.forms.47", {
                      publisher: String(f.publisher),
                      p: String(riyadhText(f.published_at)),
                    })
                  : tr("ws19.forms.48")
              : FORM_STATUS[f.status]}
        </p>
        {f.return_reason && f.status === "draft" && (
          <p className="mt-2 rounded bg-destructive/10 p-2 text-sm text-destructive">
            {tr("ws19.forms.49", { return_reason: String(f.return_reason) })}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {canUse(f) && (
            <Button size="sm" onClick={() => go({ tab: "records", use: f.key })}>
              <FilePlus2 className="size-4" />
              {tr("ws19.forms.35")}
            </Button>
          )}
          {f.can_adopt && (
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (await ask(tr("ws19.forms.51"))) {
                  const id = await run(
                    db.rpc("sv_form_adopt", { _org: org, _template: f.id }),
                    tr("ws19.forms.52"),
                  );
                  if (typeof id === "string") onOpen(id);
                }
              }}
            >
              <Upload className="size-4" />
              {tr("ws19.forms.50")}
            </Button>
          )}
          {f.is_template && !f.can_adopt && me.forms_admin && card?.newerTemplate?.id === f.id && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => draftFrom(f.id, null, tr("ws19.forms.54"))}
            >
              <CopyPlus className="size-4" />
              {tr("ws19.forms.53")}
            </Button>
          )}
          {f.status === "published" && me.forms_admin && !f.school_id && !f.is_template && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => draftFrom(f.id, null, tr("ws19.forms.56"))}
            >
              <CopyPlus className="size-4" />
              {tr("ws19.forms.55")}
            </Button>
          )}
          {f.status === "published" &&
            !f.is_template &&
            principalOf.map((s) => (
              <Button
                key={s.id}
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => draftFrom(f.id, s.id, tr("ws19.forms.58"))}
              >
                <CopyPlus className="size-4" />
                {tr("ws19.forms.57", { name: String(s.name) })}
              </Button>
            ))}
          {f.can_edit && (
            <Button
              size="sm"
              disabled={busy}
              onClick={async () => {
                if (await ask(tr("ws19.forms.60")))
                  run(
                    db.rpc("sv_form_act", {
                      _id: f.id,
                      _rev: f.rev,
                      _action: "review",
                      _reason: null,
                    }),
                    tr("ws19.forms.61"),
                  );
              }}
            >
              <Send className="size-4" />
              {tr("ws19.forms.59")}
            </Button>
          )}
          {f.can_publish && (
            <>
              <Button
                size="sm"
                disabled={busy}
                onClick={async () => {
                  if (await ask(tr("ws19.forms.62")))
                    run(
                      db.rpc("sv_form_act", {
                        _id: f.id,
                        _rev: f.rev,
                        _action: "publish",
                        _reason: null,
                      }),
                      tr("ws19.forms.63"),
                    );
                }}
              >
                <Upload className="size-4" />
                {tr("ws19.forms.50")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={async () => {
                  const t = await askText(tr("ws19.forms.65"), {
                    required: true,
                  });
                  if (t)
                    run(
                      db.rpc("sv_form_act", {
                        _id: f.id,
                        _rev: f.rev,
                        _action: "return",
                        _reason: t,
                      }),
                      tr("ws19.forms.66"),
                    );
                }}
              >
                <Undo2 className="size-4" />
                {tr("ws19.forms.64")}
              </Button>
            </>
          )}
          {f.status === "review" && !f.can_publish && me.forms_admin && (
            <span className="text-xs text-muted-foreground">{tr("ws19.forms.67")}</span>
          )}
          {f.status === "published" && me.forms_admin && f.org_id && (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                if (await ask(tr("ws19.forms.69"), { destructive: true }))
                  run(
                    db.rpc("sv_form_act", {
                      _id: f.id,
                      _rev: f.rev,
                      _action: "archive",
                      _reason: null,
                    }),
                    tr("ws19.forms.70"),
                  );
              }}
            >
              <Archive className="size-4" />
              {tr("ws19.forms.68")}
            </Button>
          )}
        </div>
      </header>
      {me.forms_admin && f.org_id && f.status === "published" && (
        <FormAvailability f={f} me={me} onSaved={refresh} />
      )}
      <nav
        aria-label={tr("ws19.forms.71")}
        className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1 [scrollbar-width:none]"
      >
        {tabs
          .filter((t) => t[2])
          .map(([id, l]) => (
            <button
              key={id}
              type="button"
              aria-current={tab === id ? "page" : undefined}
              onClick={() => setTab(id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm ${tab === id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {l}
            </button>
          ))}
      </nav>
      {tab === "edit" && f.can_edit && (
        <FormEditor key={`${f.id}-${f.rev}`} f={f} branch={!!f.school_id} onSaved={refresh} />
      )}
      {tab === "preview" && (
        <section aria-label={tr("ws19.forms.37")}>
          <p className="mb-2 text-xs text-muted-foreground">{tr("ws19.forms.72")}</p>
          {f.spec.embedded ? (
            <p className="rounded-xl border bg-card p-4 text-sm">{tr("ws19.forms.73")}</p>
          ) : (
            <>
              <StepFiller
                spec={f.spec}
                data={preview}
                onChange={setPreview}
                missing={missingFields(f.spec, preview)}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                {tr("ws19.forms.101", {
                  p: String(
                    missingFields(f.spec, preview).join(tr("ws19.forms.29")) || tr("ws19.forms.75"),
                  ),
                })}
              </p>
            </>
          )}
        </section>
      )}
      {tab === "print" && <PrintPreview html={html} title={f.title} />}
      {tab === "versions" && <Versions f={f} versions={versions} onOpen={onOpen} />}
      {tab === "source" && <SourcePanel f={f} />}
    </div>
  );
}

function Versions({
  f,
  versions,
  onOpen,
}: {
  f: SvForm;
  versions: SvForm[];
  onOpen: (id: string) => void;
}) {
  const tr = useT();
  const others = versions.filter((v) => v.id !== f.id);
  const def =
    others.find((v) => v.id === f.based_on) ??
    others.find((v) => v.status === "published") ??
    others[0];
  const [cmp, setCmp] = useState(def?.id ?? "");
  const other = versions.find((v) => v.id === cmp);
  const [older, newer] = other
    ? other.version <= f.version && (other.org_id || !f.org_id)
      ? [other, f]
      : [f, other]
    : [f, f];
  const changes = other ? diffSpecs(older.spec, newer.spec) : [];
  const name = (v: SvForm) =>
    tr("ws19.forms.76", {
      p: String(
        v.is_template
          ? tr("ws19.forms.102")
          : v.school
            ? tr("ws19.forms.103", { school: String(v.school) })
            : tr("ws19.forms.104"),
      ),
      version: String(v.version),
      p2: String(
        v.is_template && v.status === "published" ? tr("ws19.forms.105") : FORM_STATUS[v.status],
      ),
    });
  return (
    <section aria-label={tr("ws19.forms.77")} className="space-y-3">
      <ul className="grid gap-2 sm:grid-cols-2">
        {versions.map((v) => (
          <li key={v.id}>
            <button
              type="button"
              onClick={() => onOpen(v.id)}
              className={`w-full rounded-xl border p-3 text-start text-sm ${v.id === f.id ? "border-primary bg-primary/5 font-semibold" : "bg-card hover:bg-muted"}`}
            >
              {name(v)}
              <span className="block text-xs font-normal text-muted-foreground">
                {day(v.adopted_at ?? v.published_at ?? null)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {others.length > 0 && (
        <div className="rounded-2xl border bg-card p-4">
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <GitCompare className="size-4" />
            {tr("ws19.forms.78", { p: String(name(f)) })}
            <select
              aria-label={tr("ws19.forms.79")}
              className={selectCls()}
              value={cmp}
              onChange={(e) => setCmp(e.target.value)}
            >
              {others.map((v) => (
                <option key={v.id} value={v.id}>
                  {name(v)}
                </option>
              ))}
            </select>
          </label>
          {other && (
            <p className="mt-2 text-xs text-muted-foreground">
              {tr("ws19.forms.80", {
                p: String(name(older)),
                p2: String(name(newer)),
              })}
            </p>
          )}
          {other &&
            (changes.length ? (
              <ul className="mt-3 divide-y rounded-xl border text-sm">
                {changes.map((c, i) => (
                  <li key={i} className="flex flex-wrap gap-2 p-2">
                    <span
                      className={`rounded px-1.5 text-xs font-semibold ${c.kind === "added" ? "bg-success/15 text-success" : c.kind === "removed" ? "bg-destructive/10 text-destructive" : "bg-muted"}`}
                    >
                      {c.kind === "added"
                        ? tr("ws19.forms.81")
                        : c.kind === "removed"
                          ? tr("ws19.forms.82")
                          : tr("ws19.forms.83")}
                    </span>
                    <span className="font-medium">{c.where}</span>
                    <span className="text-muted-foreground">{c.detail}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm">{tr("ws19.forms.84")}</p>
            ))}
        </div>
      )}
    </section>
  );
}

function SourcePanel({ f }: { f: SvForm }) {
  const tr = useT();
  const s = f.source;
  return (
    <section
      aria-label={tr("ws19.forms.40")}
      className="space-y-3 rounded-2xl border bg-card p-4 text-sm"
    >
      {s.type === "official" ? (
        <p>
          <b>{tr("ws19.forms.86")}</b>{" "}
          {tr("ws19.forms.85", {
            title: String(s.title),
            issuer: String(s.issuer),
            version: String(s.version),
            checked_on: String(s.checked_on),
            limits: String(s.limits),
          })}
          {s.url && (
            <>
              {" "}
              ·{" "}
              <a
                className="inline-flex items-center gap-1 text-primary underline"
                href={s.url}
                target="_blank"
                rel="noreferrer"
              >
                {tr("ws19.forms.87")}
                <ExternalLink className="size-3" />
              </a>
            </>
          )}
        </p>
      ) : (
        <p>
          <b>{s.note ?? tr("ws19.forms.88")}</b>
        </p>
      )}
      {!!s.refs?.length && (
        <ul className="space-y-2">
          {s.refs.map((r, i) => (
            <li key={i} className="rounded-xl border p-3">
              <span className="rounded bg-muted px-1.5 text-xs">{REF_KIND[r.kind] ?? r.kind}</span>{" "}
              <b>{r.title}</b>{" "}
              {tr("ws19.forms.89", {
                issuer: String(r.issuer),
                version: String(r.version),
                checked_on: String(r.checked_on),
              })}
              <p className="mt-1">{tr("ws19.forms.90", { use: String(r.use) })}</p>
              <p className="text-xs text-muted-foreground">
                {tr("ws19.forms.91", { limits: String(r.limits) })}
              </p>
              {r.url && (
                <a
                  className="inline-flex items-center gap-1 text-xs text-primary underline"
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {tr("ws19.forms.92")}
                  <ExternalLink className="size-3" />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">{tr("ws19.forms.93")}</p>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
        {ROLE_ROWS.filter(([k]) => f.roles[k]).map(([k, l]) => (
          <div key={k} className="flex gap-2">
            <dt className="text-muted-foreground">{l}:</dt>
            <dd>{f.roles[k]}</dd>
          </div>
        ))}
      </dl>
      <p>
        <b>{tr("ws19.forms.94")}</b> {f.acceptance}
      </p>
      <p>
        <b>{tr("ws19.forms.95")}</b> {f.outputs}
      </p>
      {f.spec.autofill && (
        <p className="text-xs text-muted-foreground">
          {tr("ws19.forms.106", {
            p: String(f.spec.autofill.join(tr("ws19.forms.29"))),
          })}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {tr("ws19.forms.97", { creator: String(f.creator) })}
      </p>
      <details>
        <summary className="cursor-pointer text-xs">{tr("ws19.forms.98")}</summary>
        <div className="mt-2">
          <Filler spec={f.spec} data={{}} readOnly />
        </div>
      </details>
    </section>
  );
}
