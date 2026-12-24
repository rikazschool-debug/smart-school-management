import { Fragment, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RecordResponsible } from "@/components/school-responsibilities";
import { toast } from "sonner";
import {
  AlertTriangle,
  Bus,
  CalendarClock,
  CheckCircle2,
  MessageSquare,
  Plus,
  Wrench,
} from "lucide-react";
import { db } from "@/components/crud-page";
import type { Row } from "@/components/procurement/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { FileList, Uploader } from "@/components/homework/files";
import { ExportButtons } from "@/components/procurement/export-buttons";
import {
  ActionBox,
  BackLink,
  DateRange,
  DetailHeader,
  Field,
  FormActions,
  FormCard,
  Pager,
  Panel,
  SearchBox,
  TableCard,
  TabIntro,
  TD,
  TH,
  THEAD,
  Toolbar,
  TRC,
} from "@/components/procurement/ui";
import { arabicError } from "@/lib/session";
import { NeedPanel } from "./need-panel";
import {
  BUS_STATUS,
  EVENT,
  KIND_LABEL,
  PLACE_TYPES,
  PRIORITY,
  placeLabel,
  STATUS,
  STATUS_TONE,
  dd,
  dt,
  type Kind,
  type MtMe,
} from "./shared";
import { useT, tr, localeOf, getLang } from "@/i18n";
import { lazyI18n, arrow } from "@/i18n/ws22";

const PAGE = 25;
const sel = selectCls("w-full", true);

export function StatusPill({ s }: { s: string }) {
  return (
    <span
      className={
        "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium " +
        (STATUS_TONE[s] ?? "bg-secondary text-secondary-foreground")
      }
    >
      {STATUS[s] ?? s}
    </span>
  );
}
function PriorityTag({ p }: { p: string }) {
  if (p !== "urgent" && p !== "high")
    return <span className="text-xs text-muted-foreground">{PRIORITY[p]}</span>;
  return (
    <span
      className={
        "inline-flex items-center gap-1 text-xs font-semibold " +
        (p === "urgent" ? "text-destructive" : "text-warning-foreground")
      }
    >
      <AlertTriangle className="size-3.5" />
      {PRIORITY[p]}
    </span>
  );
}

async function run<T>(p: PromiseLike<{ data: T; error: unknown }>, ok?: string): Promise<T | null> {
  const { data, error } = await p;
  if (error) {
    toast.error(arabicError(error));
    return null;
  }
  if (ok) toast.success(ok);
  return data;
}

// ---------------- list ----------------
/** Request log views: new arrivals vs completed, each shown grouped per branch so branches never mix. */

// ---------------- list ----------------
/** Request log views: new arrivals vs completed, each shown grouped per branch so branches never mix. */
const FOLLOW_LOGS: [string, string, string][] = lazyI18n(() => [
  [
    "current",
    tr("ws22.mt.opshome.1"),
    "new,awaiting_assign,assigned,in_progress,scheduled,clarify,waiting_parts,returned,awaiting_approval",
  ],
  ["review", tr("ws22.mt.opshome.2"), "awaiting_approval"],
  ["past", tr("ws22.mt.opshome.3"), "closed,cancelled"],
]);
const MGR_LOGS: [string, string, string][] = lazyI18n(() => [
  ["", tr("ws22.mt.requests.1"), ""],
  ["new", tr("ws22.mt.requests.2"), "new,awaiting_assign,assigned"],
  ["work", tr("ws22.mt.opshome.5"), "in_progress,scheduled,clarify,waiting_parts,returned"],
  ["review", tr("ws22.mt.opshome.6"), "awaiting_approval"],
  ["done", tr("ws22.mt.requests.3"), "closed"],
]);
const byBranch = (rows: Row[]) =>
  [...rows].sort((a, b) =>
    String(a.school).localeCompare(String(b.school), getLang() === "ar" ? "ar" : "en-GB"),
  );
export function RequestList({
  orgId,
  orgName,
  kind,
  me,
  open,
  onNew,
  preset,
}: {
  orgId: string;
  orgName: string;
  kind: Kind;
  me: MtMe;
  open: (id: string) => void;
  onNew?: (() => void) | undefined;
  preset?: Record<string, string> | undefined;
}) {
  const t = useT();
  const followOnly = !me.owner && !me.caps![kind].execute.length;
  const LOGS = followOnly ? FOLLOW_LOGS : MGR_LOGS;
  const [q, setQ] = useState("");
  const presetLog = LOGS.find((l) => l[2] && l[2] === preset?.["status"])?.[0];
  const [status, setStatus] = useState(presetLog ? "" : (preset?.["status"] ?? ""));
  const [priority, setPriority] = useState("");
  const [school, setSchool] = useState("");
  const [mine, setMine] = useState(preset?.["mine"] ?? "");
  const [overdue, setOverdue] = useState(preset?.["overdue"] === "1");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const [log, setLog] = useState(presetLog ?? (followOnly ? "current" : ""));
  const f = {
    kind,
    q,
    status: status || (LOGS.find((l) => l[0] === log)?.[2] ?? ""),
    priority,
    school,
    mine,
    overdue,
    from,
    to,
  };
  const list = useQuery({
    queryKey: ["mt-list", orgId, f, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_list", {
        _org: orgId,
        _f: { ...f, limit: PAGE, offset: page * PAGE },
      });
      if (error) throw error;
      return data as { rows: Row[]; total: number };
    },
  });
  const schools = [
    ...new Map(
      Object.values(me.caps?.[kind] ?? {})
        .flat()
        .map((s) => [s.id, s]),
    ).values(),
  ];
  const filters = [
    log &&
      t("ws22.mt.requests.4", {
        log: LOGS.find((l) => l[0] === log)?.[1] ?? "",
      }),
    status && t("ws22.mt.requests.5", { status: STATUS[status] ?? "" }),
    priority && t("ws22.mt.requests.6", { priority: PRIORITY[priority] ?? "" }),
    school &&
      t("ws22.mt.requests.7", {
        name: schools.find((s) => s.id === school)?.name ?? "",
      }),
    mine && (mine === "assigned" ? t("ws22.mt.requests.8") : t("ws22.mt.requests.9")),
    overdue && t("ws22.mt.requests.10"),
    from && t("ws22.mt.requests.11", { from }),
    to && t("ws22.mt.requests.12", { to }),
    q && t("ws22.mt.requests.13", { p: q }),
  ].filter(Boolean) as string[];
  async function allRows() {
    const { data, error } = await db.rpc("mt_list", {
      _org: orgId,
      _f: { ...f, limit: 500, offset: 0 },
    });
    if (error) {
      toast.error(arabicError(error));
      return [];
    }
    return data.rows as Row[];
  }
  const [exp, setExp] = useState<Row[] | null>(null);
  const reset = (fn: () => void) => {
    fn();
    setPage(0);
  };
  return (
    <div className="space-y-4">
      <TabIntro
        icon={kind === "school" ? Wrench : Bus}
        title={KIND_LABEL[kind]}
        desc={kind === "school" ? t("ws22.mt.requests.14") : t("ws22.mt.requests.15")}
        actions={
          onNew && (
            <Button onClick={onNew}>
              <Plus className="size-4" />
              {t("ws22.mt.requests.16")}
            </Button>
          )
        }
      />
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("ws22.mt.requests.17")}>
        {LOGS.map(([k, label]) => (
          <Button
            key={k}
            size="sm"
            role="tab"
            aria-selected={log === k}
            variant={log === k ? "default" : "outline"}
            onClick={() =>
              reset(() => {
                setLog(k);
                setStatus("");
              })
            }
          >
            {label}
          </Button>
        ))}
      </div>
      <Toolbar
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={async () => setExp(await allRows())}>
              {t("ws22.mt.requests.18")}
            </Button>
            {exp && (
              <ExportButtons
                meta={{
                  title: t("ws22.mt.requests.19", { kind: KIND_LABEL[kind] }),
                  school: orgName,
                  filters,
                }}
                headers={[
                  t("ws22.mt.requests.20"),
                  t("ws22.mt.requests.21"),
                  t("ws22.mt.requests.22"),
                  t("ws22.mt.requests.23"),
                  t("ws22.mt.requests.24"),
                  t("ws22.mt.requests.25"),
                  t("ws22.mt.requests.26"),
                  t("ws22.mt.requests.27"),
                  t("ws22.mt.requests.28"),
                  t("ws22.mt.requests.29"),
                  t("ws22.mt.requests.30"),
                ]}
                rows={() =>
                  exp.map((r) => [
                    r.ref,
                    r.title,
                    r.school,
                    r.category,
                    r.place,
                    PRIORITY[r.priority] ?? "",
                    STATUS[r.status] ?? "",
                    r.assignee ?? "—",
                    r.requester,
                    dd(r.created_at),
                    r.progress,
                  ])
                }
              />
            )}
          </>
        }
      >
        <SearchBox
          value={q}
          onChange={(v) => reset(() => setQ(v))}
          placeholder={t("ws22.mt.requests.31")}
        />
        <Field label={t("ws22.mt.requests.26")}>
          <select
            className={selectCls("w-48", true)}
            value={status}
            onChange={(e) => reset(() => setStatus(e.target.value))}
          >
            <option value="">{t("ws22.mt.requests.32")}</option>
            {Object.entries(STATUS)
              .filter(([k]) => k !== "new")
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </Field>
        {!followOnly && (
          <>
            <Field label={t("ws22.mt.requests.25")}>
              <select
                className={selectCls("w-28", true)}
                value={priority}
                onChange={(e) => reset(() => setPriority(e.target.value))}
              >
                <option value="">{t("ws22.mt.requests.32")}</option>
                {Object.entries(PRIORITY).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
            {schools.length > 1 && (
              <Field label={t("ws22.mt.requests.22")}>
                <select
                  className={selectCls("w-36", true)}
                  value={school}
                  onChange={(e) => reset(() => setSchool(e.target.value))}
                >
                  <option value="">{t("ws22.mt.requests.33")}</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t("ws22.mt.requests.34")}>
              <select
                className={selectCls("w-32", true)}
                value={mine}
                onChange={(e) => reset(() => setMine(e.target.value))}
              >
                <option value="">{t("ws22.mt.requests.32")}</option>
                <option value="assigned">{t("ws22.mt.requests.8")}</option>
                <option value="requested">{t("ws22.mt.requests.9")}</option>
              </select>
            </Field>
            <label className="flex h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={overdue}
                onChange={(e) => reset(() => setOverdue(e.target.checked))}
              />
              {t("ws22.mt.requests.35")}
            </label>
          </>
        )}
        <DateRange
          from={from}
          to={to}
          setFrom={(v) => reset(() => setFrom(v))}
          setTo={(v) => reset(() => setTo(v))}
        />
      </Toolbar>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.rows.length ? (
        <EmptyState
          title={t("ws22.mt.requests.36")}
          hint={filters.length ? t("ws22.mt.requests.37") : t("ws22.mt.requests.38")}
        />
      ) : (
        <>
          <TableCard caption={<span>{t("ws22.mt.requests.39", { total: list.data.total })}</span>}>
            <table className="w-full text-sm">
              <thead className={THEAD}>
                <tr>
                  <th className={TH}>{t("ws22.mt.requests.20")}</th>
                  <th className={TH}>{t("ws22.mt.requests.21")}</th>
                  <th className={TH}>{t("ws22.mt.requests.22")}</th>
                  <th className={TH}>
                    {kind === "bus" ? t("ws22.mt.requests.40") : t("ws22.mt.requests.41")}
                  </th>
                  <th className={TH}>{t("ws22.mt.requests.25")}</th>
                  <th className={TH}>{t("ws22.mt.requests.26")}</th>
                  <th className={TH}>{t("ws22.mt.requests.27")}</th>
                  <th className={TH}>{t("ws22.mt.requests.42")}</th>
                  <th className={TH}>{t("ws22.mt.requests.43")}</th>
                </tr>
              </thead>
              <tbody>
                {byBranch(list.data.rows).map((r, i, a) => (
                  <Fragment key={r.id}>
                    {(i === 0 || a[i - 1]!.school !== r.school) && (
                      <tr className="bg-secondary/60">
                        <td colSpan={9} className="px-3 py-1.5 text-xs font-bold text-primary">
                          {t("ws22.mt.requests.44", {
                            school: r.school,
                            school2: a.filter((x) => x.school === r.school).length,
                          })}
                        </td>
                      </tr>
                    )}
                    <tr
                      className={TRC}
                      onClick={() => open(r.id)}
                      tabIndex={0}
                      onKeyDown={(e) => e.key === "Enter" && open(r.id)}
                    >
                      <td className={TD + " whitespace-nowrap font-mono text-xs"} dir="ltr">
                        {r.ref}
                      </td>
                      <td className={TD}>
                        <span className="font-medium">{r.title}</span>
                        <span className="block text-xs text-muted-foreground">
                          {r.category}
                          {r.subcategory ? ` ${arrow()} ${r.subcategory}` : ""}
                        </span>
                      </td>
                      <td className={TD}>{r.school}</td>
                      <td className={TD}>{r.place ?? "—"}</td>
                      <td className={TD}>
                        <PriorityTag p={r.priority} />
                      </td>
                      <td className={TD}>
                        <StatusPill s={r.status} />
                        {r.overdue && (
                          <span className="me-1 text-xs font-semibold text-destructive">
                            {t("ws22.mt.requests.45")}
                          </span>
                        )}
                      </td>
                      <td className={TD}>
                        {r.assignee ?? (
                          <span className="text-muted-foreground">{t("ws22.mt.requests.46")}</span>
                        )}
                      </td>
                      <td className={TD + " whitespace-nowrap text-xs"}>
                        {r.visit_at ? dt(r.visit_at) : "—"}
                      </td>
                      <td className={TD + " tabular-nums"}>{r.progress}%</td>
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </TableCard>
          <Pager page={page} total={list.data.total} size={PAGE} setPage={setPage} />
        </>
      )}
    </div>
  );
}

// ---------------- create ----------------
export function RequestForm({
  orgId,
  kind,
  me,
  onDone,
  onCancel,
}: {
  orgId: string;
  kind: Kind;
  me: MtMe;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const t = useT();
  const schools = me.caps?.[kind].request ?? [];
  const [d, setD] = useState<Record<string, string | boolean>>({
    school: schools[0]?.id ?? "",
    priority: "normal",
    place_type: "فصل",
  });
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const cats = useQuery({
    queryKey: ["mt-cats", orgId, kind],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_categories_list", {
        _org: orgId,
        _kind: kind,
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const buses = useQuery({
    enabled: kind === "bus",
    queryKey: ["mt-buses", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_buses_list", { _org: orgId });
      if (error) throw error;
      return data as Row[];
    },
  });
  // registered properties (العقارات) the user may read; picking one fills the building field (no extra request column)
  const props = useQuery({
    enabled: kind === "school",
    retry: false,
    queryKey: ["pr_properties", orgId, "pick"],
    queryFn: async () => {
      const { data, error } = await db.rpc("pr_list", { _org: orgId });
      if (error) return [] as Row[];
      return ((data as { rows: Row[] }).rows ?? []).filter((r) => !r["archived"]);
    },
  });
  const set = (k: string, v: string | boolean) => setD((x) => ({ ...x, [k]: v }));
  const cat = cats.data?.find((c) => c.id === d["category_id"]);
  const myBuses = (buses.data ?? []).filter((b) => b.school_id === d["school"] && b.active);
  if (!schools.length)
    return <EmptyState title={t("ws22.mt.requests.48")} hint={t("ws22.mt.requests.49")} />;
  async function save() {
    setBusy(true);
    const { school, ...data } = d;
    const id = await run(
      db.rpc("mt_create", {
        _school: school,
        _kind: kind,
        _data: data,
        _key: key,
      }),
      t("ws22.mt.requests.50"),
    );
    setBusy(false);
    if (id) onDone(id as string);
  }
  return (
    <FormCard
      title={t("ws22.mt.requests.51", { kind: KIND_LABEL[kind] })}
      subtitle={t("ws22.mt.requests.52")}
      wide
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {schools.length > 1 && (
          <Field label={t("ws22.mt.requests.22")}>
            <select
              className={sel}
              value={d["school"] as string}
              onChange={(e) => set("school", e.target.value)}
            >
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("ws22.mt.requests.21")} className="sm:col-span-2">
          <Input
            value={(d["title"] as string) ?? ""}
            onChange={(e) => set("title", e.target.value)}
            maxLength={150}
          />
        </Field>
        <Field label={t("ws22.mt.requests.53")}>
          <select
            className={sel}
            value={(d["category_id"] as string) ?? ""}
            onChange={(e) => {
              set("category_id", e.target.value);
              set("subcategory_id", "");
            }}
          >
            <option value="">{t("ws22.mt.requests.54")}</option>
            {cats.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        {cat?.subs.length > 0 && (
          <Field label={t("ws22.mt.requests.55")}>
            <select
              className={sel}
              value={(d["subcategory_id"] as string) ?? ""}
              onChange={(e) => set("subcategory_id", e.target.value)}
            >
              <option value="">—</option>
              {cat.subs.map((s: Row) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {cat?.is_other && (
          <Field label={t("ws22.mt.requests.56")} className="sm:col-span-2">
            <Input
              value={(d["other_text"] as string) ?? ""}
              onChange={(e) => set("other_text", e.target.value)}
            />
          </Field>
        )}
        <Field label={t("ws22.mt.requests.25")}>
          <select
            className={sel}
            value={d["priority"] as string}
            onChange={(e) => set("priority", e.target.value)}
          >
            {Object.entries(PRIORITY).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {d["priority"] === "urgent" && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm sm:col-span-2"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
            <span>{t("ws22.mt.requests.57")}</span>
          </div>
        )}
        {kind === "school" ? (
          <>
            {(props.data?.length ?? 0) > 0 && (
              <Field label="العقار (اختياري)" className="sm:col-span-2">
                <select
                  className={sel}
                  defaultValue=""
                  onChange={(e) => {
                    const r = props.data!.find((x) => x["id"] === e.target.value);
                    set("building", r ? `${String(r["code"])} — ${String(r["name"])}` : "");
                  }}
                >
                  <option value="">— اختر من العقارات المسجلة —</option>
                  {props.data!.map((r) => (
                    <option key={String(r["id"])} value={String(r["id"])}>
                      {String(r["code"])} — {String(r["name"])}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t("ws22.mt.requests.58")}>
              <Input
                value={(d["building"] as string) ?? ""}
                onChange={(e) => set("building", e.target.value)}
              />
            </Field>
            <Field label={t("ws22.mt.requests.59")}>
              <Input
                value={(d["floor"] as string) ?? ""}
                onChange={(e) => set("floor", e.target.value)}
              />
            </Field>
            <Field label={t("ws22.mt.requests.60")}>
              <select
                className={sel}
                value={d["place_type"] as string}
                onChange={(e) => set("place_type", e.target.value)}
              >
                {PLACE_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {placeLabel(p)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("ws22.mt.requests.61")}>
              <Input
                placeholder={t("ws22.mt.requests.62")}
                value={(d["place"] as string) ?? ""}
                onChange={(e) => set("place", e.target.value)}
              />
            </Field>
            <Field label={t("ws22.mt.requests.63")} className="sm:col-span-2">
              <Input
                value={(d["asset"] as string) ?? ""}
                onChange={(e) => set("asset", e.target.value)}
              />
            </Field>
          </>
        ) : (
          <>
            <Field label={t("ws22.mt.requests.40")}>
              <select
                className={sel}
                value={(d["bus_id"] as string) ?? ""}
                onChange={(e) => set("bus_id", e.target.value)}
              >
                <option value="">
                  {myBuses.length ? t("ws22.mt.requests.54") : t("ws22.mt.requests.64")}
                </option>
                {myBuses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                    {b.plate ? ` — ${b.plate}` : ""} ({BUS_STATUS[b.op_status]})
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("ws22.mt.requests.65")}>
              <Input
                type="number"
                min={0}
                value={(d["odometer"] as string) ?? ""}
                onChange={(e) => set("odometer", e.target.value)}
              />
            </Field>
            <Field label={t("ws22.mt.requests.66")}>
              <Input
                value={(d["bus_location"] as string) ?? ""}
                onChange={(e) => set("bus_location", e.target.value)}
              />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input
                type="checkbox"
                checked={!!d["stop_bus"]}
                onChange={(e) => set("stop_bus", e.target.checked)}
              />
              {t("ws22.mt.requests.67")}
            </label>
          </>
        )}
        <Field label={t("ws22.mt.requests.68")} className="sm:col-span-2">
          <Textarea
            rows={3}
            value={(d["description"] as string) ?? ""}
            onChange={(e) => set("description", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.69")} className="sm:col-span-2">
          <Input
            value={(d["impact"] as string) ?? ""}
            onChange={(e) => set("impact", e.target.value)}
          />
        </Field>
        <Field label={kind === "bus" ? t("ws22.mt.requests.70") : t("ws22.mt.requests.71")}>
          <Input
            placeholder={t("ws22.mt.requests.72")}
            value={(d["visit_window"] as string) ?? ""}
            onChange={(e) => set("visit_window", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.73")}>
          <Input
            placeholder={t("ws22.mt.requests.74")}
            value={(d["contact"] as string) ?? ""}
            onChange={(e) => set("contact", e.target.value)}
          />
        </Field>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{t("ws22.mt.requests.75")}</p>
      <FormActions>
        <Button disabled={busy} onClick={() => void save()}>
          {t("ws22.mt.requests.76")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("ws22.mt.needpanel.23")}
        </Button>
      </FormActions>
    </FormCard>
  );
}

// ---------------- detail ----------------
export function RequestDetail({ id, back }: { id: string; back: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["mt-get", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const cands = useQuery({
    enabled: !!q.data?.can.assign,
    queryKey: ["mt-cand", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_candidates", { _id: id });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [txt, setTxt] = useState("");
  const [internal, setInternal] = useState(false);
  const [pr, setPr] = useState<{
    progress: string;
    waiting: boolean;
    est: string;
  }>({ progress: "", waiting: false, est: "" });
  const [visit, setVisit] = useState("");
  const [due, setDue] = useState("");
  const [assignee, setAssignee] = useState("");
  const inv = () => {
    void qc.invalidateQueries({ queryKey: ["mt-get", id] });
    void qc.invalidateQueries({ queryKey: ["mt-list"] });
    void qc.invalidateQueries({ queryKey: ["mt-buses"] });
    void qc.invalidateQueries({ queryKey: ["mt-stats"] });
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />;
  const r = q.data;
  const c = r.can;
  async function act(action: string, data: Record<string, unknown> = {}, ok?: string) {
    const res = await run(
      db.rpc("mt_action", {
        _id: id,
        _rev: r.rev,
        _action: action,
        _data: data,
      }),
      ok,
    );
    if (res) {
      setTxt("");
      inv();
      return true;
    }
    inv();
    return false;
  }
  async function withReason(
    action: string,
    msg: string,
    ok: string,
    extra: Record<string, unknown> = {},
  ) {
    const reason = await askText(msg, {
      required: true,
      ok: t("ws22.mt.requests.77"),
    });
    if (reason) await act(action, { ...extra, reason }, ok);
  }
  const files = (r.files as Row[]).map((f) => ({
    ...f,
    storage_path: f.path,
    size_bytes: f.size,
  }));
  return (
    <div className="space-y-4">
      <BackLink onClick={back} label={t("ws22.mt.requests.78")} />
      <DetailHeader
        refText={<span dir="ltr">{r.ref}</span>}
        title={r.title}
        status={<StatusPill s={r.status} />}
        facts={[
          [t("ws22.mt.requests.79"), KIND_LABEL[r.kind as Kind]],
          [t("ws22.mt.requests.22"), r.school],
          [
            t("ws22.mt.requests.23"),
            `${r.category}${r.subcategory ? ` ${arrow()} ${r.subcategory}` : ""}`,
          ],
          [t("ws22.mt.requests.25"), PRIORITY[r.priority]],
          [
            r.kind === "bus" ? t("ws22.mt.requests.40") : t("ws22.mt.requests.41"),
            r.kind === "bus"
              ? `${r.bus?.code ?? ""}${r.bus?.plate ? ` — ${r.bus.plate}` : ""} (${BUS_STATUS[r.bus?.op_status] ?? "—"})`
              : [
                  r.building && t("ws22.mt.requests.80", { building: r.building }),
                  r.floor && t("ws22.mt.requests.81", { floor: r.floor }),
                  placeLabel(r.place_type),
                  r.place,
                ]
                  .filter(Boolean)
                  .join(" · "),
          ],
          [t("ws22.mt.requests.28"), r.requester],
          [t("ws22.mt.requests.27"), r.assignee ?? t("ws22.mt.requests.46")],
          [t("ws22.mt.requests.82"), r.visit_at ? dt(r.visit_at) : "—"],
          [t("ws22.mt.requests.83"), dd(r.expected_done)],
          [t("ws22.mt.requests.43"), `${r.progress}%`],
          [
            t("ws22.mt.requests.84"),
            r.est_cost != null ? t("ws22.mt.requests.85", { est_cost: r.est_cost }) : "—",
          ],
          [
            t("ws22.mt.requests.86"),
            r.actual_cost != null ? t("ws22.mt.requests.87", { actual_cost: r.actual_cost }) : "—",
          ],
        ]}
        actions={
          <>
            {c.claim && (
              <Button onClick={() => void act("claim", {}, t("ws22.mt.requests.89"))}>
                {t("ws22.mt.requests.88")}
              </Button>
            )}
            {c.accept && (
              <Button onClick={() => void act("accept", {}, t("ws22.mt.requests.89"))}>
                {t("ws22.mt.requests.90")}
              </Button>
            )}
            {c.decline && (
              <Button
                variant="outline"
                onClick={() =>
                  void withReason("decline", t("ws22.mt.requests.92"), t("ws22.mt.requests.93"))
                }
              >
                {t("ws22.mt.requests.91")}
              </Button>
            )}
            {c.clarify && (
              <Button
                variant="outline"
                onClick={() =>
                  void withReason("clarify", t("ws22.mt.requests.95"), t("ws22.mt.requests.96"))
                }
              >
                {t("ws22.mt.requests.94")}
              </Button>
            )}
            {c.reopen && (
              <Button
                variant="outline"
                onClick={() =>
                  void withReason("reopen", t("ws22.mt.requests.98"), t("ws22.mt.requests.99"))
                }
              >
                {t("ws22.mt.requests.97")}
              </Button>
            )}
            {c.reopen_decide && (
              <Button
                onClick={() =>
                  void withReason(
                    "reopen_decide",
                    t("ws22.mt.requests.101"),
                    t("ws22.mt.requests.102"),
                    { approve: true },
                  )
                }
              >
                {t("ws22.mt.requests.100")}
              </Button>
            )}
            {c.reopen_decide && (
              <Button
                variant="outline"
                onClick={() =>
                  void withReason(
                    "reopen_decide",
                    t("ws22.mt.requests.104"),
                    t("ws22.mt.requests.105"),
                    { approve: false },
                  )
                }
              >
                {t("ws22.mt.requests.103")}
              </Button>
            )}
            {c.cancel && (
              <Button
                variant="ghost"
                className="text-destructive"
                onClick={() =>
                  void withReason("cancel", t("ws22.mt.requests.107"), t("ws22.mt.requests.108"))
                }
              >
                {t("ws22.mt.requests.106")}
              </Button>
            )}
          </>
        }
      >
        {r.overdue && (
          <p className="mt-2 text-sm font-semibold text-destructive">{t("ws22.mt.requests.109")}</p>
        )}
        {r.priority === "urgent" && r.status !== "closed" && (
          <p className="mt-2 flex items-center gap-1 text-sm text-destructive">
            <AlertTriangle className="size-4" />
            {t("ws22.mt.requests.110")}
          </p>
        )}
        {r.reopen_pending && (
          <p className="mt-2 rounded-lg bg-warning/15 p-2 text-sm">
            {t("ws22.mt.requests.111", {
              name: r.reopen_pending.name,
              reason: r.reopen_pending.reason,
            })}
          </p>
        )}
        {r.reopen_cycle > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("ws22.mt.requests.112")} {r.reopen_cycle + 1} {t("ws22.mt.requests.113")}
          </p>
        )}
        {r.status === "cancelled" && r.cancel_reason && (
          <p className="mt-2 text-sm">
            {t("ws22.mt.requests.114", { cancel_reason: r.cancel_reason })}
          </p>
        )}
      </DetailHeader>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title={t("ws22.mt.requests.68")}>
            <p className="whitespace-pre-wrap text-sm">{r.description}</p>
            {r.other_text && (
              <p className="mt-2 text-sm">
                {t("ws22.mt.requests.115", { other_text: r.other_text })}
              </p>
            )}
            {r.impact && (
              <p className="mt-2 text-sm text-muted-foreground">
                {t("ws22.mt.requests.116", { impact: r.impact })}
              </p>
            )}
            {r.asset && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t("ws22.mt.requests.117", { asset: r.asset })}
              </p>
            )}
            {r.odometer != null && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t("ws22.mt.requests.118", { odometer: r.odometer })}
              </p>
            )}
            {r.bus_location && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t("ws22.mt.requests.119", { bus_location: r.bus_location })}
              </p>
            )}
            {r.visit_window && (
              <p className="mt-1 text-sm text-muted-foreground">
                {r.kind === "bus" ? t("ws22.mt.requests.120") : t("ws22.mt.requests.121")}:{" "}
                {r.visit_window}
              </p>
            )}
            {r.contact && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t("ws22.mt.requests.122", { contact: r.contact })}
              </p>
            )}
            {r.completion_note && (
              <div className="mt-3 rounded-xl bg-muted/50 p-3 text-sm">
                <p className="font-semibold">
                  {t("ws22.mt.requests.123", { completed_by: r.completed_by })}
                </p>
                <p className="whitespace-pre-wrap">{r.completion_note}</p>
              </div>
            )}
          </Panel>

          {c.decide && (
            <ActionBox title={t("ws22.mt.requests.124")}>
              <p className="text-sm text-muted-foreground">{t("ws22.mt.requests.125")}</p>
              <div className="flex flex-wrap items-end gap-2">
                <Field label={t("ws22.mt.requests.126")}>
                  <Input
                    type="number"
                    min={0}
                    className="w-40"
                    value={pr.est}
                    onChange={(e) => setPr({ ...pr, est: e.target.value })}
                  />
                </Field>
                <Button
                  onClick={() =>
                    void act("approve", { actual_cost: pr.est || null }, t("ws22.mt.requests.127"))
                  }
                >
                  <CheckCircle2 className="size-4" />
                  {t("ws22.mt.requests.128")}
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    void withReason("return", t("ws22.mt.requests.130"), t("ws22.mt.requests.131"))
                  }
                >
                  {t("ws22.mt.requests.129")}
                </Button>
              </div>
            </ActionBox>
          )}

          {c.work && (
            <ActionBox title={t("ws22.mt.requests.132")}>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("ws22.mt.requests.82")}>
                  <Input
                    type="datetime-local"
                    value={visit}
                    onChange={(e) => setVisit(e.target.value)}
                  />
                </Field>
                <Field label={t("ws22.mt.requests.83")}>
                  <Input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
                </Field>
                <div className="flex items-end">
                  <Button
                    variant="outline"
                    disabled={!visit}
                    onClick={async () => {
                      const reason = r.visit_at
                        ? await askText(t("ws22.mt.requests.133"), {
                            required: true,
                          })
                        : null;
                      if (r.visit_at && !reason) return;
                      await act(
                        "schedule",
                        {
                          visit_at: new Date(visit).toISOString(),
                          expected_done: due || null,
                          reason,
                        },
                        r.visit_at ? t("ws22.mt.requests.134") : t("ws22.mt.requests.135"),
                      );
                    }}
                  >
                    <CalendarClock className="size-4" />
                    {r.visit_at ? t("ws22.mt.requests.136") : t("ws22.mt.requests.137")}
                  </Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("ws22.mt.requests.138")}>
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={pr.progress}
                    onChange={(e) => setPr({ ...pr, progress: e.target.value })}
                  />
                </Field>
                <Field label={t("ws22.mt.requests.84")}>
                  <Input
                    type="number"
                    min={0}
                    value={pr.est}
                    onChange={(e) => setPr({ ...pr, est: e.target.value })}
                  />
                </Field>
                <label className="flex items-end gap-2 pb-2 text-sm">
                  <input
                    type="checkbox"
                    checked={pr.waiting}
                    onChange={(e) => setPr({ ...pr, waiting: e.target.checked })}
                  />
                  {t("ws22.mt.requests.139")}
                </label>
              </div>
              {r.kind === "bus" &&
                (r.bus_received_at ? (
                  <p className="text-sm text-success">
                    {t("ws22.mt.requests.140", {
                      bus_received_at: dt(r.bus_received_at),
                    })}
                  </p>
                ) : (
                  c.receive_bus && (
                    <div>
                      <Button
                        variant="outline"
                        onClick={() =>
                          void act("receive_bus", { body: txt || null }, t("ws22.mt.requests.142"))
                        }
                      >
                        {t("ws22.mt.requests.141")}
                      </Button>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("ws22.mt.requests.143")}
                      </p>
                    </div>
                  )
                ))}
              <Textarea
                rows={2}
                placeholder={t("ws22.mt.requests.144")}
                value={txt}
                onChange={(e) => setTxt(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={!pr.progress || !txt.trim()}
                  onClick={() =>
                    void act(
                      "progress",
                      {
                        progress: Number(pr.progress),
                        body: txt,
                        waiting: pr.waiting,
                        est_cost: pr.est || null,
                      },
                      t("ws22.mt.requests.146"),
                    )
                  }
                >
                  {t("ws22.mt.requests.145")}
                </Button>
                {c.submit && (
                  <Button
                    disabled={txt.trim().length < 5}
                    onClick={() =>
                      void act(
                        "submit_completion",
                        { body: txt },
                        r.kind === "bus" ? t("ws22.mt.requests.147") : t("ws22.mt.requests.148"),
                      )
                    }
                  >
                    {r.kind === "bus" ? t("ws22.mt.requests.149") : t("ws22.mt.requests.150")}
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("ws22.mt.requests.151")}</p>
            </ActionBox>
          )}

          {c.assign && (
            <ActionBox
              title={r.assignee_id ? t("ws22.mt.requests.152") : t("ws22.mt.requests.153")}
            >
              {cands.data && !cands.data.length ? (
                <p className="text-sm text-muted-foreground">{t("ws22.mt.requests.154")}</p>
              ) : (
                <div className="flex flex-wrap items-end gap-2">
                  <Field label={t("ws22.mt.requests.27")}>
                    <select
                      className={selectCls("w-64", true)}
                      value={assignee}
                      onChange={(e) => setAssignee(e.target.value)}
                    >
                      <option value="">{t("ws22.mt.requests.54")}</option>
                      {cands.data
                        ?.filter((u) => u.id !== r.assignee_id)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {t("ws22.mt.requests.155", {
                              name: u.name,
                              open: u.open,
                            })}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Button
                    disabled={!assignee}
                    onClick={async () => {
                      const reason = r.assignee_id
                        ? await askText(t("ws22.mt.requests.157"), {
                            required: true,
                          })
                        : null;
                      if (r.assignee_id && !reason) return;
                      if (
                        await act("assign", { user: assignee, reason }, t("ws22.mt.requests.158"))
                      )
                        setAssignee("");
                    }}
                  >
                    {t("ws22.mt.requests.156")}
                  </Button>
                </div>
              )}
            </ActionBox>
          )}

          <Panel title={t("ws22.mt.requests.159")} count={r.events.length}>
            <ol className="space-y-3">
              {(r.events as Row[]).map((e, i) => (
                <li
                  key={i}
                  className={
                    "rounded-xl border p-3 text-sm " +
                    (e.internal ? "border-dashed bg-muted/40" : "")
                  }
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {EVENT[e.action] ?? e.action}
                    </span>
                    <span>{e.actor}</span>
                    <span>{dt(e.at)}</span>
                    {e.internal && (
                      <span className="rounded bg-secondary px-1.5">
                        {t("ws22.mt.requests.160")}
                      </span>
                    )}
                  </div>
                  {e.body && <p className="mt-1 whitespace-pre-wrap">{e.body}</p>}
                  {e.action === "reschedule" && e.before?.visit_at && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("ws22.mt.requests.161", {
                        visit_at: dt(e.before.visit_at),
                        arrow: arrow(),
                        visit_at2: dt(e.after?.visit_at),
                      })}
                    </p>
                  )}
                  {(e.action === "progress" || e.action === "waiting") && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t("ws22.mt.requests.162", {
                        progress: e.after?.progress,
                      })}
                    </p>
                  )}
                </li>
              ))}
            </ol>
            {c.reply && (
              <div className="mt-4 space-y-2">
                <Textarea
                  rows={2}
                  placeholder={
                    r.status === "clarify" ? t("ws22.mt.requests.163") : t("ws22.mt.requests.164")
                  }
                  value={txt}
                  onChange={(e) => setTxt(e.target.value)}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    size="sm"
                    disabled={!txt.trim()}
                    onClick={() =>
                      void act(
                        internal && c.note ? "note" : "reply",
                        { body: txt },
                        t("ws22.mt.requests.165"),
                      )
                    }
                  >
                    <MessageSquare className="size-4" />
                    {r.status === "clarify" ? t("ws22.mt.requests.166") : t("ws22.mt.requests.167")}
                  </Button>
                  {c.note && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={internal}
                        onChange={(e) => setInternal(e.target.checked)}
                      />
                      {t("ws22.mt.requests.168")}
                    </label>
                  )}
                </div>
              </div>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title={t("ws22.mt.requests.169")} count={files.length}>
            {files.length ? (
              <FileList
                files={files}
                onRemove={
                  c.attach
                    ? async (f) => {
                        if (
                          await run(
                            db.rpc("mt_file_remove", { _file: f["id"] }),
                            t("ws22.mt.requests.170"),
                          )
                        )
                          inv();
                      }
                    : undefined
                }
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t("ws22.mt.requests.171")}</p>
            )}
            {c.attach && (
              <div className="mt-3">
                <Uploader
                  label={t("ws22.mt.requests.172")}
                  create={async (f) => {
                    const { data, error } = await db.rpc("create_mt_file", {
                      _id: id,
                      _name: f.name,
                      _mime: f.type,
                      _size: f.size,
                    });
                    if (error) throw error;
                    return data[0];
                  }}
                  release={(fid) => db.rpc("mt_file_remove", { _file: fid })}
                  onDone={inv}
                />
              </div>
            )}
          </Panel>
          <NeedPanel id={id} />
          <Panel title={t("ws22.mt.requests.173")}>
            <ul className="space-y-1 text-sm">
              <li>{t("ws22.mt.requests.174", { created_at: dt(r.created_at) })}</li>
              <li>
                {t("ws22.mt.requests.175")} {r.visit_at ? dt(r.visit_at) : "—"}
              </li>
              <li>
                {t("ws22.mt.requests.176", {
                  expected_done: dd(r.expected_done),
                })}
              </li>
              {r.closed_at && <li>{t("ws22.mt.requests.177", { closed_at: dt(r.closed_at) })}</li>}
              {r.reopen_until && r.status === "closed" && (
                <li>
                  {t("ws22.mt.requests.178", {
                    reopen_until: dt(r.reopen_until),
                  })}
                </li>
              )}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}

// ---------------- buses ----------------
export function BusesTab({ orgId, orgName, me }: { orgId: string; orgName: string; me: MtMe }) {
  const t = useT();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["mt-buses", orgId],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_buses_list", { _org: orgId });
      if (error) throw error;
      return data as Row[];
    },
  });
  const fleetSchools = me.caps?.bus.fleet ?? [];
  const [edit, setEdit] = useState<Row | null>(null);
  const [log, setLog] = useState<string | null>(null);
  const logQ = useQuery({
    enabled: !!log,
    queryKey: ["mt-bus-log", log],
    queryFn: async () => {
      const { data, error } = await db.rpc("mt_bus_log", { _bus: log });
      if (error) throw error;
      return data as Row[];
    },
  });
  const inv = () => {
    void qc.invalidateQueries({ queryKey: ["mt-buses"] });
    void qc.invalidateQueries({ queryKey: ["mt-bus-log"] });
  };
  async function setStatus(b: Row, s: string) {
    const note = await askText(
      s === "available" ? t("ws22.mt.requests.179") : t("ws22.mt.requests.180"),
      { required: true, ok: t("ws22.mt.requests.77") },
    );
    if (
      note &&
      (await run(
        db.rpc("mt_bus_set_status", { _bus: b.id, _status: s, _note: note }),
        t("ws22.mt.requests.181"),
      ))
    )
      inv();
  }
  if (edit)
    return (
      <BusForm
        bus={edit}
        schools={fleetSchools}
        orgId={orgId}
        owner={!!me.owner}
        onDone={() => {
          setEdit(null);
          inv();
          void q.refetch();
        }}
      />
    );
  return (
    <div className="space-y-4">
      <TabIntro
        icon={Bus}
        title={t("ws22.mt.requests.182")}
        desc={t("ws22.mt.requests.183")}
        actions={
          fleetSchools.length > 0 && (
            <Button onClick={() => setEdit({})}>
              <Plus className="size-4" />
              {t("ws22.mt.requests.184")}
            </Button>
          )
        }
      />
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : !q.data?.length ? (
        <EmptyState title={t("ws22.mt.requests.185")} hint={t("ws22.mt.requests.186")} />
      ) : (
        <TableCard
          caption={
            <span className="flex flex-wrap items-center gap-3">
              {q.data.length} {t("ws22.mt.requests.187")}
              <ExportButtons
                meta={{
                  title: t("ws22.mt.requests.182"),
                  school: orgName,
                  filters: [],
                }}
                headers={[
                  t("ws22.mt.requests.188"),
                  t("ws22.mt.requests.189"),
                  t("ws22.mt.requests.22"),
                  t("ws22.mt.requests.26"),
                  t("ws22.mt.requests.190"),
                  t("ws22.mt.requests.191"),
                  t("ws22.mt.requests.192"),
                  t("ws22.mt.requests.193"),
                  t("ws22.mt.requests.194"),
                ]}
                rows={() =>
                  q.data.map((b) => [
                    b.code,
                    b.plate,
                    b.school,
                    BUS_STATUS[b.op_status] ?? "",
                    b.odometer,
                    [
                      b.next_service_date && dd(b.next_service_date),
                      b.next_service_km &&
                        t("ws22.mt.requests.195", {
                          next_service_km: b.next_service_km,
                        }),
                    ]
                      .filter(Boolean)
                      .join(" / "),
                    b.inspection_date
                      ? `${dd(b.inspection_date)} ${DOC[b.inspection_state] ?? ""}`
                      : "",
                    b.license_expiry ? `${dd(b.license_expiry)} ${DOC[b.license_state] ?? ""}` : "",
                    b.open_requests,
                  ])
                }
              />
            </span>
          }
        >
          <table className="w-full text-sm">
            <thead className={THEAD}>
              <tr>
                <th className={TH}>{t("ws22.mt.requests.40")}</th>
                <th className={TH}>{t("ws22.mt.requests.22")}</th>
                <th className={TH}>{t("ws22.mt.requests.196")}</th>
                <th className={TH}>{t("ws22.mt.requests.190")}</th>
                <th className={TH}>{t("ws22.mt.requests.191")}</th>
                <th className={TH}>{t("ws22.mt.requests.192")}</th>
                <th className={TH}>{t("ws22.mt.requests.193")}</th>
                <th className={TH}>{t("ws22.mt.requests.194")}</th>
                <th className={TH}></th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((b) => (
                <tr key={b.id} className="border-t">
                  <td className={TD}>
                    <span className="font-medium">{b.code}</span>
                    {b.plate && (
                      <span className="block text-xs text-muted-foreground">{b.plate}</span>
                    )}
                  </td>
                  <td className={TD}>{b.school}</td>
                  <td className={TD}>
                    <span
                      className={
                        "rounded-full px-2 py-0.5 text-xs " +
                        (b.op_status === "available"
                          ? "bg-success/10 text-success"
                          : b.op_status === "stopped"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-warning/15 text-warning-foreground")
                      }
                    >
                      {BUS_STATUS[b.op_status]}
                    </span>
                  </td>
                  <td className={TD + " tabular-nums"}>{b.odometer ?? "—"}</td>
                  <td className={TD}>
                    {[
                      b.next_service_date && dd(b.next_service_date),
                      b.next_service_km &&
                        t("ws22.mt.requests.195", {
                          next_service_km: b.next_service_km,
                        }),
                    ]
                      .filter(Boolean)
                      .join(" / ") || "—"}
                    {b.service_due && (
                      <span className="me-1 text-xs font-semibold text-destructive">
                        {t("ws22.mt.requests.197")}
                      </span>
                    )}
                  </td>
                  <td className={TD}>
                    <DocState d={b.inspection_date} s={b.inspection_state} />
                  </td>
                  <td className={TD}>
                    <DocState d={b.license_expiry} s={b.license_state} />
                  </td>
                  <td className={TD + " tabular-nums"}>{b.open_requests}</td>
                  <td className={TD}>
                    <div className="flex flex-wrap gap-1">
                      {b.can_fleet && (
                        <Button size="sm" variant="ghost" onClick={() => setEdit(b)}>
                          {t("ws22.mt.requests.198")}
                        </Button>
                      )}
                      {b.can_fleet && b.op_status !== "available" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void setStatus(b, "available")}
                        >
                          {t("ws22.mt.requests.199")}
                        </Button>
                      )}
                      {b.can_fleet && b.op_status === "available" && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void setStatus(b, "stopped")}
                        >
                          {t("ws22.mt.requests.200")}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setLog(log === b.id ? null : b.id)}
                      >
                        {t("ws22.mt.requests.201")}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
      {log && (
        <Panel title={t("ws22.mt.requests.202")}>
          {logQ.isLoading ? (
            <LoadingState rows={1} />
          ) : (
            <ul className="space-y-1 text-sm">
              {logQ.data?.map((l, i) => (
                <li key={i}>
                  {dt(l.at)} — {l.actor}:{" "}
                  {l.action === "return_to_service"
                    ? t("ws22.mt.requests.199")
                    : l.action === "status"
                      ? t("ws22.mt.requests.203", {
                          op_status: BUS_STATUS[l.after?.op_status] ?? "",
                        })
                      : l.action === "create"
                        ? t("ws22.mt.requests.204")
                        : l.action === "responsible"
                          ? t("ws22.mt.requests.205")
                          : t("ws22.mt.requests.206")}
                  {l.note ? ` (${l.note})` : ""}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}

const DOC: Record<string, string> = lazyI18n(() => ({
  valid: tr("ws22.mt.requests.207"),
  soon: tr("ws22.mt.requests.208"),
  expired: tr("ws22.mt.requests.209"),
}));
function DocState({ d, s }: { d?: string | null; s?: string | null }) {
  if (!d) return <span className="text-muted-foreground">—</span>;
  const c =
    s === "expired"
      ? "bg-destructive/10 text-destructive"
      : s === "soon"
        ? "bg-warning/15 text-warning-foreground"
        : "bg-success/10 text-success";
  return (
    <span className="flex flex-col gap-0.5">
      <span className="tabular-nums">{dd(d)}</span>
      <span className={"w-fit rounded-full px-2 py-0.5 text-xs " + c}>{DOC[s ?? ""]}</span>
    </span>
  );
}

function BusForm({
  bus,
  schools,
  orgId,
  owner,
  onDone,
}: {
  bus: Row;
  schools: { id: string; name: string }[];
  orgId: string;
  owner: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const [d, setD] = useState<Row>({
    ...bus,
    school: bus.school_id ?? schools[0]?.id,
  });
  const [resp, setResp] = useState<{ id: string | null; name: string | null }>({
    id: bus.responsible_user ?? null,
    name: bus.responsible ?? null,
  });
  async function reloadResp() {
    const { data } = await db.rpc("mt_buses_list", { _org: orgId });
    const x = (data as Row[] | null)?.find((b) => b.id === bus.id);
    setResp({ id: x?.responsible_user ?? null, name: x?.responsible ?? null });
  }
  const set = (k: string, v: unknown) => setD((x: Row) => ({ ...x, [k]: v }));
  async function save() {
    if (
      bus.odometer != null &&
      d.odometer !== "" &&
      d.odometer != null &&
      Number(d.odometer) < Number(bus.odometer)
    ) {
      toast.error(t("ws22.mt.requests.210", { odometer: bus.odometer }));
      return;
    }
    const data = {
      code: d.code,
      plate: d.plate,
      model: d.model,
      capacity: d.capacity ?? "",
      odometer: d.odometer ?? "",
      next_service_date: d.next_service_date ?? "",
      next_service_km: d.next_service_km ?? "",
      inspection_date: d.inspection_date ?? "",
      license_expiry: d.license_expiry ?? "",
      notes: d.notes,
      active: d.active ?? true,
    };
    if (
      await run(
        db.rpc("mt_bus_save", {
          _id: bus.id ?? null,
          _school: d.school,
          _data: data,
        }),
        t("ws22.mt.requests.211"),
      )
    )
      onDone();
  }
  return (
    <FormCard
      title={bus.id ? t("ws22.mt.requests.212", { code: bus.code }) : t("ws22.mt.requests.184")}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {!bus.id && schools.length > 1 && (
          <Field label={t("ws22.mt.requests.22")}>
            <select
              className={sel}
              value={d.school}
              onChange={(e) => set("school", e.target.value)}
            >
              {schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t("ws22.mt.requests.213")}>
          <Input value={d.code ?? ""} onChange={(e) => set("code", e.target.value)} />
        </Field>
        <Field label={t("ws22.mt.requests.189")}>
          <Input value={d.plate ?? ""} onChange={(e) => set("plate", e.target.value)} />
        </Field>
        <Field label={t("ws22.mt.requests.214")}>
          <Input value={d.model ?? ""} onChange={(e) => set("model", e.target.value)} />
        </Field>
        <Field label={t("ws22.mt.requests.215")}>
          <Input
            type="number"
            min={0}
            value={d.capacity ?? ""}
            onChange={(e) => set("capacity", e.target.value)}
          />
        </Field>
        <Field
          label={
            bus.odometer != null
              ? t("ws22.mt.requests.216", { odometer: bus.odometer })
              : t("ws22.mt.requests.217")
          }
        >
          <Input
            type="number"
            min={bus.odometer ?? 0}
            value={d.odometer ?? ""}
            onChange={(e) => set("odometer", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.218")}>
          <Input
            type="date"
            value={d.next_service_date ?? ""}
            onChange={(e) => set("next_service_date", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.219")}>
          <Input
            type="number"
            min={0}
            value={d.next_service_km ?? ""}
            onChange={(e) => set("next_service_km", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.220")}>
          <Input
            type="date"
            value={d.inspection_date ?? ""}
            onChange={(e) => set("inspection_date", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.221")}>
          <Input
            type="date"
            value={d.license_expiry ?? ""}
            onChange={(e) => set("license_expiry", e.target.value)}
          />
        </Field>
        <Field label={t("ws22.mt.requests.222")} className="sm:col-span-2">
          <Input value={d.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        {owner && bus.id && (
          <div className="sm:col-span-2">
            <RecordResponsible
              kind="bus"
              id={bus.id}
              school={bus.school_id ?? null}
              org={orgId}
              userId={resp.id}
              name={resp.name}
              onSaved={() => void reloadResp()}
            />
          </div>
        )}
      </div>
      <FormActions>
        <Button onClick={() => void save()}>{t("ws22.mt.requests.223")}</Button>
        <Button variant="ghost" onClick={onDone}>
          {t("ws22.mt.needpanel.23")}
        </Button>
      </FormActions>
    </FormCard>
  );
}
