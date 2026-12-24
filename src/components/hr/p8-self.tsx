// Employee self-service for HR extensions: own housing, own insurance coverage, own published performance results.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState, Section } from "@/components/states";
import { arabicError } from "@/lib/session";
import { rpc } from "@/components/hr/shared";
import { Pill, sar } from "@/components/hr/money";
import { localeOf } from "@/i18n";
import { tr, useTr } from "@/i18n/ws18";
import { lz } from "@/i18n/ws18";

const REL: Record<string, string> = lz({
  spouse: "p8.13",
  son: "p8.14",
  daughter: "p8.15",
  father: "p8.16",
  mother: "p8.17",
  other: "p8.18",
});
const IN_ST: Record<string, string> = lz({
  active: "p8.19",
  expiring: "p8.20",
  pending: "p8.21",
  expired: "p8.22",
  ended: "p8.23",
});

export function MyHousing({ org }: { org: string }) {
  const tr = useTr();
  const q = useQuery({
    queryKey: ["hr-hs-my", org],
    refetchInterval: 30_000,
    queryFn: () =>
      rpc<{
        enabled: boolean;
        stays: {
          property: string;
          address: string | null;
          unit: string;
          start_date: string;
          end_date: string | null;
          end_kind: string | null;
        }[];
      }>("hr_hs_my", { _org: org }),
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.enabled) return <EmptyState title={tr("p8.24")} />;
  if (!d.stays.length) return <EmptyState title={tr("p8.25")} />;
  return (
    <Section title={tr("p8.26")} desc={tr("p8.27")}>
      <ul className="space-y-2">
        {d.stays.map((s, i) => (
          <li
            key={i}
            className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm"
          >
            <span className="flex-1">
              <b>{s.property}</b> {tr("p8.1", { unit: s.unit })}
              <span className="block text-xs text-muted-foreground">
                {s.address ?? ""} {tr("p8.12")} {s.start_date}
                {s.end_date ? tr("p8.28", { end_date: s.end_date }) : ""}
              </span>
            </span>
            <Pill tone={s.end_date ? "muted" : "ok"}>
              {s.end_date ? (s.end_kind === "moved" ? tr("p8.29") : tr("p8.30")) : tr("p8.31")}
            </Pill>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function MyInsurance({ org }: { org: string }) {
  const tr = useTr();
  const q = useQuery({
    queryKey: ["hr-in-my", org],
    refetchInterval: 30_000,
    queryFn: () =>
      rpc<{
        enabled: boolean;
        items: {
          id: string;
          kind: string;
          dep_name: string | null;
          dep_relation: string | null;
          dep_national_id: string | null;
          company: string;
          policy_no: string;
          class: string;
          coverage: string | null;
          annual_limit: number | null;
          start_date: string;
          end_date: string;
          status: string;
          member_no: string | null;
        }[];
      }>("hr_in_my", { _org: org }),
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.enabled) return <EmptyState title={tr("p8.32")} />;
  if (!d.items.length) return <EmptyState title={tr("p8.33")} />;
  return (
    <Section title={tr("p8.34")} desc={tr("p8.35")}>
      <ul className="space-y-2">
        {d.items.map((m) => (
          <li
            key={m.id}
            className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm"
          >
            <span className="flex-1">
              <b>
                {m.kind === "employee"
                  ? tr("p8.36")
                  : `${m.dep_name} (${REL[m.dep_relation ?? ""] ?? ""})`}
              </b>{" "}
              {tr("p8.2", { company: m.company, class: m.class })}
              <span className="block text-xs text-muted-foreground">
                {m.coverage ?? ""}
                {m.annual_limit ? tr("p8.37", { p: sar(m.annual_limit) }) : ""} · {m.start_date}{" "}
                {tr("w18.arrow")} {m.end_date}
                {m.member_no ? (
                  <>
                    {" "}
                    {tr("p8.3")} <bdi dir="ltr">{m.member_no}</bdi>
                  </>
                ) : null}
              </span>
            </span>
            <Pill
              tone={
                m.status === "active"
                  ? "ok"
                  : m.status === "ended" || m.status === "expired"
                    ? "muted"
                    : "wait"
              }
            >
              {IN_ST[m.status] ?? m.status}
            </Pill>
          </li>
        ))}
      </ul>
    </Section>
  );
}

type Mine = {
  id: string;
  cycle: string;
  period_start: string;
  period_end: string;
  criteria: { key: string; label: string; weight: number; max: number }[];
  scores: Record<string, number> | null;
  total: number | null;
  comments: string | null;
  published_at: string;
  status: string;
  objection: string | null;
  resolution: string | null;
  resolution_note: string | null;
  final_total: number | null;
};
export function MyPerformance({ org }: { org: string }) {
  const tr = useTr();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["hr-pf-my", org],
    refetchInterval: 30_000,
    queryFn: () => rpc<{ enabled: boolean; items: Mine[] }>("hr_pf_my", { _org: org }),
  });
  const [obj, setObj] = useState<{ id: string; text: string } | null>(null);
  const m = useMutation({
    mutationFn: (a: { id: string; ack: boolean; text: string | null }) =>
      rpc("hr_pf_respond", { _id: a.id, _ack: a.ack, _text: a.text }),
    onSuccess: (_d, a) => {
      toast.success(a.ack ? tr("p8.38") : tr("p8.39"));
      setObj(null);
      qc.invalidateQueries({ queryKey: ["hr-pf-my"] });
    },
    onError: (e) => toast.error(arabicError(e)),
  });
  if (q.isLoading) return <LoadingState rows={2} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const d = q.data!;
  if (!d.enabled) return <EmptyState title={tr("p8.40")} />;
  if (!d.items.length) return <EmptyState title={tr("p8.41")} hint={tr("p8.42")} />;
  return (
    <div className="space-y-3">
      {d.items.map((r) => (
        <Section
          key={r.id}
          title={`${r.cycle}: ${r.total ?? "—"} / 100`}
          desc={tr("p8.43", {
            period_start: r.period_start,
            period_end: r.period_end,
            p: new Date(r.published_at).toLocaleDateString(localeOf()),
          })}
        >
          <table className="w-full text-sm">
            <tbody>
              {r.criteria.map((c) => (
                <tr key={c.key} className="border-t">
                  <td className="py-1">{c.label}</td>
                  <td className="text-center">
                    {r.scores?.[c.key] != null ? `${r.scores[c.key]} / ${c.max}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.comments && <p className="mt-2 rounded bg-secondary/40 p-2 text-sm">{r.comments}</p>}
          {r.status === "acknowledged" && <p className="mt-2 text-sm text-success">{tr("p8.4")}</p>}
          {r.objection && (
            <p className="mt-2 text-sm">
              <b>{tr("p8.5")}</b> {r.objection}
            </p>
          )}
          {r.status === "objected" && <p className="text-xs text-muted-foreground">{tr("p8.6")}</p>}
          {r.resolution && (
            <p className="mt-1 text-sm">
              <b>{tr("p8.7")}</b>{" "}
              {r.resolution === "amended"
                ? tr("p8.44", { final_total: r.final_total })
                : tr("p8.45")}{" "}
              — {r.resolution_note}
            </p>
          )}
          {r.status === "published" &&
            (obj?.id === r.id ? (
              <form
                aria-label={tr("p8.46")}
                className="mt-2 space-y-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!m.isPending) m.mutate({ id: r.id, ack: false, text: obj.text });
                }}
              >
                <textarea
                  aria-label={tr("p8.47")}
                  className="w-full rounded-md border bg-background p-2 text-sm"
                  rows={3}
                  value={obj.text}
                  onChange={(e) => setObj({ ...obj, text: e.target.value })}
                />
                <div className="flex gap-2">
                  <Button size="sm" type="submit" disabled={m.isPending}>
                    {tr("p8.8")}
                  </Button>
                  <Button size="sm" type="button" variant="ghost" onClick={() => setObj(null)}>
                    {tr("p8.9")}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  disabled={m.isPending}
                  onClick={() => m.mutate({ id: r.id, ack: true, text: null })}
                >
                  {tr("p8.10")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setObj({ id: r.id, text: "" })}>
                  {tr("p8.11")}
                </Button>
              </div>
            ))}
        </Section>
      ))}
    </div>
  );
}
