import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileDown, FileSpreadsheet, Plus, Printer, Search } from "lucide-react";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { selectCls } from "@/components/ui/native-select";
import { ask } from "@/components/confirm";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/states";
import { arabicError, useSession } from "@/lib/session";
import { exportPdf, exportXlsx, printReport } from "@/lib/export";
import { useAdMe } from "@/components/admissions/shared";
import { useT, t, localeOf } from "@/i18n";
import { lo } from "@/i18n/ws28";
export const FAMILY_REQUEST_KINDS: Record<string, string> = {
  get mother_account() {
    return t("w28.753");
  },
  get withdrawal() {
    return t("w28.754");
  },
  get data_change() {
    return t("w28.755");
  },
  get other() {
    return t("w28.291");
  },
};
const states: Record<string, string> = {
  get processing() {
    return t("w28.756");
  },
  get accepted() {
    return t("w28.488");
  },
  get rejected() {
    return t("w28.206");
  },
};
const date = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString(lo("ar-SA"), {
        timeZone: "Asia/Riyadh",
      })
    : "—";
export function FamilyRequests({ staff: staffOverride }: { staff?: boolean }) {
  const t = useT();
  const { active, user } = useSession();
  const staff = staffOverride ?? (!!active && !["guardian", "student"].includes(active.role));
  const qc = useQueryClient();
  const [group, setGroup] = useState("processing");
  const [school, setSchool] = useState("");
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [statusFilter, setStatusFilter] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const me = useAdMe(staff ? (active?.orgId ?? null) : null);
  const schools = [
    ...new Map(
      [...(me.data?.caps?.view ?? []), ...(me.data?.caps?.view_branch ?? [])].map((s) => [s.id, s]),
    ).values(),
  ];
  const children = useQuery({
    queryKey: ["family-request-children"],
    enabled: !staff,
    queryFn: async () => {
      const { data, error } = await db.rpc("family_children");
      if (error) throw error;
      return (data as Row[]).filter((c) => c["verified"] && c["can_follow"]);
    },
  });
  const canExport =
    !staff ||
    (school
      ? !!me.data?.caps?.export.some((s) => s.id === school)
      : schools.length > 0 &&
        schools.every((s) => me.data?.caps?.export.some((x) => x.id === s.id)));
  const build = () => {
    const term = search.trim();
    const sel = "*, students(full_name), schools(name)";
    let q = (
      term
        ? db
            .rpc("family_request_find", { _org: active?.orgId, _q: term }, { count: "exact" })
            .select(sel)
        : db.from("family_requests").select(sel, { count: "exact" })
    ).eq("org_id", active?.orgId);
    if (!staff) q = q.eq("requested_by", user.id);
    if (school) q = q.eq("school_id", school);
    if (kind) q = q.eq("kind", kind);
    if (staff)
      q =
        group === "processing"
          ? q.eq("status", "processing")
          : q.in("status", ["accepted", "rejected"]);
    if (statusFilter) q = q.eq("status", statusFilter);
    return q.order("created_at", { ascending: false }).order("id");
  };
  const q = useQuery({
    queryKey: [
      "family-requests",
      active?.orgId,
      staff,
      school,
      kind,
      search,
      group,
      page,
      statusFilter,
    ],
    enabled: !!active?.orgId,
    queryFn: async () => {
      const { data, error, count } = await build().range(page * 25, page * 25 + 24);
      if (error) throw error;
      return { rows: data as Row[], count: Number(count) };
    },
  });
  if (!active) return null;
  const exportRows = async (format: string) => {
    if (!canExport) return;
    try {
      const rows: Row[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await build().range(offset, offset + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) break;
      }
      const h = [
        t("w28.360"),
        t("w28.361"),
        t("w28.757"),
        t("w28.758"),
        t("w28.63"),
        t("w28.759"),
        t("w28.760"),
        t("w28.761"),
        t("w28.762"),
      ];
      const values = rows.map((r) => [
        r["ref"],
        r["students"]?.full_name,
        r["schools"]?.name,
        FAMILY_REQUEST_KINDS[r["kind"]],
        states[r["status"]],
        r["response"],
        r["rejection_reason"],
        date(r["created_at"]),
        date(r["decided_at"]),
      ]);
      const meta = {
        title: t("w28.304"),
        school: active.orgName,
        filters: [search, FAMILY_REQUEST_KINDS[kind] ?? ""].filter(Boolean),
      };
      if (format === "xlsx") exportXlsx(meta, h, values);
      else if (format === "pdf") exportPdf(meta, h, values);
      else printReport(meta, h, values);
    } catch (e) {
      toast.error(arabicError(e));
    }
  };
  return (
    <div className="space-y-5">
      <PageHeader
        title={t("w28.304")}
        action={
          !staff ? (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" />
              {t("w28.353")}
            </Button>
          ) : undefined
        }
      />
      {staff && (
        <div className="flex gap-2">
          <Button
            variant={group === "processing" ? "default" : "outline"}
            onClick={() => {
              setGroup("processing");
              setPage(0);
            }}
          >
            {t("w28.763")}
          </Button>
          <Button
            variant={group === "previous" ? "default" : "outline"}
            onClick={() => {
              setGroup("previous");
              setPage(0);
            }}
          >
            {t("w28.764")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute start-3 top-3 size-4 text-muted-foreground" />
          <Input
            aria-label={t("w28.765")}
            placeholder={t("w28.766")}
            className="ps-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
        </div>
        <select
          aria-label={t("w28.758")}
          className={selectCls("w-auto")}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{t("w28.767")}</option>
          {Object.entries(FAMILY_REQUEST_KINDS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        {staff && (
          <select
            aria-label={t("w28.757")}
            className={selectCls("w-auto")}
            value={school}
            onChange={(e) => {
              setSchool(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t("w28.768")}</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t("w28.769")}
          className={selectCls("w-auto")}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{t("w28.64")}</option>
          {Object.entries(states).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        {canExport && (
          <>
            <Button
              variant="outline"
              size="sm"
              title={t("w28.770")}
              aria-label={t("w28.770")}
              onClick={() => void exportRows("xlsx")}
            >
              <FileSpreadsheet className="size-4" />
              Excel
            </Button>
            <Button
              variant="outline"
              size="sm"
              title={t("w28.771")}
              aria-label={t("w28.771")}
              onClick={() => void exportRows("pdf")}
            >
              <FileDown className="size-4" />
              PDF
            </Button>
            <Button
              variant="outline"
              size="icon"
              title={t("w28.691")}
              aria-label={t("w28.691")}
              onClick={() => void exportRows("print")}
            >
              <Printer className="size-4" />
            </Button>
          </>
        )}
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />
      ) : !q.data?.rows.length ? (
        <EmptyState title={t("w28.772")} />
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-start text-sm">
            <thead className="bg-muted">
              <tr>
                {[
                  t("w28.360"),
                  t("w28.361"),
                  t("w28.757"),
                  t("w28.70"),
                  t("w28.63"),
                  t("w28.21"),
                  "",
                ].map((h) => (
                  <th key={h} className="p-3 text-start">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {q.data.rows.map((r) => (
                <tr key={r["id"]}>
                  <td className="p-3" dir="ltr">
                    {r["ref"]}
                  </td>
                  <td className="p-3">{r["students"]?.full_name}</td>
                  <td className="p-3">{r["schools"]?.name}</td>
                  <td className="p-3">{FAMILY_REQUEST_KINDS[r["kind"]]}</td>
                  <td className="p-3">{states[r["status"]]}</td>
                  <td className="p-3">{date(r["created_at"])}</td>
                  <td className="p-3">
                    <Button variant="ghost" onClick={() => setDetail(r["id"])}>
                      {t("w28.773")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-end gap-3">
        <Button variant="outline" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          {t("w28.282")}
        </Button>
        <span>{page + 1}</span>
        <Button
          variant="outline"
          disabled={(page + 1) * 25 >= (q.data?.count ?? 0)}
          onClick={() => setPage((p) => p + 1)}
        >
          {t("w28.284")}
        </Button>
      </div>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("w28.353")}</DialogTitle>
          </DialogHeader>
          <NewRequest
            children={children.data ?? []}
            done={() => {
              setCreating(false);
              void qc.invalidateQueries({ queryKey: ["family-requests"] });
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!detail}
        onOpenChange={(open) => {
          if (!open) setDetail(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("w28.774")}</DialogTitle>
          </DialogHeader>
          {detail && (
            <RequestDetail
              id={detail}
              decideSchools={staff ? (me.data?.caps?.decide.map((s) => s.id) ?? []) : []}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
function NewRequest({ children, done }: { children: Row[]; done: () => void }) {
  const t = useT();
  const [student, setStudent] = useState("");
  const [kind, setKind] = useState("mother_account");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!(await ask(t("w28.775")))) return;
    setBusy(true);
    try {
      const { error } = await db.rpc("family_request_create", {
        _student: student,
        _kind: kind,
        _body: body,
      });
      if (error) throw error;
      toast.success(t("w28.776"));
      done();
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <select
        aria-label={t("w28.777")}
        className={selectCls()}
        value={student}
        onChange={(e) => setStudent(e.target.value)}
      >
        <option value="">{t("w28.778")}</option>
        {children.map((c) => (
          <option key={c["student_id"]} value={c["student_id"]}>
            {c["student"]} — {c["school"]}
          </option>
        ))}
      </select>
      <select
        aria-label={t("w28.758")}
        className={selectCls()}
        value={kind}
        onChange={(e) => setKind(e.target.value)}
      >
        {Object.entries(FAMILY_REQUEST_KINDS).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      <Textarea
        aria-label={t("w28.774")}
        placeholder={t("w28.774")}
        value={body}
        maxLength={10000}
        onChange={(e) => setBody(e.target.value)}
      />
      <Button disabled={busy || !student || body.trim().length < 3} onClick={() => void submit()}>
        {t("w28.779")}
      </Button>
    </div>
  );
}
function RequestDetail({ id, decideSchools }: { id: string; decideSchools: string[] }) {
  const t = useT();
  const qc = useQueryClient();
  const [status, setStatus] = useState("accepted");
  const [response, setResponse] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["family-request-detail", id],
    queryFn: async () => {
      const { data, error } = await db.rpc("family_request_detail", {
        _id: id,
      });
      if (error) throw error;
      return data as Row;
    },
  });
  if (q.isLoading) return <LoadingState />;
  if (q.error) return <ErrorState message={arabicError(q.error)} />;
  const r = q.data?.["request"];
  if (!r) return null;
  const decide = async () => {
    if (!(await ask(t("w28.780")))) return;
    setBusy(true);
    try {
      const { error } = await db.rpc("family_request_decide", {
        _id: id,
        _status: status,
        _response: response,
        _reason: status === "rejected" ? reason : null,
      });
      if (error) throw error;
      toast.success(t("w28.781"));
      void qc.invalidateQueries({ queryKey: ["family-requests"] });
      void qc.invalidateQueries({ queryKey: ["family-request-detail", id] });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4">
      <p className="font-bold">
        {r["ref"]} · {q.data?.["student"]} · {FAMILY_REQUEST_KINDS[r["kind"]]}
      </p>
      <p className="whitespace-pre-wrap">{r["body"]}</p>
      <p>{states[r["status"]]}</p>
      {r["response"] && (
        <p>
          {t("w28.782")} {r["response"]}
        </p>
      )}
      {r["rejection_reason"] && (
        <p>
          {t("w28.783")} {r["rejection_reason"]}
        </p>
      )}
      <ol className="space-y-2 border-s ps-4">
        {((q.data?.["history"] as Row[]) ?? []).map((h) => (
          <li key={h["id"]} className="text-sm">
            <b>{states[h["status"]]}</b> · {h["actor_name"] ?? t("w28.784")} ·{" "}
            {date(h["created_at"])}
            <p>{h["response"]}</p>
            {h["rejection_reason"] && <p>{h["rejection_reason"]}</p>}
          </li>
        ))}
      </ol>
      {r["status"] === "processing" && decideSchools.includes(r["school_id"]) && (
        <div className="space-y-3 border-t pt-4">
          <select
            aria-label={t("w28.785")}
            className={selectCls()}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="accepted">{t("w28.488")}</option>
            <option value="rejected">{t("w28.206")}</option>
            <option value="processing">{t("w28.756")}</option>
          </select>
          <Textarea
            aria-label={t("w28.786")}
            placeholder={t("w28.786")}
            value={response}
            onChange={(e) => setResponse(e.target.value)}
          />
          {status === "rejected" && (
            <Textarea
              aria-label={t("w28.760")}
              placeholder={t("w28.760")}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          <Button
            disabled={
              busy ||
              response.trim().length < 3 ||
              (status === "rejected" && reason.trim().length < 3)
            }
            onClick={() => void decide()}
          >
            {t("w28.787")}
          </Button>
        </div>
      )}
    </div>
  );
}
