import type { ConnectionAdapter, ConnectionRuntime, ConnectionTestResult, FetchResult, VerifiedNotification } from "./types";
import { BankAdapterError } from "./types";

/** Phase-nine preparation only. No guessed endpoints, XML schema, signing envelope or bank identity rules. */
export const SNB_REQUIRED_EVIDENCE = [
  "current_bank_specification", "enabled_services_accounts", "approved_endpoints",
  "signing_bytes_padding_vector", "inbound_identity_replay_ack", "cross_source_identity",
  "trusted_statement_coverage", "bank_uat_acceptance", "owner_activation_approval",
  "full_cloud_restore", "pitr_decision", "vps_tls_identity",
] as const;
export type SnbEvidence = typeof SNB_REQUIRED_EVIDENCE[number];

/** Planning assessment, not authorization: it can never open the database readiness gate. */
export function assessSnbActivation(evidence: Readonly<Partial<Record<SnbEvidence, boolean>>>) {
  return { activationEnabled: false as const, missing: SNB_REQUIRED_EVIDENCE.filter((key) => evidence[key] !== true) };
}

/** Independent SNB adapter remains closed until the official service contracts can be implemented. */
export class SnbBankAdapter implements ConnectionAdapter {
  readonly bank = "SNB";
  readonly kind = "api" as const;
  readonly notificationFormats = [] as const;
  async testConnection(runtime: ConnectionRuntime): Promise<ConnectionTestResult> {
    if (runtime.environment !== "test") return { ok: false, code: "environment_refused", detail: "SNB production activation is not authorized" };
    if (runtime.bankCode !== this.bank || runtime.kind !== this.kind) return { ok: false, code: "unsupported", detail: "SNB requires its own API connection" };
    return { ok: false, code: "adapter_pending", detail: "SNB official specification, service contracts and UAT acceptance are required" };
  }
  async fetchTransactions(): Promise<FetchResult> {
    throw new BankAdapterError("not_configured", false, "SNB service contracts are not approved");
  }
  async verifyNotification(): Promise<VerifiedNotification> {
    throw new BankAdapterError("not_configured", false, "SNB inbound identity and ACK contracts are not approved");
  }
}