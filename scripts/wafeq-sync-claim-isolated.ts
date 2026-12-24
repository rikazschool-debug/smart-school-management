// Isolated regression: one unavailable sync queue row must not block valid connections behind it.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const good = "00000000-0000-4000-8000-000000000001",
  bad = "00000000-0000-4000-8000-000000000002",
  actor = "00000000-0000-4000-8000-000000000003";
await db.exec(`create role anon; create role authenticated; create role service_role;
create table wf_connections(id uuid primary key,org_id uuid,status text,revision int,wafeq_organization_id text,read_approval jsonb);
create table wf_sync_queue(connection_id uuid primary key,requested_at timestamptz,next_attempt_at timestamptz,attempts int,lease uuid,lease_until timestamptz,last_run_at timestamptz,actor uuid,last_error text);
create function _wf_read_check(uuid,uuid,int,text,text,text) returns jsonb language plpgsql as $$begin if $2='${bad}'::uuid then raise exception 'read_approval_required'; end if; return jsonb_build_object('id','approval','approvedBy',$1,'resources',jsonb_build_array('accounts','oauth')); end$$;
insert into wf_connections values('${bad}','${bad}','connected',1,'bad',jsonb_build_object('approvedBy','${actor}')),('${good}','${good}','connected',1,'good',jsonb_build_object('approvedBy','${actor}'));
insert into wf_sync_queue values('${bad}',now()-interval '2 minutes',now()-interval '1 minute',0,null,null,null,null,null),('${good}',now()-interval '1 minute',now()-interval '1 minute',0,null,null,null,null,null);`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261218221032_1c69817b-0594-4e6d-bd52-3898a9c48c30.sql",
    "utf8",
  ),
);
await db.exec(
  readFileSync(
    "supabase/migrations/20261218223138_89dc9213-0d76-448f-9f6b-2d5eec937a2e.sql",
    "utf8",
  ),
);
const claim = (await db.query<{ c: Record<string, unknown> }>("select _wf_sync_claim() c")).rows[0]
  ?.c;
const badRow = (
  await db.query<Record<string, unknown>>(
    "select attempts,last_error,lease from wf_sync_queue where connection_id=$1",
    [bad],
  )
).rows[0];
if (
  claim?.["connection"] !== good ||
  badRow?.["attempts"] !== 1 ||
  badRow?.["last_error"] !== "read_authority_unavailable" ||
  badRow?.["lease"] !== null
)
  throw new Error(JSON.stringify({ claim, badRow }));
console.log(
  "PASS retired or unauthorized row is deferred while the next valid connection is claimed",
);
if (JSON.stringify(claim?.["resources"]) !== JSON.stringify(["accounts"]))
  throw new Error("resource_filter_failed");
console.log("PASS only supported approved resources are claimed");
await db.exec(
  `update wf_sync_queue set lease=null,lease_until=null,next_attempt_at=now()-interval '1 minute',attempts=7 where connection_id='${bad}';`,
);
await db.query("select _wf_sync_claim()");
const exhausted = (
  await db.query<{ attempts: number; stopped: boolean }>(
    "select attempts,next_attempt_at='infinity'::timestamptz stopped from wf_sync_queue where connection_id=$1",
    [bad],
  )
).rows[0];
if (exhausted?.attempts !== 8 || !exhausted.stopped) throw new Error("retry_limit_failed");
console.log("PASS unavailable approval stops after eight attempts");
await db.exec(`update wf_sync_queue set next_attempt_at=now()-interval '1 minute',attempts=0 where connection_id='${bad}';
create or replace function _wf_read_check(uuid,uuid,int,text,text,text) returns jsonb language plpgsql as $$begin raise exception 'unexpected_database_failure'; end$$;`);
let raised = false;
try {
  await db.query("select _wf_sync_claim()");
} catch (error) {
  raised = String(error).includes("unexpected_database_failure");
}
if (!raised) throw new Error("unexpected_error_hidden");
console.log("PASS unexpected database failures remain visible");
await db.close();
