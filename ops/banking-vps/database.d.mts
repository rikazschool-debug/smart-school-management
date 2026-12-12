import type { SyncRpc } from '../../src/lib/banking/sync.server';
export function validateDatabaseTarget(connection: string, environment?: 'test' | 'production'): string;
export function databaseRpc(connection: string, ca?: string, environment?: 'test' | 'production'): SyncRpc;
