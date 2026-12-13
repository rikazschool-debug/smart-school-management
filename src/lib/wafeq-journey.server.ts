import { supabaseAdmin } from '@/integrations/supabase/client.server';
import type { JourneyPlan, JourneyRequest } from './wafeq/journeys';
import { planWafeqJourney } from './wafeq/journeys';
import type { JsonRow } from './wafeq/financial';

async function rpc<T>(fn: string, args: JsonRow): Promise<T> {
  const result = await supabaseAdmin.rpc(fn as never, args as never);
  if (result.error) {
    if (args['_actor'] && args['_org'] && args['_connection']) await supabaseAdmin.rpc('_wf_denied' as never, { _actor: args['_actor'], _org: args['_org'], _connection: args['_connection'], _action: fn.replace(/^_wf_/, '').replaceAll('_', '.'), _code: 'denied' } as never);
    throw new Error(`wafeq_journey_request_failed:${fn}:${result.error.message}`);
  }
  return result.data as T;
}
type Binding = { path: string; dependency: string };
function markerKey(value: string): string | null {
  const match = /^\[\[wafeq:([^\]]+)\]\]$/.exec(value);
  return match ? decodeURIComponent(match[1]!) : null;
}
function convertPayload(plan: JourneyPlan, payload: JsonRow, operationIds: Record<string, string>) {
  const bindings: Binding[] = [];
  const visit = (value: unknown, path: string): unknown => {
    if (typeof value === 'string') {
      const key = markerKey(value);
      if (key) {
        const reference = plan.bindings.references[key];
        if (!reference) throw new Error('undeclared_placeholder');
        if (reference.id) return reference.id;
        const dependency = reference.nodeKey ? operationIds[reference.nodeKey] : undefined;
        if (!dependency || !path) throw new Error('dependency_binding_unavailable');
        if (!/^(contact|invoice|bill|credit_note|debit_note|purchase_order|prepayment_invoice)$/.test(path) && !/^(invoice_payments|bill_payments|credit_note_payments|debit_note_payments|prepayments)\[(0|[1-9][0-9]{0,2})\]\.(invoice|bill|credit_note|debit_note|prepayment_invoice)$/.test(path)) throw new Error('dependency_path_not_allowed');
        bindings.push({ path, dependency });
        return { $wf_dependency: dependency };
      }
    }
    if (Array.isArray(value)) return value.map((entry, index) => visit(entry, `${path}[${index}]`));
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, visit(entry, path ? `${path}.${key}` : key)]));
    return value;
  };
  const converted = visit(payload, '') as JsonRow;
  return { payload: converted, bindings };
}
/** Persist a complete trusted graph, including its future official-ID bindings, before any worker claim. */
export async function stagePlannedWafeqJourney(actor: string, org: string, connection: string, request: JourneyRequest, rootProjection: JsonRow, event?: string) {
  await rpc('_wf_connection_authorize', { _actor: actor, _org: org, _connection: connection, _action: 'manage' });
  const plan = planWafeqJourney(request);
  const rootSource = rootProjection['source'] as JsonRow;
  const projections = new Map<string, JsonRow>([[`${String(rootSource['source_type'])}:${String(rootSource['id'])}`, rootProjection]]);
  const operationIds: Record<string, string> = {};
  const bindingsByNode = new Map<string, Binding[]>();
  if (plan.blockers.length) throw new Error(`journey_has_blockers:${JSON.stringify(plan.blockers)}`);
  const sequence = plan.order;
  for (const key of sequence) {
    const node = plan.nodes.find(item => item.key === key);
    if (!node || !/^[A-Za-z0-9_.:-]+$/.test(node.key)) throw new Error('invalid_journey_node');
    let projection = rootProjection;
    const input = ('input' in node ? node.input : {}) as JsonRow;
    if ('source' in input) {
      const source = input['source'] as JsonRow;
      const sourceKey = `${String(source['source_type'])}:${String(source['id'])}`;
      const cached = projections.get(sourceKey);
      if (cached) projection = cached;
      else {
        projection = await rpc<JsonRow>('_wf_source_projection', { _actor: actor, _org: org, _connection: connection, _type: source['source_type'], _id: source['id'] });
        projections.set(sourceKey, projection);
      }
    }
    const converted = convertPayload(plan, node.payload, operationIds);
    let originalDocumentId: string | undefined;
    if (node.target) {
      const key = markerKey(node.target);
      const reference = key ? plan.bindings.references[key] : undefined;
      if (!reference) throw new Error('invalid_update_target');
      if (reference.id) originalDocumentId = reference.id;
      else {
        const dependency = reference.nodeKey ? operationIds[reference.nodeKey] : undefined;
        if (!dependency) throw new Error('dependency_binding_unavailable');
        converted.bindings.push({ path: '_original_document_id', dependency });
        converted.payload['_original_document_id'] = { $wf_dependency: dependency };
      }
    }
    const operation = `journey.${node.key}.${node.method === 'PATCH' ? 'update' : 'create'}`;
    const projectedSource = projection['source'] as JsonRow;
    const id = await rpc<string>('_wf_stage_preview', {
      _actor: actor, _org: org, _connection: connection,
      _type: projectedSource['source_type'], _id: projectedSource['id'], _source_hash: projection['source_hash'],
      _operation: operation,
      _request: { ...converted.payload, _simulation_blockers: plan.blockers, _document_kind: node.kind, ...(originalDocumentId ? { _original_document_id: originalDocumentId } : {}) },
      _mapping: projection['mapping_snapshot'],
    });
    operationIds[node.key] = id;
    bindingsByNode.set(node.key, converted.bindings);
  }
  for (const node of plan.nodes) {
    const id = operationIds[node.key];
    if (!id) continue;
    const existing = await supabaseAdmin.from('wf_operations').select('fence,simulation_state').eq('id', id).single();
    if (existing.error) throw new Error('journey_operation_read_failed');
    if (Number(existing.data.fence) > 0 || existing.data.simulation_state === 'succeeded') continue;
    const dependencies = node.dependsOn.map(key => {
      const dependency = operationIds[key];
      if (!dependency) throw new Error('missing_staged_dependency');
      return dependency;
    });
    await rpc('_wf_operation_dependencies', { _actor: actor, _org: org, _connection: connection, _id: id, _dependencies: [...new Set(dependencies)], _event: event && node.key === sequence.at(-1) ? event : null });
    const bindings = bindingsByNode.get(node.key) ?? [];
    if (bindings.length) await rpc('_wf_operation_bind', { _actor: actor, _org: org, _connection: connection, _id: id, _bindings: bindings });
  }
  return { operationIds, order: sequence, rootId: sequence.length ? operationIds[sequence.at(-1)!] : null, blockers: plan.blockers, counterparts: plan.counterparts, simulationOnly: true as const, realPostingEnabled: false as const };
}
/** Resolve only persisted synthetic results after the database has checked dependency success. */
export async function resolveSimulationDependencies(raw: JsonRow): Promise<JsonRow> {
  const bindings = Array.isArray(raw['_dependency_bindings']) ? raw['_dependency_bindings'] as JsonRow[] : [];
  if (!bindings.length) return raw;
  const ids = bindings.map(binding => String(binding['dependency']));
  const result = await supabaseAdmin.from('wf_operations').select('id,simulation_result').in('id', ids);
  if (result.error || result.data.length !== ids.length) throw new Error('dependencies_incomplete');
  const resolved = new Map(result.data.map(row => {
   const stored = row.simulation_result as JsonRow | null;
   const nested = stored?.['result'];
   const value = nested && typeof nested === 'object' && !Array.isArray(nested) ? nested as JsonRow : stored;
   return [row.id, String(value?.['documentId'] ?? '')];
  }));
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (value && typeof value === 'object') {
      if ('$wf_dependency' in value) {
        const id = resolved.get(String((value as JsonRow)['$wf_dependency']));
        if (!id) throw new Error('dependency_official_id_missing');
        return id;
      }
      return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, visit(entry)]));
    }
    return value;
  };
  return visit(raw) as JsonRow;
}
