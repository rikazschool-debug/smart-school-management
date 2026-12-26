import { integrationOrigins } from "../integration-origins";
import { requireWafeqTestDemo } from "./environment";
import { REFERENCE_PATHS } from "./index";
import { readApprovalIsCurrent, type ReadApprovalDuration } from "./read-approval-duration";

export interface ReadApproval {
  id?: string;
  connection: string;
  revision: number;
  organization: string;
  resources: string[];
  expiresAt: string | null;
  duration?: ReadApprovalDuration | "fixed";
  origin: string;
}
export interface ReadContext {
  connection: string;
  revision: number;
  organization: string;
  environment: unknown;
  status: unknown;
}
/** Only call with the service-only database result, never browser input. */
export function requireDatabaseReadApproval(
  context: ReadContext,
  resource: string,
  backend: string | undefined,
  approval: unknown,
  now = Date.now(),
): ReadApproval {
  requireWafeqTestDemo(backend, context.environment);
  if (context.status === "disabled") throw new Error("wafeq_test_demo_only");
  return checkedApproval(context, resource, approval, now);
}
// Called only by the pinned connection reader. No write worker or demo exception uses this.
export function requireLiveRead(
  context: ReadContext,
  resource: string,
  approval: unknown,
  now = Date.now(),
): ReadApproval {
  if (
    context.environment !== "live" ||
    !["connected", "pending", "disconnected", "invalid", "insufficient"].includes(
      String(context.status),
    ) ||
    (resource !== "oauth" && !Object.hasOwn(REFERENCE_PATHS, resource))
  )
    throw new Error("wafeq_read_resource_only");
  const a = checkedApproval(context, resource, approval, now);
  if (
    a.origin !== integrationOrigins.app ||
    a.duration !== "fixed" ||
    !a.expiresAt ||
    Date.parse(a.expiresAt) > now + 30 * 86400000 + 600000 ||
    !a.id
  )
    throw new Error("wafeq_read_approval_required");
  return a;
}
function checkedApproval(
  context: ReadContext,
  resource: string,
  approval: unknown,
  now: number,
): ReadApproval {
  if (!approval || typeof approval !== "object" || Array.isArray(approval))
    throw new Error("wafeq_read_approval_required");
  const a = approval as Record<string, unknown>;
  if (
    typeof a["id"] !== "string" ||
    a["connection"] !== context.connection ||
    a["revision"] !== context.revision ||
    !Array.isArray(a["resources"]) ||
    !a["resources"].includes(resource) ||
    !readApprovalIsCurrent(a, now) ||
    typeof a["origin"] !== "string"
  )
    throw new Error("wafeq_read_approval_required");
  const organization = typeof a["organization"] === "string" ? a["organization"] : "";
  if (
    (!organization && !["organizations", "oauth"].includes(resource)) ||
    (context.organization && organization !== context.organization)
  )
    throw new Error("wafeq_unapproved_organization");
  const origin = new URL(a["origin"]);
  if (
    origin.origin !== a["origin"] ||
    (origin.protocol !== "https:" && origin.origin !== "http://localhost:8080")
  )
    throw new Error("wafeq_read_approval_required");
  return { ...a, organization } as unknown as ReadApproval;
}
/** Deployment-owned approval, never supplied by a browser or inferred from a Demo label. */
export function requireReadApproval(
  context: ReadContext,
  resource: string,
  backend: string | undefined,
  approvals: string | undefined,
  now = Date.now(),
): ReadApproval {
  if (resource !== "oauth" && !(resource in REFERENCE_PATHS))
    throw new Error("wafeq_read_resource_only");
  requireWafeqTestDemo(backend, context.environment);
  if (context.status === "disabled") throw new Error("wafeq_test_demo_only");
  let records: unknown;
  try {
    records = JSON.parse(approvals ?? "[]");
  } catch {
    throw new Error("wafeq_read_approval_required");
  }
  if (!Array.isArray(records)) throw new Error("wafeq_read_approval_required");
  const matching = records.filter((item: unknown) => {
    if (!item || typeof item !== "object") return false;
    const r = item as Record<string, unknown>;
    return r["connection"] === context.connection && r["revision"] === context.revision;
  });
  if (matching.length !== 1) throw new Error("wafeq_read_approval_required");
  const r = matching[0] as Record<string, unknown>;
  if (
    typeof r["organization"] !== "string" ||
    !r["organization"] ||
    (context.organization && r["organization"] !== context.organization) ||
    !Array.isArray(r["resources"]) ||
    !r["resources"].includes(resource) ||
    !readApprovalIsCurrent(r, now) ||
    typeof r["origin"] !== "string"
  )
    throw new Error("wafeq_read_approval_required");
  let origin: URL;
  try {
    origin = new URL(r["origin"]);
  } catch {
    throw new Error("wafeq_read_approval_required");
  }
  if (
    origin.origin !== r["origin"] ||
    (origin.protocol !== "https:" && origin.origin !== "http://localhost:8080")
  )
    throw new Error("wafeq_read_approval_required");
  return r as unknown as ReadApproval;
}
