// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

let db: PGlite;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const org = id(1),
  school = id(2),
  owner = id(3),
  platform = id(4),
  teacher = id(5),
  student = id(6),
  teacherRow = id(7),
  section = id(8),
  year = id(9),
  course = id(10),
  enrollment = id(11),
  assignment = id(12);
async function actor(user: string | null, role = "authenticated") {
  await db.exec(
    `reset role;select set_config('request.jwt.claim.sub','${user ?? ""}',false);set role ${role};`,
  );
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;create role authenticated;create role service_role bypassrls;
    create schema auth;grant usage on schema auth,public to anon,authenticated,service_role;
    create function auth.uid()returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table organizations(id uuid primary key,name text,is_active boolean not null);
    create table platform_admins(user_id uuid primary key);
    create table memberships(user_id uuid,org_id uuid,school_id uuid,role text,is_active boolean,branch_suspended boolean default false);
    create table students(id uuid primary key,school_id uuid,user_id uuid);
    create table teachers(id uuid primary key,school_id uuid,user_id uuid);
    create table enrollments(id uuid primary key,student_id uuid,section_id uuid,year_id uuid,status text);
    create table courses(id uuid primary key,section_id uuid,year_id uuid);
    create table teacher_assignments(id uuid primary key,course_id uuid,teacher_id uuid,status text,start_date date,end_date date);
    create table guardians(id uuid primary key,user_id uuid);
    create table student_guardians(student_id uuid,guardian_id uuid,can_follow boolean,verified boolean);
    grant select,update on organizations to authenticated;grant select,update on memberships to service_role;
    create function is_platform_admin()returns boolean language sql security definer set search_path=public as $$select exists(select 1 from platform_admins where user_id=auth.uid())$$;
    create function assignment_live(start_date date,end_date date)returns boolean language sql as $$select true$$;
    create function _owner_of_school(_school uuid)returns boolean language sql security definer set search_path=public as $$select exists(select 1 from memberships where user_id=auth.uid() and school_id=_school and role='org_owner' and is_active)$$;
    create function is_supervised_course(_course uuid)returns boolean language sql as $$select false$$;
    insert into organizations values('${org}','مدرسة اختبار',true);
    insert into platform_admins values('${platform}');
    insert into memberships values('${owner}','${org}','${school}','org_owner',true,false),('${teacher}','${org}','${school}','teacher',true,false);
    insert into students values('${student}','${school}',null);insert into teachers values('${teacherRow}','${school}','${teacher}');
    insert into courses values('${course}','${section}','${year}');insert into enrollments values('${enrollment}','${student}','${section}','${year}','active');
    insert into teacher_assignments values('${assignment}','${course}','${teacherRow}','approved',null,null);
  `);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261218215534_392f5731-f5cf-4035-8f09-bd859b6b2707.sql",
      "utf8",
    ),
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});

describe.sequential("selected organization and teacher access SQL", () => {
  it("lets an owner edit details but not reactivate the organization", async () => {
    await actor(owner);
    await db.query("update organizations set name='اسم محدث' where id=$1", [org]);
    await expect(
      db.query("update organizations set is_active=false where id=$1", [org]),
    ).rejects.toThrow("مدير المنصة");
    await actor(platform);
    await db.query("update organizations set is_active=false where id=$1", [org]);
    const rows = await db.query<{ is_active: boolean; name: string }>(
      "select is_active,name from organizations where id=$1",
      [org],
    );
    expect(rows.rows[0]).toEqual({ is_active: false, name: "اسم محدث" });
  });
  it("removes teacher student visibility as soon as membership is deactivated", async () => {
    await actor(teacher);
    expect(
      (await db.query<{ ok: boolean }>("select public.is_teacher_of_student($1) as ok", [student]))
        .rows[0]?.ok,
    ).toBe(true);
    expect(
      (await db.query<{ id: string }>("select public._student_read_ids() as id")).rows.map(
        (row) => row.id,
      ),
    ).toContain(student);
    await actor(owner, "service_role");
    await db.query("update memberships set is_active=false where user_id=$1", [teacher]);
    await actor(teacher);
    expect(
      (await db.query<{ ok: boolean }>("select public.is_teacher_of_student($1) as ok", [student]))
        .rows[0]?.ok,
    ).toBe(false);
    expect((await db.query("select public._student_read_ids() as id")).rows).toHaveLength(0);
  });
  it("also treats a suspended branch membership as no access", async () => {
    await actor(owner, "service_role");
    await db.query("update memberships set is_active=true,branch_suspended=true where user_id=$1", [
      teacher,
    ]);
    await actor(teacher);
    expect(
      (await db.query<{ ok: boolean }>("select public.is_teacher_of_student($1) as ok", [student]))
        .rows[0]?.ok,
    ).toBe(false);
  });
});
