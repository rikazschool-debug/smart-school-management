import { useMemo, useState, type ReactNode } from "react";
import { useYearStructure } from "@/components/year-structure";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Pencil, Plus, ShieldCheck, Ban } from "lucide-react";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { SF_KEY, num } from "@/lib/student-finance/labels";
import { discountVisible, setupReadOnly } from "@/lib/student-finance/setup-lock";
import { DISCOUNT_STATUS, KIND_LABEL, PRICE_STATUS, TRANSPORT_TYPES, money, fy } from "./sf-i18n";
import { t as tx, useT } from "@/i18n";
import { useSchoolYear } from "@/lib/workspace-year";
import { ExtraFees } from "./extra-fees";

type Setup = {
  prices: Row[];
  discounts: Row[];
  years: Row[];
  grades: Row[];
  schools: Row[];
};

/** Central price and discount setup (owner only; the server rejects anyone else). */
export function FeeSetup({
  schoolId,
  schoolName,
  readOnly = false,
  initialYear = "",
  section = "tuition",
  manageHref,
}: {
  schoolId: string;
  schoolName?: string;
  readOnly?: boolean;
  initialYear?: string;
  section?: string;
  manageHref?: (year: string, section: string) => ReactNode;
}) {
  const tx = useT();
  const [tab, setTab] = useState(
    ["tuition", "transport", "discounts", "extra"].includes(section) ? section : "tuition",
  );
  const q = useQuery({
    queryKey: [...SF_KEY, "setup", schoolId],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_setup", { _school: schoolId });
      if (error) throw error;
      return data as Setup;
    },
  });
  const [yearChoice, setYearChoice] = useState<string | undefined>(initialYear || undefined);
  const scope = useSchoolYear(schoolId, yearChoice);
  const years = (q.data?.years ?? []).filter((y) =>
    scope.years.some((allowed) => allowed.id === y["id"]),
  );
  const year = scope.year?.id ?? "";
  const structure = useYearStructure(schoolId, year);
  const selectedYear = years.find((y) => y["id"] === year);
  const yearName = String(selectedYear?.["name"] ?? "");
  const ro = setupReadOnly(readOnly, selectedYear);
  if (q.isLoading || scope.loading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingState />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4">
        <div className="space-y-1">
          <Label htmlFor="sf-year">{tx("sf.063")}</Label>
          <select
            id="sf-year"
            className={selectCls("min-w-48")}
            value={year}
            onChange={(e) => {
              setYearChoice(e.target.value);
              scope.select(e.target.value);
            }}
          >
            {!year && <option value="">العام المختار غير متاح</option>}
            {years.map((y) => (
              <option key={y["id"]} value={y["id"]}>
                {fy(y["name"])}
              </option>
            ))}
          </select>
        </div>
        {year && !ro && (
          <CopyYear
            key={year}
            schoolId={schoolId}
            schoolName={schoolName}
            toName={yearName}
            years={years}
            to={year}
          />
        )}
        {year && manageHref?.(year, tab)}
        <p className="basis-full text-xs text-muted-foreground">
          {readOnly
            ? "عرض للقراءة فقط وفق المدرسة والعام المفتوحين؛ التعديل من «إدارة الأعوام الدراسية ← الرسوم والخصومات»."
            : tx("sf.149")}
        </p>
        {selectedYear?.["status"] === "closed" && (
          <p role="status" className="basis-full text-sm font-semibold text-muted-foreground">
            العام مغلق — التهيئة المالية للقراءة فقط، بما فيها رسوم الدراسة والنقل والخصومات.
          </p>
        )}
      </div>
      {!year ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          {tx("sf.150")}
        </p>
      ) : (
        <Tabs key={`${year}-${ro}`} value={tab} onValueChange={setTab} dir="rtl">
          <TabsList>
            <TabsTrigger value="tuition">{tx("sf.151")}</TabsTrigger>
            <TabsTrigger value="transport">{tx("sf.152")}</TabsTrigger>
            <TabsTrigger value="discounts">{tx("sf.153")}</TabsTrigger>
            <TabsTrigger value="extra">تهيئة الرسوم الإضافية</TabsTrigger>
          </TabsList>
          <TabsContent value="tuition">
            <TuitionPrices
              schoolId={schoolId}
              year={year}
              d={d}
              ro={ro}
              offered={structure.data?.grades.map((g) => g.id)}
            />
          </TabsContent>
          <TabsContent value="transport">
            <TransportPrices schoolId={schoolId} year={year} d={d} ro={ro} />
          </TabsContent>
          <TabsContent value="discounts">
            <Discounts schoolId={schoolId} d={d} yearName={yearName} ro={ro} />
          </TabsContent>
          <TabsContent value="extra">
            <ExtraFees schoolId={schoolId} year={year} ro={ro} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function useSave(schoolId: string) {
  const tx = useT();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, p }: { kind: "price" | "discount"; p: Row }) => {
      const { data, error } = await db.rpc("sf_setup_save", {
        _school: schoolId,
        _kind: kind,
        _p: p,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success(tx("sf.104"));
      void qc.invalidateQueries({ queryKey: SF_KEY });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
}

function CopyYear({
  schoolId,
  schoolName,
  toName,
  years,
  to,
}: {
  schoolId: string;
  schoolName?: string | undefined;
  toName: string;
  years: Row[];
  to: string;
}) {
  const tx = useT();
  const qc = useQueryClient();
  const [from, setFrom] = useState("");
  const others = years.filter((y) => y["id"] !== to);
  if (!others.length) return null;
  return (
    <div className="flex items-end gap-2">
      <div className="space-y-1">
        <Label htmlFor="sf-from">{tx("sf.154")}</Label>
        <select
          id="sf-from"
          className={selectCls("min-w-40")}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        >
          <option value="">{tx("sf.155")}</option>
          {others.map((y) => (
            <option key={y["id"]} value={y["id"]}>
              {fy(y["name"])}
            </option>
          ))}
        </select>
      </div>
      <Button
        variant="outline"
        disabled={!from}
        onClick={async () => {
          if (
            !(await ask(
              `${tx("sf.105")}\nالمدرسة: ${schoolName ?? "—"} · من ${fy(String(others.find((y) => y["id"] === from)?.["name"] ?? ""))} إلى ${fy(toName)}`,
            ))
          )
            return;
          const { data, error } = await db.rpc("sf_copy_prices", {
            _school: schoolId,
            _from: from,
            _to: to,
          });
          if (error) toast.error(arabicError(error));
          else {
            toast.success(tx("sf.t14", { p0: data }));
            void qc.invalidateQueries({ queryKey: SF_KEY });
          }
        }}
      >
        <Copy className="size-4" /> {tx("sf.140")}
      </Button>
    </div>
  );
}

function PriceDialog({
  title,
  initial,
  onSave,
  onClose,
  pending,
}: {
  title: string;
  initial: { term1: string; term2: string; notes: string };
  onSave: (v: { term1: number; term2: number; notes: string }) => void;
  onClose: () => void;
  pending: boolean;
}) {
  const tx = useT();
  const [v, setV] = useState(initial);
  const t1 = Number(v.term1),
    t2 = Number(v.term2);
  const ok = v.term1 !== "" && v.term2 !== "" && t1 >= 0 && t2 >= 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label htmlFor="p1">{tx("sf.156")}</Label>
            <Input
              id="p1"
              type="number"
              min={0}
              step="0.01"
              value={v.term1}
              onChange={(e) => setV({ ...v, term1: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="p2">{tx("sf.157")}</Label>
            <Input
              id="p2"
              type="number"
              min={0}
              step="0.01"
              value={v.term2}
              onChange={(e) => setV({ ...v, term2: e.target.value })}
            />
          </div>
        </div>
        <p className="text-sm">
          {tx("sf.158")} <b>{ok ? money(t1 + t2) : "—"}</b>
          {ok && t1 + t2 === 0 && (
            <span className="ms-2 text-xs text-muted-foreground">{tx("sf.159")}</span>
          )}
        </p>
        <div className="space-y-1">
          <Label htmlFor="pn">{tx("sf.160")}</Label>
          <Input id="pn" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} />
        </div>
        <Button
          disabled={!ok || pending}
          onClick={() => onSave({ term1: t1, term2: t2, notes: v.notes })}
        >
          {tx("sf.161")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}

function PriceActions({ p, save }: { p: Row; save: ReturnType<typeof useSave> }) {
  const tx = useT();
  const set = (status: string) =>
    save.mutate({
      kind: "price",
      p: {
        id: p["id"],
        term1: p["term1"],
        term2: p["term2"],
        notes: p["notes"],
        status,
      },
    });
  return (
    <div className="flex gap-1">
      {p["status"] !== "approved" && (
        <Button size="sm" variant="outline" onClick={() => set("approved")}>
          <ShieldCheck className="size-4" /> {tx("sf.162")}
        </Button>
      )}
      <DueButton p={p} />
      {p["status"] === "approved" && <RepriceButton p={p} />}
      {p["status"] !== "inactive" && (
        <Button
          size="sm"
          variant="ghost"
          onClick={async () => {
            if (await ask(tx("sf.106"), { destructive: true })) set("inactive");
          }}
        >
          <Ban className="size-4" /> {tx("sf.141")}
        </Button>
      )}
    </div>
  );
}

/** Due dates per term. New obligations copy them; existing unpaid ones change only via sf_due_apply with a reason. */
function DueButton({ p }: { p: Row }) {
  const tx = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [d1, setD1] = useState(String(p["due1"] ?? ""));
  const [d2, setD2] = useState(String(p["due2"] ?? ""));
  const [reason, setReason] = useState("");
  const save = async () => {
    const { error } = await db.rpc("sf_price_due_save", {
      _price: p["id"],
      _due1: d1 || null,
      _due2: d2 || null,
    });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tx("sf.107"));
      void qc.invalidateQueries({ queryKey: SF_KEY });
    }
  };
  const apply = async () => {
    if (!(await ask(tx("sf.108")))) return;
    const { data, error } = await db.rpc("sf_due_apply", {
      _price: p["id"],
      _reason: reason,
    });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tx("sf.t15", { p0: String(data) }));
      setOpen(false);
      void qc.invalidateQueries({ queryKey: SF_KEY });
    }
  };
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {tx("sf.m_due")}
        {p["due1"] || p["due2"] ? "" : tx("sf.109")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl">
          <DialogHeader>
            <DialogTitle>{tx("sf.163")}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="d1">{tx("sf.095")}</Label>
              <Input id="d1" type="date" value={d1} onChange={(e) => setD1(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="d2">{tx("sf.096")}</Label>
              <Input id="d2" type="date" value={d2} onChange={(e) => setD2(e.target.value)} />
            </div>
          </div>
          <Button onClick={() => void save()}>{tx("sf.164")}</Button>
          <p className="text-xs text-muted-foreground">{tx("sf.165")}</p>
          <Label>{tx("sf.038")}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            variant="outline"
            disabled={reason.trim().length < 3}
            onClick={() => void apply()}
          >
            {tx("sf.166")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Applying an approved price to existing obligations. Default policy = new students only (do nothing here). */
function RepriceButton({ p }: { p: Row }) {
  const tx = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"unpaid" | "selected">("unpaid");
  const [picked, setPicked] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const pool = useQuery({
    enabled: open && mode === "selected",
    queryKey: [...SF_KEY, "reprice-pool", p["id"]],
    queryFn: async () => {
      const { data, error } = await db
        .from("students")
        .select("id,full_name")
        .eq("school_id", p["school_id"])
        .eq("status", "active")
        .order("full_name")
        .limit(1000);
      if (error) throw error;
      return data as Row[];
    },
  });
  const pv = useQuery({
    enabled: open,
    queryKey: [...SF_KEY, "reprice", p["id"], mode, picked.join(",")],
    queryFn: async () => {
      const { data, error } = await db.rpc("sf_reprice_preview", {
        _price: p["id"],
        _mode: mode,
        _students: mode === "selected" ? picked : null,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  const rows = (pv.data?.["rows"] ?? []) as Row[];
  const apply = async () => {
    if (
      !(await ask(
        tx("sf.t16", {
          p0: pv.data?.["affected"],
          p1: money(pv.data?.["difference"]),
        }),
      ))
    )
      return;
    const { data, error } = await db.rpc("sf_reprice_apply", {
      _price: p["id"],
      _mode: mode,
      _students: mode === "selected" ? picked : null,
      _reason: reason,
    });
    if (error) toast.error(arabicError(error));
    else {
      toast.success(tx("sf.t17", { p0: (data as Row)["updated"] }));
      setOpen(false);
      void qc.invalidateQueries({ queryKey: SF_KEY });
    }
  };
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {tx("sf.167")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-h-[92vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tx("sf.168")}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{tx("sf.169")}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={mode === "unpaid" ? "default" : "outline"}
              onClick={() => setMode("unpaid")}
            >
              {tx("sf.170")}
            </Button>
            <Button
              size="sm"
              variant={mode === "selected" ? "default" : "outline"}
              onClick={() => setMode("selected")}
            >
              {tx("sf.171")}
            </Button>
          </div>
          {mode === "selected" && (
            <div className="max-h-40 overflow-y-auto rounded-xl border p-2 text-sm">
              {(pool.data ?? []).map((st) => (
                <label key={st["id"]} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={picked.includes(st["id"])}
                    onChange={(e) =>
                      setPicked(
                        e.target.checked
                          ? [...picked, st["id"]]
                          : picked.filter((x) => x !== st["id"]),
                      )
                    }
                  />
                  {st["full_name"]}
                </label>
              ))}
            </div>
          )}
          {pv.error ? (
            <p className="text-sm text-muted-foreground">{arabicError(pv.error)}</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 text-sm">
                {[
                  [tx("sf.110"), String(pv.data?.["affected"] ?? 0)],
                  [tx("sf.111"), money(pv.data?.["difference"])],
                  [tx("sf.112"), money(pv.data?.["credit"])],
                ].map(([l, v]) => (
                  <div key={l} className="rounded-xl border p-2">
                    <div className="text-xs text-muted-foreground">{l}</div>
                    <b>{v}</b>
                  </div>
                ))}
              </div>
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-xs">
                  <thead className="bg-muted/50">
                    <tr>
                      {[
                        tx("sf.000"),
                        tx("sf.113"),
                        tx("sf.114"),
                        tx("sf.115"),
                        tx("sf.116"),
                        tx("sf.004"),
                        tx("sf.117"),
                        tx("sf.118"),
                        tx("sf.084"),
                      ].map((h) => (
                        <th key={h} className="p-2 text-start">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r["obligation_id"]} className="border-t">
                        <td className="p-2">{r["name"]}</td>
                        <td className="p-2">{r["term"] === 1 ? tx("sf.119") : tx("sf.120")}</td>
                        <td className="p-2">{money(r["old_amount"])}</td>
                        <td className="p-2">{money(r["new_amount"])}</td>
                        <td className="p-2">{money(r["discount"])}</td>
                        <td className="p-2">{money(r["recorded"])}</td>
                        <td className="p-2">{money(r["remaining_before"])}</td>
                        <td className="p-2">{money(r["remaining_after"])}</td>
                        <td className="p-2">{r["eligible"] ? tx("sf.121") : r["reason"]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!rows.length && (
                  <p className="p-4 text-center text-xs text-muted-foreground">
                    {tx("sf.m_nodues")}
                    {mode === "selected" ? tx("sf.122") : ""}.
                  </p>
                )}
              </div>
            </>
          )}
          <Label>{tx("sf.172")}</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button
            disabled={!Number(pv.data?.["affected"] ?? 0) || reason.trim().length < 3}
            onClick={() => void apply()}
          >
            {tx("sf.173")}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TuitionPrices({
  schoolId,
  year,
  d,
  ro,
  offered,
}: {
  schoolId: string;
  year: string;
  d: Setup;
  ro: boolean;
  offered: string[] | undefined;
}) {
  const tx = useT();
  const save = useSave(schoolId);
  const [edit, setEdit] = useState<{ grades: Row[]; price?: Row } | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [stage, setStage] = useState("");
  const prices = d.prices.filter((p) => p["kind"] === "tuition" && p["year_id"] === year);
  const yearGrades = offered
    ? offered.map((id) => d.grades.find((g) => g["id"] === id)).filter((g): g is Row => !!g)
    : [];
  const stages = [...new Map(yearGrades.map((g) => [g["stage_id"], g["stage"]])).entries()];
  const grades = yearGrades.filter((g) => !stage || g["stage_id"] === stage);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={tx("sf.123")}
          className={selectCls("min-w-40")}
          value={stage}
          onChange={(e) => setStage(e.target.value)}
        >
          <option value="">{tx("sf.174")}</option>
          {stages.map(([id, n]) => (
            <option key={id} value={id}>
              {n}
            </option>
          ))}
        </select>
        {!ro && (
          <>
            <Button
              size="sm"
              disabled={!picked.length}
              onClick={() =>
                setEdit({
                  grades: d.grades.filter((g) => picked.includes(g["id"])),
                })
              }
            >
              <Plus className="size-4" /> {tx("sf.m05", { p0: picked.length })}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                setPicked(
                  grades
                    .filter((g) => !prices.some((p) => p["grade_id"] === g["id"]))
                    .map((g) => g["id"]),
                )
              }
            >
              {tx("sf.175")}
            </Button>
          </>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>
              {(ro
                ? [
                    tx("sf.123"),
                    tx("sf.124"),
                    tx("sf.095"),
                    tx("sf.096"),
                    tx("sf.125"),
                    tx("sf.084"),
                  ]
                : [
                    "",
                    tx("sf.123"),
                    tx("sf.124"),
                    tx("sf.095"),
                    tx("sf.096"),
                    tx("sf.125"),
                    tx("sf.084"),
                    tx("sf.089"),
                  ]
              ).map((h) => (
                <th key={h} className="p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grades.map((g) => {
              const p = prices.find((x) => x["grade_id"] === g["id"]);
              return (
                <tr key={g["id"]} className="border-t">
                  {!ro && (
                    <td className="p-2">
                      <input
                        type="checkbox"
                        aria-label={tx("sf.t03", { p0: g["name"] })}
                        checked={picked.includes(g["id"])}
                        onChange={(e) =>
                          setPicked(
                            e.target.checked
                              ? [...picked, g["id"]]
                              : picked.filter((x) => x !== g["id"]),
                          )
                        }
                      />
                    </td>
                  )}
                  <td className="p-2">{g["stage"]}</td>
                  <td className="p-2 font-medium">{g["name"]}</td>
                  <td className="p-2">{p ? money(p["term1"]) : "—"}</td>
                  <td className="p-2">{p ? money(p["term2"]) : "—"}</td>
                  <td className="p-2 font-semibold">
                    {p ? money(num(p["term1"]) + num(p["term2"])) : "—"}
                  </td>
                  <td className="p-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {p ? PRICE_STATUS[p["status"]] : tx("sf.126")}
                    </span>
                  </td>
                  {!ro && (
                    <td className="p-2">
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={tx("sf.127")}
                          onClick={() => setEdit({ grades: [g], ...(p ? { price: p } : {}) })}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        {p && <PriceActions p={p} save={save} />}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!grades.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {offered === undefined
              ? "…"
              : "لا توجد صفوف مفعّلة لهذه المدرسة في العام المختار. فعّلها من «المراحل والصفوف»."}
          </p>
        )}
      </div>
      {edit && (
        <PriceDialog
          title={
            edit.grades.length > 1
              ? tx("sf.t18", { p0: edit.grades.length })
              : tx("sf.t19", { p0: edit.grades[0]?.["name"] })
          }
          pending={save.isPending}
          onClose={() => setEdit(null)}
          initial={{
            term1: String(edit.price?.["term1"] ?? ""),
            term2: String(edit.price?.["term2"] ?? ""),
            notes: String(edit.price?.["notes"] ?? ""),
          }}
          onSave={async (v) => {
            for (const g of edit.grades) {
              const p = prices.find((x) => x["grade_id"] === g["id"]);
              await save
                .mutateAsync({
                  kind: "price",
                  p: p
                    ? { id: p["id"], ...v, status: "draft" }
                    : {
                        year_id: year,
                        kind: "tuition",
                        grade_id: g["id"],
                        ...v,
                        status: "draft",
                      },
                })
                .catch(() => undefined);
            }
            setEdit(null);
            setPicked([]);
          }}
        />
      )}
    </div>
  );
}

function TransportPrices({
  schoolId,
  year,
  d,
  ro,
}: {
  schoolId: string;
  year: string;
  d: Setup;
  ro: boolean;
}) {
  const tx = useT();
  const save = useSave(schoolId);
  const [edit, setEdit] = useState<{
    type: string;
    label: string;
    price?: Row;
  } | null>(null);
  const prices = d.prices.filter((p) => p["kind"] === "transport" && p["year_id"] === year);
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>
              {[
                tx("sf.128"),
                tx("sf.095"),
                tx("sf.096"),
                tx("sf.125"),
                tx("sf.084"),
                ...(ro ? [] : [tx("sf.089")]),
              ].map((h) => (
                <th key={h} className="p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {TRANSPORT_TYPES.map((t) => {
              const p = prices.find((x) => x["transport_type"] === t.value);
              return (
                <tr key={t.value} className="border-t">
                  <td className="p-2 font-medium">{t.label}</td>
                  <td className="p-2">{p ? money(p["term1"]) : "—"}</td>
                  <td className="p-2">{p ? money(p["term2"]) : "—"}</td>
                  <td className="p-2 font-semibold">
                    {p ? money(num(p["term1"]) + num(p["term2"])) : "—"}
                  </td>
                  <td className="p-2">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      {p ? PRICE_STATUS[p["status"]] : tx("sf.126")}
                    </span>
                  </td>
                  {!ro && (
                    <td className="p-2">
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={tx("sf.127")}
                          onClick={() =>
                            setEdit({
                              type: t.value,
                              label: t.label,
                              ...(p ? { price: p } : {}),
                            })
                          }
                        >
                          <Pencil className="size-4" />
                        </Button>
                        {p && <PriceActions p={p} save={save} />}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{tx("sf.177")}</p>
      {edit && (
        <PriceDialog
          title={tx("sf.t20", { p0: edit.label })}
          pending={save.isPending}
          onClose={() => setEdit(null)}
          initial={{
            term1: String(edit.price?.["term1"] ?? ""),
            term2: String(edit.price?.["term2"] ?? ""),
            notes: String(edit.price?.["notes"] ?? ""),
          }}
          onSave={(v) =>
            save.mutate(
              {
                kind: "price",
                p: edit.price
                  ? { id: edit.price["id"], ...v, status: "draft" }
                  : {
                      year_id: year,
                      kind: "transport",
                      transport_type: edit.type,
                      ...v,
                      status: "draft",
                    },
              },
              { onSuccess: () => setEdit(null) },
            )
          }
        />
      )}
    </div>
  );
}

const EMPTY_DISCOUNT: Row = {
  name: "",
  description: "",
  value_type: "percent",
  value: "",
  starts: "",
  ends: "",
  kind: "tuition",
  terms: [1, 2],
  school_ids: [],
  stage_ids: [],
  grade_ids: [],
  automatic: false,
  stackable: false,
  priority: 0,
  cap: "",
  fixed_scope: "per_item",
  sibling: false,
  sibling_min: 2,
  sibling_mode: "second",
  sibling_tiers: [],
  active: true,
  notes: "",
};

function Discounts({
  schoolId,
  d,
  yearName,
  ro,
}: {
  schoolId: string;
  d: Setup;
  yearName: string;
  ro: boolean;
}) {
  const tx = useT();
  const save = useSave(schoolId);
  const [edit, setEdit] = useState<Row | null>(null);
  const list = d.discounts.filter(
    (x) => x["year_key"] === yearName && discountVisible(schoolId, x["school_ids"] as string[]),
  );
  const submit = (v: Row) => {
    const p: Row = {
      ...v,
      year_key: v["year_key"] || yearName,
      value: Number(v["value"]),
      cap: v["cap"] === "" ? "" : Number(v["cap"]),
      sibling_min: v["sibling"] ? Number(v["sibling_min"]) : "",
      sibling_mode: v["sibling"] ? v["sibling_mode"] : "all",
      sibling_tiers: v["sibling"] && v["sibling_mode"] === "tiers" ? v["sibling_tiers"] : [],
    };
    delete p["sibling"];
    delete p["date_status"];
    delete p["org_id"];
    delete p["created_at"];
    delete p["updated_at"];
    delete p["created_by"];
    save.mutate({ kind: "discount", p }, { onSuccess: () => setEdit(null) });
  };
  return (
    <div className="space-y-3">
      {!ro && (
        <div className="flex gap-2">
          <Button size="sm" onClick={() => setEdit({ ...EMPTY_DISCOUNT, school_ids: [schoolId] })}>
            <Plus className="size-4" /> {tx("sf.145")}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setEdit({
                ...EMPTY_DISCOUNT,
                school_ids: [schoolId],
                name: tx("sf.129"),
                automatic: true,
                sibling: true,
              })
            }
          >
            {tx("sf.178")}
          </Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-2xl border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs">
            <tr>
              {[
                tx("sf.130"),
                tx("sf.131"),
                tx("sf.132"),
                tx("sf.133"),
                tx("sf.134"),
                tx("sf.113"),
                tx("sf.135"),
                tx("sf.136"),
                tx("sf.084"),
                ...(ro ? [] : [tx("sf.089")]),
              ].map((h) => (
                <th key={h} className="p-2 text-start">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((x) => (
              <tr key={x["id"]} className="border-t">
                <td className="p-2 font-medium">
                  {x["name"]}
                  {x["sibling_min"] && (
                    <span className="ms-1 rounded bg-primary/10 px-1 text-xs text-primary">
                      {tx("sf.179")}
                    </span>
                  )}
                  {x["automatic"] && (
                    <span className="ms-1 rounded bg-muted px-1 text-xs">{tx("sf.180")}</span>
                  )}
                </td>
                <td className="p-2">
                  {x["value_type"] === "percent" ? tx("sf.137") : tx("sf.138")}
                </td>
                <td className="p-2">
                  {x["value_type"] === "percent" ? `${x["value"]}%` : money(x["value"])}
                </td>
                <td className="p-2">{KIND_LABEL[x["kind"]]}</td>
                <td className="p-2 text-xs">{scopeLabel(x, d)}</td>
                <td className="p-2 text-xs">
                  {(x["terms"] as number[]).length === 2
                    ? tx("sf.139")
                    : (x["terms"] as number[])[0] === 1
                      ? tx("sf.119")
                      : tx("sf.120")}
                </td>
                <td className="p-2 text-xs">{x["starts"]}</td>
                <td className="p-2 text-xs">{x["ends"]}</td>
                <td className="p-2">
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                    {DISCOUNT_STATUS[x["date_status"]]}
                  </span>
                </td>
                {!ro && (
                  <td className="p-2">
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={!!x["setup_locked"]}
                        aria-label={tx("sf.127")}
                        onClick={() =>
                          setEdit({
                            ...x,
                            sibling: !!x["sibling_min"],
                            sibling_min: x["sibling_min"] ?? 2,
                            cap: x["cap"] ?? "",
                          })
                        }
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={tx("sf.140")}
                        onClick={() =>
                          setEdit({
                            ...x,
                            id: undefined,
                            name: tx("sf.t21", { p0: x["name"] }),
                            sibling: !!x["sibling_min"],
                            sibling_min: x["sibling_min"] ?? 2,
                            cap: x["cap"] ?? "",
                          })
                        }
                      >
                        <Copy className="size-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!!x["setup_locked"]}
                        onClick={() =>
                          submit({
                            ...x,
                            active: !x["active"],
                            sibling: !!x["sibling_min"],
                            cap: x["cap"] ?? "",
                          })
                        }
                      >
                        {x["active"] ? tx("sf.141") : tx("sf.142")}
                      </Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && (
          <p className="p-6 text-center text-sm text-muted-foreground">{tx("sf.181")}</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{tx("sf.182")}</p>
      {edit && (
        <DiscountDialog
          d={d}
          initial={edit}
          pending={save.isPending}
          onClose={() => setEdit(null)}
          onSave={submit}
        />
      )}
    </div>
  );
}

function scopeLabel(x: Row, d: Setup) {
  const names = (ids: string[], src: Row[]) =>
    ids
      .map((i) => src.find((s) => s["id"] === i)?.["name"])
      .filter(Boolean)
      .join(tx("sf.011"));
  if ((x["grade_ids"] as string[]).length)
    return tx("sf.t22", { p0: names(x["grade_ids"], d.grades) });
  if ((x["stage_ids"] as string[]).length)
    return tx("sf.m_stages", {
      p0: [
        ...new Set(
          (x["stage_ids"] as string[]).map(
            (s) => d.grades.find((g) => g["stage_id"] === s)?.["stage"],
          ),
        ),
      ].join(tx("sf.011")),
    });
  if ((x["school_ids"] as string[]).length) return names(x["school_ids"], d.schools);
  return tx("sf.143");
}

function Multi({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { id: string; name: string }[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const tx = useT();
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm font-medium">
        {label} <span className="text-xs text-muted-foreground">{tx("sf.183")}</span>
      </legend>
      <div className="flex max-h-28 flex-wrap gap-2 overflow-y-auto rounded-lg border p-2">
        {options.map((o) => (
          <label key={o.id} className="flex items-center gap-1 text-xs">
            <input
              type="checkbox"
              checked={value.includes(o.id)}
              onChange={(e) =>
                onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))
              }
            />
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function DiscountDialog({
  d,
  initial,
  onSave,
  onClose,
  pending,
}: {
  d: Setup;
  initial: Row;
  onSave: (v: Row) => void;
  onClose: () => void;
  pending: boolean;
}) {
  const tx = useT();
  const [v, setV] = useState<Row>(initial);
  const set = (k: string, val: unknown) => setV((o) => ({ ...o, [k]: val }));
  const stages = useMemo(
    () => [
      ...new Map(
        d.grades.map((g) => [
          g["stage_id"],
          { id: g["stage_id"] as string, name: g["stage"] as string },
        ]),
      ).values(),
    ],
    [d.grades],
  );
  const val = Number(v["value"]);
  const ok =
    String(v["name"]).trim() &&
    v["value"] !== "" &&
    val >= 0 &&
    !(v["value_type"] === "percent" && val > 100) &&
    v["starts"] &&
    v["ends"] &&
    v["starts"] <= v["ends"] &&
    (v["terms"] as number[]).length;
  const terms = v["terms"] as number[];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{v["id"] ? tx("sf.144") : tx("sf.145")}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="dn">{tx("sf.130")}</Label>
            <Input id="dn" value={v["name"]} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="dd">{tx("sf.184")}</Label>
            <Input
              id="dd"
              value={v["description"] ?? ""}
              onChange={(e) => set("description", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dt">{tx("sf.185")}</Label>
            <select
              id="dt"
              className={selectCls("w-full")}
              value={v["value_type"]}
              onChange={(e) => set("value_type", e.target.value)}
            >
              <option value="percent">{tx("sf.186")}</option>
              <option value="fixed">{tx("sf.138")}</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dv">
              {tx("sf.132")} {v["value_type"] === "percent" ? "(%)" : tx("sf.146")}
            </Label>
            <Input
              id="dv"
              type="number"
              min={0}
              max={v["value_type"] === "percent" ? 100 : undefined}
              value={v["value"]}
              onChange={(e) => set("value", e.target.value)}
            />
          </div>
          {v["value_type"] === "fixed" && (
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="fs">{tx("sf.187")}</Label>
              <select
                id="fs"
                className={selectCls("w-full")}
                value={v["fixed_scope"]}
                onChange={(e) => set("fixed_scope", e.target.value)}
              >
                <option value="per_item">{tx("sf.188")}</option>
                <option value="per_term">{tx("sf.189")}</option>
                <option value="total">{tx("sf.190")}</option>
              </select>
            </div>
          )}
          <div className="space-y-1">
            <Label htmlFor="ds">{tx("sf.191")}</Label>
            <Input
              id="ds"
              type="date"
              value={v["starts"]}
              onChange={(e) => set("starts", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="de">{tx("sf.192")}</Label>
            <Input
              id="de"
              type="date"
              value={v["ends"]}
              onChange={(e) => set("ends", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dk">{tx("sf.193")}</Label>
            <select
              id="dk"
              className={selectCls("w-full")}
              value={v["kind"]}
              onChange={(e) => set("kind", e.target.value)}
            >
              <option value="tuition">{tx("sf.194")}</option>
              <option value="transport">{tx("sf.195")}</option>
              <option value="both">{tx("sf.196")}</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="dterm">{tx("sf.197")}</Label>
            <select
              id="dterm"
              className={selectCls("w-full")}
              value={terms.length === 2 ? "b" : String(terms[0])}
              onChange={(e) =>
                set("terms", e.target.value === "b" ? [1, 2] : [Number(e.target.value)])
              }
            >
              <option value="1">{tx("sf.095")}</option>
              <option value="2">{tx("sf.096")}</option>
              <option value="b">{tx("sf.139")}</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <Multi
              label={tx("sf.041")}
              options={d.schools.map((s) => ({ id: s["id"], name: s["name"] }))}
              value={v["school_ids"]}
              onChange={(x) => set("school_ids", x)}
            />
          </div>
          <Multi
            label={tx("sf.147")}
            options={stages}
            value={v["stage_ids"]}
            onChange={(x) => set("stage_ids", x)}
          />
          <Multi
            label={tx("sf.148")}
            options={d.grades.map((g) => ({ id: g["id"], name: g["name"] }))}
            value={v["grade_ids"]}
            onChange={(x) => set("grade_ids", x)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!v["automatic"]}
              onChange={(e) => set("automatic", e.target.checked)}
            />{" "}
            {tx("sf.198")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={!!v["stackable"]}
              onChange={(e) => set("stackable", e.target.checked)}
            />{" "}
            {tx("sf.199")}
          </label>
          <div className="space-y-1">
            <Label htmlFor="dp">{tx("sf.200")}</Label>
            <Input
              id="dp"
              type="number"
              value={v["priority"]}
              onChange={(e) => set("priority", Number(e.target.value))}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="dc">{tx("sf.201")}</Label>
            <Input
              id="dc"
              type="number"
              min={0}
              value={v["cap"]}
              onChange={(e) => set("cap", e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm font-medium sm:col-span-2">
            <input
              type="checkbox"
              checked={!!v["sibling"]}
              onChange={(e) => set("sibling", e.target.checked)}
            />{" "}
            {tx("sf.202")}
          </label>
          {v["sibling"] && (
            <>
              <div className="space-y-1">
                <Label htmlFor="sm">{tx("sf.203")}</Label>
                <Input
                  id="sm"
                  type="number"
                  min={2}
                  value={v["sibling_min"]}
                  onChange={(e) => set("sibling_min", e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="smode">{tx("sf.204")}</Label>
                <select
                  id="smode"
                  className={selectCls("w-full")}
                  value={v["sibling_mode"]}
                  onChange={(e) => set("sibling_mode", e.target.value)}
                >
                  <option value="all">{tx("sf.205")}</option>
                  <option value="second">{tx("sf.206")}</option>
                  <option value="tiers">{tx("sf.207")}</option>
                </select>
              </div>
              {v["sibling_mode"] === "tiers" && (
                <div className="space-y-2 sm:col-span-2">
                  {(v["sibling_tiers"] as Row[]).map((t, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      {tx("sf.208")}{" "}
                      <Input
                        className="w-20"
                        type="number"
                        min={1}
                        value={t["rank"]}
                        onChange={(e) =>
                          set(
                            "sibling_tiers",
                            (v["sibling_tiers"] as Row[]).map((x, j) =>
                              j === i ? { ...x, rank: Number(e.target.value) } : x,
                            ),
                          )
                        }
                      />{" "}
                      {tx("sf.132")}{" "}
                      <Input
                        className="w-24"
                        type="number"
                        min={0}
                        value={t["value"]}
                        onChange={(e) =>
                          set(
                            "sibling_tiers",
                            (v["sibling_tiers"] as Row[]).map((x, j) =>
                              j === i ? { ...x, value: Number(e.target.value) } : x,
                            ),
                          )
                        }
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          set(
                            "sibling_tiers",
                            (v["sibling_tiers"] as Row[]).filter((_, j) => j !== i),
                          )
                        }
                      >
                        {tx("sf.209")}
                      </Button>
                    </div>
                  ))}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      set("sibling_tiers", [
                        ...(v["sibling_tiers"] as Row[]),
                        {
                          rank: (v["sibling_tiers"] as Row[]).length + 2,
                          value: 0,
                        },
                      ])
                    }
                  >
                    {tx("sf.210")}
                  </Button>
                </div>
              )}
            </>
          )}
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="dno">{tx("sf.160")}</Label>
            <Input
              id="dno"
              value={v["notes"] ?? ""}
              onChange={(e) => set("notes", e.target.value)}
            />
          </div>
        </div>
        <Button disabled={!ok || pending} onClick={() => onSave(v)}>
          {tx("sf.211")}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
