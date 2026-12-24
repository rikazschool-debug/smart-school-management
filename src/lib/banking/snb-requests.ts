import { hasC0Control } from "@/lib/text-controls";
import { BankAdapterError } from "./types";
import type { SnbStatementService } from "./snb-services";

const invalid = (): never => {
  throw new BankAdapterError("invalid_payload", false);
};
function field(s: string, max: number) {
  if (!s || s.length > max || hasC0Control(s)) return invalid();
  return s;
}
function isoDay(s: string) {
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    Number.isNaN(Date.parse(`${s}T00:00:00Z`)) ||
    new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) !== s
  )
    return invalid();
  return s;
}
export interface SnbRequestFields {
  corporateId: string;
  reference: string;
  account: string;
  from?: string;
  to?: string;
  identifier?: string;
}
export interface UnsignedSnbRequest {
  root: string;
  value: Record<string, unknown>;
  compact: string;
}
/** ISD pp59/61: dates for MT940 are GENERATION dates, never silently shifted by a day. */
export function snbStatementRequest(
  service: SnbStatementService,
  f: SnbRequestFields,
): UnsignedSnbRequest {
  if (!/^\d{14}$/.test(f.account)) return invalid();
  const body: Record<string, string> = { AccountNumber: f.account };
  if (service === "MT940" && (!f.from || !f.to || !f.identifier)) return invalid();
  if (f.from) body["FromDate"] = isoDay(f.from);
  if (f.to) body["ToDate"] = isoDay(f.to);
  if (f.from && f.to && f.from > f.to) return invalid();
  if (service === "MT940" && f.identifier) body["Identifier"] = field(f.identifier, 20);
  const root = `${service}StatementRq`;
  const value = {
    [`${root}Header`]: {
      CorporateID: field(f.corporateId, 14),
      CorpReferenceNumber: field(f.reference, 36),
    },
    [`${root}Body`]: body,
  };
  return { root, value, compact: JSON.stringify(value) };
}

/** ISD p241: caller explicitly selects signed bytes; exact selected compact text is embedded unchanged. */
export async function signSnbRequest(
  request: UnsignedSnbRequest,
  select: "root-value" | "root-member",
  sign: (bytes: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer>>,
) {
  const member = `${JSON.stringify(request.root)}:${request.compact}`;
  const selected = select === "root-value" ? request.compact : member;
  const signedBytes = new TextEncoder().encode(selected);
  const signature = await sign(signedBytes);
  if (!signature.length) return invalid();
  const base64 = btoa(Array.from(signature, (b) => String.fromCharCode(b)).join(""));
  const wire = `{${member},"Signature":{"SignatureValue":${JSON.stringify(base64)}}}`;
  return { bytes: new TextEncoder().encode(wire), signedBytes };
}

/** p251: no OAuth inference; credentials are server-only arguments, never URL/config values. */
export function snbHttpHeaders(clientId: string, clientSecret: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "x-ibm-client-id": field(clientId, 512),
    "x-ibm-client-secret": field(clientSecret, 512),
  };
}

/** pp238–240: overloaded 522/115 is NOT sufficient evidence for automatic retry. */
export function snbHttpError(status: number, code?: string): BankAdapterError {
  if (
    status === 401 ||
    status === 403 ||
    (status === 412 && ["100", "101", "105"].includes(code ?? ""))
  )
    return new BankAdapterError("auth_failed", false);
  if (status === 429) return new BankAdapterError("rate_limited", true);
  if (status === 422) return new BankAdapterError("invalid_payload", false);
  if (status === 555 && code === "888") return new BankAdapterError("unavailable", true);
  return new BankAdapterError("unsupported", false);
}
