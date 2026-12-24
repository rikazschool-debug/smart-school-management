import { SelectedStudentInvoices } from "@/components/student-finance/selected-invoices";
import { useEffect, useState } from "react";
import { useWorkspaceYear } from "@/lib/workspace-year";
import { useServerFn } from "@tanstack/react-start";
import { provisionAccounts } from "@/lib/accounts.functions";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { pp, type PersonKind, type PpCaps, type Tag } from "./shared";
import { supabase } from "@/integrations/supabase/client";
import { bulkActions, placeSelected } from "./bulk-policy";
import { formatAcademicYear } from "@/lib/academic-year";
import { useT, t as tt } from "@/i18n";

type Result = {
  id: string;
  status: "ok" | "refused" | "failed";
  reason: string | null;
};
type Out = {
  repeat: boolean;
  ok: number;
  refused: number;
  failed: number;
  results: Result[];
};
const ACTION: Record<string, string> = {
  get tag_add() {
    return tt("w28.1113");
  },
  get tag_remove() {
    return tt("w28.1114");
  },
  get account_off() {
    return tt("w28.1115");
  },
  get account_on() {
    return tt("w28.1116");
  },
  get org_login_off() {
    return tt("w28.1117");
  },
  get org_login_on() {
    return tt("w28.1118");
  },
  get login_create() {
    return tt("w28.1119");
  },
  get place() {
    return tt("w28.1020");
  },
};
const STATE: Record<string, string> = {
  get linked() {
    return tt("w28.1120");
  },
  get pending_phone() {
    return tt("w28.1121");
  },
  get already() {
    return tt("w28.1122");
  },
  get missing_id() {
    return tt("w28.1123");
  },
  get missing_phone() {
    return tt("w28.1124");
  },
  get error() {
    return tt("w28.1042");
  },
};
type Preview = {
  records: number;
  with_login: number;
  without_login: number;
  memberships: number;
  other_schools: number;
  other_roles: number;
};
/** Effect text for the confirmation window; numbers come from the server (pp_access_preview), never guessed here. */
function effectText(action: string, p: Preview) {
  const lines = [
    tt("w28.1125", {
      records: p.records,
      with_login: p.with_login,
      without_login: p.without_login,
    }),
  ];
  if (action === "account_off")
    lines.push(tt("w28.1126", { memberships: p.memberships }), tt("w28.1127"));
  else if (action === "account_on") lines.push(tt("w28.1128", { memberships: p.memberships }));
  else if (action === "org_login_off")
    lines.push(
      tt("w28.1129", {
        memberships: p.memberships,
        other_schools: p.other_schools,
        other_roles: p.other_roles,
      }),
      tt("w28.1130"),
    );
  else lines.push(tt("w28.1131", { memberships: p.memberships }));
  lines.push(tt("w28.1132"));
  return lines.join("\n");
}

/** Selection toolbar for teacher/student/guardian lists. The server re-checks scope and permission for every record (pp_bulk). */
export function BulkBar({
  kind,
  schoolId,
  caps,
  tags,
  count,
  mode,
  total,
  pageCount,
  onPage,
  onAll,
  onClear,
  resolveIds,
  nameOf,
  onExport,
}: {
  kind: PersonKind;
  schoolId: string;
  caps: PpCaps;
  tags: Tag[];
  count: number;
  mode: "ids" | "all";
  total: number;
  pageCount: number;
  onPage: () => void;
  onAll: () => void;
  onClear: () => void;
  resolveIds: () => Promise<string[]>;
  nameOf: (id: string) => string | undefined;
  onExport: (ids: string[], kind: "xlsx" | "pdf" | "print") => Promise<void>;
}) {
  const tt = useT();
  const qc = useQueryClient();
  const [action, setAction] = useState("");
  const [tag, setTag] = useState("");
  const [section, setSection] = useState("");
  const yearId = (useWorkspaceYear(schoolId)?.year?.id as string | undefined) ?? null;
  useEffect(() => {
    setSection("");
  }, [yearId]);
  const placement = useQuery({
    queryKey: ["can-place-students", schoolId],
    enabled: kind === "student",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("can_place_students", {
        _school: schoolId,
      });
      if (error) throw error;
      return !!data;
    },
  });
  const sections = useQuery({
    queryKey: ["bulk-placement-sections", schoolId, yearId],
    enabled: kind === "student" && placement.data === true && action === "place" && !!yearId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sections")
        .select("id, name, grades(name), academic_years(name)")
        .eq("school_id", schoolId)
        .eq("year_id", yearId as string)
        .order("name");
      if (error) throw error;
      return data;
    },
  });
  const [busy, setBusy] = useState(false);
  const [fmt, setFmt] = useState<"xlsx" | "pdf" | "print">("xlsx");
  const provision = useServerFn(provisionAccounts);
  const [report, setReport] = useState<{ title: string; out: Out } | null>(null);
  const usable = tags.filter((t) => t.kinds.includes(kind));
  async function run() {
    if (!action || busy) return;
    if (!bulkActions(kind, caps, usable.length > 0, placement.data === true).includes(action))
      return void toast.error(tt("w28.1133"));
    if (action.startsWith("tag") && !tag) return void toast.error(tt("w28.1134"));
    const label = `${ACTION[action]}${action.startsWith("tag") ? ` «${usable.find((t) => t.id === tag)?.name}»` : ""}`;
    const n = mode === "all" ? total : count;
    let reason: string | null = null;
    let ids: string[] | null = null;
    if (action === "place") {
      const target = sections.data?.find((s) => s.id === section);
      if (!target) return void toast.error(tt("w28.1135"));
      if (
        !(await ask(
          tt("w28.1136", {
            n,
            p1: target.grades?.name ?? "",
            name: target.name,
          }),
          { ok: tt("w28.1137") },
        ))
      )
        return;
      setBusy(true);
      try {
        const results = await placeSelected(
          await resolveIds(),
          async (id) => {
            const { error } = await supabase.rpc("student_place_year", {
              _student: id,
              _section: section,
              _year: yearId as string,
            });
            if (error) throw error;
          },
          arabicError,
        );
        setReport({
          title: label,
          out: {
            repeat: false,
            ok: results.filter((r) => r.status === "ok").length,
            refused: 0,
            failed: results.filter((r) => r.status === "failed").length,
            results,
          },
        });
        void qc.invalidateQueries();
      } catch (e) {
        toast.error(arabicError(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (action === "login_create") {
      if (!(await ask(tt("w28.1138", { label, n }), { ok: tt("w28.1137") }))) return;
      setBusy(true);
      try {
        const all = [...new Set(await resolveIds())];
        const res: Result[] = [];
        for (let i = 0; i < all.length; i += 200) {
          let part: { id: string; state: string; msg?: string }[];
          try {
            part = await provision({
              data: {
                kind: kind as "student" | "teacher" | "guardian",
                ids: all.slice(i, i + 200),
              },
            });
          } catch (error) {
            res.push(
              ...all.slice(i, i + 200).map((id) => ({
                id,
                status: "failed" as const,
                reason: arabicError(error),
              })),
            );
            continue;
          }
          for (const r of part as {
            id: string;
            state: string;
            msg?: string;
          }[]) {
            const ok = ["linked", "pending_phone", "already"].includes(r.state);
            res.push({
              id: r.id,
              status: ok ? "ok" : r.state === "error" ? "failed" : "refused",
              reason: r.msg ?? STATE[r.state] ?? r.state,
            });
          }
        }
        setReport({
          title: label,
          out: {
            repeat: false,
            ok: res.filter((r) => r.status === "ok").length,
            refused: res.filter((r) => r.status === "refused").length,
            failed: res.filter((r) => r.status === "failed").length,
            results: res,
          },
        });
        void qc.invalidateQueries();
      } catch (e) {
        toast.error(arabicError(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!action.startsWith("tag")) {
      setBusy(true);
      let p: Preview;
      try {
        ids = await resolveIds();
        p = await pp<Preview>("pp_access_preview", {
          _school: schoolId,
          _kind: kind,
          _ids: ids,
          _action: action,
        });
      } catch (e) {
        setBusy(false);
        return void toast.error(arabicError(e));
      }
      setBusy(false);
      reason = await askText(tt("w28.1139", { label, p1: effectText(action, p) }), {
        required: true,
        ok: tt("w28.1137"),
        long: true,
      });
      if (reason == null) return;
    } else if (!(await ask(tt("w28.1140", { label, n }), { ok: tt("w28.1137") }))) return;
    setBusy(true);
    try {
      ids ??= await resolveIds();
      const key = crypto.randomUUID(); // one key per confirmed run: a double click or retry repeats nothing
      const out = await pp<Out>("pp_bulk", {
        _key: key,
        _school: schoolId,
        _kind: kind,
        _ids: ids,
        _action: action,
        _tag: tag || null,
        _reason: reason,
      });
      setReport({ title: label, out });
      void qc.invalidateQueries();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  async function exp() {
    setBusy(true);
    try {
      const ids = await resolveIds();
      await onExport(ids, fmt);
      void pp("pp_export_log", {
        _key: crypto.randomUUID(),
        _school: schoolId,
        _kind: kind,
        _count: ids.length,
      });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  }
  const actions = bulkActions(kind, caps, usable.length > 0, placement.data === true);
  return (
    <div
      className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/40 bg-primary/5 p-2 text-sm"
      role="region"
      aria-label={tt("w28.1141")}
    >
      <strong>{mode === "all" ? tt("w28.1142", { total }) : tt("w28.1143", { count })}</strong>
      <Button size="sm" variant="ghost" onClick={onPage}>
        {tt("w28.1144")}
        {pageCount})
      </Button>
      {mode !== "all" && total > pageCount && (
        <Button size="sm" variant="ghost" onClick={onAll}>
          {tt("w28.1145")}
          {total})
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={onClear}>
        {tt("w28.1146")}
      </Button>
      <div className="ms-auto flex flex-wrap items-center gap-2">
        {kind === "student" && (
          <SelectedStudentInvoices schoolId={schoolId} yearId={yearId} resolveIds={resolveIds} />
        )}
        {caps.export && (
          <>
            <select
              aria-label={tt("w28.1147")}
              className={selectCls()}
              value={fmt}
              onChange={(e) => setFmt(e.target.value as typeof fmt)}
            >
              <option value="xlsx">Excel</option>
              <option value="pdf">PDF</option>
              <option value="print">{tt("w28.691")}</option>
            </select>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void exp()}>
              {tt("w28.1148")}
            </Button>
          </>
        )}
        {actions.length > 0 && (
          <>
            <select
              aria-label={tt("w28.1149")}
              disabled={busy}
              className={selectCls()}
              value={action}
              onChange={(e) => setAction(e.target.value)}
            >
              <option value="">{tt("w28.1150")}</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {ACTION[a]}
                </option>
              ))}
            </select>
            {action === "place" &&
              !sections.isLoading &&
              (!yearId || sections.data?.length === 0) && (
                <span className="text-sm text-destructive">لا توجد شُعب مهيّأة للعام المحدد</span>
              )}
            {action === "place" && (
              <select
                aria-label={tt("w28.1151")}
                disabled={busy || sections.isLoading || !sections.data?.length}
                className={selectCls()}
                value={section}
                onChange={(e) => setSection(e.target.value)}
              >
                <option value="">{sections.error ? tt("w28.1152") : tt("w28.1135")}</option>
                {sections.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {formatAcademicYear(s.academic_years?.name)} · {s.grades?.name} / {s.name}
                  </option>
                ))}
              </select>
            )}
            {action.startsWith("tag") && (
              <select
                aria-label={tt("w28.1153")}
                className={selectCls()}
                value={tag}
                onChange={(e) => setTag(e.target.value)}
              >
                <option value="">{tt("w28.1154")}</option>
                {usable
                  .filter((t) => t.active || action === "tag_remove")
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.active ? "" : tt("w28.1155")}
                    </option>
                  ))}
              </select>
            )}
            <Button size="sm" disabled={busy || !action} onClick={() => void run()}>
              {busy ? tt("w28.1156") : tt("w28.1137")}
            </Button>
          </>
        )}
      </div>
      <Dialog open={!!report} onOpenChange={(o) => !o && setReport(null)}>
        <DialogContent dir="rtl" className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {tt("w28.1157")} {report?.title}
            </DialogTitle>
          </DialogHeader>
          {report && (
            <>
              {report.out.repeat && (
                <p className="text-sm text-muted-foreground">{tt("w28.1158")}</p>
              )}
              <p className="text-sm">
                {tt("w28.1159")} {report.out.ok} {tt("w28.1160")} {report.out.refused}{" "}
                {tt("w28.1161")} {report.out.failed}
              </p>
              <ul className="divide-y text-sm">
                {report.out.results.map((r) => (
                  <li key={r.id} className="flex gap-2 py-1">
                    <span className="flex-1">{nameOf(r.id) ?? tt("w28.1162")}</span>
                    <span className={r.status === "ok" ? "text-primary" : "text-destructive"}>
                      {r.status === "ok"
                        ? tt("w28.1159")
                        : r.status === "refused"
                          ? tt("w28.240")
                          : tt("w28.1042")}
                    </span>
                    {r.reason && <span className="text-xs text-muted-foreground">{r.reason}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
