import type { SyncRpc } from '../../src/lib/banking/sync.server';
import type { BankRuntime } from './runtime.mjs';
export function gatewayHandler(config: BankRuntime, rpc: SyncRpc, stop?: () => boolean): (request: Request) => Promise<Response>;
