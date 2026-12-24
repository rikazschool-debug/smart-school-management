// Disposable PGlite acceptance for the Wafeq phase-02 migration. No connected database or provider is touched.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const migration = process.argv[2];
if (!migration) throw new Error("Migration path required");
const db = new PGlite();
let pass = 0,
  fail = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(ok ? "PASS" : "FAIL", name, ok ? "" : JSON.stringify(detail));
  if (ok) {
    pass++;
  } else {
    fail++;
  }
};
const one = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows[0] as T;
const fails = async (sql: string, params: unknown[] = []) => {
  try {
    await db.query(sql, params);
    return false;
  } catch {
    return true;
  }
};
const owner = "11111111-1111-1111-1111-111111111111",
  other = "22222222-2222-2222-2222-222222222222";
const org1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  org2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const school1 = "cccccccc-cccc-cccc-cccc-cccccccccccc",
  school2 = "dddddddd-dddd-dddd-dddd-dddddddddddd";
try {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create table public.organizations(id uuid primary key,is_active boolean default true);
    create table public.schools(id uuid primary key,org_id uuid,name text,kind text default 'school',is_active boolean default true);
    create table public.sf_events(id uuid primary key,org_id uuid,school_id uuid);
    create table public.sf_outbox(event_id uuid primary key,state text default 'blocked',payload jsonb);
    create table public.sf_settings(org_id uuid primary key,mode text);
    create function public._perm_owner(_uid uuid,_org uuid) returns boolean language sql as $$select _uid='${owner}'::uuid$$;
    create function public.perm_scope(_org uuid,_uid uuid,_section text,_action text) returns text language sql as $$select case when _uid='${owner}'::uuid then 'org' when _uid='${other}'::uuid and _section='wafeq' and _action in('view','sync','reconcile') then 'branch' end$$;
    create function public._perm_catalog_v_bank07_finance() returns jsonb language sql as $$select jsonb_build_object('sections',jsonb_build_array(jsonb_build_object('key','procurement','actions',jsonb_build_array('view'))))$$;
    create function public._perm_valid_pre_bank89_cloud(_section text,_action text,_scope text) returns boolean language sql as $$select _section='procurement'$$;
    create schema extensions; create schema vault; create schema auth;
    create function auth.uid() returns uuid language sql as $$select '${owner}'::uuid$$;
  `);
  const sql = readFileSync(migration, "utf8");
  await db.exec(sql);
  await db.exec(`
    create or replace function public._wf_crypt(_value text) returns bytea language sql as $$select convert_to(coalesce(_value,''),'UTF8')$$;
    create or replace function public._wf_decrypt(_value bytea) returns text language sql as $$select convert_from(_value,'UTF8')$$;
  `);
  check(
    "01 ten connector tables created",
    Number(
      (
        await one<{ n: number }>(
          "select count(*) n from information_schema.tables where table_schema='public' and table_name like 'wf_%'",
        )
      ).n,
    ) === 10,
  );
  check(
    "02 authenticated has no direct table privilege",
    Number(
      (
        await one<{ n: number }>(
          "select count(*) n from information_schema.role_table_grants where grantee='authenticated' and table_schema='public' and table_name like 'wf_%'",
        )
      ).n,
    ) === 0,
  );
  await db.query("insert into organizations values($1,true),($2,true)", [org1, org2]);
  await db.query(
    "insert into schools values($1,$2,'مدرسة 1','school',true),($3,$4,'مدرسة 2','branch',true)",
    [school1, org1, school2, org1],
  );
  const connection = (
    await one<{ id: string }>("select _wf_connection_save($1,$2,null,$3,$4,null,$5) id", [
      owner,
      org1,
      { name: "Demo", environment: "demo", auth_method: "api_key" },
      "secret-key",
      "whsec_test",
    ])
  ).id;
  check("03 owner saves API key connection", !!connection);
  const safe = await one<{ overview: Record<string, unknown> }>("select wf_overview($1) overview", [
    org1,
  ]);
  check(
    "04 safe overview never returns credentials",
    !JSON.stringify(safe).includes("secret-key") && !JSON.stringify(safe).includes("cipher"),
  );
  check(
    "05 other org cannot save connection",
    await fails("select _wf_connection_save($1,$2,null,$3,$4,null,null)", [
      other,
      org2,
      { name: "Bad", environment: "test", auth_method: "api_key" },
      "x",
    ]),
  );
  await db.query("select _wf_record_test($1,$2,1,true,'connected',null,$3)", [
    owner,
    connection,
    { id: "worg-1", name: "Wafeq demo" },
  ]);
  check(
    "06 connected only after verified organization",
    (await one<{ status: string }>("select status from wf_connections where id=$1", [connection]))
      .status === "connected",
  );
  const second = (
    await one<{ id: string }>("select _wf_connection_save($1,$2,null,$3,$4,null,null) id", [
      owner,
      org2,
      { name: "Second", environment: "demo", auth_method: "api_key" },
      "x",
    ])
  ).id;
  await db.query("select _wf_record_test($1,$2,1,true,'connected',null,$3)", [
    owner,
    second,
    { id: "worg-1" },
  ]);
  const secondState = await one<{ status: string; ext: string | null }>(
    "select status,wafeq_organization_id ext from wf_connections where id=$1",
    [second],
  );
  check(
    "07 same Wafeq organization cannot join another Rikaz group",
    secondState.status === "invalid" && secondState.ext === null,
    secondState,
  );
  check(
    "08 reference sync requires valid resource",
    await fails("select _wf_reference_sync($1,$2,'invoices','[]',now())", [owner, connection]),
  );
  await db.query(
    "select _wf_reference_sync($1,$2,'branches',$3,now()), _wf_reference_sync($1,$2,'cost_centers',$4,now()), _wf_reference_sync($1,$2,'accounts',$5,now()), _wf_reference_sync($1,$2,'tax_rates',$6,now())",
    [
      owner,
      connection,
      [{ id: "br-1", name: "Branch" }],
      [{ id: "cc-1", name_ar: "أ", name_en: "A" }],
      [{ id: "acc-1", name_en: "Cash" }],
      [{ id: "tax-1", rate: 15 }],
    ],
  );
  const link = await one<{ id: string }>("select wf_school_link_save($1,null,$2) id", [
    org1,
    {
      connection_id: connection,
      school_id: school1,
      branch_id: "br-1",
      cost_center_id: "cc-1",
    },
  ]);
  check("09 school link stores official IDs", !!link.id);
  check(
    "10 conflicting school assignment refused",
    await fails("select wf_school_link_save($1,null,$2)", [
      org1,
      { connection_id: connection, school_id: school1, branch_id: "br-1" },
    ]),
  );
  check(
    "11 external branch refused",
    await fails("select wf_school_link_save($1,null,$2)", [
      org1,
      { connection_id: connection, school_id: school2, branch_id: "other" },
    ]),
  );
  check(
    "12 account outside organization refused",
    await fails("select wf_mapping_save($1,null,$2)", [
      org1,
      {
        connection_id: connection,
        category: "payment",
        key: "cash",
        value: { account_id: "other" },
      },
    ]),
  );
  check(
    "13 secret in mappings refused",
    await fails("select wf_mapping_save($1,null,$2)", [
      org1,
      {
        connection_id: connection,
        category: "policy",
        key: "D01",
        value: { api_key: "secret" },
      },
    ]),
  );
  await db.query("select wf_mapping_save($1,null,$2)", [
    org1,
    {
      connection_id: connection,
      category: "payment",
      key: "cash",
      value: { account_id: "acc-1" },
      approved: true,
    },
  ]);
  check(
    "14 valid mapping saved",
    Number((await one<{ n: number }>("select count(*) n from wf_mappings")).n) === 1,
  );
  check(
    "15 all D01–D23 initially incomplete",
    Number(
      (
        await one<{ n: number }>(
          "select jsonb_array_length(wf_readiness($1,$2)->'missing_policies') n",
          [org1, connection],
        )
      ).n,
    ) === 23,
  );
  await db.query("select wf_mapping_save($1,null,$2)", [
    org1,
    {
      connection_id: connection,
      category: "policy",
      key: "D01",
      value: "legal-entity",
      approved: true,
    },
  ]);
  check(
    "16 explicit policy approval reduces missing only one",
    Number(
      (
        await one<{ n: number }>(
          "select jsonb_array_length(wf_readiness($1,$2)->'missing_policies') n",
          [org1, connection],
        )
      ).n,
    ) === 22,
  );
  check(
    "17 financial posting remains false",
    (
      await one<{ enabled: boolean }>(
        "select financial_posting_enabled enabled from wf_connections where id=$1",
        [connection],
      )
    ).enabled === false,
  );
  check(
    "18 worker always disabled",
    (await one<{ enabled: boolean }>("select ((_wf_worker_tick())->>'enabled')::boolean enabled"))
      .enabled === false,
  );
  const operation = await one<{ id: string }>("select _wf_operation_create($1,$2,$3) id", [
    owner,
    connection,
    {
      source_type: "test",
      source_id: "1",
      operation: "unmapped",
      external_id: "test:1",
      request_hash: "abc",
    },
  ]);
  check(
    "19 operation created blocked",
    !!operation.id &&
      (await one<{ state: string }>("select state from wf_operations where id=$1", [operation.id]))
        .state === "blocked",
  );
  check(
    "20 duplicate operation refused",
    await fails("select _wf_operation_create($1,$2,$3)", [
      owner,
      connection,
      {
        source_type: "test",
        source_id: "1",
        operation: "unmapped",
        external_id: "test:1",
        request_hash: "abc",
      },
    ]),
  );
  check(
    "21 nonblocked operation refused in phase 02",
    await fails("select _wf_operation_create($1,$2,$3)", [
      owner,
      connection,
      {
        source_type: "test",
        source_id: "2",
        operation: "invoice.create",
        external_id: "test:2",
        request_hash: "x",
        state: "pending",
      },
    ]),
  );
  const event = {
    id: "evt-1",
    organization_id: "worg-1",
    event_type: "branches.updated",
    created_at: new Date().toISOString(),
  };
  const receive =
    "select _wf_webhook_receive($1,'evt-1','worg-1','branches.updated',now(),$2,'hash')";
  await db.query(receive, [connection, event]);
  const replay = await one<{ duplicate: boolean }>(receive, [connection, event]);
  const eventCount = await one<{ n: number }>("select count(*) n from wf_webhook_events");
  const replayValue =
    (
      replay as unknown as {
        duplicate?: boolean;
        _wf_webhook_receive?: { duplicate?: boolean };
      }
    )._wf_webhook_receive?.duplicate ?? replay.duplicate;
  check("22 webhook replay deduplicated", replayValue === true && Number(eventCount.n) === 1, {
    replay,
    eventCount,
  });
  check(
    "23 wrong webhook organization refused",
    await fails(
      "select _wf_webhook_receive($1,'evt-2','other','branches.updated',now(),$2,'hash')",
      [connection, event],
    ),
  );
  check(
    "24 webhook cannot alter finance",
    Number((await one<{ n: number }>("select count(*) n from sf_outbox")).n) === 0,
  );
  check("25 audit append-only", await fails("delete from wf_audit"));
  const catalog = await one<{ catalog: string }>("select perm_catalog()::text catalog");
  check(
    "26 permission catalog includes Wafeq and old sections",
    catalog.catalog.includes("wafeq") && catalog.catalog.includes("procurement"),
  );
  check(
    "27 Wafeq permission validation bounded",
    (await one<{ ok: boolean }>("select _perm_valid('wafeq','sync','branch') ok")).ok &&
      !(await one<{ ok: boolean }>("select _perm_valid('wafeq','manage','org') ok")).ok,
  );
  console.log(`ISOLATED ${pass}/${pass + fail}`);
  if (fail) process.exitCode = 1;
} finally {
  await db.close();
}
