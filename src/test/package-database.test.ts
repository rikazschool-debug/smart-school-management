// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { beforeAll, afterAll, expect, it } from "vitest";
const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const sql = (file: string) =>
  readFileSync(new URL(`../../supabase/migrations/${file}`, import.meta.url), "utf8");
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; grant usage on schema auth to authenticated;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('qa.uid',true),'')::uuid$$;
 create table organizations(id uuid primary key,is_active boolean default true); create table schools(id uuid primary key,org_id uuid,is_active boolean default true,name text); create table memberships(user_id uuid,org_id uuid,school_id uuid,role text,is_active boolean default true,branch_suspended boolean default false); create table user_active_context(user_id uuid,org_id uuid,school_id uuid,role text);
 create function school_org(uuid) returns uuid language sql as $$select org_id from schools where id=$1$$;
 create function is_org_owner(uuid) returns boolean language sql as $$select auth.uid()='${id(1)}'::uuid and $1='${id(10)}'::uuid$$;
 create function _health_ok(uuid,text) returns boolean language sql as $$select true$$;
 create function touch_updated_at() returns trigger language plpgsql as $$begin new.updated_at=now(); return new; end$$;
 create table academic_years(id uuid primary key default gen_random_uuid(),school_id uuid,name text,start_date date,end_date date,unique(school_id,name)); create table stages(id uuid primary key default gen_random_uuid(),school_id uuid,name text,unique(school_id,name)); create table grades(id uuid primary key default gen_random_uuid(),school_id uuid,stage_id uuid references stages,name text,unique(stage_id,name)); create table terms(id uuid primary key default gen_random_uuid(),school_id uuid,year_id uuid references academic_years,name text,start_date date,end_date date,unique(year_id,name)); create table sections(id uuid primary key default gen_random_uuid(),school_id uuid,grade_id uuid,year_id uuid,name text,capacity integer);
 grant select,insert,update,delete on academic_years,stages,grades,terms,sections to authenticated; grant select on organizations,schools,memberships,user_active_context to authenticated;
 insert into organizations(id) values('${id(10)}'),('${id(20)}'); insert into schools(id,org_id,name) values('${id(11)}','${id(10)}','Branch A'),('${id(12)}','${id(10)}','Branch B'),('${id(21)}','${id(20)}','Other');
 insert into memberships(user_id,org_id,school_id,role) values('${id(1)}','${id(10)}',null,'org_owner'),('${id(2)}','${id(10)}','${id(11)}','vice_principal'),('${id(3)}','${id(10)}','${id(11)}','nurse'),('${id(4)}','${id(10)}','${id(11)}','teacher'),('${id(5)}','${id(10)}','${id(12)}','teacher'),('${id(6)}','${id(10)}','${id(11)}','guardian'),('${id(7)}','${id(10)}','${id(11)}','student'),('${id(8)}','${id(20)}','${id(21)}','teacher'); insert into user_active_context select user_id,org_id,school_id,role from memberships;`);
  await db.exec(sql("20261115102035_b94d0831-0193-4291-bcc7-c18be89cc013.sql"));
  await db.exec(sql("20261115102053_983cc736-8aa9-4c98-b429-dbd2a053dce2.sql"));
  await db.exec(sql("20261115103043_de00cf36-ec07-46a1-974a-b2b1f74bb6de.sql"));
  await db.exec(sql("20261115103151_bf85778f-7e53-4b20-88eb-30bb353a5947.sql"));
  const co = sql("20261115102743_91da4032-2e35-40eb-a792-e602d08fb8ba.sql");
  await db.exec(co.slice(0, co.indexOf("-- Keep the previous")));
  await db.exec(
    `create table profiles(id uuid,full_name text); create table conversations(id uuid,org_id uuid,dedupe_key text); create table messages(id uuid default gen_random_uuid(),conversation_id uuid,created_at timestamptz default now()); create function can_read_conv_at(uuid,timestamptz) returns boolean language sql as $$select true$$; grant select on messages,conversations,profiles to authenticated; grant insert on messages to authenticated; insert into profiles values('${id(4)}','Synthetic Teacher A'); insert into conversations values('${id(30)}','${id(10)}','co:${id(10)}');`,
  );
  await db.exec(sql("20261115104258_58a413f9-93aa-4711-a83e-bd6ecd480434.sql"));
  await db.exec(
    `create function is_platform_admin() returns boolean language sql as $$select auth.uid()='${id(9)}'::uuid$$; insert into user_active_context values('${id(9)}','${id(10)}','${id(11)}','org_owner');`,
  );
  const ownerCo = sql("20261115110518_96faddb1-3d40-4bc1-9cfa-1042594d93ae.sql");
  await db.exec(
    ownerCo.slice(0, ownerCo.indexOf("create or replace function private.co_community")),
  );
}, 30000);
afterAll(async () => {
  await db.close();
});
async function user(n: number) {
  await db.exec(
    `reset role; select set_config('qa.uid','${id(n)}',false); set role authenticated;`,
  );
}
it("calendar allows live nurse with matching capacity", async () => {
  await user(3);
  const r = await db.query<{ v: unknown[] }>("select health_calendar_list($1,2026) v", [id(11)]);
  expect(r.rows[0]?.v).toHaveLength(15);
});
it("calendar rejects teacher and wrong school despite health view", async () => {
  await user(4);
  await expect(db.query("select health_calendar_list($1,2026)", [id(11)])).rejects.toThrow();
  expect((await db.query("select * from health_calendar")).rows).toHaveLength(0);
  await user(3);
  await expect(db.query("select health_calendar_list($1,2026)", [id(12)])).rejects.toThrow();
});
it("calendar never invents next-year recurrence", async () => {
  await user(3);
  expect(
    (await db.query<{ v: unknown[] }>("select health_calendar_list($1,2027) v", [id(11)])).rows[0]
      ?.v,
  ).toEqual([]);
});
it("both branches access collaboration but family and foreign org do not", async () => {
  for (const n of [4, 5]) {
    await user(n);
    expect((await db.query<{ v: boolean }>("select _co_ok($1) v", [id(10)])).rows[0]?.v).toBe(true);
  }
  for (const n of [6, 7, 8]) {
    await user(n);
    expect((await db.query<{ v: boolean }>("select _co_ok($1) v", [id(10)])).rows[0]?.v).toBe(
      false,
    );
  }
});
it("platform owner enters only the selected active organization without a membership", async () => {
  await user(9);
  expect((await db.query<{ v: boolean }>("select _co_ok($1) v", [id(10)])).rows[0]?.v).toBe(true);
  expect((await db.query<{ v: boolean }>("select _co_ok($1) v", [id(20)])).rows[0]?.v).toBe(false);
  await db.exec("reset role");
  await db.query("update schools set is_active=false where id=$1", [id(11)]);
  await user(9);
  expect((await db.query<{ v: boolean }>("select _co_ok($1) v", [id(10)])).rows[0]?.v).toBe(false);
  await db.exec("reset role");
  await db.query("update schools set is_active=true where id=$1", [id(11)]);
});
let material = "",
  year = "",
  stage = "",
  grade = "",
  term = "";
it("author publishes six supported categories and other branch reads", async () => {
  await user(4);
  for (const category of [
    "activities",
    "teaching",
    "worksheets",
    "notes",
    "summaries",
    "courses",
  ]) {
    const r = await db.query<{ id: string }>(
      "insert into co_materials(org_id,school_id,title,category) values($1,$2,'Synthetic material',$3) returning id",
      [id(10), id(11), category],
    );
    material = r.rows[0]?.id ?? "";
  }
  await user(5);
  expect((await db.query("select * from co_materials")).rows).toHaveLength(6);
});
it("reaction changes do not duplicate and removal clears count", async () => {
  await user(5);
  for (const emoji of ["👍", "❤️"]) {
    await db.query(
      "insert into co_reactions(material_id,emoji) values($1,$2) on conflict(material_id,user_id) do update set emoji=excluded.emoji",
      [material, emoji],
    );
  }
  expect(
    (await db.query<{ emoji: string }>("select * from co_reactions")).rows.map((x) => x.emoji),
  ).toEqual(["❤️"]);
  await db.query("delete from co_reactions where material_id=$1", [material]);
  expect((await db.query("select * from co_reactions")).rows).toHaveLength(0);
});
it("non-author cannot edit/delete and family cannot read", async () => {
  await user(5);
  expect(
    (await db.query("update co_materials set title='Forged' where id=$1 returning id", [material]))
      .rows,
  ).toHaveLength(0);
  expect(
    (await db.query("delete from co_materials where id=$1 returning id", [material])).rows,
  ).toHaveLength(0);
  await user(6);
  expect((await db.query("select * from co_materials")).rows).toHaveLength(0);
});
it("owner allocation preserves IDs and creates exact approved structure", async () => {
  await user(1);
  const allocate = async (k: string, n: string, p: string | null = null) => {
    const r = await db.query<{ v: string }>(
      "select academic_allocate($1,$2,$3,'2026-08-01','2027-06-01',$4) v",
      [id(11), k, n, p],
    );
    return r.rows[0]?.v ?? "";
  };
  year = await allocate("year", "1448/1449");
  expect(await allocate("year", "1448/1449")).toBe(year);
  stage = await allocate("stage", "رياض الأطفال");
  grade = await allocate("grade", "KG1", stage);
  term = await allocate("term", "الفصل الدراسي الأول", year);
  expect([year, stage, grade, term].every(Boolean)).toBe(true);
});
it("vice cannot edit central structure or create in other branch", async () => {
  await user(2);
  await expect(
    db.query("update stages set name='Forbidden' where id=$1", [stage]),
  ).rejects.toThrow();
  await expect(
    db.query(
      "insert into sections(school_id,year_id,grade_id,term_id,name) values($1,$2,$3,$4,'Other branch')",
      [id(12), year, grade, term],
    ),
  ).rejects.toThrow();
});
it("vice creates valid own branch section, rejects missing term", async () => {
  await user(2);
  await db.query(
    "insert into sections(school_id,year_id,grade_id,term_id,name) values($1,$2,$3,$4,'Synthetic section')",
    [id(11), year, grade, term],
  );
  expect((await db.query("select * from sections")).rows).toHaveLength(1);
  await expect(
    db.query(
      "insert into sections(school_id,year_id,grade_id,name) values($1,$2,$3,'Missing term')",
      [id(11), year, grade],
    ),
  ).rejects.toThrow();
});
it("central catalog rejects invalid grade-stage combinations and duplicate entries", async () => {
  await user(1);
  await expect(
    db.query(
      "insert into org_academic_catalog(org_id,kind,name,stage) values($1,'grade','New grade','Unknown stage')",
      [id(10)],
    ),
  ).rejects.toThrow();
  await db.query(
    "insert into org_academic_catalog(org_id,kind,name) values($1,'year','Synthetic year')",
    [id(10)],
  );
  await expect(
    db.query(
      "insert into org_academic_catalog(org_id,kind,name) values($1,'year','Synthetic year')",
      [id(10)],
    ),
  ).rejects.toThrow();
  await expect(
    db.query("insert into grades(school_id,stage_id,name) values($1,$2,'سادس')", [id(11), stage]),
  ).rejects.toThrow();
});
it("sender snapshot is server-derived and readable only by same-org staff", async () => {
  await user(4);
  await db.query("insert into messages(conversation_id,co_sender_role) values($1,'org_owner')", [
    id(30),
  ]);
  const r = await db.query<{ name: string; role: string; branch: string }>(
    "select * from co_sender_labels($1)",
    [id(30)],
  );
  expect(r.rows[0]).toMatchObject({
    name: "Synthetic Teacher A",
    role: "teacher",
    branch: "Branch A",
  });
  await user(6);
  expect((await db.query("select * from co_sender_labels($1)", [id(30)])).rows).toHaveLength(0);
});
