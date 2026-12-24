import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role; CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
CREATE TABLE academic_years(id uuid,school_id uuid,start_date date,end_date date,allowed boolean);
CREATE FUNCTION year_allowed(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT coalesce((SELECT allowed FROM academic_years WHERE id=$1),false)$$;
CREATE TABLE gradebooks(id uuid,period_id uuid); CREATE TABLE grade_periods(id uuid,year_id uuid); CREATE TABLE grade_plans(id uuid,year_id uuid);
CREATE TABLE students(id uuid,full_name text); CREATE TABLE enrollments(student_id uuid,status text,start_date date,end_date date);
CREATE TABLE attendance_days(id uuid,school_id uuid,student_id uuid,date date,status text,late_minutes integer,first_in_at timestamptz,source text,note text,escalated_at timestamptz,escalation_note text,created_at timestamptz,updated_at timestamptz);
CREATE TABLE gate_movements(school_id uuid,date date,student_id uuid,kind text,at timestamptz);
CREATE TABLE pickup_requests(school_id uuid,req_date date,status text);
CREATE TABLE attendance_corrections(school_id uuid,status text);
CREATE TABLE attendance_policies(id uuid);
CREATE FUNCTION attendance_policy(uuid,date) RETURNS attendance_policies LANGUAGE sql AS $$SELECT NULL::attendance_policies$$;
CREATE FUNCTION att_is_school_day(attendance_policies,date) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION _att_expected(uuid,date) RETURNS SETOF uuid LANGUAGE sql AS $$SELECT NULL::uuid WHERE false$$;
CREATE FUNCTION _att_section(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'A'::text$$;
CREATE FUNCTION att_gate(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION att_approver(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION att_counselor(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION perm_allows(uuid,text,text) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION school_today() RETURNS date LANGUAGE sql AS $$SELECT '2026-12-01'::date$$;
CREATE FUNCTION is_guardian_of(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION is_student_self(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE TABLE homework(id uuid,title text,course_id uuid,section_id uuid,year_id uuid,school_id uuid,status text,kind text,published_at timestamptz,available_from timestamptz,due_at timestamptz,max_score numeric);
CREATE TABLE homework_targets(homework_id uuid,student_id uuid,removed_at timestamptz);
CREATE TABLE homework_submissions(id uuid,homework_id uuid,student_id uuid,status text,attempt_count integer);
CREATE TABLE homework_attempts(submission_id uuid,homework_id uuid,is_late boolean);
CREATE TABLE homework_grades(homework_id uuid,submission_id uuid,status text,needs_review boolean,published_at timestamptz,score numeric);
CREATE TABLE courses(id uuid,subject_id uuid); CREATE TABLE subjects(id uuid,name text);
CREATE FUNCTION hw_staff(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
CREATE FUNCTION _section_title(uuid) RETURNS text LANGUAGE sql AS $$SELECT 'A'::text$$;
CREATE FUNCTION is_course_teacher(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261201053835_ea453f4c-ebb3-4cbe-9396-e1a6ec1c86a8.sql",
    "utf8",
  ),
);
const S = "10000000-0000-0000-0000-000000000001",
  Y = "20000000-0000-0000-0000-000000000001",
  U = "30000000-0000-0000-0000-000000000001",
  H = "40000000-0000-0000-0000-000000000001";
await db.exec(
  `SELECT set_config('test.uid','${U}',false); INSERT INTO students VALUES('${U}','synthetic'); INSERT INTO academic_years VALUES('${Y}','${S}','2025-08-01','2026-07-31',false); INSERT INTO attendance_days(id,school_id,student_id,date,status) VALUES('${H}','${S}','${U}','2026-01-01','present');`,
);
let count = 0;
async function check(label, query, expected) {
  const result = await db.query(query);
  if (JSON.stringify(result.rows) !== JSON.stringify(expected)) throw Error(label);
  count++;
  console.log("PASS", label);
}
await check(
  "denied closed-year date",
  `SELECT workspace_day_allowed('${S}','2026-01-01') AS allowed`,
  [{ allowed: false }],
);
await check("board hides denied year", `SELECT attendance_board('${S}','2026-01-01') AS board`, [
  { board: null },
]);
await check(
  "rows hide denied year",
  `SELECT id FROM att_day_rows('${S}','2026-01-01','2026-01-01',null)`,
  [],
);
await db.exec(`UPDATE academic_years SET allowed=true;`);
await check("grant opens date", `SELECT workspace_day_allowed('${S}','2026-01-01') AS allowed`, [
  { allowed: true },
]);
await check(
  "grant restores rows",
  `SELECT id FROM att_day_rows('${S}','2026-01-01','2026-01-01',null)`,
  [{ id: H }],
);
await db.exec(`UPDATE academic_years SET allowed=false;`);
await check(
  "revocation takes effect next call",
  `SELECT id FROM att_day_rows('${S}','2026-01-01','2026-01-01',null)`,
  [],
);
await check(
  "anonymous helper and list privileges absent",
  `SELECT has_function_privilege('anon','workspace_day_allowed(uuid,date)','execute') AS day,has_function_privilege('anon','homework_list_year(uuid,uuid,uuid,text,text,integer,integer,text)','execute') AS homework`,
  [{ day: false, homework: false }],
);
try {
  await db.query(`SELECT family_attendance('${U}')`);
  throw Error("withdrawn accepted");
} catch (e) {
  if (!String(e).includes("not_allowed")) throw e;
  count++;
  console.log("PASS withdrawn-family attendance refused");
}
await db.exec(readFileSync("docs/rollback/workspace-years-before-20261201.sql", "utf8"));
await check(
  "rollback restores old rows",
  `SELECT id FROM att_day_rows('${S}','2026-01-01','2026-01-01',null)`,
  [{ id: H }],
);
console.log(`${count} isolated application/rollback checks passed`);
await db.close();
