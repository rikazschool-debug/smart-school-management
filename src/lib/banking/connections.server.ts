// Server-only bank connection runtime. Secret values reach this module only through service-only RPCs and never return to the browser.
import type { ConnectionRuntime, SecretKind } from "./types";

type Rpc = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
async function admin(): Promise<Rpc> {
  const m = await import("@/integrations/supabase/client.server");
  return m.supabaseAdmin as unknown as Rpc;
}
export async function adminRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await (await admin()).rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export async function userRpc<T>(
  client: unknown,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await (client as Rpc).rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}
interface RuntimeRow {
  connection_id: string;
  bank_code: string;
  kind: ConnectionRuntime["kind"];
  environment: ConnectionRuntime["environment"];
  auth_method: ConnectionRuntime["authMethod"];
  mtls_required: boolean;
  api_url: string | null;
  token_url: string | null;
  sftp_host: string | null;
  sftp_port: number | null;
  scopes: string | null;
  cert_expires_at: string | null;
  revision: number;
  ticket_revision: number;
  actor: string;
  missing: string[];
  secrets: Partial<Record<SecretKind, string>>;
  protocol_config?: unknown;
  accounts?: ConnectionRuntime["accounts"];
  notify_token?: string;
}
export async function loadRuntime(ticket: string): Promise<{
  rt: ConnectionRuntime;
  revision: number;
  ticketRevision: number;
  actor: string;
}> {
  const r = await adminRpc<RuntimeRow>("_bank_conn_runtime", {
    _ticket: ticket,
  });
  return {
    rt: {
      connectionId: r.connection_id,
      bankCode: r.bank_code,
      kind: r.kind,
      environment: r.environment,
      authMethod: r.auth_method,
      mtlsRequired: r.mtls_required,
      apiUrl: r.api_url,
      tokenUrl: r.token_url,
      sftpHost: r.sftp_host,
      sftpPort: r.sftp_port,
      scopes: r.scopes,
      certExpiresAt: r.cert_expires_at,
      missing: r.missing ?? [],
      secrets: r.secrets ?? {},
      protocolConfig: r.protocol_config,
      configRevision: r.revision,
      ...(r.notify_token ? { notifyToken: r.notify_token } : {}),
      accounts: r.accounts ?? [],
    },
    revision: r.revision,
    ticketRevision: r.ticket_revision,
    actor: r.actor,
  };
}
/** Which environment this server may serve: the test backend serves test connections only; production is served only by the production backend. */
export async function serverEnvironment(): Promise<"test" | "production" | null> {
  const p = await import("@/lib/connection-test-policy");
  const url = process.env["SUPABASE_URL"];
  if (process.env["RIKAZ_ISOLATED_STACK"] === "1") {
    const guard = await import("@/integrations/supabase/isolated-guard");
    guard.assertIsolatedSupabaseUrl(url ?? "", true);
    return process.env["RIKAZ_ISOLATED_BANK_ENVIRONMENT"] === "production" ? "production" : "test";
  }
  if (p.isConnectionTestBackend(url)) return "test";
  if (p.isProductionPaymentBackend(url)) return "production";
  return null;
}
