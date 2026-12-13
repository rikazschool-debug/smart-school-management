import { isConnectionTestBackend } from '../connection-test-policy';
import { REFERENCE_PATHS } from './index';

export interface ReadApproval {
  connection: string;
  revision: number;
  organization: string;
  resources: string[];
  expiresAt: string;
  origin: string;
}
export interface ReadContext { connection: string; revision: number; organization: string; environment: unknown; status: unknown }
/** Deployment-owned approval, never supplied by a browser or inferred from a Demo label. */
export function requireReadApproval(context: ReadContext, resource: string, backend: string | undefined, approvals: string | undefined, now = Date.now()): ReadApproval {
  if (resource !== 'oauth' && !(resource in REFERENCE_PATHS)) throw new Error('wafeq_read_resource_only');
  if (!isConnectionTestBackend(backend) || context.environment !== 'demo' || context.status === 'disabled') throw new Error('wafeq_test_demo_only');
  let records: unknown;
  try { records = JSON.parse(approvals ?? '[]'); } catch { throw new Error('wafeq_read_approval_required'); }
  if (!Array.isArray(records)) throw new Error('wafeq_read_approval_required');
  const matching = records.filter((item: unknown) => {
    if (!item || typeof item !== 'object') return false;
    const r = item as Record<string, unknown>;
    return r['connection'] === context.connection && r['revision'] === context.revision;
  });
  if (matching.length !== 1) throw new Error('wafeq_read_approval_required');
  const r = matching[0] as Record<string, unknown>;
  if (typeof r['organization'] !== 'string' || !r['organization'] || (context.organization && r['organization'] !== context.organization) ||
      !Array.isArray(r['resources']) || !r['resources'].includes(resource) || typeof r['expiresAt'] !== 'string' ||
      !Number.isFinite(Date.parse(r['expiresAt'])) || Date.parse(r['expiresAt']) <= now || typeof r['origin'] !== 'string') throw new Error('wafeq_read_approval_required');
  let origin: URL;
  try { origin = new URL(r['origin']); } catch { throw new Error('wafeq_read_approval_required'); }
  if (origin.origin !== r['origin'] || (origin.protocol !== 'https:' && origin.origin !== 'http://localhost:8080')) throw new Error('wafeq_read_approval_required');
  return r as unknown as ReadApproval;
}