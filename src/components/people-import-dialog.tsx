import { useWorkspaceYear } from "@/lib/workspace-year";
// Students / teachers: Excel import (ministry reports or the blank template) and single add — one set of rules (src/lib/people-import.ts).
// Academic rows are written row by row with the RLS client; logins are created/linked by provisionAccounts (fixed roles only).
import { useEffect, useState } from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { FileUp, UserPlus } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { arabicError } from "@/lib/session";
import { provisionAccounts } from "@/lib/accounts.functions";
import { prepareImportedStudentFees } from "@/lib/wafeq-financial.functions";
import { arabicToEnglishName, displayNameOf } from "@/lib/student-intake";
import {
  FIELDS,
  csmartKey,
  norm,
  parseWorkbook,
  sectionSuggestion,
  templateBook,
  validate,
  type CheckedRow,
  type Lookups,
  type PKind,
  type RawRow,
} from "@/lib/people-import";
import { ACCOUNT_STATE } from "@/components/guardian-quick-add";
import { GuardianSourcePick } from "@/components/guardian-source-pick";
import { useT, t as tt } from "@/i18n";

type Stage = { ok: boolean; msg: string } | null;
type Result = {
  key: string;
  line: string;
  name: string;
  academic: Stage;
  placement: Stage;
  guardian: Stage;
  account: Stage;
  guardianAccount: Stage;
  fees: Stage;
  invoice: Stage;
  feeCount?: number;
  financeNew?: boolean;
  row: CheckedRow;
};
const TITLE: Record<PKind, string> = {
  get students() {
    return tt("w28.1012");
  },
  get teachers() {
    return tt("w28.1013");
  },
};

type SecOpt = { id: string; label: string };
async function loadLookups(
  kind: PKind,
  schoolId: string,
  yearId: string | null,
): Promise<Lookups & { secList: SecOpt[] }> {
  if (kind === "students") {
    const [ex, secs, enr] = await Promise.all([
      db
        .from("students")
        .select("id, national_id, csmart_no")
        .eq("school_id", schoolId)
        .limit(20000),
      yearId
        ? db
            .from("sections")
            .select("id, name, capacity, year_id, grades(name)")
            .eq("school_id", schoolId)
            .eq("year_id", yearId)
        : db
            .from("sections")
            .select("id, name, capacity, year_id, grades(name), academic_years!inner(is_current)")
            .eq("school_id", schoolId)
            .eq("academic_years.is_current", true),
      db
        .from("enrollments")
        .select("section_id")
        .eq("school_id", schoolId)
        .eq("status", "active")
        .limit(50000),
    ]);
    if (ex.error) throw ex.error;
    if (secs.error) throw secs.error;
    const used = new Map<string, number>();
    for (const e of (enr.data ?? []) as Row[])
      used.set(e["section_id"], (used.get(e["section_id"]) ?? 0) + 1);
    return {
      existingIds: new Map(
        ((ex.data ?? []) as Row[])
          .filter((x) => x["national_id"])
          .map((x) => [String(x["national_id"]).replace(/\D/g, ""), x["id"]]),
      ),
      existingCsmart: new Map(
        ((ex.data ?? []) as Row[])
          .filter((x) => x["csmart_no"])
          .map((x) => [csmartKey(String(x["csmart_no"])), x["id"]]),
      ),
      rowCsmart: new Map(
        ((ex.data ?? []) as Row[])
          .filter((x) => x["csmart_no"])
          .map((x) => [x["id"], String(x["csmart_no"])]),
      ),
      existingPhones: new Map(),
      departments: new Map(),
      sections: new Map(
        ((secs.data ?? []) as Row[]).map((x) => [
          `${norm(x["grades"]?.["name"])}|${norm(x["name"])}`,
          {
            id: x["id"],
            year_id: x["year_id"],
            capacity: x["capacity"],
            used: used.get(x["id"]) ?? 0,
          },
        ]),
      ),
      secList: ((secs.data ?? []) as Row[])
        .map((x) => ({
          id: x["id"],
          label: `${x["grades"]?.["name"] ?? ""} / ${x["name"]}`,
        }))
        .sort((a, b) => a.label.localeCompare(b.label, "ar")),
    };
  }
  const [ex, ids, deps] = await Promise.all([
    db.from("teachers").select("id, phone").eq("school_id", schoolId).limit(20000),
    db.rpc("teacher_id_status", { _school: schoolId }),
    db.from("departments").select("id, name").eq("school_id", schoolId),
  ]);
  if (ex.error) throw ex.error;
  const { normPhone } = await import("@/lib/people-import");
  // no people_identity.view → no ID lookups; IDs from the file are then skipped (server trigger refuses them anyway)
  const nidLocked = !!ids.error;
  const nidOf = new Map(
    ((ids.data ?? []) as Row[]).map((x) => [x["teacher_id"], x["national_id"]]),
  );
  const rows: Record<string, unknown>[] = ((ex.data ?? []) as Record<string, unknown>[]).map((x) =>
    Object.assign({}, x, { national_id: nidOf.get(x["id"]) ?? null }),
  );
  return {
    existingIds: new Map(
      rows.filter((x) => x["national_id"]).map((x) => [String(x["national_id"]), String(x["id"])]),
    ),
    existingPhones: new Map(
      rows
        .map((x) => [normPhone(x["phone"]) ?? "", x["id"]] as [string, string])
        .filter(([p]) => p),
    ),
    departments: new Map(((deps.data ?? []) as Row[]).map((x) => [norm(x["name"]), x["id"]])),
    sections: new Map(),
    rowNid: new Map(
      rows.filter((x) => x["national_id"]).map((x) => [String(x["id"]), String(x["national_id"])]),
    ),
    secList: [],
    nidLocked,
  };
}

// Single student add: these fields get dedicated controls (calendar, cascading stage→grade→section, relationship list, 966 mobile).
type Opt = { id: string; name: string; parent: string | null };
function FormSection({
  n,
  title,
  hint,
  children,
}: {
  n: number;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {n}
        </span>
        <h3 className="font-semibold">{title}</h3>
        {hint && <span className="text-xs text-muted-foreground">— {hint}</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function StudentSingleExtras({
  schoolId,
  v,
  set,
  plain,
}: {
  schoolId: string;
  v: Record<string, string>;
  set: (x: Record<string, string>) => void;
  plain: (key: string) => React.ReactNode;
}) {
  const tt = useT();
  const yearId = (useWorkspaceYear(schoolId)?.year?.id as string | undefined) ?? null;
  const [stages, setStages] = useState<Opt[]>([]),
    [grades, setGrades] = useState<Opt[]>([]),
    [secs, setSecs] = useState<Opt[]>([]);
  const [stage, setStage] = useState(""),
    [grade, setGrade] = useState(""),
    [sec, setSec] = useState("");
  useEffect(() => {
    let off = false;
    void (async () => {
      // with an open year, stage/grade choices come from that year's offered structure (same source as the academic setup)
      const structure = yearId
        ? await db.rpc("school_year_structure", {
            _school: schoolId,
            _year: yearId,
          })
        : null;
      const [st, gr, se] = await Promise.all([
        structure
          ? Promise.resolve({ data: structure.data?.stages ?? [] })
          : db
              .from("stages")
              .select("id, name, sort_order")
              .eq("school_id", schoolId)
              .order("sort_order"),
        structure
          ? Promise.resolve({ data: structure.data?.grades ?? [] })
          : db
              .from("grades")
              .select("id, name, stage_id, sort_order")
              .eq("school_id", schoolId)
              .order("sort_order"),
        yearId
          ? db
              .from("sections")
              .select("id, name, grade_id")
              .eq("school_id", schoolId)
              .eq("year_id", yearId)
              .order("name")
          : db
              .from("sections")
              .select("id, name, grade_id, academic_years!inner(is_current)")
              .eq("school_id", schoolId)
              .eq("academic_years.is_current", true)
              .order("name"),
      ]);
      if (off) return;
      setStages(
        ((st.data ?? []) as Row[]).map((x) => ({
          id: x["id"],
          name: x["name"],
          parent: null,
        })),
      );
      setGrades(
        ((gr.data ?? []) as Row[]).map((x) => ({
          id: x["id"],
          name: x["name"],
          parent: x["stage_id"],
        })),
      );
      setSecs(
        ((se.data ?? []) as Row[]).map((x) => ({
          id: x["id"],
          name: x["name"],
          parent: x["grade_id"],
        })),
      );
    })();
    return () => {
      off = true;
    };
  }, [schoolId, yearId]);
  const name = (l: Opt[], id: string) => l.find((x) => x.id === id)?.name ?? "";
  const bd = v["birth_date"] ? new Date(v["birth_date"] + "T00:00:00") : undefined;
  const ph = v["guardian_phone"] ?? "";
  const sel = selectCls("w-full");
  return (
    <div className="space-y-4">
      <FormSection n={1} title={tt("w28.708")}>
        {plain("full_name")}
        {plain("display_name")}
        {plain("national_id")}
        {plain("csmart_no")}
        <div className="space-y-1">
          <Label>{tt("w28.1014")}</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className={cn("w-full justify-start font-normal", !bd && "text-muted-foreground")}
              >
                <CalendarIcon className="size-4" />
                {bd ? format(bd, "yyyy/MM/dd") : tt("w28.1015")}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={bd}
                captionLayout="dropdown"
                startMonth={new Date(1995, 0)}
                endMonth={new Date()}
                defaultMonth={bd ?? new Date(new Date().getFullYear() - 8, 0)}
                onSelect={(d) => set({ ...v, birth_date: d ? format(d, "yyyy-MM-dd") : "" })}
                className="p-3 pointer-events-auto"
              />
            </PopoverContent>
          </Popover>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-gender">{tt("w28.1016")}</Label>
          <select
            id="ps-gender"
            className={sel}
            value={v["gender"] ?? ""}
            onChange={(e) => set({ ...v, gender: e.target.value })}
          >
            <option value="">{tt("w28.1017")}</option>
            <option value="ذكر">{tt("w28.1018")}</option>
            <option value="أنثى">{tt("w28.1019")}</option>
          </select>
        </div>
      </FormSection>
      <FormSection n={2} title={tt("w28.1020")} hint={tt("w28.1021")}>
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="ps-stage">{tt("w28.363")}</Label>
          <select
            id="ps-stage"
            className={sel}
            value={stage}
            onChange={(e) => {
              setStage(e.target.value);
              setGrade("");
              setSec("");
              set({ ...v, grade: "", section: "" });
            }}
          >
            <option value="">{tt("w28.374")}</option>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-grade">{tt("w28.376")}</Label>
          <select
            id="ps-grade"
            className={sel}
            disabled={!stage}
            value={grade}
            onChange={(e) => {
              setGrade(e.target.value);
              setSec("");
              set({ ...v, grade: name(grades, e.target.value), section: "" });
            }}
          >
            <option value="">{stage ? tt("w28.1022") : tt("w28.377")}</option>
            {grades
              .filter((g) => g.parent === stage)
              .map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-sec">{tt("w28.290")}</Label>
          <select
            id="ps-sec"
            className={sel}
            disabled={!grade}
            value={sec}
            onChange={(e) => {
              setSec(e.target.value);
              set({ ...v, section: name(secs, e.target.value) });
            }}
          >
            <option value="">{grade ? tt("w28.1023") : tt("w28.1024")}</option>
            {secs
              .filter((s) => s.parent === grade)
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </div>
      </FormSection>
      <FormSection n={3} title={tt("w28.362")} hint={tt("w28.1025")}>
        <GuardianSourcePick
          schoolId={schoolId}
          onPick={(g) =>
            set({
              ...v,
              guardian_name: g.name,
              guardian_id: g.id,
              guardian_phone: g.phone,
            })
          }
        />
        {plain("guardian_name")}
        {plain("guardian_id")}
        <div className="space-y-1">
          <Label htmlFor="ps-gphone">{tt("w28.1026")}</Label>
          <div dir="ltr" className="flex">
            <span className="inline-flex items-center rounded-s-md border border-e-0 bg-muted px-3 text-sm text-muted-foreground">
              966
            </span>
            <Input
              id="ps-gphone"
              dir="ltr"
              inputMode="numeric"
              className="rounded-s-none"
              placeholder="5XXXXXXXX"
              maxLength={9}
              value={ph}
              onChange={(e) => {
                let d = e.target.value.replace(/\D/g, "");
                if (d.startsWith("966")) d = d.slice(3);
                if (d.startsWith("0")) d = d.slice(1);
                set({ ...v, guardian_phone: d.slice(0, 9) });
              }}
            />
          </div>
          <p className="text-xs text-muted-foreground">{tt("w28.1027")}</p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps-rel">{tt("w28.880")}</Label>
          <select
            id="ps-rel"
            className={sel}
            value={v["relationship"] ?? ""}
            onChange={(e) => set({ ...v, relationship: e.target.value })}
          >
            <option value="">{tt("w28.1017")}</option>
            {[tt("w28.1028"), tt("w28.1029"), tt("w28.1030"), tt("w28.1031"), tt("w28.291")].map(
              (r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ),
            )}
          </select>
          {v["relationship"] === "أخرى" && (
            <Input
              className="mt-2"
              aria-label={tt("w28.1032")}
              placeholder={tt("w28.1033")}
              maxLength={30}
              value={v["relationship_other"] ?? ""}
              onChange={(e) => set({ ...v, relationship_other: e.target.value })}
            />
          )}
        </div>
      </FormSection>
    </div>
  );
}

const AR_VALUE: Record<string, string> = {
  get male() {
    return tt("w28.1018");
  },
  get female() {
    return tt("w28.1019");
  },
  get father() {
    return tt("w28.1028");
  },
  get mother() {
    return tt("w28.1029");
  },
  get brother() {
    return tt("w28.1030");
  },
  get sister() {
    return tt("w28.1031");
  },
  get other() {
    return tt("w28.291");
  },
};
const shown = (key: string, v: unknown) => {
  const t = String(v ?? "");
  return key === "gender" || key === "relationship" ? (AR_VALUE[t] ?? t) : t;
};

// Display name follows the full name (first + last word) until the user types their own.
const autoDn = (n: string) => {
  const w = n.trim().split(/\s+/).filter(Boolean);
  return w.length > 1 ? `${w[0]} ${w[w.length - 1]}` : (w[0] ?? "");
};
function fillDn(cur: Record<string, string>, key: string, val: string): Record<string, string> {
  const next = { ...cur, [key]: val };
  if (key === "full_name") {
    const dn = cur["display_name"] ?? "";
    if (!dn || dn === autoDn(cur["full_name"] ?? "")) next["display_name"] = autoDn(val);
  }
  return next;
}

export function PeopleImport({
  kind,
  schoolId,
  onSingle,
}: {
  kind: PKind;
  schoolId: string;
  /** a screen that owns its own add flow (new-student wizard) opens it from the same button */ onSingle?: () => void;
}) {
  const tt = useT();
  const yearId = (useWorkspaceYear(schoolId)?.year?.id as string | undefined) ?? null;
  const qc = useQueryClient();
  const provision = useServerFn(provisionAccounts);
  const prepareFees = useServerFn(prepareImportedStudentFees);
  const fields = FIELDS[kind];
  const [open, setOpen] = useState<"import" | "single" | null>(null);
  const [buf, setBuf] = useState<ArrayBuffer | null>(null);
  const [map, setMap] = useState<Record<string, number> | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [sheets, setSheets] = useState(0);
  const [rows, setRows] = useState<CheckedRow[] | null>(null);
  const [results, setResults] = useState<Result[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [single, setSingle] = useState<Record<string, string>>({});
  const [raw, setRaw] = useState<RawRow[]>([]);
  const [lookups, setLookups] = useState<(Lookups & { secList: SecOpt[] }) | null>(null);
  const [choice, setChoice] = useState<Map<string, string>>(new Map());
  const reset = () => {
    setBuf(null);
    setMap(null);
    setRows(null);
    setResults(null);
    setHeaders([]);
    setSheets(0);
    setLookups(null);
    setChoice(new Map());
    setRaw([]);
  };

  async function check(list: RawRow[], ch = choice) {
    const lk = lookups ?? (await loadLookups(kind, schoolId, yearId));
    setLookups(lk);
    setRaw(list);
    setRows(validate(kind, list, { ...lk, sectionChoice: ch }));
  }
  function choose(key: string, id: string) {
    const next = new Map(choice);
    if (id) next.set(key, id);
    else next.delete(key);
    setChoice(next);
    if (lookups) setRows(validate(kind, raw, { ...lookups, sectionChoice: next }));
  }
  async function onFile(f: File, override?: Record<string, number>) {
    setBusy(true);
    try {
      if (f.size > 5 * 1024 * 1024) throw new Error(tt("w28.820"));
      const b = await f.arrayBuffer();
      setBuf(b);
      const p = parseWorkbook(b, kind, override);
      if (p.problems.length) throw new Error(p.problems.join(tt("w28.821")));
      if (!p.rows.length) throw new Error(tt("w28.822"));
      if (p.rows.length > 2000) throw new Error(tt("w28.823"));
      setMap(p.mapping);
      setHeaders(p.headers);
      setSheets(p.sheets);
      setResults(null);
      await check(p.rows);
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
      const p = parseWorkbook(buf, kind, next);
      setMap(next);
      await check(p.rows);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }

  /** Each stage is idempotent: existing rows are reused (national ID / mobile), so a retry never duplicates. */
  async function write(list: CheckedRow[], prev?: Result[]) {
    setBusy(true);
    const out: Result[] = [];
    for (const r of list) {
      const key = `${r.sheet}:${r.line}`;
      const res: Result = {
        key,
        line: `${r.sheet} · ${r.line}`,
        name: String(r.data["full_name"] ?? ""),
        academic: null,
        placement: null,
        guardian: null,
        account: null,
        guardianAccount: null,
        fees: null,
        invoice: null,
        financeNew: !r.existingId,
        row: r,
      };
      if (prev?.find((p) => p.key === key)?.financeNew) res.financeNew = true;
      out.push(res);
      if (r.errors.length) {
        res.academic = { ok: false, msg: r.errors.join(tt("w28.443")) };
        continue;
      }
      const d = r.data;
      let id = r.existingId ?? null;
      if (!id) {
        const payload: Row =
          kind === "students"
            ? {
                school_id: schoolId,
                excel_invoice_manual: true,
                full_name: d["full_name"],
                display_name: d["display_name"] || displayNameOf(String(d["full_name"] ?? "")),
                name_en: d["name_en"] || arabicToEnglishName(String(d["full_name"] ?? "")),
                national_id: d["national_id"],
                nationality: d["nationality"],
                csmart_no: d["csmart_no"] ?? null,
                birth_date: d["birth_date"],
                gender: d["gender"],
                addr_street: d["addr_street"],
                addr_district: d["addr_district"],
                addr_city: d["addr_city"],
                addr_country: d["addr_country"],
                addr_short: d["addr_short"],
                status: "active",
              }
            : {
                school_id: schoolId,
                full_name: d["full_name"],
                display_name: d["display_name"] ?? null,
                national_id: (lookups as { nidLocked?: boolean } | undefined)?.nidLocked
                  ? null
                  : d["national_id"],
                phone: d["phone"],
                email: d["email"],
                specialization: d["specialization"],
                department_id: r.department_id ?? null,
                status: "active",
              };
        const ins = await db.from(kind).insert(payload).select("id").single();
        if (ins.error) {
          // a previous attempt may have saved it: look it up instead of duplicating
          const q =
            kind === "students"
              ? db
                  .from("students")
                  .select("id")
                  .eq("school_id", schoolId)
                  .eq("national_id", d["national_id"])
              : db.from("teachers").select("id").eq("school_id", schoolId).eq("phone", d["phone"]);
          const again = await q.maybeSingle();
          if (!again.data) {
            res.academic = { ok: false, msg: arabicError(ins.error) };
            continue;
          }
          id = again.data["id"];
        } else id = ins.data["id"];
        res.academic = { ok: true, msg: tt("w28.1034") };
      } else if (kind === "students" && d["csmart_no"]) {
        // fill a missing C‑Smart number only; a stored different number was already rejected as a conflict
        const up = await db
          .from("students")
          .update({ csmart_no: d["csmart_no"] })
          .eq("id", id)
          .is("csmart_no", null);
        res.academic = up.error
          ? { ok: false, msg: arabicError(up.error) }
          : { ok: true, msg: tt("w28.1035") };
        if (up.error) continue;
      } else if (
        kind === "teachers" &&
        d["national_id"] &&
        !lookups?.rowNid?.get(id) &&
        !(lookups as { nidLocked?: boolean } | undefined)?.nidLocked
      ) {
        // existing teacher without an ID: record it through the checked server path (refuses an ID owned by someone else)
        const up = await db.rpc("teacher_nid_save", {
          _teacher: id,
          _nid: d["national_id"],
        });
        res.academic = up.error
          ? { ok: false, msg: arabicError(up.error) }
          : { ok: true, msg: tt("w28.1036") };
        if (up.error) continue;
      } else res.academic = { ok: true, msg: tt("w28.1035") };
      (r as CheckedRow & { savedId?: string }).savedId = id!;
      if (kind === "students") {
        if (r.section) {
          const cur = await db
            .from("enrollments")
            .select("section_id")
            .eq("student_id", id)
            .eq("year_id", r.section.year_id)
            .eq("status", "active")
            .maybeSingle();
          if (cur.data?.["section_id"] === r.section.id)
            res.placement = { ok: true, msg: tt("w28.1037") };
          else if (cur.data) res.placement = { ok: false, msg: tt("w28.1038") };
          else {
            // Import provenance is set before the placement creates dues: those dues wait for «إصدار الفواتير». Existing dues are never rewritten.
            const mark = await db
              .from("students")
              .update({ excel_invoice_manual: true })
              .eq("id", id);
            if (mark.error) {
              res.placement = { ok: false, msg: arabicError(mark.error) };
              continue;
            }
            const en = await db.from("enrollments").insert({
              student_id: id,
              section_id: r.section.id,
              year_id: r.section.year_id,
              school_id: schoolId,
            });
            res.placement = en.error
              ? { ok: false, msg: arabicError(en.error) }
              : { ok: true, msg: tt("w28.1039") };
            if (!en.error) res.financeNew = true;
          }
        }
        if (d["guardian_name"] && (d["guardian_id"] || d["guardian_phone"])) {
          const g = await db.rpc("upsert_student_guardian", {
            _student: id,
            _name: d["guardian_name"],
            _phone: d["guardian_phone"] ?? "",
            _national_id: d["guardian_id"] ?? "",
            _relationship: d["relationship"] ?? "father",
          });
          if (g.error) res.guardian = { ok: false, msg: arabicError(g.error) };
          else {
            const gg = (g.data as Row[])[0] ?? {};
            const gid = String(gg["guardian_id"] ?? "");
            (res as Result & { gid?: string }).gid = gid;
            res.guardian = {
              ok: true,
              msg: gg["created"] ? tt("w28.1040") : tt("w28.1041"),
            };
            if (gid && d["guardian_nationality"]) {
              const nat = await db
                .from("guardians")
                .update({ nationality: d["guardian_nationality"] })
                .eq("id", gid)
                .is("nationality", null);
              if (nat.error)
                res.guardian = {
                  ok: false,
                  msg: `رُبط ولي الأمر، وتعذّر حفظ جنسيته: ${arabicError(nat.error)}`,
                };
            }
          }
        }
        if (r.section && res.placement?.ok && res.financeNew) {
          try {
            const saved = await prepareFees({
              data: {
                studentId: id!,
                yearId: r.section.year_id,
                terms: r.terms ?? [1, 2],
                due1: d["due1"] ?? null,
                due2: d["due2"] ?? null,
              },
            });
            res.feeCount = Number(saved.fees ?? 0);
            res.fees = {
              ok: true,
              msg: res.feeCount
                ? `حُفظت ${res.feeCount} من رسوم الفصول المختارة وتواريخها`
                : "لم تُنشأ رسوم: تحقق من سعر الصف المعتمد",
            };
          } catch (error) {
            res.fees = { ok: false, msg: arabicError(error) };
          }
        }
      }
    }
    // accounts in batches (server: permission re-check, fixed role, no password/role change for existing accounts)
    const accKind = kind === "students" ? "student" : "teacher";
    const ids = out
      .filter((x) => x.academic?.ok)
      .map((x) => (x.row as CheckedRow & { savedId?: string }).savedId!)
      .filter(Boolean);
    const gids = out.map((x) => (x as Result & { gid?: string }).gid).filter(Boolean) as string[];
    const apply = async (
      k: "student" | "teacher" | "guardian",
      list: string[],
      set: (x: Result, s: Stage) => void,
      pick: (x: Result) => string | undefined,
    ) => {
      for (let i = 0; i < list.length; i += 50) {
        const part = [...new Set(list.slice(i, i + 50))];
        try {
          const rs = await provision({ data: { kind: k, ids: part } });
          for (const x of out) {
            const pid = pick(x);
            const m = pid ? rs.find((y) => y.id === pid) : undefined;
            if (m)
              set(
                x,
                m.state === "error"
                  ? { ok: false, msg: m.msg ?? tt("w28.1042") }
                  : {
                      ok: !["review", "missing_phone", "missing_id"].includes(m.state),
                      msg: ACCOUNT_STATE[m.state] ?? m.state,
                    },
              );
          }
        } catch (e) {
          for (const x of out)
            if (part.includes(pick(x) ?? "")) set(x, { ok: false, msg: arabicError(e) });
        }
      }
    };
    await apply(
      accKind,
      ids,
      (x, s) => {
        x.account = s;
      },
      (x) => (x.row as CheckedRow & { savedId?: string }).savedId,
    );
    if (gids.length)
      await apply(
        "guardian",
        gids,
        (x, s) => {
          x.guardianAccount = s;
        },
        (x) => (x as Result & { gid?: string }).gid,
      );
    if (kind === "students")
      for (const x of out) {
        x.invoice = {
          ok: true,
          msg: "لا تُصدر فواتير عند الاستيراد؛ حدّد الطلاب ثم اختر إصدار الفواتير من الإجراءات.",
        };
      }
    const merged = prev ? prev.map((p) => out.find((o) => o.key === p.key) ?? p) : out;
    setResults(merged);
    setBusy(false);
    qc.invalidateQueries();
    const failed = merged.filter(hasFailure).length;
    toast.success(tt("w28.1043", { p0: merged.length - failed, failed }));
    return merged;
  }
  const hasFailure = (x: Result) =>
    [x.academic, x.placement, x.guardian, x.account, x.guardianAccount, x.fees, x.invoice].some(
      (s) => s && !s.ok,
    );

  async function retry() {
    if (!results) return;
    const fresh = await loadLookups(kind, schoolId, yearId);
    const again = validate(
      kind,
      results.filter(hasFailure).map((x) => x.row),
      { ...fresh, sectionChoice: choice },
    );
    await write(again, results);
  }

  function downloadReport() {
    if (!results) return;
    const s = (x: Stage) => (x ? `${x.ok ? "✓" : "✗"} ${x.msg}` : "—");
    const head =
      kind === "students"
        ? [
            tt("w28.825"),
            tt("w28.970"),
            tt("w28.1044"),
            tt("w28.1020"),
            tt("w28.362"),
            "الرسوم",
            tt("w28.1045"),
            tt("w28.1046"),
            "فاتورة وافق",
          ]
        : [tt("w28.825"), tt("w28.970"), tt("w28.1044"), tt("w28.1047")];
    const body = results.map((x) =>
      kind === "students"
        ? [
            x.line,
            x.name,
            s(x.academic),
            s(x.placement),
            s(x.guardian),
            s(x.fees),
            s(x.account),
            s(x.guardianAccount),
            s(x.invoice),
          ]
        : [x.line, x.name, s(x.academic), s(x.account)],
    );
    const ws = XLSX.utils.aoa_to_sheet([head, ...body]);
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, tt("w28.830"));
    XLSX.writeFile(wb, tt("w28.1048", { p0: TITLE[kind] }));
  }

  async function addSingle(e: React.FormEvent) {
    e.preventDefault();
    // a single added student is always linked to a guardian (same ID or mobile reuses the existing guardian)
    if (
      kind === "students" &&
      (!(single["guardian_name"] ?? "").trim() || !(single["guardian_id"] ?? "").trim())
    )
      return void toast.error(tt("w28.1049"));
    setBusy(true);
    try {
      const raw: RawRow = {
        sheet: tt("w28.1050"),
        line: 1,
        values: Object.fromEntries(fields.map((f) => [f.key, single[f.key] ?? ""])),
        formulas: [],
      };
      if (kind === "students")
        raw.values["guardian_phone"] = single["guardian_phone"]
          ? "966" + single["guardian_phone"]
          : "";
      const [r] = validate(kind, [raw], await loadLookups(kind, schoolId, yearId));
      if (r!.errors.length) {
        setBusy(false);
        return void toast.error(r!.errors.join(tt("w28.443")));
      }
      if (kind === "students" && single["relationship"] === "أخرى") {
        const other = (single["relationship_other"] ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
        if (!other) {
          setBusy(false);
          return void toast.error(tt("w28.1051"));
        }
        r!.data["relationship"] = other;
      }
      await write([r!]);
    } catch (err) {
      toast.error(arabicError(err));
      setBusy(false);
    }
  }

  const plainField = (key: string) => {
    const f = fields.find((x) => x.key === key);
    if (!f) return null;
    return (
      <div key={f.key} className="space-y-1">
        <Label htmlFor={`ps-${f.key}`}>
          {f.label}
          {f.required ? " *" : ""}
        </Label>
        <Input
          id={`ps-${f.key}`}
          dir={
            /phone|national_id|csmart_no|guardian_id|birth_date|email/.test(f.key)
              ? "ltr"
              : undefined
          }
          placeholder={f.hint}
          value={single[f.key] ?? ""}
          onChange={(e) => setSingle(fillDn(single, f.key, e.target.value))}
        />
      </div>
    );
  };
  const valid = rows?.filter((r) => !r.errors.length).length ?? 0;
  const unmatched = (() => {
    const m = new Map<string, { key: string; grade: string; section: string; count: number }>();
    for (const r of rows ?? []) {
      const u = r.unmatchedSection;
      if (!u) continue;
      const cur = m.get(u.key) ?? { ...u, count: 0 };
      cur.count++;
      m.set(u.key, cur);
    }
    for (const k of choice.keys())
      if (!m.has(k)) {
        const r = rows?.find(
          (x) => `${norm(x.values["grade"])}|${norm(x.values["section"])}` === k,
        );
        if (r)
          m.set(k, {
            key: k,
            grade: r.values["grade"] ?? "",
            section: r.values["section"] ?? "",
            count: rows!.filter(
              (x) => `${norm(x.values["grade"])}|${norm(x.values["section"])}` === k,
            ).length,
          });
      }
    return [...m.values()];
  })();
  const cols = Math.max(0, ...headers.map((_, i) => i)) + 1;
  const colName = (c: number) =>
    `${XLSX.utils.encode_col(c)}${headers[c] ? ` — ${headers[c]}` : ""}`;
  const stageCell = (x: Stage) =>
    !x ? (
      <span className="text-muted-foreground">—</span>
    ) : (
      <span className={x.ok ? "text-primary" : "text-destructive"}>{x.msg}</span>
    );
  return (
    <>
      <Button
        size="sm"
        className={kind === "students" ? "order-last" : undefined}
        onClick={() => {
          if (onSingle) return void onSingle();
          reset();
          setSingle({});
          setOpen("single");
        }}
      >
        <UserPlus className="size-4" /> {kind === "students" ? tt("w28.1052") : tt("w28.1053")}
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          reset();
          setOpen("import");
        }}
      >
        <FileUp className="size-4" /> {tt("w28.1054")}
      </Button>
      <Dialog
        open={!!open}
        onOpenChange={(o) => {
          if (!busy && !o) setOpen(null);
        }}
      >
        <DialogContent dir="rtl" className="max-h-[92dvh] max-w-5xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {open === "single"
                ? tt("w28.1055", {
                    p0: kind === "students" ? tt("w28.515") : tt("w28.516"),
                  })
                : tt("w28.1056", { p0: TITLE[kind] })}
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            {kind === "students" ? tt("w28.1057") : tt("w28.1058")}
          </p>
          {open === "single" && !results && (
            <form
              onSubmit={addSingle}
              className={kind === "students" ? "space-y-4" : "grid gap-3 sm:grid-cols-2"}
            >
              {kind === "students" ? (
                <StudentSingleExtras
                  schoolId={schoolId}
                  v={single}
                  set={setSingle}
                  plain={plainField}
                />
              ) : (
                fields.map((f) => plainField(f.key))
              )}
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" disabled={busy}>
                  {busy ? tt("w28.54") : kind === "students" ? tt("w28.1059") : tt("w28.985")}
                </Button>
              </div>
            </form>
          )}
          {open === "import" && !results && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    XLSX.writeFile(templateBook(kind), tt("w28.1060", { p0: TITLE[kind] }))
                  }
                >
                  {tt("w28.836")}
                </Button>
                <label className="inline-flex cursor-pointer items-center rounded-md border bg-background px-3 py-1.5 text-sm hover:bg-muted">
                  {tt("w28.837")}
                  <input
                    type="file"
                    accept=".xlsx,.xls"
                    className="sr-only"
                    aria-label={tt("w28.1061")}
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = "";
                      if (f) void onFile(f);
                    }}
                  />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{tt("w28.1062")}</p>
              {busy && <p className="text-sm">{tt("w28.840")}</p>}
              {map && rows && (
                <div className="space-y-3">
                  <details open className="rounded-lg border p-2">
                    <summary className="cursor-pointer text-sm font-medium">
                      {tt("w28.1063")}
                      {sheets} {tt("w28.1064")}
                    </summary>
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
                            onChange={(e) => remap(f.key, e.target.value)}
                          >
                            <option value="">
                              {kind === "students" && (f.key === "grade" || f.key === "section")
                                ? tt("w28.1065")
                                : tt("w28.1066")}
                            </option>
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
                  {unmatched.length > 0 && (
                    <div className="space-y-2 rounded-lg border border-destructive/40 p-2">
                      <p className="text-sm font-medium">{tt("w28.1067")}</p>
                      {unmatched.map((u) => (
                        <label key={u.key} className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="min-w-40">
                            «{u.grade} / {u.section}» ({u.count} {tt("w28.845")}
                            {sectionSuggestion(u.section)
                              ? tt("w28.1068", {
                                  p0: sectionSuggestion(u.section) ?? "",
                                })
                              : ""}
                          </span>
                          <select
                            aria-label={tt("w28.1069", {
                              grade: u.grade,
                              section: u.section,
                            })}
                            className={selectCls("w-64", true)}
                            value={choice.get(u.key) ?? ""}
                            onChange={(e) => choose(u.key, e.target.value)}
                          >
                            <option value="">{tt("w28.1070")}</option>
                            {(lookups?.secList ?? []).map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                  {choice.size > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {tt("w28.1071")} {choice.size} {tt("w28.1072")}
                    </p>
                  )}
                  <p className="text-sm">
                    {tt("w28.1073")} <b>{rows.length}</b> {tt("w28.1074")}{" "}
                    <span className="text-primary">
                      {valid} {tt("w28.1075")}
                    </span>{" "}
                    ·{" "}
                    <span className="text-destructive">
                      {rows.length - valid} {tt("w28.1076")}
                    </span>
                  </p>
                  <div className="max-h-80 overflow-auto rounded-lg border">
                    <table className="w-full text-xs">
                      <thead className="sticky top-0 bg-muted">
                        <tr>
                          <th className="p-1.5 text-start">{tt("w28.825")}</th>
                          {fields.map((c) => (
                            <th key={c.key} className="p-1.5 text-start">
                              {c.label}
                            </th>
                          ))}
                          <th className="p-1.5 text-start">{tt("w28.63")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr
                            key={`${r.sheet}:${r.line}`}
                            className={`border-t ${r.errors.length ? "bg-destructive/5" : ""}`}
                          >
                            <td className="whitespace-nowrap p-1.5">
                              {r.sheet} · {r.line}
                            </td>
                            {fields.map((c) => (
                              <td
                                key={c.key}
                                className="p-1.5"
                                dir={
                                  /phone|national_id|csmart_no|guardian_id/.test(c.key)
                                    ? "ltr"
                                    : undefined
                                }
                              >
                                {shown(c.key, r.data[c.key] ?? r.values[c.key])}
                              </td>
                            ))}
                            <td className="p-1.5">
                              {r.errors.length ? (
                                <span className="text-destructive">
                                  {r.errors.join(tt("w28.443"))}
                                </span>
                              ) : r.notes.length ? (
                                <span>{r.notes.join(tt("w28.443"))}</span>
                              ) : (
                                tt("w28.1075")
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Button disabled={busy || !valid} onClick={() => write(rows)}>
                    {tt("w28.1077")} {valid} {tt("w28.859")}
                  </Button>
                </div>
              )}
            </>
          )}
          {results && (
            <div className="space-y-2">
              <p className="text-sm">
                {tt("w28.1078")}{" "}
                <span className="text-primary">
                  {results.filter((x) => !hasFailure(x)).length} {tt("w28.1079")}
                </span>{" "}
                ·{" "}
                <span className="text-destructive">
                  {results.filter(hasFailure).length} {tt("w28.1080")}
                </span>
              </p>
              <div className="max-h-80 overflow-auto rounded-lg border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted">
                    <tr>
                      <th className="p-1.5 text-start">{tt("w28.861")}</th>
                      <th className="p-1.5 text-start">{tt("w28.970")}</th>
                      <th className="p-1.5 text-start">{tt("w28.1044")}</th>
                      {kind === "students" && (
                        <>
                          <th className="p-1.5 text-start">{tt("w28.1020")}</th>
                          <th className="p-1.5 text-start">{tt("w28.362")}</th>
                          <th className="p-1.5 text-start">الرسوم</th>
                        </>
                      )}
                      <th className="p-1.5 text-start">{tt("w28.1047")}</th>
                      {kind === "students" && (
                        <>
                          <th className="p-1.5 text-start">{tt("w28.1046")}</th>
                          <th className="p-1.5 text-start">فاتورة وافق</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((x) => (
                      <tr key={x.key} className="border-t">
                        <td className="whitespace-nowrap p-1.5">{x.line}</td>
                        <td className="p-1.5">{x.name}</td>
                        <td className="p-1.5">{stageCell(x.academic)}</td>
                        {kind === "students" && (
                          <>
                            <td className="p-1.5">{stageCell(x.placement)}</td>
                            <td className="p-1.5">{stageCell(x.guardian)}</td>
                            <td className="p-1.5">{stageCell(x.fees)}</td>
                          </>
                        )}
                        <td className="p-1.5">{stageCell(x.account)}</td>
                        {kind === "students" && (
                          <>
                            <td className="p-1.5">{stageCell(x.guardianAccount)}</td>
                            <td className="p-1.5">{stageCell(x.invoice)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                {results.some(hasFailure) && (
                  <Button size="sm" disabled={busy} onClick={retry}>
                    {tt("w28.1081")}
                    {results.filter(hasFailure).length})
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={downloadReport}>
                  {tt("w28.839")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    reset();
                    setSingle({});
                  }}
                >
                  {open === "single" ? tt("w28.1082") : tt("w28.1083")}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {tt("w28.1084")}{" "}
                {kind === "students" &&
                  "لا يعني تعذّر فاتورة وافق فشل حفظ الطالب؛ أعد المحاولة بعد معالجة السبب ولن تتكرر الفاتورة التي نجحت."}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
