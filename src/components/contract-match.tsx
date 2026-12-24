// Contract matching: upload the full student list exported from «مدارس» for one school + year, preview, then apply via ct_apply.
// The server (ct_preview/ct_apply) is the only source of the result; this screen only reads the file and shows the plan.
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { FileSpreadsheet, FileCheck2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/components/crud-page";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { ctHeaderMap, CT_KEYS, type CtKey } from "@/lib/contract-match";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

type Side = { year: string | null; status: string | null; type: string | null };
type Plan = {
  year: string;
  empty: boolean;
  year_mismatch: string[];
  no_id_rows: number;
  active_without_id: number;
  problems: { line: string; nid: string; why: string }[];
  unknown: { line: string; nid: string }[];
  matched: {
    id: string;
    name: string;
    nid: string;
    old: Side;
    new: Side;
    changed: boolean;
    newer: boolean;
  }[];
  missing: {
    id: string;
    name: string;
    nid: string;
    old: Side;
    changed: boolean;
    newer: boolean;
  }[];
};
const LABEL: Record<CtKey, string> = lz({
  nid: "cm.28",
  status: "cm.29",
  type: "cm.30",
  year: "cm.31",
});

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b))
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
}

export function ContractMatch({ schoolId }: { schoolId: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState("");
  const [grid, setGrid] = useState<string[][] | null>(null);
  const [fname, setFname] = useState("");
  const [hdr, setHdr] = useState(0);
  const [map, setMap] = useState<Partial<Record<CtKey, number>>>({});
  const [plan, setPlan] = useState<Plan | null>(null);
  const [full, setFull] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);

  const school = useQuery({
    queryKey: ["ct-school", schoolId],
    enabled: open,
    queryFn: async () => {
      const [s, y] = await Promise.all([
        db.from("schools").select("name").eq("id", schoolId).single(),
        db
          .from("academic_years")
          .select("id, name, is_current, start_date")
          .eq("school_id", schoolId)
          .order("start_date", { ascending: false }),
      ]);
      return {
        name: s.data?.name as string,
        years: (y.data ?? []) as {
          id: string;
          name: string;
          is_current: boolean;
        }[],
      };
    },
  });

  const reset = () => {
    setGrid(null);
    setFname("");
    setMap({});
    setPlan(null);
    setFull(false);
  };
  const rows = useMemo(() => {
    if (!grid || map.nid === undefined) return [];
    return grid
      .slice(hdr + 1)
      .filter((r) => r.some((c) => String(c ?? "").trim()))
      .map((r, i) => ({
        line: String(hdr + i + 2),
        nid: r[map.nid!] ?? "",
        status: map.status !== undefined ? (r[map.status] ?? "") : "",
        type: map.type !== undefined ? (r[map.type] ?? "") : "",
        year: map.year !== undefined ? (r[map.year] ?? "") : "",
      }));
  }, [grid, hdr, map]);

  async function onFile(f: File) {
    reset();
    if (!/\.(xlsx|xls)$/i.test(f.name)) return void toast.error(tr("cm.32"));
    try {
      const wb = XLSX.read(await f.arrayBuffer(), {
        type: "array",
        raw: false,
      });
      const ws = wb.Sheets[wb.SheetNames[0]!]!;
      // raw:false keeps the cell text as shown, so leading zeros in IDs survive
      const g = (
        XLSX.utils.sheet_to_json(ws, {
          header: 1,
          raw: false,
          defval: "",
        }) as unknown[][]
      ).map((r) => r.map((c) => String(c ?? "")));
      if (!g.length) return void toast.error(tr("cm.33"));
      const found = ctHeaderMap(g);
      setGrid(g);
      setFname(f.name);
      setHdr(found.row);
      setMap(found.map);
    } catch {
      toast.error(tr("cm.34"));
    }
  }

  async function preview() {
    if (!year) return void toast.error(tr("cm.35"));
    if (map.nid === undefined || map.status === undefined || map.type === undefined)
      return void toast.error(tr("cm.36"));
    if (!rows.length) return void toast.error(tr("cm.37"));
    setBusy(true);
    const { data, error } = await db.rpc("ct_preview", {
      _school: schoolId,
      _year: year,
      _rows: rows,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    setPlan(data as Plan);
    setFull(false);
  }

  async function apply() {
    if (!plan) return;
    setBusy(true);
    try {
      const hash = await sha(JSON.stringify(rows.map((r) => [r.nid, r.status, r.type, r.year])));
      const { data, error } = await db.rpc("ct_apply", {
        _school: schoolId,
        _year: year,
        _rows: rows,
        _hash: hash,
        _full_confirmed: full,
      });
      if (error) throw error;
      if (data?.already) toast.info(tr("cm.38"));
      else toast.success(tr("cm.39", { matched: data.matched, missing: data.missing }));
      qc.invalidateQueries();
      setOpen(false);
      reset();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }

  const changedM = plan?.matched.filter((m) => m.changed && !m.newer) ?? [];
  const changedX = plan?.missing.filter((m) => m.changed && !m.newer) ?? [];
  const newer = [...(plan?.matched ?? []), ...(plan?.missing ?? [])].filter((m) => m.newer);
  const blocked =
    !plan ||
    plan.empty ||
    plan.year_mismatch.length > 0 ||
    (changedX.length > 0 && !full) ||
    changedM.length + changedX.length === 0;
  const yearName = school.data?.years.find((y) => y.id === year)?.name;
  const show = (s: Side) => [s.year, s.status, s.type].map((x) => x ?? "—").join(" · ");

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        <FileCheck2 className="size-4" /> {tr("cm.1")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!busy) setOpen(o);
        }}
      >
        <DialogContent dir="rtl" className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tr("cm.1")}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="text-xs text-muted-foreground">{tr("cm.2")}</div>
              <div className="font-semibold">{school.data?.name ?? "…"}</div>
            </div>
            <label className="text-sm">
              {tr("cm.3")}
              <select
                aria-label={tr("cm.3")}
                className={selectCls("mt-1 w-full")}
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  setPlan(null);
                }}
              >
                <option value="">{tr("cm.4")}</option>
                {school.data?.years.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                    {y.is_current ? tr("cm.40") : ""}
                  </option>
                ))}
              </select>
              {school.data && !school.data.years.length && (
                <span className="mt-1 block text-xs text-destructive">{tr("cm.5")}</span>
              )}
            </label>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files[0];
              if (f) void onFile(f);
            }}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed p-6 text-center ${drag ? "border-primary bg-primary/5" : "border-border"}`}
          >
            {fname ? (
              <FileSpreadsheet className="size-8 text-primary" />
            ) : (
              <Upload className="size-8 text-muted-foreground" />
            )}
            <span className="text-sm font-medium">{fname || tr("cm.41")}</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              className="sr-only"
              aria-label={tr("cm.42")}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void onFile(f);
              }}
            />
          </label>
          <p className="text-xs leading-6 text-muted-foreground">{tr("cm.6")}</p>

          {grid && (
            <div className="rounded-lg border p-3">
              <div className="mb-2 text-sm font-semibold">
                {tr("cm.25")}{" "}
                {map.nid === undefined && <span className="text-destructive">{tr("cm.7")}</span>}
              </div>
              <label className="mb-2 block text-xs">
                {tr("cm.8")}
                <select
                  aria-label={tr("cm.8")}
                  className={selectCls("ms-2 w-24", true)}
                  value={hdr}
                  onChange={(e) => {
                    setHdr(+e.target.value);
                    setPlan(null);
                  }}
                >
                  {grid.slice(0, 15).map((_, i) => (
                    <option key={i} value={i}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid gap-2 sm:grid-cols-2">
                {CT_KEYS.map((k) => (
                  <label key={k} className="text-xs">
                    {LABEL[k]}
                    <select
                      aria-label={tr("cm.43", { p: LABEL[k] })}
                      className={selectCls("mt-1 w-full", true)}
                      value={map[k] ?? ""}
                      onChange={(e) => {
                        setMap({
                          ...map,
                          [k]: e.target.value === "" ? undefined : +e.target.value,
                        });
                        setPlan(null);
                      }}
                    >
                      <option value="">—</option>
                      {(grid[hdr] ?? []).map((h, i) => (
                        <option key={i} value={i}>
                          {h || tr("cm.43", { p: i + 1 })}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {tr("cm.9", { length: rows.length })}
              </div>
              <Button className="mt-3" size="sm" disabled={busy} onClick={preview}>
                {tr("cm.10")}
              </Button>
            </div>
          )}

          {plan && (
            <div className="space-y-3" aria-label={tr("cm.44")}>
              <div className="rounded-md bg-muted p-2 text-sm">
                {tr("cm.11")} <b>{school.data?.name}</b> {tr("cm.12")} <b>{yearName}</b>{" "}
                {tr("cm.51")}
              </div>
              {plan.empty && (
                <div className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
                  {tr("cm.13")}
                </div>
              )}
              {plan.year_mismatch.length > 0 && (
                <div className="rounded-md bg-destructive/10 p-2 text-sm text-destructive">
                  {tr("cm.14", {
                    p: plan.year_mismatch.join(tr("cm.45")),
                    year: plan.year,
                  })}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                {[
                  [tr("cm.46"), plan.matched.length],
                  [tr("cm.47"), plan.missing.length],
                  [tr("cm.48"), plan.unknown.length],
                  [tr("cm.49"), plan.problems.length + plan.no_id_rows],
                ].map(([l, n]) => (
                  <div key={l as string} className="rounded-md border p-2">
                    <div className="text-xl font-bold">{n}</div>
                    <div className="text-xs text-muted-foreground">{l}</div>
                  </div>
                ))}
              </div>
              {newer.length > 0 && (
                <div className="rounded-md bg-warning/15 p-2 text-sm">
                  {tr("cm.26")} {newer.length} {tr("cm.27")}{" "}
                  {newer.map((m) => m.name).join(tr("cm.45"))}
                </div>
              )}
              {plan.problems.length > 0 && (
                <details open className="text-sm">
                  <summary className="font-semibold">{tr("cm.15")}</summary>
                  <ul className="mt-1 list-disc ps-5">
                    {plan.problems.map((p, i) => (
                      <li key={i}>
                        {tr("cm.16", { line: p.line })} <span dir="ltr">{p.nid}</span> — {p.why}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {plan.unknown.length > 0 && (
                <details className="text-sm">
                  <summary className="font-semibold">{tr("cm.17")}</summary>
                  <ul className="mt-1 list-disc ps-5">
                    {plan.unknown.map((p, i) => (
                      <li key={i}>
                        {tr("cm.16", { line: p.line })} <span dir="ltr">{p.nid}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {changedM.length + changedX.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-muted-foreground">
                        <th className="p-1 text-start">{tr("cm.18")}</th>
                        <th className="p-1 text-start">{tr("cm.19")}</th>
                        <th className="p-1 text-start">{tr("cm.20")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {changedM.map((m) => (
                        <tr key={m.id} className="border-t">
                          <td className="p-1">{m.name}</td>
                          <td className="p-1">{show(m.old)}</td>
                          <td className="p-1 text-primary">{show(m.new)}</td>
                        </tr>
                      ))}
                      {changedX.map((m) => (
                        <tr key={m.id} className="border-t">
                          <td className="p-1">{m.name}</td>
                          <td className="p-1">{show(m.old)}</td>
                          <td className="p-1 text-destructive">{tr("cm.21")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {changedX.length > 0 && (
                <label className="flex items-start gap-2 rounded-md border border-destructive/40 p-2 text-sm">
                  <input
                    type="checkbox"
                    aria-label={tr("cm.50")}
                    checked={full}
                    onChange={(e) => setFull(e.target.checked)}
                    className="mt-1"
                  />
                  <span>
                    {tr("cm.22", {
                      name: school.data?.name,
                      yearName,
                      length: changedX.length,
                    })}
                  </span>
                </label>
              )}
              {changedM.length + changedX.length === 0 && !plan.empty && (
                <div className="text-sm text-muted-foreground">{tr("cm.23")}</div>
              )}
              <Button disabled={blocked || busy} onClick={apply}>
                {tr("cm.24", { p: changedM.length + changedX.length })}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
