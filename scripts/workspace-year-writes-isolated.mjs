import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
const db = new PGlite();
const S = "10000000-0000-0000-0000-000000000001",
  Y = "20000000-0000-0000-0000-000000000001",
  U = "30000000-0000-0000-0000-000000000001",
  D = "40000000-0000-0000-0000-000000000001";
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('test.uid',true),'')::uuid$$;
CREATE TABLE academic_years(id uuid,school_id uuid,start_date date,end_date date,editable boolean);
CREATE FUNCTION year_writable(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT auth.uid() IS NULL OR coalesce((SELECT editable FROM academic_years WHERE id=$1),true)$$;
CREATE FUNCTION _year_write_guard() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NOT year_writable(CASE WHEN TG_OP='DELETE' THEN OLD.year_id ELSE NEW.year_id END) THEN RAISE EXCEPTION 'closed' USING ERRCODE='42501'; END IF; RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END; END$$;
CREATE TABLE sections(id uuid,year_id uuid);
CREATE TABLE attendance_days(id uuid,school_id uuid,date date,status text);
CREATE TABLE attendance_corrections(id uuid,day_id uuid,status text);
CREATE TABLE lesson_attendance(id uuid,school_id uuid,date date,section_id uuid,status text);
CREATE TABLE lesson_attendance_marks(session_id uuid,status text);
CREATE TABLE sf_obligations(id uuid,year_id uuid,amount numeric);
CREATE TABLE sf_allocations(obligation_id uuid,amount numeric);
INSERT INTO academic_years VALUES('${Y}','${S}','2025-08-01','2026-07-31',false);
INSERT INTO sections VALUES('${D}','${Y}');
INSERT INTO attendance_days VALUES('${D}','${S}','2026-01-01','present');
INSERT INTO lesson_attendance VALUES('${D}','${S}','2026-01-01','${D}','draft');
INSERT INTO lesson_attendance_marks VALUES('${D}','present');
INSERT INTO sf_obligations VALUES('${D}','${Y}',1000);`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261201064711_d239716f-9331-416c-9e0d-c965db7ff315.sql",
    "utf8",
  ),
);
await db.exec(`SELECT set_config('test.uid','${U}',false)`);
let n = 0;
async function denied(label, sql) {
  let caught = false;
  try {
    await db.exec(sql);
  } catch (e) {
    if (e.code !== "42501") throw e;
    caught = true;
  }
  if (!caught) throw Error(label + " allowed");
  n++;
  console.log("PASS", label);
}
await denied(
  "view-only daily attendance update",
  `UPDATE attendance_days SET status='absent' WHERE id='${D}'`,
);
await denied(
  "view-only date change cannot escape old year",
  `UPDATE attendance_days SET date='2026-12-01' WHERE id='${D}'`,
);
await denied("view-only attendance delete", `DELETE FROM attendance_days WHERE id='${D}'`);
await denied(
  "view-only correction request",
  `INSERT INTO attendance_corrections VALUES('${D}','${D}','pending')`,
);
await denied(
  "view-only daily sheet update",
  `UPDATE lesson_attendance SET status='approved' WHERE id='${D}'`,
);
await denied(
  "view-only individual mark update",
  `UPDATE lesson_attendance_marks SET status='absent' WHERE session_id='${D}'`,
);
await denied(
  "view-only original debt update",
  `UPDATE sf_obligations SET amount=900 WHERE id='${D}'`,
);
await denied("view-only original debt delete", `DELETE FROM sf_obligations WHERE id='${D}'`);
await db.exec(`INSERT INTO sf_allocations VALUES('${D}',400)`);
const balance = await db.query(
  `SELECT b.amount-sum(a.amount) AS remaining FROM sf_obligations b JOIN sf_allocations a ON a.obligation_id=b.id GROUP BY b.amount`,
);
if (Number(balance.rows[0]?.remaining) !== 600) throw Error("payment changed debt");
n++;
console.log("PASS payment remains possible: 1000 - 400 = 600");
await db.exec(
  `UPDATE academic_years SET editable=true; UPDATE attendance_days SET status='absent' WHERE id='${D}'; UPDATE sf_obligations SET amount=1100 WHERE id='${D}'`,
);
n++;
console.log("PASS edit level permits own year writes");
await db.exec(`UPDATE academic_years SET editable=false`);
await denied(
  "downgrade rejects next attendance save",
  `UPDATE attendance_days SET status='present' WHERE id='${D}'`,
);
await denied(
  "downgrade rejects next debt save",
  `UPDATE sf_obligations SET amount=1000 WHERE id='${D}'`,
);
const acl = await db.query(
  `SELECT has_function_privilege('anon','_workspace_attendance_write_guard()','execute') AS anon,has_function_privilege('authenticated','_workspace_attendance_write_guard()','execute') AS member`,
);
if (acl.rows[0]?.anon || acl.rows[0]?.member) throw Error("private helper exposed");
n++;
console.log("PASS private guard ACL");
await db.exec(
  `DROP TRIGGER workspace_year_write ON attendance_days; DROP TRIGGER workspace_year_write ON attendance_corrections; DROP TRIGGER workspace_year_write ON lesson_attendance; DROP TRIGGER workspace_year_write ON lesson_attendance_marks; DROP TRIGGER workspace_year_write ON sf_obligations; DROP FUNCTION _workspace_attendance_write_guard(); UPDATE attendance_days SET status='present' WHERE id='${D}'`,
);
n++;
console.log("PASS additive migration rollback");
console.log(`${n} isolated checks passed`);
await db.close();
