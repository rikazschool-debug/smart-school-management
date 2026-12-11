import type { SyncRpc } from '../../src/lib/banking/sync.server';
export function validateDatabaseTarget(connection: string): string;
export function databaseRpc(connection: string, ca?: string): SyncRpc;
