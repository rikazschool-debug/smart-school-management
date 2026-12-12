import type { SyncRpc } from '../../src/lib/banking/sync.server';
export interface BankRuntime { url: string; key: string; database: string; databaseCa?: string; stopFile?: string; environment: 'test' | 'production'; enabled: boolean; isolated: boolean }
export function readCredential(path: string): string;
export function configuration(env?: Record<string, string | undefined>): BankRuntime;
export function rpcClient(config: BankRuntime): SyncRpc;
