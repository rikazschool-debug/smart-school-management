import type {
  ConnectionAdapter,
  ConnectionRuntime,
  ConnectionTestResult,
  FetchResult,
  VerifiedNotification,
  NotificationInput,
  FetchWindow,
} from "./types";
import { BankAdapterError } from "./types";
import { validateTxn } from "./normalize";
import { parseSnbXml, snbAckXml } from "./snb-xml";

/** Injectable offline contract only. No live registry entry receives a protocol or transport. */
export interface IsolatedSnbProtocol {
  mode: "isolated";
  verify(raw: string, input: NotificationInput): Promise<boolean>;
  decode(tree: Record<string, unknown>): VerifiedNotification;
  ackHeader: Record<string, string>;
  fetch(window: FetchWindow): Promise<FetchResult>;
  test(): Promise<boolean>;
}

/** Evidence gates, not a client-side activation switch. */
export const SNB_REQUIRED_EVIDENCE = [
  "current_bank_specification",
  "enabled_services_accounts",
  "approved_endpoints",
  "signing_bytes_padding_vector",
  "inbound_identity_replay_ack",
  "cross_source_identity",
  "trusted_statement_coverage",
  "bank_uat_acceptance",
  "owner_activation_approval",
  "full_cloud_restore",
  "pitr_decision",
  "vps_tls_identity",
] as const;
export type SnbEvidence = (typeof SNB_REQUIRED_EVIDENCE)[number];

/** Planning assessment, not authorization: it can never open the database readiness gate. */
export function assessSnbActivation(evidence: Readonly<Partial<Record<SnbEvidence, boolean>>>) {
  return {
    activationEnabled: false as const,
    missing: SNB_REQUIRED_EVIDENCE.filter((key) => evidence[key] !== true),
  };
}

/** Independent SNB adapter remains closed until the official service contracts can be implemented. */
export class SnbBankAdapter implements ConnectionAdapter {
  readonly bank: "SNB" | "MOCK";
  readonly kind = "api" as const;
  constructor(
    private readonly protocol?: IsolatedSnbProtocol,
    bank: "SNB" | "MOCK" = "SNB",
  ) {
    this.bank = bank;
  }
  get notificationFormats() {
    return this.protocol?.mode === "isolated" ? (["xml"] as const) : ([] as const);
  }
  async testConnection(runtime: ConnectionRuntime): Promise<ConnectionTestResult> {
    if (runtime.environment !== "test")
      return {
        ok: false,
        code: "environment_refused",
        detail: "SNB production activation is not authorized",
      };
    if (runtime.bankCode !== this.bank || runtime.kind !== this.kind)
      return {
        ok: false,
        code: "unsupported",
        detail: "SNB requires its own API connection",
      };
    if (this.protocol?.mode === "isolated")
      return {
        ok: await this.protocol.test(),
        code: "isolated_test",
        detail: "Offline protocol test only; not bank UAT",
      };
    return {
      ok: false,
      code: "adapter_pending",
      detail: "SNB official specification, service contracts and UAT acceptance are required",
    };
  }
  async fetchTransactions(window: FetchWindow, runtime?: ConnectionRuntime): Promise<FetchResult> {
    if (
      runtime &&
      (runtime.environment !== "test" || runtime.bankCode !== "SNB" || runtime.kind !== "api")
    )
      throw new BankAdapterError("not_configured", false);
    if (this.protocol?.mode === "isolated") {
      if (window.signal?.aborted) throw new BankAdapterError("unavailable", true);
      const page = await this.protocol.fetch(window);
      if (page.txns.length > 500) throw new BankAdapterError("invalid_payload", false);
      return { ...page, txns: page.txns.map(validateTxn) };
    }
    throw new BankAdapterError("not_configured", false, "SNB service contracts are not approved");
  }
  async verifyNotification(input: NotificationInput): Promise<VerifiedNotification> {
    if (this.protocol?.mode === "isolated") {
      const tree = parseSnbXml(input.raw);
      if (!(await this.protocol.verify(input.raw, input)))
        throw new BankAdapterError("auth_failed", false);
      const result = this.protocol.decode(tree);
      if (
        !result.deliveryId ||
        result.deliveryId.length > 128 ||
        !result.txns.length ||
        result.txns.length > 500
      )
        throw new BankAdapterError("invalid_payload", false);
      return { ...result, txns: result.txns.map(validateTxn) };
    }
    throw new BankAdapterError(
      "not_configured",
      false,
      "SNB inbound identity and ACK contracts are not approved",
    );
  }
  notificationAck(verified: VerifiedNotification): Response {
    if (!this.protocol) throw new BankAdapterError("not_configured", false);
    return new Response(
      snbAckXml(
        verified.ackSequence ?? verified.deliveryId,
        this.protocol.ackHeader,
        "0000",
        "Accepted",
      ),
      {
        status: 200,
        headers: {
          "Content-Type": "application/xml",
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
