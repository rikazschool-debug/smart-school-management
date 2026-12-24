import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { HrPageTop } from "@/components/hr/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  PageHeader,
  Section,
} from "@/components/states";
import { SectionLocked } from "@/components/owner-portal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectCls } from "@/components/ui/native-select";
import { askText } from "@/components/confirm";
import { arabicError, useSession } from "@/lib/session";
import { exportXlsx } from "@/lib/export";
import { rpc } from "@/components/hr/shared";
import { AS_CAT, AS_OUT, AS_STATUS, type Custody } from "@/components/hr/assets";
import { useT } from "@/i18n";
import { lab } from "@/i18n/ws17";

type Caps = {
  hr: boolean;
  schools: { id: string; name: string; manage: boolean; export: boolean }[];
};
type Asset = {
  id: string;
  school_id: string;
  school: string;
  name: string;
  category: string;
  serial: string | null;
  notes: string | null;
  status: string;
  can_manage: boolean;
  open: Custody | null;
  history: Custody[];
};
type Person = { id: string; name: string; no: string };

export const Route = createFileRoute("/_authenticated/app/hr_/assets")({
  head: () => ({
    meta: [
      { title: "العهد العينية — الموارد البشرية — ركاز" },
      {
        name: "description",
        content:
          "سجل الأجهزة والمفاتيح المسلّمة للموظفين: تسليم وإقرار ونقل وإرجاع وتوثيق الفقد والتلف.",
      },
    ],
  }),
  component: Page,
});

function Page() {
  const t = useT();
  const { active } = useSession();
  const org = active?.orgId ?? null;
  const caps = useQuery({
    queryKey: ["hr-asset-caps", org],
    enabled: !!org,
    queryFn: () => rpc<Caps>("hr_asset_caps", { _org: org }),
  });
  if (!active) return null;
  return (
    <>
      <HrPageTop title={t("hr.asr.title")} desc={t("hr.asr.desc")} />
      {caps.isLoading ? (
        <LoadingState />
      ) : caps.error ? (
        <ErrorState message={arabicError(caps.error)} onRetry={() => caps.refetch()} />
      ) : !caps.data!.hr ? (
        <SectionLocked />
      ) : caps.data!.schools.length === 0 ? (
        <ForbiddenState />
      ) : (
        <Workspace org={org!} caps={caps.data!} />
      )}
    </>
  );
}

function Workspace({ org, caps }: { org: string; caps: Caps }) {
  const t = useT();
  const qc = useQueryClient();
  const [school, setSchool] = useState("");
  const [status, setStatus] = useState("");
  const [qs, setQs] = useState("");
  const list = useQuery({
    queryKey: ["hr-assets", org, school, status, qs],
    queryFn: () =>
      rpc<Asset[]>("hr_asset_list", {
        _org: org,
        _school: school || null,
        _q: qs.trim() || null,
        _status: status || null,
      }),
  });
  const inv = () => qc.invalidateQueries({ queryKey: ["hr-assets"] });
  const err = (e: unknown) => toast.error(arabicError(e));
  const mg = caps.schools.filter((s) => s.manage);
  const [nf, setNf] = useState<{
    school: string;
    name: string;
    category: string;
    serial: string;
    notes: string;
  } | null>(null);
  const save = useMutation({
    mutationFn: () =>
      rpc("hr_asset_save", {
        _org: org,
        _id: null,
        _school: nf!.school,
        _name: nf!.name,
        _category: nf!.category,
        _serial: nf!.serial,
        _notes: nf!.notes,
      }),
    onSuccess: () => {
      toast.success(t("hr.asr.added"));
      setNf(null);
      inv();
    },
    onError: err,
  });
  const canExport = caps.schools.some((s) => s.export);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <select
          aria-label={t("hr.c.branch")}
          className={selectCls("w-44")}
          value={school}
          onChange={(e) => setSchool(e.target.value)}
        >
          <option value="">{t("hr.asr.allBranches")}</option>
          {caps.schools.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label={t("hr.c.status")}
          className={selectCls("w-36")}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">{t("hr.asr.allStatuses")}</option>
          {Object.entries(AS_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {lab(t, "hr.as.st." + k, v)}
            </option>
          ))}
        </select>
        <Input
          aria-label={t("hr.c.search")}
          placeholder={t("hr.asr.searchPh")}
          className="w-full sm:w-60"
          value={qs}
          onChange={(e) => setQs(e.target.value)}
        />
        <span className="flex-1" />
        {canExport && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              exportXlsx(
                {
                  title: t("hr.asr.title"),
                  filters: [
                    school
                      ? (caps.schools.find((s) => s.id === school)?.name ?? "")
                      : t("hr.asr.allBranches"),
                    status
                      ? lab(t, "hr.as.st." + status, AS_STATUS[status]!)
                      : t("hr.asr.allStatuses"),
                  ],
                  note: t("hr.asr.items", { n: (list.data ?? []).length }),
                },
                [
                  t("hr.asr.thItem"),
                  t("hr.asr.thType"),
                  t("hr.asr.thSerial"),
                  t("hr.asr.thBranch"),
                  t("hr.c.status"),
                  t("hr.asr.thEmployee"),
                  t("hr.asr.thHanded"),
                  t("hr.asr.thAck"),
                ],
                (list.data ?? []).map((a) => [
                  a.name,
                  lab(t, "hr.as.cat." + a.category, AS_CAT[a.category] ?? ""),
                  a.serial ?? "",
                  a.school,
                  lab(t, "hr.as.st." + a.status, AS_STATUS[a.status] ?? ""),
                  a.open?.employee ?? "",
                  a.open?.handed_at.slice(0, 10) ?? "",
                  a.open ? (a.open.ack_at ? t("hr.asr.ackYes") : t("hr.asr.pending")) : "",
                ]),
              )
            }
          >
            {t("hr.asr.export")}
          </Button>
        )}
        {mg.length > 0 && (
          <Button
            size="sm"
            onClick={() =>
              setNf({
                school: mg[0]!.id,
                name: "",
                category: "device",
                serial: "",
                notes: "",
              })
            }
          >
            <Plus className="size-4" />
            {t("hr.asr.newItem")}
          </Button>
        )}
      </div>
      {nf && (
        <Section title={t("hr.asr.newItem")}>
          <form
            className="grid gap-2 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!save.isPending) save.mutate();
            }}
          >
            <div>
              <Label htmlFor="a-s">{t("hr.c.branch")}</Label>
              <select
                id="a-s"
                className={selectCls("mt-1 w-full")}
                value={nf.school}
                onChange={(e) => setNf({ ...nf, school: e.target.value })}
              >
                {mg.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="a-n">{t("hr.asr.itemName")}</Label>
              <Input
                id="a-n"
                className="mt-1"
                value={nf.name}
                onChange={(e) => setNf({ ...nf, name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="a-c">{t("hr.c.type")}</Label>
              <select
                id="a-c"
                className={selectCls("mt-1 w-full")}
                value={nf.category}
                onChange={(e) => setNf({ ...nf, category: e.target.value })}
              >
                {Object.entries(AS_CAT).map(([k, v]) => (
                  <option key={k} value={k}>
                    {lab(t, "hr.as.cat." + k, v)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="a-sr">{t("hr.asr.serial")}</Label>
              <Input
                id="a-sr"
                dir="ltr"
                className="mt-1"
                value={nf.serial}
                onChange={(e) => setNf({ ...nf, serial: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="a-no">{t("hr.c.notes")}</Label>
              <Input
                id="a-no"
                className="mt-1"
                value={nf.notes}
                onChange={(e) => setNf({ ...nf, notes: e.target.value })}
              />
            </div>
            <div className="flex gap-2">
              <Button size="sm" type="submit" disabled={save.isPending}>
                {t("hr.asr.saveItem")}
              </Button>
              <Button size="sm" type="button" variant="ghost" onClick={() => setNf(null)}>
                {t("hr.c.cancel")}
              </Button>
            </div>
          </form>
        </Section>
      )}
      {list.isLoading ? (
        <LoadingState />
      ) : list.error ? (
        <ErrorState message={arabicError(list.error)} onRetry={() => list.refetch()} />
      ) : (list.data ?? []).length === 0 ? (
        <EmptyState title={t("hr.asr.empty")} />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {list.data!.map((a) => (
            <li key={a.id}>
              <AssetCard a={a} onDone={inv} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AssetCard({ a, onDone }: { a: Asset; onDone: () => void }) {
  const t = useT();
  const err = (e: unknown) => toast.error(arabicError(e));
  const [mode, setMode] = useState<null | "hand" | "returned" | "transferred" | "lost" | "damaged">(
    null,
  );
  const [emp, setEmp] = useState("");
  const [cond, setCond] = useState("");
  const [note, setNote] = useState("");
  const people = useQuery({
    queryKey: ["hr-asset-people", a.school_id],
    enabled: a.can_manage && (mode === "hand" || mode === "transferred"),
    queryFn: () => rpc<Person[]>("hr_asset_people", { _school: a.school_id }),
  });
  const reset = () => {
    setMode(null);
    setEmp("");
    setCond("");
    setNote("");
  };
  const hand = useMutation({
    mutationFn: () => rpc("hr_asset_hand", { _asset: a.id, _emp: emp, _condition: cond }),
    onSuccess: () => {
      toast.success(t("hr.asr.handedToast"));
      reset();
      onDone();
    },
    onError: err,
  });
  const close = useMutation({
    mutationFn: () =>
      rpc("hr_asset_close", {
        _custody: a.open!.id,
        _outcome: mode,
        _condition: cond,
        _note: note,
        _to_emp: mode === "transferred" ? emp : null,
      }),
    onSuccess: () => {
      toast.success(t("hr.asr.closedToast"));
      reset();
      onDone();
    },
    onError: err,
  });
  const st = useMutation({
    mutationFn: (v: { s: string; r: string }) =>
      rpc("hr_asset_set_status", { _asset: a.id, _status: v.s, _reason: v.r }),
    onSuccess: () => {
      toast.success(t("hr.asr.statusToast"));
      onDone();
    },
    onError: err,
  });
  const o = a.open;
  return (
    <div
      className="rounded-xl border bg-card p-3 text-sm"
      role="region"
      aria-label={t("hr.asr.itemAria", { name: a.name })}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 font-semibold">{a.name}</span>
        <span className="rounded bg-muted px-1.5 text-xs">
          {lab(t, "hr.as.cat." + a.category, AS_CAT[a.category])}
        </span>
        <span className="rounded bg-secondary px-1.5 text-xs">
          {lab(t, "hr.as.st." + a.status, AS_STATUS[a.status])}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {a.school}
        {a.serial ? (
          <>
            {t("hr.asr.serialPrefix")}
            <bdi dir="ltr">{a.serial}</bdi>
          </>
        ) : (
          ""
        )}
        {a.notes ? ` · ${a.notes}` : ""}
      </p>
      {o && (
        <p className="mt-1 text-xs">
          {t("hr.asr.with")}
          <b>{o.employee}</b>
          {t("hr.asr.since")}
          {o.handed_at.slice(0, 10)} · {o.ack_at ? t("hr.asr.acked") : t("hr.asr.waitAck")}
          {t("hr.asr.condAtHand")}
          {o.condition_out}
        </p>
      )}
      {a.can_manage && !mode && (
        <div className="mt-2 flex flex-wrap gap-2">
          {a.status === "available" && (
            <Button size="sm" onClick={() => setMode("hand")}>
              {t("hr.asr.hand")}
            </Button>
          )}
          {o && (
            <>
              <Button size="sm" variant="outline" onClick={() => setMode("returned")}>
                {t("hr.asr.return")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMode("transferred")}>
                {t("hr.asr.transfer")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setMode("lost")}>
                {t("hr.asr.lost")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setMode("damaged")}>
                {t("hr.asr.damaged")}
              </Button>
            </>
          )}
          {(a.status === "lost" || a.status === "damaged" || a.status === "retired") && (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                const r = await askText(t("hr.asr.availableReason"));
                if (r) st.mutate({ s: "available", r });
              }}
            >
              {t("hr.asr.makeAvailable")}
            </Button>
          )}
          {a.status !== "assigned" && a.status !== "retired" && (
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                const r = await askText(t("hr.asr.retireReason"));
                if (r) st.mutate({ s: "retired", r });
              }}
            >
              {t("hr.asr.retire")}
            </Button>
          )}
        </div>
      )}
      {mode && (
        <form
          className="mt-2 grid gap-2 rounded-lg bg-secondary/40 p-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "hand") hand.mutate();
            else close.mutate();
          }}
        >
          <p className="text-xs font-semibold">
            {mode === "hand" ? t("hr.asr.handTitle") : lab(t, "hr.as.out." + mode, AS_OUT[mode])}
          </p>
          {(mode === "hand" || mode === "transferred") && (
            <select
              aria-label={t("hr.asr.receiverAria")}
              className={selectCls("w-full")}
              value={emp}
              onChange={(e) => setEmp(e.target.value)}
            >
              <option value="">{t("hr.c.pickEmployee")}</option>
              {(people.data ?? [])
                .filter((p) => p.id !== o?.employee_id)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.no})
                  </option>
                ))}
            </select>
          )}
          {mode !== "lost" && (
            <Input
              aria-label={t("hr.asr.condAria")}
              placeholder={mode === "hand" ? t("hr.asr.condOutPh") : t("hr.asr.condInPh")}
              value={cond}
              onChange={(e) => setCond(e.target.value)}
            />
          )}
          {mode !== "hand" && (
            <Input
              aria-label={t("hr.asr.noteAria")}
              placeholder={
                mode === "lost" || mode === "damaged" ? t("hr.asr.lossDescPh") : t("hr.asr.notePh")
              }
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
          {(mode === "lost" || mode === "damaged") && (
            <p className="text-xs text-muted-foreground">{t("hr.asr.noAutoDeduct")}</p>
          )}
          <div className="flex gap-2">
            <Button size="sm" type="submit" disabled={hand.isPending || close.isPending}>
              {t("hr.c.confirm")}
            </Button>
            <Button size="sm" type="button" variant="ghost" onClick={reset}>
              {t("hr.c.cancel")}
            </Button>
          </div>
        </form>
      )}
      {a.history.length > (o ? 1 : 0) && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            {t("hr.asr.history", { n: a.history.length })}
          </summary>
          <ul className="mt-1 space-y-1">
            {a.history.map((h) => (
              <li key={h.id}>
                {h.employee} · {h.handed_at.slice(0, 10)} →{" "}
                {h.closed_at
                  ? `${h.closed_at.slice(0, 10)} ${lab(t, "hr.as.out." + (h.outcome ?? ""), AS_OUT[h.outcome ?? ""] ?? "")}${h.condition_in ? ` (${h.condition_in})` : ""}${h.close_note ? ` — ${h.close_note}` : ""}`
                  : t("hr.asr.openEntry")}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
