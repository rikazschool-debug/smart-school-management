import { integrationOrigins } from "../integration-origins";
import { isProductionPaymentBackend } from "../connection-test-policy";

export type BankEnvironment = "test" | "production";
/** Server-only operational approval. A browser checkbox cannot authorize network or ingestion. */
export function bankTransportApproved(environment: BankEnvironment, env = process.env): boolean {
  // Existing test callers retain their database/server environment fences and UAT approval.
  if (environment === "test")
    return (
      env["BANK_ENVIRONMENT"] !== "production" && !isProductionPaymentBackend(env["SUPABASE_URL"])
    );
  return (
    isProductionPaymentBackend(env["SUPABASE_URL"]) &&
    env["BANK_ENVIRONMENT"] === "production" &&
    env["RIKAZ_BANK_PRODUCTION_TRANSPORT_APPROVED"] === "1"
  );
}

export function bankNotificationOrigin(environment: BankEnvironment): string {
  return environment === "production" ? integrationOrigins.bank : integrationOrigins.bankTest;
}
