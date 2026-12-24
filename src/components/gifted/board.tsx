import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import {
  boardStats,
  CARE_LABEL,
  GT_DOMAINS,
  GT_STATUS,
  ownerOf,
  type GtSearch,
  type GtTab,
} from "./model";
import { gtToday } from "./nomination-wizard";
import { nomQuery } from "./nominations";
import { planQuery } from "./plans";
import { progQuery } from "./programs";
import { workQuery } from "./works";
import { studentsQuery } from "./reports";
import { useT } from "@/i18n";

const uniq = (a: (string | null)[]) => [...new Set(a.filter((x): x is string => !!x))].sort();

export function Board({
  school,
  go,
}: {
  school: string;
  go: (s: GtSearch, replace?: boolean) => void;
}) {
  const t = useT();
  const nq = useQuery(nomQuery(school));
  const st = useQuery(studentsQuery(school));
  const pl = useQuery(planQuery(school));
  const pg = useQuery(progQuery(school));
  const wk = useQuery(workQuery(school));
  const [f, setF] = useState({
    stage: "",
    grade: "",
    domain: "",
    owner: "",
    care: "",
  });
  const qs = [nq, st, pl, pg, wk];
  if (qs.some((q) => q.isLoading)) return <LoadingState />;
  const err = qs.find((q) => q.error);
  if (err)
    return (
      <ErrorState
        message={arabicError(err.error)}
        onRetry={() => qs.forEach((q) => void q.refetch())}
      />
    );
  const noms = nq.data ?? [],
    students = st.data ?? [],
    plans = pl.data ?? [],
    progs = pg.data ?? [],
    works = wk.data ?? [];
  if (!noms.length && !plans.length && !progs.length && !works.length)
    return (
      <div className="rounded-2xl border bg-card p-6">
        <h3 className="mb-3 font-bold">{t("ws25.gift.board.1")}</h3>
        <ol className="list-inside list-decimal space-y-1 text-sm text-muted-foreground">
          <li>{t("ws25.gift.board.2")}</li>
          <li>{t("ws25.gift.board.3")}</li>
          <li>{t("ws25.gift.board.4")}</li>
        </ol>
        <Button className="mt-4" onClick={() => go({ tab: "nominations" })}>
          {t("ws25.gift.board.5")}
        </Button>
      </div>
    );
  const s = boardStats(plans, progs, works, gtToday());
  const waiting = noms.filter((r) => ["sent", "review"].includes(r.status));
  const cards: { l: string; v: number; tab: GtTab }[] = [
    { l: t("ws25.gift.board.6"), v: waiting.length, tab: "nominations" },
    { l: t("ws25.gift.board.7"), v: s.inPlan, tab: "plans" },
    { l: t("ws25.gift.board.8"), v: s.dueFollow, tab: "plans" },
    { l: t("ws25.gift.board.9"), v: s.near, tab: "programs" },
    { l: t("ws25.gift.board.10"), v: s.participations, tab: "works" },
    { l: t("ws25.gift.board.11"), v: s.achievements, tab: "works" },
  ];
  const rows = students
    .map((r) => ({ ...r, owner: ownerOf(plans, r.id) }))
    .filter(
      (r) =>
        (!f.stage || r.stage === f.stage) &&
        (!f.grade || r.grade === f.grade) &&
        (!f.domain || r.domains.includes(f.domain)) &&
        (!f.owner || r.owner === f.owner) &&
        (!f.care || r.care === f.care),
    );
  const sel = (k: keyof typeof f, label: string, opts: [string, string][]) => (
    <select
      aria-label={label}
      className={selectCls()}
      value={f[k]}
      onChange={(e) => setF({ ...f, [k]: e.target.value })}
    >
      <option value="">
        {label}
        {t("ws25.gift.board.12")}
      </option>
      {opts.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
  const pair = (a: string[]) => a.map((x) => [x, x] as [string, string]);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <button
            key={c.l}
            type="button"
            onClick={() => go({ tab: c.tab })}
            className="rounded-2xl border bg-card p-4 text-start transition hover:-translate-y-0.5 hover:shadow-md"
          >
            <p className="text-sm text-muted-foreground">{c.l}</p>
            <p className="mt-1 text-3xl font-bold">{c.v}</p>
          </button>
        ))}
      </div>
      {!!waiting.length && (
        <div className="rounded-2xl border bg-card p-4">
          <h3 className="mb-2 font-semibold">{t("ws25.gift.board.13")}</h3>
          <ul className="divide-y">
            {waiting.slice(0, 6).map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  className="flex w-full justify-between py-2 text-start text-sm hover:text-primary"
                  onClick={() => go({ tab: "nominations", id: r.id })}
                >
                  <span>
                    {r.student} · {r.grade ?? ""}
                  </span>
                  <span className="text-xs text-muted-foreground">{GT_STATUS[r.status]}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-2 rounded-2xl border bg-card p-4">
        <h3 className="font-semibold">{t("ws25.gift.board.14")}</h3>
        <div className="flex flex-wrap gap-2">
          {sel("stage", t("ws25.gift.board.15"), pair(uniq(students.map((x) => x.stage))))}
          {sel("grade", t("ws25.gift.board.16"), pair(uniq(students.map((x) => x.grade))))}
          {sel("domain", t("ws25.gift.board.17"), Object.entries(GT_DOMAINS))}
          {sel("owner", t("ws25.gift.board.18"), pair(uniq(plans.map((p) => p.owner_name))))}
          {sel("care", t("ws25.gift.board.19"), Object.entries(CARE_LABEL))}
        </div>
        {!rows.length ? (
          <p className="text-sm text-muted-foreground">{t("ws25.gift.board.20")}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  {[
                    t("ws25.gift.board.21"),
                    t("ws25.gift.board.15"),
                    t("ws25.gift.board.16"),
                    t("ws25.gift.board.22"),
                    t("ws25.gift.board.17"),
                    t("ws25.gift.board.18"),
                    t("ws25.gift.board.19"),
                    t("ws25.gift.board.23"),
                  ].map((h) => (
                    <th key={h} className="p-2 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.id}
                    className={`cursor-pointer border-t hover:bg-muted/30 ${s.dueIds.includes(r.id) ? "bg-accent/10" : ""}`}
                    onClick={() => go({ tab: "students", id: r.id })}
                  >
                    <td className="p-2 font-semibold">{r.name}</td>
                    <td className="p-2">{r.stage ?? "—"}</td>
                    <td className="p-2">{r.grade ?? "—"}</td>
                    <td className="p-2">{r.section ?? "—"}</td>
                    <td className="p-2">
                      {r.domains.map((d) => GT_DOMAINS[d]).join(t("ws25.gift.board.24")) || "—"}
                    </td>
                    <td className="p-2">{r.owner ?? "—"}</td>
                    <td className="p-2">{CARE_LABEL[r.care]}</td>
                    <td className="p-2">
                      {r.last ?? (s.dueIds.includes(r.id) ? t("ws25.gift.board.25") : "—")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t("ws25.gift.board.26")}</p>
      </div>
    </div>
  );
}
