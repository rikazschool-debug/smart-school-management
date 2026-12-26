// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { beforeAll, afterAll, it, expect } from "vitest";

function migration(prefix: string) {
  const name = readdirSync("supabase/migrations").find((x) => x.startsWith(prefix + "_"));
  if (!name) throw new Error("missing fixture SQL");
  return readFileSync("supabase/migrations/" + name, "utf8");
}
const id = (n: number) => "'00000000-0000-4000-8000-" + String(n).padStart(12, "0") + "'";
let db: PGlite;
const schema = migration("20261226161549");
const list = async (sql: string) => (await db.query<Record<string, unknown>>(sql)).rows;
const schools = () => list("select id from schools order by id");
const bankState = () =>
  list("select id,enabled,status,config_revision from bank_connections order by id");
const gateway = '\'{"provider":"cpay","environment":"test","sandboxProductId":45}\'';
const snapshot = async () =>
  JSON.stringify([
    await schools(),
    await bankState(),
    await list("select * from memberships order by user_id"),
  ]);
// Use the versioned Supabase column inventory, independent of the new migration,
// to exercise every additional org/school dimension. Assert names before interpolation.
const catalog = readFileSync("src/integrations/supabase/types.ts", "utf8").split("    Views:")[0]!;
const dimensions = [
  ...catalog.matchAll(/^ {6}(\w+): \{\r?\n {8}Row: \{([\s\S]*?)\r?\n {8}\}/gm),
].flatMap(([, table, body]) => {
  if (!table || !body || !/^ {10}org_id: /m.test(body)) return [];
  const single = /^ {10}school_id: /m.test(body);
  const many = /^ {10}school_ids: /m.test(body);
  return single || many ? [{ table, single, many }] : [];
});
const additional = dimensions.filter(
  ({ table }) =>
    !schema.includes(
      " on public." + table + " for each row execute function public._rk_tenant_relation()",
    ),
);
let before = "";
beforeAll(async () => {
  // Real PostgreSQL engine, minimal structural fixtures, real owner helper and school policy.
  const owner = migration("20261108103516").match(
    /create or replace function public\.is_org_owner\([\s\S]*?\$\$;/i,
  )?.[0];
  const policy = migration("20261031180053").match(
    /create policy "school read" on public\.schools[^;]+;/i,
  )?.[0];
  if (!owner || !policy) throw new Error("owner policy fixture changed");
  const existingPolicy = (prefix: string, name: string) => {
    const sql = migration(prefix).match(new RegExp('create policy "' + name + '"[^;]+;', "i"))?.[0];
    if (!sql) throw new Error("Policy not found " + name);
    return sql;
  };
  db = new PGlite();
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema auth; grant usage on schema auth to authenticated;
    create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
    create table platform_admins(user_id uuid);
    create function is_platform_admin() returns boolean language sql stable security definer as $$select exists(select 1 from platform_admins where user_id=auth.uid())$$;
    create table schools(id uuid primary key,org_id uuid not null);
    create table memberships(user_id uuid,org_id uuid,school_id uuid,role text,is_active boolean,branch_suspended boolean default false);
    ${owner}
    grant select on schools,memberships to authenticated;
    alter table memberships enable row level security;
    create policy own_fixture on memberships for select to authenticated using(user_id=auth.uid());
    alter table schools enable row level security;
    ${policy}
    create schema storage;
    create table storage.objects(bucket_id text,name text);
    create table organizations(id uuid primary key);
    create table au_rules(id uuid primary key,org_id uuid,school_ids uuid[]);
    create table au_reports(id uuid primary key,org_id uuid, school_id uuid,rule_id uuid);
    create table au_report_access(report_id uuid,user_id uuid);
    create table au_files(id uuid primary key,report_id uuid,path text,format text,status text);
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;
    grant select on au_files,au_reports,au_report_access,organizations to authenticated;
    alter table storage.objects enable row level security;
    alter table au_files enable row level security;
    alter table au_reports enable row level security;
    alter table au_report_access enable row level security;
    ${existingPolicy("20261126122239", "own report shares")}
    ${existingPolicy("20261126122239", "shared or system manager reads reports")}
    ${existingPolicy("20261126191502", "files of readable reports")}
    ${existingPolicy("20261126200534", "automation files of readable reports")}
    ${existingPolicy("20261205101153", "org logos read by org members")}
    ${existingPolicy("20261205101153", "org logos written by owner")}
    ${existingPolicy("20261205101153", "org logos deleted by owner")}
    ${additional.map(({ table, single, many }) => "create table " + table + "(org_id uuid" + (single ? ",school_id uuid" : "") + (many ? ",school_ids uuid[]" : "") + ");").join("\n")}
    create table bank_accounts(id uuid primary key,org_id uuid,bank_id uuid,school_id uuid);
    create table bank_connections(id uuid primary key,org_id uuid,bank_id uuid,environment text,notify_token uuid unique,enabled boolean default false,status text default 'disabled',config_revision int default 1);
    create table bank_connection_secrets(connection_id uuid);
    create table bank_connection_accounts(connection_id uuid,account_id uuid);
    create table bank_sync_jobs(connection_id uuid,account_id uuid,org_id uuid,environment text);
    create table bank_transactions(account_id uuid,org_id uuid,school_id uuid);
    create table wf_connections(id uuid primary key,org_id uuid,wafeq_organization_id text);
    create table wf_oauth_states(connection_id uuid);
    create table wf_school_links(connection_id uuid,school_id uuid);
    create table wf_mappings(connection_id uuid,school_id uuid);
    create table wf_operations(connection_id uuid,school_id uuid);
    create table wf_document_scopes(connection_id uuid,school_id uuid,org_id uuid);
    create table wf_customer_links(connection_id uuid,org_id uuid,party_kind text,party_id uuid);
    create table teachers(id uuid,school_id uuid);
    create table sf_collections(id uuid,org_id uuid,school_id uuid,student_id uuid);
    create table sf_allocations(collection_id uuid,obligation_id uuid);
    create table sf_receipts(org_id uuid,school_id uuid,student_id uuid,collection_id uuid);
    create table guardians(id uuid,school_id uuid);
    create table wf_sync_queue(connection_id uuid,org_id uuid);
    create table wf_audit(connection_id uuid,org_id uuid);

    create table adms_orgs(bridge_org_id uuid,org_id uuid);
    create table adms_admin_sites(id uuid,org_id uuid);
    create table hr_employees(id uuid,org_id uuid);
    create table wa_conversations(id uuid,org_id uuid);
    create table wf_pair_approvals(connection_id uuid,other_connection uuid);
    create table wf_sync_runs(org_id uuid,connection_id uuid);
    create table wf_prior_reviews(org_id uuid,connection_id uuid);
    create table wf_phase2_simulations(org_id uuid,connection_id uuid);
    create table wf_phase2_supplier_links(org_id uuid,connection_id uuid);
    create table wf_phase2_item_runs(org_id uuid,connection_id uuid);
    create table wf_phase2_supplier_runs(org_id uuid,connection_id uuid);
    create table bank_sync_alerts(org_id uuid,connection_id uuid);
    create table wf_phase2_contact_runs(org_id uuid,connection_id uuid,student_id uuid);
    create table wf_phase2_contact_outbox(org_id uuid,connection_id uuid,student_id uuid);
    create table wf_findings(connection_id uuid,school_id uuid);
    create table wf_phase2_service_links(connection_id uuid,school_id uuid);
    create table bank_import_batches(org_id uuid,school_id uuid,account_id uuid);
    create table bank_reconciliations(org_id uuid,school_id uuid,account_id uuid);
    create table bank_transfer_claims(org_id uuid,school_id uuid,account_id uuid);
    create table cpay_test_orders(request_id uuid,gateway_id uuid,merchant_id bigint,gateway_revision integer);
    create table cpay_test_notifications(request_id uuid,gateway_id uuid);
    create table adms_sites(bridge_org_id uuid,school_id uuid,admin_site_id uuid,id uuid default gen_random_uuid());
    create table adms_devices(bridge_org_id uuid,site_id uuid,id uuid default gen_random_uuid());
    create table adms_pins(org_id uuid,device_id uuid,employee_id uuid);
    create table adms_events(bridge_org_id uuid,org_id uuid,site_id uuid,device_id uuid,employee_id uuid);
    create table wa_notes(org_id uuid,conversation_id uuid);
    create table wa_actions(org_id uuid,conversation_id uuid);
    create table wa_conv_tags(org_id uuid,conversation_id uuid);
    create table wa_transfers(org_id uuid,conversation_id uuid,target_school uuid);
    create table mq_followups(org_id uuid,school_id uuid,call_id uuid);
    create table mq_contacts(org_id uuid,school_id uuid);
    create table wa_team_links(org_id uuid,school_id uuid);
    create table wa_bot_branches(org_id uuid,school_id uuid);
    create table mq_calls(org_id uuid,school_id uuid,id uuid default gen_random_uuid());
    create table mq_creds(org_id uuid);
    create table ad_sources(org_id uuid);
    create table org_subscriptions(org_id uuid);
    create table api_inbox(org_id uuid,key_id uuid,school_id uuid,student_id uuid);
    create table api_key_changes(org_id uuid,key_id uuid);
    create table api_deliveries(org_id uuid,webhook_id uuid,school_id uuid);
    create table wf_webhook_events(connection_id uuid,organization_id text);
    create table pg_gateways(id uuid primary key,org_id uuid,config jsonb);
    create table pg_school_gateways(gateway_id uuid,school_id uuid,org_id uuid,environment text);
    create table cpay_test_merchants(gateway_id uuid,school_id uuid,org_id uuid,product_id bigint,merchant_id bigint default 123);
    create table pg_requests(gateway_id uuid,org_id uuid,school_id uuid,student_id uuid,obligation_id uuid,id uuid default gen_random_uuid(),gateway_revision integer default 1);
    create table students(id uuid,school_id uuid);
    create table sf_obligations(id uuid,student_id uuid,school_id uuid);
    create table api_keys(id uuid primary key,org_id uuid,school_ids uuid[]);
    create table api_webhooks(org_id uuid,key_id uuid,id uuid default gen_random_uuid(),school_ids uuid[]);
    grant truncate,trigger,references on api_keys,pg_gateways,wf_connections,bank_connections to authenticated;
    insert into schools values (${id(11)},${id(1)}),(${id(12)},${id(1)}),(${id(21)},${id(2)}),(${id(22)},${id(2)}),(${id(31)},${id(3)});
    insert into memberships select x,x,null,'org_owner',true from (select distinct org_id x from schools) t;
    insert into bank_connections(id,org_id,bank_id,environment,notify_token) values
      (${id(41)},${id(1)},${id(99)},'test',null),(${id(42)},${id(2)},${id(99)},'test',${id(75)});
  `);
  before = await snapshot();
  const blob = await db.dumpDataDir("none");
  const key = randomBytes(32),
    iv = randomBytes(12);
  const enc = createCipheriv("aes-256-gcm", key, iv);
  const archive = Buffer.concat([enc.update(Buffer.from(await blob.arrayBuffer())), enc.final()]);
  const tag = enc.getAuthTag();
  await db.close();
  const dec = createDecipheriv("aes-256-gcm", key, iv);
  dec.setAuthTag(tag);
  const restored = Buffer.concat([dec.update(archive), dec.final()]);
  key.fill(0);
  db = new PGlite({ loadDataDir: new Blob([new Uint8Array(restored)]) });
  expect(await snapshot()).toBe(before);
  await db.exec("begin;" + schema + "rollback;");
  expect(await snapshot()).toBe(before);
  expect(
    (await list("select count(*)::int as n from bank_connections where notify_token is null"))[0],
  ).toEqual({ n: 1 });
  await db.exec("begin;" + schema + "commit;");
  expect(await snapshot()).toBe(before);
  await db.exec(`
    insert into bank_accounts values (${id(51)},${id(1)},${id(99)},${id(11)}),(${id(52)},${id(2)},${id(99)},${id(21)});
    insert into wf_connections values (${id(61)},${id(1)},'WA'),(${id(62)},${id(2)},'WB');
    insert into pg_gateways values (${id(71)},${id(1)},${gateway}),(${id(72)},${id(2)},${gateway}),(${id(73)},${id(3)},${gateway});
    insert into teachers values (${id(87)},${id(11)});
    insert into guardians values (${id(88)},${id(12)});
    insert into students values (${id(81)},${id(11)});
    insert into sf_obligations values (${id(91)},${id(81)},${id(11)});
    insert into adms_orgs values (${id(171)},${id(1)}),(${id(172)},${id(2)});
    insert into adms_sites values (${id(171)},${id(11)},null,${id(181)});
    insert into adms_devices values (${id(171)},${id(181)},${id(191)});
    insert into hr_employees values (${id(201)},${id(1)}),(${id(202)},${id(2)});
    insert into wa_conversations values (${id(211)},${id(1)});
    insert into organizations select distinct org_id from schools;
    insert into au_rules values (${id(141)},${id(1)},array[${id(11)}::uuid]);
    insert into au_reports values (${id(151)},${id(1)},${id(11)},${id(141)}),(${id(152)},${id(2)},${id(21)},null),(${id(153)},${id(3)},${id(31)},null);
    insert into au_files select id,id,org_id::text||'/'||id::text||'/'||id::text||'.pdf','pdf','ready' from au_reports;
    insert into storage.objects select 'au-files',path from au_files;
    insert into storage.objects select 'org-logos',id::text||'/logo.png' from organizations;
    insert into au_report_access values (${id(151)},${id(2)}),(${id(151)},${id(5)});
    insert into memberships values (${id(5)},${id(1)},${id(11)},'teacher',true,true);
    insert into api_keys values (${id(101)},${id(1)},array[${id(11)}::uuid,${id(12)}::uuid]);
  `);
}, 60000);
afterAll(async () => {
  await db?.close();
});
it.each([
  [1, [11, 12]],
  [2, [21, 22]],
  [3, [31]],
  [4, []],
] as const)("RLS isolates group or independent school %i", async (actor, expected) => {
  await db.exec("begin;set local role authenticated;set local request.jwt.claim.sub=" + id(actor));
  try {
    expect(await schools()).toEqual(expected.map((n) => ({ id: id(n).slice(1, -1) })));
  } finally {
    await db.exec("rollback");
  }
});
it("assigns a distinct stable URL to every draft while retaining an existing token", async () => {
  await db.exec(
    "insert into bank_connections(id,org_id,bank_id,environment) values(" +
      [id(44), id(1), id(99), "'test'"].join(",") +
      ")",
  );
  const tokens = () => list("select notify_token from bank_connections order by id");
  const rows = await tokens();
  expect(new Set(rows.map((x) => x["notify_token"])).size).toBe(3);
  expect(rows[1]).toEqual({ notify_token: id(75).slice(1, -1) });
  await db.exec("update bank_connections set config_revision=config_revision+1");
  expect(await tokens()).toEqual(rows);
  expect(await list("select id from bank_connections where enabled")).toEqual([]);
});
it("allows the correct links and financial dimensions", async () => {
  await db.exec(`
  insert into bank_connection_accounts values (${id(41)},${id(51)});
  insert into bank_sync_jobs values (${id(41)},${id(51)},${id(1)},'test');
  insert into wf_school_links values (${id(61)},${id(12)});
  insert into wf_customer_links values (${id(61)},${id(1)},'guardian',${id(88)});
  insert into wf_webhook_events values (${id(61)},'WA');
  insert into pg_school_gateways values (${id(71)},${id(11)},${id(1)},'test');
  insert into pg_requests values (${id(71)},${id(1)},${id(11)},${id(81)},${id(91)});
  insert into cpay_test_merchants values (${id(71)},${id(11)},${id(1)},45);
  insert into adms_pins values (${id(1)},${id(191)},${id(201)});
  insert into adms_events values (${id(171)},${id(1)},${id(181)},${id(191)},${id(201)});
  insert into adms_events values (${id(171)},${id(1)},${id(182)},${id(192)},null);
  insert into wa_notes values (${id(1)},${id(211)});
  insert into cpay_test_orders select id,gateway_id,123,gateway_revision from pg_requests;
  insert into cpay_test_notifications select id,gateway_id from pg_requests;
  insert into wf_sync_runs values (${id(1)},${id(61)});
  insert into api_webhooks values (${id(1)},${id(101)});
 `);
});
it.each([
  ["memberships", [1, 1, 21, "'org_owner'", "true"]],
  ["au_rules", [142, 1, "array[" + id(21) + "::uuid]"]],
  ["au_reports", [155, 1, 21, 141]],
  ["au_reports", [156, 2, 21, 141]],
  ["au_files", [158, 151, "'foreign/report/file.pdf'", "'pdf'", "'ready'"]],
  ["api_webhooks", [2, 101]],
  ["api_keys", [102, 1, "array[" + id(31) + "::uuid]"]],
  ["bank_connection_accounts", [41, 52]],
  ["bank_accounts", [53, 1, 99, 21]],
  ["bank_sync_jobs", [41, 51, 1, "'production'"]],
  ["bank_transactions", [51, 2, 21]],
  ["wf_mappings", [61, 21]],
  ["wf_operations", [62, 11]],
  ["wf_school_links", [61, 31]],
  ["wf_webhook_events", [61, "'WB'"]],
  ["wf_document_scopes", [61, 11, 2]],
  ["wf_customer_links", [62, 2, "'student'", 81]],
  ["wf_sync_queue", [61, 2]],
  ["wf_audit", [61, 2]],
  ["sf_obligations", [265, 81, 21]],
  ["sf_collections", [266, 1, 21, 81]],
  ["sf_allocations", [266, 91]],
  ["sf_receipts", [1, 11, 81, 266]],
  ["mq_calls", [1, 31]],
  ["api_webhooks", [1, 101, 435, "array[" + id(21) + "::uuid]"]],
  ["wf_pair_approvals", [61, 62]],
  ["wf_phase2_contact_outbox", [2, 62, 81]],
  ["wf_phase2_service_links", [61, 21]],
  ["bank_sync_alerts", [2, 41]],
  ["bank_transfer_claims", [1, 11, 52]],
  ["mq_followups", [1, 11, 999]],
  ["wa_notes", [2, 211]],
  ["wa_transfers", [1, 211, 21]],
  ["adms_pins", [1, 191, 202]],
  ["adms_devices", [172, 181]],
  ["adms_events", [172, 2, 181, 191, 202]],
  ["adms_sites", [171, 21, "null"]],
  ["api_inbox", [1, 101, 11, 999]],
  ["api_key_changes", [2, 101]],
  ["api_deliveries", [2, 102, 21]],
  ["cpay_test_merchants", [71, 11, 1, "88"]],
  ["cpay_test_merchants", [71, 21, 1, "45"]],
  ["pg_school_gateways", [71, 21, 2, "'test'"]],
  ["pg_school_gateways", [71, 11, 1, "'production'"]],
  ["pg_requests", [71, 1, 12, 81, 91]],
  ["pg_requests", [72, 1, 11, 81, 91]],
] as [string, (string | number)[]][])(
  "rejects mismatched %s even from privileged writes",
  async (table, args) => {
    await expect(
      db.exec(
        "insert into " +
          table +
          " values (" +
          args.map((x) => (typeof x === "number" ? id(x) : x)).join(",") +
          ")",
      ),
    ).rejects.toThrow("tenant_relation_mismatch");
  },
);
it("rejects reassignment and competing configurations", async () => {
  for (const table of [
    "schools",
    "bank_connections",
    "wf_connections",
    "pg_gateways",
    "api_keys",
  ]) {
    await expect(db.exec("update " + table + " set org_id=" + id(5))).rejects.toThrow(
      "tenant_identity_immutable",
    );
  }
  await expect(
    db.exec("update bank_connections set notify_token=gen_random_uuid()"),
  ).rejects.toThrow("tenant_receiver_immutable");
  await expect(
    db.exec("insert into pg_gateways values(" + [id(79), id(1), gateway].join(",") + ")"),
  ).rejects.toThrow("rk_one_cpay_sandbox_per_org");
});
it("removes table-destructive grants and denies direct trigger function execution", async () => {
  for (const role of ["anon", "authenticated"]) {
    for (const table of ["api_keys", "bank_connections", "wf_connections", "pg_gateways"]) {
      expect(
        await list(
          "select has_table_privilege('" +
            role +
            "','" +
            table +
            "','TRUNCATE,TRIGGER,REFERENCES') as allowed",
        ),
      ).toEqual([{ allowed: false }]);
    }
    for (const fn of ["_rk_tenant_relation", "_rk_tenant_identity", "_rk_school_scope"])
      expect(
        await list(
          "select has_function_privilege('" + role + "','" + fn + "()','execute') as allowed",
        ),
      ).toEqual([{ allowed: false }]);
  }
});

it("keeps secret rows invisible even if SELECT and a permissive policy are added", async () => {
  await db.exec(
    "begin; grant select on pg_gateways to authenticated; create policy fixture_mistake on pg_gateways for select to authenticated using(true); set local role authenticated;",
  );
  try {
    expect(await list("select * from pg_gateways")).toEqual([]);
  } finally {
    await db.exec("rollback");
  }
});

it.each([1, 2, 3, 4, 5])(
  "limits report attachments, shares and private logos for actor %i",
  async (actor) => {
    await db.exec(
      "begin; set local role authenticated; set local request.jwt.claim.sub=" + id(actor),
    );
    try {
      const reports = await list("select org_id as tenant from au_reports");
      const files = await list(
        "select split_part(name,'/',1) as tenant from storage.objects where bucket_id='au-files'",
      );
      const logos = await list(
        "select split_part(name,'/',1) as tenant from storage.objects where bucket_id='org-logos'",
      );
      const own = [{ tenant: id(actor).slice(1, -1) }];
      expect(reports).toEqual(actor <= 3 ? own : []);
      expect(files).toEqual(reports);
      expect(logos).toEqual(actor <= 3 ? own : actor === 5 ? [{ tenant: id(1).slice(1, -1) }] : []);
    } finally {
      await db.exec("rollback");
    }
  },
);
it("denies another owner logo write and deletion without restricting own prefix", async () => {
  await db.exec("begin; set local role authenticated; set local request.jwt.claim.sub=" + id(1));
  try {
    await db.exec("insert into storage.objects values ('org-logos'," + id(1) + "||'/new.png')");
    expect(
      await list(
        "delete from storage.objects where name=" + id(2) + "||'/logo.png' returning name",
      ),
    ).toEqual([]);
    await expect(
      db.exec("insert into storage.objects values ('org-logos'," + id(2) + "||'/new.png')"),
    ).rejects.toThrow(/row-level security/);
  } finally {
    await db.exec("rollback");
  }
});

it("refuses a wrong merchant, stale order or a swapped notification gateway", async () => {
  await db.exec("begin");
  try {
    await db.exec(
      "insert into pg_requests values(" +
        [id(71), id(1), id(11), id(81), id(91), id(251), "3"].join(",") +
        ")",
    );
    for (const sql of [
      "insert into cpay_test_orders values(" + id(251) + "," + id(71) + ",999,3)",
      "insert into cpay_test_orders values(" + id(251) + "," + id(71) + ",123,2)",
      "insert into cpay_test_notifications values(" + id(251) + "," + id(72) + ")",
    ]) {
      await db.exec("savepoint checked");
      await expect(db.exec(sql)).rejects.toThrow("tenant_relation_mismatch");
      await db.exec("rollback to savepoint checked");
    }
  } finally {
    await db.exec("rollback");
  }
});

it("runs the read-only release inventory on the restored fixture, keeps legitimate internal transfers and historical charges in scope", async () => {
  const sql = readFileSync("docs/qa/tenant-isolation-preflight.sql", "utf8");
  const inspect = async () => {
    const results = await db.exec(sql);
    const rows = results
      .flatMap((r) => r.rows as { check_name?: string; conflicts?: number | string }[])
      .filter((x) => x.check_name);
    expect(rows.length).toBe(19);
    return rows.filter((x) => Number(x.conflicts) !== 0).map((x) => x.check_name);
  };
  expect(await inspect()).toEqual([]);
  // Outstanding obligations remain at the originating school after an internal transfer.
  await db.exec("update students set school_id=" + id(12) + " where id=" + id(81));
  try {
    expect(await inspect()).toEqual([]);
    expect(await list("select school_id from students where id=" + id(81))).toEqual([
      { school_id: id(12).slice(1, -1) },
    ]);
  } finally {
    await db.exec("update students set school_id=" + id(11) + " where id=" + id(81));
  }
});

it("refuses cross-tenant moves but preserves a previous school's receipts after an internal transfer", async () => {
  for (const table of ["students", "teachers", "guardians"]) {
    await expect(db.exec("update " + table + " set school_id=" + id(21))).rejects.toThrow(
      "tenant_relation_mismatch",
    );
  }
  await db.exec("begin");
  try {
    await db.exec("update students set school_id=" + id(12) + " where id=" + id(81));
    await db.exec(
      "insert into sf_collections values(" + [id(281), id(1), id(11), id(81)].join(",") + ")",
    );
    await db.exec("insert into sf_allocations values(" + id(281) + "," + id(91) + ")");
    await db.exec(
      "insert into sf_receipts values(" + [id(1), id(11), id(81), id(281)].join(",") + ")",
    );
    await db.exec("insert into sf_obligations values(" + [id(283), id(81), id(12)].join(",") + ")");
    await expect(
      db.exec("insert into sf_allocations values(" + id(281) + "," + id(283) + ")"),
    ).rejects.toThrow("tenant_relation_mismatch");
  } finally {
    await db.exec("rollback");
  }
});

it("checks every additional school dimension in the Supabase schema with a matching and a foreign tenant", async () => {
  expect(dimensions.filter((d) => d.single)).toHaveLength(108);
  expect(dimensions.filter((d) => d.many)).toHaveLength(10);
  await db.exec("begin");
  try {
    for (const { table, single, many } of additional) {
      for (const col of [...(single ? ["school_id"] : []), ...(many ? ["school_ids"] : [])]) {
        const insert = (school: number) =>
          "insert into " +
          table +
          "(org_id," +
          col +
          ") values(" +
          id(1) +
          "," +
          (col === "school_id" ? id(school) : "array[" + id(school) + "::uuid]") +
          ")";
        await db.exec(insert(11));
        await db.exec("savepoint checked");
        await expect(db.exec(insert(21)), table + "." + col).rejects.toThrow(
          "tenant_school_mismatch",
        );
        await db.exec("rollback to savepoint checked");
      }
    }
  } finally {
    await db.exec("rollback");
  }
}, 20000);
