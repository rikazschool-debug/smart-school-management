import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { ExportButtons } from "@/components/list-tools";
import { arabicError } from "@/lib/session";
import { CORR_STATUS, ENTRY_STATUS, GB_STATUS, GB_TONE } from "./common";
import { tr, useT, localeOf } from "@/i18n";
import { arrow } from "@/i18n/ws27";

const Badge = ({ s }: { s: string }) => (
  <span
    className={`rounded-full px-2 py-0.5 text-xs font-medium ${GB_TONE[s] ?? "bg-muted"}`}
    data-testid="gb-status"
  >
    {GB_STATUS[s] ?? s}
  </span>
);

/* ================= Overview (completion, pending, averages) ================= */
export function OverviewTab({
  S,
  school,
  period,
  onOpen,
  canOpen,
}: {
  S: string;
  school: string;
  period: Row | undefined;
  onOpen: (gb: string) => void;
  canOpen: boolean;
}) {
  useT();
  const qc = useQueryClient();
  const [st, setSt] = useState("");
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["gb-overview", S, period?.["id"]],
    enabled: !!period,
    queryFn: async () => {
      const { data, error } = await db.rpc("gb_overview", {
        _school: S,
        _period: period!["id"],
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const rows = (q.data ?? []).filter(
    (r) =>
      (!st || r["status"] === st) &&
      (!search || `${r["course_label"]} ${r["teacher_name"] ?? ""}`.includes(search)),
  );
  const open = async (r: Row) => {
    if (r["gradebook_id"]) return onOpen(r["gradebook_id"]);
    const { data, error } = await db.rpc("gb_open", {
      _course: r["course_id"],
      _period: period!["id"],
    });
    if (error) return void toast.error(arabicError(error));
    qc.invalidateQueries({ queryKey: ["gb-overview", S] });
    onOpen(data);
  };
  if (!period) return <EmptyState title={tr("w27.1175")} hint={tr("w27.1176")} />;
  const cols = [
    tr("w27.0048"),
    tr("w27.0050"),
    tr("w27.0195"),
    tr("w27.1177"),
    tr("w27.1178"),
    tr("w27.1179"),
    tr("w27.0615"),
    tr("w27.1180"),
    tr("w27.1181"),
    tr("w27.1182"),
  ];
  const line = (r: Row) => [
    r["course_label"],
    r["teacher_name"] ?? "—",
    GB_STATUS[r["status"]],
    r["students"] ?? 0,
    r["filled"] ?? 0,
    r["missing"] ?? 0,
    r["cells"] ? Math.round((1000 * r["filled"]) / r["cells"]) / 10 : "—",
    r["computed"] ?? 0,
    r["average"] ?? "—",
    r["pending_corrections"] ?? 0,
  ];
  return (
    <Section title={tr("w27.1183", { p0: String(period["name"]) })} desc={tr("w27.1184")}>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Input
          placeholder={tr("w27.1185")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
        <select
          aria-label={tr("w27.0195")}
          className={selectCls("w-44")}
          value={st}
          onChange={(e) => setSt(e.target.value)}
        >
          <option value="">{tr("w27.0917")}</option>
          {Object.entries(GB_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <ExportButtons
          title={tr("w27.1186", { p0: String(period["name"]) })}
          school={school}
          filters={[st ? GB_STATUS[st]! : tr("w27.0917"), search].filter(Boolean)}
          headers={cols}
          rows={() => rows.map(line)}
        />
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={tr("w27.1187")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                {cols.map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-semibold">
                    {h}
                  </th>
                ))}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const l = line(r);
                return (
                  <tr key={r["course_id"]} className="border-t" data-testid="gb-row">
                    <td className="px-3 py-2 font-medium">
                      {l[0]}
                      {r["dept_missing"] && (
                        <div className="text-xs text-warning-foreground">{tr("w27.1188")}</div>
                      )}
                      {Number(r["drift"]) > 0 && (
                        <div className="text-xs text-destructive">
                          {tr("w27.1189")} {r["drift"]} {tr("w27.1190")}
                        </div>
                      )}
                    </td>
                    <td className="px-3">{l[1]}</td>
                    <td className="px-3">
                      <Badge s={r["status"]} />
                    </td>
                    {l.slice(3).map((v, i) => (
                      <td key={i} className="px-3">
                        {v}
                      </td>
                    ))}
                    <td className="px-3">
                      {(r["gradebook_id"] || canOpen) && (
                        <Button size="sm" variant="outline" onClick={() => open(r)}>
                          {r["gradebook_id"] ? tr("w27.1191") : tr("w27.1192")}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export { GradebookView } from "./sheet";

/* ================= Corrections ================= */
export function CorrectionsTab({
  S,
  school,
  period,
  admin,
}: {
  S: string;
  school: string;
  period: Row | undefined;
  admin: boolean;
}) {
  useT();
  const qc = useQueryClient();
  const [busy, setBusy] = useState("");
  const q = useQuery({
    queryKey: ["gb-corr", S, period?.["id"]],
    enabled: !!period,
    queryFn: async () => {
      const { data, error } = await db.rpc("gb_corrections_report", {
        _school: S,
        _period: period!["id"],
      });
      if (error) throw error;
      return data as Row[];
    },
  });
  const decide = async (r: Row, ok: boolean) => {
    const note = ok
      ? (await ask(tr("w27.1193")))
        ? ""
        : null
      : await askText(tr("w27.0536"), { required: true });
    if (note === null) return;
    setBusy(r["id"]);
    const { error } = await db.rpc("gb_decide_correction", {
      _id: r["id"],
      _approve: ok,
      _note: note,
    });
    setBusy("");
    if (error) return void toast.error(arabicError(error));
    toast.success(ok ? tr("w27.0535") : tr("w27.0537"));
    qc.invalidateQueries({ queryKey: ["gb-corr"] });
    qc.invalidateQueries({ queryKey: ["gb-overview"] });
  };
  const v = (s: string, n: unknown) => (s === "score" ? String(n) : (ENTRY_STATUS[s] ?? s));
  const cols = [
    tr("w27.0048"),
    tr("w27.0172"),
    tr("w27.1194"),
    tr("w27.1195"),
    tr("w27.1196"),
    tr("w27.0558"),
    tr("w27.1197"),
    tr("w27.0195"),
    tr("w27.1198"),
    tr("w27.1199"),
    tr("w27.1200"),
    tr("w27.1201"),
  ];
  if (!period) return <EmptyState title={tr("w27.1175")} />;
  return (
    <Section title={tr("w27.1202")} desc={tr("w27.1203")}>
      <div className="mb-3">
        <ExportButtons
          title={tr("w27.1204", { p0: String(period["name"]) })}
          school={school}
          headers={cols}
          rows={() =>
            (q.data ?? []).map((r) => [
              r["course_label"],
              r["student_name"],
              r["item_name"],
              v(r["old_status"], r["old_score"]),
              v(r["new_status"], r["new_score"]),
              r["reason"],
              r["evidence"] ?? "",
              CORR_STATUS[r["status"]],
              r["requested_by"] ?? "",
              r["requested_at"]
                ? new Date(r["requested_at"]).toLocaleString(localeOf(undefined, true), {
                    timeZone: "Asia/Riyadh",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })
                : "",
              r["decided_by"] ?? "",
              r["decision_note"] ?? "",
            ])
          }
        />
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.1205")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                {[
                  tr("w27.0048"),
                  tr("w27.0172"),
                  tr("w27.1194"),
                  tr("w27.1206"),
                  tr("w27.0558"),
                  tr("w27.0195"),
                  "",
                ].map((h) => (
                  <th key={h} className="px-3 py-2 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r["id"]} className="border-t" data-testid="corr-row">
                  <td className="px-3 py-2">{r["course_label"]}</td>
                  <td className="px-3">{r["student_name"]}</td>
                  <td className="px-3">{r["item_name"]}</td>
                  <td className="px-3">
                    {v(r["old_status"], r["old_score"])} {arrow()}{" "}
                    <b>{v(r["new_status"], r["new_score"])}</b>
                  </td>
                  <td className="px-3">
                    {r["reason"]}
                    {r["evidence"] ? (
                      <div className="text-xs text-muted-foreground">{r["evidence"]}</div>
                    ) : null}
                  </td>
                  <td className="px-3">
                    {CORR_STATUS[r["status"]]}
                    {r["decision_note"] ? (
                      <div className="text-xs text-muted-foreground">{r["decision_note"]}</div>
                    ) : null}
                  </td>
                  <td className="px-3">
                    {admin && r["status"] === "pending" && (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          disabled={busy === r["id"]}
                          onClick={() => decide(r, true)}
                        >
                          {tr("w27.0389")}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy === r["id"]}
                          onClick={() => decide(r, false)}
                        >
                          {tr("w27.0538")}
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

/* ================= Organization owner: branch summary ================= */
export function OrgSummary({ org, name }: { org: string; name: string }) {
  useT();
  const q = useQuery({
    queryKey: ["gb-org", org],
    queryFn: async () => {
      const { data, error } = await db.rpc("gb_org_summary", { _org: org });
      if (error) throw error;
      return data as Row[];
    },
  });
  const cols = [
    ["school_name", tr("w27.0611")],
    ["gradebooks", tr("w27.0010")],
    ["draft", tr("w27.1207")],
    ["submitted", tr("w27.0409")],
    ["reviewed", tr("w27.1143")],
    ["approved", tr("w27.0395")],
    ["published", tr("w27.1145")],
    ["pending_corrections", tr("w27.1182")],
  ] as const;
  return (
    <Section title={tr("w27.0156")} desc={tr("w27.1208")}>
      <div className="mb-3">
        {q.data && (
          <ExportButtons
            title={tr("w27.1209")}
            school={name}
            headers={cols.map(([, l]) => l)}
            rows={() => (q.data ?? []).map((r) => cols.map(([c]) => r[c] ?? 0))}
          />
        )}
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.0222")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                {cols.map(([c, l]) => (
                  <th key={c} className="px-3 py-2 text-start">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r["school_id"]} className="border-t">
                  {cols.map(([c]) => (
                    <td key={c} className="px-3 py-2">
                      {r[c] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}
