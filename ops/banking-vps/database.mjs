import postgres from "postgres";
/** @type {Record<string, [string,string][]>} */
const specs = {
  _bank_notify_lookup: [["_token", "uuid"]],
  _bank_notify_reject: [
    ["_conn", "uuid"],
    ["_reason", "text"],
    ["_sha", "text"],
    ["_bytes", "integer"],
    ["_ip", "inet"],
  ],
  _bank_notify_ingest: [
    ["_conn", "uuid"],
    ["_delivery", "text"],
    ["_sha", "text"],
    ["_bytes", "integer"],
    ["_ip", "inet"],
    ["_txns", "jsonb"],
  ],
  _bank_sync_tick: [["_environment", "text"]],
  _bank_sync_claim: [
    ["_environment", "text"],
    ["_job", "uuid"],
  ],
  _bank_sync_runtime: [
    ["_job", "uuid"],
    ["_lease", "uuid"],
  ],
  _bank_sync_commit: [
    ["_job", "uuid"],
    ["_lease", "uuid"],
    ["_page", "integer"],
    ["_txns", "jsonb"],
    ["_next", "text"],
  ],
  _bank_sync_fail: [
    ["_job", "uuid"],
    ["_lease", "uuid"],
    ["_code", "text"],
    ["_retryable", "boolean"],
  ],
};
/** @param {string} connection @param {'test'|'production'} [environment] */
export function validateDatabaseTarget(connection, environment = "test") {
  const u = new URL(connection);
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    !u.password ||
    u.pathname !== "/postgres" ||
    u.search ||
    u.hash
  )
    throw new Error("database_target_refused");
  if (environment === "production") {
    if (
      u.hostname !== "bank-db.kalmalki.internal" ||
      u.port !== "5432" ||
      decodeURIComponent(u.username) !== "rikaz_bank_prod_login"
    )
      throw new Error("database_target_refused");
    return connection;
  }
  if (
    environment !== "test" ||
    !/^(?:db\.czoaudsfbinpkwqsmhrd\.supabase\.co|[a-z0-9-]+(?:\.[a-z0-9-]+)?\.pooler\.supabase\.com)$/.test(
      u.hostname,
    )
  )
    throw new Error("database_target_refused");
  if (
    u.hostname.endsWith(".pooler.supabase.com") &&
    !decodeURIComponent(u.username).endsWith(".czoaudsfbinpkwqsmhrd")
  )
    throw new Error("database_target_refused");
  return connection;
}
/** @param {string} connection @param {string | undefined} [ca] @param {'test'|'production'} [environment] @returns {import('../../src/lib/banking/sync.server').SyncRpc} */
export function databaseRpc(connection, ca, environment = "test") {
  const target = validateDatabaseTarget(connection, environment);
  if (environment === "production" && !ca?.includes("-----BEGIN CERTIFICATE-----"))
    throw new Error("production_database_ca_required");
  const sql = postgres(target, {
    ssl: {
      rejectUnauthorized: true,
      servername: new URL(target).hostname,
      ...(ca ? { ca } : {}),
    },
    max: 1,
    connect_timeout: 10,
    idle_timeout: 2,
    prepare: false,
  });
  return async (name, args) => {
    const fields = Object.hasOwn(specs, name) ? specs[name] : undefined;
    if (!fields || Object.keys(args).some((k) => !fields.some(([key]) => key === k)))
      throw new Error("rpc_refused");
    try {
      const result = await sql.begin(async (tx) => {
        if (environment === "production") {
          const tls = await tx`select ssl from pg_stat_ssl where pid=pg_backend_pid()`;
          if (tls[0]?.ssl !== true) throw new Error("database_tls_required");
        }
        // Refuse using a broad postgres/service credential even if SET ROLE would hide it.
        const login =
          await tx`select rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication,
      exists(select 1 from pg_roles reachable
        where reachable.rolname not in (session_user, 'rikaz_bank_worker')
          and pg_has_role(session_user, reachable.oid, 'MEMBER')) as unexpected_membership
      from pg_roles where rolname=session_user`;
        // NOINHERIT does not prevent SET ROLE. Refuse indirect and non-inherited memberships too.
        if (
          !login[0] ||
          login[0].rolsuper ||
          login[0].rolbypassrls ||
          login[0].rolcreaterole ||
          login[0].rolcreatedb ||
          login[0].rolreplication ||
          login[0].unexpected_membership !== false
        )
          throw new Error("broad_database_identity_refused");
        await tx.unsafe("set local role rikaz_bank_worker");
        const query = `select public.${name}(${fields.map(([key, cast], i) => `${key} => $${i + 1}::${cast}`).join(",")}) as result`;
        const values = fields.map(([key, cast]) => {
          const value = args[key];
          if (value === undefined || value === null) return null;
          if (cast === "jsonb") return tx.json(JSON.parse(JSON.stringify(value)));
          if (typeof value === "string" || typeof value === "number" || typeof value === "boolean")
            return value;
          throw new Error("rpc_argument_refused");
        });
        const rows = await tx.unsafe(query, values);
        return rows[0]?.result;
      });
      return result;
    } catch (e) {
      const safe = /bank_(?:sync|notify):[a-z_]+/.exec(e instanceof Error ? e.message : "")?.[0];
      throw new Error(safe ?? "database_operation_refused");
    }
  };
}
