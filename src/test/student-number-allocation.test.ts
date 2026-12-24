// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const orgA = id(1),
  orgB = id(2),
  schoolA = id(3),
  schoolB = id(4),
  schoolC = id(5);

beforeAll(async () => {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role;
    CREATE TABLE organizations(id uuid PRIMARY KEY);
    CREATE TABLE schools(id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES organizations(id));
    CREATE TABLE students(
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      school_id uuid NOT NULL REFERENCES schools(id),
      full_name text NOT NULL,
      status text NOT NULL DEFAULT 'active',
      is_synthetic boolean NOT NULL DEFAULT false,
      csmart_no text
    );
    INSERT INTO organizations VALUES ('${orgA}'), ('${orgB}');
    INSERT INTO schools VALUES ('${schoolA}','${orgA}'), ('${schoolB}','${orgA}'), ('${schoolC}','${orgB}');
    INSERT INTO students(id,school_id,full_name,csmart_no) VALUES ('${id(6)}','${schoolA}','Legacy student','0001');
  `);
  for (const migration of [
    "20261217152531_1407ec37-fecf-4165-b8d1-4222d8f6c2e3.sql",
    "20261217152809_7abf6538-6307-4c61-aa84-7edb9903b853.sql",
  ]) {
    await db.exec(
      readFileSync(new URL(`../../supabase/migrations/${migration}`, import.meta.url), "utf8"),
    );
  }
});

afterAll(() => db.close());

it("keeps existing students untouched and reserves their four-digit C-Smart values", async () => {
  expect((await db.query("SELECT student_no FROM students WHERE id=$1", [id(6)])).rows[0]).toEqual({
    student_no: null,
  });
  expect(
    (
      await db.query(
        "SELECT student_no,reservation_kind FROM student_number_registry WHERE org_id=$1",
        [orgA],
      )
    ).rows,
  ).toEqual([{ student_no: "0001", reservation_kind: "legacy_reserved" }]);
});

it("allocates unique zero-padded group numbers, even across schools, while another group starts independently", async () => {
  const [a, b, c] = await Promise.all([
    db.query<{ student_no: string }>(
      "INSERT INTO students(school_id,full_name,is_synthetic) VALUES($1,$2,true) RETURNING student_no",
      [schoolA, "Synthetic A"],
    ),
    db.query<{ student_no: string }>(
      "INSERT INTO students(school_id,full_name,is_synthetic) VALUES($1,$2,true) RETURNING student_no",
      [schoolB, "Synthetic B"],
    ),
    db.query<{ student_no: string }>(
      "INSERT INTO students(school_id,full_name,is_synthetic) VALUES($1,$2,true) RETURNING student_no",
      [schoolC, "Synthetic C"],
    ),
  ]);
  const nums = [a.rows[0]?.student_no, b.rows[0]?.student_no].sort();
  expect(nums).toEqual(["0002", "0003"]);
  expect(c.rows[0]?.student_no).toBe("0001");
});

it("does not allow renumbering and retains the assigned number when a student changes schools", async () => {
  const student = await db.query<{ id: string; student_no: string }>(
    "INSERT INTO students(school_id,full_name,is_synthetic) VALUES($1,$2,true) RETURNING id,student_no",
    [schoolA, "Transfer test"],
  );
  const row = student.rows[0];
  expect(row?.student_no).toBe("0004");
  if (!row) throw new Error("student row missing");
  await db.query("UPDATE students SET school_id=$1 WHERE id=$2", [schoolB, row.id]);
  expect((await db.query("SELECT student_no FROM students WHERE id=$1", [row.id])).rows[0]).toEqual(
    { student_no: "0004" },
  );
  await expect(
    db.query("UPDATE students SET student_no='0099' WHERE id=$1", [row.id]),
  ).rejects.toThrow("student_no_immutable");
});

it("keeps the allocation registry private from anonymous and authenticated users", async () => {
  const result = await db.query<{ allowed: boolean }>(
    "SELECT has_table_privilege('anon','student_number_registry','SELECT') OR has_table_privilege('authenticated','student_number_registry','SELECT') AS allowed",
  );
  expect(result.rows[0]?.allowed).toBe(false);
});
