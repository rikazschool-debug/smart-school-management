// Client-safe shape of the fingerprint-devices link, shown on the «الخدمات المتصلة» card and its panel.
// The values are produced by fingerprintStatus (server); a key value never reaches this module.
import { type SvcState } from "./integration-services";

/** How Rikaz receives punches from fingerprint devices. Both are supported today; the bridge is the primary one. */
export const FP_METHODS = ["adms_bridge", "legacy_push"] as const;
export type FpMethod = (typeof FP_METHODS)[number];

export type FpStatus = {
  /** The adms_* functions are missing in this environment, so the bridge method cannot be used at all. */
  installed: boolean;
  /** The signed-in user may manage the link — the same server check the bridge screen uses. */
  authorized: boolean;
  /** A bridge organisation is linked to this group. */
  bound: boolean;
  bridge_org_id: string | null;
  /** Host of the bridge registry address only; the path, the key id and the secret are never sent. */
  bridge_host: string | null;
  registry_key_set: boolean;
  /** Enabled ingest keys bound to this group (count only). */
  ingest_keys_active: number;
  intake_enabled: boolean;
  processing_enabled: boolean;
  last_sync_at: string | null;
  last_sync_items: number | null;
  cursor: number | null;
  last_error: string | null;
  last_error_at: string | null;
  sites: number;
  devices: number;
  devices_active: number;
  last_event_at: string | null;
  events: number;
  states: Record<string, number>;
  legacy_devices: number;
  legacy_active: number;
  legacy_last_received: string | null;
};

export const EMPTY_FP: FpStatus = {
  installed: true,
  authorized: false,
  bound: false,
  bridge_org_id: null,
  bridge_host: null,
  registry_key_set: false,
  ingest_keys_active: 0,
  intake_enabled: false,
  processing_enabled: false,
  last_sync_at: null,
  last_sync_items: null,
  cursor: null,
  last_error: null,
  last_error_at: null,
  sites: 0,
  devices: 0,
  devices_active: 0,
  last_event_at: null,
  events: 0,
  states: {},
  legacy_devices: 0,
  legacy_active: 0,
  legacy_last_received: null,
};

/** A saved registry key alone is «configured»; a completed sync is «verified»; an error newer than the last
 *  successful sync is «failing». Nothing is claimed about delivery from the presence of a key. */
export function fpState(
  s: Pick<FpStatus, "registry_key_set" | "last_sync_at" | "last_error_at">,
): SvcState {
  if (!s.registry_key_set) return "not_configured";
  if (
    s.last_error_at &&
    (!s.last_sync_at || Date.parse(s.last_error_at) >= Date.parse(s.last_sync_at))
  )
    return "failing";
  if (s.last_sync_at) return "verified";
  return "configured";
}
