// @vitest-environment node
import { beforeAll, beforeEach, afterAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
let db: PGlite;
const student = "00000000-0000-4000-8000-000000000001",
  year = "00000000-0000-4000-8000-000000000002",
  school = "00000000-0000-4000-8000-000000000003";
const vps = readFileSync("supabase/vps-migrations/20261220050800_student_import_fees.sql", "utf8");
async function save(terms: number[], due1: string | null, due2: string | null) {
  return (
    await db.query<{ result: { fees: number; skipped: number } }>(
      "select _student_import_fees($1,$2,$3,$4,$5) as result",
      [student, year, terms, due1, due2],
    )
  ).rows[0]?.result;
}
async function rows() {
  return (
    await db.query<{ term: number; status: string; amount: string; due_date: string }>(
      "select term,status,amount,due_date::text from sf_obligations order by term",
    )
  ).rows;
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
create role anon;create role authenticated;create role service_role;
create table students(id uuid,school_id uuid);create table enrollments(id uuid,student_id uuid,school_id uuid,year_id uuid,status text);
create table sf_obligations(id uuid,student_id uuid,school_id uuid,year_id uuid,kind text,term integer,status text,amount numeric,accounting_confirmed boolean default false,manual_override boolean default false,due_date date,updated_at timestamptz);
create table sf_collections(id uuid,status text);create table sf_allocations(obligation_id uuid,collection_id uuid);
create table audit_events(action text);
create function _sf_event(uuid,uuid,text,uuid,jsonb,jsonb,text) returns void language sql as $$insert into audit_events values($3)$$;
insert into students values('${student}','${school}');insert into enrollments values(gen_random_uuid(),'${student}','${school}','${year}','active');
`);
  await db.exec(vps);
  await db.exec(vps);
}, 30000);
beforeEach(async () => {
  await db.exec(
    `truncate sf_obligations,sf_collections,sf_allocations,audit_events;insert into sf_obligations(id,student_id,school_id,year_id,kind,term,status,amount,due_date) select gen_random_uuid(),'${student}','${school}','${year}','tuition',t,'pending',1000,'2027-09-01' from generate_series(1,2) t;`,
  );
});
afterAll(async () => {
  await db?.close();
});
it("installs the same protected writer as the shared migration", () => {
  const shared = readFileSync(
    "supabase/migrations/20261218150333_c6f5a9f9-604a-4f1e-ad41-70b48a72e1f0.sql",
    "utf8",
  );
  expect(vps.slice(vps.indexOf("  _student uuid")).trim()).toBe(
    shared.slice(shared.indexOf("  _student uuid")).trim(),
  );
});
it("charges only first term and persists its student-specific due date", async () => {
  expect(await save([1], "2027-09-15", null)).toEqual({ fees: 1, skipped: 1 });
  expect(await rows()).toEqual([
    { term: 1, status: "pending", amount: "1000", due_date: "2027-09-15" },
    { term: 2, status: "void", amount: "0", due_date: "2027-09-01" },
  ]);
});
it("charges only second term and preserves retry result without another skip", async () => {
  expect(await save([2], null, "2028-01-15")).toEqual({ fees: 1, skipped: 1 });
  expect(await save([2], null, "2028-01-15")).toEqual({ fees: 1, skipped: 0 });
  expect(await rows()).toEqual([
    { term: 1, status: "void", amount: "0", due_date: "2027-09-01" },
    { term: 2, status: "pending", amount: "1000", due_date: "2028-01-15" },
  ]);
  expect((await db.query("select action from audit_events")).rows).toHaveLength(2);
});
it("retains both terms with independent dates", async () => {
  expect(await save([1, 2], "2027-09-15", "2028-01-15")).toEqual({
    fees: 2,
    skipped: 0,
  });
  expect((await rows()).map((r) => r.due_date)).toEqual(["2027-09-15", "2028-01-15"]);
});
it("blank dates retain approved dates", async () => {
  await save([1, 2], null, null);
  expect((await rows()).map((r) => r.due_date)).toEqual(["2027-09-01", "2027-09-01"]);
});
it("refuses changing accounting-confirmed fees", async () => {
  await db.exec("update sf_obligations set accounting_confirmed=true where term=1");
  await expect(save([1], "2027-09-15", null)).rejects.toThrow("عليها سداد");
  expect((await rows()).map((r) => r.status)).toEqual(["pending", "pending"]);
});
it("refuses changing paid fees", async () => {
  await db.exec(
    `insert into sf_collections values('${year}','confirmed');insert into sf_allocations select id,'${year}' from sf_obligations where term=1;`,
  );
  await expect(save([1], null, null)).rejects.toThrow("عليها سداد");
});
it("grants the writer only to service role", async () => {
  const result = await db.query<{ allowed: boolean; denied: boolean }>(
    "select has_function_privilege('service_role','_student_import_fees(uuid,uuid,integer[],date,date)','execute') as allowed, has_function_privilege('authenticated','_student_import_fees(uuid,uuid,integer[],date,date)','execute') as denied",
  );
  expect(result.rows[0]).toEqual({ allowed: true, denied: false });
});
