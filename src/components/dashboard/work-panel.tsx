import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import type { Row } from "@/components/crud-page";
import { LoadingState } from "@/components/states";
import { NoData, Panel } from "@/components/dashboard/kit";
import { useT, t } from "@/i18n";

const STATUS: Record<string, string> = {
  get draft() {
    return t("w28.202");
  },
  get scheduled() {
    return t("w28.296");
  },
  get published() {
    return t("w28.523");
  },
  get closed() {
    return t("w28.491");
  },
  get cancelled() {
    return t("w28.201");
  },
};
const ORDER = ["published", "scheduled", "draft", "closed", "cancelled"];

/** Counts per status for one kind (homework|test) plus how many open items are due in the next 7 days. */
export function workSummary(rows: Row[], kind: "homework" | "test", now = Date.now()) {
  const mine = rows.filter((r) => (kind === "test" ? r["kind"] === "test" : r["kind"] !== "test"));
  const by = ORDER.map((s) => ({
    key: s,
    name: STATUS[s]!,
    value: mine.filter((r) => r["status"] === s).length,
  })).filter((x) => x.value);
  const dueSoon = mine.filter(
    (r) =>
      r["status"] === "published" &&
      r["due_at"] &&
      Date.parse(r["due_at"]) > now &&
      Date.parse(r["due_at"]) < now + 7 * 864e5,
  ).length;
  return { total: mine.length, by, dueSoon };
}

/** «الواجبات والاختبارات»: quick switch between the two sections; each opens its own page. */
export function WorkPanel({
  rows,
  homework,
  tests,
}: {
  rows: Row[] | undefined;
  homework: boolean;
  tests: boolean;
}) {
  const t = useT();
  const [kind, setKind] = useState<"homework" | "test">(homework ? "homework" : "test");
  if (!homework && !tests) return null;
  const to = kind === "test" ? "/app/tests" : "/app/homework";
  const s = rows ? workSummary(rows, kind) : null;
  const btn = (on: boolean) =>
    `rounded-full px-3 py-1 text-xs font-semibold ${on ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary/70"}`;
  return (
    <Panel title={t("w28.665")} to={to} cta={kind === "test" ? t("w28.666") : t("w28.667")}>
      <div className="mb-3 flex gap-2" role="tablist" aria-label={t("w28.668")}>
        {homework && (
          <button
            type="button"
            role="tab"
            aria-selected={kind === "homework"}
            className={btn(kind === "homework")}
            onClick={() => setKind("homework")}
          >
            {t("w28.586")}
          </button>
        )}
        {tests && (
          <button
            type="button"
            role="tab"
            aria-selected={kind === "test"}
            className={btn(kind === "test")}
            onClick={() => setKind("test")}
          >
            {t("w28.669")}
          </button>
        )}
      </div>
      {!s ? (
        <LoadingState rows={2} />
      ) : !s.total ? (
        <NoData text={kind === "test" ? t("w28.670") : t("w28.671")} />
      ) : (
        <Link
          to={to}
          className="block rounded-xl border p-3 transition-colors hover:border-primary/40 hover:bg-secondary/40"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p>
              <b className="font-display text-3xl tabular-nums">{s.total}</b>{" "}
              <span className="text-sm text-muted-foreground">
                {kind === "test" ? t("w28.614") : t("w28.615")}
              </span>
            </p>
            <span className="text-xs text-muted-foreground">
              {s.dueSoon} {t("w28.672")}
            </span>
          </div>
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {s.by.map((x) => (
              <li key={x.key} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs">
                {x.name} <b className="tabular-nums">{x.value}</b>
              </li>
            ))}
          </ul>
          <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary">
            {t("w28.654")}
            <ArrowLeft className="size-3.5" />
          </span>
        </Link>
      )}
    </Panel>
  );
}
