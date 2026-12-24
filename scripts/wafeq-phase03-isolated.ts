// Disposable PostgreSQL-compatible simulation acceptance, no live data/provider calls.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
let passed = 0;
const owner = "11111111-1111-1111-1111-111111111111",
  staff = "22222222-2222-2222-2222-222222222222",
  org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  org2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  s1 = "cccccccc-cccc-cccc-cccc-cccccccccccc",
  s2 = "dddddddd-dddd-dddd-dddd-dddddddddddd",
  student = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
  ob = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const one = async (sql: string, args: unknown[] = []) =>
  (await db.query<unknown>(sql, args)).rows[0];
const ok = (n: string, v: boolean) => {
  if (!v) throw Error("FAIL " + n);
  passed++;
  console.log("PASS", n);
};
const refused = async (sql: string, args: unknown[] = []) => {
  try {
    await db.query(sql, args);
    return false;
  } catch {
    return true;
  }
};
try {
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;create schema extensions;create schema vault;
 create table organizations(id uuid primary key,is_active boolean default true); create table schools(id uuid primary key,org_id uuid,name text,kind text default 'school',is_active boolean default true);
 create table students(id uuid primary key,school_id uuid);create table sf_events(id uuid primary key,org_id uuid,school_id uuid,action text,subject_id uuid);create table sf_outbox(event_id uuid primary key,state text,payload jsonb);create table sf_settings(org_id uuid primary key,mode text);
 create table sf_obligations(id uuid primary key,student_id uuid,school_id uuid,year_id uuid,term int,kind text,original numeric,amount numeric,status text,due_date date,wafeq_id text,accounting_confirmed boolean);
 create table sf_collections(id uuid primary key,org_id uuid,school_id uuid,student_id uuid,amount numeric,method text,paid_at date,status text,wafeq_id text,accounting_confirmed boolean);
 create table sf_allocations(collection_id uuid,obligation_id uuid,amount numeric);create table sf_applied(obligation_id uuid,amount numeric,snapshot jsonb,active boolean);
 create table sf_pending_transfers(id uuid,collection_id uuid,status text,decided_by uuid);
 create table sf_carries(id uuid,org_id uuid,source_school_id uuid,source_year_id uuid,obligation_id uuid,amount numeric,direction text);
 create table bank_collection_links(collection_id uuid,transaction_id uuid);create table bank_receipt_groups(transaction_id uuid,org_id uuid,status text,approved_by uuid);create table bank_transaction_matches(transaction_id uuid,status text);
 create function _sf_balance(_id uuid) returns jsonb language sql as $$select jsonb_build_object('net',amount) from sf_obligations where id=_id$$;
 create table sf_credit_moves(id uuid,org_id uuid,student_id uuid,amount numeric,kind text,method text,source_obligation_id uuid,target_obligation_id uuid,created_at timestamptz);
 create table pc_expenses(id uuid,org_id uuid,benefit_school_id uuid,total numeric,net numeric,vat numeric,status text,purchase_date date,own_funds boolean,corrects_id uuid,rev int);
 create table pc_expense_lines(expense_id uuid,description text,net numeric,vat numeric,total numeric,ord int);
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid',true)::uuid$$;
 create function _perm_owner(_uid uuid,_org uuid) returns boolean language sql as $$select _uid='${owner}'$$;
 create function is_org_owner(_org uuid) returns boolean language sql as $$select auth.uid()='${owner}'$$;
 create function section_enabled(_org uuid,_section text) returns boolean language sql as $$select true$$;
 create function perm_scope(_org uuid,_uid uuid,_section text,_action text) returns text language sql as $$select case when _uid='${owner}' then 'org' when _uid='${staff}' and _action in('view','reconcile') then 'branch' end$$;
 create function _perm_allows_user(_school uuid,_uid uuid,_section text,_action text) returns boolean language sql as $$select _uid='${owner}' or (_uid='${staff}' and _school='${s1}' and _action in('view','reconcile','approve'))$$;
 create function perm_allows(_school uuid,_section text,_action text) returns boolean language sql as $$select _perm_allows_user(_school,auth.uid(),_section,_action)$$;
 create function _perm_catalog_v_bank07_finance() returns jsonb language sql as $$select '{"sections":[{"key":"student_finance","actions":["view","collect"],"labels":{}}]}'::jsonb$$;
 create function _perm_valid_pre_bank89_cloud(_section text,_action text,_scope text) returns boolean language sql as $$select _section='student_finance' and _action in('view','collect')$$;
 create function extensions.digest(_input text,_type text) returns bytea language sql as $$select decode(md5(_input),'hex')$$;
 `);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261213154410_1145f263-2936-4a4c-83bb-50483694f52c.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/migrations/20261213154556_0e2ff913-fd59-4810-8c55-b945c28e7345.sql",
      "utf8",
    ),
  );
  await db.exec(
    `create or replace function _wf_crypt(_value text) returns bytea language sql as $$select convert_to(_value,'UTF8')$$;create or replace function _wf_decrypt(_value bytea) returns text language sql as $$select convert_from(_value,'UTF8')$$;`,
  );
  await db.exec(readFileSync("db/wafeq-phase03.sql", "utf8"));
  await db.exec(readFileSync("db/wafeq-phase03-completion.sql", "utf8"));
  await db.query("select set_config('test.uid',$1,false)", [owner]);
  await db.query("insert into organizations values($1,true),($2,true)", [org, org2]);
  await db.query(
    "insert into schools values($1,$3,'One','school',true),($2,$3,'Two','school',true)",
    [s1, s2, org],
  );
  await db.query("insert into students values($1,$2)", [student, s1]);
  await db.query(
    "insert into sf_obligations values($1,$2,$3,$3,1,'tuition',100,80,'pending','2026-12-13',null,false)",
    [ob, student, s1],
  );
  const c = (
    await one("select _wf_connection_save($1,$2,null,$3,'synthetic',null,null) id", [
      owner,
      org,
      { name: "Synthetic", environment: "demo", auth_method: "api_key" },
    ])
  ).id;
  const other = (
    await one("select _wf_connection_save($1,$2,null,$3,'synthetic',null,null) id", [
      owner,
      org2,
      { name: "Other", environment: "demo", auth_method: "api_key" },
    ])
  ).id;
  ok(
    "connection substitution rejected",
    await refused("select _wf_connection_authorize($1,$2,$3,'manage')", [owner, org, other]),
  );
  ok(
    "branch delegate cannot fetch shared contacts",
    await refused("select _wf_connection_authorize($1,$2,$3,'sync')", [staff, org, c]),
  );
  ok(
    "payment mapping rejects bank resource ID",
    await refused("select wf_mapping_save($1,null,$2)", [
      org,
      {
        connection_id: c,
        category: "payment",
        key: "cash",
        value: { account_id: "bank1" },
      },
    ]),
  );
  await db.query("select _wf_reference_sync($1,$2,'accounts',$3,now())", [
    owner,
    c,
    [
      {
        id: "account1",
        is_payment_enabled: true,
        modified_ts: "2026-12-13T00:00:00Z",
      },
    ],
  ]);
  await db.query("select wf_mapping_save($1,null,$2)", [
    org,
    {
      connection_id: c,
      category: "payment",
      key: "cash",
      value: { account_id: "account1" },
    },
  ]);
  ok(
    "payment account validated",
    Number((await one("select count(*) n from wf_mappings where category='payment'")).n) === 1,
  );
  ok(
    "overlapping maps rejected",
    await refused("select wf_mapping_save($1,null,$2)", [
      org,
      {
        connection_id: c,
        category: "payment",
        key: "cash",
        value: { account_id: "account1" },
        effective_from: "2026-12-14",
      },
    ]),
  );
  await db.query("select _wf_reference_sync($1,$2,'accounts',$3,now())", [
    owner,
    c,
    [{ id: "account2", name: "second", modified_ts: "2026-12-13T00:00:00Z" }],
  ]);
  ok(
    "partial reference sync does not erase old rows",
    Number((await one("select count(*) n from wf_reference")).n) === 2,
  );
  await db.query("select _wf_reference_sync($1,$2,'accounts',$3,now()-interval '1 day')", [
    owner,
    c,
    [{ id: "account2", name: "older", modified_ts: "2026-12-12T00:00:00Z" }],
  ]);
  ok(
    "older event cannot replace latest reference",
    (await one("select payload->>'name' n from wf_reference where external_id='account2'")).n ===
      "second",
  );
  const projection = (
    await one("select wf_preview_source($1,$2,'sf_obligations',$3) p", [org, c, ob])
  ).p;
  ok(
    "source preserves original and approved amount",
    projection.source.original === 100 && projection.source.amount === 80,
  );
  ok("preview cannot enable real posting", projection.real_posting_enabled === false);
  const args = [
    owner,
    org,
    c,
    "sf_obligations",
    ob,
    projection.source_hash,
    "invoice.create",
    { _simulation_blockers: ["policies_missing"] },
    projection.mapping_snapshot,
  ];
  const operation = (await one("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9) id", args)).id;
  const replay = (await one("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9) id", args)).id;
  ok("same fact replays same operation", operation === replay);
  ok(
    "different request hash cannot change prepared payload",
    (
      await one("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9) id", [
        ...args.slice(0, 7),
        { amount: 999 },
        {},
      ])
    ).id === operation,
  );
  await db.query("update sf_obligations set amount=70 where id=$1", [ob]);
  ok(
    "changed source hash rejected",
    await refused("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9)", args),
  );
  await db.query("update sf_obligations set amount=80 where id=$1", [ob]);
  ok(
    "tampered map snapshot refused",
    await refused("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9)", [
      ...args.slice(0, 8),
      { school_link: { approved: true }, mappings: [] },
    ]),
  );
  const claim = (await one("select _wf_sim_claim($1,$2,$3,$4) p", [owner, org, c, operation])).p;
  ok("simulation increments fencing token", claim.fence === 1);
  ok(
    "claim retains permanent request identity",
    !!claim.idempotency_key && claim.operation === "invoice.create",
  );
  ok(
    "concurrent second claim rejected",
    await refused("select _wf_sim_claim($1,$2,$3,$4)", [owner, org, c, operation]),
  );
  ok(
    "stale completion rejected",
    await refused("select _wf_sim_finish($1,$2,$3,$4,0,'succeeded',$5,0)", [
      owner,
      org,
      c,
      operation,
      {},
    ]),
  );
  await db.query("update wf_operations set lease_until=now()-interval '1 second' where id=$1", [
    operation,
  ]);
  ok(
    "expired lease cannot complete",
    await refused("select _wf_sim_finish($1,$2,$3,$4,1,'succeeded',$5,0)", [
      owner,
      org,
      c,
      operation,
      {},
    ]),
  );
  ok(
    "expired claim recovers as unknown",
    (await one("select wf_sim_recover($1,$2) n", [org, c])).n === 1,
  );
  ok(
    "unknown is never blindly resent",
    await refused("select _wf_sim_claim($1,$2,$3,$4)", [owner, org, c, operation]),
  );
  await db.query("select wf_operation_review($1,$2,$3,$4)", [
    org,
    c,
    operation,
    "Synthetic review",
  ]);
  ok(
    "review does not mark external success",
    (
      await one("select state,wafeq_id,simulation_state from wf_operations where id=$1", [
        operation,
      ])
    ).state === "blocked",
  );
  await db.query("select set_config('test.uid',$1,false)", [staff]);
  ok(
    "delegated approve granted on own school",
    (await one("select _sf_ok($1,'approve') ok", [s1])).ok === true,
  );
  ok(
    "delegated approve denied in other school",
    (await one("select _sf_ok($1,'approve') ok", [s2])).ok === false,
  );
  ok(
    "approval grant does not create collection privilege",
    (await one("select _sf_ok($1,'collect') ok", [s1])).ok === false,
  );
  const own = (await one("select wf_details($1,$2) p", [org, c])).p;
  ok("branch delegate reads own operation", own.operations.length === 1);
  ok(
    "delegate sees no shared references or audit",
    own.reference.length === 0 &&
      (await one("select wf_audit_list($1,$2) p", [org, c])).p.length === 0,
  );
  await db.query("update wf_operations set school_id=$1 where id=$2", [s2, operation]);
  ok(
    "sibling operations filtered",
    (await one("select wf_details($1,$2) p", [org, c])).p.operations.length === 0,
  );
  ok(
    "sibling source inaccessible",
    await refused("select wf_preview_source($1,$2,'sf_obligations',$3)", [org2, c, ob]),
  );
  await db.query("select set_config('test.uid',$1,false)", [owner]);
  await db.query("select _wf_record_test($1,$2,1,true,'connected',null,$3)", [
    owner,
    c,
    { id: "demo" },
  ]);
  const evt = [c, "evt", "demo", "invoices.updated", "2026-12-13T00:00:00Z", { id: "evt" }, "one"];
  await db.query("select _wf_webhook_receive($1,$2,$3,$4,$5,$6,$7)", evt);
  ok(
    "webhook duplicate acknowledged",
    (await one("select _wf_webhook_receive($1,$2,$3,$4,$5,$6,$7) p", evt)).p.duplicate === true,
  );
  ok(
    "conflicting signed event rejected",
    await refused("select _wf_webhook_receive($1,$2,$3,$4,$5,$6,$7)", [
      ...evt.slice(0, 6),
      "other",
    ]),
  );
  ok(
    "wrong webhook organization rejected",
    await refused("select _wf_webhook_receive($1,$2,$3,$4,$5,$6,$7)", [
      c,
      "evt2",
      "other",
      "invoices.updated",
      "2026-12-13T00:00:00Z",
      {},
      "x",
    ]),
  );
  ok(
    "financial gate hard false",
    (await one("select financial_posting_enabled v from wf_connections where id=$1", [c])).v ===
      false,
  );
  ok(
    "cannot enable financial posting",
    await refused("update wf_connections set financial_posting_enabled=true where id=$1", [c]),
  );
  ok("worker remains disabled", (await one("select _wf_worker_tick() p")).p.enabled === false);
  ok("audit immutable", await refused("delete from wf_audit"));
  ok(
    "new internal helpers denied to authenticated",
    (
      await one(
        "select has_function_privilege('authenticated','_wf_sim_claim(uuid,uuid,uuid,uuid)','EXECUTE') v",
      )
    ).v === false,
  );
  ok(
    "all wf tables retain RLS",
    (
      await one(
        "select bool_and(relrowsecurity) v from pg_class where relnamespace='public'::regnamespace and relname like 'wf_%' and relkind='r'",
      )
    ).v === true,
  );
  ok(
    "narrow approve catalog registered",
    JSON.stringify((await one("select perm_catalog() p")).p).includes("approve"),
  );
  const denied = (
    await one("select wf_checked_call($1,$2,$3,$4) p", [
      org,
      c,
      "wf_preview_source",
      { _type: "sf_obligations", _id: "invalid-uuid" },
    ])
  ).p;
  ok("rejected subtransaction returns generic refusal", denied.ok === false);
  ok(
    "rejected audit survives rollback",
    (await one("select count(*)::int n from wf_audit where action='request.denied'")).n === 1,
  );
  ok(
    "unsupported checked call never executes",
    (await one("select wf_checked_call($1,$2,$3,$4) p", [org, c, "sf_collect", {}])).p.ok === false,
  );
  ok(
    "event consumer stores review without changing balances",
    (await one("select _wf_event_review($1,$2) p", [c, "evt"])).p.state === "needs_review",
  );
  ok(
    "event consumer duplicate is idempotent",
    (await one("select _wf_event_review($1,$2) p", [c, "evt"])).p.duplicate === true,
  );
  ok(
    "event processed only once",
    (await one("select attempts n from wf_webhook_events where event_id='evt'")).n === 1,
  );
  await db.query(
    "update wf_operations set simulation_state='unknown',request_payload=$2 where id=$1",
    [operation, { external_id: "fact", amount: "80", _document_kind: "invoice" }],
  );
  const fence = (await one("select fence from wf_operations where id=$1", [operation])).fence;
  ok(
    "synthetic recovery requires whole payload",
    await refused("select _wf_sim_resolve($1,$2,$3,$4,$5,$6)", [
      owner,
      org,
      c,
      operation,
      Number(fence) - 1,
      {},
    ]),
  );
  const recovered = (
    await one("select _wf_sim_resolve($1,$2,$3,$4,$5,$6) p", [
      owner,
      org,
      c,
      operation,
      fence,
      {
        id: "synthetic-proved",
        organization_id: "demo",
        _kind: "invoice",
        external_id: "fact",
        amount: "80",
      },
    ])
  ).p;
  ok("synthetic recovery persists under current fence", recovered === true);
  ok(
    "recovery does not confirm external accounting",
    (
      await one("select wafeq_id,state,simulation_state from wf_operations where id=$1", [
        operation,
      ])
    ).wafeq_id === null,
  );
  if (process.argv.includes("--phase04")) {
    const { verifyWafeqV4 } = await import("./lib/wafeq-v4-isolated");
    passed += await verifyWafeqV4(db, owner, staff, org, c);
  }
  console.log(`ISOLATED ${passed}/${passed}`);
} finally {
  await db.close();
}
