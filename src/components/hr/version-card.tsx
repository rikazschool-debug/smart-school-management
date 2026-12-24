import type React from "react";
import { useState } from "react";
import {
  COMP_KIND,
  KIND,
  PERIOD,
  V_STATUS,
  money,
  type CVersion,
} from "@/components/hr/contracts-shared";
import { tr, useTr } from "@/i18n/ws18";

export function VersionCard({ v, current }: { v: CVersion; current: boolean }) {
  const tr = useTr();
  const [open, setOpen] = useState(current || v.status === "draft" || v.status === "issued");
  const x = v.data;
  return (
    <li className={"rounded-lg border p-3 text-sm " + (current ? "border-primary" : "")}>
      <button
        type="button"
        className="flex w-full flex-wrap items-center gap-2 text-start"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="font-semibold">{tr("vc.1", { version: v.version })}</span>
        <span className="rounded bg-secondary px-1.5 text-xs">
          {V_STATUS[v.status] ?? v.status}
        </span>
        <span className="text-xs text-muted-foreground">
          {tr("vc.2")} <bdi dir="ltr">{v.effective_from}</bdi>
        </span>
        <span className="ms-auto text-xs text-primary">{open ? tr("vc.8") : tr("vc.9")}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <dl className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {(
              [
                [tr("vc.10"), KIND[x.kind]],
                [tr("vc.11"), x.job_title],
                [tr("vc.12"), x.start_date],
                [tr("vc.13"), x.end_date ?? tr("vc.14")],
                [
                  tr("vc.15"),
                  x.probation_days ? tr("vc.16", { probation_days: x.probation_days }) : null,
                ],
                [
                  tr("vc.17"),
                  x.template_name
                    ? tr("vc.18", {
                        template_name: x.template_name,
                        template_version: x.template_version,
                      })
                    : null,
                ],
              ] as [string, React.ReactNode][]
            ).map(([a, b]) => (
              <div key={a}>
                <dt className="text-xs text-muted-foreground">{a}</dt>
                <dd>{b || "—"}</dd>
              </div>
            ))}
          </dl>
          {x.probation_terms && (
            <p>
              <span className="text-xs text-muted-foreground">{tr("vc.3")} </span>
              {x.probation_terms}
            </p>
          )}
          {x.terms && (
            <p className="whitespace-pre-wrap">
              <span className="text-xs text-muted-foreground">{tr("vc.4")} </span>
              {x.terms}
            </p>
          )}
          {x.body && <p className="whitespace-pre-wrap rounded bg-secondary/40 p-2">{x.body}</p>}
          {v.comp_hidden ? (
            <p className="text-xs text-muted-foreground">{tr("vc.5")}</p>
          ) : (x.comp ?? []).length === 0 ? (
            <p className="text-xs text-muted-foreground">{tr("vc.6")}</p>
          ) : (
            <ul className="space-y-1">
              {x.comp!.map((l, i) => (
                <li
                  key={i}
                  className="flex flex-wrap justify-between gap-2 rounded bg-secondary/30 px-2 py-1"
                >
                  <span>
                    {l.label}{" "}
                    <span className="text-xs text-muted-foreground">
                      ({COMP_KIND[l.kind]} · {PERIOD[l.period]})
                    </span>
                  </span>
                  <bdi dir="ltr">{money(l)}</bdi>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted-foreground">
            {[
              v.created_by && tr("vc.19", { created_by: v.created_by }),
              v.issued_by && tr("vc.20", { issued_by: v.issued_by }),
              v.ack_at &&
                tr("vc.25", {
                  p: v.status === "rejected" ? tr("vc.21") : tr("vc.22"),
                  p2: v.ack_source === "paper" ? tr("vc.23") + (v.ack_by ?? "") : tr("vc.24"),
                }),
              v.reason && tr("vc.26", { reason: v.reason }),
              v.ack_reason && tr("vc.27", { ack_reason: v.ack_reason }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="text-xs text-muted-foreground">{tr("vc.7")}</p>
        </div>
      )}
    </li>
  );
}
