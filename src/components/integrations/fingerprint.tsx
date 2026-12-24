// «أجهزة البصمة» as a connected service: the link between fingerprint devices and Rikaz is managed here,
// in the same source the HR attendance screen used before — the adms_* / hr_att_* RPCs and the platform keys.
// Attendance records, sheets and reports stay in «الموارد البشرية ← الحضور»; this screen only manages the link.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ExternalLink, Fingerprint, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState, LoadingState } from "@/components/states";
import { arabicError } from "@/lib/session";
import { tr, useT } from "@/i18n";
import { fingerprintStatus } from "@/lib/fingerprint.functions";
import {
  EMPTY_FP,
  FP_METHODS,
  fpState,
  type FpMethod,
  type FpStatus,
} from "@/lib/fingerprint-status";
import { selectCls } from "@/components/ui/native-select";
import { AdmsBridge } from "./fingerprint-bridge";
import { DeviceCard, type Device } from "@/components/hr/att-devices";
import { rpc } from "@/components/hr/shared";
import { Badge, fmt } from "./shared";

const TONE = {
  not_configured: "bg-muted text-muted-foreground",
  configured: "bg-warning/15 text-warning-foreground",
  verified: "bg-success/15 text-success",
  failing: "bg-destructive/15 text-destructive",
};
const BRIDGE_RECEIVER = "/api/integrations/adms/v1/events";
const LEGACY_RECEIVER = "/api/public/hr/attendance";

export function useFingerprint(orgId: string) {
  const fn = useServerFn(fingerprintStatus);
  return useQuery({
    queryKey: ["fingerprint-status", orgId],
    queryFn: () => fn({ data: { orgId } }) as Promise<FpStatus>,
  });
}

export const fingerprintState = (s: FpStatus | undefined) => fpState(s ?? EMPTY_FP);

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word font-medium">{children}</dd>
    </div>
  );
}

/** The card shown in the «الخدمات المتصلة» grid. */
export function FingerprintCard({
  st,
  onManage,
}: {
  st: FpStatus | undefined;
  onManage?: () => void;
}) {
  const s = st ?? EMPTY_FP;
  const state = fpState(s);
  const configured = state !== "not_configured";
  return (
    <section
      aria-label={tr("w35.fp")}
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
          <Fingerprint className="size-5" />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold">{tr("w35.fp")}</h3>
          <p className="text-xs text-muted-foreground">{tr("w35.fp.d")}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Badge
          cls={configured ? TONE.configured.replace("warning", "primary") : TONE.not_configured}
        >
          {configured ? tr("w31.st.configured") : tr("w31.st.not_configured")}
        </Badge>
        {configured && (
          <Badge cls={TONE[state === "configured" ? "not_configured" : state]}>
            {state === "verified"
              ? tr("w31.st.verified")
              : state === "failing"
                ? tr("w31.st.failing")
                : tr("w31.unverified").split(" — ")[0]}
          </Badge>
        )}
      </div>
      <dl className="space-y-1.5">
        <Line label={tr("w35.method")}>
          {s.bound ? tr("w35.m.adms") : s.registry_key_set ? tr("w35.m.adms") : tr("w35.m.legacy")}
        </Line>
        <Line label={tr("w35.lastSync")}>
          {s.last_sync_at ? fmt(s.last_sync_at) : tr("w31.never")}
        </Line>
        <Line label={tr("w35.lastEvent")}>
          {s.last_event_at
            ? fmt(s.last_event_at)
            : s.legacy_last_received
              ? fmt(s.legacy_last_received)
              : tr("w31.never")}
        </Line>
        <Line label={tr("w35.lastError")}>
          <span className={s.last_error ? "text-destructive" : ""}>
            {s.last_error ?? tr("w35.none")}
          </span>
        </Line>
      </dl>
      {onManage && (
        <div className="mt-auto pt-1">
          <Button size="sm" onClick={onManage}>
            {tr("w31.manage")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** The management panel: link method, link status, then the tools of the selected method. */
export function FingerprintPanel({
  org,
  initialMethod = "adms_bridge",
}: {
  org: string;
  initialMethod?: FpMethod;
}) {
  const t = useT();
  const [method, setMethod] = useState<FpMethod>(initialMethod);
  const q = useFingerprint(org);
  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data)
    return <ErrorState message={tr("w35.loadError")} onRetry={() => void q.refetch()} />;
  const s = q.data;
  if (!s.authorized)
    return (
      <p className="rounded-xl border bg-card p-3 text-sm text-muted-foreground">
        {s.installed ? t("w35.forbidden") : t("w35.notInstalled")}
      </p>
    );
  return (
    <div className="space-y-4">
      <section className="rounded-xl border bg-card p-4 text-sm">
        <h3 className="text-sm font-bold">{t("w35.method")}</h3>
        <p className="mt-1 text-xs text-muted-foreground">{t("w35.method.d")}</p>
        <div
          role="tablist"
          aria-label={t("w35.method")}
          className="mt-3 flex flex-wrap gap-2 border-b border-border pb-3"
        >
          {FP_METHODS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={method === k}
              onClick={() => setMethod(k)}
              className={
                method === k
                  ? "min-h-10 flex-1 rounded-lg border border-primary bg-primary/10 px-3 py-2 text-sm font-semibold text-primary sm:flex-none"
                  : "min-h-10 flex-1 rounded-lg border px-3 py-2 text-sm sm:flex-none"
              }
            >
              {t(k === "adms_bridge" ? "w35.m.adms" : "w35.m.legacy")}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {t(method === "adms_bridge" ? "w35.m.adms.d" : "w35.m.legacy.d")}
        </p>
      </section>
      <StatusCard s={s} method={method} />
      {method === "adms_bridge" ? <AdmsBridge org={org} /> : <LegacyDevices org={org} />}
    </div>
  );
}

function StatusCard({ s, method }: { s: FpStatus; method: FpMethod }) {
  const t = useT();
  const yes = (v: boolean) => (
    <span className={v ? "text-success" : "text-destructive"}>
      {v ? t("w35.on") : t("w35.off")}
    </span>
  );
  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <h3 className="text-sm font-bold">{t("w35.status")}</h3>
      <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">
        <Line label={t("w35.registry")}>
          {s.registry_key_set ? t("w35.saved") : t("w35.missing")}
        </Line>
        <Line label={t("w35.host")}>
          <span dir="ltr">{s.bridge_host ?? "—"}</span>
        </Line>
        <Line label={t("w35.ingest")}>{s.ingest_keys_active}</Line>
        <Line label={t("w35.intake")}>{yes(s.intake_enabled)}</Line>
        <Line label={t("w35.processing")}>{yes(s.processing_enabled)}</Line>
        <Line label={t("w35.sites")}>{s.sites}</Line>
        <Line label={t("w35.devices")}>
          {s.devices_active} / {s.devices}
        </Line>
        <Line label={t("w35.legacyTitle")}>
          {s.legacy_active} / {s.legacy_devices}
        </Line>
        <Line label={t("w35.lastSync")}>
          {s.last_sync_at ? fmt(s.last_sync_at) : tr("w31.never")}
        </Line>
        <Line label={t("w35.lastEvent")}>
          {s.last_event_at ? fmt(s.last_event_at) : tr("w31.never")}
        </Line>
        <Line label={t("w35.recv")}>
          <code dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
            {method === "adms_bridge" ? BRIDGE_RECEIVER : LEGACY_RECEIVER}
          </code>
        </Line>
        <Line label={t("w35.lastError")}>
          <span className={s.last_error ? "text-destructive" : ""}>
            {s.last_error ?? t("w35.none")}
          </span>
        </Line>
      </dl>
      {method === "adms_bridge" && s.bridge_host && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.open(`https://${s.bridge_host}`, "_blank", "noopener,noreferrer")}
          >
            <ExternalLink className="size-4" />
            {t("w35.open")}
          </Button>
          <p className="text-xs text-muted-foreground">{t("w35.openNote")}</p>
        </div>
      )}
    </section>
  );
}

/** Direct-push devices: each device signs its own punches with its key and posts them to the receiver address. */
function LegacyDevices({ org }: { org: string }) {
  const t = useT();
  const qc = useQueryClient();
  const setup = useQuery({
    queryKey: ["hr-att-setup", org],
    queryFn: () =>
      rpc<{
        can_edit: boolean;
        schools: { id: string; name: string }[];
        devices: Device[];
      }>("hr_att_setup", { _org: org }),
  });
  const inv = () => qc.invalidateQueries({ queryKey: ["hr-att-setup", org] });
  const err = (e: unknown) => toast.error(arabicError(e));
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [secret, setSecret] = useState<{ id: string; secret: string } | null>(null);
  const add = useMutation({
    mutationFn: () =>
      rpc<{ id: string; secret: string }>("hr_att_device_save", {
        _org: org,
        _school: school || null,
        _name: name,
      }),
    onSuccess: (r) => {
      setSecret(r);
      setName("");
      inv();
    },
    onError: err,
  });
  const toggle = useMutation({
    mutationFn: (a: { id: string; on: boolean }) =>
      rpc("hr_att_device_toggle", { _id: a.id, _active: a.on }),
    onSuccess: inv,
    onError: err,
  });
  if (setup.isLoading) return <LoadingState />;
  if (setup.error)
    return <ErrorState message={arabicError(setup.error)} onRetry={() => void setup.refetch()} />;
  const d = setup.data!;
  return (
    <section className="rounded-xl border bg-card p-4 text-sm">
      <h3 className="text-sm font-bold">{t("w35.legacyTitle")}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("w35.legacyLast")}{" "}
        {d.devices
          .map((x) => x.last_received_at)
          .filter(Boolean)
          .sort()
          .reverse()[0]
          ? fmt(
              d.devices
                .map((x) => x.last_received_at)
                .filter(Boolean)
                .sort()
                .reverse()[0]!,
            )
          : t("w31.never")}
      </p>
      {d.can_edit && (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim() && !add.isPending) add.mutate();
          }}
        >
          <Input
            aria-label={t("hr.atb.deviceNameAria")}
            placeholder={t("hr.atb.deviceNamePh")}
            className="w-full sm:w-56"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            aria-label={t("hr.atb.deviceSchoolAria")}
            className={selectCls("w-full sm:w-44")}
            value={school}
            onChange={(e) => setSchool(e.target.value)}
          >
            <option value="">{t("hr.atb.deviceSchoolOpt")}</option>
            {d.schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <Button size="sm" type="submit" disabled={add.isPending}>
            <Plus className="size-4" />
            {t("hr.atb.addDevice")}
          </Button>
        </form>
      )}
      {secret && (
        <div className="mt-2 rounded-lg border border-warning bg-warning/10 p-2 text-xs">
          <p>{t("hr.atb.secretNote")}</p>
          <p dir="ltr" className="break-all font-mono">
            DEVICE_ID={secret.id}
            <br />
            DEVICE_SECRET={secret.secret}
          </p>
          <p>{t("hr.atb.secretInstr")}</p>
          <p className="mt-1 text-muted-foreground">{t("w35.keyNote")}</p>
          <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>
            {t("hr.c.done")}
          </Button>
        </div>
      )}
      {d.devices.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">{t("w35.legacyEmpty")}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {d.devices.map((x) => (
            <DeviceCard
              key={x.id}
              org={org}
              d={x}
              schools={d.schools}
              onToggle={() => toggle.mutate({ id: x.id, on: !x.is_active })}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The «إدارة التكامل» entry used by the HR attendance screen: same panel, same source, opened from HR. */
export function FingerprintManageLink({ org }: { org: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t("w35.hrLinkNote")}</p>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Fingerprint className="size-4" />
        {t("w35.hrLink")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85vh] max-w-4xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("w35.fp")}</DialogTitle>
            <DialogDescription>{t("w35.fp.d")}</DialogDescription>
          </DialogHeader>
          {open && <FingerprintPanel org={org} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
