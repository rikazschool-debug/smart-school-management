// «الخدمات المتصلة»: one card per existing provider link (Maqsam, WATI). Status comes from intServices (owner-only, no secrets);
// «إدارة التكامل» opens the same settings screens and server functions the calls/WhatsApp screens used before — nothing is re-created.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, MessageCircle, Phone, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ErrorState, LoadingState } from "@/components/states";
import { MqSettingsPanel } from "@/components/support/calls";
import { WaLinks } from "@/components/support/whatsapp";
import { intServices, watiTest } from "@/lib/integration-services.functions";
import { serviceState, type ServiceKey, type SvcState } from "@/lib/integration-services";
import { Badge, fmt } from "./shared";
import { FingerprintCard, FingerprintPanel, useFingerprint } from "./fingerprint";
import { CustomConnectionCards, NewConnection } from "./new-connection";
import { tr } from "@/i18n";
import { PaymentGatewayCards } from "./payment-gateway";
import { WafeqCard, WafeqWorkspace } from "./wafeq";
import { CpayCard, CpayWorkspace } from "./cpay";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;
const TONE: Record<SvcState, string> = {
  not_configured: "bg-muted text-muted-foreground",
  configured: "bg-warning/15 text-warning-foreground",
  verified: "bg-success/15 text-success",
  failing: "bg-destructive/15 text-destructive",
};

function states(s: Row): Record<"maqsam" | "wati", SvcState> {
  const m = s.maqsam ?? {},
    w = s.wati ?? {};
  return {
    maqsam: serviceState({
      configured: !!(m.has_creds || m.env_fallback) && !!m.linked,
      lastTestOk: m.last_test_ok,
      lastTestAt: m.last_test_at,
      configuredAt: m.creds_updated_at,
    }),
    wati: serviceState({
      configured: !!w.bound && !!w.keysSet,
      lastTestOk: w.last_test_ok,
      lastTestAt: w.last_test_at,
    }),
  };
}

export function useServices(orgId: string) {
  const fn = useServerFn(intServices);
  return useQuery({
    queryKey: ["int-services", orgId],
    queryFn: () => fn({ data: { orgId } }) as Promise<Row>,
  });
}

export function ServicesTab({
  orgId,
  svc,
  cp,
}: {
  orgId: string;
  svc?: ServiceKey | undefined;
  cp?: string | undefined;
}) {
  const navigate = useNavigate();
  const q = useServices(orgId);
  const fq = useFingerprint(orgId);
  const open = (k?: ServiceKey) =>
    navigate({
      to: "/app/integrations",
      search: k ? { tab: "services", svc: k } : { tab: "services" },
    });
  if (svc === "wafeq")
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => open()}>
          <ArrowRight className="size-4 rtl:rotate-0 ltr:rotate-180" /> {tr("w31.back")}
        </Button>
        <WafeqWorkspace orgId={orgId} />
      </div>
    );
  if (svc === "cpay")
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => open()}>
          <ArrowRight className="size-4 rtl:rotate-0 ltr:rotate-180" /> {tr("w31.back")}
        </Button>
        <CpayWorkspace
          orgId={orgId}
          tab={cp}
          onTab={(t) =>
            void navigate({
              to: "/app/integrations",
              search: { tab: "services", svc: "cpay", cp: t },
            })
          }
        />
      </div>
    );
  const providerState = q.isLoading ? (
    <LoadingState />
  ) : q.error || !q.data ? (
    <ErrorState message={tr("w31.loadError")} onRetry={() => void q.refetch()} />
  ) : null;
  const providers = providerState ? undefined : q.data;
  const st = providers && states(providers);
  const ready = (service: ServiceKey, method: string) => {
    if (service === "wafeq")
      return (
        <WafeqWorkspace orgId={orgId} initialMethod={method === "oauth" ? "oauth" : "api_key"} />
      );
    if (service === "cpay") return <CpayWorkspace orgId={orgId} />;
    if (service === "fingerprint")
      return (
        <FingerprintPanel
          key={method}
          org={orgId}
          initialMethod={method === "direct_push" ? "legacy_push" : "adms_bridge"}
        />
      );
    if (!providers || !st) return providerState;
    return (
      <div className="space-y-4">
        <ServiceCard k={service} s={providers} state={st[service]} />
        {service === "maqsam" ? (
          <MqSettingsPanel orgId={orgId} />
        ) : (
          <WatiPanel orgId={orgId} s={providers.wati} />
        )}
      </div>
    );
  };
  if (svc)
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => open()}>
          <ArrowRight className="size-4 rtl:rotate-0 ltr:rotate-180" /> {tr("w31.back")}
        </Button>
        {svc === "fingerprint" ? (
          <>
            <FingerprintCard st={fq.data} />
            <FingerprintPanel org={orgId} />
          </>
        ) : !providers || !st ? (
          providerState
        ) : (
          <>
            <ServiceCard k={svc} s={providers} state={st[svc]} />
            {svc === "maqsam" ? (
              <MqSettingsPanel orgId={orgId} />
            ) : (
              <WatiPanel orgId={orgId} s={providers.wati} />
            )}
          </>
        )}
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <NewConnection orgId={orgId} renderReady={ready} />
      </div>
      <p className="text-sm text-muted-foreground">
        {tr("w31.intro")} {tr("w31.yearNote")}
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {!providers || !st
          ? providerState
          : (["maqsam", "wati"] as const).map((k) => (
              <ServiceCard key={k} k={k} s={providers} state={st[k]} onManage={() => open(k)} />
            ))}
        <FingerprintCard st={fq.data} onManage={() => open("fingerprint")} />
        <WafeqCard orgId={orgId} onManage={() => open("wafeq")} />
        <CpayCard orgId={orgId} onManage={() => open("cpay")} />
        <CustomConnectionCards orgId={orgId} />
        <PaymentGatewayCards orgId={orgId} />
      </div>
    </div>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word font-medium">{children}</dd>
    </div>
  );
}

function ServiceCard({
  k,
  s,
  state,
  onManage,
}: {
  k: ServiceKey;
  s: Row;
  state: SvcState;
  onManage?: () => void;
}) {
  const d = (k === "maqsam" ? s.maqsam : s.wati) ?? {};
  const Icon: LucideIcon = k === "maqsam" ? Phone : MessageCircle;
  const lastErr =
    k === "maqsam"
      ? (d.last_test_ok === false ? d.last_test_error : null) ||
        (d.last_sync_ok === false ? d.last_sync_error : null)
      : (d.last_test_ok === false ? d.last_test_error : null) || d.last_event_error;
  const configured = state !== "not_configured";
  return (
    <section
      aria-label={tr(`w31.${k}`)}
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 text-sm"
    >
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
        <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-base font-bold">{tr(`w31.${k}`)}</h3>
          <p className="text-xs text-muted-foreground">{tr(`w31.${k}.d`)}</p>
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
      {state === "configured" && (
        <p className="rounded-lg bg-warning/10 p-2 text-xs text-warning-foreground">
          {tr("w31.unverified")}
        </p>
      )}
      {k === "wati" && !d.bound && (
        <p className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">
          {tr("w31.notBound")}
        </p>
      )}
      {k === "maqsam" && d.env_fallback && !d.has_creds && (
        <p className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">
          {tr("w31.envFallback")}
        </p>
      )}
      <dl className="space-y-1.5">
        <Line label={tr("w31.lastTest")}>
          {d.last_test_at ? (
            <>
              {fmt(d.last_test_at)} — {d.last_test_ok ? tr("w31.ok") : tr("w31.fail")}
            </>
          ) : (
            tr("w31.never")
          )}
        </Line>
        <Line label={tr("w31.lastError")}>
          <span className={lastErr ? "text-destructive" : ""}>
            {lastErr ? String(lastErr).slice(0, 160) : tr("w31.none")}
          </span>
        </Line>
        {k === "maqsam" ? (
          <>
            <Line label={tr("w31.lastSync")}>
              {d.last_sync_at ? fmt(d.last_sync_at) : tr("w31.never")}
            </Line>
            <Line label={tr("w31.calls")}>{d.calls ?? 0}</Line>
          </>
        ) : d.bound ? (
          <>
            <Line label={tr("w31.lastEvent")}>
              {d.last_event_at ? fmt(d.last_event_at) : tr("w31.never")}
            </Line>
            <Line label={tr("w31.messages")}>{d.messages ?? 0}</Line>
          </>
        ) : null}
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

function WatiPanel({ orgId, s }: { orgId: string; s: Row }) {
  const qc = useQueryClient();
  const test = useServerFn(watiTest);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const r = await test({ data: { orgId } });
      setResult(r.ok ? { ok: true, text: tr("w31.testOkWati") } : { ok: false, text: r.error });
    } catch (e) {
      setResult({
        ok: false,
        text: e instanceof Error ? e.message : tr("w31.fail"),
      });
    } finally {
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ["int-services", orgId] });
    }
  };
  if (!s.bound) return null;
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border bg-card p-4 text-sm">
        <dl className="space-y-1.5">
          <Line label={tr("w31.keys")}>
            {s.keysSet ? tr("w31.keysSaved") : tr("w31.keysMissing")}
          </Line>
          <Line label={tr("w31.host")}>
            <span dir="ltr">{s.host ?? "—"}</span>
          </Line>
          <Line label={tr("w31.channel")}>
            {s.channelSet ? tr("w31.saved") : tr("w31.missing")}
          </Line>
          <Line label={tr("w31.hook")}>
            {s.webhookSecretSet ? tr("w31.saved") : tr("w31.missing")}
          </Line>
          <Line label={tr("w31.inbox")}>{s.inboxEnabled ? tr("w31.on") : tr("w31.off")}</Line>
        </dl>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void run()}>
            {busy ? tr("w31.testing") : tr("w31.test")}
          </Button>
          {result && <Badge cls={result.ok ? TONE.verified : TONE.failing}>{result.text}</Badge>}
        </div>
        <p className="text-xs text-muted-foreground">
          {tr("w31.keyNote")} {tr("w31.hookNote")}
        </p>
      </section>
      <WaLinks />
    </div>
  );
}
