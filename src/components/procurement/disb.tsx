import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Check,
  CheckCircle2,
  Clock3,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { ExportButtons } from "@/components/procurement/export-buttons";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ask, askText } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Pill } from "@/components/admin/shared";
import {
  BackLink,
  DateRange,
  DetailHeader,
  FField,
  Field,
  FormCard,
  FormSection,
  Panel,
  SearchBox,
  Stat,
  StatGrid,
  Toolbar,
  TableCard,
  TD,
  TDN,
  TH,
  THEAD,
  THN,
  TR,
  TRC,
} from "@/components/procurement/ui";
import {
  disbDisplayStatus,
  disbMatchesSearch,
  disbSelectedRows,
  disbToggleAll,
  loadDisbRows,
} from "@/components/procurement/disb-model";
import { fmt, fmtPrint, sar, type PcMe, type Row } from "@/components/procurement/shared";
import { arabicError } from "@/lib/session";
import { tl } from "@/i18n";
import { getLang } from "@/i18n/core";
import { exportPagePdf, printPage } from "@/lib/export";
import { brandHeaderHtml, setExportBrandOverride } from "@/lib/export-brand";
import { useSchoolLogo } from "@/components/school-logo";

export const D_KIND = () =>
  ({
    invoice: tl("فاتورة"),
    quote: tl("عرض سعر"),
    gov: tl("مدفوعات حكومية"),
    dues: tl("مستحقات"),
  }) as Record<string, string>;
export const D_STATUS = () =>
  ({
    running: tl("جارية"),
    approved: tl("معتمد"),
    cancelled: tl("ملغى"),
  }) as Record<string, string>;
const L_STATUS = () =>
  ({
    pending: tl("بانتظار المراجعة"),
    approved: tl("معتمد"),
    rejected: tl("غير معتمد"),
    deleted: tl("محذوف"),
  }) as Record<string, string>;
const TONE: Record<string, "warn" | "ok" | "muted" | "bad"> = {
  running: "warn",
  approved: "ok",
  rejected: "bad",
  cancelled: "muted",
  pending: "warn",
  deleted: "bad",
};
const statusLabel = (r: Row) => {
  const s = disbDisplayStatus(r);
  return s === "rejected" ? tl("غير معتمد") : (D_STATUS()[s] ?? s);
};
const kindsLabel = (r: Row) =>
  ((r.kinds as string[] | undefined)?.length ? (r.kinds as string[]) : [r.kind])
    .map((k) => D_KIND()[k] ?? k)
    .join(" · ");
const placeLabel = (r: Row) =>
  r.target === "owner" ? tl("المالك") : (r.school ?? r.other_place ?? "—");
/** Field names follow the payment route: dues are paid to a bank account, the rest to a biller/invoice. */
export const fieldNames = (kind: string) =>
  kind === "dues"
    ? [tl("البنك"), tl("رقم الآيبان")]
    : kind === "gov"
      ? [tl("رقم المفوتر"), tl("رقم الفاتورة / السداد")]
      : [tl("رقم المفوتر"), tl("رقم الفاتورة")];
const ACTION = () =>
  ({
    submit: tl("تقديم الطلب"),
    line_approve: tl("اعتماد بند"),
    line_reject: tl("عدم اعتماد بند"),
    line_edit: tl("تعديل بند"),
    line_delete: tl("حذف بند"),
    approve: tl("اعتماد مدير النظام"),
    commission: tl("تعميد المحاسب"),
    paid: tl("تسجيل الدفع"),
    cancel: tl("إلغاء الطلب"),
  }) as Record<string, string>;

type Line = {
  kind: string;
  payee: string;
  ref_no: string;
  amount: string;
  description: string;
  due_date: string;
};
const blank = (): Line => ({
  kind: "",
  payee: "",
  ref_no: "",
  amount: "",
  description: "",
  due_date: "",
});
const num = (s: string) => {
  const n = Number(
    String(s)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
      .replace(/,/g, ""),
  );
  return Number.isFinite(n) ? n : 0;
};
const sel = "h-10 w-full rounded-md border bg-background px-3 text-sm";

export function DisbForm({
  orgId,
  me,
  onDone,
  onCancel,
}: {
  orgId: string;
  me: PcMe;
  onDone: (id: string) => void;
  onCancel: () => void;
}) {
  const [target, setTarget] = useState("");
  const [school, setSchool] = useState("");
  const [otherPlace, setOtherPlace] = useState("");
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());
  const total = Math.round(lines.reduce((a, l) => a + num(l.amount), 0) * 100) / 100;
  const up = (i: number, k: keyof Line, v: string) =>
    setLines((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  // Errors sit beside their fields and the typed values stay; the server still validates the request.
  const [err, setErr] = useState<Record<string, string>>({});
  const clr = (k: string) =>
    setErr((e) => {
      if (!e[k]) return e;
      const n = { ...e };
      delete n[k];
      return n;
    });
  const filled = lines.filter((l) => num(l.amount) > 0).length;
  async function submit() {
    if (busy) return;
    const e: Record<string, string> = {};
    if (!target) e["target"] = tl("اختر الجهة");
    if (target === "branch" && !school) e["school"] = tl("اختر الفرع");
    if (target === "branch" && school === "__other" && otherPlace.trim().length < 2)
      e["place"] = tl("اكتب المكان");
    lines.forEach((l, i) => {
      if (!l.kind) e[`kind${i}`] = tl("اختر نوع الطلب");
      if (!(num(l.amount) > 0)) e[`amount${i}`] = tl("أدخل مبلغ البند");
    });
    setErr(e);
    if (Object.keys(e).length) {
      toast.error(tl("راجع الحقول المحددة بالأحمر"));
      return;
    }
    setBusy(true);
    const { data, error } = await db.rpc("pc_disb_save", {
      _org: orgId,
      _d: {
        target,
        school_id: target === "branch" && school !== "__other" ? school : null,
        other_place: target === "branch" && school === "__other" ? otherPlace.trim() : null,
        lines: lines.map((l) => ({ ...l, amount: num(l.amount) })),
      },
      _key: key.current,
    });
    setBusy(false);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tl("قُدّم الطلب وحالته «جارية»"));
      onDone(data as string);
    }
  }
  return (
    <FormCard
      title={tl("طلب صرف جديد")}
      subtitle={tl("يظهر الطلب بالرقم نفسه للمحاسب ومدير النظام في «طلبات الصرف».")}
      wide
    >
      <FormSection title={tl("بيانات الطلب")} cols={3} desc={tl("الحقول المعلّمة بنجمة مطلوبة")}>
        <FField label={tl("الجهة")} required error={err["target"]}>
          <select
            aria-label={tl("الجهة")}
            className={sel}
            value={target}
            onChange={(e) => {
              setTarget(e.target.value);
              clr("target");
            }}
          >
            <option value="">{tl("— اختر —")}</option>
            <option value="branch">{tl("الفروع")}</option>
            <option value="owner">{tl("المالك")}</option>
          </select>
        </FField>
        {target === "branch" && (
          <FField label={tl("الفرع")} required error={err["school"]}>
            <select
              aria-label={tl("الفرع")}
              className={sel}
              value={school}
              onChange={(e) => {
                setSchool(e.target.value);
                clr("school");
                clr("place");
              }}
            >
              <option value="">{tl("— اختر الفرع —")}</option>
              {me.schools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value="__other">{tl("أخرى")}</option>
            </select>
          </FField>
        )}
        {target === "branch" && school === "__other" && (
          <FField label={tl("المكان")} required error={err["place"]}>
            <Input
              aria-label={tl("المكان")}
              value={otherPlace}
              onChange={(e) => {
                setOtherPlace(e.target.value);
                clr("place");
              }}
              placeholder={tl("اكتب مكان الفرع أو الجهة")}
              maxLength={200}
            />
          </FField>
        )}
      </FormSection>
      <FormSection
        title={tl("بنود الطلب")}
        cols={1}
        aside={
          <span className="rounded-full bg-background px-2 py-0.5 tabular-nums text-muted-foreground">
            {lines.length} {tl("بند")}
          </span>
        }
      >
        {lines.map((l, i) => {
          const [f1, f2] = fieldNames(l.kind);
          return (
            <fieldset key={i} className="min-w-0 rounded-xl border bg-card p-3">
              <legend className="flex items-center gap-2 px-1 text-sm font-semibold">
                {tl("البند")} {i + 1}
                <span
                  className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums"
                  data-testid={`disb-line-${i + 1}`}
                >
                  {sar(num(l.amount))}
                </span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <FField label={tl("نوع الطلب")} required error={err[`kind${i}`]}>
                  <select
                    aria-label={`${tl("نوع الطلب")} ${i + 1}`}
                    className={sel}
                    value={l.kind}
                    onChange={(e) => {
                      up(i, "kind", e.target.value);
                      clr(`kind${i}`);
                    }}
                  >
                    <option value="">{tl("— اختر —")}</option>
                    {Object.entries(D_KIND()).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </FField>
                <FField label={tl("الوصف")} className="sm:col-span-2 lg:col-span-2">
                  <Input
                    aria-label={`${tl("الوصف")} ${i + 1}`}
                    value={l.description}
                    onChange={(e) => up(i, "description", e.target.value)}
                  />
                </FField>
                <FField label={tl("المبلغ")} required error={err[`amount${i}`]}>
                  <Input
                    aria-label={`${tl("المبلغ")} ${i + 1}`}
                    inputMode="decimal"
                    dir="ltr"
                    className="text-end"
                    placeholder="0.00"
                    value={l.amount}
                    onChange={(e) => {
                      up(i, "amount", e.target.value);
                      clr(`amount${i}`);
                    }}
                  />
                </FField>
                <FField label={f1!}>
                  <Input
                    aria-label={`${f1} ${i + 1}`}
                    dir="ltr"
                    className="text-end"
                    value={l.payee}
                    onChange={(e) => up(i, "payee", e.target.value)}
                  />
                </FField>
                <FField label={f2!}>
                  <Input
                    aria-label={`${f2} ${i + 1}`}
                    dir="ltr"
                    className="text-end"
                    value={l.ref_no}
                    onChange={(e) => up(i, "ref_no", e.target.value)}
                  />
                </FField>
                <FField label={tl("تاريخ الاستحقاق")}>
                  <Input
                    aria-label={`${tl("تاريخ الاستحقاق")} ${i + 1}`}
                    type="date"
                    value={l.due_date}
                    onChange={(e) => up(i, "due_date", e.target.value)}
                  />
                </FField>
              </div>
              {lines.length > 1 && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2 text-destructive"
                  onClick={() => {
                    setLines((ls) => ls.filter((_, j) => j !== i));
                    setErr({});
                  }}
                >
                  <Trash2 className="size-4" />
                  {tl("إزالة البند")}
                </Button>
              )}
            </fieldset>
          );
        })}
        <div>
          <Button variant="outline" onClick={() => setLines((ls) => [...ls, blank()])}>
            <Plus className="size-4" />
            {tl("إضافة بند آخر")}
          </Button>
        </div>
      </FormSection>
      {/* the total follows every add / edit / removal of a line */}
      <div className="sticky bottom-2 z-10 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-primary/40 bg-card p-3 shadow-md sm:flex sm:flex-wrap">
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">
            {tl("إجمالي الطلب")} · {filled} {tl("من")} {lines.length} {tl("بند بمبلغ")}
          </div>
          <div
            className="text-xl font-bold tabular-nums text-primary"
            aria-live="polite"
            data-testid="disb-total"
          >
            {sar(total)}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 sm:ms-auto">
          <Button disabled={busy} onClick={() => void submit()}>
            {tl("تقديم الطلب")}
          </Button>
          <Button variant="outline" onClick={onCancel}>
            {tl("إلغاء")}
          </Button>
        </div>
      </div>
    </FormCard>
  );
}

export function DisbList({
  orgId,
  mine,
  open,
  onNew,
  title,
}: {
  orgId: string;
  mine: boolean;
  open: (id: string) => void;
  onNew?: (() => void) | undefined;
  title: string;
}) {
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [term, setTerm] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const q = useQuery({
    queryKey: ["pc-disb", orgId, mine, status],
    queryFn: () =>
      loadDisbRows<Row>(mine, async (own) => {
        const { data, error } = await db.rpc("pc_disb_list", {
          _org: orgId,
          _mine: own,
          _status: status || null,
        });
        if (error) throw error;
        return data as Row[];
      }),
  });
  const rows = (q.data ?? []).filter(
    (r) =>
      (!kind || ((r.kinds as string[] | undefined) ?? [r.kind]).includes(kind)) &&
      disbMatchesSearch(r, term) &&
      (!from || String(r.created_at).slice(0, 10) >= from) &&
      (!to || String(r.created_at).slice(0, 10) <= to),
  );
  const chosen = disbSelectedRows(rows, selected);
  const heads = [
    tl("رقم الطلب"),
    tl("نوع الطلب"),
    tl("الجهة"),
    tl("مقدّم الطلب"),
    tl("تاريخ الطلب"),
    tl("تاريخ الاعتماد"),
    tl("المبلغ المطلوب"),
    tl("المعتمد"),
    tl("الحالة"),
  ];
  const cells = (source: Row[] = rows, date: (d?: string | null) => string = fmt) =>
    source.map((r) => [
      r.ref,
      kindsLabel(r),
      placeLabel(r),
      r.creator ?? "",
      date(r.created_at),
      r.approved_at ? date(r.approved_at) : "",
      Number(r.requested_total),
      r.approved_total == null ? null : Number(r.approved_total),
      statusLabel(r),
    ]);
  const filters = [
    status && D_STATUS()[status],
    kind && D_KIND()[kind],
    term && term,
    from && `${tl("من")} ${from}`,
    to && `${tl("إلى")} ${to}`,
  ].filter(Boolean) as string[];
  const esc = (x: unknown) =>
    String(x ?? "").replace(
      /[&<>"]/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
    );
  function print(source: Row[] = rows, reportTitle = title) {
    if (!source.length) {
      toast.error(tl("لا توجد طلبات"));
      return;
    }
    const html = `${brandHeaderHtml()}<h2>${esc(reportTitle)}</h2>${filters.length ? `<p>${filters.map(esc).join(" · ")}</p>` : ""}<table><thead><tr>${heads.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${cells(
      source,
      fmtPrint,
    )
      .map(
        (c) =>
          `<tr>${c.map((x) => `<td>${esc(typeof x === "number" ? sar(x) : (x ?? "—"))}</td>`).join("")}</tr>`,
      )
      .join("")}</tbody></table>`;
    printPage(reportTitle, html);
  }
  const selectedTitle = `${title} — ${tl("الطلبات المحددة")}`;
  return (
    <div className="space-y-3">
      <Toolbar
        actions={
          <>
            <ExportButtons
              meta={{ title, filters }}
              headers={heads}
              rows={() => cells()}
              print={() => print()}
            />
            {onNew && (
              <Button size="sm" onClick={onNew}>
                <Plus className="size-4" />
                {tl("طلب صرف جديد")}
              </Button>
            )}
          </>
        }
      >
        <SearchBox
          placeholder={tl("رقم الطلب أو الوصف أو مقدّم الطلب أو الجهة")}
          value={term}
          onChange={setTerm}
        />
        <Field label={tl("الحالة")}>
          <select
            aria-label={tl("الحالة")}
            className="h-9 w-40 rounded-md border bg-background px-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{tl("كل الحالات")}</option>
            {Object.entries(D_STATUS()).map(([k2, v]) => (
              <option key={k2} value={k2}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label={tl("نوع الطلب")}>
          <select
            aria-label={tl("تصفية حسب نوع الطلب")}
            className="h-9 w-40 rounded-md border bg-background px-2 text-sm"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option value="">{tl("كل الأنواع")}</option>
            {Object.entries(D_KIND()).map(([k2, v]) => (
              <option key={k2} value={k2}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <DateRange from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </Toolbar>
      {chosen.length > 0 && (
        <div
          data-testid="disb-bulk-actions"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3"
        >
          <span className="me-auto text-sm font-semibold">
            {tl("تم تحديد")} {chosen.length} {tl("طلب")}
          </span>
          <ExportButtons
            meta={{
              title: selectedTitle,
              filters,
              note: tl("يشمل الطلبات المحددة فقط"),
            }}
            headers={heads}
            rows={() => cells(chosen)}
            print={() => print(chosen, selectedTitle)}
            printLabel={tl("طباعة المحدد")}
          />
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            <X className="size-4" />
            {tl("إلغاء التحديد")}
          </Button>
        </div>
      )}
      <Panel title={title} count={rows.length} flush>
        {q.isLoading ? (
          <LoadingState />
        ) : q.error ? (
          <ErrorState message={arabicError(q.error)} />
        ) : !rows.length ? (
          <div className="p-4">
            <EmptyState
              title={tl("لا توجد طلبات")}
              hint={
                mine
                  ? tl("قدّم طلبك من زر «طلب صرف جديد».")
                  : tl("تظهر هنا الطلبات المقدّمة ضمن نطاق صلاحياتك.")
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className={THEAD}>
                <tr>
                  <th className={TH}>
                    <input
                      data-testid="disb-select-all"
                      aria-label={tl("تحديد كل الطلبات الظاهرة")}
                      type="checkbox"
                      className="size-4 accent-primary"
                      checked={chosen.length === rows.length}
                      ref={(el) => {
                        if (el) el.indeterminate = chosen.length > 0 && chosen.length < rows.length;
                      }}
                      onChange={() => setSelected((old) => disbToggleAll(rows, old))}
                    />
                  </th>
                  {heads.slice(0, 6).map((h) => (
                    <th key={h} className={TH}>
                      {h}
                    </th>
                  ))}
                  <th className={THN}>{heads[6]}</th>
                  <th className={THN}>{heads[7]}</th>
                  <th className={TH}>{heads[8]}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={TRC} onClick={() => open(r.id)}>
                    <td className={TD} onClick={(e) => e.stopPropagation()}>
                      <input
                        aria-label={`${tl("تحديد الطلب")} ${r.ref}`}
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={selected.has(String(r.id))}
                        onChange={() =>
                          setSelected((old) => {
                            const next = new Set(old);
                            if (next.has(String(r.id))) next.delete(String(r.id));
                            else next.add(String(r.id));
                            return next;
                          })
                        }
                      />
                    </td>
                    <td className={`${TD} font-mono text-xs`}>{r.ref}</td>
                    <td className={TD}>{kindsLabel(r)}</td>
                    <td className={TD}>{placeLabel(r)}</td>
                    <td className={TD}>{r.creator}</td>
                    <td className={TD}>{fmt(r.created_at)}</td>
                    <td className={TD}>{r.approved_at ? fmt(r.approved_at) : "—"}</td>
                    <td className={TDN}>{sar(r.requested_total)}</td>
                    <td className={TDN}>
                      {r.approved_total == null ? "—" : sar(r.approved_total)}
                    </td>
                    <td className={TD}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Pill tone={TONE[disbDisplayStatus(r)] ?? "muted"}>{statusLabel(r)}</Pill>
                        {r.paid_at ? <Pill tone="ok">{tl("مدفوع")}</Pill> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export function DisbDetail({ id, back }: { id: string; back: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["pc-disb-get", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("pc_disb_get", { _id: id });
      if (error) throw error;
      return data as Row;
    },
  });
  const detailSchoolId = q.data?.target === "branch" ? (q.data.school_id ?? null) : null;
  const detailSchoolName = q.data?.target === "branch" ? (q.data.school ?? "") : "";
  const detailLogo = useSchoolLogo(detailSchoolId);
  const [brandReady, setBrandReady] = useState(false);
  // A branch request is a school document even when the owner opens it from the consolidated group view.
  // The logo query settles after the record does, so print/PDF stays disabled until the school logo has really
  // been fetched and embedded — otherwise a click inside that gap prints a summary with no logo at all.
  const logoPending = !!detailSchoolId && detailLogo.isPending;
  useEffect(() => {
    let live = true;
    setBrandReady(false);
    if (!q.data || logoPending)
      return () => {
        live = false;
      };
    const ready = detailSchoolId
      ? setExportBrandOverride(detailSchoolName, detailLogo.data ?? null)
      : setExportBrandOverride(null);
    void ready.then(() => {
      if (live) setBrandReady(true);
    });
    return () => {
      live = false;
      void setExportBrandOverride(null);
    };
  }, [q.data, logoPending, detailSchoolId, detailSchoolName, detailLogo.data]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [payDate, setPayDate] = useState("");
  const inv = () => {
    void qc.invalidateQueries({ queryKey: ["pc-disb-get", id] });
    void qc.invalidateQueries({ queryKey: ["pc-disb"] });
  };
  if (q.isLoading) return <LoadingState />;
  if (q.error)
    return (
      <>
        <BackLink onClick={back} />
        <ErrorState message={arabicError(q.error)} />
      </>
    );
  const d = q.data;
  const f1 = tl("رقم المفوتر / البنك"),
    f2 = tl("رقم الفاتورة / الآيبان");
  const today = new Date().toISOString().slice(0, 10);
  const locked = busy || q.isFetching;
  async function act(
    line: Row,
    action: "approve" | "reject" | "edit" | "delete",
    payload: Row = {},
  ) {
    if (locked) return;
    setBusy(true);
    const { error } = await db.rpc("pc_disb_line_action", {
      _line: line.id,
      _action: action,
      _d: payload,
      _rev: d.rev,
    });
    setBusy(false);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(
        action === "approve"
          ? tl("اعتُمد البند")
          : action === "reject"
            ? tl("عُلّم البند غير معتمد")
            : action === "edit"
              ? tl("عُدّل البند وأُعيد للمراجعة")
              : tl("حُذف البند"),
      );
      setEdit(null);
      inv();
    }
  }
  async function finalize(payDate: string) {
    if (!payDate) {
      toast.error(tl("حدد تاريخ الصرف"));
      return;
    }
    const ok = d.lines.filter((l: Row) => l.status === "approved");
    const sum = ok.reduce((a: number, l: Row) => a + Number(l.amount), 0);
    const msg = `${tl("تأكيد الموافقة على الطلب")} ${d.ref}:\n${ok.map((l: Row) => `• ${tl("البند")} ${l.pos}: ${l.description} — ${sar(l.amount)}`).join("\n")}\n${tl("الإجمالي النهائي")}: ${sar(sum)}\n${tl("تاريخ الصرف")}: ${payDate}`;
    if (!(await ask(msg, { ok: tl("موافق") })) || busy) return;
    setBusy(true);
    const { error } = await db.rpc("pc_disb_finalize", {
      _id: id,
      _rev: d.rev,
      _pay_date: payDate,
    });
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      inv();
    } else {
      toast.success(tl("تمت الموافقة على الطلب"));
      inv();
    }
  }
  function docHtml() {
    const e = (v: unknown) =>
      String(v ?? "").replace(
        /[&<>"]/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!,
      );
    const dir = getLang() === "en" ? "ltr" : "rtl",
      al = dir === "rtl" ? "right" : "left";
    const cell = `border:1px solid #cfd8d5;padding:6px 8px;text-align:${al}`;
    const live = d.lines.filter((l: Row) => l.status !== "deleted"),
      gone = d.lines.filter((l: Row) => l.status === "deleted");
    const row = (l: Row) =>
      `<tr><td style="${cell}">${e(l.pos)}</td><td style="${cell}">${e(D_KIND()[l.kind] ?? l.kind)}</td><td style="${cell}" dir="ltr">${e(l.payee)}</td><td style="${cell}" dir="ltr">${e(l.ref_no)}</td><td style="${cell}">${e(l.description)}</td><td style="${cell}">${e(l.due_date ?? "—")}</td><td style="${cell}">${e(L_STATUS()[l.status])}</td><td style="${cell}">${e(l.approved_by ? `${l.approved_by}${l.approved_at ? ` · ${fmtPrint(l.approved_at)}` : ""}` : "—")}</td><td style="${cell}" dir="ltr">${e(sar(l.amount))}</td></tr>`;
    const head = `<tr style="background:#eef3f1"><th style="${cell}">#</th><th style="${cell}">${e(tl("نوع الطلب"))}</th><th style="${cell}">${e(f1)}</th><th style="${cell}">${e(f2)}</th><th style="${cell}">${e(tl("الوصف"))}</th><th style="${cell}">${e(tl("تاريخ الاستحقاق"))}</th><th style="${cell}">${e(tl("الحالة"))}</th><th style="${cell}">${e(tl("اعتمد البند"))}</th><th style="${cell}">${e(tl("المبلغ"))}</th></tr>`;
    const fact = (k: string, v: string) =>
      `<div><div style="color:#667">${e(k)}</div><div style="font-weight:700">${e(v)}</div></div>`;
    return `<div dir="${dir}" style="direction:${dir};text-align:${al}">${brandHeaderHtml()}
<h2 style="margin:12px 0 4px">${e(tl("طلب صرف"))} ${e(d.ref)} — ${e(statusLabel(d))}</h2>
<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:12px 0">${fact(tl("نوع الطلب"), kindsLabel(d))}${fact(tl("الجهة"), placeLabel(d))}${fact(tl("مقدّم الطلب"), d.creator)}
${fact(tl("تاريخ الطلب"), fmtPrint(d.created_at))}${fact(tl("تاريخ الاعتماد"), d.approved_at ? fmtPrint(d.approved_at) : "—")}${fact(tl("اعتمده"), d.approved_by ?? "—")}
${fact(tl("المبلغ المطلوب"), sar(d.requested_total))}${fact(tl("المبلغ المعتمد"), d.approved_total == null ? "—" : sar(d.approved_total))}${fact(tl("تاريخ الصرف المعتمد"), d.pay_date ?? "—")}
${fact(tl("تعميد المحاسب"), d.commissioned_at ? `${d.commissioned_by} · ${fmtPrint(d.commissioned_at)}` : tl("لم يُعمَّد بعد"))}${fact(tl("الدفع"), d.paid_at ? `${tl("مدفوع")} · ${d.paid_by} · ${fmtPrint(d.paid_at)}` : tl("لم يُسجَّل بعد"))}${fact(tl("ملاحظة الدفع"), d.paid_note ?? "—")}</div>
<table style="width:100%;border-collapse:collapse;font-size:13px"><thead>${head}</thead><tbody>${live.map(row).join("")}<tr style="font-weight:700"><td style="${cell}" colspan="8">${e(tl("الإجمالي (بدون المحذوف)"))}</td><td style="${cell}" dir="ltr">${e(sar(d.current_total))}</td></tr></tbody></table>
${gone.length ? `<h3 style="margin:16px 0 6px">${e(tl("بنود محذوفة (مستبعدة من الإجمالي)"))}</h3><table style="width:100%;border-collapse:collapse;font-size:12px;color:#777">${gone.map(row).join("")}</table>` : ""}
<h3 style="margin:16px 0 6px">${e(tl("سجل الحركات"))}</h3><ul style="margin:0;padding-inline-start:18px;font-size:12px">${d.log.map((g: Row) => `<li>${e(ACTION()[g.action] ?? g.action)} — ${e(g.actor)} · ${e(fmtPrint(g.at))}</li>`).join("")}</ul></div>`;
  }
  const docTitle = () => `${tl("طلب صرف")} ${d.ref}`;
  // stage 2: the accountant's commissioning is recorded, then the full summary is printed and downloaded
  async function commission() {
    if (
      locked ||
      !(await ask(
        `${tl("تعميد الطلب")} ${d.ref} — ${sar(d.approved_total)} · ${tl("تاريخ الصرف")}: ${d.pay_date}`,
        { ok: tl("تعميد وطباعة") },
      ))
    )
      return;
    setBusy(true);
    const { error } = await db.rpc("pc_disb_commission", {
      _id: id,
      _rev: d.rev,
    });
    setBusy(false);
    if (error) {
      toast.error(arabicError(error));
      inv();
      return;
    }
    toast.success(tl("عُمّد الطلب"));
    const fresh = await qc.fetchQuery({
      queryKey: ["pc-disb-get", id],
      queryFn: async () => {
        const { data, error: e2 } = await db.rpc("pc_disb_get", { _id: id });
        if (e2) throw e2;
        return data as Row;
      },
    });
    Object.assign(d, fresh);
    void qc.invalidateQueries({ queryKey: ["pc-disb"] });
    try {
      printPage(docTitle(), docHtml());
    } catch (e) {
      toast.error(arabicError(e));
    }
    void exportPagePdf(docTitle(), docHtml()).catch((e) => toast.error(arabicError(e)));
  }
  async function pay() {
    if (locked) return;
    const note = await askText(tl("ملاحظة الدفع (مرجع التحويل مثلًا)"), {
      required: false,
      ok: tl("تسجيل الدفع"),
    });
    if (note === null) return;
    setBusy(true);
    const { error } = await db.rpc("pc_disb_pay", { _id: id, _note: note });
    setBusy(false);
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tl("سُجّل الدفع"));
      inv();
    }
  }
  async function cancel() {
    const r = await askText(tl("سبب الإلغاء"), { required: true });
    if (!r) return;
    const { error } = await db.rpc("pc_disb_cancel", { _id: id, _reason: r });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tl("أُلغي الطلب"));
      inv();
    }
  }
  const approvedLines = d.lines.filter((l: Row) => l.status === "approved");
  const rejectedLines = d.lines.filter((l: Row) => l.status === "rejected");
  const pendingLines = d.lines.filter((l: Row) => l.status === "pending");
  const pending = pendingLines.length;
  const lineSum = (lines: Row[]) => lines.reduce((a, l) => a + Number(l.amount), 0);
  return (
    <div className="space-y-4">
      <BackLink onClick={back} />
      <DetailHeader
        refText={d.ref}
        title={`${kindsLabel(d)} — ${placeLabel(d)}`}
        status={<Pill tone={TONE[disbDisplayStatus(d)] ?? "muted"}>{statusLabel(d)}</Pill>}
        facts={[
          [tl("مقدّم الطلب"), d.creator],
          [tl("تاريخ الطلب"), fmt(d.created_at)],
          [tl("تاريخ الاعتماد"), d.approved_at ? fmt(d.approved_at) : "—"],
          [tl("المبلغ المطلوب"), sar(d.requested_total)],
          [tl("الإجمالي الحالي"), sar(d.current_total)],
          [tl("المبلغ المعتمد"), d.approved_total == null ? "—" : sar(d.approved_total)],
          [tl("تاريخ الصرف المعتمد"), d.pay_date ?? "—"],
          [
            tl("تعميد المحاسب"),
            d.commissioned_at ? `${d.commissioned_by} · ${fmt(d.commissioned_at)}` : "—",
          ],
          ...(d.approved_by ? [[tl("اعتمده"), String(d.approved_by)] as [string, string]] : []),
          [
            tl("الدفع"),
            d.paid_at ? `${tl("مدفوع")} · ${d.paid_by} · ${fmt(d.paid_at)}` : tl("لم يُسجَّل بعد"),
          ],
        ]}
        actions={
          <>
            {d.can.approve && (
              <label className="flex items-center gap-2 text-sm">
                {tl("تاريخ الصرف")}
                <Input
                  aria-label={tl("تاريخ الصرف")}
                  type="date"
                  min={today}
                  className="h-9 w-40"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </label>
            )}
            {d.can.approve && (
              <Button
                disabled={locked || !approvedLines.length || !payDate}
                title={
                  !approvedLines.length
                    ? tl("اعتمد بندًا واحدًا على الأقل")
                    : pending
                      ? tl("البنود غير المعتمدة لا تدخل في المبلغ المعتمد")
                      : undefined
                }
                onClick={() => void finalize(payDate)}
              >
                <Check className="size-4" />
                {tl("موافق")}
              </Button>
            )}
            {d.can.commission && (
              <Button disabled={locked || !brandReady} onClick={() => void commission()}>
                <Printer className="size-4" />
                {tl("تعميد وطباعة الملخص")}
              </Button>
            )}
            {d.can.pay && (
              <Button variant="outline" disabled={locked} onClick={() => void pay()}>
                {tl("تسجيل الدفع")}
              </Button>
            )}
            {d.can.cancel && (
              <Button variant="outline" onClick={() => void cancel()}>
                {tl("إلغاء الطلب")}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={!brandReady}
              onClick={() => {
                try {
                  printPage(docTitle(), docHtml());
                } catch (e) {
                  toast.error(arabicError(e));
                }
              }}
            >
              {tl("طباعة")}
            </Button>
            <Button
              variant="outline"
              disabled={!brandReady}
              onClick={() =>
                void exportPagePdf(docTitle(), docHtml()).catch((e) => toast.error(arabicError(e)))
              }
            >
              PDF
            </Button>
          </>
        }
      />
      <StatGrid cols={3}>
        <Stat
          label={tl("بنود معتمدة")}
          value={approvedLines.length}
          hint={sar(lineSum(approvedLines))}
          tone="ok"
          icon={CheckCircle2}
        />
        <Stat
          label={tl("بنود غير معتمدة")}
          value={rejectedLines.length}
          hint={sar(lineSum(rejectedLines))}
          tone="bad"
          icon={XCircle}
        />
        <Stat
          label={tl("بنود بانتظار المراجعة")}
          value={pending}
          hint={sar(lineSum(pendingLines))}
          tone="warn"
          icon={Clock3}
        />
      </StatGrid>
      <TableCard
        caption={
          <>
            <span className="font-semibold text-foreground">{tl("البنود")}</span>
            <span>
              {d.lines.length} {tl("بند")}
            </span>
          </>
        }
      >
        <table className="w-full min-w-[1050px] text-sm">
          <thead className={THEAD}>
            <tr>
              <th className={TH}>#</th>
              <th className={TH}>{tl("نوع الطلب")}</th>
              <th className={TH}>{f1}</th>
              <th className={TH}>{f2}</th>
              <th className={TH}>{tl("الوصف")}</th>
              <th className={TH}>{tl("تاريخ الاستحقاق")}</th>
              <th className={THN}>{tl("المبلغ")}</th>
              <th className={TH}>{tl("الحالة")}</th>
              {d.can.review && <th className={TH} />}
            </tr>
          </thead>
          <tbody>
            {d.lines.map((l: Row) =>
              edit?.id === l.id ? (
                <tr key={l.id} className={TR}>
                  <td className={TD}>{l.pos}</td>
                  <td className={TD}>
                    <select
                      aria-label={tl("نوع الطلب")}
                      className={sel}
                      value={edit.kind}
                      onChange={(e) => setEdit({ ...edit, kind: e.target.value })}
                    >
                      {Object.entries(D_KIND()).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className={TD}>
                    <Input
                      aria-label={f1}
                      dir="ltr"
                      value={edit.payee}
                      onChange={(e) => setEdit({ ...edit, payee: e.target.value })}
                    />
                  </td>
                  <td className={TD}>
                    <Input
                      aria-label={f2}
                      dir="ltr"
                      value={edit.ref_no}
                      onChange={(e) => setEdit({ ...edit, ref_no: e.target.value })}
                    />
                  </td>
                  <td className={TD}>
                    <Input
                      aria-label={tl("الوصف")}
                      value={edit.description}
                      onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                    />
                  </td>
                  <td className={TD}>
                    <Input
                      aria-label={tl("تاريخ الاستحقاق")}
                      type="date"
                      value={edit.due_date ?? ""}
                      onChange={(e) => setEdit({ ...edit, due_date: e.target.value })}
                    />
                  </td>
                  <td className={TD}>
                    <Input
                      aria-label={tl("المبلغ")}
                      dir="ltr"
                      inputMode="decimal"
                      value={edit.amount}
                      onChange={(e) => setEdit({ ...edit, amount: e.target.value })}
                    />
                  </td>
                  <td className={TD} colSpan={2}>
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void act(l, "edit", {
                          kind: edit.kind,
                          payee: edit.payee,
                          ref_no: edit.ref_no,
                          description: edit.description,
                          due_date: edit.due_date || null,
                          amount: num(String(edit.amount)),
                        })
                      }
                    >
                      <Check className="size-4" />
                      {tl("حفظ التعديل")}
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={tl("إلغاء")}
                      onClick={() => setEdit(null)}
                    >
                      <X className="size-4" />
                    </Button>
                  </td>
                </tr>
              ) : (
                <tr
                  key={l.id}
                  className={TR + (l.status === "deleted" ? " opacity-60 line-through" : "")}
                >
                  <td className={TD}>{l.pos}</td>
                  <td className={TD}>{D_KIND()[l.kind] ?? l.kind}</td>
                  <td className={TD} dir="ltr">
                    {l.payee}
                  </td>
                  <td className={TD} dir="ltr">
                    {l.ref_no}
                  </td>
                  <td className={TD}>{l.description}</td>
                  <td className={TD}>{l.due_date ?? "—"}</td>
                  <td className={TDN}>{sar(l.amount)}</td>
                  <td className={TD}>
                    {l.status === "approved" ? (
                      <span
                        className="inline-flex items-center gap-1.5 font-medium text-success"
                        data-testid={`line-mark-${l.pos}`}
                        data-mark="approved"
                      >
                        <CheckCircle2
                          className="size-5 fill-success text-success-foreground"
                          aria-hidden
                        />
                        {L_STATUS()[l.status]}
                      </span>
                    ) : l.status === "rejected" ? (
                      <span
                        className="inline-flex items-center gap-1.5 font-medium text-destructive"
                        data-testid={`line-mark-${l.pos}`}
                        data-mark="rejected"
                      >
                        <XCircle
                          className="size-5 fill-destructive text-destructive-foreground"
                          aria-hidden
                        />
                        {L_STATUS()[l.status]}
                      </span>
                    ) : (
                      <Pill tone={TONE[l.status] ?? "muted"}>{L_STATUS()[l.status]}</Pill>
                    )}
                    {l.approved_by ? (
                      <span className="block text-xs text-muted-foreground">{l.approved_by}</span>
                    ) : null}
                  </td>
                  {d.can.review && (
                    <td className={TD}>
                      {l.status !== "deleted" && (
                        <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                          {l.status !== "approved" && (
                            <Button
                              size="sm"
                              disabled={locked}
                              aria-label={`${tl("اعتماد البند")} ${l.pos}`}
                              onClick={() => void act(l, "approve")}
                            >
                              <Check className="size-4" />
                              {tl("اعتماد")}
                            </Button>
                          )}
                          {l.status !== "rejected" && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={locked}
                              aria-label={`${tl("عدم اعتماد البند")} ${l.pos}`}
                              onClick={() => void act(l, "reject")}
                            >
                              <X className="size-4" />
                              {tl("عدم اعتماد")}
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`${tl("تعديل البند")} ${l.pos}`}
                            disabled={locked}
                            onClick={() => setEdit({ ...l })}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={`${tl("حذف البند")} ${l.pos}`}
                            disabled={locked}
                            onClick={async () => {
                              const r = await askText(tl("سبب حذف البند"), {
                                required: false,
                                ok: tl("حذف"),
                              });
                              if (r !== null) void act(l, "delete", { reason: r });
                            }}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ),
            )}
          </tbody>
          <tfoot>
            <tr className="border-t font-bold">
              <td className={TD} colSpan={6}>
                {tl("الإجمالي (بدون المحذوف)")}
              </td>
              <td className={TDN}>{sar(d.current_total)}</td>
              <td className={TD} colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </TableCard>
      <Panel title={tl("سجل الحركات")} count={d.log.length} flush>
        <ul className="divide-y text-sm">
          {d.log.map((g: Row, i: number) => (
            <li key={i} className="px-4 py-2.5">
              <span className="font-medium">{ACTION()[g.action] ?? g.action}</span> — {g.actor} ·{" "}
              <span className="text-muted-foreground">{fmt(g.at)}</span>
              {g.action === "line_edit" && (
                <span className="block text-xs text-muted-foreground">
                  {tl("البند")} {g.before?.pos}: {sar(g.before?.amount)}{" "}
                  {getLang() === "en" ? "→" : "←"} {sar(g.after?.amount)}
                  {g.before?.description !== g.after?.description
                    ? ` · ${g.before?.description} ${getLang() === "en" ? "→" : "←"} ${g.after?.description}`
                    : ""}
                </span>
              )}
              {(g.action === "line_approve" || g.action === "line_reject") &&
                g.after?.pos != null && (
                  <span className="block text-xs text-muted-foreground">
                    {tl("البند")} {g.after.pos} — {sar(g.after.amount)}
                  </span>
                )}
              {g.action === "line_delete" && (
                <span className="block text-xs text-muted-foreground">
                  {tl("البند")} {g.before?.pos}: {g.before?.description} — {sar(g.before?.amount)} (
                  {g.before?.payee} / {g.before?.ref_no}){g.reason ? ` · ${g.reason}` : ""}
                </span>
              )}
              {(g.action === "approve" || g.action === "submit") && g.after?.total != null && (
                <span className="block text-xs text-muted-foreground">
                  {tl("الإجمالي")}: {sar(g.after.total)}
                </span>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
