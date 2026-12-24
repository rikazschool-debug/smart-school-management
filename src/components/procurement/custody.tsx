import { tl } from "@/i18n";
import { CTYPE, CustodyExtra, saveCustodyMeta } from "@/components/procurement/custody-extra";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, FileText, Plus, Printer } from "lucide-react";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { FileList, Uploader, openFile } from "@/components/homework/files";
import { Pill } from "@/components/admin/shared";
import { fmt } from "@/components/procurement/shared";
import { PeoplePicker } from "@/components/people-picker";
import { arabicError } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import {
  ACTION,
  C_STATUS,
  METHOD,
  MOVE,
  TONE,
  canAddCustody,
  day,
  sar,
  todayRiyadh,
  type PcMe,
  type Row,
} from "@/components/procurement/shared";
import {
  ActionBox,
  BackLink,
  DateRange,
  DetailHeader,
  FField,
  Field,
  FormActions,
  FormCard,
  FormSection,
  Pager,
  Panel,
  SearchBox,
  Stat,
  StatGrid,
  TD,
  TDN,
  TH,
  THEAD,
  THN,
  TR,
  TRC,
  TableCard,
  Toolbar,
} from "@/components/procurement/ui";
import { useT } from "@/i18n";

const files = (fs: Row[]) => (fs ?? []).map((f: Row) => ({ ...f, size_bytes: f.size ?? 0 }));
export const useInvalidate = () => {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith("pc-"),
    });
  };
};
const run = async (p: PromiseLike<{ error: unknown }>, ok?: string) => {
  const { error } = await p;
  if (error) {
    toast.error(arabicError(error));
    return false;
  }
  if (ok) toast.success(ok);
  return true;
};

export function Balances({ bal }: { bal: Row }) {
  const t = useT();
  const items: [string, unknown, (string | undefined)?][] = [
    [
      t("ws22.pc.custody.1"),
      Number(bal.disbursed) + Number(bal.topups),
      Number(bal.topups) ? t("ws22.pc.custody.2", { topups: sar(bal.topups) }) : undefined,
    ],
    [t("ws22.pc.custody.3"), bal.spent],
    [t("ws22.pc.custody.4"), bal.refunds],
    ...(Number(bal.returned) ? [[t("ws22.pc.custody.5"), bal.returned] as [string, unknown]] : []),
    ...(Number(bal.carried) ? [[t("ws22.pc.custody.6"), bal.carried] as [string, unknown]] : []),
    ...(Number(bal.adjusted) ? [[t("ws22.pc.custody.7"), bal.adjusted] as [string, unknown]] : []),
    [t("ws22.pc.custody.8"), bal.pending, t("ws22.pc.custody.9")],
    [t("ws22.pc.custody.10"), bal.book],
    [t("ws22.pc.custody.11"), bal.available, t("ws22.pc.custody.12")],
  ];
  return (
    <StatGrid cols={6}>
      {items.map(([l, v, h]) => (
        <Stat
          key={l}
          label={l}
          value={sar(v)}
          hint={h}
          tone={
            l === "المتاح للصرف"
              ? "primary"
              : l === "قيد المراجعة" && Number(v)
                ? "warn"
                : "default"
          }
        />
      ))}
    </StatGrid>
  );
}

export function LogList({ log }: { log: Row[] }) {
  const t = useT();
  if (!log?.length) return null;
  return (
    <details className="group rounded-2xl border bg-card">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-semibold">
        {t("ws22.pc.custody.13")}{" "}
        <span className="rounded-full bg-muted px-2 text-xs tabular-nums text-muted-foreground">
          {log.length}
        </span>
      </summary>
      <ol className="space-y-2 border-t px-4 py-3 text-sm">
        {log.map((l, i) => (
          <li key={i} className="relative flex flex-wrap gap-x-2 border-s-2 border-primary/20 ps-3">
            <span className="font-medium">{ACTION[l.action] ?? l.action}</span>
            <span>— {l.actor}</span>
            <span className="text-xs text-muted-foreground">{fmt(l.at)}</span>
            {l.reason && <span className="w-full text-muted-foreground">«{l.reason}»</span>}
          </li>
        ))}
      </ol>
    </details>
  );
}

const PAGE = 20;
export function CustodyList({
  orgId,
  me,
  open,
  onNew,
  orgName,
}: {
  orgId: string;
  me: PcMe;
  open: (id: string) => void;
  onNew?: (() => void) | undefined;
  orgName: string;
}) {
  const t = useT();
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const [school, setSchool] = useState("");
  const [mine, setMine] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(0);
  const args = {
    _org: orgId,
    _status: status || null,
    _q: q || null,
    _school: school || null,
    _mine: mine,
    _from: from || null,
    _to: to || null,
  };
  const list = useQuery({
    queryKey: ["pc-custodies", args, page],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_custody_list", {
        ...args,
        _limit: PAGE,
        _offset: page * PAGE,
      });
      if (error) throw error;
      return data as { total: number; rows: Row[] };
    },
  });
  async function exp(kind: "xlsx" | "pdf" | "print") {
    const { data, error } = await db.rpc("pc_custody_list", {
      ...args,
      _limit: 5000,
      _offset: 0,
    });
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const rows = (data.rows as Row[]).map((c) => [
      c.ref,
      c.holder,
      c.school,
      c.purpose,
      C_STATUS[c.status] ?? c.status,
      Number(c.amount),
      Number(c.bal.spent),
      Number(c.bal.pending),
      Number(c.bal.book),
      day(c.settle_due),
    ]);
    const meta = {
      title: t("ws22.pc.custody.14"),
      school: orgName,
      filters: [
        status && t("ws22.mt.requests.5", { status: C_STATUS[status] ?? status }),
        q && t("ws22.mt.requests.13", { p: q }),
        mine ? t("ws22.pc.custody.15") : "",
      ].filter(Boolean) as string[],
    };
    const h = [
      t("ws22.mt.requests.20"),
      t("ws22.pc.archive.2"),
      t("ws22.mt.requests.22"),
      t("ws22.pc.archive.8"),
      t("ws22.mt.requests.26"),
      t("ws22.pc.archive.3"),
      t("ws22.pc.custody.16"),
      t("ws22.pc.custody.17"),
      t("ws22.pc.custody.18"),
      t("ws22.pc.custody.19"),
    ];
    if (kind === "xlsx") exportXlsx(meta, h, rows);
    else if (kind === "pdf") await exportPdf(meta, h, rows);
    else {
      if (!rows.length) {
        toast.error(t("ws22.pc.exportbuttons.1"));
        return;
      }
      try {
        printReport(meta, h, rows);
      } catch (e) {
        toast.error(arabicError(e));
      }
    }
  }
  const total = list.data?.total ?? 0;
  const sums = (list.data?.rows ?? []).reduce(
    (a, c) => ({
      amount: a.amount + Number(c.amount),
      book: a.book + Number(c.bal.book),
      avail: a.avail + Number(c.bal.available),
    }),
    { amount: 0, book: 0, avail: 0 },
  );
  return (
    <div className="space-y-3">
      <Toolbar
        actions={
          <>
            {me.caps.export && (
              <>
                <Button size="sm" variant="outline" onClick={() => void exp("xlsx")}>
                  <Download className="size-4" />
                  Excel
                </Button>
                <Button size="sm" variant="outline" onClick={() => void exp("pdf")}>
                  <FileText className="size-4" />
                  PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => void exp("print")}>
                  <Printer className="size-4" />
                  {tl("طباعة")}
                </Button>
              </>
            )}
            {onNew && (
              <Button size="sm" onClick={onNew}>
                <Plus className="size-4" />
                {canAddCustody(me) ? t("ws22.pc.custody.20") : t("ws22.pc.custody.21")}
              </Button>
            )}
          </>
        }
      >
        <SearchBox
          placeholder={t("ws22.pc.custody.22")}
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(0);
          }}
        />
        <Field label={t("ws22.mt.requests.26")}>
          <select
            className={selectCls("w-44", true)}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("ws22.pc.custody.23")}</option>
            <option value="open">{t("ws22.pc.custody.24")}</option>
            <option value="overdue">{t("ws22.pc.custody.25")}</option>
            <option value="past">{t("ws22.pc.custody.26")}</option>
            {Object.entries(C_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {me.schools.length > 1 && (
          <Field label={t("ws22.mt.requests.22")}>
            <select
              className={selectCls("w-40", true)}
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                setPage(0);
              }}
            >
              <option value="">{t("ws22.mt.requests.33")}</option>
              {me.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <DateRange
          from={from}
          to={to}
          setFrom={(v) => {
            setFrom(v);
            setPage(0);
          }}
          setTo={(v) => {
            setTo(v);
            setPage(0);
          }}
        />
        <label className="flex h-9 items-center gap-1.5 text-sm">
          <input
            type="checkbox"
            checked={mine}
            onChange={(e) => {
              setMine(e.target.checked);
              setPage(0);
            }}
          />{" "}
          {t("ws22.pc.custody.15")}
        </label>
      </Toolbar>
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.rows.length ? (
        <EmptyState
          title={t("ws22.pc.custody.27")}
          hint={onNew ? t("ws22.pc.custody.28") : t("ws22.pc.custody.29")}
        />
      ) : (
        <TableCard
          caption={
            <>
              <span>
                <b className="text-foreground tabular-nums">{total}</b> {t("ws22.pc.custody.30")}
              </span>
              <span>{t("ws22.pc.custody.31", { amount: sar(sums.amount) })}</span>
              <span>{t("ws22.pc.custody.32", { book: sar(sums.book) })}</span>
              <span>
                {t("ws22.pc.custody.33")} <b className="text-foreground">{sar(sums.avail)}</b>
              </span>
            </>
          }
        >
          <table className="w-full text-sm">
            <thead className={THEAD}>
              <tr>
                {[
                  t("ws22.mt.requests.20"),
                  t("ws22.pc.archive.2"),
                  t("ws22.mt.requests.22"),
                  t("ws22.pc.archive.8"),
                  t("ws22.mt.requests.26"),
                ].map((h) => (
                  <th key={h} className={TH}>
                    {h}
                  </th>
                ))}
                {[t("ws22.pc.archive.3"), t("ws22.pc.custody.18"), t("ws22.pc.custody.33")].map(
                  (h) => (
                    <th key={h} className={THN}>
                      {h}
                    </th>
                  ),
                )}
                <th className={TH}>{t("ws22.pc.archive.11")}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.rows.map((c) => (
                <tr key={c.id} className={TRC} onClick={() => open(c.id)}>
                  <td className={`${TD} font-mono text-xs`}>{c.ref}</td>
                  <td className={`${TD} font-medium`}>{c.holder}</td>
                  <td className={TD}>{c.school}</td>
                  <td className={`${TD} max-w-56 truncate`}>{c.purpose}</td>
                  <td className={TD}>
                    <span className="flex flex-wrap gap-1">
                      <Pill tone={TONE[c.status] ?? "muted"}>{C_STATUS[c.status]}</Pill>
                      {c.overdue && <Pill tone="bad">{t("ws22.mt.opshome.7")}</Pill>}
                    </span>
                  </td>
                  <td className={TDN}>{sar(c.amount)}</td>
                  <td className={TDN}>{sar(c.bal.book)}</td>
                  <td className={`${TDN} font-semibold`}>{sar(c.bal.available)}</td>
                  <td className={`${TD} whitespace-nowrap`}>{day(c.settle_due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableCard>
      )}
      <Pager page={page} total={total} size={PAGE} setPage={setPage} />
    </div>
  );
}

export function CustodyForm({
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
  const custodyCreateSchools =
    me.custody_create_schools ?? (me.is_owner || me.caps.disburse ? me.create_schools : []);
  const createSchools = me.schools.filter((s) => custodyCreateSchools.includes(s.id));
  const canOthers = canAddCustody(me);
  const [school, setSchool] = useState<string>(initial?.school_id ?? createSchools[0]?.id ?? "");
  const [unit, setUnit] = useState<"branch" | "mt_bus" | "mt_school">("branch");
  const [holder, setHolder] = useState<string[]>(
    initial?.holder_id ? [initial.holder_id] : canOthers ? [] : [me.me],
  );
  const [extra, setExtra] = useState<string[]>(initial?.school_ids ?? []);
  const [purpose, setPurpose] = useState(initial?.purpose ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [due, setDue] = useState(initial?.settle_due ?? "");
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const [ctype, setCtype] = useState("");
  const [dueMode, setDueMode] = useState<"date" | "week" | "month" | "other">("date");
  const [days, setDays] = useState("");
  const meta = () => (ctype ? { custody_type: ctype } : {});
  /** Periodic settlement sets the first settlement date one period from today (Riyadh). */
  const setPeriod = (m: typeof dueMode, n = days) => {
    setDueMode(m);
    setErr((e) => {
      if (!e["due"]) return e;
      const x = { ...e };
      delete x["due"];
      return x;
    });
    if (m === "date") return;
    const d = new Date(`${todayRiyadh()}T00:00:00Z`);
    if (m === "week") d.setUTCDate(d.getUTCDate() + 7);
    else if (m === "month") d.setUTCMonth(d.getUTCMonth() + 1);
    else {
      const k = Math.floor(Number(n));
      if (!(k > 0)) {
        setDue("");
        return;
      }
      d.setUTCDate(d.getUTCDate() + k);
    }
    setDue(d.toISOString().slice(0, 10));
  };
  const inv = useInvalidate();
  // The org owner creates and approves in one step for a chosen branch + procurement officer (pc_custody_save_approve).
  const ownerDirect = me.is_owner && !initial;
  // Errors sit beside their fields; entered values stay as typed while the user corrects them. The server still decides.
  const [err, setErr] = useState<Record<string, string>>({});
  const clr = (k: string) =>
    setErr((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  const invalid = (direct: boolean) => {
    const e: Record<string, string> = {};
    if (!school) e["school"] = t("ws22.pc.custody.34");
    if (direct ? !holder[0] || holder[0] === me.me : canOthers && !holder[0])
      e["holder"] = direct ? t("ws22.pc.custody.35") : t("ws22.pc.custody.37");
    if (!initial && !ctype) e["ctype"] = tl("اختر نوع العهدة");
    if (!(Number(amount) > 0)) e["amount"] = tl("أدخل قيمة العهدة بمبلغ أكبر من صفر");
    if (!purpose.trim()) e["purpose"] = tl("اكتب الغرض من العهدة");
    if (!due) e["due"] = tl("حدّد موعد التسوية");
    else if (due < todayRiyadh()) e["due"] = tl("موعد التسوية يجب ألا يسبق اليوم");
    setErr(e);
    if (Object.keys(e).length) toast.error(tl("راجع الحقول المحددة بالأحمر"));
    return Object.keys(e).length > 0;
  };
  async function saveApprove() {
    if (invalid(true)) return;
    setBusy(true);
    const { data, error } = await db.rpc("pc_custody_save_approve", {
      _org: orgId,
      _school: school,
      _school_ids: extra.filter((x) => x !== school),
      _holder: holder[0],
      _purpose: purpose,
      _amount: Number(amount),
      _due: due || null,
      _key: key,
    });
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      return;
    }
    const me2 = await saveCustodyMeta(data as string, meta());
    if (me2) toast.error(arabicError(me2));
    toast.success(t("ws22.pc.custody.36"));
    inv();
    onDone(data as string);
  }
  async function save(submit: boolean) {
    if (invalid(false)) return;
    setBusy(true);
    const { data, error } = await db.rpc("pc_custody_save", {
      _org: orgId,
      _id: initial?.id ?? null,
      _school: school,
      _school_ids: extra.filter((x) => x !== school),
      _holder: holder[0] ?? me.me,
      _purpose: purpose,
      _amount: Number(amount),
      _due: due || null,
      _rev: initial?.rev ?? 0,
      _key: initial ? null : key,
    });
    if (error) {
      setBusy(false);
      toast.error(arabicError(error));
      return;
    }
    const id = data as string;
    if (!initial) {
      const me2 = await saveCustodyMeta(id, meta());
      if (me2) toast.error(arabicError(me2));
    }
    if (submit) {
      const g = await db.rpc("pc_custody_get", { _id: id });
      if (
        g.error ||
        !(await run(
          db.rpc("pc_custody_action", {
            _id: id,
            _action: "submit",
            _rev: g.data.rev,
            _reason: null,
          }),
          t("ws22.pc.custody.38"),
        ))
      ) {
        setBusy(false);
        inv();
        onDone(id);
        return;
      }
    } else toast.success(t("ws22.pc.custody.39"));
    setBusy(false);
    inv();
    onDone(id);
  }
  if (!createSchools.length)
    return <EmptyState title={t("ws22.pc.custody.40")} hint={t("ws22.pc.custody.41")} />;
  return (
    <FormCard
      className="max-w-none"
      title={
        initial
          ? t("ws22.pc.custody.42", { ref: initial.ref })
          : canOthers
            ? t("ws22.pc.custody.20")
            : t("ws22.pc.custody.43")
      }
      subtitle={ownerDirect ? t("ws22.pc.custody.44") : t("ws22.pc.custody.45")}
    >
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <FormSection title={tl("بيانات العهدة")} desc={tl("الحقول المعلّمة بنجمة مطلوبة")}>
          <FField label={t("ws22.pc.custody.46")} required error={err["school"]}>
            <select
              className={selectCls()}
              value={unit === "branch" ? school : unit}
              onChange={(e) => {
                const v = e.target.value;
                setHolder([]);
                clr("school");
                if (v === "mt_bus" || v === "mt_school") setUnit(v);
                else {
                  setUnit("branch");
                  setSchool(v);
                }
              }}
            >
              <optgroup label={t("ws22.pc.custody.47")}>
                {createSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
              {canOthers && (
                <optgroup label={t("ws22.pc.custody.48")}>
                  <option value="mt_bus">{t("ws22.mt.shared.2")}</option>
                  <option value="mt_school">{t("ws22.mt.shared.1")}</option>
                </optgroup>
              )}
            </select>
          </FField>
          {unit !== "branch" && (
            <FField label={t("ws22.pc.custody.49")} required>
              <select
                className={selectCls()}
                value={school}
                onChange={(e) => setSchool(e.target.value)}
              >
                {createSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </FField>
          )}
          {!initial && (
            <FField
              label={tl("نوع العهدة")}
              required
              error={err["ctype"]}
              hint={tl("مستدامة: تُعزَّز دوريًا · استثنائية: لغرض محدد")}
            >
              <select
                aria-label={tl("نوع العهدة")}
                className={selectCls()}
                value={ctype}
                onChange={(e) => {
                  setCtype(e.target.value);
                  clr("ctype");
                }}
              >
                <option value="">{tl("— اختر —")}</option>
                <option value="sustainable">{tl("مستدامة")}</option>
                <option value="exceptional">{tl("استثنائية")}</option>
              </select>
            </FField>
          )}
          <FField label={t("ws22.pc.custody.50")} required error={err["amount"]}>
            <Input
              inputMode="decimal"
              dir="ltr"
              className="text-end"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                clr("amount");
              }}
              placeholder="0.00"
            />
          </FField>
          <FField
            label={t("ws22.pc.archive.8")}
            required
            error={err["purpose"]}
            className="sm:col-span-2"
          >
            <Textarea
              aria-label={t("ws22.pc.archive.8")}
              value={purpose}
              onChange={(e) => {
                setPurpose(e.target.value);
                clr("purpose");
              }}
              rows={2}
            />
          </FField>
        </FormSection>
        <div className="space-y-5">
          <FormSection title={tl("المسؤول عن العهدة")} cols={1}>
            {canOthers ? (
              <FField
                group
                label={
                  unit === "branch"
                    ? t("ws22.pc.custody.52")
                    : unit === "mt_bus"
                      ? t("ws22.pc.custody.53")
                      : t("ws22.pc.custody.54")
                }
                required
                error={err["holder"]}
              >
                <PeoplePicker
                  key={unit + school}
                  purpose={
                    unit === "mt_bus"
                      ? "pc_holder_mt_bus"
                      : unit === "mt_school"
                        ? "pc_holder_mt_school"
                        : "pc_holder"
                  }
                  school={unit === "branch" ? school || null : null}
                  org={orgId}
                  value={holder}
                  onChange={(v) => {
                    setHolder(v);
                    clr("holder");
                  }}
                  single
                  label={
                    unit === "branch"
                      ? t("ws22.pc.custody.52")
                      : unit === "mt_bus"
                        ? t("ws22.pc.custody.53")
                        : t("ws22.pc.custody.54")
                  }
                  compact
                />
              </FField>
            ) : (
              <p className="text-sm text-muted-foreground">{t("ws22.pc.custody.55")}</p>
            )}
          </FormSection>
          <FormSection title={tl("التسوية والفروع المستفيدة")}>
            <FField
              group
              label={t("ws22.pc.custody.19")}
              required
              error={err["due"]}
              hint={dueMode !== "date" && due ? `${tl("أول تسوية")}: ${due}` : undefined}
            >
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  aria-label={tl("طريقة التسوية")}
                  className={selectCls()}
                  value={dueMode}
                  onChange={(e) => setPeriod(e.target.value as typeof dueMode)}
                >
                  <option value="date">{tl("تاريخ محدد")}</option>
                  <option value="week">{tl("دوري: أسبوعي")}</option>
                  <option value="month">{tl("دوري: شهري")}</option>
                  <option value="other">{tl("دوري: مدة أخرى")}</option>
                </select>
                {dueMode === "date" ? (
                  <Input
                    type="date"
                    aria-label={t("ws22.pc.custody.19")}
                    min={todayRiyadh()}
                    value={due}
                    onChange={(e) => {
                      setDue(e.target.value);
                      clr("due");
                    }}
                  />
                ) : dueMode === "other" ? (
                  <Input
                    aria-label={tl("عدد الأيام")}
                    inputMode="numeric"
                    placeholder={tl("عدد الأيام")}
                    value={days}
                    onChange={(e) => {
                      setDays(e.target.value);
                      setPeriod("other", e.target.value);
                    }}
                  />
                ) : null}
              </div>
            </FField>
            {me.schools.length > 1 && (
              <FField group label={t("ws22.pc.custody.51")}>
                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1 text-sm">
                  {me.schools
                    .filter((s) => s.id !== school)
                    .map((s) => (
                      <label key={s.id} className="flex min-h-8 items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={extra.includes(s.id)}
                          onChange={(e) =>
                            setExtra(
                              e.target.checked ? [...extra, s.id] : extra.filter((x) => x !== s.id),
                            )
                          }
                        />
                        {s.name}
                      </label>
                    ))}
                </div>
              </FField>
            )}
          </FormSection>
        </div>
      </div>
      <div
        className="grid grid-cols-2 gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3"
        data-testid="custody-summary"
      >
        <div>
          <div className="text-xs text-muted-foreground">{tl("نوع العهدة")}</div>
          <div className="mt-0.5 font-bold">
            {initial
              ? (CTYPE()[String(initial.custody_type ?? "")] ?? tl("غير محدد"))
              : ctype
                ? CTYPE()[ctype]
                : "—"}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{tl("قيمة العهدة")}</div>
          <div className="mt-0.5 text-lg font-bold tabular-nums text-primary">
            {sar(Number(amount) || 0)}
          </div>
        </div>
      </div>
      <FormActions>
        {ownerDirect ? (
          <Button disabled={busy} onClick={() => void saveApprove()}>
            {t("ws22.pc.custody.56")}
          </Button>
        ) : (
          <Button disabled={busy} onClick={() => void save(true)}>
            {t("ws22.pc.custody.57")}
          </Button>
        )}
        <Button disabled={busy} variant="outline" onClick={() => void save(false)}>
          {t("ws22.pc.custody.58")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("ws22.mt.needpanel.23")}
        </Button>
      </FormActions>
    </FormCard>
  );
}

function DisburseForm({ c, onDone }: { c: Row; onDone: () => void }) {
  const t = useT();
  const [method, setMethod] = useState("transfer");
  const [ext, setExt] = useState("");
  const [doc, setDoc] = useState(todayRiyadh());
  const [note, setNote] = useState("");
  const [file, setFile] = useState("");
  const [busy, setBusy] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const inv = useInvalidate();
  const fs = files(c.files);
  return (
    <ActionBox title={t("ws22.pc.custody.59", { amount: sar(c.amount) })}>
      <p className="text-xs text-muted-foreground">
        {tl("يُسجَّل الصرف باسمك ووقت العملية في سجل الحركات.")}
      </p>
      <FormSection title={tl("بيانات الصرف")} cols={3}>
        <FField label={t("ws22.pc.custody.60")} required>
          <select
            className={selectCls()}
            value={method}
            onChange={(e) => setMethod(e.target.value)}
          >
            {Object.entries(METHOD).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </FField>
        <FField
          label={t("ws22.pc.custody.61")}
          required={method !== "cash"}
          hint={method === "cash" ? tl("اختياري للصرف النقدي") : undefined}
        >
          <Input value={ext} onChange={(e) => setExt(e.target.value)} />
        </FField>
        <FField label={t("ws22.pc.custody.63")} required>
          <Input
            type="date"
            max={todayRiyadh()}
            value={doc}
            onChange={(e) => setDoc(e.target.value)}
          />
        </FField>
        <FField label={t("ws22.pc.custody.64")} className="sm:col-span-2 lg:col-span-3">
          <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </FField>
      </FormSection>
      <FormSection title={tl("إثبات الصرف")} desc={tl("اختياري")} cols={1}>
        <div className="flex flex-wrap items-center gap-2">
          <Uploader
            label={t("ws22.pc.custody.66")}
            create={async (f) => {
              const { data, error } = await db.rpc("create_pc_file", {
                _entity: "custody",
                _id: c.id,
                _name: f.name,
                _mime: f.type,
                _size: f.size,
              });
              if (error) throw error;
              return data[0];
            }}
            release={(id) => db.rpc("pc_file_remove", { _file: id })}
            onDone={inv}
          />
          {fs.length > 0 && (
            <select
              className={selectCls("max-w-sm")}
              value={file}
              onChange={(e) => setFile(e.target.value)}
              aria-label={t("ws22.pc.custody.67")}
            >
              <option value="">{tl("— بدون إثبات —")}</option>
              {fs.map((f: Row) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </FormSection>
      <FormActions>
        <Button
          disabled={busy || (method !== "cash" && !ext.trim())}
          onClick={async () => {
            if (
              !(await ask(
                t("ws22.pc.custody.70", {
                  amount: sar(c.amount),
                  holder: c.holder,
                }),
              ))
            )
              return;
            setBusy(true);
            const ok = await run(
              db.rpc("pc_disburse", {
                _id: c.id,
                _rev: c.rev,
                _method: method,
                _external_ref: ext || null,
                _file: file || null,
                _doc_date: doc,
                _note: note || null,
                _key: key,
              }),
              t("ws22.pc.custody.71"),
            );
            setBusy(false);
            if (ok) {
              inv();
              onDone();
            }
          }}
        >
          {t("ws22.pc.custody.69")}
        </Button>
      </FormActions>
    </ActionBox>
  );
}

export function CustodyDetail({
  id,
  me,
  orgName,
  back,
  openExpense,
  newExpense,
  ops,
}: {
  id: string;
  me: PcMe;
  orgName: string;
  back: () => void;
  openExpense: (id: string) => void;
  newExpense: (custody: string) => void;
  ops?: (c: Row) => React.ReactNode;
}) {
  const t = useT();
  const q = useQuery({
    queryKey: ["pc-custody", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_custody_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const [editing, setEditing] = useState(false);
  const [disb, setDisb] = useState(false);
  const inv = useInvalidate();
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const c = q.data!;
  if (editing)
    return (
      <CustodyForm
        orgId={c.org_id}
        me={me}
        initial={c}
        onDone={() => {
          setEditing(false);
          inv();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  const act = async (
    action: string,
    msg: string,
    needReason = false,
    exception?: string | null,
  ) => {
    let reason: string | null = null;
    if (needReason) {
      reason = await askText(t("ws22.pc.custody.72"), { required: true });
      if (!reason) return;
    }
    if (
      await run(
        db.rpc("pc_custody_action", {
          _id: c.id,
          _action: action,
          _rev: c.rev,
          _reason: reason,
          _exception: exception ?? null,
        }),
        msg,
      )
    )
      inv();
  };
  async function approve() {
    let exc: string | null = null;
    if (c.overdue_count > 0 && me.settings?.block_overdue) {
      exc = await askText(t("ws22.pc.custody.73", { overdue_count: c.overdue_count }), {
        required: true,
      });
      if (!exc) return;
    } else if (!(await ask(t("ws22.pc.custody.74", { amount: sar(c.amount), holder: c.holder }))))
      return;
    await act("approve", t("ws22.pc.custody.75"), false, exc);
  }
  async function statement(kind: "xlsx" | "pdf" | "print") {
    const rows = (c.moves as Row[]).map((m) => [
      day(m.at),
      MOVE[m.kind] ?? m.kind,
      m.ref,
      m.note ?? "",
      Number(m.amount),
      Number(m.balance),
    ]);
    const meta = {
      title: t("ws22.pc.custody.76", { ref: c.ref }),
      school: orgName,
      filters: [
        t("ws22.pc.custody.77", { holder: c.holder }),
        t("ws22.pc.custody.78", { school: c.school }),
      ],
      note: t("ws22.pc.custody.79", {
        book: sar(c.bal.book),
        pending: sar(c.bal.pending),
      }),
    };
    const h = [
      t("ws22.mt.requests.29"),
      t("ws22.pc.custody.80"),
      t("ws22.mt.requests.20"),
      t("ws22.pc.custody.81"),
      t("ws22.pc.archive.3"),
      t("ws22.pc.custody.18"),
    ];
    if (kind === "xlsx") exportXlsx(meta, h, rows);
    else if (kind === "pdf") await exportPdf(meta, h, rows);
    else {
      try {
        printReport(meta, h, rows);
      } catch (e) {
        toast.error(arabicError(e));
      }
    }
  }
  const ack = (c.moves as Row[]).filter(
    (m) => ["disburse", "topup", "carry_in"].includes(m.kind) && !m.ack_at,
  );
  return (
    <div className="space-y-4">
      <BackLink onClick={back} label={t("ws22.pc.custody.82")} />
      <DetailHeader
        refText={c.ref}
        title={c.purpose}
        status={
          <>
            <Pill tone={TONE[c.status] ?? "muted"}>{C_STATUS[c.status]}</Pill>
            {c.overdue && <Pill tone="bad">{t("ws22.pc.custody.83")}</Pill>}
          </>
        }
        facts={[
          [t("ws22.pc.archive.2"), c.holder],
          [t("ws22.mt.requests.22"), c.school],
          [
            t("ws22.pc.archive.3"),
            <b key="a" className="tabular-nums">
              {sar(c.amount)}
            </b>,
          ],
          [t("ws22.pc.custody.19"), day(c.settle_due)],
          [t("ws22.pc.custody.84"), c.creator],
          ...(c.schools?.filter((n: string) => n !== c.school).length
            ? [
                [
                  t("ws22.pc.custody.85"),
                  c.schools.filter((n: string) => n !== c.school).join(t("ws22.mt.opshome.12")),
                ] as [string, React.ReactNode],
              ]
            : []),
          ...(c.decider
            ? [
                [
                  t("ws22.pc.custody.86"),
                  `${c.decider} — ${fmt(c.decided_at)}${c.decision_reason ? ` «${c.decision_reason}»` : ""}`,
                ] as [string, React.ReactNode],
              ]
            : []),
        ]}
        actions={
          <>
            {c.can.edit && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                {t("ws22.mt.requests.198")}
              </Button>
            )}
            {c.can.submit && (
              <Button size="sm" onClick={() => void act("submit", t("ws22.pc.custody.88"))}>
                {t("ws22.pc.custody.87")}
              </Button>
            )}
            {c.can.decide && (
              <>
                <Button size="sm" onClick={() => void approve()}>
                  {t("ws22.pc.custody.89")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void act("return", t("ws22.pc.custody.90"), true)}
                >
                  {t("ws22.mt.shared.32")}
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => void act("reject", t("ws22.pc.custody.92"), true)}
                >
                  {t("ws22.pc.custody.91")}
                </Button>
              </>
            )}
            {c.can.disburse && !disb && (
              <Button size="sm" onClick={() => setDisb(true)}>
                {t("ws22.pc.custody.93")}
              </Button>
            )}
            {c.can.cancel && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void act("cancel", t("ws22.pc.custody.94"), true)}
              >
                {t("ws22.mt.needpanel.23")}
              </Button>
            )}
            {c.can.expense && (
              <Button size="sm" onClick={() => newExpense(c.id)}>
                <Plus className="size-4" />
                {t("ws22.pc.custody.95")}
              </Button>
            )}
          </>
        }
      >
        {c.overdue_exception && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm">
            {t("ws22.pc.custody.96", {
              overdue_exception: c.overdue_exception,
            })}
          </p>
        )}
        {c.status === "submitted" && !c.can.decide && me.caps.approve && (
          <p className="text-xs text-muted-foreground">
            {t("ws22.pc.custody.97")} {me.limit != null ? sar(me.limit) : ""})
          </p>
        )}
      </DetailHeader>
      {c.can.ack && ack.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-warning/50 bg-warning/10 p-4 text-sm">
          <span>
            {t("ws22.pc.custody.98", {
              amount: sar(ack.reduce((s, m) => s + Number(m.amount), 0)),
            })}
          </span>
          {ack.map((m) => (
            <Button
              key={m.id}
              size="sm"
              onClick={async () => {
                if (await run(db.rpc("pc_ack", { _move: m.id }), t("ws22.pc.custody.100"))) inv();
              }}
            >
              {t("ws22.pc.custody.99", { amount: sar(m.amount) })}
            </Button>
          ))}
        </div>
      )}
      {disb && <DisburseForm c={c} onDone={() => setDisb(false)} />}
      {["disbursed", "settling", "closed"].includes(c.status) && <Balances bal={c.bal} />}
      <CustodyExtra id={c.id} orgId={c.org_id} purpose={c.purpose} due={c.settle_due} />
      {ops?.(c)}
      {Number(me.settings?.low_balance ?? 0) > 0 &&
        c.status === "disbursed" &&
        Number(c.bal.available) <= Number(me.settings!.low_balance) && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm">
            {t("ws22.pc.custody.101", {
              low_balance: sar(me.settings!.low_balance),
            })}
          </p>
        )}
      <Panel
        title={t("ws22.pc.custody.102")}
        count={c.moves.length}
        flush
        actions={
          c.moves.length > 0 && me.caps.export ? (
            <>
              <Button size="sm" variant="outline" onClick={() => void statement("xlsx")}>
                <Download className="size-4" />
                Excel
              </Button>
              <Button size="sm" variant="outline" onClick={() => void statement("pdf")}>
                <FileText className="size-4" />
                PDF
              </Button>
              <Button size="sm" variant="outline" onClick={() => void statement("print")}>
                <Printer className="size-4" />
                {tl("طباعة")}
              </Button>
            </>
          ) : undefined
        }
      >
        {!c.moves.length ? (
          <p className="p-4 text-sm text-muted-foreground">{t("ws22.pc.custody.103")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={THEAD}>
                <tr>
                  {[
                    t("ws22.mt.requests.29"),
                    t("ws22.pc.custody.80"),
                    t("ws22.mt.requests.20"),
                    t("ws22.pc.custody.81"),
                    t("ws22.pc.custody.104"),
                  ].map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                  <th className={THN}>{t("ws22.pc.archive.3")}</th>
                  <th className={THN}>{t("ws22.pc.custody.18")}</th>
                  <th className={TH}>{t("ws22.pc.custody.67")}</th>
                </tr>
              </thead>
              <tbody>
                {(c.moves as Row[]).map((m) => (
                  <tr key={m.id} className={TR}>
                    <td className={`${TD} whitespace-nowrap`}>{fmt(m.at)}</td>
                    <td className={TD}>
                      {MOVE[m.kind] ?? m.kind}
                      {m.method ? ` (${METHOD[m.method] ?? m.method})` : ""}
                    </td>
                    <td className={`${TD} font-mono text-xs`}>
                      {m.expense_id ? (
                        <button className="text-primary" onClick={() => openExpense(m.expense_id)}>
                          {m.ref}
                        </button>
                      ) : (
                        m.ref
                      )}
                    </td>
                    <td className={TD}>
                      {m.note ?? m.external_ref ?? ""}
                      {m.ack_at ? (
                        <span className="ms-1 text-xs text-muted-foreground">
                          {t("ws22.pc.custody.105")}
                        </span>
                      ) : (
                        ""
                      )}
                    </td>
                    <td className={TD}>{m.actor}</td>
                    <td className={`${TDN} ${Number(m.amount) < 0 ? "text-destructive" : ""}`}>
                      {sar(m.amount)}
                    </td>
                    <td className={`${TDN} font-semibold`}>{sar(m.balance)}</td>
                    <td className={TD}>
                      {m.file && (
                        <button className="text-primary" onClick={() => void openFile(m.file)}>
                          {m.file.name}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {c.expenses.length > 0 && (
        <Panel title={t("ws22.pc.custody.106")} count={c.expenses.length} flush>
          <ul className="divide-y text-sm">
            {(c.expenses as Row[]).map((e) => (
              <li
                key={e.id}
                className="flex cursor-pointer flex-wrap items-center gap-2 px-4 py-2.5 hover:bg-muted/40"
                onClick={() => openExpense(e.id)}
              >
                <span className="font-mono text-xs">{e.ref}</span>
                <span className="font-medium">{e.description}</span>
                <span className="text-muted-foreground">
                  {e.supplier}
                  {e.invoice_no ? ` · ${e.invoice_no}` : ""}
                </span>
                <span className="ms-auto tabular-nums">{sar(e.total)}</span>
                <Pill tone={TONE[e.status] ?? "muted"}>
                  {e.status === "approved"
                    ? t("ws22.pc.custody.107")
                    : e.status === "draft"
                      ? t("ws22.pc.custody.108")
                      : e.status === "returned"
                        ? t("ws22.pc.custody.109")
                        : e.status === "rejected"
                          ? t("ws22.pc.custody.110")
                          : e.status === "cancelled"
                            ? t("ws22.mt.needpanel.6")
                            : t("ws22.pc.custody.8")}
                </Pill>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {c.files.length > 0 && (
        <Panel title={t("ws22.mt.requests.169")} count={c.files.length}>
          <FileList files={files(c.files)} />
        </Panel>
      )}
      <LogList log={c.log} />
    </div>
  );
}
