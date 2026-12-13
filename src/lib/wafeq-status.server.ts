import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { API_BASE, createReferenceClient } from './wafeq';
import { FINANCIAL_CONTRACTS, type DocumentKind, type JsonRow } from './wafeq/financial';
import { sameDocument, type DispatchRequest } from './wafeq/worker';
import { wafeqSecret, approvedRead, syncReferences, type SyncResource } from './wafeq.server';
const kinds: Record<string, { kind: DocumentKind; resource: SyncResource }> = { invoice: { kind: 'invoice', resource: 'invoices' }, payment: { kind: 'payment', resource: 'payments' }, credit_note: { kind: 'credit', resource: 'creditNotes' }, debit_note: { kind: 'debit', resource: 'debitNotes' }, bill: { kind: 'bill', resource: 'bills' }, expense: { kind: 'expense', resource: 'expenses' }, purchase_order: { kind: 'purchaseOrder', resource: 'purchaseOrders' }, manual_journal: { kind: 'journal', resource: 'journals' }, contact: { kind: 'contact', resource: 'customers' }, item: { kind: 'item', resource: 'items' } };
/** Reads CURRENT external state; signed event payloads never overwrite balances or newer documents. */
export async function syncAccountingEvents(actor: string, org: string, connection: string, fetchImpl: typeof fetch = fetch) {
  const authorized = await supabaseAdmin.rpc('_wf_connection_authorize' as never, { _actor: actor, _org: org, _connection: connection, _action: 'manage' } as never);
  if (authorized.error) throw new Error('event_read_forbidden');
  const events = await supabaseAdmin.from('wf_webhook_events').select('event_id,event_type,organization_id,payload').eq('connection_id', connection).in('state', ['received', 'needs_review']).order('received_at').limit(20);
  if (events.error) throw new Error('event_queue_unavailable');
  let processed = 0, needsReview = 0;
  for (const event of events.data) {
    const contract = kinds[event.event_type.split('.')[0] ?? ''];
    const payload = event.payload as JsonRow;
    const nested = payload['payload'] as JsonRow | undefined;
    const documentId = String(nested?.['id'] ?? '');
    if (!contract || !/^[A-Za-z0-9_-]{1,200}$/.test(documentId)) { needsReview++; continue; }
    const secret = await wafeqSecret(connection);
    const approval = approvedRead(secret, connection, contract.resource);
    if (approval.organization !== event.organization_id) throw new Error('event_organization_changed');
    const guardedFetch: typeof fetch = async (input, init) => {
      const current = await wafeqSecret(connection); const a = approvedRead(current, connection, contract.resource);
      if (a.id !== approval.id || current['revision'] !== secret['revision']) throw new Error('event_approval_changed');
      const result = await supabaseAdmin.rpc('_wf_read_check' as never, { _actor: actor, _connection: connection, _revision: secret['revision'], _organization: approval.organization, _resource: contract.resource, _action: 'manage' } as never);
      if (result.error) throw new Error('event_read_forbidden');
      return fetchImpl(input, init);
    };
    const client = createReferenceClient({ fetch: guardedFetch, auth: secret['auth_method'] === 'oauth' ? { kind: 'bearer', value: String(secret['access_token'] ?? '') } : { kind: 'apiKey', value: String(secret['api_key'] ?? '') }, organization: approval.organization });
    const current = await client.getDocument(`${API_BASE}${FINANCIAL_CONTRACTS[contract.kind].path}${encodeURIComponent(documentId)}/`) as JsonRow;
    const operation = await supabaseAdmin.from('wf_operations').select('request_payload,operation').eq('connection_id', connection).eq('wafeq_id', documentId).limit(2);
    if (operation.error) throw new Error('event_operation_unavailable');
    const original = operation.data.length === 1 ? operation.data[0] : undefined;
    const expectedPayload = original?.request_payload as JsonRow | undefined;
    const request: DispatchRequest = { kind: contract.kind, method: 'POST', payload: Object.fromEntries(Object.entries(expectedPayload ?? {}).filter(([key]) => !key.startsWith('_'))), idempotencyKey: '', organization: approval.organization, documentId };
    const matched = !!original && sameDocument(request, { ...current, organization_id: approval.organization, _kind: contract.kind });
    const saved = await supabaseAdmin.rpc('_wf_event_read_finish' as never, { _actor: actor, _org: org, _connection: connection, _revision: secret['revision'], _approval_id: approval.id, _resource: contract.resource, _event_id: event.event_id, _matched: matched } as never);
    if (saved.error) throw new Error('event_completion_changed');
    if (matched) processed++; else needsReview++;
  }
  return { processed, needsReview, noBalanceChanges: true };
}
/** Initial, manual and incremental reads reuse the same authorized reference pipeline. */
export async function synchronizeAccounting(actor: string, org: string, connection: string, resources: SyncResource[]) {
  const reference = await syncReferences(actor, connection, resources);
  if (!reference.ok) return { ok: false, processed: 0, needsReview: 0, noBalanceChanges: true };
  const events = await syncAccountingEvents(actor, org, connection);
  return { ok: true, ...events };
}