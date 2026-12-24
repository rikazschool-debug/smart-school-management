// Guardians + child relationships: Excel template → column mapping → server dry-run preview per row → row-by-row import.
// The server (import_guardian_row) decides create / link / exists / conflict; imported links stay unverified until approved.
import { useState } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Users } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { db } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { arabicError } from "@/lib/session";
import {
  checkGuardianRows,
  FIELDS,
  parseWorkbook,
  templateBook,
  type RawRow,
} from "@/lib/people-import";
import { useT, t as tt } from "@/i18n";

type Outcome = {
  action: "create" | "link" | "exists" | "conflict" | "error" | "skipped";
  reason: string;
};
type Line = {
  row: RawRow;
  payload: Record<string, string>;
  preview: Outcome;
  result?: Outcome;
};
const LABEL: Record<Outcome["action"], string> = {
  get create() {
    return tt("w28.814");
  },
  get link() {
    return tt("w28.815");
  },
  get exists() {
    return tt("w28.816");
  },
  get conflict() {
    return tt("w28.817");
  },
  get error() {
    return tt("w28.818");
  },
  get skipped() {
    return tt("w28.819");
  },
};
const TONE: Record<Outcome["action"], string> = {
  create: "text-primary",
  link: "text-primary",
  exists: "text-muted-foreground",
  conflict: "text-destructive",
  error: "text-destructive",
  skipped: "text-muted-foreground",
};
const fields = FIELDS.guardians;

async function counts(schoolId: string) {
  const [g, l] = await Promise.all([
    db.from("guardians").select("id", { count: "exact", head: true }).eq("school_id", schoolId),
    db
      .from("student_guardians")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId),
  ]);
  return { guardians: g.count ?? 0, links: l.count ?? 0 };
}

async function runRows(
  schoolId: string,
  lines: Line[],
  dry: boolean,
  set: (i: number, o: Outcome) => void,
) {
  // sequential when writing so a guardian created on one row is reused by the next row of the same person
  const step = dry ? 10 : 1;
  for (let i = 0; i < lines.length; i += step) {
    await Promise.all(
      lines.slice(i, i + step).map(async (ln, k) => {
        const { data, error } = await db.rpc("import_guardian_row", {
          _school: schoolId,
          _row: ln.payload,
          _dry: dry,
        });
        set(i + k, error ? { action: "error", reason: arabicError(error) } : (data as Outcome));
      }),
    );
  }
}

export function GuardianImport({ schoolId }: { schoolId: string }) {
  const tt = useT();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [buf, setBuf] = useState<ArrayBuffer | null>(null);
  const [map, setMap] = useState<Record<string, number> | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [before, setBefore] = useState<{
    guardians: number;
    links: number;
  } | null>(null);
  const [after, setAfter] = useState<{
    guardians: number;
    links: number;
  } | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const reset = () => {
    setBuf(null);
    setMap(null);
    setHeaders([]);
    setLines(null);
    setBefore(null);
    setAfter(null);
    setDone(false);
  };

  async function preview(rows: RawRow[]) {
    const { data: sc } = await db.from("schools").select("name").eq("id", schoolId).single();
    const checks = checkGuardianRows(rows, String(sc?.["name"] ?? ""));
    const next: Line[] = rows.map((row, i) => ({
      row,
      payload: checks[i]!.payload,
      preview: checks[i]!.errors.length
        ? { action: "error", reason: checks[i]!.errors.join(tt("w28.443")) }
        : { action: "skipped", reason: "…" },
    }));
    const todo = next.map((l, i) => [l, i] as const).filter(([l]) => l.preview.action !== "error");
    await runRows(
      schoolId,
      todo.map(([l]) => l),
      true,
      (k, o) => {
        next[todo[k]![1]]!.preview = o;
      },
    );
    setLines([...next]);
    setBefore(await counts(schoolId));
    setDone(false);
    setAfter(null);
  }
  async function onFile(f: File, override?: Record<string, number>) {
    setBusy(true);
    try {
      if (f.size > 5 * 1024 * 1024) throw new Error(tt("w28.820"));
      const b = await f.arrayBuffer();
      setBuf(b);
      const p = parseWorkbook(b, "guardians", override);
      if (p.problems.length) throw new Error(p.problems.join(tt("w28.821")));
      if (!p.rows.length) throw new Error(tt("w28.822"));
      if (p.rows.length > 2000) throw new Error(tt("w28.823"));
      setMap(p.mapping);
      setHeaders(p.headers);
      await preview(p.rows);
    } catch (e) {
      toast.error(arabicError(e));
      reset();
    } finally {
      setBusy(false);
    }
  }
  async function remap(key: string, col: string) {
    if (!buf || !map) return;
    const next = { ...map };
    if (col === "") delete next[key];
    else next[key] = Number(col);
    setBusy(true);
    try {
      const p = parseWorkbook(buf, "guardians", next);
      setMap(next);
      await preview(p.rows);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function write(onlyFailed = false) {
    if (!lines) return;
    setBusy(true);
    const next = lines.map((l) => ({ ...l }));
    const pick = next
      .map((l, i) => [l, i] as const)
      .filter(([l]) =>
        onlyFailed ? l.result?.action === "error" : ["create", "link"].includes(l.preview.action),
      );
    if (!onlyFailed)
      for (const l of next)
        if (!["create", "link"].includes(l.preview.action))
          l.result =
            l.preview.action === "exists"
              ? { action: "skipped", reason: l.preview.reason }
              : l.preview;
    try {
      await runRows(
        schoolId,
        pick.map(([l]) => l),
        false,
        (k, o) => {
          next[pick[k]![1]]!.result = o;
        },
      );
      setLines(next);
      setDone(true);
      setAfter(await counts(schoolId));
      qc.invalidateQueries();
      toast.success(tt("w28.824"));
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  function report() {
    if (!lines) return;
    const head = [
      tt("w28.825"),
      tt("w28.362"),
      tt("w28.826"),
      tt("w28.827"),
      "C‑Smart",
      tt("w28.828"),
      tt("w28.426"),
      tt("w28.829"),
    ];
    const body = lines.map((l) => {
      const o = l.result ?? l.preview;
      return [
        `${l.row.sheet} · ${l.row.line}`,
        l.payload["full_name"],
        l.payload["national_id"],
        l.payload["student_nid"],
        l.payload["student_csmart"],
        LABEL[l.preview.action],
        l.result ? LABEL[l.result.action] : "—",
        o.reason,
      ];
    });
    const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
    // keep IDs as text in the report too (leading zeros)
    for (let r = 1; r <= body.length; r++)
      for (const c of [2, 3, 4]) {
        const a = XLSX.utils.encode_cell({ r, c });
        if (ws[a]) {
          ws[a].t = "s";
          ws[a].z = "@";
        }
      }
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, tt("w28.830"));
    XLSX.writeFile(wb, tt("w28.831"));
  }

  const tally = (k: "preview" | "result") => {
    const t: Record<string, number> = {};
    for (const l of lines ?? []) {
      const o = k === "preview" ? l.preview : l.result;
      if (o) t[o.action] = (t[o.action] ?? 0) + 1;
    }
    return t;
  };
  const pv = tally("preview"),
    rs = tally("result");
  const ready = (pv["create"] ?? 0) + (pv["link"] ?? 0);
  const colName = (c: number) =>
    `${XLSX.utils.encode_col(c)}${headers[c] ? ` — ${headers[c]}` : ""}`;
  const cols = Math.max(0, ...headers.map((_, i) => i)) + 1;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        <Users className="size-4" /> {tt("w28.832")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!busy && !o) setOpen(false);
        }}
      >
        <DialogContent dir="rtl" className="max-h-[92dvh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{tt("w28.833")}</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">{tt("w28.834")}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => XLSX.writeFile(templateBook("guardians"), tt("w28.835"))}
            >
              {tt("w28.836")}
            </Button>
            <label className="inline-flex cursor-pointer items-center rounded-md border bg-background px-3 py-1.5 text-sm hover:bg-muted">
              {tt("w28.837")}
              <input
                type="file"
                accept=".xlsx,.xls"
                className="sr-only"
                aria-label={tt("w28.838")}
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void onFile(f);
                }}
              />
            </label>
            {lines && (
              <Button variant="outline" size="sm" onClick={report}>
                {tt("w28.839")}
              </Button>
            )}
          </div>
          {busy && <p className="text-sm">{tt("w28.840")}</p>}
          {map && lines && (
            <div className="space-y-3">
              <details open={!done} className="rounded-lg border p-2">
                <summary className="cursor-pointer text-sm font-medium">{tt("w28.841")}</summary>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {fields.map((f) => (
                    <label key={f.key} className="space-y-1 text-xs">
                      <span>
                        {f.label}
                        {f.required ? " *" : ""}
                      </span>
                      <select
                        aria-label={tt("w28.842", { label: f.label })}
                        className={selectCls("w-full", true)}
                        value={map[f.key] ?? ""}
                        disabled={busy || done}
                        onChange={(e) => void remap(f.key, e.target.value)}
                      >
                        <option value="">{tt("w28.843")}</option>
                        {Array.from({ length: cols }, (_, c) => (
                          <option key={c} value={c}>
                            {colName(c)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </details>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <div className="rounded-lg border p-2">
                  <p className="font-medium">
                    {tt("w28.844")}
                    {lines.length} {tt("w28.845")}
                  </p>
                  <p>
                    {tt("w28.846")} {pv["create"] ?? 0} {tt("w28.847")} {pv["link"] ?? 0}{" "}
                    {tt("w28.848")} {pv["exists"] ?? 0} {tt("w28.849")} {pv["conflict"] ?? 0}{" "}
                    {tt("w28.850")} {pv["error"] ?? 0}
                  </p>
                  {before && (
                    <p className="text-xs text-muted-foreground">
                      {tt("w28.442")} {before.guardians} {tt("w28.851")} {before.links}{" "}
                      {tt("w28.852")}
                    </p>
                  )}
                </div>
                {done && (
                  <div className="rounded-lg border p-2">
                    <p className="font-medium">{tt("w28.426")}</p>
                    <p>
                      {tt("w28.853")} {rs["create"] ?? 0} {tt("w28.854")} {rs["link"] ?? 0}{" "}
                      {tt("w28.855")} {(rs["conflict"] ?? 0) + (rs["error"] ?? 0)} {tt("w28.856")}{" "}
                      {rs["skipped"] ?? 0}
                    </p>
                    {after && (
                      <p className="text-xs text-muted-foreground">
                        {tt("w28.857")} {after.guardians} {tt("w28.851")} {after.links}{" "}
                        {tt("w28.852")}
                      </p>
                    )}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {!done && (
                  <Button disabled={busy || !ready} onClick={() => void write()}>
                    {tt("w28.858")} {ready} {tt("w28.859")}
                  </Button>
                )}
                {done && (rs["error"] ?? 0) > 0 && (
                  <Button variant="outline" disabled={busy} onClick={() => void write(true)}>
                    {tt("w28.860")}
                  </Button>
                )}
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="bg-muted">
                    <tr>
                      {[
                        tt("w28.861"),
                        tt("w28.362"),
                        tt("w28.862"),
                        tt("w28.387"),
                        tt("w28.863"),
                        tt("w28.828"),
                        done ? tt("w28.426") : "",
                        tt("w28.829"),
                      ].map((h, i) => (
                        <th key={i} className="p-1.5 text-start">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, i) => {
                      const o = l.result ?? l.preview;
                      return (
                        <tr key={i} className="border-t">
                          <td className="p-1.5">
                            {l.row.sheet} · {l.row.line}
                          </td>
                          <td className="p-1.5">{l.payload["full_name"]}</td>
                          <td className="p-1.5" dir="ltr">
                            {l.payload["national_id"]}
                          </td>
                          <td className="p-1.5" dir="ltr">
                            {l.payload["phone"]}
                          </td>
                          <td className="p-1.5" dir="ltr">
                            {l.payload["student_nid"] || "—"} / {l.payload["student_csmart"] || "—"}
                          </td>
                          <td className={`p-1.5 ${TONE[l.preview.action]}`}>
                            {LABEL[l.preview.action]}
                          </td>
                          <td className={`p-1.5 ${l.result ? TONE[l.result.action] : ""}`}>
                            {l.result ? LABEL[l.result.action] : ""}
                          </td>
                          <td className="p-1.5">{o.reason}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
