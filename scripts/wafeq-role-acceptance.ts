import "./lib/user-pool";
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const dir = "/tmp/browser/wafeq-roles";
mkdirSync(dir, { recursive: true });
const path = `${dir}/fixture.json`;
const must = async <T>(p: PromiseLike<{ data: T; error: unknown }>) => {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
};
async function cleanup(f: unknown) {
  const run = new TestRun(admin, "wafeq-role-acceptance");
  for (const s of f.schools) run.addSchool(s);
  for (const u of Object.values(f.actors) as unknown[]) run.addUser(u.id);
  if (f.connection)
    await must(
      admin.rpc("_wf_clear_credentials", {
        _actor: f.actors.owner.id,
        _connection: f.connection,
      }),
    );
  await run.deleteNotifications();
  await run.purgeOrg(f.org);
  for (const u of Object.values(f.actors) as unknown[])
    await must(admin.auth.admin.deleteUser(u.id));
  console.log("TEARDOWN_COMPLETE");
}
if (process.argv.includes("--teardown")) await cleanup(JSON.parse(readFileSync(path, "utf8")));
else {
  const run = new TestRun(admin, "wafeq-role-acceptance");
  const actors: Record<string, unknown> = {};
  let f = null;
  let passed = 0;
  const check = (name: string, ok: boolean) => {
    if (!ok) throw new Error(name);
    passed++;
    console.log("PASS", name);
  };
  try {
    for (const role of ["owner", "accountant", "guardian", "student", "stranger"]) {
      const password = `Wfr-${crypto.randomUUID()}`,
        email = `wf-role-${role}-${crypto.randomUUID()}@rikaz.test`;
      const created = await must(
        admin.auth.admin.createUser({ email, password, email_confirm: true }),
      );
      if (!created.user) throw new Error("user_missing");
      run.addUser(created.user.id);
      const client = createClient(url!, process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!, {
        auth: { persistSession: false },
      });
      const login = await must(client.auth.signInWithPassword({ email, password }));
      const actual = await must(client.auth.getUser());
      check(`${role} authenticates with its own test account`, actual.user?.id === created.user.id);
      actors[role] = { id: created.user.id, session: login.session, client };
    }
    const owner = actors["owner"];
    const org = await must(
      owner.client.rpc("create_organization", {
        _org_name: "اختبار خصوصية وافق المعزول",
        _school_name: "مدرسة خصوصية وافق أ",
      }),
    );
    const a = await must(admin.from("schools").select("id").eq("org_id", org).single());
    run.addSchool(a.id);
    const b = await must(
      admin
        .from("schools")
        .insert({ org_id: org, name: "مدرسة خصوصية وافق ب" })
        .select("id")
        .single(),
    );
    run.addSchool(b.id);
    f = { org, schools: [a.id, b.id], actors, connection: null };
    await must(
      admin.from("memberships").insert(
        ["accountant", "guardian", "student", "stranger"].map((role) => ({
          org_id: org,
          school_id: a.id,
          user_id: actors[role].id,
          role: role === "accountant" ? "teacher" : role === "stranger" ? "guardian" : role,
          is_active: true,
        })),
      ),
    );
    await must(
      owner.client.rpc("perm_apply", {
        _org: org,
        _user: actors["accountant"].id,
        _changes: {
          overrides: [
            {
              section: "student_finance",
              action: "view",
              effect: "grant",
              scope: "branch",
            },
            {
              section: "people_family",
              action: "view",
              effect: "grant",
              scope: "branch",
            },
          ],
        },
        _reason: "اختبار قراءة محاسب معزول",
      }),
    );
    const connection = await must(
      admin.rpc("_wf_connection_save", {
        _actor: owner.id,
        _org: org,
        _id: null,
        _p: {
          name: "اتصال خصوصية اصطناعي",
          environment: "demo",
          auth_method: "api_key",
        },
        _api_key: "synthetic_role_no_provider",
      }),
    );
    f.connection = connection;
    await must(
      admin.rpc("_wf_record_test", {
        _actor: owner.id,
        _connection: connection,
        _revision: 1,
        _ok: true,
        _state: "connected",
        _error: null,
        _organization: {
          id: `synthetic-role-${crypto.randomUUID()}`,
          name: "اصطناعية فقط",
        },
      }),
    );
    await must(
      admin.from("wf_school_links").insert(
        [a.id, b.id].map((s) => ({
          school_id: s,
          connection_id: connection,
          approved: true,
          created_by: owner.id,
        })),
      ),
    );
    const year = await must(
      owner.client
        .from("academic_years")
        .insert({
          school_id: a.id,
          name: "1448/1449",
          start_date: "2026-08-01",
          end_date: "2027-07-31",
          is_current: true,
        })
        .select("id")
        .single(),
    );
    const stage = await must(
      owner.client
        .from("stages")
        .insert({ school_id: a.id, name: "الابتدائية" })
        .select("id")
        .single(),
    );
    const grade = await must(
      owner.client
        .from("grades")
        .insert({ school_id: a.id, stage_id: stage.id, name: "أول" })
        .select("id")
        .single(),
    );
    await must(
      owner.client.rpc("school_year_structure_add", {
        _school: a.id,
        _year: year.id,
        _kind: "stage",
        _name: "الابتدائية",
        _stage: null,
        _order: 0,
      }),
    );
    await must(
      owner.client.rpc("school_year_structure_add", {
        _school: a.id,
        _year: year.id,
        _kind: "grade",
        _name: "أول",
        _stage: stage.id,
        _order: 1,
      }),
    );
    const term = await must(
      owner.client
        .from("terms")
        .insert({
          school_id: a.id,
          year_id: year.id,
          name: "الفصل الدراسي الأول",
          start_date: "2026-08-01",
          end_date: "2027-01-15",
        })
        .select("id")
        .single(),
    );
    const section = await must(
      owner.client
        .from("sections")
        .insert({
          school_id: a.id,
          grade_id: grade.id,
          year_id: year.id,
          term_id: term.id,
          name: "أ",
          capacity: 30,
        })
        .select("id")
        .single(),
    );
    const students = [];
    for (let i = 0; i < 3; i++) {
      const kid = await must(
        admin
          .from("students")
          .insert({
            school_id: i === 2 ? b.id : a.id,
            full_name: `طالب خصوصية معزول ${i + 1}`,
            status: "active",
            ...(i === 0 ? { user_id: actors["student"].id } : {}),
          })
          .select("id")
          .single(),
      );
      students.push(kid.id);
      if (i < 2)
        await must(
          admin.from("enrollments").insert({
            school_id: a.id,
            student_id: kid.id,
            year_id: year.id,
            section_id: section.id,
            status: "active",
          }),
        );
    }
    f.students = students;
    const guardian = await must(
      admin
        .from("guardians")
        .insert({
          school_id: a.id,
          full_name: "ولي خصوصية معزول",
          user_id: actors["guardian"].id,
        })
        .select("id")
        .single(),
    );
    await must(
      admin.from("student_guardians").insert({
        school_id: a.id,
        student_id: students[0],
        guardian_id: guardian.id,
        verified: true,
        can_follow: true,
        relationship: "father",
      }),
    );
    f.guardian = guardian.id;
    for (const role of Object.keys(actors))
      for (let i = 0; i < 3; i++) {
        const expected =
          role === "owner" ||
          (role === "accountant" && i < 2) ||
          (["guardian", "student"].includes(role) && i === 0);
        const r = await admin.rpc("_wf_p2_authorize", {
          _actor: actors[role].id,
          _org: org,
          _connection: connection,
          _student: students[i],
          _action: "read",
        });
        if (expected && r.error) console.log("AUTHORIZATION_ERROR", r.error);
        check(
          `${role} student ${i + 1} read ${expected ? "allowed" : "denied"}`,
          expected ? !r.error : !!r.error,
        );
      }
    for (const role of ["guardian", "student", "stranger"])
      for (const action of ["preview", "reference", "discount"]) {
        const r = await admin.rpc("_wf_p2_authorize", {
          _actor: actors[role].id,
          _org: org,
          _connection: connection,
          _student: students[0],
          _action: action,
        });
        check(`${role} ${action} denied`, !!r.error);
      }
    const direct = await actors["guardian"].client.rpc("_wf_p2_authorize", {
      _actor: owner.id,
      _org: org,
      _connection: connection,
      _student: students[0],
      _action: "read",
    });
    check("family cannot call service-only helper or forge actor", !!direct.error);
    const c = await must(
      admin
        .from("wf_connections")
        .select("financial_posting_enabled")
        .eq("id", connection)
        .single(),
    );
    check(
      "synthetic connection never enables financial sending",
      c.financial_posting_enabled === false,
    );
    const ops = await must(
      admin.from("wf_operations").select("id").eq("connection_id", connection),
    );
    check("no financial operations created", ops.length === 0);
    writeFileSync(
      path,
      JSON.stringify({
        ...f,
        actors: Object.fromEntries(
          Object.entries(actors).map(([k, v]) => [k, { id: v.id, session: v.session }]),
        ),
      }),
    );
    console.log(
      `ROLE_ACCEPTANCE ${passed}/${passed}; real test Auth and installed authorization only, no provider documents`,
    );
    if (!process.argv.includes("--keep")) await cleanup(f);
  } catch (e) {
    if (f) await cleanup(f);
    else for (const id of run.users) await admin.auth.admin.deleteUser(id);
    throw e;
  }
}
