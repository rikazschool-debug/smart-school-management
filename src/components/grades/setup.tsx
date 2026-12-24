import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { db, useOptions, type Row } from "@/components/crud-page";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { ask, askText } from "@/components/confirm";
import { arabicError } from "@/lib/session";
import { PERIOD_STATUS, PLAN_STATUS, contribution } from "./common";
import { formatAcademicYear } from "@/lib/academic-year";
import { tr, useT } from "@/i18n";
import { arrow } from "@/i18n/ws27";
import { useWorkspaceYear } from "@/lib/workspace-year";

const sel = selectCls("w-full");
type Item = { name: string; max_score: string; weight: string; source: string };

export function usePeriods(S: string) {
  const year = useWorkspaceYear(S)?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  return useQuery({
    queryKey: ["gb-periods", S, year],
    queryFn: async () => {
      const { data, error } = await db
        .from("grade_periods")
        .select("*")
        .eq("school_id", S)
        .eq("year_id", year)
        .order("entry_start", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
}

/* ================= Assessment plans ================= */
export function PlansTab({ S, admin }: { S: string; admin: boolean }) {
  useT();
  const year = useWorkspaceYear(S)?.year?.id ?? "00000000-0000-0000-0000-000000000000";
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["gb-plans", S, year],
    queryFn: async () => {
      const { data, error } = await db
        .from("grade_plans")
        .select(
          "*, grade_plan_items(*), academic_years(name), terms(name), grades(name), subjects(name)",
        )
        .eq("school_id", S)
        .eq("year_id", year)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Row[];
    },
  });
  const [edit, setEdit] = useState<Row | "new" | null>(null);
  const [busy, setBusy] = useState("");
  const run = async (id: string, fn: () => Promise<{ error: unknown }>, ok: string) => {
    setBusy(id);
    const { error } = await fn();
    setBusy("");
    if (error) return void toast.error(arabicError(error));
    toast.success(ok);
    qc.invalidateQueries({ queryKey: ["gb-plans", S] });
  };
  if (edit)
    return (
      <PlanForm
        S={S}
        plan={edit === "new" ? null : edit}
        onDone={() => {
          setEdit(null);
          qc.invalidateQueries({ queryKey: ["gb-plans", S] });
        }}
      />
    );
  return (
    <Section
      title={tr("w27.0153")}
      desc={tr("w27.1210")}
      action={
        admin ? (
          <Button size="sm" onClick={() => setEdit("new")}>
            <Plus className="size-4" />
            {tr("w27.1211")}
          </Button>
        ) : undefined
      }
    >
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.1212")} hint={admin ? tr("w27.1213") : tr("w27.1214")} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {q.data.map((p) => {
            const items = [...(p["grade_plan_items"] ?? [])].sort(
              (a: Row, b: Row) => a["sort_order"] - b["sort_order"],
            );
            const sw = items.reduce((s: number, i: Row) => s + Number(i["weight"]), 0);
            return (
              <div key={p["id"]} className="rounded-xl border bg-card p-4" data-testid="plan-card">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">
                      {p["name"]}{" "}
                      <span className="text-xs text-muted-foreground">
                        {tr("w27.1215")} {p["version"]}
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {formatAcademicYear(p["academic_years"]?.["name"])}
                      {p["terms"] ? ` • ${p["terms"]["name"]}` : ""} •{" "}
                      {p["scope"] === "subject"
                        ? tr("w27.1216", {
                            p0: String(p["subjects"]?.["name"]),
                          })
                        : p["scope"] === "grade"
                          ? tr("w27.1217", {
                              p0: String(p["grades"]?.["name"]),
                            })
                          : tr("w27.1218")}{" "}
                      {tr("w27.0340")} {p["effective_from"]}
                    </div>
                  </div>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                    {PLAN_STATUS[p["status"]]}
                  </span>
                </div>
                <table className="mt-3 w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="text-start">{tr("w27.1194")}</th>
                      <th className="text-start">{tr("w27.1219")}</th>
                      <th className="text-start">{tr("w27.1220")}</th>
                      <th className="text-start">{tr("w27.1221")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i: Row) => (
                      <tr key={i["id"]} className="border-t">
                        <td className="py-1">{i["name"]}</td>
                        <td>{i["max_score"]}</td>
                        <td>{i["weight"]}</td>
                        <td>{i["source"] === "homework" ? tr("w27.1222") : tr("w27.1223")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div
                  className={`mt-2 text-xs ${sw === Number(p["total"]) ? "text-muted-foreground" : "text-destructive"}`}
                >
                  {tr("w27.1224")} {sw} {tr("w27.0619")} {p["total"]} {tr("w27.1225")}{" "}
                  {p["decimals"]} {tr("w27.1226")}{" "}
                  {p["absent_policy"] === "zero" ? tr("w27.1227") : tr("w27.1228")} {tr("w27.1229")}{" "}
                  {p["exempt_policy"] === "redistribute" ? tr("w27.1230") : tr("w27.1231")}
                </div>
                {admin && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {p["status"] === "draft" && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setEdit(p)}>
                          {tr("w27.0861")}
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy === p["id"]}
                          onClick={async () => {
                            if (await ask(tr("w27.1232")))
                              run(
                                p["id"],
                                () => db.rpc("gb_approve_plan", { _id: p["id"] }),
                                tr("w27.1233"),
                              );
                          }}
                        >
                          {tr("w27.0389")}
                        </Button>
                      </>
                    )}
                    {p["status"] !== "draft" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy === p["id"]}
                        onClick={async () => {
                          const { data } = await db.rpc("gb_plan_impact", {
                            _id: p["id"],
                          });
                          if (
                            await ask(
                              tr("w27.1234", {
                                p0: String(data?.gradebooks ?? 0),
                                p1: String(data?.with_entries ?? 0),
                                p2: String(data?.locked ?? 0),
                              }),
                            )
                          )
                            run(
                              p["id"],
                              () => db.rpc("gb_new_plan_version", { _id: p["id"] }),
                              tr("w27.1235"),
                            );
                        }}
                      >
                        {tr("w27.1236")}
                      </Button>
                    )}
                    {p["status"] !== "retired" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy === p["id"]}
                        onClick={async () => {
                          if (
                            await ask(p["status"] === "draft" ? tr("w27.1237") : tr("w27.1238"), {
                              destructive: true,
                            })
                          )
                            run(
                              p["id"],
                              () => db.rpc("gb_retire_plan", { _id: p["id"] }),
                              tr("w27.0468"),
                            );
                        }}
                      >
                        {p["status"] === "draft" ? tr("w27.0116") : tr("w27.0646")}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function PlanForm({ S, plan, onDone }: { S: string; plan: Row | null; onDone: () => void }) {
  useT();
  const years = useOptions("academic_years", "name", S);
  const terms = useOptions("terms", "name", S);
  const grades = useOptions("grades", "name", S);
  const subjects = useOptions("subjects", "name", S);
  const [f, setF] = useState<Record<string, string>>(() => ({
    name: plan?.["name"] ?? "",
    description: plan?.["description"] ?? "",
    year_id: plan?.["year_id"] ?? "",
    term_id: plan?.["term_id"] ?? "",
    scope: plan?.["scope"] ?? "school",
    grade_id: plan?.["grade_id"] ?? "",
    subject_id: plan?.["subject_id"] ?? "",
    total: String(plan?.["total"] ?? 100),
    decimals: String(plan?.["decimals"] ?? 2),
    rounding: plan?.["rounding"] ?? "half_up",
    absent_policy: plan?.["absent_policy"] ?? "zero",
    exempt_policy: plan?.["exempt_policy"] ?? "not_allowed",
    effective_from: plan?.["effective_from"] ?? "",
  }));
  const [items, setItems] = useState<Item[]>(() =>
    plan
      ? [...plan["grade_plan_items"]]
          .sort((a: Row, b: Row) => a["sort_order"] - b["sort_order"])
          .map((i: Row) => ({
            name: i["name"],
            max_score: String(i["max_score"]),
            weight: String(i["weight"]),
            source: i["source"],
          }))
      : [
          {
            name: tr("w27.1239"),
            max_score: "50",
            weight: "30",
            source: "manual",
          },
          {
            name: tr("w27.1240"),
            max_score: "100",
            weight: "70",
            source: "manual",
          },
        ],
  );
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [k]: e.target.value }));
  const sw = items.reduce((s, i) => s + (Number(i.weight) || 0), 0);
  const save = async () => {
    if (!f["year_id"]) return void toast.error(tr("w27.0083"));
    setBusy(true);
    const { error } = await db.rpc("gb_save_plan", {
      _id: plan?.["id"] ?? null,
      _d: { ...f, school_id: S, items },
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("w27.1241"));
    onDone();
  };
  return (
    <Section
      title={plan ? tr("w27.1242") : tr("w27.1243")}
      action={
        <Button size="sm" variant="ghost" onClick={onDone}>
          {tr("w27.1244")}
        </Button>
      }
    >
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1 md:col-span-2">
          <Label htmlFor="pn">{tr("w27.1245")}</Label>
          <Input id="pn" value={f["name"]} onChange={set("name")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pe">{tr("w27.0096")}</Label>
          <Input id="pe" type="date" value={f["effective_from"]} onChange={set("effective_from")} />
        </div>
        <div className="space-y-1 md:col-span-3">
          <Label htmlFor="pd">{tr("w27.0738")}</Label>
          <Input id="pd" value={f["description"]} onChange={set("description")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="py">{tr("w27.0088")}</Label>
          <select id="py" className={sel} value={f["year_id"]} onChange={set("year_id")}>
            <option value="">—</option>
            {years.data?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pt">{tr("w27.0090")}</Label>
          <select id="pt" className={sel} value={f["term_id"]} onChange={set("term_id")}>
            <option value="">{tr("w27.1246")}</option>
            {terms.data?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="ps">{tr("w27.1247")}</Label>
          <select id="ps" className={sel} value={f["scope"]} onChange={set("scope")}>
            <option value="school">{tr("w27.1218")}</option>
            <option value="grade">{tr("w27.1248")}</option>
            <option value="subject">{tr("w27.1249")}</option>
          </select>
        </div>
        {f["scope"] === "grade" && (
          <div className="space-y-1">
            <Label htmlFor="pg">{tr("w27.1119")}</Label>
            <select id="pg" className={sel} value={f["grade_id"]} onChange={set("grade_id")}>
              <option value="">—</option>
              {grades.data?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}
        {f["scope"] === "subject" && (
          <div className="space-y-1">
            <Label htmlFor="pj">{tr("w27.0048")}</Label>
            <select id="pj" className={sel} value={f["subject_id"]} onChange={set("subject_id")}>
              <option value="">—</option>
              {subjects.data?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1">
          <Label htmlFor="ptot">{tr("w27.1250")}</Label>
          <Input id="ptot" type="number" value={f["total"]} onChange={set("total")} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pdec">{tr("w27.1251")}</Label>
          <Input
            id="pdec"
            type="number"
            min={0}
            max={4}
            value={f["decimals"]}
            onChange={set("decimals")}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="pr">{tr("w27.1252")}</Label>
          <select id="pr" className={sel} value={f["rounding"]} onChange={set("rounding")}>
            <option value="half_up">{tr("w27.1253")}</option>
            <option value="down">{tr("w27.1254")}</option>
            <option value="up">{tr("w27.1255")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="pa">{tr("w27.1256")}</Label>
          <select
            id="pa"
            className={sel}
            value={f["absent_policy"]}
            onChange={set("absent_policy")}
          >
            <option value="zero">{tr("w27.1257")}</option>
            <option value="incomplete">{tr("w27.1228")}</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="px">{tr("w27.1258")}</Label>
          <select
            id="px"
            className={sel}
            value={f["exempt_policy"]}
            onChange={set("exempt_policy")}
          >
            <option value="not_allowed">{tr("w27.1231")}</option>
            <option value="redistribute">{tr("w27.1259")}</option>
          </select>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto rounded-xl border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-2 py-2 text-start">{tr("w27.1194")}</th>
              <th className="px-2 text-start">{tr("w27.1260")}</th>
              <th className="px-2 text-start">{tr("w27.1220")}</th>
              <th className="px-2 text-start">{tr("w27.1221")}</th>
              <th className="px-2 text-start">{tr("w27.1261")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} className="border-t">
                <td className="p-1">
                  <Input
                    aria-label={tr("w27.1262", { p0: String(i + 1) })}
                    value={it.name}
                    onChange={(e) =>
                      setItems((s) =>
                        s.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                  />
                </td>
                <td className="p-1">
                  <Input
                    aria-label={tr("w27.1263", { p0: String(i + 1) })}
                    type="number"
                    value={it.max_score}
                    onChange={(e) =>
                      setItems((s) =>
                        s.map((x, j) => (j === i ? { ...x, max_score: e.target.value } : x)),
                      )
                    }
                  />
                </td>
                <td className="p-1">
                  <Input
                    aria-label={tr("w27.1264", { p0: String(i + 1) })}
                    type="number"
                    value={it.weight}
                    onChange={(e) =>
                      setItems((s) =>
                        s.map((x, j) => (j === i ? { ...x, weight: e.target.value } : x)),
                      )
                    }
                  />
                </td>
                <td className="p-1">
                  <select
                    aria-label={tr("w27.1265", { p0: String(i + 1) })}
                    className={sel}
                    value={it.source}
                    onChange={(e) =>
                      setItems((s) =>
                        s.map((x, j) => (j === i ? { ...x, source: e.target.value } : x)),
                      )
                    }
                  >
                    <option value="manual">{tr("w27.1223")}</option>
                    <option value="homework">{tr("w27.1266")}</option>
                  </select>
                </td>
                <td className="px-2 text-muted-foreground">
                  {Number(it.max_score) > 0
                    ? contribution(
                        Number(it.max_score),
                        Number(it.max_score),
                        Number(it.weight) || 0,
                      )
                    : "—"}
                </td>
                <td>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={tr("w27.1267")}
                    onClick={() => setItems((s) => s.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            setItems((s) => [...s, { name: "", max_score: "10", weight: "10", source: "manual" }])
          }
        >
          <Plus className="size-4" />
          {tr("w27.1268")}
        </Button>
        <span
          className={`text-sm ${sw === Number(f["total"]) ? "text-muted-foreground" : "font-semibold text-destructive"}`}
        >
          {tr("w27.1224")} {sw} {tr("w27.0619")} {f["total"]}
          {sw !== Number(f["total"]) ? tr("w27.1269") : ""}
        </span>
      </div>
      <div className="mt-4 flex gap-2">
        <Button disabled={busy} onClick={save}>
          {busy ? tr("w27.0851") : tr("w27.1270")}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {tr("w27.0246")}
        </Button>
      </div>
    </Section>
  );
}

/* ================= Grading periods ================= */
export function PeriodsTab({ S, admin }: { S: string; admin: boolean }) {
  useT();
  const qc = useQueryClient();
  const q = usePeriods(S);
  const years = useOptions("academic_years", "name", S);
  const terms = useOptions("terms", "name", S);
  const blank = {
    name: "",
    year_id: "",
    term_id: "",
    entry_start: "",
    entry_end: "",
    submit_by: "",
    review_by: "",
    approve_by: "",
    publish_by: "",
  };
  const [f, setF] = useState<Record<string, string> & { id?: string }>(blank);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) =>
    setF((s) => ({ ...s, [k]: e.target.value }));
  const refresh = () => qc.invalidateQueries({ queryKey: ["gb-periods", S] });
  const save = async () => {
    setBusy(true);
    const { id, ...d } = f;
    const { error } = await db.rpc("gb_save_period", {
      _id: id ?? null,
      _d: { ...d, school_id: S },
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("w27.1271"));
    setF(blank);
    refresh();
  };
  const status = async (p: Row, st: string) => {
    let reason: string | null = "";
    if (p["status"] === "locked" && st !== "locked") {
      reason = await askText(tr("w27.1272"), { required: true });
      if (reason === null) return;
    } else if (
      !(await ask(
        st === "locked" ? tr("w27.1273") : st === "closed" ? tr("w27.1274") : tr("w27.1275"),
      ))
    )
      return;
    const { error } = await db.rpc("gb_set_period_status", {
      _id: p["id"],
      _status: st,
      _reason: reason,
    });
    if (error) return void toast.error(arabicError(error));
    toast.success(tr("w27.0468"));
    refresh();
  };
  const D = (k: string, l: string) => (
    <div className="space-y-1">
      <Label htmlFor={`pr-${k}`}>{l}</Label>
      <Input id={`pr-${k}`} type="date" value={f[k]} onChange={set(k)} />
    </div>
  );
  return (
    <Section title={tr("w27.0154")} desc={tr("w27.1276")}>
      {admin && (
        <div className="mb-4 grid gap-3 rounded-xl border bg-card p-3 md:grid-cols-4">
          <div className="space-y-1">
            <Label htmlFor="ps-name">{tr("w27.0207")}</Label>
            <Input id="ps-name" value={f["name"]} onChange={set("name")} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ps-y">{tr("w27.0088")}</Label>
            <select
              id="ps-y"
              className={sel}
              value={f["year_id"]}
              onChange={set("year_id")}
              disabled={!!f.id}
            >
              <option value="">—</option>
              {years.data?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ps-t">{tr("w27.1277")}</Label>
            <select id="ps-t" className={sel} value={f["term_id"]} onChange={set("term_id")}>
              <option value="">—</option>
              {terms.data?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          {D("entry_start", tr("w27.1278"))}
          {D("entry_end", tr("w27.1279"))}
          {D("submit_by", tr("w27.1280"))}
          {D("review_by", tr("w27.0301"))}
          {D("approve_by", tr("w27.1281"))}
          {D("publish_by", tr("w27.1282"))}
          <div className="flex items-end gap-2">
            <Button disabled={busy} onClick={save}>
              {busy ? "…" : f.id ? tr("w27.0439") : tr("w27.1283")}
            </Button>
            {f.id && (
              <Button variant="ghost" onClick={() => setF(blank)}>
                {tr("w27.0246")}
              </Button>
            )}
          </div>
        </div>
      )}
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} />
      ) : !q.data?.length ? (
        <EmptyState title={tr("w27.1284")} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/50">
              <tr>
                {[
                  tr("w27.1285"),
                  tr("w27.1286"),
                  tr("w27.1287"),
                  tr("w27.1288"),
                  tr("w27.0322"),
                  tr("w27.1289"),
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
              {q.data.map((p) => (
                <tr key={p["id"]} className="border-t">
                  <td className="px-3 py-2 font-medium">{p["name"]}</td>
                  <td className="px-3">
                    {p["entry_start"]} {arrow()} {p["entry_end"]}
                  </td>
                  <td className="px-3">{p["submit_by"] ?? "—"}</td>
                  <td className="px-3">{p["review_by"] ?? "—"}</td>
                  <td className="px-3">{p["approve_by"] ?? "—"}</td>
                  <td className="px-3">{p["publish_by"] ?? "—"}</td>
                  <td className="px-3">
                    {PERIOD_STATUS[p["status"]]}
                    {p["status_reason"] ? (
                      <div className="text-xs text-muted-foreground">{p["status_reason"]}</div>
                    ) : null}
                  </td>
                  <td className="px-3">
                    {admin && (
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setF({
                              id: p["id"],
                              name: p["name"],
                              year_id: p["year_id"],
                              term_id: p["term_id"] ?? "",
                              entry_start: p["entry_start"],
                              entry_end: p["entry_end"],
                              submit_by: p["submit_by"] ?? "",
                              review_by: p["review_by"] ?? "",
                              approve_by: p["approve_by"] ?? "",
                              publish_by: p["publish_by"] ?? "",
                            })
                          }
                        >
                          {tr("w27.0861")}
                        </Button>
                        {(["open", "closed", "locked"] as const)
                          .filter((s) => s !== p["status"])
                          .map((s) => (
                            <Button
                              key={s}
                              size="sm"
                              variant="outline"
                              onClick={() => status(p, s)}
                            >
                              {s === "open"
                                ? tr("w27.1191")
                                : s === "closed"
                                  ? tr("w27.0227")
                                  : tr("w27.1290")}
                            </Button>
                          ))}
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
