import { ArrowDown, ArrowUp, Lock, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { isSupportSection, supportHasData } from "./support-details";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { selectCls } from "@/components/ui/native-select";
import {
  fromRiyadhInput,
  indicatorTotal,
  NA,
  NL,
  riyadhText,
  shown,
  toRiyadhInput,
  type SvField,
  type SvSpec,
} from "./model";
import { tl } from "@/i18n";
import { useT, tr } from "@/i18n";
import { lz } from "@/i18n/lazy";

type Data = Record<string, unknown>;
type Row = Record<string, string>;
const COLS: Record<string, { k: string; l: string; t?: string }[]> = lz(() => ({
  goals: [
    { k: "goal", l: tr("ws19.filler.1") },
    { k: "indicator", l: tr("ws19.filler.2") },
    { k: "baseline", l: tr("ws19.filler.3") },
    { k: "target", l: tr("ws19.filler.4") },
  ],
  actions: [
    { k: "action", l: tr("ws19.filler.5") },
    { k: "owner", l: tr("ws19.filler.6") },
    { k: "due", l: tr("ws19.filler.7"), t: "date" },
    { k: "evidence", l: tr("ws19.filler.8") },
  ],
  recs: [
    { k: "text", l: tr("ws19.filler.9") },
    { k: "follow_due", l: tr("ws19.filler.10"), t: "date" },
  ],
}));

/** Renders a form spec in short sections. readOnly = preview or view of a sent record. */
export function Filler({
  spec,
  data,
  onChange,
  readOnly,
  missing = [],
  people,
  only,
  hidePrivate,
}: {
  spec: SvSpec;
  data: Data;
  onChange?: (d: Data) => void;
  readOnly?: boolean;
  missing?: string[];
  people?: { id: string; name: string }[] | undefined;
  only?: number;
  hidePrivate?: boolean | undefined;
}) {
  const tr = useT();
  const [supportOpen, setSupportOpen] = useState<boolean | null>(null);
  const support = spec.sections.find(isSupportSection);
  const open = supportOpen ?? (!!support && supportHasData(support, data, !!hidePrivate));
  const set = (k: string, v: unknown) =>
    onChange?.({
      ...data,
      [k]: v,
      ...(k === "visit_date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
        ? { visit_day: arabicWeekday(v) }
        : {}),
    });
  return (
    <div className="space-y-4">
      {support && !readOnly && (only === undefined || spec.sections[only] === support) && (
        <label className="flex items-center gap-2 text-sm font-medium">
          <Switch
            aria-label={tl("إظهار تفاصيل الدعم الصفي")}
            checked={open}
            onCheckedChange={setSupportOpen}
          />
          {tl("إظهار تفاصيل الدعم الصفي")}
        </label>
      )}
      {spec.sections.map((sec, si) =>
        (only !== undefined && only !== si) ||
        (hidePrivate && sec.fields.every((f) => f.private)) ||
        (isSupportSection(sec) &&
          (readOnly ? !supportHasData(sec, data, !!hidePrivate) : !open)) ? null : (
          <fieldset key={si} className="rounded-2xl border bg-card p-4">
            <legend className="px-2 text-sm font-bold">{sec.title}</legend>
            <div className="grid gap-4 md:grid-cols-2">
              {sec.fields
                .filter((f) => shown(f, data) && !(hidePrivate && f.private))
                .map((f) => {
                  const wide = [
                    "textarea",
                    "goals",
                    "actions",
                    "recs",
                    "list",
                    "indicators",
                    "checks",
                    "table",
                    "participation",
                  ].includes(f.type);
                  const miss = missing.some(
                    (m) =>
                      m === f.label || m.startsWith(f.label + " ") || m.startsWith(f.label + ":"),
                  );
                  return (
                    <div key={f.key} className={wide ? "md:col-span-2" : ""}>
                      <label
                        className="mb-1 flex items-center gap-1 text-sm font-medium"
                        htmlFor={`f-${f.key}`}
                      >
                        {f.label}
                        {f.required && (
                          <span className="text-destructive" aria-label={tr("ws19.filler.11")}>
                            *
                          </span>
                        )}
                        {f.when && (
                          <span className="text-[11px] font-normal text-muted-foreground">
                            {tr("ws19.filler.48", {
                              p: String(
                                spec.sections
                                  .flatMap((x) => x.fields)
                                  .find((x) => x.key === f.when?.field)?.label ?? f.when.field,
                              ),
                              p2: String(
                                f.when.in ? f.when.in.join(tr("ws19.filler.13")) : f.when.eq,
                              ),
                            })}
                          </span>
                        )}
                        {f.private && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1.5 text-[11px] font-normal">
                            <Lock className="size-3" />
                            {tr("ws19.filler.14")}
                          </span>
                        )}
                      </label>
                      <FieldInput
                        f={f}
                        v={data[f.key]}
                        set={(v) => set(f.key, v)}
                        ro={!!readOnly}
                        plan={!!spec.sv3_plan}
                        people={people}
                      />
                      {f.help && <p className="mt-1 text-xs text-muted-foreground">{f.help}</p>}
                      {f.example && !readOnly && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {tr("ws19.filler.15", { example: String(f.example) })}
                        </p>
                      )}
                      {miss && !readOnly && (
                        <p className="mt-1 text-xs text-destructive">{tr("ws19.filler.16")}</p>
                      )}
                    </div>
                  );
                })}
            </div>
          </fieldset>
        ),
      )}
    </div>
  );
}

function FieldInput({
  f,
  v,
  set,
  ro,
  plan,
  people,
}: {
  f: SvField;
  v: unknown;
  set: (v: unknown) => void;
  ro: boolean;
  plan?: boolean;
  people?: { id: string; name: string }[] | undefined;
}) {
  const tr = useT();
  const id = `f-${f.key}`;
  const str = typeof v === "string" || typeof v === "number" ? String(v) : "";
  if (ro && ["text", "textarea", "date", "number", "select"].includes(f.type))
    return (
      <p className="whitespace-pre-wrap rounded-md bg-muted/40 px-3 py-2 text-sm">{str || "—"}</p>
    );
  switch (f.type) {
    case "textarea":
      return (
        <Textarea
          id={id}
          value={str}
          placeholder={f.example ?? ""}
          onChange={(e) => set(e.target.value)}
          rows={3}
        />
      );
    case "date":
      return <Input id={id} type="date" value={str} onChange={(e) => set(e.target.value)} />;
    case "number":
      return (
        <Input
          id={id}
          type="number"
          min={0}
          inputMode="decimal"
          value={str}
          onChange={(e) => set(e.target.value === "" ? "" : Number(e.target.value))}
        />
      );
    case "datetime":
      return ro ? (
        <p className="rounded-md bg-muted/40 px-3 py-2 text-sm">{riyadhText(str || null)}</p>
      ) : (
        <Input
          id={id}
          type="datetime-local"
          value={toRiyadhInput(str || null)}
          onChange={(e) => set(fromRiyadhInput(e.target.value))}
        />
      );
    case "select":
      return (
        <select
          id={id}
          className={selectCls("w-full")}
          value={str}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">{tr("ws19.filler.17")}</option>
          {(f.options ?? []).map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    case "goals":
    case "actions":
    case "recs":
      return (
        <Rows
          cols={
            plan && f.type === "goals"
              ? [
                  { k: "goal", l: tr("ws19.filler.18") },
                  { k: "indicator", l: tr("ws19.filler.19") },
                  { k: "baseline", l: tr("ws19.filler.20") },
                  { k: "target", l: tr("ws19.filler.21") },
                  { k: "owner", l: tr("ws19.filler.6") },
                  { k: "due", l: tr("ws19.filler.7"), t: "date" },
                ]
              : plan && f.type === "actions"
                ? [
                    ...(COLS["actions"] ?? []),
                    { k: "state", l: tr("ws19.filler.22") },
                    { k: "proof", l: tr("ws19.filler.23") },
                  ]
                : (COLS[f.type] ?? [])
          }
          rows={(Array.isArray(v) ? v : []) as Row[]}
          set={set}
          ro={ro}
          label={f.label}
          people={plan ? people : undefined}
        />
      );
    case "list": {
      const items = (Array.isArray(v) ? v : []) as string[];
      return (
        <div className="space-y-2">
          {items.map((x, i) => (
            <div key={i} className="flex gap-2">
              {ro ? (
                <p className="flex-1 rounded-md bg-muted/40 px-3 py-2 text-sm">{x}</p>
              ) : (
                <>
                  <Input
                    aria-label={`${f.label} ${i + 1}`}
                    value={x}
                    onChange={(e) => set(items.map((y, j) => (j === i ? e.target.value : y)))}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={tr("ws19.filler.24")}
                    onClick={() => set(items.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </>
              )}
            </div>
          ))}
          {!ro && (
            <Button type="button" variant="outline" size="sm" onClick={() => set([...items, ""])}>
              <Plus className="size-4" />
              {tr("ws19.filler.25")}
            </Button>
          )}
          {ro && !items.length && <p className="text-sm text-muted-foreground">—</p>}
        </div>
      );
    }
    case "indicators": {
      type E = {
        level?: string;
        state?: string;
        reason?: string;
        evidence?: string;
        note?: string;
      };
      const m = (v && typeof v === "object" ? v : {}) as Record<string, E>;
      const put = (code: string, e: E) => set({ ...m, [code]: e });
      const keepNote = (e: E, n: E): E => (f.notes && e.note ? { ...n, note: e.note } : n);
      const tot = f.total ? indicatorTotal(f, m) : null;
      return (
        <div className="divide-y rounded-xl border">
          {(f.items ?? []).map((it, ix) => {
            const e = m[it.code] ?? {};
            const val = e.state ?? e.level ?? "";
            const head = it.group && it.group !== f.items?.[ix - 1]?.group;
            return (
              <div key={it.code}>
                {head && <p className="bg-muted/50 px-3 py-1.5 text-xs font-bold">{it.group}</p>}
                <div className="grid gap-2 p-3 md:grid-cols-[1fr_16rem]">
                  <div>
                    <span className="text-sm font-medium">
                      {ix + 1}. {it.label}
                    </span>
                    {f.total && (it.weight ?? 1) !== 1 && (
                      <span className="ms-2 rounded bg-muted px-1.5 text-[11px]">
                        {f.score_mode === "points" ? tl("الحد الأعلى") : tl("الوزن")} {it.weight}
                      </span>
                    )}
                    {it.look_for && (
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {tr("ws19.filler.26", {
                          look_for: String(it.look_for),
                        })}
                      </p>
                    )}
                  </div>
                  {ro ? (
                    <div className="text-sm">
                      <span className="font-semibold">
                        {e.state === NL
                          ? tr("ws19.filler.27")
                          : e.state === NA
                            ? tr("ws19.filler.28", {
                                p: String(e.reason ?? ""),
                              })
                            : e.level
                              ? `${e.level}${f.level_desc?.[e.level] ? ` — ${f.level_desc[e.level]}` : ""}`
                              : "—"}
                      </span>
                      {e.evidence && (
                        <p className="mt-1 whitespace-pre-wrap text-xs">
                          {tr("ws19.filler.29", {
                            evidence: String(e.evidence),
                          })}
                        </p>
                      )}
                      {e.note && (
                        <p className="mt-1 whitespace-pre-wrap text-xs">
                          {tl("ملاحظات")}: {e.note}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <select
                        aria-label={it.label}
                        className={selectCls("w-full", true)}
                        value={val}
                        onChange={(x) => {
                          const t = x.target.value;
                          put(
                            it.code,
                            keepNote(
                              e,
                              t === NL || t === NA
                                ? { state: t, reason: e.reason ?? "" }
                                : t
                                  ? { level: t, evidence: e.evidence ?? "" }
                                  : {},
                            ),
                          );
                        }}
                      >
                        <option value="">{tr("ws19.filler.30")}</option>
                        {(f.score_mode === "points"
                          ? Array.from(
                              {
                                length: Math.max(0, Math.floor(it.weight ?? 0)) + 1,
                              },
                              (_, n) => String(Math.floor(it.weight ?? 0) - n),
                            )
                          : (f.levels ?? [])
                        ).map((l) => (
                          <option key={l} value={l}>
                            {f.level_desc?.[l] && /^\d/.test(l) ? `${l} — ${f.level_desc[l]}` : l}
                          </option>
                        ))}
                        <option value={NL}>{tr("ws19.filler.27")}</option>
                        <option value={NA}>{tr("ws19.filler.31")}</option>
                      </select>
                      {e.level && f.level_desc?.[e.level] && !/^\d/.test(e.level) && (
                        <p className="text-xs text-muted-foreground">{f.level_desc[e.level]}</p>
                      )}
                      {e.level && f.evidence && (
                        <Textarea
                          aria-label={tr("ws19.filler.32", {
                            label: String(it.label),
                          })}
                          rows={2}
                          placeholder={
                            f.evidence === "required" ? tr("ws19.filler.33") : tr("ws19.filler.34")
                          }
                          value={e.evidence ?? ""}
                          onChange={(x) =>
                            put(
                              it.code,
                              keepNote(e, {
                                level: e.level!,
                                evidence: x.target.value,
                              }),
                            )
                          }
                        />
                      )}
                      {e.state === NA && (
                        <Input
                          aria-label={tr("ws19.filler.35", {
                            label: String(it.label),
                          })}
                          placeholder={tr("ws19.filler.36")}
                          value={e.reason ?? ""}
                          onChange={(x) =>
                            put(
                              it.code,
                              keepNote(e, {
                                state: NA,
                                reason: x.target.value,
                              }),
                            )
                          }
                        />
                      )}
                      {f.notes && (
                        <Input
                          aria-label={`${tl("ملاحظات")} ${it.label}`}
                          placeholder={tl("ملاحظات")}
                          value={e.note ?? ""}
                          onChange={(x) => {
                            const { note: _n, ...rest } = e;
                            put(it.code, x.target.value ? { ...rest, note: x.target.value } : rest);
                          }}
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {tot && (
            <p className="flex flex-wrap justify-between gap-2 bg-muted/40 p-3 text-sm font-bold">
              <span>{tl("الإجمالي")}</span>
              <span>
                {tot.got} / {tot.max}{" "}
                <span className="font-normal text-muted-foreground">
                  ({tot.rated} {tl("بندًا مقيّمًا")})
                </span>
              </span>
            </p>
          )}
          <p className="p-3 text-xs text-muted-foreground">{tr("ws19.filler.37")}</p>
        </div>
      );
    }
    case "checks": {
      const c = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as {
        picked?: string[];
        other?: string;
      };
      const picked = c.picked ?? [];
      if (ro)
        return (
          <div className="rounded-md bg-muted/40 px-3 py-2 text-sm">
            {picked.length || c.other ? (
              <ul className="list-disc ps-5">
                {picked.map((o) => (
                  <li key={o}>{o}</li>
                ))}
                {c.other && (
                  <li>
                    {f.other_label ?? tl("أخرى")}: {c.other}
                  </li>
                )}
              </ul>
            ) : (
              "—"
            )}
          </div>
        );
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          {(f.options ?? []).map((o) => (
            <label key={o} className="flex items-start gap-2 rounded-lg border p-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={picked.includes(o)}
                onChange={(e) =>
                  set({
                    ...c,
                    picked: e.target.checked ? [...picked, o] : picked.filter((x) => x !== o),
                  })
                }
              />
              {o}
            </label>
          ))}
          {f.other && (
            <label className="text-sm sm:col-span-2">
              {f.other_label ?? tl("أخرى")}
              <Input
                className="mt-1"
                value={c.other ?? ""}
                onChange={(e) => set({ ...c, other: e.target.value })}
              />
            </label>
          )}
        </div>
      );
    }
    case "table": {
      const cols = f.columns ?? [];
      const rows = (Array.isArray(v) ? v : []) as Row[];
      return (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[28rem] border text-sm">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c} className="border bg-muted/50 p-2 text-start">
                    {c}
                  </th>
                ))}
                {!ro && <th className="w-10 border" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {cols.map((c, ci) => (
                    <td key={c} className="border p-1">
                      {ro ? (
                        <span className="px-1">{r[`c${ci}`] || "—"}</span>
                      ) : (
                        <Input
                          aria-label={`${f.label} ${i + 1} ${c}`}
                          value={r[`c${ci}`] ?? ""}
                          onChange={(e) =>
                            set(
                              rows.map((x, j) =>
                                j === i ? { ...x, [`c${ci}`]: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      )}
                    </td>
                  ))}
                  {!ro && (
                    <td className="border text-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={tr("ws19.filler.24")}
                        onClick={() => set(rows.filter((_, j) => j !== i))}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!ro && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-2"
              onClick={() => set([...rows, {}])}
            >
              <Plus className="size-4" />
              {tr("ws19.filler.47")}
            </Button>
          )}
          {ro && !rows.length && <p className="text-sm text-muted-foreground">—</p>}
        </div>
      );
    }
    case "participation": {
      const R = f.rows ?? 5,
        C = f.cols ?? 6;
      const c = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as {
        cells?: number[];
      };
      const cells = Array.from({ length: R * C }, (_, i) => Number(c.cells?.[i] ?? 0) || 0);
      const bump = (i: number, d: number) =>
        set({ cells: cells.map((n, j) => (j === i ? Math.max(0, n + d) : n)) });
      const total = cells.reduce((a, b) => a + b, 0),
        active = cells.filter((n) => n > 0).length,
        top = Math.max(1, ...cells);
      return (
        <div>
          <p className="mb-2 rounded bg-muted/50 py-1 text-center text-xs">{tl("السبورة")}</p>
          <div
            className="grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${C}, minmax(0, 1fr))` }}
          >
            {cells.map((n, i) => (
              <div key={i} className="relative">
                <button
                  type="button"
                  disabled={ro}
                  aria-label={`${tl("مقعد")} ${i + 1}: ${n}`}
                  onClick={() => bump(i, 1)}
                  className="flex aspect-square w-full items-center justify-center rounded-lg border text-sm font-bold disabled:cursor-default"
                  style={{
                    background: n
                      ? `color-mix(in oklab, var(--primary) ${Math.round(15 + 60 * (n / top))}%, transparent)`
                      : undefined,
                  }}
                >
                  {n || ""}
                </button>
                {!ro && n > 0 && (
                  <button
                    type="button"
                    aria-label={`${tl("إنقاص")} ${tl("مقعد")} ${i + 1}`}
                    onClick={() => bump(i, -1)}
                    className="absolute -top-1.5 -end-1.5 size-5 rounded-full border bg-card text-xs leading-none"
                  >
                    −
                  </button>
                )}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {tl("مجموع المشاركات")}: {total} · {tl("طلاب شاركوا")}: {active} / {R * C}
          </p>
          {!ro && total > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => set({ cells: cells.map(() => 0) })}
            >
              {tl("تصفير المخطط")}
            </Button>
          )}
        </div>
      );
    }
    case "signature": {
      const g = (v && typeof v === "object" ? v : {}) as {
        name?: string;
        date?: string;
      };
      if (ro)
        return (
          <p className="rounded-md bg-muted/40 px-3 py-2 text-sm">
            {g.name ? `${g.name}${g.date ? ` — ${g.date}` : ""}` : "—"}
          </p>
        );
      return (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">
            {tl("الاسم")}
            <Input
              id={id}
              className="mt-1"
              value={g.name ?? ""}
              onChange={(e) => set({ ...g, name: e.target.value })}
            />
          </label>
          <label className="text-xs">
            {tl("التاريخ")}
            <Input
              className="mt-1"
              type="date"
              value={g.date ?? ""}
              onChange={(e) => set({ ...g, date: e.target.value })}
            />
          </label>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            {tl("التوقيع هنا إقرار مكتوب بالاسم والتاريخ، وليس توقيعًا مرسومًا.")}
          </p>
        </div>
      );
    }
    default:
      return (
        <Input
          id={id}
          value={str}
          placeholder={f.example ?? ""}
          onChange={(e) => set(e.target.value)}
        />
      );
  }
}

function Rows({
  cols,
  rows,
  set,
  ro,
  label,
  people,
}: {
  cols: { k: string; l: string; t?: string }[];
  rows: Row[];
  set: (v: unknown) => void;
  ro: boolean;
  label: string;
  people?: { id: string; name: string }[] | undefined;
}) {
  const tr = useT();
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="rounded-xl border bg-muted/20 p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-muted-foreground">
            <span>
              {label} {i + 1}
            </span>
            {!ro && (
              <span className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tr("ws19.filler.38", {
                    label: String(label),
                    p: String(i + 1),
                  })}
                  disabled={i === 0}
                  onClick={() => set(move(rows, i, -1))}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tr("ws19.filler.39", {
                    label: String(label),
                    p: String(i + 1),
                  })}
                  disabled={i === rows.length - 1}
                  onClick={() => set(move(rows, i, 1))}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => set(rows.filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-4" />
                  {tr("ws19.filler.24")}
                </Button>
              </span>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {cols.map((c) => (
              <label key={c.k} className="text-xs">
                {c.l}
                {ro ? (
                  <p className="mt-1 rounded-md bg-card px-2 py-1.5 text-sm">
                    {c.k === "owner"
                      ? (people?.find((p) => p.id === r[c.k])?.name ?? r[c.k] ?? "—")
                      : r[c.k] || "—"}
                  </p>
                ) : (c.k === "owner" && people) || c.k === "state" ? (
                  <select
                    aria-label={`${label} ${i + 1} ${c.l}`}
                    className={selectCls("mt-1 w-full")}
                    value={r[c.k] ?? ""}
                    onChange={(e) =>
                      set(rows.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))
                    }
                  >
                    <option value="">{tr("ws19.filler.40")}</option>
                    {c.k === "owner" ? (
                      <>
                        {r[c.k] && !people?.some((p) => p.id === r[c.k]) && (
                          <option value={r[c.k]}>{tr("ws19.filler.41")}</option>
                        )}
                        {people?.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </>
                    ) : (
                      Object.entries({
                        not_started: tr("ws19.filler.42"),
                        ongoing: tr("ws19.filler.43"),
                        submitted: tr("ws19.filler.44"),
                        completed: tr("ws19.filler.45"),
                        blocked: tr("ws19.filler.46"),
                      }).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))
                    )}
                  </select>
                ) : (
                  <Input
                    aria-label={`${label} ${i + 1} ${c.l}`}
                    className="mt-1"
                    type={c.t ?? "text"}
                    value={r[c.k] ?? ""}
                    onChange={(e) =>
                      set(rows.map((x, j) => (j === i ? { ...x, [c.k]: e.target.value } : x)))
                    }
                  />
                )}
              </label>
            ))}
          </div>
        </div>
      ))}
      {!ro && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => set([...rows, Object.fromEntries(cols.map((c) => [c.k, ""]))])}
        >
          <Plus className="size-4" />
          {tr("ws19.filler.47")}
        </Button>
      )}
      {ro && !rows.length && <p className="text-sm text-muted-foreground">—</p>}
    </div>
  );
}

function move<T>(a: T[], i: number, d: number): T[] {
  const b = [...a];
  const j = i + d;
  if (j < 0 || j >= b.length) return b;
  [b[i], b[j]] = [b[j]!, b[i]!];
  return b;
}

const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
function arabicWeekday(day: string) {
  return WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()];
}
