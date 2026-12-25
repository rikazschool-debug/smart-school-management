// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, afterAll, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const db = new PGlite();
const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const org = id(1),
  owner = id(2),
  school = id(3),
  branch = id(4),
  other = id(5),
  connection = id(6);
beforeAll(async () => {
  await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 create function public.is_org_owner(uuid) returns boolean language sql as $$ select $1='${org}'::uuid and current_setting('request.jwt.claim.sub',true)='${owner}' $$;
 create function public.section_enabled(uuid,text) returns boolean language sql as $$ select $2='integrations' $$;
 create table schools(id uuid primary key,org_id uuid,is_active boolean);
 insert into schools values('${school}','${org}',true),('${branch}','${org}',true),('${other}','${other}',true);
 create table pg_gateways(id uuid primary key default gen_random_uuid(),org_id uuid,config jsonb,credential_cipher text,configured_by uuid,revision integer default 1,last_test_at timestamptz,last_test_ok boolean default false,last_payment_test_at timestamptz,last_error text,live_verified_revision integer);
 create table pg_events(org_id uuid,gateway_id uuid,actor_id uuid,event text,details jsonb,created_at timestamptz default now());
 create table pg_requests(gateway_id uuid,status text);
 create table pg_school_gateways(gateway_id uuid,school_id uuid);
 create table wf_connections(id uuid,org_id uuid,environment text,revision integer,status text,read_approval jsonb,updated_at timestamptz,wafeq_organization_id text,financial_posting_enabled boolean default false,auth_method text,oauth_client_id text,oauth_client_secret_cipher bytea,oauth_access_cipher bytea,oauth_refresh_cipher bytea,token_expires_at timestamptz,refresh_expires_at timestamptz,scopes text[],sync_enabled boolean);
 insert into wf_connections(id,org_id,environment,revision,status,auth_method,oauth_access_cipher) values('${connection}','${org}','live',1,'pending','oauth','fixture');
 create function public._wf_owner(uuid,uuid) returns boolean language sql as $$select $1='${org}'::uuid and $2='${owner}'::uuid$$;
 create function public._wf_connection_authorize(uuid,uuid,uuid,text) returns boolean language plpgsql as $$begin if not public._wf_owner($2,$1) then raise exception 'scope'; end if;return true;end$$;
 create function public._wf_audit(uuid,uuid,uuid,text,jsonb,jsonb,text) returns boolean language sql as $$select true$$;
 `);
  for (const path of [
    "supabase/vps-migrations/20261225010000_cpay_merchant_profiles.sql",
    "supabase/vps-migrations/20261225010100_wafeq_live_read.sql",
  ])
    await db.exec(readFileSync(path, "utf8"));
}, 45000);
afterAll(async () => {
  await db.close();
});
const profile = (actor: string, schoolId: string, revision: number, action = "save", mid = 101) =>
  db.query("select _cpay_merchant_setup($1,$2,$3,$4,$5,$6,$7,$8)", [
    actor,
    org,
    schoolId,
    revision,
    action,
    mid,
    12,
    "X".repeat(70),
  ]);
it("isolates merchants by org and branch, binds revisions, audits a single test and creates no activation", async () => {
  await expect(profile(other, school, 0)).rejects.toThrow("cpay_access");
  await expect(profile(owner, other, 0)).rejects.toThrow("cpay_scope");
  await profile(owner, school, 0);
  await expect(profile(owner, school, 0)).rejects.toThrow("cpay_stale");
  await expect(profile(owner, branch, 0)).rejects.toThrow(/duplicate key/);
  await profile(owner, branch, 0, "save", 102);
  await profile(owner, school, 1, "probe");
  await expect(profile(owner, school, 1, "probe")).rejects.toThrow("cpay_wait");
  await profile(owner, school, 1, "passed");
  await expect(profile(owner, school, 1, "passed")).rejects.toThrow("cpay_stale");
  await expect(db.exec("update pg_gateways set live_verified_revision=1")).rejects.toThrow(
    "cpay_profile_locked",
  );
  const r = await db.query(
    "select (select count(*)::int from pg_school_gateways) as active, (select count(*)::int from pg_events) as events, (select count(*)::int from pg_requests) as payments,has_function_privilege('authenticated','public._cpay_merchant_setup(uuid,uuid,uuid,integer,text,bigint,bigint,text)','execute') as exposed",
  );
  expect(r.rows[0]).toEqual({ active: 0, events: 4, payments: 0, exposed: false });
});
it("requires an expiring approval, owner, exact organization, resource and revision", async () => {
  const grant = (origin: string, resource = "accounts", actor = owner) =>
    db.query(
      "select _wf_read_approve($1,$2,$3,1,'facility',array[$4::text],now()+interval '1 day',$5)",
      [actor, org, connection, resource, origin],
    );
  const origin = "https://app.kalmalki.com";
  await expect(grant(origin, "accounts", other)).rejects.toThrow("scope");
  await expect(grant("https://elsewhere.invalid")).rejects.toThrow("invalid_read_approval");
  await expect(grant(origin, "webhooks")).rejects.toThrow("invalid_read_resources");
  await grant(origin);
  const read = (target = "facility", rev = 1) =>
    db.query("select _wf_read_check($1,$2,$3,$4,'accounts','sync')", [
      owner,
      connection,
      rev,
      target,
    ]);
  await read();
  await expect(read("other")).rejects.toThrow("organization_read_changed");
  await expect(read("facility", 2)).rejects.toThrow("read_approval_required");
  await db.exec("update wf_connections set oauth_client_id='new-client'");
  await expect(read()).rejects.toThrow("read_approval_required");
  expect(
    (
      await db.query(
        "select oauth_access_cipher is null as clear,financial_posting_enabled as post from wf_connections",
      )
    ).rows[0],
  ).toEqual({ clear: true, post: false });
});
