// One bounded worker turn. Durable queue/checkpoints live in Postgres; no process memory is recovery authority.
import { adapterFor, MockBankAdapter } from "./adapters";
import {
  BankAdapterError,
  type ConnectionRuntime,
  type NormalizedTxn,
  type ConnectionAdapter,
} from "./types";
import { toNotifyPayload, validateTxn } from "./normalize";
import { adminRpc, serverEnvironment } from "./connections.server";
export type SyncRpc = <T>(name: string, args: Record<string, unknown>) => Promise<T>;
interface Job {
  id: string;
  connection_id: string;
  account_id: string;
  environment: "test" | "production";
  lease_token: string;
  cursor: string | null;
  from_date: string;
  to_date: string;
  page_no: number;
  attempt: number;
}
interface SyncRuntime {
  job: Job;
  iban: string;
  currency: string;
  bank_code: string;
  runtime: ConnectionRuntime;
  fixture: {
    transactions: NormalizedTxn[];
    page_size: number;
    failure_code: string | null;
    fail_attempts: number;
    delay_ms: number;
  } | null;
}
export interface WorkerResult {
  job: string | null;
  state: string;
  received?: number;
  created?: number;
  duplicates?: number;
  review?: number;
}
/** Only categorical errors are persisted/returned, never an adapter message containing credentials or bank payload. */
export function syncError(e: unknown): { code: string; retryable: boolean } {
  if (e instanceof BankAdapterError) return { code: e.code, retryable: e.retryable };
  const m = e instanceof Error ? e.message : "";
  if (/bank_sync:(paused|connection_refused)/.test(m)) return { code: "paused", retryable: false };
  if (/bank_sync:lease_lost/.test(m)) return { code: "lease_lost", retryable: false };
  if (/bank_sync:(invalid_payload|reversal_unknown)/.test(m))
    return { code: "invalid_payload", retryable: false };
  if (/fetch failed|network|timeout|deadlock|could not serialize/i.test(m))
    return { code: "unavailable", retryable: true };
  return { code: "worker_error", retryable: false };
}
export async function runSyncTurn(
  environment: "test" | "production",
  jobId?: string,
  rpc: SyncRpc = adminRpc,
  resolveAdapter: (
    bank: string,
    runtime?: ConnectionRuntime,
  ) => ConnectionAdapter | Promise<ConnectionAdapter> = async (bank, runtime) =>
    (await import("./configured-adapter.server")).configuredAdapter(bank, runtime),
): Promise<WorkerResult> {
  if (!(await import("./environment-policy")).bankTransportApproved(environment))
    return { job: null, state: "environment_refused" };
  const job = await rpc<Job | null>("_bank_sync_claim", {
    _environment: environment,
    _job: jobId ?? null,
  });
  if (!job) return { job: null, state: "idle" };
  try {
    // Rechecks current flags, account ownership, revision and lease before touching an adapter or fetching secrets.
    const r = await rpc<SyncRuntime>("_bank_sync_runtime", {
      _job: job.id,
      _lease: job.lease_token,
    });
    if (r.runtime.environment !== environment || r.job.environment !== environment)
      throw new BankAdapterError("not_configured", false);
    let adapter = await resolveAdapter(r.bank_code, r.runtime);
    if (r.bank_code === "MOCK" && Object.keys(r.runtime.protocolConfig ?? {}).length === 0) {
      if (r.runtime.environment !== "test") throw new BankAdapterError("not_configured", false);
      if (r.runtime.kind !== "mock") throw new BankAdapterError("unsupported", false);
      if (r.fixture?.delay_ms)
        await new Promise((resolve) => setTimeout(resolve, r.fixture?.delay_ms));
      if (r.fixture?.failure_code && job.attempt <= r.fixture.fail_attempts) {
        const code = r.fixture.failure_code;
        throw new BankAdapterError(
          code === "auth_failed"
            ? "auth_failed"
            : code === "invalid_payload"
              ? "invalid_payload"
              : code === "rate_limited"
                ? "rate_limited"
                : "unavailable",
          code === "unavailable" || code === "rate_limited",
        );
      }
      adapter = new MockBankAdapter(r.fixture?.transactions ?? [], r.fixture?.page_size ?? 500);
    }
    // Recheck after any adapter setup, immediately before the read-only bank call.
    await rpc<SyncRuntime>("_bank_sync_runtime", {
      _job: job.id,
      _lease: job.lease_token,
    });
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        abort.abort();
        reject(new BankAdapterError("unavailable", true));
      }, 15000);
    });
    let page;
    try {
      page = await Promise.race([
        adapter.fetchTransactions(
          {
            accountRef: r.iban,
            from: job.from_date,
            to: job.to_date,
            ...(job.cursor ? { cursor: job.cursor } : {}),
            signal: abort.signal,
          },
          r.runtime,
        ),
        timeout,
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (
      page.txns.length > 500 ||
      (page.nextCursor !== undefined &&
        (!page.nextCursor || page.nextCursor === job.cursor || page.nextCursor.length > 4096))
    )
      throw new BankAdapterError("invalid_payload", false);
    const txns = page.txns.map((t) => {
      validateTxn(t);
      // An adapter must identify the account it actually fetched. Never fill an absent account from the request.
      if (t.account?.iban !== r.iban || t.currency !== r.currency)
        throw new BankAdapterError("invalid_payload", false);
      return toNotifyPayload(t);
    });
    // This transaction fences stopped/stale workers and commits bank rows + source links + cursor + audit together.
    return await rpc<WorkerResult>("_bank_sync_commit", {
      _job: job.id,
      _lease: job.lease_token,
      _page: job.page_no,
      _txns: txns,
      _next: page.nextCursor ?? null,
    });
  } catch (e) {
    const c = syncError(e);
    if (c.code === "lease_lost") return { job: job.id, state: "lease_lost" };
    const state = await rpc<string>("_bank_sync_fail", {
      _job: job.id,
      _lease: job.lease_token,
      _code: c.code,
      _retryable: c.retryable,
    });
    return { job: job.id, state };
  }
}
export async function runSyncScheduler(
  environment: "test" | "production",
  rpc: SyncRpc = adminRpc,
  turns = 10,
) {
  if (!(await import("./environment-policy")).bankTransportApproved(environment))
    return {
      scheduled: 0,
      results: [] as WorkerResult[],
      state: "environment_refused",
    };
  const scheduled = await rpc<number>("_bank_sync_tick", {
    _environment: environment,
  });
  const results: WorkerResult[] = [];
  for (let i = 0; i < Math.min(10, Math.max(1, turns)); i++) {
    const r = await runSyncTurn(environment, undefined, rpc);
    if (!r.job) break;
    results.push(r);
  }
  return { scheduled, results, state: "processed" };
}
export async function runAuthorizedJob(job: string) {
  const env = await serverEnvironment();
  if (!env || !(await import("./environment-policy")).bankTransportApproved(env))
    return { job, state: "environment_refused" };
  let r: WorkerResult = { job, state: "queued" };
  for (let i = 0; i < 5; i++) {
    r = await runSyncTurn(env, job);
    if (r.state !== "queued") break;
  }
  return r;
}
