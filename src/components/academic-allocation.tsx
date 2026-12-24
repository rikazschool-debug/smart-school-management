import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { db, type Row } from "@/components/crud-page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectCls } from "@/components/ui/native-select";
import { arabicError } from "@/lib/session";
import { ErrorState, LoadingState } from "@/components/states";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { ask } from "@/components/confirm";
import { useT, t as tr } from "@/i18n";
const kinds: Record<string, string> = {
  get year() {
    return tr("ws25.co.academic_allocation.1");
  },
  get term() {
    return tr("ws25.co.academic_allocation.2");
  },
  get stage() {
    return tr("ws25.co.academic_allocation.3");
  },
  get grade() {
    return tr("ws25.co.academic_allocation.4");
  },
};
export function AcademicCatalogEditor({ org }: { org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const [kind, setKind] = useState("year");
  const [editing, setEditing] = useState<Row | null>(null);
  const [name, setName] = useState("");
  const [stage, setStage] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery({
    queryKey: ["academic-catalog-editor", org],
    queryFn: async () => {
      const [base, own] = await Promise.all([
        db.from("academic_catalog").select("*").order("sort_order"),
        db.from("org_academic_catalog").select("*").eq("org_id", org).order("sort_order"),
      ]);
      if (base.error) throw base.error;
      if (own.error) throw own.error;
      return { base: base.data as Row[], own: own.data as Row[] };
    },
  });
  const reset = () => {
    setEditing(null);
    setName("");
    setStage("");
  };
  const save = async () => {
    const n = name.trim().replace(/\s+/g, " ");
    const dup = [...(q.data?.base ?? []), ...(q.data?.own ?? [])].some(
      (r) =>
        r["kind"] === kind &&
        String(r["name"]).trim() === n &&
        (kind !== "grade" || (r["stage"] ?? "") === stage) &&
        r["id"] !== editing?.["id"],
    );
    if (dup) return void toast.error(t("ws25.co.academic_allocation.5"));
    setBusy(true);
    try {
      const values = { name, stage: kind === "grade" ? stage : null };
      const query = editing
        ? db.from("org_academic_catalog").update(values).eq("id", editing["id"])
        : db.from("org_academic_catalog").insert({ org_id: org, kind, ...values });
      const { error } = await query;
      if (error) throw error;
      reset();
      toast.success(t("ws25.co.academic_allocation.6"));
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["academic-catalog-editor"] }),
        qc.invalidateQueries({ queryKey: ["academic-catalog"] }),
      ]);
    } catch (e) {
      toast.error(arabicError(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async (r: Row) => {
    if (
      !(await ask(t("ws25.co.academic_allocation.7", { p0: r["name"] }), {
        destructive: true,
        ok: t("ws25.co.academic_allocation.8"),
      }))
    )
      return;
    const { error } = await db.from("org_academic_catalog").delete().eq("id", r["id"]);
    if (error) return void toast.error(arabicError(error));
    if (editing?.["id"] === r["id"]) reset();
    toast.success(t("ws25.co.academic_allocation.9"));
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["academic-catalog-editor"] }),
      qc.invalidateQueries({ queryKey: ["academic-catalog"] }),
    ]);
  };
  const stages = [
    ...new Set(
      [...(q.data?.base ?? []), ...(q.data?.own ?? [])]
        .filter((r) => r["kind"] === "stage")
        .map((r) => String(r["name"])),
    ),
  ];
  return (
    <section className="mb-5 space-y-3 border-b pb-5">
      <h2 className="font-bold">{t("ws25.co.academic_allocation.10")}</h2>
      <p className="text-xs text-muted-foreground">{t("ws25.co.academic_allocation.11")}</p>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t("ws25.co.academic_allocation.12")}
          className={selectCls("w-auto")}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            reset();
          }}
        >
          {Object.entries(kinds).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Input
          aria-label={t("ws25.co.academic_allocation.13")}
          className="w-auto"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        {kind === "grade" && (
          <select
            aria-label={t("ws25.co.academic_allocation.14")}
            className={selectCls("w-auto")}
            value={stage}
            onChange={(e) => setStage(e.target.value)}
          >
            <option value="">{t("ws25.co.academic_allocation.15")}</option>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
        <Button
          disabled={busy || !name.trim() || (kind === "grade" && !stage)}
          onClick={() => void save()}
        >
          {editing ? <Pencil className="size-4" /> : <Plus className="size-4" />}
          {editing ? t("ws25.co.academic_allocation.16") : t("ws25.co.academic_allocation.17")}
        </Button>
        {editing && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("ws25.co.academic_allocation.18")}
            onClick={reset}
          >
            <X className="size-4" />
          </Button>
        )}
      </div>
      {q.isLoading ? (
        <LoadingState />
      ) : q.error ? (
        <ErrorState message={arabicError(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {q.data?.base
            .filter((r) => r["kind"] === kind)
            .map((r) => (
              <li
                key={r["id"]}
                className="flex items-center justify-between gap-2 border-b py-2 text-sm"
              >
                <span>
                  {r["name"]}
                  {r["stage"] ? ` · ${r["stage"]}` : ""}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  title={t("ws25.co.academic_allocation.19")}
                  aria-label={t("ws25.co.academic_allocation.20", {
                    p0: r["name"],
                  })}
                  onClick={() => {
                    setEditing(null);
                    setName(r["name"]);
                    setStage(r["stage"] ?? "");
                  }}
                >
                  <Pencil className="size-4" />
                </Button>
              </li>
            ))}
          {q.data?.own
            .filter((r) => r["kind"] === kind)
            .map((r) => (
              <li
                key={r["id"]}
                className="flex items-center justify-between gap-2 border-b py-2 text-sm"
              >
                <span>
                  {r["name"]}
                  {r["stage"] ? ` · ${r["stage"]}` : ""}
                </span>
                <span className="flex shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("ws25.co.academic_allocation.21", {
                      p0: r["name"],
                    })}
                    onClick={() => {
                      setEditing(r);
                      setName(r["name"]);
                      setStage(r["stage"] ?? "");
                    }}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-destructive"
                    aria-label={t("ws25.co.academic_allocation.22", {
                      p0: r["name"],
                    })}
                    onClick={() => void remove(r)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </span>
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
export function AcademicAllocation({ school, org }: { school: string; org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const [kind, setKind] = useState("stage");
  const [name, setName] = useState("");
  const [parent, setParent] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const catalog = useQuery({
    queryKey: ["academic-catalog", org],
    queryFn: async () => {
      const [base, own] = await Promise.all([
        db.from("academic_catalog").select("*").order("sort_order"),
        db.from("org_academic_catalog").select("*").eq("org_id", org).order("sort_order"),
      ]);
      if (base.error) throw base.error;
      if (own.error) throw own.error;
      return [...base.data, ...own.data] as Row[];
    },
  });
  const parents = useQuery({
    queryKey: ["academic-parents", school, kind],
    queryFn: async () => {
      if (kind !== "grade" && kind !== "term") return [] as Row[];
      const { data, error } = await db
        .from(kind === "grade" ? "stages" : "academic_years")
        .select("id,name")
        .eq("school_id", school)
        .eq("available", true);
      if (error) throw error;
      return data as Row[];
    },
  });
  const stage = parents.data?.find((r) => r["id"] === parent)?.["name"];
  const names = [
    ...new Set(
      (catalog.data ?? [])
        .filter((r) => r["kind"] === kind && (kind !== "grade" || r["stage"] === stage))
        .map((r) => r["name"] as string),
    ),
  ];
  const save = async () => {
    setBusy(true);
    const { error } = await db.rpc("academic_allocate", {
      _school: school,
      _kind: kind,
      _name: name,
      _start: start || null,
      _end: end || null,
      _parent: parent || null,
    });
    setBusy(false);
    if (error) return void toast.error(arabicError(error));
    toast.success(t("ws25.co.academic_allocation.23"));
    void qc.invalidateQueries();
  };
  return (
    <section className="mb-6 space-y-3 border-b pb-5">
      <h2 className="font-bold">{t("ws25.co.academic_allocation.24")}</h2>
      {catalog.error && <ErrorState message={arabicError(catalog.error)} />}
      <div className="flex flex-wrap gap-2">
        <select
          aria-label={t("ws25.co.academic_allocation.25")}
          className={selectCls("w-auto")}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setName("");
            setParent("");
          }}
        >
          {Object.entries(kinds)
            .filter(([k]) => k === "stage" || k === "grade")
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
        {(kind === "grade" || kind === "term") && (
          <select
            aria-label={
              kind === "grade"
                ? t("ws25.co.academic_allocation.26")
                : t("ws25.co.academic_allocation.27")
            }
            className={selectCls("w-auto")}
            value={parent}
            onChange={(e) => {
              setParent(e.target.value);
              setName("");
            }}
          >
            <option value="">
              {t("ws25.co.academic_allocation.28")}{" "}
              {kind === "grade"
                ? t("ws25.co.academic_allocation.26")
                : t("ws25.co.academic_allocation.27")}
            </option>
            {parents.data?.map((r) => (
              <option key={r["id"]} value={r["id"]}>
                {r["name"]}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={t("ws25.co.academic_allocation.29")}
          className={selectCls("w-auto")}
          value={name}
          onChange={(e) => setName(e.target.value)}
        >
          <option value="">{t("ws25.co.academic_allocation.30")}</option>
          {names.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        {(kind === "year" || kind === "term") && (
          <>
            <Input
              aria-label={t("ws25.co.academic_allocation.31")}
              className="w-auto"
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
            <Input
              aria-label={t("ws25.co.academic_allocation.32")}
              className="w-auto"
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </>
        )}
        <Button
          disabled={
            busy ||
            !name ||
            ((kind === "grade" || kind === "term") && !parent) ||
            (kind === "year" && (!start || !end))
          }
          onClick={() => void save()}
        >
          {t("ws25.co.academic_allocation.33")}
        </Button>
      </div>
    </section>
  );
}
