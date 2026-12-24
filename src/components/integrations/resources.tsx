import { Fragment, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { askText } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { act, Badge, Card, fmt, OP_LABEL, useDirectory, type CatField, type Row } from "./shared";
import { tr } from "@/i18n";

const AREA: Record<string, string> = {
  get school() {
    return tr("ws24.keys.76");
  },
  get central() {
    return tr("ws24.keys.16");
  },
};

/** API resource management: what each resource exposes, how it is protected, whether it is switched on for this group, and section coverage. */
export function ResourcesTab({ orgId }: { orgId: string }) {
  const qc = useQueryClient();
  const q = useDirectory(orgId);
  const [s, setS] = useState("");
  const [area, setArea] = useState("");
  const [view, setView] = useState<"res" | "cov">("res");
  const [open, setOpen] = useState<string | null>(null);
  const res = (q.data?.["resources"] ?? []) as Row[];
  const cov = (q.data?.["coverage"] ?? []) as Row[];
  const unreg = (q.data?.["unregistered"] ?? []) as Row[];
  const events = (q.data?.["events"] ?? []) as Row[];
  const label = useMemo(() => Object.fromEntries(res.map((r) => [r["key"], r["label"]])), [res]);
  const list = res.filter(
    (r) =>
      (!area || r["area"] === area) &&
      (!s.trim() ||
        [r["label"], r["menu"], r["sub"], r["key"]].some((x) =>
          String(x ?? "").includes(s.trim()),
        )),
  );
  if (q.isLoading) return <LoadingState rows={4} />;
  if (q.error) return <ErrorState message={arabicError(q.error)} onRetry={() => q.refetch()} />;
  const toggle = async (r: Row) => {
    const on = r["enabled"] !== false;
    const reason = await askText(
      on
        ? tr("ws24.resources.276", { v0: r["label"] })
        : tr("ws24.resources.277", { v0: r["label"] }),
      { required: true, ok: on ? tr("ws24.keys.29") : tr("ws24.keys.30") },
    );
    if (!reason) return;
    if (
      await act(
        "api_resource_set",
        { _org: orgId, _resource: r["key"], _enabled: !on, _reason: reason },
        on ? tr("ws24.resources.278") : tr("ws24.resources.279"),
      )
    )
      qc.invalidateQueries({ queryKey: ["api"] });
  };
  const nCov = cov.filter((c) => c["status"] === "covered").length;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          [tr("ws24.resources.280"), res.length],
          [tr("ws24.resources.281"), res.filter((r) => r["area"] === "school").length],
          [tr("ws24.resources.282"), res.filter((r) => r["area"] === "central").length],
          [tr("ws24.resources.283"), tr("ws24.resources.284", { nCov, v1: cov.length - nCov })],
        ].map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="text-xs text-muted-foreground">{l}</div>
            <div className="font-display text-xl font-bold">{v}</div>
          </div>
        ))}
      </div>
      {unreg.length > 0 && (
        <Card title={tr("ws24.resources.285")}>
          <p className="mb-2 text-xs text-muted-foreground">{tr("ws24.resources.302")}</p>
          <div className="flex flex-wrap gap-1.5">
            {unreg.map((u) => (
              <Badge key={u["section"]} cls="bg-warning/15 text-warning-foreground">
                {u["label"] ?? u["section"]}
              </Badge>
            ))}
          </div>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg border bg-card p-1">
          {(
            [
              ["res", tr("ws24.keys.77")],
              ["cov", tr("ws24.resources.286")],
            ] as const
          ).map(([k, l]) => (
            <button
              key={k}
              onClick={() => setView(k)}
              className={`rounded-md px-3 py-1 text-xs ${view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
            >
              {l}
            </button>
          ))}
        </div>
        {view === "res" && (
          <>
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={s}
                onChange={(e) => setS(e.target.value)}
                placeholder={tr("ws24.resources.287")}
                className="ps-8"
              />
            </div>
            <select className={selectCls()} value={area} onChange={(e) => setArea(e.target.value)}>
              <option value="">{tr("ws24.resources.303")}</option>
              <option value="school">{tr("ws24.keys.76")}</option>
              <option value="central">{tr("ws24.keys.16")}</option>
            </select>
          </>
        )}
      </div>
      {view === "res" ? (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {[
                  tr("ws24.panels.212"),
                  tr("ws24.resources.288"),
                  tr("ws24.resources.289"),
                  tr("ws24.resources.290"),
                  tr("ws24.resources.291"),
                  tr("ws24.resources.292"),
                  tr("ws24.panels.118"),
                  tr("ws24.panels.226"),
                  "",
                ].map((h) => (
                  <th key={h} className="px-3 py-2 text-start font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const f = (r["fields"] ?? []) as CatField[];
                const ops = Object.entries((r["ops"] ?? {}) as Record<string, boolean>)
                  .filter(([, v]) => v)
                  .map(([k]) => k);
                const on = r["enabled"] !== false;
                return (
                  <Fragment key={r["key"]}>
                    <tr className="border-t align-top">
                      <td className="px-3 py-2">
                        <button
                          className="text-start font-medium hover:underline"
                          onClick={() => setOpen(open === r["key"] ? null : r["key"])}
                        >
                          {r["label"]}
                        </button>
                        <div className="text-[11px] text-muted-foreground">{AREA[r["area"]]}</div>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {r["menu"]}
                        <div className="text-muted-foreground">{r["sub"]}</div>
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]" dir="ltr">
                        {r["endpoint"]}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap gap-1">
                          {ops.map((o) => (
                            <Badge
                              key={o}
                              cls={o === "read" ? undefined : "bg-primary/10 text-primary"}
                            >
                              {o === "create" && r["create_mode"] === "approval"
                                ? tr("ws24.panels.198")
                                : OP_LABEL[o]}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {f.length}
                        {f.some((x) => x.s) ? ` · ${f.filter((x) => x.s).length} ●` : ""}
                      </td>
                      <td className="px-3 py-2 text-xs">{r["sens"] ?? tr("ws24.keys.36")}</td>
                      <td className="px-3 py-2 text-xs">{r["keys_using"]}</td>
                      <td className="px-3 py-2">
                        <Badge
                          cls={
                            on ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"
                          }
                        >
                          {on ? tr("ws24.resources.293") : tr("ws24.resources.294")}
                        </Badge>
                        {!on && r["disabled_reason"] && (
                          <div className="mt-1 max-w-[160px] text-[11px] text-muted-foreground">
                            {r["disabled_reason"]}
                          </div>
                        )}
                        {r["section_on"] === false && (
                          <div className="mt-1">
                            <Badge cls="bg-warning/15 text-warning-foreground">
                              {tr("ws24.resources.304")}
                            </Badge>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <Button size="sm" variant="outline" onClick={() => toggle(r)}>
                          {on ? tr("ws24.keys.29") : tr("ws24.keys.30")}
                        </Button>
                      </td>
                    </tr>
                    {open === r["key"] && (
                      <tr className="border-t bg-muted/20">
                        <td colSpan={9} className="px-3 py-3 text-xs">
                          <div className="grid gap-3 md:grid-cols-3">
                            <div>
                              <b>{tr("ws24.resources.291")}</b>
                              <div className="mt-1 flex flex-wrap gap-1">
                                {f.map((x) => (
                                  <Badge
                                    key={x.k}
                                    cls={x.s ? "bg-warning/15 text-warning-foreground" : undefined}
                                  >
                                    {x.s ? "● " : ""}
                                    {x.l}{" "}
                                    <span dir="ltr" className="ms-1 font-mono opacity-60">
                                      {x.k}
                                    </span>
                                  </Badge>
                                ))}
                              </div>
                            </div>
                            <div className="space-y-1">
                              <div>
                                <b>{tr("ws24.resources.305")} </b>
                                {r["approval"] ??
                                  (ops.some((o) => o !== "read") ? "—" : tr("ws24.resources.295"))}
                              </div>
                              <div>
                                <b>{tr("ws24.resources.306")} </b>
                                {r["search"] ?? "—"} · <b>{tr("ws24.resources.307")} </b>
                                {r["date"] ?? "—"}
                              </div>
                              <div>
                                <b>{tr("ws24.panels.257")} </b>
                                {((r["filters"] ?? []) as string[]).join(tr("ws24.panels.201")) ||
                                  "—"}
                              </div>
                              {r["note"] && (
                                <div>
                                  <b>{tr("ws24.resources.308")} </b>
                                  {r["note"]}
                                </div>
                              )}
                            </div>
                            <div className="space-y-1">
                              <div>
                                <b>{tr("ws24.resources.309")} </b>
                                {((r["sections"] ?? []) as string[])
                                  .map((x) => cov.find((c) => c["section"] === x)?.["label"] ?? x)
                                  .join(tr("ws24.panels.201")) || "—"}
                              </div>
                              <div>
                                <b>{tr("ws24.resources.310")} </b>
                                {tr("ws24.resources.311")}
                              </div>
                              <div>
                                <b>{tr("ws24.resources.312")} </b>
                                {tr("ws24.resources.313")}
                              </div>
                              <div>
                                <b>{tr("ws24.resources.314")} </b>
                                {tr("ws24.resources.315")}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {[tr("ws24.resources.296"), tr("ws24.panels.226"), tr("ws24.resources.297")].map(
                  (h) => (
                    <th key={h} className="px-3 py-2 text-start font-medium">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {cov.map((c) => (
                <tr key={c["section"]} className="border-t">
                  <td className="px-3 py-2">{c["label"]}</td>
                  <td className="px-3 py-2">
                    <Badge
                      cls={
                        c["status"] === "covered"
                          ? c["withheld"]
                            ? "whitespace-nowrap bg-warning/15 text-warning-foreground"
                            : "bg-success/15 text-success"
                          : "bg-muted text-muted-foreground"
                      }
                    >
                      {c["status"] === "covered"
                        ? c["withheld"]
                          ? tr("ws24.resources.298")
                          : tr("ws24.resources.299")
                        : tr("ws24.resources.300")}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {c["status"] === "covered"
                      ? ((c["resources"] ?? []) as string[])
                          .map((k) => label[k] ?? k)
                          .join(tr("ws24.panels.201"))
                      : c["excluded"]}
                    {c["status"] === "covered" && c["withheld"] && (
                      <div className="mt-1 text-muted-foreground">
                        {tr("ws24.resources.316")} {c["withheld"]}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Card title={tr("ws24.resources.301")}>
        {!events.length ? (
          <p className="text-xs text-muted-foreground">{tr("ws24.resources.317")}</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {events.map((e, i) => (
              <li
                key={i}
                className="flex flex-wrap justify-between gap-2 border-b py-1 last:border-0"
              >
                <span>
                  <b>{label[e["resource"]] ?? e["resource"]}</b> —{" "}
                  {e["enabled"] ? tr("ws24.keys.30") : tr("ws24.keys.29")}: {e["reason"]}
                </span>
                <span className="text-muted-foreground">
                  {fmt(e["at"])} — {e["actor"]}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
