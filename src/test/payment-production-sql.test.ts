// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1),
  other = id(2),
  owner = id(3),
  guardian = id(4),
  teacher = id(5),
  school = id(6),
  wrongSchool = id(7),
  student = id(8),
  obligation = id(9),
  probe = id(11),
  transaction = "synthetic-transaction";
let gateway = id(10),
  testGateway = id(13);
const migration = readFileSync(
  "supabase/vps-migrations/20261206121825_production_payment_gateways.sql",
  "utf8",
);
const config = {
  name: "Synthetic generic gateway",
  environment: "production",
  simulated: false,
  auth: "header",
  verification: "query",
};
async function actor(role: string, user: string | null) {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${user ?? ""}',false);select set_config('request.jwt.claims','${JSON.stringify(user ? { sub: user, role } : {})}',false);set role ${role};`,
  );
}
async function rpc(name: string, args: unknown[]) {
  const rows = await db.query<Record<string, unknown>>(
    `select ${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) as result`,
    args,
  );
  return rows.rows[0]?.["result"];
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
 create role anon;create role authenticated;create role service_role bypassrls;
 create schema auth;grant usage on schema auth,public to anon,authenticated,service_role;
 create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create table organizations(id uuid primary key);create table schools(id uuid primary key,org_id uuid,is_active boolean);
 create table students(id uuid primary key,school_id uuid);create table sf_obligations(id uuid primary key,student_id uuid,school_id uuid,org_id uuid,status text);
 create table sf_collections(id uuid primary key,details jsonb);create table qa_owners(org_id uuid,user_id uuid);create table qa_links(student_id uuid,user_id uuid);
 create table qa_disabled(org_id uuid,section text);create table qa_calls(payload jsonb);
 create function is_org_owner(_org uuid)returns boolean language sql security definer set search_path=public as $$select exists(select 1 from qa_owners where org_id=_org and user_id=auth.uid())$$;
 create function is_guardian_of(_student uuid)returns boolean language sql security definer set search_path=public as $$select exists(select 1 from qa_links where student_id=_student and user_id=auth.uid())$$;
 create function section_enabled(_org uuid,_section text)returns boolean language sql security definer set search_path=public as $$select not exists(select 1 from qa_disabled where org_id=_org and section=_section)$$;
 create function _sf_balance(_obligation uuid)returns jsonb language sql as $$select '{"remaining":100}'::jsonb$$;
 create function sf_collect(_student uuid,_key uuid,_body jsonb)returns uuid language plpgsql as $$begin insert into qa_calls values(_body);insert into sf_collections values(_key,_body);return _key;end$$;
 insert into organizations values('${org}'),('${other}');insert into schools values('${school}','${org}',true),('${wrongSchool}','${other}',true);
 insert into students values('${student}','${school}');insert into sf_obligations values('${obligation}','${student}','${school}','${org}','pending');
 insert into qa_owners values('${org}','${owner}');insert into qa_links values('${student}','${guardian}');
 `);
  for (const file of [
    "20261205211428_4b25861a-8e19-4d32-8936-b9090e612dc5.sql",
    "20261205211747_e268d26b-c59e-4099-88b5-79d50681b8a1.sql",
    "20261205212042_1d13bc21-f8cb-44fe-9cd2-b3f38ed9e829.sql",
  ]) {
    await db.exec(readFileSync("supabase/migrations/" + file, "utf8"));
  }
  const receipt = readFileSync(
    "supabase/migrations/20261205213923_1d6525d3-8a69-4a4a-945a-0f93fe18f8d6.sql",
    "utf8",
  );
  const start = receipt.indexOf("create or replace function public._pg_confirm(");
  const end = receipt.indexOf("create or replace function public.sf_collection_lines", start);
  await db.exec(receipt.slice(start, end));
  await db.exec(migration);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261218215521_a600f985-3c04-463a-84f3-b96fb8937a7b.sql",
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(
      "supabase/vps-migrations/20261218220000_security_selected_payment_amount.sql",
      "utf8",
    ),
  );
  await actor("service_role", owner);
}, 30000);
afterAll(async () => {
  await db?.close();
});

describe.sequential("production gateway SQL permissions and safe activation", () => {
  it("grants public clients no writer/confirm RPCs or direct table privileges", async () => {
    await db.exec("reset role");
    const r = await db.query<{ ok: boolean }>(
      `select not exists(select 1 from unnest(array['anon','authenticated'])r cross join unnest(array['public._pg_save_live(uuid,uuid,uuid,jsonb,text)','public._pg_probe_confirm(uuid,text,text,text,numeric,text)','public._pg_confirm_live(uuid,text,text,text,numeric,text)'])f where has_function_privilege(r,f,'execute')) as ok`,
    );
    expect(r.rows[0]?.ok).toBe(true);
    await actor("anon", null);
    await expect(rpc("pg_begin_live", [student, obligation, 1, id(50)])).rejects.toThrow();
  });
  it("refuses non-owner configuration even via the service entry", async () => {
    await actor("service_role", teacher);
    await expect(
      rpc("_pg_save_live", [teacher, org, null, config, "encrypted-synthetic-credential-cipher"]),
    ).rejects.toThrow("غير مصرح");
  });
  it("refuses simulated production and cross-org writes", async () => {
    await actor("service_role", owner);
    await expect(
      rpc("_pg_save_live", [
        owner,
        org,
        null,
        { ...config, simulated: true },
        "encrypted-synthetic-credential-cipher",
      ]),
    ).rejects.toThrow();
    await expect(
      rpc("_pg_save_live", [owner, other, null, config, "encrypted-synthetic-credential-cipher"]),
    ).rejects.toThrow();
  });
  it("saves a production draft without creating a school mapping or collection", async () => {
    await actor("service_role", owner);
    gateway = String(
      await rpc("_pg_save_live", [
        owner,
        org,
        null,
        config,
        "encrypted-synthetic-credential-cipher",
      ]),
    );
    await db.exec("reset role");
    const r = await db.query<{ mappings: number; collections: number }>(
      "select (select count(*)::int from pg_school_gateways) mappings,(select count(*)::int from sf_collections) collections",
    );
    expect(r.rows[0]).toEqual({ mappings: 0, collections: 0 });
  });
  it("derives the test checkout amount from the full remaining balance and ignores browser amounts", async () => {
    await actor("service_role", owner);
    testGateway = String(
      await rpc("_pg_save", [
        owner,
        org,
        null,
        { ...config, environment: "test" },
        "encrypted-synthetic-credential-cipher",
      ]),
    );
    await db.exec("reset role");
    await db.query(
      "update pg_gateways set last_test_ok=true,last_payment_test_at=now() where id=$1",
      [testGateway],
    );
    await actor("authenticated", owner);
    await rpc("pg_school_set", [org, testGateway, [school], [school]]);
    await actor("authenticated", guardian);
    const first = (await rpc("pg_begin", [student, obligation, 1, id(60)])) as {
      id: string;
      amount: number;
    };
    expect(first.amount).toBe(100);
    expect(await rpc("pg_begin", [student, obligation, 99, id(60)])).toMatchObject({
      id: first.id,
      amount: 100,
    });
  });
  it("refuses owner activation before verification and guardian activation always", async () => {
    await actor("authenticated", owner);
    await expect(rpc("pg_school_set_live", [org, gateway, [school], [school]])).rejects.toThrow(
      "يلزم اختبار",
    );
    await actor("authenticated", guardian);
    await expect(rpc("pg_school_set_live", [org, gateway, [school], [school]])).rejects.toThrow(
      "غير مصرح",
    );
  });
  it("refuses a teacher or unlinked guardian payment intent", async () => {
    await actor("authenticated", teacher);
    await expect(rpc("pg_begin_live", [student, obligation, 1, id(51)])).rejects.toThrow(
      "غير مصرح",
    );
    expect(await rpc("pg_live_available", [student])).toBe(false);
  });
  it("checks the signed/query proof without creating a student collection", async () => {
    await db.exec("reset role");
    await db.query("update pg_gateways set last_test_ok=true where id=$1", [gateway]);
    await db.query(
      "insert into pg_events(id,org_id,gateway_id,actor_id,event,details)values($1,$2,$3,$4,'verification_probe',$5)",
      [
        probe,
        org,
        gateway,
        owner,
        {
          revision: 1,
          status: "ready",
          transaction,
          expires: new Date(Date.now() + 60000).toISOString(),
        },
      ],
    );
    await actor("service_role", owner);
    for (const args of [
      [probe, "paid", transaction, probe, 2, "SAR"],
      [probe, "paid", transaction, probe, 1, "USD"],
      [probe, "paid", "wrong", probe, 1, "SAR"],
      [probe, "paid", transaction, id(90), 1, "SAR"],
    ])
      await expect(rpc("_pg_probe_confirm", args)).rejects.toThrow();
    expect(
      await rpc("_pg_probe_confirm", [probe, "pending", transaction, probe, 1, "SAR"]),
    ).toEqual({ status: "pending" });
    expect(await rpc("_pg_probe_confirm", [probe, "paid", transaction, probe, 1, "SAR"])).toEqual({
      status: "paid",
      duplicate: false,
    });
    expect(await rpc("_pg_probe_confirm", [probe, "paid", transaction, probe, 1, "SAR"])).toEqual({
      status: "paid",
      duplicate: true,
    });
    await db.exec("reset role");
    expect(
      (await db.query<{ n: number }>("select count(*)::int n from sf_collections")).rows[0]?.n,
    ).toBe(0);
  });
  it("refuses a school outside the group and activates only the chosen school", async () => {
    await actor("authenticated", owner);
    await expect(
      rpc("pg_school_set_live", [org, gateway, [wrongSchool], [wrongSchool]]),
    ).rejects.toThrow("خارج النطاق");
    await rpc("pg_school_set_live", [org, gateway, [school], [school]]);
    await actor("authenticated", guardian);
    expect(await rpc("pg_live_available", [student])).toBe(true);
  });
  it("ignores every browser amount and reuses only the identical full-balance intent", async () => {
    await actor("authenticated", guardian);
    const first = (await rpc("pg_begin_live", [student, obligation, 1, id(51)])) as {
      id: string;
      amount: number;
    };
    expect(first.amount).toBe(100);
    for (const amount of [0, -1, 101, 1.001])
      expect(await rpc("pg_begin_live", [student, obligation, amount, id(51)])).toMatchObject({
        id: first.id,
        amount: 100,
      });
    expect(await rpc("pg_begin_live", [student, obligation, 1, id(52)])).toMatchObject({
      id: first.id,
      amount: 100,
    });
    expect(await rpc("pg_live_state", [student])).toMatchObject({
      available: true,
      pending: [{ id: first.id, amount: 100, creation_state: "new" }],
    });
    await actor("authenticated", teacher);
    expect(await rpc("pg_live_state", [student])).toEqual({
      available: false,
      pending: [],
    });
  });
  it("preserves in-use configuration and does not allow a guardian to confirm", async () => {
    await actor("service_role", owner);
    await expect(
      rpc("_pg_save_live", [owner, org, gateway, config, "encrypted-synthetic-new-cipher"]),
    ).rejects.toThrow("عطّل البوابة");
    await actor("authenticated", guardian);
    const r = (await rpc("pg_begin_live", [student, obligation, 1, id(51)])) as { id: string };
    await expect(
      rpc("_pg_confirm_live", [r.id, "paid", "real-tx", r.id, 100, "SAR"]),
    ).rejects.toThrow();
  });
  it("requires creation-ready and exact confirmation, then delegates once to the existing collector", async () => {
    await actor("authenticated", guardian);
    const r = (await rpc("pg_begin_live", [student, obligation, 1, id(51)])) as { id: string };
    await actor("service_role", owner);
    await expect(
      rpc("_pg_confirm_live", [r.id, "paid", "real-tx", r.id, 100, "SAR"]),
    ).rejects.toThrow();
    await db.exec("reset role");
    await db.query(
      "update pg_requests set transaction_id='real-tx',creation_state='ready' where id=$1",
      [r.id],
    );
    await actor("service_role", owner);
    await expect(
      rpc("_pg_confirm_live", [r.id, "paid", "real-tx", r.id, 11, "SAR"]),
    ).rejects.toThrow();
    expect(
      await rpc("_pg_confirm_live", [r.id, "paid", "real-tx", r.id, 100, "SAR"]),
    ).toMatchObject({ status: "paid", duplicate: false });
    expect(
      await rpc("_pg_confirm_live", [r.id, "paid", "real-tx", r.id, 100, "SAR"]),
    ).toMatchObject({ status: "paid", duplicate: true });
    await db.exec("reset role");
    expect((await db.query<{ n: number }>("select count(*)::int n from qa_calls")).rows[0]?.n).toBe(
      1,
    );
  });
  it("permits disabling without re-running a failed provider test and invalidates verification on an edit", async () => {
    await db.exec("reset role");
    await db.query("update pg_gateways set last_test_ok=false where id=$1", [gateway]);
    await actor("authenticated", owner);
    await rpc("pg_school_set_live", [org, gateway, [], []]);
    await actor("authenticated", guardian);
    expect(await rpc("pg_live_available", [student])).toBe(false);
    await actor("service_role", owner);
    await rpc("_pg_save_live", [owner, org, gateway, config, "encrypted-synthetic-new-cipher"]);
    await actor("authenticated", owner);
    await expect(rpc("pg_school_set_live", [org, gateway, [school], [school]])).rejects.toThrow(
      "يلزم اختبار",
    );
  });
});
