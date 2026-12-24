import { useState } from "react";
import { ExportButtons } from "@/components/procurement/export-buttons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import {
  BackLink,
  DateRange,
  DetailHeader,
  Field,
  FormActions,
  FormCard,
  Panel,
  SearchBox,
  Toolbar,
} from "@/components/procurement/ui";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Pill } from "@/components/admin/shared";
import { arabicError } from "@/lib/session";
import { E_STATUS, day, sar, type PcMe, type Row } from "@/components/procurement/shared";
import { useT, tr, localeOf } from "@/i18n";
import { lazyI18n } from "@/i18n/ws22";

export const N_STATUS: Record<string, string> = lazyI18n(() => ({
  draft: tr("ws22.pc.custody.108"),
  awaiting_assignment: tr("ws22.mt.shared.4"),
  in_progress: tr("ws22.pc.needs.1"),
  done: tr("ws22.pc.needs.2"),
  closed_partial: tr("ws22.pc.needs.3"),
  cancelled: tr("ws22.mt.needpanel.6"),
}));
const N_TONE: Record<string, "muted" | "warn" | "ok" | "bad"> = {
  draft: "muted",
  awaiting_assignment: "warn",
  in_progress: "warn",
  done: "ok",
  closed_partial: "warn",
  cancelled: "muted",
};
const qn = (v: unknown) =>
  new Intl.NumberFormat(localeOf(), { maximumFractionDigits: 2 }).format(Number(v ?? 0));

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(fn as never, args as never);
  if (error) throw error;
  return data as Row;
}
function useNeedInvalidate() {
  const qc = useQueryClient();
  return () => {
    for (const k of ["pc-needs", "pc-need", "pc-tasks", "pc-my-needs"])
      qc.invalidateQueries({ queryKey: [k] });
  };
}

export function NeedList({
  orgId,
  open,
  onNew,
}: {
  orgId: string;
  open: (id: string) => void;
  onNew: () => void;
}) {
  const t = useT();
  const [status, setStatus] = useState("");
  const [term, setTerm] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [branch, setBranch] = useState("");
  const q = useQuery({
    queryKey: ["pc-needs", orgId, status, term, from, to],
    queryFn: () =>
      rpc("pc_need_list", {
        _org: orgId,
        _status: status || null,
        _limit: 100,
        _offset: 0,
        _q: term || null,
        _from: from || null,
        _to: to || null,
      }),
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const all = q.data.rows as Row[];
  const branches = [...new Set(all.map((r) => r.school ?? "—"))];
  const rows = branch ? all.filter((r) => (r.school ?? "—") === branch) : all;
  const groups = [...new Set(rows.map((r) => r.school ?? "—"))].map(
    (b) => [b, rows.filter((r) => (r.school ?? "—") === b)] as const,
  );
  return (
    <div className="space-y-3">
      <Toolbar
        actions={
          <>
            <ExportButtons
              meta={{
                title: t("ws22.pc.needs.4"),
                filters: [
                  status &&
                    t("ws22.mt.requests.5", {
                      status: N_STATUS[status] ?? status,
                    }),
                  branch && t("ws22.pc.needs.5", { branch }),
                  term && t("ws22.pc.needs.6", { term }),
                  from && t("ws22.mt.requests.11", { from }),
                  to && t("ws22.mt.requests.12", { to }),
                ].filter(Boolean) as string[],
              }}
              headers={[
                t("ws22.mt.requests.20"),
                t("ws22.mt.requests.22"),
                t("ws22.pc.archive.8"),
                t("ws22.mt.requests.29"),
                t("ws22.pc.custody.84"),
                t("ws22.pc.archive.2"),
                t("ws22.pc.needs.7"),
                t("ws22.mt.requests.26"),
              ]}
              rows={() =>
                rows.map((r) => [
                  r.ref,
                  r.school ?? "—",
                  r.purpose,
                  day(r.created_at),
                  r.creator ?? "",
                  r.assigned_name ?? t("ws22.pc.needs.8"),
                  r.amount == null ? null : Number(r.amount),
                  N_STATUS[r.status] ?? r.status,
                ])
              }
            />
            {q.data.can_create && (
              <Button size="sm" onClick={onNew}>
                <Plus className="size-4" />
                {t("ws22.pc.needs.9")}
              </Button>
            )}
          </>
        }
      >
        <SearchBox placeholder={t("ws22.pc.needs.10")} value={term} onChange={setTerm} />
        <Field label={t("ws22.mt.requests.26")}>
          <select
            className={selectCls("w-44", true)}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{t("ws22.pc.custody.23")}</option>
            {Object.entries(N_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {branches.length > 1 && (
          <Field label={t("ws22.mt.requests.22")}>
            <select
              className={selectCls("w-40", true)}
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            >
              <option value="">{t("ws22.mt.requests.33")}</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </Field>
        )}
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </Toolbar>
      <p className="text-xs text-muted-foreground">{t("ws22.pc.needs.11")}</p>
      {!rows.length ? (
        <EmptyState title={t("ws22.pc.needs.12")} hint={t("ws22.pc.needs.13")} />
      ) : (
        <div className="space-y-4">
          {groups.map(([b, rs]) => (
            <Panel key={b} title={b} count={rs.length} flush>
              <ul className="divide-y">
                {rs.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => open(r.id)}
                      className="flex min-h-12 w-full flex-wrap items-center gap-3 px-4 py-2.5 text-start text-sm hover:bg-muted/40"
                    >
                      <span className="font-mono text-xs">{r.ref}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {r.purpose}
                        <span className="block text-xs font-normal text-muted-foreground">
                          {day(r.created_at)} · {r.creator ?? ""}
                          {r.assigned_name
                            ? t("ws22.pc.needs.14", {
                                assigned_name: r.assigned_name,
                              })
                            : t("ws22.pc.needs.15")}
                        </span>
                      </span>
                      <span className="tabular-nums">{r.amount == null ? "" : sar(r.amount)}</span>
                      <Pill tone={N_TONE[r.status] ?? "muted"}>
                        {N_STATUS[r.status] ?? r.status}
                      </Pill>
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

type NLine = {
  description: string;
  qty: string;
  unit_price: string;
  category_id: string;
};
export function NeedForm({
  orgId,
  me,
  initial,
  onDone,
  onCancel,
}: {
  orgId: string;
  me: PcMe;
  initial?: Row;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const meta = useQuery({
    queryKey: ["pc-needs", orgId, "meta"],
    queryFn: () =>
      rpc("pc_need_list", {
        _org: orgId,
        _status: "draft",
        _limit: 1,
        _offset: 0,
      }),
  });
  const [school, setSchool] = useState<string>(initial?.school_id ?? "");
  const [purpose, setPurpose] = useState<string>(initial?.purpose ?? "");
  const [lines, setLines] = useState<NLine[]>(
    initial?.lines?.map((l: Row) => ({
      description: l.description,
      qty: String(l.qty),
      unit_price: l.unit_price == null ? "" : String(l.unit_price),
      category_id: l.category_id ?? "",
    })) ?? [{ description: "", qty: "1", unit_price: "", category_id: "" }],
  );
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const inv = useNeedInvalidate();
  const schools = (meta.data?.schools ?? []) as { id: string; name: string }[];
  const sch = school || schools[0]?.id || "";
  const est = lines.reduce((a, l) => a + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0);
  const upd = (i: number, k: keyof NLine, v: string) =>
    setLines(lines.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  async function save() {
    setBusy(true);
    try {
      const id = await rpc("pc_need_save", {
        _org: orgId,
        _id: initial?.id ?? null,
        _rev: initial?.rev ?? 0,
        _key: initial ? null : key,
        _d: {
          school_id: sch,
          purpose,
          lines: lines.map((l) => ({
            description: l.description,
            qty: Number(l.qty),
            unit_price: l.unit_price === "" ? null : Number(l.unit_price),
            category_id: l.category_id || null,
          })),
        },
      });
      toast.success(t("ws22.pc.needs.16"));
      inv();
      onDone(id as string);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  if (meta.isLoading) return <LoadingState />;
  return (
    <FormCard
      wide
      title={initial ? t("ws22.pc.custody.42", { ref: initial.ref }) : t("ws22.pc.needs.17")}
      subtitle={t("ws22.pc.needs.18")}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!initial && (
          <div>
            <Label>{t("ws22.pc.needs.19")}</Label>
            <select className={selectCls()} value={sch} onChange={(e) => setSchool(e.target.value)}>
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={initial ? "sm:col-span-2" : ""}>
          <Label htmlFor="need-purpose">{t("ws22.pc.archive.8")}</Label>
          <Input
            id="need-purpose"
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            placeholder={t("ws22.pc.needs.20")}
          />
        </div>
      </div>
      <div className="space-y-2">
        <Label>{t("ws22.pc.needs.21")}</Label>
        {lines.map((l, i) => (
          <div
            key={i}
            className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:flex sm:flex-wrap sm:items-center sm:border-0 sm:p-0"
          >
            <Input
              aria-label={t("ws22.mt.needpanel.16", { p: i + 1 })}
              className="col-span-2 sm:min-w-40 sm:flex-1"
              placeholder={t("ws22.pc.needs.22")}
              value={l.description}
              onChange={(e) => upd(i, "description", e.target.value)}
            />
            <Input
              aria-label={t("ws22.mt.needpanel.18", { p: i + 1 })}
              className="sm:w-24"
              inputMode="decimal"
              placeholder={t("ws22.pc.expense.36")}
              value={l.qty}
              onChange={(e) => upd(i, "qty", e.target.value)}
            />
            <Input
              aria-label={t("ws22.pc.needs.23", { p: i + 1 })}
              className="sm:w-28"
              inputMode="decimal"
              placeholder={t("ws22.pc.needs.24")}
              value={l.unit_price}
              onChange={(e) => upd(i, "unit_price", e.target.value)}
            />
            {me.categories.length > 0 && (
              <select
                aria-label={t("ws22.pc.needs.25", { p: i + 1 })}
                className={selectCls("col-span-2 sm:col-span-1 sm:w-40")}
                value={l.category_id}
                onChange={(e) => upd(i, "category_id", e.target.value)}
              >
                <option value="">{t("ws22.pc.needs.26")}</option>
                {me.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {lines.length > 1 && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={t("ws22.mt.needpanel.19")}
                onClick={() => setLines(lines.filter((_, j) => j !== i))}
              >
                <Trash2 className="size-4" />
              </Button>
            )}
          </div>
        ))}
        {lines.length < 50 && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setLines([...lines, { description: "", qty: "1", unit_price: "", category_id: "" }])
            }
          >
            <Plus className="size-4" />
            {t("ws22.mt.needpanel.20")}
          </Button>
        )}
        <p className="rounded-lg bg-muted/50 p-2 text-sm">
          {t("ws22.pc.needs.27")} <b className="tabular-nums">{sar(est)}</b>{" "}
          <span className="text-xs text-muted-foreground">{t("ws22.pc.needs.28")}</span>
        </p>
      </div>
      <FormActions>
        <Button disabled={busy || !sch} onClick={() => void save()}>
          {t("ws22.mt.requests.223")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("ws22.mt.needpanel.23")}
        </Button>
      </FormActions>
    </FormCard>
  );
}

export function NeedDetail({
  id,
  me,
  back,
  edit,
  openExpense,
  newInvoice,
}: {
  id: string;
  me: PcMe;
  back: () => void;
  edit: (r: Row) => void;
  openExpense: (id: string) => void;
  newInvoice: (needId: string) => void;
}) {
  const t = useT();
  const q = useQuery({
    queryKey: ["pc-need", id],
    queryFn: () => rpc("pc_need_get", { _id: id }),
  });
  const inv = useNeedInvalidate();
  const [to, setTo] = useState("");
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const r = q.data;
  const can = r.can as {
    edit: boolean;
    approve: boolean;
    assign: boolean;
    claim: boolean;
    invoice: boolean;
    close: boolean;
    cancel: boolean;
  };
  async function act(
    action: string,
    ask: string | null,
    required: boolean,
    user: string | null = null,
  ) {
    let reason: string | null = null;
    if (ask) {
      reason = await askText(ask, { required });
      if (reason === null) return;
    }
    try {
      await rpc("pc_need_action", {
        _id: id,
        _action: action,
        _rev: r.rev,
        _reason: reason,
        _user: user,
      });
      toast.success(t("ws22.pc.needs.29"));
      inv();
    } catch (e) {
      toast.error(arabicError(e));
    }
  }
  const partial = (r.lines as Row[]).some((l) => Number(l.approved) < Number(l.qty));
  return (
    <div className="space-y-4">
      <BackLink onClick={back} label={t("ws22.pc.needs.4")} />
      <DetailHeader
        refText={r.ref}
        title={r.purpose}
        status={<Pill tone={N_TONE[r.status] ?? "muted"}>{N_STATUS[r.status] ?? r.status}</Pill>}
        facts={[
          [t("ws22.pc.needs.19"), r.school],
          [t("ws22.pc.needs.30"), r.creator],
          [t("ws22.pc.needs.31"), r.approver_name ?? "—"],
          [
            t("ws22.pc.needs.32"),
            r.assigned_name ??
              (r.status === "awaiting_assignment"
                ? r.officers_count
                  ? t("ws22.pc.needs.33")
                  : t("ws22.pc.needs.34")
                : "—"),
          ],
          [
            t("ws22.pc.needs.35"),
            <span key="e" className="tabular-nums">
              {r.amount == null ? "—" : sar(r.amount)}
            </span>,
          ],
          ...(r.close_note
            ? [[t("ws22.pc.needs.36"), r.close_note] as [string, React.ReactNode]]
            : []),
        ]}
        actions={
          <>
            {can.edit && (
              <Button size="sm" variant="outline" onClick={() => edit(r)}>
                {t("ws22.mt.requests.198")}
              </Button>
            )}
            {can.approve && (
              <Button size="sm" onClick={() => void act("approve", t("ws22.pc.needs.38"), false)}>
                {t("ws22.pc.needs.37")}
              </Button>
            )}
            {can.claim && (
              <Button size="sm" onClick={() => void act("assign", null, false, me.me)}>
                {t("ws22.mt.requests.88")}
              </Button>
            )}
            {can.invoice && (
              <Button size="sm" onClick={() => newInvoice(id)}>
                {t("ws22.pc.needs.39")}
              </Button>
            )}
            {can.close && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void act(
                    "close",
                    partial ? t("ws22.pc.needs.41") : t("ws22.pc.needs.42"),
                    partial,
                  )
                }
              >
                {t("ws22.pc.needs.40")}
              </Button>
            )}
            {can.cancel && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void act("cancel", t("ws22.pc.expense.73"), true)}
              >
                {t("ws22.mt.needpanel.23")}
              </Button>
            )}
          </>
        }
      >
        {r.status === "awaiting_assignment" && (
          <p className="rounded-lg bg-secondary/60 p-2 text-xs">
            {t("ws22.pc.needs.43")}
            {r.officers_count ? t("ws22.pc.needs.44") : t("ws22.pc.needs.45")}.
          </p>
        )}
        {can.assign && (r.officers as Row[]).length > 0 && (
          <div className="flex flex-wrap items-end gap-2 border-t pt-3">
            <div className="min-w-0 flex-1">
              <Label>{t("ws22.pc.needs.46")}</Label>
              <select className={selectCls()} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">{t("ws22.pc.expensegrid.13")}</option>
                {(r.officers as Row[]).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <Button
              size="sm"
              disabled={!to}
              onClick={() =>
                void act(
                  "assign",
                  r.assigned_to ? t("ws22.mt.requests.157") : t("ws22.pc.needs.47"),
                  !!r.assigned_to,
                  to,
                )
              }
            >
              {t("ws22.mt.requests.156")}
            </Button>
          </div>
        )}
      </DetailHeader>
      <Panel title={t("ws22.pc.needs.48")} count={(r.lines as Row[]).length} flush>
        <ul className="divide-y text-sm">
          {(r.lines as Row[]).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
              <span className="min-w-0 flex-1 font-semibold">
                {l.description}
                {l.category && (
                  <span className="ms-2 text-xs font-normal text-muted-foreground">
                    {l.category}
                  </span>
                )}
              </span>
              <span className="text-xs">{t("ws22.pc.needs.49", { qty: qn(l.qty) })}</span>
              <span className="text-xs">
                {t("ws22.pc.needs.50", { committed: qn(l.committed) })}
              </span>
              <span className="text-xs">{t("ws22.pc.needs.51", { approved: qn(l.approved) })}</span>
              <span
                className={`text-xs font-semibold ${Number(l.remaining) > 0 ? "text-primary" : "text-muted-foreground"}`}
              >
                {t("ws22.pc.needs.52", { remaining: qn(l.remaining) })}
              </span>
              <span className="text-xs tabular-nums text-muted-foreground">
                {t("ws22.pc.needs.53")} {sar(l.spent)}
                {l.unit_price != null
                  ? t("ws22.pc.needs.54", {
                      unit_price: sar(Number(l.qty) * Number(l.unit_price)),
                    })
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title={t("ws22.pc.needs.55")} count={(r.expenses as Row[]).length} flush>
        {!(r.expenses as Row[]).length ? (
          <p className="p-4 text-sm text-muted-foreground">{t("ws22.pc.needs.56")}</p>
        ) : (
          <ul className="divide-y text-sm">
            {(r.expenses as Row[]).map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => openExpense(e.id)}
                  className="flex w-full items-center gap-2 px-4 py-3 text-start hover:bg-muted/40"
                  disabled={!me.caps.view}
                >
                  <span className="font-mono text-xs">{e.ref}</span>
                  <span className="min-w-0 flex-1 truncate">{e.supplier}</span>
                  <span className="tabular-nums">{sar(e.total)}</span>
                  <Pill tone={e.status === "approved" ? "ok" : "warn"}>
                    {E_STATUS[e.status] ?? e.status}
                  </Pill>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

/** Needs assigned to me and in progress — used by the invoice form to link lines. */

/** Needs assigned to me and in progress — used by the invoice form to link lines. */
export function useMyNeeds(orgId: string) {
  return useQuery({
    queryKey: ["pc-my-needs", orgId],
    queryFn: async () => {
      const list = await rpc("pc_need_list", {
        _org: orgId,
        _status: "in_progress",
        _limit: 100,
        _offset: 0,
      });
      const mine = (list.rows as Row[]).filter((r) => r.mine);
      return Promise.all(mine.map((r) => rpc("pc_need_get", { _id: r.id })));
    },
  });
}
