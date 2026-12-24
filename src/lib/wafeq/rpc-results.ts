/** Results of the service-only SQL projection and fenced claim contracts. No transport authority is granted here. */
export type WafeqSourceProjection = {
  source: Record<string, unknown> & {
    wafeq_id?: string;
    accounting_confirmed?: boolean;
    source_type?: string;
    id?: string;
    status?: string;
  };
  mapping_snapshot: Record<string, unknown> & { mappings?: Record<string, unknown>[] };
  source_hash: string;
};
type FencedRequest = { request: Record<string, unknown>; fence: number };
export type WafeqSimulationClaim = FencedRequest & {
  source: Record<string, unknown>;
  operation: string;
  idempotency_key: string;
  organization_id: string;
  attempts: number;
};
export type WafeqFinancialClaim = FencedRequest & {
  operation: string;
  idempotency_key: string;
  organization: string;
  attempts: number;
  revision: number;
};
export type WafeqInvoiceClaim = FencedRequest & {
  organization: string;
  revision: number;
  document_id: string;
};
