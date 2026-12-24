import { loc } from "@/i18n/ws26";
import { CaseFiles } from "./case-run";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  ClipboardList,
  FolderOpen,
  Lightbulb,
  Lock,
  Pencil,
  Plus,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { ask, askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { EDU_CATEGORIES, EDU_PRIORITY, type EduRecord } from "@/components/education/model";
import { isDenied } from "./search";
import {
  REF_CONTEXT,
  REF_EVENT,
  REF_FREQUENCY,
  REF_STATUS,
  REF_TONE,
  refActions,
  type RefPlan,
} from "./model";
import { ReferralWizard } from "./referral-wizard";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/ws26";

type Row = EduRecord & { ref_no?: string; limited?: boolean };
type List = { rows: Row[]; total: number; can_create: boolean };
async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const r = await db.rpc(name, args);
  if (r.error) throw r.error;
  return r.data as T;
}
const CATS = EDU_CATEGORIES.referral;
export const RefBadge = ({ s }: { s: string }) => (
  <span
    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${REF_TONE[s] ?? "bg-muted"}`}
  >
    {REF_STATUS[s] ?? s}
  </span>
);

export function Referrals({
  school,
  counselor,
  canRefer,
  openCase,
  initialStatus,
  initialId,
  onSel,
}: {
  school: string;
  counselor: boolean;
  canRefer: boolean;
  openCase?: (id: string) => void;
  initialStatus?: string | undefined;
  initialId?: string | undefined;
  onSel?: (id: string | null) => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [status, setStatus] = useState(initialStatus ?? (counselor ? "sent" : ""));
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [own, setOwn] = useState<string | null>(initialId ?? null);
  const selected = onSel ? (initialId ?? null) : own;
  const setSelected = (id: string | null) => (onSel ? onSel(id) : setOwn(id));
  const [wizard, setWizard] = useState<"new" | Row | null>(null);
  const list = useQuery({
    queryKey: ["edu-list", school, "referral", status, q, page],
    queryFn: () =>
      rpc<List>("edu_find", {
        _school: school,
        _kind: "referral",
        _f: { q, status },
        _offset: page * 25,
        _limit: 25,
      }),
  });
  const refresh = () => {
    for (const k of ["edu-list", "edu-detail", "guidance-board"])
      void qc.invalidateQueries({ queryKey: [k] });
  };
  if (wizard)
    return (
      <ReferralWizard
        school={school}
        row={wizard === "new" ? undefined : wizard}
        close={(id) => {
          setWizard(null);
          refresh();
          if (id) setSelected(id);
        }}
      />
    );
  if (selected)
    return (
      <ReferralView
        id={selected}
        counselor={counselor}
        back={() => setSelected(null)}
        edit={(r) => setWizard(r)}
        changed={refresh}
        openCase={openCase}
      />
    );
  const tabs: [string, string][] = counselor
    ? [
        ["sent", t("ws26.guidance_referrals.389")],
        ["triage", t("ws26.guidance_model.299")],
        ["needs_info", t("ws26.guidance_model.301")],
        ["accepted", t("ws26.guidance_referrals.390")],
        ["closed", t("ws26.guidance_referrals.391")],
        ["", t("ws26.guidance_referrals.392")],
      ]
    : [
        ["", t("ws26.guidance_referrals.393")],
        ["draft", t("ws26.guidance_referrals.394")],
        ["needs_info", t("ws26.guidance_model.301")],
        ["closed", t("ws26.guidance_referrals.391")],
      ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist">
          {tabs.map(([k, l]) => (
            <button
              key={k || "all"}
              role="tab"
              aria-selected={status === k}
              onClick={() => {
                setStatus(k);
                setPage(0);
              }}
              className={`rounded-full border px-4 py-1.5 text-sm ${status === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}
            >
              {l}
            </button>
          ))}
        </div>
        {canRefer && (
          <Button onClick={() => setWizard("new")}>
            <Plus className="size-4" />
            {t("ws26.guidance_referrals.395")}
          </Button>
        )}
      </div>
      <div className="relative max-w-md">
        <Search className="absolute start-3 top-3 size-4 text-muted-foreground" />
        <Input
          aria-label={t("ws26.guidance_referrals.396")}
          className="ps-9"
          placeholder={t("ws26.guidance_referrals.397")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(0);
          }}
        />
      </div>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : !list.data?.rows.length ? (
        <EmptyState
          title={
            q || status
              ? t("ws26.guidance_referrals.398")
              : counselor
                ? t("ws26.guidance_referrals.399")
                : t("ws26.guidance_referrals.400")
          }
          hint={canRefer && !counselor ? t("ws26.guidance_referrals.401") : undefined}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {list.data.rows.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => setSelected(r.id)}
                className="w-full rounded-xl border bg-card p-4 text-start hover:border-primary/50"
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.person}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.ref_no} · {r.record_date}
                    </p>
                  </div>
                  <RefBadge s={r.status} />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {CATS[r.category] ?? r.category}
                  {counselor && r.priority !== "normal"
                    ? t("ws26.guidance_referrals.402", {
                        p0: EDU_PRIORITY[r.priority] ?? "",
                      })
                    : ""}
                  {counselor && r.owner_name
                    ? t("ws26.guidance_referrals.403", { p0: r.owner_name })
                    : ""}
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(list.data?.total ?? 0) > 25 && (
        <div className="flex items-center justify-end gap-3">
          <Button variant="outline" disabled={!page} onClick={() => setPage(page - 1)}>
            {t("ws26.guidance_referrals.404")}
          </Button>
          <span className="text-sm">
            {page + 1} / {Math.ceil((list.data?.total ?? 0) / 25)}
          </span>
          <Button
            variant="outline"
            disabled={(page + 1) * 25 >= (list.data?.total ?? 0)}
            onClick={() => setPage(page + 1)}
          >
            {t("ws26.guidance_referrals.405")}
          </Button>
        </div>
      )}
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = lz(() => ({
  triage: tr("ws26.guidance_model.313"),
  accept: tr("ws26.guidance_model.314"),
  needs_info: tr("ws26.guidance_model.315"),
  open_case: tr("ws26.guidance_referrals.406"),
  tips: tr("ws26.guidance_referrals.407"),
  close: tr("ws26.guidance_referrals.408"),
  reopen: tr("ws26.guidance_model.316"),
}));

function ReferralView({
  id,
  counselor,
  back,
  edit,
  changed,
  openCase,
}: {
  id: string;
  counselor: boolean;
  back: () => void;
  edit: (r: Row) => void;
  changed: () => void;
  openCase?: ((id: string) => void) | undefined;
}) {
  const t = useT();
  const d = useQuery({
    queryKey: ["edu-detail", id],
    queryFn: () =>
      rpc<
        Row & {
          events?: {
            action: string;
            created_at: string;
            actor_name: string;
            details: Record<string, unknown>;
          }[];
        }
      >("edu_detail", { _id: id }),
  });
  const [busy, setBusy] = useState(false);
  const [caseCat, setCaseCat] = useState("");
  if (d.isLoading) return <LoadingState />;
  if (isDenied(d.error) || (d.data && d.data.kind !== "referral"))
    return (
      <div className="space-y-3">
        <Button variant="ghost" onClick={back}>
          <ArrowRight className="size-4 ltr:rotate-180" />
          {t("ws26.guidance_referrals.409")}
        </Button>
        <EmptyState
          title={t("ws26.guidance_referrals.410")}
          hint={t("ws26.guidance_referrals.411")}
        />
      </div>
    );
  if (d.error || !d.data)
    return <ErrorState message={arabicError(d.error)} onRetry={() => d.refetch()} />;
  const r = d.data;
  const p = (r.plan ?? {}) as RefPlan;
  async function act(action: string) {
    let payload: Record<string, unknown> = {};
    if (action === "needs_info") {
      const txt = await askText(t("ws26.guidance_referrals.412"), {
        required: true,
        long: true,
      });
      if (!txt) return;
      payload = { note: txt };
    }
    if (action === "close") {
      const txt = await askText(t("ws26.guidance_referrals.413"), {
        required: true,
        long: true,
      });
      if (!txt) return;
      payload = { note: txt };
    }
    if (action === "reopen") {
      const txt = await askText(t("ws26.guidance_referrals.414"), {
        required: true,
      });
      if (!txt) return;
      payload = { note: txt };
    }
    if (action === "tips" || action === "accept") {
      const txt = await askText(
        action === "accept" ? t("ws26.guidance_referrals.415") : t("ws26.guidance_referrals.416"),
        {
          required: action === "tips",
          long: true,
          initial: p.class_tips ?? "",
        },
      );
      if (txt === null) return;
      payload = { class_tips: txt };
    }
    if (action === "open_case") {
      if (!caseCat) {
        toast.error(t("ws26.guidance_referrals.417"));
        return;
      }
      if (!(await ask(t("ws26.guidance_referrals.418")))) return;
      payload = { category: caseCat };
    }
    setBusy(true);
    try {
      const res = await rpc<{ case_id?: string }>("edu_ref_act", {
        _id: r.id,
        _rev: r.rev,
        _action: action,
        _p: payload,
      });
      toast.success(t("ws26.guidance_referrals.419"));
      changed();
      await d.refetch();
      if (action === "open_case" && res.case_id && openCase) openCase(res.case_id);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  const actions = counselor ? refActions(r.status, !!p.case_id) : [];
  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={back}>
        <ArrowRight className="size-4 ltr:rotate-180" />
        {t("ws26.guidance_referrals.409")}
      </Button>
      <header className="rounded-2xl border bg-card p-5">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">
              {r.ref_no} {t("ws26.guidance_referrals.420")} {r.record_date}
            </p>
            <h2 className="truncate text-xl font-bold">{r.person}</h2>
            <p className="text-sm text-muted-foreground">{CATS[r.category] ?? r.category}</p>
          </div>
          <RefBadge s={r.status} />
        </div>
        {!counselor && (
          <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Lock className="size-3.5" />
            {t("ws26.guidance_referrals.421")}
          </p>
        )}
      </header>
      {p.request_note && r.status === "needs_info" && (
        <p className="rounded-lg border-s-4 border-accent bg-accent/20 p-3 text-sm">
          <b>{t("ws26.guidance_referrals.422")} </b>
          {p.request_note}
        </p>
      )}
      {p.class_tips && (
        <p className="flex gap-2 rounded-lg border-s-4 border-primary bg-primary/5 p-3 text-sm">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-primary" />
          <span>
            <b>{t("ws26.guidance_referrals.423")} </b>
            {p.class_tips}
          </span>
        </p>
      )}
      {p.close_reason && r.status === "closed" && (
        <p className="rounded-lg bg-muted p-3 text-sm">
          <b>{t("ws26.guidance_referrals.424")} </b>
          {p.close_reason}
        </p>
      )}
      <section className="grid gap-4 rounded-2xl border bg-card p-5 text-sm sm:grid-cols-3">
        <div>
          <p className="text-muted-foreground">{t("ws26.guidance_referrals.425")}</p>
          <p>{p.observed_on ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">{t("ws26.guidance_referrals.426")}</p>
          <p>{REF_CONTEXT[p.context ?? ""] ?? "—"}</p>
        </div>
        <div>
          <p className="text-muted-foreground">{t("ws26.guidance_referrals.427")}</p>
          <p>{REF_FREQUENCY[p.frequency ?? ""] ?? "—"}</p>
        </div>
        <div className="sm:col-span-3">
          <p className="text-muted-foreground">{t("ws26.guidance_referrals.428")}</p>
          <p className="whitespace-pre-wrap">{r.description || "—"}</p>
        </div>
        <div className="sm:col-span-3">
          <p className="text-muted-foreground">{t("ws26.guidance_referrals.429")}</p>
          <p className="whitespace-pre-wrap">{p.prior_support || "—"}</p>
        </div>
      </section>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h3 className="font-semibold">{t("ws26.guidance_referrals.430")}</h3>
        {!counselor && ["draft", "sent", "needs_info"].includes(r.status) && (
          <p className="text-xs text-muted-foreground">{t("ws26.guidance_referrals.431")}</p>
        )}
        <CaseFiles
          r={r as Parameters<typeof CaseFiles>[0]["r"]}
          canAdd={!counselor && ["draft", "sent", "needs_info"].includes(r.status)}
          sessions={false}
          refresh={async () => {
            await d.refetch();
          }}
        />
      </section>
      {r.can_edit && (
        <Button onClick={() => edit(r)}>
          <Pencil className="size-4" />
          {r.status === "needs_info"
            ? t("ws26.guidance_referrals.432")
            : t("ws26.guidance_referrals.433")}
        </Button>
      )}
      {counselor && (
        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <h3 className="flex items-center gap-2 font-semibold">
            <ClipboardList className="size-4" />
            {t("ws26.guidance_referrals.434")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("ws26.guidance_referrals.435")}</p>
          {p.case_id && (
            <Button variant="outline" onClick={() => openCase?.(p.case_id!)}>
              <FolderOpen className="size-4" />
              {t("ws26.guidance_referrals.436")}
            </Button>
          )}
          {actions.includes("open_case") && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label={t("ws26.guidance_referrals.437")}
                className={selectCls("w-56")}
                value={caseCat}
                onChange={(e) => setCaseCat(e.target.value)}
              >
                <option value="">{t("ws26.guidance_referrals.438")}</option>
                {Object.entries(EDU_CATEGORIES.case).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
              <Button variant="outline" disabled={busy} onClick={() => void act("open_case")}>
                <FolderOpen className="size-4" />
                {t("ws26.guidance_referrals.406")}
              </Button>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {actions
              .filter((a) => a !== "open_case")
              .map((a) => (
                <Button
                  key={a}
                  variant={a === "close" ? "outline" : a === "accept" ? "default" : "secondary"}
                  disabled={busy}
                  onClick={() => void act(a)}
                >
                  {ACTION_LABEL[a]}
                </Button>
              ))}
          </div>
        </section>
      )}
      <section className="rounded-2xl border bg-card p-5">
        <h3 className="mb-3 font-semibold">{t("ws26.guidance_referrals.439")}</h3>
        <ol className="space-y-2 border-s ps-4 text-sm">
          {(r.events ?? []).map((e, i) => (
            <li key={i}>
              <p>
                {REF_EVENT[e.action] ?? e.action}
                {typeof e.details?.["status"] === "string"
                  ? ` ← ${REF_STATUS[e.details["status"] as string] ?? ""}`
                  : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {e.actor_name} ·{" "}
                {new Date(e.created_at).toLocaleString(loc(), {
                  timeZone: "Asia/Riyadh",
                })}
              </p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
