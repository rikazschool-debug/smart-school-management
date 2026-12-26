// @vitest-environment node
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
import { statementLines } from "@/lib/student-finance/statement";
const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const schema = readFileSync(new URL("../lib/student-finance/schema.sql", import.meta.url), "utf8");
async function user(n = 1) {
  await db.exec(`reset role;select set_config('qa.uid','${id(n)}',false);set role authenticated;`);
}
async function rpc<T = unknown>(name: string, args: unknown[] = []): Promise<T> {
  const r = await db.query<{ v: T }>(
    `select ${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) v`,
    args,
  );
  const row = r.rows[0];
  if (!row) throw new Error("No result");
  return row.v;
}
async function inspect<T = Record<string, unknown>>(query: string, args: unknown[] = []) {
  await db.exec("reset role");
  try {
    return await db.query<T>(query, args);
  } finally {
    await db.exec("set role authenticated");
  }
}
const setup = `create role anon;create role authenticated;create role service_role;create schema auth;grant usage on schema auth to authenticated;
create function auth.uid() returns uuid language sql as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
create table organizations(id uuid primary key,is_active boolean default true);
create table schools(id uuid primary key,org_id uuid,name text,is_active boolean default true);
create table academic_years(id uuid primary key,school_id uuid,name text,start_date date,end_date date);
create table stages(id uuid primary key,school_id uuid,name text);
create table grades(id uuid primary key,school_id uuid,stage_id uuid,name text);
create table terms(id uuid primary key,school_id uuid,year_id uuid,name text,start_date date);
create table sections(id uuid primary key,school_id uuid,grade_id uuid,year_id uuid,term_id uuid,name text);
create table students(id uuid primary key,school_id uuid,full_name text,status text default 'active',birth_date date,created_at timestamptz default now());
create table guardians(id uuid primary key,user_id uuid,national_id text);
create table student_guardians(student_id uuid,guardian_id uuid,verified boolean,can_follow boolean,created_at timestamptz default now());
create table enrollments(id uuid primary key default gen_random_uuid(),student_id uuid,school_id uuid,year_id uuid,section_id uuid,status text default 'active',created_at timestamptz default now());
create table mt_buses(id uuid primary key,school_id uuid,org_id uuid,code text,plate text,capacity integer,active boolean default true,op_status text default 'available');
create table qa_permissions(user_id uuid,school_id uuid,action text);
create function is_org_owner(uuid) returns boolean language sql as $$select auth.uid()='${id(1)}' and $1='${id(10)}'$$;
create function section_enabled(uuid,text) returns boolean language sql as $$select true$$;
create function perm_allows(uuid,text,text) returns boolean language sql as $$select exists(select 1 from qa_permissions where user_id=auth.uid() and school_id=$1 and action=$3)$$;
create function is_guardian_of(uuid) returns boolean language sql as $$select exists(select 1 from student_guardians sg join guardians g on g.id=sg.guardian_id where sg.student_id=$1 and sg.verified and sg.can_follow and g.user_id=auth.uid())$$;
insert into organizations values('${id(10)}',true),('${id(20)}',true);
insert into schools values('${id(11)}','${id(10)}','Synthetic A',true),('${id(12)}','${id(10)}','Synthetic B',true),('${id(21)}','${id(20)}','Other',true);
insert into academic_years values('${id(30)}','${id(11)}','QA-year','2026-08-01','2027-07-31'),('${id(31)}','${id(12)}','QA-year','2026-08-01','2027-07-31'),('${id(32)}','${id(11)}','Next-year','2027-08-01','2028-07-31');
insert into stages values('${id(40)}','${id(11)}','Stage A'),('${id(41)}','${id(12)}','Stage B');
insert into grades values('${id(50)}','${id(11)}','${id(40)}','Grade A'),('${id(51)}','${id(12)}','${id(41)}','Grade B');
insert into sections values('${id(60)}','${id(11)}','${id(50)}','${id(30)}',null),('${id(61)}','${id(12)}','${id(51)}','${id(31)}',null);
insert into students(id,school_id,full_name,birth_date) values('${id(70)}','${id(11)}','Synthetic Child A','2012-01-01'),('${id(71)}','${id(12)}','Synthetic Child B','2013-01-01'),('${id(72)}','${id(11)}','Unrelated','2014-01-01'),('${id(73)}','${id(11)}','No prices','2015-01-01');
insert into guardians values('${id(80)}','${id(6)}','QA-verified-parent'),('${id(81)}','${id(6)}','QA-verified-parent');
insert into student_guardians values('${id(70)}','${id(80)}',true,true),('${id(71)}','${id(81)}',true,true);
insert into enrollments(student_id,school_id,year_id,section_id) values('${id(70)}','${id(11)}','${id(30)}','${id(60)}'),('${id(71)}','${id(12)}','${id(31)}','${id(61)}'),('${id(72)}','${id(11)}','${id(30)}','${id(60)}');
insert into mt_buses values('${id(90)}','${id(11)}','${id(10)}','QA-BUS','QA',1,true,'available'),('${id(91)}','${id(12)}','${id(10)}','QA-B','QA',3,true,'available');
insert into qa_permissions values('${id(2)}','${id(11)}','view'),('${id(2)}','${id(11)}','collect'),('${id(2)}','${id(11)}','discount'),('${id(2)}','${id(11)}','transport');`;
beforeAll(async () => {
  await db.exec(setup);
  const backup = await db.dumpDataDir();
  const restored = new PGlite({ loadDataDir: backup });
  expect((await restored.query("select * from students")).rows).toHaveLength(4);
  await restored.close();
  await db.exec(schema);
  await user();
}, 30000);
afterAll(async () => {
  await db.close();
});
const price = (kind = "tuition", school = 11, year = 30, grade = 50, type = "") => ({
  year_id: id(year),
  kind,
  grade_id: kind === "tuition" ? id(grade) : null,
  transport_type: type,
  term1: "1000.00",
  term2: "1500.00",
  status: "approved",
});
let tuition = "",
  transport = "",
  ob1 = "",
  ob2 = "",
  discount = "",
  collection = "";
const discountInput = (name: string, overrides: Record<string, unknown> = {}) => ({
  year_key: "QA-year",
  name,
  value_type: "percent",
  value: "10",
  starts: "2020-01-01",
  ends: "2099-12-31",
  kind: "tuition",
  terms: [1, 2],
  stackable: true,
  ...overrides,
});
it("does not backfill existing students when installing the schema", async () => {
  await user();
  const r = await inspect("select * from sf_obligations");
  expect(r.rows).toHaveLength(0);
});
it("only organization owner configures fees and discounts", async () => {
  await user(2);
  await expect(rpc("sf_setup_save", [id(11), "price", price()])).rejects.toThrow();
  await user();
  tuition = await rpc<string>("sf_setup_save", [id(11), "price", price()]);
  expect(tuition).toMatch(/^[a-f0-9-]{36}$/);
});
it("blocks duplicate school-grade-year fees and wrong-school academic IDs", async () => {
  await expect(rpc("sf_setup_save", [id(11), "price", price()])).rejects.toThrow();
  await expect(rpc("sf_setup_save", [id(11), "price", price("tuition", 11, 31)])).rejects.toThrow(
    "العام خارج الفرع",
  );
});
it("creates independent term obligations with a frozen price snapshot and retry uniqueness", async () => {
  await rpc("sf_create_tuition", [id(70), id(30)]);
  await rpc("sf_create_tuition", [id(70), id(30)]);
  const rows = (
    await inspect<{ id: string; amount: number }>(
      "select id,amount from sf_obligations where student_id=$1 order by term",
      [id(70)],
    )
  ).rows;
  expect(rows.map((x) => Number(x.amount))).toEqual([1000, 1500]);
  ob1 = rows[0]?.id ?? "";
  ob2 = rows[1]?.id ?? "";
  expect(ob1 && ob2).toBeTruthy();
});
it("changed fee setup never reprices previous obligations", async () => {
  await rpc("sf_setup_save", [id(11), "price", { ...price(), id: tuition, term1: "1100" }]);
  expect(
    Number(
      (await inspect<{ amount: number }>("select amount from sf_obligations where id=$1", [ob1]))
        .rows[0]?.amount,
    ),
  ).toBe(1000);
});
it("copies prior-year configuration as drafts without overwriting or generating charges", async () => {
  expect(await rpc("sf_copy_prices", [id(11), id(30), id(32)])).toBe(1);
  expect(await rpc("sf_copy_prices", [id(11), id(30), id(32)])).toBe(0);
  expect(
    (await inspect<{ status: string }>("select status from sf_prices where year_id=$1", [id(32)]))
      .rows[0]?.status,
  ).toBe("draft");
});
it("approved zero is not missing setup", async () => {
  await rpc("sf_setup_save", [
    id(12),
    "price",
    { ...price("tuition", 12, 31, 51), term1: "0", term2: "0" },
  ]);
  await rpc("sf_create_tuition", [id(71), id(31)]);
  expect(
    (await inspect("select id from sf_obligations where student_id=$1", [id(71)])).rows,
  ).toHaveLength(2);
});
it("non-subscribers receive no transport obligations", async () => {
  expect(
    (
      await inspect("select id from sf_obligations where student_id=$1 and kind='transport'", [
        id(70),
      ])
    ).rows,
  ).toHaveLength(0);
});
it("transport prices come only from approved central configuration", async () => {
  await expect(
    rpc("sf_transport_save", [
      id(70),
      id(30),
      1,
      { active: true, bus_id: id(90), transport_type: "round_trip" },
    ]),
  ).rejects.toThrow("غير مهيأة");
  transport = await rpc<string>("sf_setup_save", [
    id(11),
    "price",
    price("transport", 11, 30, 50, "round_trip"),
  ]);
  await rpc("sf_transport_save", [
    id(70),
    id(30),
    1,
    { active: true, bus_id: id(90), transport_type: "round_trip" },
  ]);
  expect(
    Number(
      (
        await inspect<{ amount: number }>(
          "select amount from sf_obligations where student_id=$1 and kind='transport'",
          [id(70)],
        )
      ).rows[0]?.amount,
    ),
  ).toBe(1000);
});
it("enforces bus capacity and rejects another-school bus", async () => {
  await expect(
    rpc("sf_transport_save", [
      id(72),
      id(30),
      1,
      { active: true, bus_id: id(90), transport_type: "round_trip" },
    ]),
  ).rejects.toThrow("سعة الباص");
  await expect(
    rpc("sf_transport_save", [
      id(70),
      id(30),
      2,
      { active: true, bus_id: id(91), transport_type: "round_trip" },
    ]),
  ).rejects.toThrow("غير متاح");
});
it("bus placement exposes one approved subscription charge in the same student account after retries", async () => {
  await rpc("sf_transport_save", [
    id(70),
    id(30),
    1,
    { active: true, bus_id: id(90), transport_type: "round_trip" },
  ]);
  const account = await rpc<{
    obligations: { kind: string; term: number; amount: number }[];
  }>("sf_get", [id(70), id(30)]);
  const charges = account.obligations.filter((o) => o.kind === "transport" && o.term === 1);
  expect(charges).toHaveLength(1);
  expect(Number(charges[0]?.amount)).toBe(1000);
});
it("changing and removing a bus allocation preserves student identity and financial history", async () => {
  await inspect(
    "insert into mt_buses(id,school_id,org_id,code,plate,capacity) values($1,$2,$3,$4,$5,10)",
    [id(92), id(11), id(10), "QA-second", "QA-second"],
  );
  await rpc("sf_transport_save", [
    id(72),
    id(30),
    1,
    { active: true, bus_id: id(92), transport_type: "round_trip" },
  ]);
  const before = (
    await inspect<{ id: string }>("select id from sf_transport where student_id=$1", [id(72)])
  ).rows[0]?.id;
  await inspect(
    "insert into mt_buses(id,school_id,org_id,code,plate,capacity) values($1,$2,$3,$4,$5,10)",
    [id(93), id(11), id(10), "QA-third", "QA-third"],
  );
  await rpc("sf_transport_save", [
    id(72),
    id(30),
    1,
    { active: true, bus_id: id(93), transport_type: "round_trip" },
  ]);
  expect(
    (
      await inspect<{ id: string; student_id: string; bus_id: string }>(
        "select id,student_id,bus_id from sf_transport where student_id=$1",
        [id(72)],
      )
    ).rows[0],
  ).toEqual({ id: before, student_id: id(72), bus_id: id(93) });
  expect(await rpc("sf_bus_roster", [id(92), id(30), 1])).toEqual([]);
  await rpc("sf_transport_save", [id(72), id(30), 1, { active: false }]);
  expect(await rpc("sf_bus_roster", [id(93), id(30), 1])).toEqual([]);
  const obs = (
    await inspect<{ amount: number; status: string }>(
      "select amount,status from sf_obligations where student_id=$1 and kind='transport'",
      [id(72)],
    )
  ).rows;
  expect(obs).toHaveLength(1);
  expect(Number(obs[0]?.amount)).toBe(0);
  expect(obs[0]?.status).toBe("void");
});
for (const paid of [0, 400, 1000])
  it(`transport cancellation with ${paid} recorded of 1000 preserves payment and yields ${paid} credit`, async () => {
    await db.exec("begin");
    try {
      await user(2);
      await rpc("sf_transport_save", [
        id(72),
        id(30),
        1,
        { active: true, bus_id: id(92), transport_type: "round_trip" },
      ]);
      const ob = (
        await inspect<{ id: string }>(
          "select id from sf_obligations where student_id=$1 and kind='transport' and term=1",
          [id(72)],
        )
      ).rows[0]?.id;
      if (!ob) throw Error("Missing transport obligation");
      let payment: string | null = null;
      if (paid)
        payment = await rpc<string>("sf_collect", [
          id(72),
          crypto.randomUUID(),
          {
            method: "cash",
            paid_at: "2026-12-06",
            allocations: [{ obligation_id: ob, amount: paid }],
          },
        ]);
      await rpc("sf_transport_save", [id(72), id(30), 1, { active: false }]);
      expect(await rpc("sf_bus_roster", [id(92), id(30), 1])).toEqual([]);
      const account = await rpc<{
        obligations: {
          id: string;
          status: string;
          balance: {
            gross: number;
            recorded: number;
            remaining: number;
            credit: number;
          };
        }[];
      }>("sf_get", [id(72), id(30)]);
      const item = account.obligations.find((o) => o.id === ob);
      expect(item?.status).toBe("void");
      expect(Number(item?.balance.gross)).toBe(0);
      expect(Number(item?.balance.recorded)).toBe(paid);
      expect(Number(item?.balance.remaining)).toBe(0);
      expect(Number(item?.balance.credit)).toBe(paid);
      if (payment)
        expect(
          (
            await inspect<{ status: string }>("select status from sf_collections where id=$1", [
              payment,
            ])
          ).rows[0]?.status,
        ).toBe("pending_accounting");
    } finally {
      await db.exec("rollback");
      await user();
    }
  });
it("accounting-confirmed transport cannot be cancelled even by authorized staff", async () => {
  await db.exec("begin");
  try {
    await user(2);
    await rpc("sf_transport_save", [
      id(72),
      id(30),
      1,
      { active: true, bus_id: id(92), transport_type: "round_trip" },
    ]);
    await inspect(
      "update sf_obligations set accounting_confirmed=true where student_id=$1 and kind='transport'",
      [id(72)],
    );
    await expect(rpc("sf_transport_save", [id(72), id(30), 1, { active: false }])).rejects.toThrow(
      "يتطلب تسوية معتمدة",
    );
  } finally {
    await db.exec("rollback");
    await user();
  }
});
it("percentage discounts are exact, eligibility-checked and cannot repeat", async () => {
  discount = await rpc<string>("sf_setup_save", [id(11), "discount", discountInput("QA percent")]);
  await rpc("sf_discount_apply", [id(70), discount, [ob1]]);
  expect(
    Number(
      (
        await inspect<{ amount: number }>("select amount from sf_applied where discount_id=$1", [
          discount,
        ])
      ).rows[0]?.amount,
    ),
  ).toBe(100);
  await expect(rpc("sf_discount_apply", [id(70), discount, [ob1]])).rejects.toThrow("مسبقاً");
});
it("rejects expired scheduled disabled and nonstackable discounts", async () => {
  for (const [name, patch] of [
    ["expired", { ends: "2020-12-31" }],
    ["scheduled", { starts: "2098-01-01" }],
    ["disabled", { active: false }],
    ["no-stack", { stackable: false }],
  ] as const) {
    const d = await rpc<string>("sf_setup_save", [id(11), "discount", discountInput(name, patch)]);
    await expect(rpc("sf_discount_apply", [id(70), d, [ob1]])).rejects.toThrow("غير متاح");
  }
});
it("fixed total discount is a single budget across terms", async () => {
  const d = await rpc<string>("sf_setup_save", [
    id(11),
    "discount",
    discountInput("QA fixed total", {
      value_type: "fixed",
      value: "150",
      fixed_scope: "total",
    }),
  ]);
  await rpc("sf_discount_apply", [id(70), d, [ob1, ob2]]);
  const rows = (
    await inspect<{ amount: number }>(
      "select amount from sf_applied where discount_id=$1 order by amount",
      [d],
    )
  ).rows;
  expect(rows.reduce((sum, r) => sum + Number(r.amount), 0)).toBe(150);
});
it("sibling eligibility spans group branches through verified parent identity", async () => {
  await db.exec("reset role");
  const r = await inspect<{ student_id: string; rank: number }>(
    "select * from _sf_siblings($1,$2,1)",
    [id(70), id(30)],
  );
  expect(r.rows.map((x) => x.student_id)).toEqual([id(70), id(71)]);
  await user();
});
it("unverified and same-name unrelated students are not siblings", async () => {
  await db.exec("reset role");
  await inspect("insert into student_guardians values($1,$2,false,true)", [id(72), id(80)]);
  expect(
    (await inspect("select * from _sf_siblings($1,$2,1)", [id(70), id(30)])).rows,
  ).toHaveLength(2);
  await user();
});
it("manual sibling deletion creates a durable scoped exception", async () => {
  const d = await rpc<string>("sf_setup_save", [
    id(11),
    "discount",
    discountInput("QA siblings", { automatic: true, sibling_min: 2 }),
  ]);
  await db.exec("reset role");
  await inspect("select _sf_refresh($1)", [id(70)]);
  const a =
    (
      await inspect<{ id: string }>(
        "select id from sf_applied where discount_id=$1 and obligation_id=$2",
        [d, ob1],
      )
    ).rows[0]?.id ?? "";
  await user();
  await rpc("sf_override", [id(70), "discount_remove", a, null, "QA remove sibling"]);
  await db.exec("reset role");
  await inspect("select _sf_refresh($1)", [id(70)]);
  expect(
    (
      await inspect<{ active: boolean; manual_override: boolean }>(
        "select active,manual_override from sf_applied where id=$1",
        [a],
      )
    ).rows[0],
  ).toEqual({ active: false, manual_override: true });
  await user();
});
it("requires reasons and prevents delegated override rights", async () => {
  const a =
    (await inspect<{ id: string }>("select id from sf_applied where discount_id=$1", [discount]))
      .rows[0]?.id ?? "";
  await expect(rpc("sf_override", [id(70), "discount_edit", a, 50, ""])).rejects.toThrow("سبب");
  await user(2);
  await expect(rpc("sf_override", [id(70), "discount_edit", a, 50, "QA reason"])).rejects.toThrow(
    "صلاحية",
  );
  await user();
});
it("records partial collection with explicit allocations, and retries return same intent", async () => {
  const payload = {
    method: "cash",
    paid_at: "2026-11-24",
    allocations: [{ obligation_id: ob1, amount: "100.00" }],
  };
  collection = await rpc<string>("sf_collect", [id(70), id(100), payload]);
  expect(await rpc("sf_collect", [id(70), id(100), payload])).toBe(collection);
  expect(
    (await inspect("select collection_id from sf_allocations where collection_id=$1", [collection]))
      .rows,
  ).toHaveLength(1);
  await expect(
    rpc("sf_collect", [id(70), id(100), { ...payload, method: "bank" }]),
  ).rejects.toThrow("إعادة المحاولة");
});
it("rejects zero negative excess and duplicate allocation payments", async () => {
  for (const amount of ["0", "-1", "100000", "NaN"])
    await expect(
      rpc("sf_collect", [
        id(70),
        crypto.randomUUID(),
        {
          method: "cash",
          paid_at: "2026-11-24",
          allocations: [{ obligation_id: ob1, amount }],
        },
      ]),
    ).rejects.toThrow();
  await expect(
    rpc("sf_collect", [
      id(70),
      crypto.randomUUID(),
      {
        method: "cash",
        paid_at: "2026-11-24",
        allocations: [
          { obligation_id: ob1, amount: "1" },
          { obligation_id: ob1, amount: "1" },
        ],
      },
    ]),
  ).rejects.toThrow("مكرر");
});
it("pending collection and its outbox are never accounting confirmation", async () => {
  expect(
    (
      await inspect<{ status: string; accounting_confirmed: boolean }>(
        "select status,accounting_confirmed from sf_collections where id=$1",
        [collection],
      )
    ).rows[0],
  ).toEqual({ status: "pending_accounting", accounting_confirmed: false });
  expect(
    (await inspect<{ state: string }>("select distinct state from sf_outbox")).rows.map(
      (x) => x.state,
    ),
  ).toEqual(["blocked"]);
});
it("transport exemption preserves the active bus roster and prevents recreation", async () => {
  const b =
    (
      await inspect<{ id: string }>(
        "select id from sf_obligations where student_id=$1 and kind='transport'",
        [id(70)],
      )
    ).rows[0]?.id ?? "";
  await rpc("sf_override", [id(70), "transport_exempt", b, null, "QA fee exemption"]);
  await rpc("sf_transport_save", [
    id(70),
    id(30),
    1,
    { active: true, bus_id: id(90), transport_type: "round_trip" },
  ]);
  expect(await rpc<unknown[]>("sf_bus_roster", [id(90), id(30), 1])).toHaveLength(1);
  expect(
    Number(
      (await inspect<{ amount: number }>("select amount from sf_obligations where id=$1", [b]))
        .rows[0]?.amount,
    ),
  ).toBe(0);
});
it("transport cancellation removes the student from roster without deleting history", async () => {
  const b =
    (
      await inspect<{ id: string }>(
        "select id from sf_obligations where student_id=$1 and kind='transport'",
        [id(70)],
      )
    ).rows[0]?.id ?? "";
  await rpc("sf_override", [id(70), "transport_cancel", b, null, "QA cancel transport"]);
  expect(await rpc("sf_bus_roster", [id(90), id(30), 1])).toEqual([]);
  expect((await inspect("select * from sf_obligations where id=$1", [b])).rows).toHaveLength(1);
});
it("reversal preserves the collection, allocations and append-only history", async () => {
  await rpc("sf_reverse", [id(70), collection, "QA reversal"]);
  expect(
    (
      await inspect<{ status: string }>("select status from sf_collections where id=$1", [
        collection,
      ])
    ).rows[0]?.status,
  ).toBe("reversed");
  await db.exec("reset role");
  await expect(db.exec("delete from sf_events")).rejects.toThrow("محمي");
  await user();
});
it("guardian reads only linked children, student and foreign branch staff cannot see finance", async () => {
  await user(6);
  expect((await rpc<{ student: { id: string } }>("sf_get", [id(70), id(30)])).student.id).toBe(
    id(70),
  );
  await expect(rpc("sf_get", [id(72), id(30)])).rejects.toThrow();
  await user(7);
  await expect(rpc("sf_get", [id(70), id(30)])).rejects.toThrow();
  await user(2);
  await expect(rpc("sf_get", [id(71), id(31)])).rejects.toThrow();
  await user();
});
it("anonymous direct access and internal helper execution are denied", async () => {
  await db.exec("reset role;set role anon");
  await expect(db.exec(`select sf_get('${id(70)}')`)).rejects.toThrow("permission denied");
  await user(2);
  await expect(db.exec(`select _sf_refresh('${id(70)}')`)).rejects.toThrow("permission denied");
  await expect(db.exec("select * from sf_obligations")).rejects.toThrow("permission denied");
  await user();
});
it("mapping setup cannot activate Wafeq or store a secret", async () => {
  await expect(rpc("sf_mapping_save", [id(11), { api_key: "never-store" }])).rejects.toThrow(
    "مفاتيح",
  );
  await rpc("sf_mapping_save", [
    id(11),
    { organization_ref: "QA-org", tuition_account: "QA-account" },
  ]);
  expect(
    (await rpc<{ integration: { mode: string } }>("sf_setup", [id(11)])).integration.mode,
  ).toBe("disabled");
});

it("closed-year setup rejects owner tuition edits using the applied migration", async () => {
  await db.exec("reset role; alter table academic_years add column status text default 'current';");
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261201103838_997f617a-d430-4036-baae-b07921158f30.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  // Apply the follow-up correction exactly as deployed, so ambiguous SQL aliases regress here.
  await db.exec(
    readFileSync(
      new URL(
        "../../supabase/migrations/20261201104121_01ab8e05-c74b-4b64-a813-0fe997f8bfbd.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await inspect("update academic_years set status='closed' where id=$1", [id(30)]);
  await user();
  await expect(
    rpc("sf_setup_save", [id(11), "price", { ...price(), id: tuition, term1: 99 }]),
  ).rejects.toThrow("العام مغلق");
});
it("closed-year transport edits cannot bypass the lock", async () => {
  await user();
  await expect(
    rpc("sf_setup_save", [id(11), "price", { ...price("transport"), id: transport, term1: 99 }]),
  ).rejects.toThrow("العام مغلق");
});
it("closed-year bulk price edits cannot bypass the lock", async () => {
  await expect(inspect("update sf_prices set term1=99 where year_id=$1", [id(30)])).rejects.toThrow(
    "العام مغلق",
  );
});
it("closed-year destination refuses copy even if all prices already exist", async () => {
  await user();
  await expect(rpc("sf_copy_prices", [id(11), id(32), id(30)])).rejects.toThrow("العام مغلق");
});
it("closed-year source remains usable for copying into an open year", async () => {
  await user();
  expect(await rpc("sf_copy_prices", [id(11), id(30), id(32)])).toBe(1);
  expect(
    (
      await inspect<{ status: string }>(
        "select status from sf_prices where year_id=$1 and kind='transport'",
        [id(32)],
      )
    ).rows[0]?.status,
  ).toBe("draft");
});
it("discount creation and old-scope changes are frozen for closed schools", async () => {
  await user();
  await expect(
    rpc("sf_setup_save", [id(11), "discount", discountInput("Closed setup")]),
  ).rejects.toThrow("العام مغلق");
  await expect(
    rpc("sf_setup_save", [
      id(11),
      "discount",
      { ...discountInput("Changed scope"), id: discount, school_ids: [id(12)] },
    ]),
  ).rejects.toThrow("العام مغلق");
  const d = await rpc<string>("sf_setup_save", [
    id(12),
    "discount",
    discountInput("Open school", { school_ids: [id(12)] }),
  ]);
  expect(d).toMatch(/^[a-f0-9-]{36}$/);
});
it("synthetic collection receipts capture each point-in-time balance inside one transaction", async () => {
  await db.exec("reset role");
  await db.exec(
    `create function _adm_name(uuid) returns text language sql as $$select 'Test employee'$$; create table sf_counters(org_id uuid,kind text,n bigint,primary key(org_id,kind)); alter table students add column national_id text; alter table students add column csmart_no text; alter table students add column is_synthetic boolean not null default false; alter table guardians add column full_name text;`,
  );
  const phase3 = readFileSync(
    new URL("../lib/student-finance/phase3.sql", import.meta.url),
    "utf8",
  );
  await db.exec(
    phase3.slice(
      phase3.indexOf("create table public.sf_receipts"),
      phase3.indexOf("create function public._sf_receipt_json"),
    ),
  );
  const receiptFix = readFileSync(
    new URL(
      "../../supabase/migrations/20261215070028_9d309938-5ab6-49c7-b241-085958d9b877.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(receiptFix);
  await db.exec(
    `insert into academic_years(id,school_id,name,status) values('${id(33)}','${id(11)}','Exact closed cycle','current');`,
  );
  await inspect("update students set is_synthetic=true where id=$1", [id(72)]);
  await user();
  const priceId = await rpc<string>("sf_setup_save", [
    id(11),
    "price",
    { ...price(), year_id: id(33), term1: 1000, term2: 0 },
  ]);
  await inspect(
    `insert into sf_obligations(id,student_id,school_id,year_id,term,kind,price_id,price_snapshot,original,amount) select $1,$2,school_id,year_id,1,'tuition',id,to_jsonb(p),1000,1000 from sf_prices p where id=$3`,
    [id(200), id(72), priceId],
  );
  await inspect("update academic_years set status='closed' where id=$1", [id(33)]);
  const before = (await inspect("select * from sf_prices where id=$1", [priceId])).rows[0];
  await user(2);
  const payload = {
    method: "cash",
    paid_at: "2026-12-01",
    allocations: [{ obligation_id: id(200), amount: "400.00" }],
  };
  const c = await rpc<string>("sf_collect", [id(72), id(201), payload]);
  expect(await rpc("sf_collect", [id(72), id(201), payload])).toBe(c);
  const firstReceipt = (
    await inspect<{
      snapshot: { after: { recorded: string; remaining: string } };
    }>("select snapshot from sf_receipts where collection_id=$1", [c])
  ).rows[0]?.snapshot;
  expect(Number(firstReceipt?.after.recorded)).toBe(400);
  expect(Number(firstReceipt?.after.remaining)).toBe(600);
  const second = await rpc<string>("sf_collect", [
    id(72),
    id(202),
    { ...payload, allocations: [{ obligation_id: id(200), amount: "300.00" }] },
  ]);
  const secondReceipt = (
    await inspect<{
      snapshot: { after: { recorded: string; remaining: string } };
    }>("select snapshot from sf_receipts where collection_id=$1", [second])
  ).rows[0]?.snapshot;
  expect(Number(secondReceipt?.after.recorded)).toBe(700);
  expect(Number(secondReceipt?.after.remaining)).toBe(300);
  const balance = (
    await inspect<{ remaining: string }>("select _sf_balance($1)->>'remaining' remaining", [
      id(200),
    ])
  ).rows[0];
  expect(Number(balance?.remaining)).toBe(300);
  expect(
    (await inspect("select * from sf_receipts where collection_id in ($1,$2)", [c, second])).rows,
  ).toHaveLength(2);
  expect((await inspect("select * from sf_prices where id=$1", [priceId])).rows[0]).toEqual(before);
  expect(
    Number(
      (
        await inspect<{ original: number }>("select original from sf_obligations where id=$1", [
          id(200),
        ])
      ).rows[0]?.original,
    ),
  ).toBe(1000);
});

// Run only these new channel-enabled cases for closure; all fixtures live in PGlite, never the app DB.
const channelDb = new PGlite();
afterAll(() => channelDb.close());
let channelCycleInstalled = false;
it.each(["cash", "mada", "bank"])(
  "channel-enabled %s saves one collection/event/receipt on replay and bank alone opens review",
  async (method) => {
    const db = channelDb;
    const user = async (n = 1) =>
      db.exec(`reset role;select set_config('qa.uid','${id(n)}',false);set role authenticated;`);
    const rpc = async <T = unknown>(name: string, args: unknown[]): Promise<T> => {
      const result = await db.query<{ v: T }>(
        `select ${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) v`,
        args,
      );
      const row = result.rows[0];
      if (!row) throw Error("No result");
      return row.v;
    };
    const inspect = async <T = Record<string, unknown>>(sql: string, args: unknown[]) => {
      await db.exec("reset role");
      try {
        return await db.query<T>(sql, args);
      } finally {
        await db.exec("set role authenticated");
      }
    };
    if (!channelCycleInstalled) {
      await db.exec(setup);
      await db.exec(schema);
      await db.exec("reset role");
      await db.exec(
        `create table memberships(user_id uuid,org_id uuid,school_id uuid,is_active boolean,role text);create table profiles(id uuid,full_name text,email text);create table wf_connections(id uuid,org_id uuid);create table wf_references(external_id text,payload jsonb,connection_id uuid,resource text,active boolean);alter table sf_collections add column payment_gateway text;create function _adm_name(uuid) returns text language sql as $$select 'Isolated operator'$$;alter table students add column national_id text;`,
      );
      const receiptSql = readFileSync(
        new URL("../lib/student-finance/phase3.sql", import.meta.url),
        "utf8",
      );
      await db.exec(
        receiptSql.slice(
          receiptSql.indexOf("create table public.sf_counters"),
          receiptSql.indexOf("create function public._sf_receipt_json"),
        ),
      );
      await db.exec(
        readFileSync(
          new URL(
            "../../supabase/migrations/20261214161414_7f5f83b9-4854-48a4-8cf4-81cddb48bfcf.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      for (const name of ["method-policy", "access-facade", "idempotency", "explicit-selection"])
        await db.exec(
          readFileSync(new URL(`../../db/sf-channel-${name}.sql`, import.meta.url), "utf8"),
        );
      await db.exec(
        `DO $$DECLARE d text;BEGIN d:=pg_get_functiondef('public._sf_collection_channel()'::regprocedure);EXECUTE replace(d,'IF NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN','IF NOT is_org_owner(x.org_id) AND NOT EXISTS(SELECT 1 FROM sf_outlet_users WHERE outlet_id=x.id AND user_id=auth.uid()) THEN');END$$;`,
      );
      await db.exec(
        readFileSync(new URL("../../db/sf-channel-grant-isolation.sql", import.meta.url), "utf8"),
      );
      await db.exec(
        readFileSync(
          new URL(
            "../../supabase/migrations/20261201074249_19185254-cafe-47f2-8423-7579c79536b4.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      const transferSql = readFileSync(
        new URL(
          "../../supabase/migrations/20261202135920_67707983-f311-43c2-80b3-1e0c5dc835a4.sql",
          import.meta.url,
        ),
        "utf8",
      );
      await db.exec(transferSql.slice(transferSql.indexOf("-- 2) Bank transfers:")));
      await db.exec(
        `insert into memberships values('${id(2)}','${id(10)}','${id(11)}',true,'teacher');insert into sf_outlets(id,org_id,school_id,code,name,kind) values('${id(220)}','${id(10)}','${id(11)}','CYCLE','Synthetic cycle outlet','pos');insert into sf_outlet_users values('${id(220)}','${id(2)}');insert into sf_pay_methods(id,org_id,code,name,base_method) values('${id(221)}','${id(10)}','CASH','Synthetic cash','cash'),('${id(222)}','${id(10)}','MADA','Synthetic mada','mada'),('${id(223)}','${id(10)}','BANK','Synthetic bank','bank');insert into sf_outlet_methods values('${id(220)}','${id(221)}'),('${id(220)}','${id(222)}'),('${id(220)}','${id(223)}');insert into sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) values('${id(210)}','${id(70)}','${id(11)}','${id(30)}',1,'tuition','{}',1000,1000);`,
      );
      channelCycleInstalled = true;
    }
    await user(2);
    const n = ["cash", "mada", "bank"].indexOf(method),
      request = id(230 + n),
      payload = {
        method,
        paid_at: "2026-12-16",
        outlet_id: id(220),
        method_id: id(221 + n),
        allocations: [{ obligation_id: id(210), amount: 100 }],
      };
    const name = method === "bank" ? "sf_transfer_submit" : "sf_collect";
    const collection = await rpc<string>(name, [id(70), request, payload]);
    expect(await rpc(name, [id(70), request, payload])).toBe(collection);
    await expect(rpc(name, [id(70), request, { ...payload, ref: "changed" }])).rejects.toThrow(
      "إعادة المحاولة",
    );
    expect(
      (await inspect("select id from sf_collections where request_key=$1", [request])).rows,
    ).toHaveLength(1);
    expect(
      (
        await inspect("select collection_id from sf_allocations where collection_id=$1", [
          collection,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await inspect(
          "select id from sf_events where action='collection_record' and subject_id=$1",
          [collection],
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (await inspect("select id from sf_receipts where collection_id=$1", [collection])).rows,
    ).toHaveLength(1);
    expect(
      (await inspect("select id from sf_pending_transfers where collection_id=$1", [collection]))
        .rows,
    ).toHaveLength(method === "bank" ? 1 : 0);
    const row = (
      await inspect<{
        payload: unknown;
        method_snapshot: { name: string };
        accounting_confirmed: boolean;
      }>("select payload,method_snapshot,accounting_confirmed from sf_collections where id=$1", [
        collection,
      ])
    ).rows[0];
    expect(row?.payload).toEqual(payload);
    expect(row?.method_snapshot.name).toBe(`Synthetic ${method}`);
    expect(row?.accounting_confirmed).toBe(false);
    const snapshot = (
      await inspect<{
        snapshot: { after: { recorded: string; remaining: string } };
      }>("select snapshot from sf_receipts where collection_id=$1", [collection])
    ).rows[0]?.snapshot;
    expect(Number(snapshot?.after.recorded)).toBe((n + 1) * 100);
    expect(Number(snapshot?.after.remaining)).toBe(1000 - (n + 1) * 100);
    // Recover the same committed request after reopening the isolated database, not by recording again.
    await db.exec("reset role");
    const restored = new PGlite({ loadDataDir: await db.dumpDataDir() });
    try {
      await restored.exec(`select set_config('qa.uid','${id(2)}',false);set role authenticated;`);
      const finance = await restored.query<{ v: Record<string, unknown> }>(
        "select sf_get($1,$2) v",
        [id(70), id(30)],
      );
      const recovered = (finance.rows[0]?.v["collections"] ?? []) as {
        id: string;
        request_key: string;
      }[];
      expect(recovered.filter((r) => r.request_key === request).map((r) => r.id)).toEqual([
        collection,
      ]);
      expect(statementLines([finance.rows[0]?.v ?? {}]).closing).toBe(1000 - (n + 1) * 100);
      await restored.exec(
        `reset role;select set_config('qa.uid','${id(6)}',false);set role authenticated;`,
      );
      await expect(
        restored.query("select sf_collect($1,$2,$3::jsonb)", [
          id(70),
          id(240 + n),
          JSON.stringify(payload),
        ]),
      ).rejects.toThrow("ليست لديك صلاحية مالية لهذا الفرع");
      await expect(restored.query("select sf_get($1)", [id(72)])).rejects.toThrow("غير مصرح");
      await restored.exec("reset role");
      const receipt = (
        await restored.query<Record<string, unknown>>(
          "select * from sf_receipts where collection_id=$1",
          [collection],
        )
      ).rows[0];
      expect(receipt?.["student_id"]).toBe(id(70));
      expect(
        (await restored.query("select id from sf_collections where request_key=$1", [request]))
          .rows,
      ).toHaveLength(1);
      const evidence = join(process.platform === "win32" ? tmpdir() : "/tmp", "wafeq-final-1200");
      mkdirSync(evidence, { recursive: true });
      writeFileSync(
        join(evidence, method + "-cycle.json"),
        JSON.stringify({
          receipt,
          finance: finance.rows[0]?.v,
          method,
          recovered: collection,
        }),
      );
    } finally {
      await restored.close();
      await db.exec("set role authenticated");
    }
  },
);
