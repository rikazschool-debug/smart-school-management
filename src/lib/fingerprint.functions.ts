import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { hostOnly, safeError } from "./integration-services";
import { EMPTY_FP, type FpStatus } from "./fingerprint-status";

/**
 * Fingerprint-device link status for the «الخدمات المتصلة» card and panel.
 * Same source as the bridge screen: the adms_* RPCs (gated by the HR attendance settings permission) plus the
 * presence of the platform keys. Only presence, counts, timestamps and the bridge host are returned —
 * no key id, no secret, no registry path.
 */
export const fingerprintStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ orgId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const org = data.orgId;
    const ov = await context.supabase.rpc("adms_overview" as never, { _org: org } as never);
    if (ov.error) {
      // A missing function means the bridge schema is not installed; anything else means the caller may not manage it.
      return {
        ...EMPTY_FP,
        installed: ov.error.code !== "PGRST202",
        authorized: false,
      } satisfies FpStatus;
    }
    const b = (ov.data ?? {}) as Record<string, unknown>;
    const list = (k: string) => (Array.isArray(b[k]) ? (b[k] as unknown[]) : []);
    const sites = list("sites").filter((s) => (s as { removed?: boolean }).removed !== true);
    const devices = list("devices").filter((d) => (d as { removed?: boolean }).removed !== true);
    const [ev, legacy] = await Promise.all([
      context.supabase.rpc(
        "adms_events_list" as never,
        { _org: org, _device: null, _offset: 0, _limit: 1 } as never,
      ),
      context.supabase.rpc("hr_att_setup" as never, { _org: org } as never),
    ]);
    const evRows = (ev.data ?? {}) as {
      rows?: { received_at?: string }[];
      total?: number;
    };
    const lastEvent = (evRows.rows ?? [])[0]?.received_at ?? null;
    const devs =
      (
        (legacy.data ?? {}) as {
          devices?: { is_active?: boolean; last_received_at?: string | null }[];
        }
      ).devices ?? [];
    const { parseKeys, RegistryKey, IngestKey } = await import("./adms/contract");
    const reg = parseKeys(process.env["ADMS_REGISTRY_KEYS"], RegistryKey).find(
      (k) => k.rikaz_org_id.toLowerCase() === org.toLowerCase(),
    );
    const ingest = parseKeys(process.env["ADMS_INGEST_KEYS"], IngestKey).filter(
      (k) => k.rikaz_org_id.toLowerCase() === org.toLowerCase() && k.enabled,
    );
    const lastErr = typeof b["last_error"] === "string" ? safeError(b["last_error"]) : null;
    return {
      installed: true,
      authorized: true,
      bound: b["bound"] === true,
      bridge_org_id: typeof b["bridge_org_id"] === "string" ? b["bridge_org_id"] : null,
      bridge_host: reg ? hostOnly(reg.base_url) : null,
      registry_key_set: !!reg,
      ingest_keys_active: ingest.length,
      intake_enabled: process.env["ADMS_EVENTS_INTAKE"] === "enabled",
      processing_enabled: b["processing_enabled"] === true,
      last_sync_at: typeof b["last_sync_at"] === "string" ? b["last_sync_at"] : null,
      last_sync_items: typeof b["last_sync_items"] === "number" ? b["last_sync_items"] : null,
      cursor: typeof b["cursor"] === "number" ? b["cursor"] : null,
      last_error: lastErr,
      last_error_at: typeof b["last_error_at"] === "string" ? b["last_error_at"] : null,
      sites: sites.length,
      devices: devices.length,
      devices_active: devices.filter((d) => (d as { active?: boolean }).active === true).length,
      last_event_at: lastEvent,
      events: typeof evRows.total === "number" ? evRows.total : 0,
      states: (b["states"] ?? {}) as Record<string, number>,
      legacy_devices: devs.length,
      legacy_active: devs.filter((d) => d.is_active === true).length,
      legacy_last_received:
        devs
          .map((d) => d.last_received_at)
          .filter(Boolean)
          .sort()
          .reverse()[0] ?? null,
    } satisfies FpStatus;
  });
