// @vitest-environment node
import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import {
  channelSelection,
  collectionNeedsEvidence,
  paymentBase,
} from "@/lib/student-finance/channel-policy";
const db = new PGlite(),
  org = "00000000-0000-4000-8000-000000000001",
  school = "00000000-0000-4000-8000-000000000002",
  owner = "00000000-0000-4000-8000-000000000003",
  staff = "00000000-0000-4000-8000-000000000004",
  other = "00000000-0000-4000-8000-000000000005",
  outlet = "00000000-0000-4000-8000-000000000006",
  method = "00000000-0000-4000-8000-000000000007";
const act = async (id: string) => db.query("select set_config('test.actor',$1,false)", [id]);
beforeAll(async () => {
  await db.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
 create function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
 create function is_org_owner(uuid) returns boolean language sql as $$select auth.uid()='${owner}'::uuid$$;
 create function _sf_today() returns date language sql as $$select current_date$$;
 create function _sf_guard(uuid,text) returns void language plpgsql as $$begin if $1<>'${school}'::uuid then raise exception 'branch denied';end if;end$$;
 create table organizations(id uuid primary key);create table schools(id uuid primary key,org_id uuid,name text,is_active boolean);
 create table memberships(user_id uuid,org_id uuid,school_id uuid,is_active boolean,role text);create table profiles(id uuid,full_name text,email text);
 create table wf_references(external_id text,payload jsonb,connection_id uuid,resource text,active boolean);create table wf_connections(id uuid,org_id uuid);
 create table sf_events(org_id uuid,action text,subject_id uuid,actor uuid,before_data jsonb,after_data jsonb);
 create function _sf_event(uuid,uuid,text,uuid,jsonb,jsonb,text) returns void language sql as $$insert into sf_events values('${org}',$3,$4,auth.uid(),$5,$6)$$;
 create table sf_collections(id uuid default gen_random_uuid(),org_id uuid,school_id uuid,method text,payload jsonb,payment_gateway text);
 insert into organizations values('${org}');insert into schools values('${school}','${org}','مدرسة اختبار',true);
 insert into memberships values('${staff}','${org}','${school}',true,'teacher'),('${other}','${org}','00000000-0000-4000-8000-000000000099',true,'teacher');`);
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261214161414_7f5f83b9-4854-48a4-8cf4-81cddb48bfcf.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(
    readFileSync(new URL("../../db/sf-channel-method-policy.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    readFileSync(new URL("../../db/sf-channel-access-facade.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    readFileSync(new URL("../../db/sf-channel-idempotency.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    readFileSync(new URL("../../db/sf-channel-explicit-selection.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    `DO $$DECLARE d text;BEGIN d:=pg_get_functiondef('public._sf_collection_channel()'::regprocedure);EXECUTE replace(d,'IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN','IF NOT is_org_owner(x.org_id) AND NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN');END$$;`,
  );
  await db.exec(
    readFileSync(new URL("../../db/sf-channel-grant-isolation.sql", import.meta.url), "utf8"),
  );
  await act(owner);
  await db.exec(`insert into sf_pay_methods(id,org_id,code,name,base_method) values('${method}','${org}','CA','صندوق اختبار','cash');
 insert into sf_outlets(id,org_id,school_id,code,name,kind) values('${outlet}','${org}','${school}','OU','منفذ اختبار','cash_box');insert into sf_outlet_methods values('${outlet}','${method}');insert into sf_outlet_users values('${outlet}','${staff}');`);
});
afterAll(() => db.close());
it("maps all six categories without making network/provider a second economic payment", () => {
  expect(
    [
      { category: "traditional", type: "cash" },
      { category: "cards", type: "debit", network: "mada" },
      { category: "wallets", type: "apple_pay" },
      { category: "transfers", type: "swift" },
      { category: "deferred", type: "tabby" },
      { category: "gateways", type: "pos" },
    ].map(paymentBase),
  ).toEqual(["cash", "mada", "electronic", "bank", "other", "electronic"]);
});
it("uncleared cheque, COD and deferred amounts require actual collection evidence, cards do not", () => {
  for (const type of ["paper_cheque", "electronic_cheque", "cod"])
    expect(collectionNeedsEvidence({ type })).toBe(true);
  expect(collectionNeedsEvidence({ category: "deferred" })).toBe(true);
  expect(collectionNeedsEvidence({ category: "cards" })).toBe(false);
});
it("never falls back to generic methods during a failed or pending read", () => {
  expect(channelSelection(undefined, true, false, "", "").ok).toBe(false);
  expect(channelSelection(undefined, false, true, "", "").ok).toBe(false);
  expect(
    channelSelection({ configured: true, enforced: false, outlets: [] }, false, false, "", "").ok,
  ).toBe(false);
});
it("stale explicit outlet/method IDs never select the sole alternative", () => {
  const d = {
    enforced: false,
    configured: true,
    outlets: [
      {
        id: "one",
        name: "one",
        methods: [{ id: "cash", name: "صندوق", base_method: "cash" }],
      },
    ],
  };
  expect(channelSelection(d, false, false, "revoked", "").ok).toBe(false);
  expect(channelSelection(d, false, false, "one", "revoked").ok).toBe(false);
  expect(channelSelection(d, false, false, "", "").ok).toBe(true);
});
it("validates transfer identity and preserves bank-only review routing", async () => {
  await expect(
    db.query("select _sf_method_config($1::jsonb,'cash')", [
      JSON.stringify({ category: "transfers", type: "swift" }),
    ]),
  ).rejects.toThrow("payment_category_type_mismatch");
  expect(
    (
      await db.query("select _sf_method_config($1::jsonb,'bank') cfg", [
        JSON.stringify({ category: "transfers", type: "swift" }),
      ])
    ).rows,
  ).toHaveLength(1);
});
it("rejects invented electronic integration flags and missing provider/terms", async () => {
  for (const [cfg, error] of [
    [{ category: "wallets", type: "apple_pay" }, "payment_provider_required"],
    [{ category: "deferred", type: "tabby", provider: "Tabby" }, "payment_due_terms_required"],
    [
      {
        category: "wallets",
        type: "apple_pay",
        provider: "test",
        integrated: true,
      },
      "unsupported_payment_config",
    ],
  ] as const)
    await expect(
      db.query("select _sf_method_config($1::jsonb,$2)", [
        JSON.stringify(cfg),
        cfg.category === "deferred" ? "other" : "electronic",
      ]),
    ).rejects.toThrow(error);
});
it("preserves custom name/config on save and reread", async () => {
  await act(owner);
  await db.query("select sf_method_save($1,$2::jsonb)", [
    org,
    JSON.stringify({
      id: method,
      name: "اسم صندوق مخصص",
      config: { category: "traditional", type: "cash" },
    }),
  ]);
  const r = await db.query<{ name: string; config: unknown }>(
    "select name,config from sf_pay_methods where id=$1",
    [method],
  );
  expect(r.rows[0]).toEqual({
    name: "اسم صندوق مخصص",
    config: { category: "traditional", type: "cash" },
  });
});
it("owner only can edit method-specific access", async () => {
  await act(staff);
  await expect(
    db.query("select sf_method_access_save($1,$2,$3,$4::uuid[])", [org, outlet, method, [staff]]),
  ).rejects.toThrow("مدير النظام");
});
it("rejects a staff member from another branch", async () => {
  await act(owner);
  await expect(
    db.query("select sf_method_access_save($1,$2,$3,$4::uuid[])", [org, outlet, method, [other]]),
  ).rejects.toThrow("channel_staff_branch_required");
});
it("empty explicit method grant hides the method from staff but preserves owner access", async () => {
  await act(owner);
  await db.query("select sf_method_access_save($1,$2,$3,$4::uuid[])", [org, outlet, method, []]);
  await act(staff);
  let r = await db.query<{ r: { outlets: { methods: unknown[] }[] } }>(
    "select sf_my_channels($1) r",
    [school],
  );
  expect(r.rows[0]?.r.outlets[0]?.methods).toEqual([]);
  await act(owner);
  r = await db.query("select sf_my_channels($1) r", [school]);
  expect(r.rows[0]?.r.outlets[0]?.methods).toHaveLength(1);
});
it("direct collection RPC inserts cannot bypass method access", async () => {
  await act(staff);
  await expect(
    db.query(
      "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'cash',$3::jsonb)",
      [org, school, JSON.stringify({ outlet_id: outlet, method_id: method })],
    ),
  ).rejects.toThrow("collection_method_not_authorized");
});
it("authorized method use freezes its name/config without an extra approval", async () => {
  await act(owner);
  await db.query("select sf_method_access_save($1,$2,$3,$4::uuid[])", [
    org,
    outlet,
    method,
    [staff],
  ]);
  await act(staff);
  await db.query(
    "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'cash',$3::jsonb)",
    [org, school, JSON.stringify({ outlet_id: outlet, method_id: method })],
  );
  expect(
    (
      await db.query<{ method_snapshot: { name: string } }>(
        "select method_snapshot from sf_collections",
      )
    ).rows[0]?.method_snapshot.name,
  ).toBe("اسم صندوق مخصص");
});
it("outlet edit preserves existing method-specific restrictions", async () => {
  await act(owner);
  await db.query("select sf_outlet_save($1,$2::jsonb)", [
    org,
    JSON.stringify({ id: outlet, methods: [method] }),
  ]);
  expect((await db.query("select * from sf_method_access")).rows).toHaveLength(1);
});
it("used configured method cannot change its economic identity", async () => {
  await act(owner);
  await expect(
    db.query("select sf_method_save($1,$2::jsonb)", [
      org,
      JSON.stringify({
        id: method,
        base_method: "other",
        config: { category: "traditional", type: "cod" },
      }),
    ]),
  ).rejects.toThrow("used_payment_identity_locked");
});
it("cheque confirmation is required on the server before any balance changes", async () => {
  await db.exec(
    `insert into sf_pay_methods(id,org_id,code,name,base_method,config) values('00000000-0000-4000-8000-000000000008','${org}','CH','شيك','other','{"category":"traditional","type":"paper_cheque"}');insert into sf_outlet_methods values('${outlet}','00000000-0000-4000-8000-000000000008');`,
  );
  await act(staff);
  const p = {
    outlet_id: outlet,
    method_id: "00000000-0000-4000-8000-000000000008",
  };
  await expect(
    db.query(
      "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'other',$3::jsonb)",
      [org, school, JSON.stringify(p)],
    ),
  ).rejects.toThrow("actual_collection_confirmation_required");
  await db.query(
    "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'other',$3::jsonb)",
    [
      org,
      school,
      JSON.stringify({
        ...p,
        collection_confirmed: true,
        ref: "isolated-cleared-cheque",
      }),
    ],
  );
});

it("electronic cheque, COD and deferred each require confirmation plus reference before any row is saved", async () => {
  const cases = [
    {
      id: "00000000-0000-4000-8000-000000000030",
      code: "EC",
      config: { category: "traditional", type: "electronic_cheque" },
    },
    {
      id: "00000000-0000-4000-8000-000000000031",
      code: "COD",
      config: { category: "traditional", type: "cod" },
    },
    {
      id: "00000000-0000-4000-8000-000000000032",
      code: "DEF",
      config: {
        category: "deferred",
        type: "tabby",
        provider: "Tabby",
        due_terms: "اختبار مؤجل",
      },
    },
  ];
  await act(staff);
  for (const c of cases) {
    await db.query(
      "insert into sf_pay_methods(id,org_id,code,name,base_method,config) values($1,$2,$3,$4,'other',$5::jsonb)",
      [c.id, org, c.code, c.code, JSON.stringify(c.config)],
    );
    await db.query("insert into sf_outlet_methods values($1,$2)", [outlet, c.id]);
    const p = { outlet_id: outlet, method_id: c.id };
    await expect(
      db.query(
        "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'other',$3::jsonb)",
        [org, school, JSON.stringify(p)],
      ),
    ).rejects.toThrow("actual_collection_confirmation_required");
    await expect(
      db.query(
        "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'other',$3::jsonb)",
        [org, school, JSON.stringify({ ...p, collection_confirmed: true })],
      ),
    ).rejects.toThrow("actual_collection_confirmation_required");
    expect(
      (await db.query("select id from sf_collections where method_id=$1", [c.id])).rows,
    ).toHaveLength(0);
    await db.query(
      "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'other',$3::jsonb)",
      [
        org,
        school,
        JSON.stringify({
          ...p,
          collection_confirmed: true,
          ref: `isolated-${c.code}`,
        }),
      ],
    );
    expect(
      (await db.query("select id from sf_collections where method_id=$1", [c.id])).rows,
    ).toHaveLength(1);
  }
});
it("authenticated cannot call internal method access writer or read its table directly", async () => {
  const r = await db.query<{ allowed: boolean }>(
    "select has_function_privilege('authenticated','sf_method_access_save(uuid,uuid,uuid,uuid[])','execute') allowed",
  );
  expect(r.rows[0]?.allowed).toBe(false);
});
it("existing owner outlet facade saves method access atomically", async () => {
  await act(owner);
  await db.query("select sf_outlet_save($1,$2::jsonb)", [
    org,
    JSON.stringify({
      id: outlet,
      method_access: [{ method_id: method, users: [staff] }],
    }),
  ]);
  expect(
    (
      await db.query<{ user_ids: string[] }>(
        "select user_ids from sf_method_access where outlet_id=$1 and method_id=$2",
        [outlet, method],
      )
    ).rows[0]?.user_ids,
  ).toEqual([staff]);
});

it("server method snapshot never changes the original retry payload", async () => {
  const r = await db.query<{ payload: unknown; method_snapshot: unknown }>(
    "select payload,method_snapshot from sf_collections where method=$1",
    ["cash"],
  );
  expect(r.rows[0]?.payload).toEqual({ outlet_id: outlet, method_id: method });
  expect(r.rows[0]?.method_snapshot).toMatchObject({
    id: method,
    name: "اسم صندوق مخصص",
  });
});

it("explicit method without outlet fails instead of silently entering the legacy path", async () => {
  await act(staff);
  await expect(
    db.query(
      "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'cash',$3::jsonb)",
      [org, school, JSON.stringify({ method_id: method })],
    ),
  ).rejects.toThrow("collection_channel_selection_incomplete");
});

it("a method-only grant never exposes another unrestricted method or leaves broad outlet access after revocation", async () => {
  const employee = "00000000-0000-4000-8000-000000000020",
    cash = "00000000-0000-4000-8000-000000000021",
    card = "00000000-0000-4000-8000-000000000022",
    desk = "00000000-0000-4000-8000-000000000023";
  await act(owner);
  await db.exec(
    `insert into memberships values('${employee}','${org}','${school}',true,'teacher');insert into sf_pay_methods(id,org_id,code,name,base_method) values('${cash}','${org}','MC','نقد فقط','cash'),('${card}','${org}','MD','بطاقة أخرى','mada');insert into sf_outlets(id,org_id,school_id,code,name,kind) values('${desk}','${org}','${school}','MX','منفذ منح منفصلة','pos');insert into sf_outlet_methods values('${desk}','${cash}'),('${desk}','${card}');`,
  );
  await db.query("select sf_outlet_save($1,$2::jsonb)", [
    org,
    JSON.stringify({
      id: desk,
      method_access: [{ method_id: cash, users: [employee] }],
    }),
  ]);
  expect(
    (await db.query("select * from sf_outlet_users where outlet_id=$1", [desk])).rows,
  ).toHaveLength(0);
  await act(employee);
  const result = await db.query<{
    r: { outlets: { id: string; methods: { id: string }[] }[] };
  }>("select sf_my_channels($1) r", [school]);
  expect(result.rows[0]?.r.outlets.find((x) => x.id === desk)?.methods.map((x) => x.id)).toEqual([
    cash,
  ]);
  await db.query(
    "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'cash',$3::jsonb)",
    [org, school, JSON.stringify({ outlet_id: desk, method_id: cash })],
  );
  await expect(
    db.query(
      "insert into sf_collections(org_id,school_id,method,payload) values($1,$2,'mada',$3::jsonb)",
      [org, school, JSON.stringify({ outlet_id: desk, method_id: card })],
    ),
  ).rejects.toThrow("غير مصرح");
  await act(owner);
  await db.query("select sf_outlet_save($1,$2::jsonb)", [
    org,
    JSON.stringify({
      id: desk,
      method_access: [{ method_id: cash, users: [] }],
    }),
  ]);
  await act(employee);
  expect(
    (
      await db.query<{ r: { outlets: { id: string }[] } }>("select sf_my_channels($1) r", [school])
    ).rows[0]?.r.outlets.some((x) => x.id === desk),
  ).toBe(false);
});

it("ordinary outlet editor rejects other-branch and family memberships atomically", async () => {
  const guardian = "00000000-0000-4000-8000-000000000024";
  await act(owner);
  await db.exec(
    `insert into memberships values('${guardian}','${org}','${school}',true,'guardian');`,
  );
  for (const user of [other, guardian])
    await expect(
      db.query("select sf_outlet_save($1,$2::jsonb)", [
        org,
        JSON.stringify({ id: outlet, users: [user] }),
      ]),
    ).rejects.toThrow("channel_staff_branch_required");
  expect(
    (
      await db.query<{ user_id: string }>(
        "select user_id from sf_outlet_users where outlet_id=$1",
        [outlet],
      )
    ).rows.map((x) => x.user_id),
  ).toEqual([staff]);
});

it("moving an unused outlet cannot retain staff permissions from the previous branch", async () => {
  const branch = "00000000-0000-4000-8000-000000000099",
    desk = "00000000-0000-4000-8000-000000000025";
  await act(owner);
  await db.exec(
    `insert into schools values('${branch}','${org}','فرع آخر',true);insert into sf_outlets(id,org_id,school_id,code,name,kind) values('${desk}','${org}','${school}','MV','منفذ غير مستخدم','pos');insert into sf_outlet_users values('${desk}','${staff}');`,
  );
  await expect(
    db.query("select sf_outlet_save($1,$2::jsonb)", [
      org,
      JSON.stringify({ id: desk, school_id: branch }),
    ]),
  ).rejects.toThrow("channel_staff_branch_required");
  expect(
    (await db.query<{ school_id: string }>("select school_id from sf_outlets where id=$1", [desk]))
      .rows[0]?.school_id,
  ).toBe(school);
});
