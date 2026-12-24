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

  const schema = JSON.parse(readFileSync("/tmp/wafeq-final/backup/data-schema.json", "utf8"));
  const q = (s: string) => '"' + s.replaceAll('"', '""') + '"';
  for (const [name, labels] of Object.entries<string[]>(schema.enums))
    await db.exec(
      `create type public.${q(name)} as enum (${labels.map((v) => "'" + v.replaceAll("'", "''") + "'").join(",")})`,
    );
  for (const [name, t] of Object.entries<unknown>(schema.tables)) {
    if (name.startsWith("wf_")) continue;
    const exists = (await db.query("select to_regclass($1) r", ["public." + name])).rows[0]?.r;
    if (!exists)
      await db.exec(
        `create table public.${q(name)} (${t.columns.map((c) => `${q(c.name)} ${c.type}`).join(",")}${t.pk.length ? `,primary key(${t.pk.map(q).join(",")})` : ""})`,
      );
    else
      for (const c of t.columns)
        await db.exec(
          `alter table public.${q(name)} add column if not exists ${q(c.name)} ${c.type}`,
        );
  }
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
  const { readdirSync } = await import("node:fs");
  for (const file of readdirSync("supabase/migrations").sort()) {
    if (file < "20261213182319" || file > "20261214103000") continue;
    const sql = readFileSync("supabase/migrations/" + file, "utf8");
    if (!sql.includes("wf_")) continue;
    console.log("APPLY", file);
    await db.exec(sql);
  }
  await db.exec(readFileSync("db/wafeq-final/tax-sync.sql", "utf8"));
  console.log("PASS full tax/sync migration");
  await db.exec(readFileSync("db/wafeq-final/read-approval.sql", "utf8"));
  console.log("PASS full read-approval migration");
  console.log("FINAL_MIGRATIONS 2/2");
  const { writeFileSync, mkdirSync } = await import("node:fs");
  const checks: string[] = [];
  const check = (name: string, v: boolean) => {
    if (!v) throw new Error("FAIL " + name);
    checks.push(name);
    console.log("PASS", name);
  };
  const one = async (sql: string, args: unknown[] = []) =>
    (await db.query<unknown>(sql, args)).rows[0];
  const refused = async (sql: string, args: unknown[] = []) => {
    try {
      await db.query(sql, args);
      return false;
    } catch {
      return true;
    }
  };
  await db.query("select set_config('test.uid',$1,false)", [owner]);
  await db.query("insert into organizations(id,is_active) values($1,true),($2,true)", [org, org2]);
  await db.query(
    "insert into schools(id,org_id,name,kind,is_active) values($1,$3,'One','school',true),($2,$3,'Two','school',true)",
    [s1, s2, org],
  );
  await db.exec(`create unique index if not exists test_notify_unique on notifications(user_id,dedupe_key);
 create function public._notify(uuid,uuid,text,text,text,text,text) returns void language sql as $$insert into notifications(id,user_id,kind,title,dedupe_key) values(gen_random_uuid(),$1,$3,$4,$7) on conflict(user_id,dedupe_key) do nothing$$;`);
  await db.query(
    "insert into memberships(id,org_id,user_id,role,is_active) values(gen_random_uuid(),$1,$2,'org_owner',true)",
    [org, owner],
  );
  const c = (
    await one("select _wf_connection_save($1,$2,null,$3,'synthetic_final',null,null) id", [
      owner,
      org,
      { name: "Isolated final", environment: "demo", auth_method: "api_key" },
    ])
  ).id;
  await db.query("select _wf_record_test($1,$2,1,true,'connected',null,$3)", [
    owner,
    c,
    { id: "demo", name: "Local only" },
  ]);
  const grant = (actor: string, expiry: string | null) =>
    one(
      "select _wf_read_approve($1,$2,$3,1,'demo',array['organization','accounts','oauth'],$4::timestamptz,'https://rikaz.test') a",
      [actor, org, c, expiry],
    );
  check(
    "nonowner cannot grant approval",
    await refused(
      "select _wf_read_approve($1,$2,$3,1,'demo',array['accounts'],now()+interval '1 day','https://rikaz.test')",
      [staff, org, c],
    ),
  );
  for (const days of [1, 7, 30, 90, 180, 365]) {
    const expiry = new Date(Date.now() + days * 86400000).toISOString();
    const a = (await grant(owner, expiry)).a;
    check(
      "fixed approval " + days + " days",
      a.duration === "fixed" && new Date(a.expiresAt).toISOString() === expiry,
    );
  }
  await grant(owner, new Date(Date.now() + 12 * 3600000).toISOString());
  await db.query("update wf_connections set sync_enabled=true where id=$1", [c]);
  await db.query("select _wf_sync_schedule()");
  await db.query("select _wf_sync_schedule()");
  check(
    "7-day and 24-hour alerts deduplicated",
    Number(
      (await one("select count(*) n from notifications where dedupe_key like 'wf-approval-exp-%'"))
        .n,
    ) === 2,
  );
  await db.query(
    "update wf_connections set read_approval=jsonb_set(read_approval,'{expiresAt}',to_jsonb((now()-interval '1 second')::text)) where id=$1",
    [c],
  );
  await db.query("select _wf_sync_schedule()");
  await db.query("select _wf_sync_schedule()");
  check(
    "expiry alerts deduplicated",
    Number(
      (
        await one(
          "select count(*) n from notifications where dedupe_key like 'wf-approval-expired-%'",
        )
      ).n,
    ) === 1,
  );
  check(
    "expired approval refuses reads",
    await refused("select _wf_read_check($1,$2,1,'demo','accounts','sync')", [owner, c]),
  );
  const a = (await grant(owner, null)).a;
  check(
    "until revoked requires explicit marker and null",
    a.duration === "until_revoked" && a.expiresAt === null,
  );
  check(
    "continuous scoped read succeeds",
    (await one("select _wf_read_check($1,$2,1,'demo','accounts','sync') a", [owner, c])).a.id ===
      a.id,
  );
  for (const [label, revision, organization, resource, action] of [
    ["changed revision", 2, "demo", "accounts", "sync"],
    ["null revision", null, "demo", "accounts", "sync"],
    ["wrong organization", 1, "other", "accounts", "sync"],
    ["unapproved resource", 1, "demo", "items", "sync"],
    ["null action", 1, "demo", "accounts", null],
    ["null resource", 1, "demo", null, "sync"],
  ] as const)
    check(
      label + " refused",
      await refused("select _wf_read_check($1,$2,$3,$4,$5,$6)", [
        owner,
        c,
        revision,
        organization,
        resource,
        action,
      ]),
    );
  await db.query("update wf_connections set read_approval=read_approval-'duration' where id=$1", [
    c,
  ]);
  check(
    "legacy missing expiry is not indefinite",
    await refused("select _wf_read_check($1,$2,1,'demo','accounts','sync')", [owner, c]),
  );
  await grant(owner, null);
  await db.query("update wf_connections set read_approval=read_approval-'revision' where id=$1", [
    c,
  ]);
  check(
    "approval missing revision refused",
    await refused("select _wf_read_check($1,$2,1,'demo','accounts','sync')", [owner, c]),
  );
  await grant(owner, null);
  check(
    "nonowner cannot revoke",
    await refused("select _wf_read_revoke($1,$2,$3)", [staff, org, c]),
  );
  await db.query("select _wf_read_revoke($1,$2,$3)", [owner, org, c]);
  check(
    "revocation stops later reads",
    await refused("select _wf_read_check($1,$2,1,'demo','accounts','sync')", [owner, c]),
  );
  await grant(owner, null);
  await db.query(
    "update wf_sync_queue set next_attempt_at=now()-interval '1 second' where connection_id=$1",
    [c],
  );
  const lease = (await one("select _wf_sync_claim() a")).a;
  await db.query("select _wf_sync_finish($1,$2,false,'retry_after:120')", [c, lease.lease]);
  check(
    "provider Retry-After retained",
    Number(
      (
        await one(
          "select extract(epoch from next_attempt_at-now()) n from wf_sync_queue where connection_id=$1",
          [c],
        )
      ).n,
    ) >= 119,
  );
  check(
    "stale worker lease refused",
    await refused("select _wf_sync_finish($1,$2,true,null)", [c, crypto.randomUUID()]),
  );
  await db.query(
    "update wf_sync_queue set next_attempt_at=now()-interval '1 second' where connection_id=$1",
    [c],
  );
  const l2 = (await one("select _wf_sync_claim() a")).a;
  await db.query("select _wf_sync_finish($1,$2,true,null)", [c, l2.lease]);
  check(
    "success schedules ten-minute read",
    Number(
      (
        await one(
          "select extract(epoch from next_attempt_at-now()) n from wf_sync_queue where connection_id=$1",
          [c],
        )
      ).n,
    ) >= 599,
  );
  check(
    "reading never enables posting",
    (await one("select financial_posting_enabled p from wf_connections where id=$1", [c])).p ===
      false,
  );
  await db.query(
    "insert into students(id,school_id,national_id,status,full_name) values($1,$2,'1234567891','active','Isolated student')",
    [student, s1],
  );
  await db.query("select wf_tax_identity_set($1,$2,$3,'saudi','Verified local identity')", [
    org,
    c,
    student,
  ]);
  check(
    "owner verifies citizenship",
    (await one("select education_tax_citizenship c from students where id=$1", [student])).c ===
      "saudi",
  );
  check(
    "direct verification change refused",
    await refused("update students set education_tax_citizenship='non_saudi' where id=$1", [
      student,
    ]),
  );
  await db.query("select set_config('rikaz.tax_identity',$1,false)", [student]);
  await db.exec("grant update,select on students to authenticated;set role authenticated");
  check(
    "forged session flag cannot bypass owner RPC",
    await refused("update students set education_tax_citizenship='non_saudi' where id=$1", [
      student,
    ]),
  );
  await db.exec("reset role");
  await db.query("select set_config('rikaz.tax_identity','',false)");
  await db.query("update students set national_id=$2 where id=$1", [student, "1234567892"]);
  check(
    "ID change resets verification",
    (await one("select education_tax_verified_at v from students where id=$1", [student])).v ===
      null,
  );
  await db.query("select set_config('test.uid',$1,false)", [staff]);
  check(
    "nonowner cannot verify identity",
    await refused("select wf_tax_identity_set($1,$2,$3,'saudi','Unauthorized verification')", [
      org,
      c,
      student,
    ]),
  );
  await db.query("select set_config('test.uid',$1,false)", [owner]);
  check(
    "internal approval RPC not public",
    (
      await one(
        "select has_function_privilege('authenticated','_wf_read_approve(uuid,uuid,uuid,integer,text,text[],timestamptz,text)','EXECUTE') v",
      )
    ).v === false,
  );
  check(
    "financial activation remains refused",
    await refused("update wf_connections set financial_posting_enabled=true where id=$1", [c]),
  );

  const real = JSON.parse(readFileSync("/tmp/wafeq-final/current-refs.json", "utf8")) as {
    resource: string;
    external_id: string;
    payload: unknown;
  }[];
  for (const r of real)
    await db.query(
      "insert into wf_reference(connection_id,resource,external_id,payload) values($1,$2,$3,$4)",
      [c, r.resource, r.external_id, r.payload],
    );
  const account = (code: string) =>
    real.find((r) => r.resource === "accounts" && String(r.payload.account_code) === code);
  const rate = (name: string) =>
    real.find((r) => r.resource === "tax_rates" && r.payload.name === name)!;
  check(
    "actual account 417 is posting revenue",
    account("417")?.payload.classification === "REVENUE" &&
      account("417")?.payload.is_posting === true,
  );
  check(
    "actual account 418 is posting revenue",
    account("418")?.payload.classification === "REVENUE" &&
      account("418")?.payload.is_posting === true,
  );
  const year = crypto.randomUUID();
  await db.query(
    "insert into academic_years(id,school_id,name,status,start_date) values($1,$2,'2026/2027','approved','2026-08-01')",
    [year, s1],
  );
  for (const kind of ["tuition", "transport"])
    await db.query(
      "insert into sf_prices(id,school_id,year_id,kind,status) values(gen_random_uuid(),$1,$2,$3,'approved')",
      [s1, year, kind],
    );
  const general = rate("VAT on Sales"),
    citizen = rate("Zero-Rated Domestic Sales");
  const value = {
    account_id: account("417")!.external_id,
    tax_rate_id: general.external_id,
    citizen_tax_rate_id: citizen.external_id,
    citizen_exemption_reason: "VATEX-SA-EDU",
    tax_schema_version: 2,
  };
  const save = (key: string, v: unknown, approved = true) =>
    one("select _wf_mapping_save($1,$2,null,$3) id", [
      owner,
      org,
      {
        connection_id: c,
        school_id: s1,
        year_id: year,
        category: "revenue",
        key,
        value: v,
        approved,
        effective_from: "2026-01-01",
      },
    ]);
  const mapping = (await save("revenue.tuition", value)).id;
  check("actual references accept explicit tuition mapping", !!mapping);
  check(
    "overlapping revenue mapping refused",
    await refused("select _wf_mapping_save($1,$2,null,$3)", [
      owner,
      org,
      {
        connection_id: c,
        school_id: s1,
        year_id: year,
        category: "revenue",
        key: "revenue.tuition",
        value,
        approved: true,
      },
    ]),
  );
  check(
    "transport cannot use citizen education tax",
    await refused("select _wf_mapping_save($1,$2,null,$3)", [
      owner,
      org,
      {
        connection_id: c,
        school_id: s1,
        year_id: year,
        category: "revenue",
        key: "revenue.transport",
        value: { ...value, account_id: account("418")!.external_id },
        approved: true,
      },
    ]),
  );
  const transport = (
    await save("revenue.transport", {
      account_id: account("418")!.external_id,
      tax_rate_id: general.external_id,
      tax_schema_version: 2,
    })
  ).id;
  check("actual transport uses independent general tax", !!transport);
  const other = (
    await one("select _wf_connection_save($1,$2,null,$3,'synthetic_other',null,null) id", [
      owner,
      org2,
      { name: "Isolated other", environment: "demo", auth_method: "api_key" },
    ])
  ).id;
  check(
    "cross-organization reference selection refused",
    await refused("select _wf_mapping_save($1,$2,null,$3)", [
      owner,
      org,
      {
        connection_id: other,
        school_id: s1,
        category: "revenue",
        key: "revenue.tuition",
        value,
        approved: false,
      },
    ]),
  );
  await db.query(
    "update wf_reference set removed_at=now() where connection_id=$1 and external_id=$2",
    [c, account("418")!.external_id],
  );
  check(
    "removed official account cannot be approved",
    await refused("update wf_mappings set value=value where id=$1", [transport]),
  );
  await db.query("update wf_reference set removed_at=null where connection_id=$1", [c]);
  const count = await one("select count(*) n from wf_reference where connection_id=$1", [c]);
  check("actual reference clone has no duplicates", Number(count.n) === real.length);
  const snapshot = (await one("select _wf_reference_snapshot($1,'accounts') a", [c])).a;
  check(
    "full content preserved for sync comparison",
    snapshot[account("417")!.external_id].p.account_code === "417",
  );
  const ids = real
    .filter((r) => r.resource === "accounts")
    .map((r) => r.external_id)
    .filter((id) => id !== account("418")!.external_id);
  await db.query("select _wf_reference_mark_removed($1,'accounts',$2)", [c, ids]);
  await db.query("select _wf_reference_mark_removed($1,'accounts',$2)", [c, ids]);
  check(
    "linked removal alerts deduplicated",
    Number(
      (
        await one(
          "select count(*) n from notifications where dedupe_key like 'wf-reference-removed-%'",
        )
      ).n,
    ) === 1,
  );
  check(
    "removal retains historical mapping",
    (await one("select id from wf_mappings where id=$1", [transport])).id === transport,
  );

  await db.query("update wf_reference set removed_at=null where connection_id=$1", [c]);
  const branch = real.find((r) => r.resource === "branches")!.external_id;
  await db.query(
    "insert into wf_school_links(connection_id,school_id,branch_id,approved,created_by,effective_from) values($1,$2,$3,true,$4,'2026-01-01')",
    [c, s1, branch, owner],
  );
  const policies = {
    D02: { customer_type: "student" },
    D03: { invoice_type: "standard" },
    D04: { currency: "SAR" },
    D05: { tax_amount_type: "TAX_EXCLUSIVE" },
    D06: { issue_mode: "draft_only" },
    D08: { discount_mode: "approved_rikaz_source" },
    D17: { invoice_prefix: "LOCAL" },
    D18: { period_open: true },
    D21: { recognition_mode: "approved_obligation" },
  };
  for (const [key, value] of Object.entries(policies))
    await db.query(
      "insert into wf_mappings(connection_id,category,key,value,approved,created_by,effective_from) values($1,'policy',$2,$3,true,$4,'2026-01-01')",
      [c, key, value, owner],
    );
  await db.query(
    "insert into wf_reference(connection_id,resource,external_id,payload) values($1,'customers','synthetic-contact',$2)",
    [c, { id: "synthetic-contact", name: "Local only" }],
  );
  await db.query(
    "insert into wf_mappings(connection_id,school_id,category,key,value,approved,created_by,effective_from) values($1,$2,'revenue',$3,$4,true,$5,'2026-01-01')",
    [c, s1, "customer." + student, { contact_id: "synthetic-contact" }, owner],
  );
  await db.query(
    "insert into sf_obligations(id,student_id,school_id,year_id,term,kind,original,amount,status,due_date,accounting_confirmed) values($1,$2,$3,$4,1,'tuition',1000,1000,'pending','2026-12-14',false)",
    [ob, student, s1, year],
  );
  await db.query("select wf_tax_identity_set($1,$2,$3,'saudi','Local tax acceptance')", [
    org,
    c,
    student,
  ]);
  const projection = (
    await one("select _wf_source_projection($1,$2,$3,'sf_obligations',$4) p", [owner, org, c, ob])
  ).p;
  check(
    "actual source projects verification without national ID",
    projection.source.tax_identity_verified === true && !("national_id" in projection.source),
  );
  const { buildSourcePreview } = await import("../src/lib/wafeq/financial");
  const preview = buildSourcePreview(projection.source, projection.mapping_snapshot);
  check(
    "verified Saudi tuition uses official education reason",
    preview.payload.line_items[0].tax_rate === citizen.external_id &&
      preview.payload.line_items[0].tax_exemption_reason === "VATEX-SA-EDU",
  );
  check(
    "tax decision retained historically",
    preview.payload._tax_snapshot.treatment === "private_education_citizen",
  );
  check("complete synthetic tax invoice has no blockers", preview.blockers.length === 0);
  const op = (
    await one("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9) id", [
      owner,
      org,
      c,
      "sf_obligations",
      ob,
      projection.source_hash,
      preview.operation,
      { ...preview.payload, _simulation_blockers: preview.blockers },
      projection.mapping_snapshot,
    ])
  ).id;
  const replay = (
    await one("select _wf_stage_preview($1,$2,$3,$4,$5,$6,$7,$8,$9) id", [
      owner,
      org,
      c,
      "sf_obligations",
      ob,
      projection.source_hash,
      preview.operation,
      { ...preview.payload, _simulation_blockers: preview.blockers },
      projection.mapping_snapshot,
    ])
  ).id;
  check("tax invoice staging replays same durable identity", op === replay);
  await db.query(
    "select wf_tax_identity_set($1,$2,$3,'non_saudi','Independent general tax acceptance')",
    [org, c, student],
  );
  const generalProjection = (
    await one("select _wf_source_projection($1,$2,$3,'sf_obligations',$4) p", [owner, org, c, ob])
  ).p;
  const nonSaudi = buildSourcePreview(generalProjection.source, generalProjection.mapping_snapshot);
  check(
    "non-Saudi tuition uses official sales tax",
    nonSaudi.payload.line_items[0].tax_rate === general.external_id &&
      !nonSaudi.payload.line_items[0].tax_exemption_reason,
  );
  check(
    "old operation keeps prior citizen tax snapshot",
    (await one("select request_payload p from wf_operations where id=$1", [op])).p._tax_snapshot
      .treatment === "private_education_citizen",
  );
  const transportPreview = buildSourcePreview(
    {
      ...generalProjection.source,
      kind: "transport",
      tax_citizenship: "saudi",
    },
    generalProjection.mapping_snapshot,
  );
  check(
    "Saudi transport never gets education treatment",
    transportPreview.payload.line_items[0].tax_rate === general.external_id &&
      !transportPreview.payload.line_items[0].tax_exemption_reason,
  );
  await db.query("update students set national_id=$2 where id=$1", [student, "1234567893"]);
  const missing = (
    await one("select _wf_source_projection($1,$2,$3,'sf_obligations',$4) p", [owner, org, c, ob])
  ).p;
  check(
    "changed ID blocks tax invoice",
    buildSourcePreview(missing.source, missing.mapping_snapshot).blockers.includes(
      "tax_identity_verification_required",
    ),
  );
  const audit = await one("select count(*) n from wf_audit where connection_id=$1", [c]);
  check("lifecycle changes audited", Number(audit.n) >= 10);
  mkdirSync("/tmp/wafeq-final", { recursive: true });
  writeFileSync(
    "/tmp/wafeq-final/full-isolated-results.json",
    JSON.stringify(
      {
        checks,
        passed: checks.length,
        failed: 0,
        providerWrites: 0,
        scope: "isolated PostgreSQL with repository Wafeq migrations; permission helper fixtures",
        at: new Date().toISOString(),
      },
      null,
      2,
    ),
  );
  console.log(`FINAL_ISOLATED ${checks.length}/${checks.length}`);
} finally {
  await db.close();
}
