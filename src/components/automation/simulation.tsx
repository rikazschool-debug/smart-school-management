import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FlaskConical, PencilRuler } from "lucide-react";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { rpc, useRegistry, RULE_ST, type Any } from "./lib";
import { SimResult } from "./designer/sim";
import { tr, useLang } from "@/i18n";

/** Runs the engine's side-effect-free simulation on a rule's current draft. */
export function SimulationTab({
  orgId,
  openDesigner,
}: {
  orgId: string;
  openDesigner: (id: string) => void;
}) {
  useLang();
  const reg = useRegistry(orgId);
  const rules = useQuery({
    queryKey: ["au-rules", orgId, "sim"],
    queryFn: () => rpc<Any>("au_rules_list", { _org: orgId, _limit: 100, _offset: 0 }),
  });
  const qc = useQueryClient();
  const [id, setId] = useState("");
  const [res, setRes] = useState<Any>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!id) return;
    setBusy(true);
    setRes(null);
    // au_rule_simulate runs the side-effect-free simulation on the saved rule and records it (validated → simulated) for the approval path
    try {
      setRes(await rpc<Any>("au_rule_simulate", { _id: id }));
      qc.invalidateQueries({ queryKey: ["au-rules"] });
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  if (rules.isLoading || reg.isLoading) return <LoadingState />;
  if (rules.error) return <ErrorState message={arabicError(rules.error)} />;
  const rows = (rules.data?.rows ?? []) as Any[];
  if (rows.length === 0)
    return <EmptyState title={tr("au.simulation.1")} hint={tr("au.simulation.2")} />;
  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <section className="space-y-3 rounded-2xl border bg-card p-4 shadow-sm">
        <h3 className="text-sm font-bold">{tr("au.simulation.4")}</h3>
        <select
          aria-label={tr("au.channels_tab.26")}
          className={selectCls("w-full")}
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setRes(null);
          }}
        >
          <option value="">—</option>
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} — {RULE_ST[r.status]?.[0]}
            </option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">{tr("au.simulation.5")}</p>
        <div className="flex gap-2">
          <button
            disabled={!id || busy}
            onClick={() => void run()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            <FlaskConical className="size-4" />
            {busy ? tr("au.simulation.3") : tr("au.channels_tab.1")}
          </button>
          {id && (
            <button
              onClick={() => openDesigner(id)}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm"
            >
              <PencilRuler className="size-4" />
              {tr("au.simulation.6")}
            </button>
          )}
        </div>
      </section>
      <section className="rounded-2xl border bg-card p-4 shadow-sm">
        {res ? (
          <SimResult s={res} r={reg.data} />
        ) : (
          <p className="text-sm text-muted-foreground">{tr("au.simulation.7")}</p>
        )}
      </section>
    </div>
  );
}
