import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { dispatchFinancial, recoverFinancial, type DispatchRequest } from './wafeq/worker';
import { createIsolatedProvider } from './wafeq/isolated-provider';
import { buildSourcePreview, FINANCIAL_CONTRACTS, type DocumentKind, type JsonRow } from './wafeq/financial';
import { createWafeqHttpProvider } from './wafeq-transport.server';
import { wafeqSecret } from './wafeq.server';
import { isConnectionTestBackend } from './connection-test-policy';
import { resolveSimulationDependencies } from './wafeq-journey.server';
export { stagePlannedWafeqJourney } from './wafeq-journey.server';
async function rpc(fn:string,args:JsonRow):Promise<any>{const r=await supabaseAdmin.rpc(fn as never,args as never);if(r.error)throw new Error('تعذر تنفيذ عملية وافق المصرح بها');return r.data;}
export async function stageFinancialPreview(actor:string,org:string,connection:string,projection:JsonRow) {
 const preview=buildSourcePreview(projection['source'] as JsonRow,projection['mapping_snapshot'] as JsonRow);
 const id=await rpc('_wf_stage_preview',{_actor:actor,_org:org,_connection:connection,_type:preview.source['source_type'],_id:preview.source['id'],_source_hash:projection['source_hash'],_operation:preview.operation,_request:{...preview.payload,_simulation_blockers:preview.blockers,_document_kind:preview.kind},_mapping:preview.mappingSnapshot});
 return {id,blockers:preview.blockers,simulationOnly:true,realPostingEnabled:false};
}
/** Trusted source DAG: payment dependencies remain invoice facts, never receipt/bank-proof facts. */
export async function stageWafeqSourceJourney(actor: string, org: string, connection: string, sourceType: string, sourceId: string, event?: string) {
 await rpc('_wf_connection_authorize', { _actor: actor, _org: org, _connection: connection, _action: 'manage' });
 const project = async (type: string, id: string) => {
  // PostgreSQL source hash must come from its own canonical representation.
  const projection = await rpc('_wf_source_projection', { _actor: actor, _org: org, _connection: connection, _type: type, _id: id });
  return projection;
 };
 const projection = await project(sourceType, sourceId);
 const source = projection.source as JsonRow;
 const dependencies: string[] = [];
 const dependencyByObligation = new Map<string, string>();
 const allocations = Array.isArray(source['allocations']) ? source['allocations'] as JsonRow[] : [];
 if (sourceType === 'sf_collections') {
  for (const allocation of allocations) {
   if (!allocation['wafeq_id'] && allocation['obligation_id']) {
    const child = await stageFinancialPreview(actor, org, connection, await project('sf_obligations', String(allocation['obligation_id'])));
    dependencies.push(child.id);
    dependencyByObligation.set(String(allocation['obligation_id']), child.id);
   }
  }
 }
 const staged = await stageFinancialPreview(actor, org, connection, projection);
 await rpc('_wf_operation_dependencies', { _actor: actor, _org: org, _connection: connection, _id: staged.id, _dependencies: [...new Set(dependencies)], _event: event ?? null });
 if (sourceType === 'sf_collections') {
  const bindings = allocations.map((allocation, index) => ({ allocation, index })).filter(item => !item.allocation['wafeq_id'] && item.allocation['obligation_id']).map(item => ({ path: `invoice_payments[${item.index}].invoice`, dependency: dependencyByObligation.get(String(item.allocation['obligation_id'])) }));
  if (bindings.some(binding => !binding.dependency)) throw new Error('dependency_binding_unavailable');
  if (bindings.length) await rpc('_wf_operation_bind', { _actor: actor, _org: org, _connection: connection, _id: staged.id, _bindings: bindings });
 }
 return { ...staged, dependencies: [...new Set(dependencies)], externalPostingEnabled: false };
}
/** Consumes existing financial facts only; receipts and bank evidence never become new payment facts. */
export async function prepareWafeqOutbox(actor: string, org: string, connection: string) {
 await rpc('_wf_connection_authorize', { _actor: actor, _org: org, _connection: connection, _action: 'manage' });
 const events = await supabaseAdmin.from('sf_events').select('id,action,subject_id').eq('org_id', org).in('action', ['obligation_create', 'collection_record', 'transfer_approved']).order('created_at', { ascending: false }).limit(50);
 if (events.error) throw new Error('outbox_events_unavailable');
 let prepared = 0, needsReview = 0;
 for (const event of events.data) {
  const outbox = await supabaseAdmin.from('sf_outbox').select('event_id').eq('event_id', event.id).maybeSingle();
  if (outbox.error) throw new Error('outbox_unavailable');
  if (!outbox.data || !event.subject_id) continue;
  const type = event.action === 'obligation_create' ? 'sf_obligations' : 'sf_collections';
  let id = event.subject_id;
  if (event.action === 'transfer_approved') {
   const transfer = await supabaseAdmin.from('sf_pending_transfers').select('collection_id,status').eq('id', id).maybeSingle();
   if (transfer.error || !transfer.data?.collection_id || transfer.data.status !== 'approved') { needsReview++; continue; }
   id = transfer.data.collection_id;
  }
  try {
   const result = await stageWafeqSourceJourney(actor, org, connection, type, id, event.id);
   if (result.blockers.length) needsReview++; else prepared++;
  } catch { needsReview++; }
 }
 return { prepared, needsReview, externalPostingEnabled: false };
}
/** No fetch parameter and no live transport: synthetic outcome cannot become Wafeq confirmation. */
export async function simulateFinancialOperation(actor:string,org:string,connection:string,id:string) {
 const claim=await rpc('_wf_sim_claim',{_actor:actor,_org:org,_connection:connection,_id:id});
 const raw=await resolveSimulationDependencies(claim.request as JsonRow);
 const blockers=Array.isArray(raw['_simulation_blockers'])?raw['_simulation_blockers'].map(String):['unverified_contract'];
 const source=claim.source as JsonRow;
 const operation=String(claim.operation??'');
 const kind=String(raw['_document_kind']??operation.split('.')[0]) as DocumentKind;
 if (!(kind in FINANCIAL_CONTRACTS)) blockers.push('unsupported_document_kind');
 const payload=Object.fromEntries(Object.entries(raw).filter(([key])=>!key.startsWith('_')));
 const request:DispatchRequest={kind,method:operation.endsWith('.update')?'PATCH':'POST',payload,idempotencyKey:String(claim.idempotency_key??''),organization:String(claim.organization_id??''),...(raw['_original_document_id']?{documentId:String(raw['_original_document_id'])}:{})};
 const result=kind in FINANCIAL_CONTRACTS?await dispatchFinancial(createIsolatedProvider(),request,blockers,Number(claim.attempts??1)):{outcome:'needs_review' as const,retrySeconds:0,result:{synthetic:true,code:'unsupported_contract',noExternalRequest:true}};
 await rpc('_wf_sim_finish',{_actor:actor,_org:org,_connection:connection,_id:id,_fence:claim.fence,_outcome:result.outcome,_result:{...result.result,school_id:source['school_id']},_retry_seconds:result.retrySeconds});
 return {simulationOnly:true,outcome:result.outcome,realPostingEnabled:false};
}
/** Installed real worker entry. The database's hard-false posting constraint stays authoritative. */
export async function runExternalWafeqWorker(actor: string, org: string) {
 if (!isConnectionTestBackend(process.env['SUPABASE_URL'])) throw new Error('wafeq_test_backend_required');
 await rpc('_wf_connection_authorize', { _actor: actor, _org: org, _connection: await firstConnection(org), _action: 'manage' });
 const listed = await supabaseAdmin.from('wf_connections').select('id,revision,financial_posting_enabled,status,environment,wafeq_organization_id').eq('org_id', org);
 if (listed.error) throw new Error('worker_connections_unavailable');
 const connections = listed.data.filter(c => c.financial_posting_enabled && c.status === 'connected' && c.environment === 'demo');
 if (!isConnectionTestBackend(process.env['SUPABASE_URL']) || !connections.length) return { enabled: false as const, processed: 0, reason: 'financial_posting_disabled' };
 let processed = 0;
 for (const connection of connections) {
  await rpc('_wf_fin_recover_expired', { _actor: actor, _org: org, _connection: connection.id });
  const queue = await supabaseAdmin.from('wf_operations').select('id,state').eq('connection_id', connection.id).in('state', ['blocked', 'pending', 'failed', 'unknown']).lt('attempts', 5).order('created_at').limit(20);
  if (queue.error) throw new Error('worker_queue_unavailable');
  for (const item of queue.data) {
   if (item.state === 'blocked') await rpc('_wf_fin_resolve', { _actor: actor, _org: org, _connection: connection.id, _id: item.id });
   const claim = await rpc(item.state === 'unknown' ? '_wf_fin_recovery_claim' : '_wf_fin_claim', { _actor: actor, _org: org, _connection: connection.id, _id: item.id });
   const secret = await wafeqSecret(connection.id);
   const authorize = async () => {
    await rpc('_wf_connection_authorize', { _actor: actor, _org: org, _connection: connection.id, _action: 'manage' });
    const current = await supabaseAdmin.from('wf_connections').select('revision,status,financial_posting_enabled,wafeq_organization_id').eq('id', connection.id).single();
    return !current.error && current.data.financial_posting_enabled && current.data.status === 'connected' && current.data.revision === claim.revision && current.data.wafeq_organization_id === claim.organization;
   };
   const provider = createWafeqHttpProvider(secret['auth_method'] === 'oauth' ? { kind: 'bearer', value: String(secret['access_token'] ?? '') } : { kind: 'apiKey', value: String(secret['api_key'] ?? '') }, authorize);
   const raw = claim.request as JsonRow;
   const kind = String(raw['_document_kind'] ?? String(claim.operation).split('.')[0]) as DocumentKind;
   if (!(kind in FINANCIAL_CONTRACTS)) throw new Error('worker_contract_unavailable');
   const request: DispatchRequest = { kind, method: String(claim.operation).endsWith('.update') ? 'PATCH' : 'POST', payload: Object.fromEntries(Object.entries(raw).filter(([key]) => !key.startsWith('_'))), idempotencyKey: String(claim.idempotency_key), organization: String(claim.organization), ...(raw['_original_document_id'] ? { documentId: String(raw['_original_document_id']) } : {}) };
   const outcome = item.state === 'unknown' ? await recoverFinancial(provider, request) : await dispatchFinancial(provider, request, [], Number(claim.attempts));
   await rpc('_wf_fin_finish', { _actor: actor, _org: org, _connection: connection.id, _id: item.id, _revision: claim.revision, _fence: claim.fence, _outcome: outcome.outcome, _document: outcome.result['documentId'] ?? null, _retry_seconds: outcome.retrySeconds });
   processed++;
  }
 }
 return { enabled: true as const, processed, reason: 'authorized_worker' };
}
async function firstConnection(org: string): Promise<string> {
 const result = await supabaseAdmin.from('wf_connections').select('id').eq('org_id', org).order('created_at').limit(1).maybeSingle();
 if (result.error || !result.data) throw new Error('worker_connection_required');
 return result.data.id;
}
