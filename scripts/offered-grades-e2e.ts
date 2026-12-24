import "./lib/user-pool.ts";
// Per-year offered grades: owner-only, audited; empty list = unconfigured; sections and promotion respect it.
// Run: NODE_PATH=node_modules bun scripts/offered-grades-e2e.ts
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { TestRun } from "./lib/test-run";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env.VITE_SUPABASE_URL,
  PK = env.VITE_SUPABASE_PUBLISHABLE_KEY;
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const admin = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const tr = new TestRun(admin, "offered-grades-e2e");
const run = Date.now(),
  pw = "Test-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e?: unknown) => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e));
};
async function user(tag: string) {
  const email = `og-${tag}-${run}@rikaz.test`;
  await admin.auth.admin.createUser({
    email,
    password: pw,
    email_confirm: true,
    user_metadata: { full_name: tag },
  });
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  tr.addUser(s.data.user!.id);
  return { c, id: s.data.user!.id };
}
const orgs: string[] = [];
try {
  const owner = await user("owner"),
    p = await user("principal");
  const { data: org } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة صفوف",
    _school_name: "مدرسة أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  await admin.from("memberships").insert({
    user_id: p.id,
    org_id: org,
    school_id: A,
    role: "principal",
    is_active: true,
  });
  for (const [n, s, e] of [
    ["OG-2026", "2026-08-01", "2027-06-30"],
    ["OG-2027", "2027-08-01", "2028-06-30"],
  ])
    await owner.c.rpc("org_year_save", {
      _org: org,
      _old: null,
      _name: n,
      _start: s,
      _end: e,
      _current: null,
      _terms: [{ name: "ف1", start_date: s, end_date: s.replace("-08-01", "-12-31") }],
    });
  const yr = async (n: string) =>
    (await admin.from("academic_years").select("id").eq("school_id", A).eq("name", n).single())
      .data!.id;
  const Y1 = await yr("OG-2026"),
    Y2 = await yr("OG-2027");
  const term = async (y: string) =>
    (await admin.from("terms").select("id").eq("year_id", y).limit(1).single()).data!.id;
  const st = (
    await owner.c.from("stages").insert({ school_id: A, name: "المتوسطة" }).select("id").single()
  ).data!.id;
  const g1 = (
    await owner.c
      .from("grades")
      .insert({ school_id: A, stage_id: st, name: "أول", sort_order: 1 })
      .select("id")
      .single()
  ).data!.id;
  const g2 = (
    await owner.c
      .from("grades")
      .insert({ school_id: A, stage_id: st, name: "ثاني", sort_order: 2 })
      .select("id")
      .single()
  ).data!.id;
  const unconfigured = await owner.c.from("sections").insert({
    school_id: A,
    year_id: Y1,
    term_id: await term(Y1),
    grade_id: g1,
    name: "غير مهيأة",
    capacity: 30,
  });
  check("1 unconfigured year refuses section", !!unconfigured.error);
  const initial = await owner.c.rpc(
    "school_year_grades_set" as never,
    { _school: A, _year: Y1, _grades: [g1, g2] } as never,
  );
  if (initial.error) throw initial.error;
  const s1 = await owner.c
    .from("sections")
    .insert({
      school_id: A,
      year_id: Y1,
      term_id: await term(Y1),
      grade_id: g1,
      name: "أ",
      capacity: 30,
    })
    .select("id")
    .single();
  if (s1.error) throw s1.error;
  const pr = await p.c.rpc(
    "school_year_grades_set" as never,
    { _school: A, _year: Y2, _grades: [g1] } as never,
  );
  check("2 principal cannot set offered grades", !!pr.error);
  const own = await owner.c.rpc(
    "school_year_grades_set" as never,
    { _school: A, _year: Y2, _grades: [g1] } as never,
  );
  check("3 owner sets new year to offer only the first grade", !own.error, own.error);
  const s2 = await owner.c.from("sections").insert({
    school_id: A,
    year_id: Y2,
    term_id: await term(Y2),
    grade_id: g2,
    name: "أ",
    capacity: 30,
  });
  check("4 section for a non-offered grade refused", !!s2.error);
  const stu = (
    await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: "طالب",
        national_id: "2" + String(run).slice(-9),
        status: "active",
      })
      .select("id")
      .single()
  ).data!.id;
  await admin.from("enrollments").insert({
    school_id: A,
    student_id: stu,
    section_id: s1.data!.id,
    year_id: Y1,
    status: "active",
    start_date: "2026-08-10",
  });
  const pv = await owner.c.rpc("promo_preview", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
  });
  const row = ((pv.data ?? []) as unknown[])[0];
  check(
    "5 promotion preview shows no next grade when it is not offered",
    !pv.error && row && row.next_grade_id === null && row.repeat_offered === true,
    pv.error ?? row,
  );
  const other = await owner.c.rpc(
    "school_year_grades_set" as never,
    { _school: A, _year: Y1, _grades: [g2] } as never,
  );
  check("6 cannot drop a grade that already has sections in that year", !!other.error);
  await owner.c.rpc(
    "school_year_grades_set" as never,
    { _school: A, _year: Y2, _grades: [] } as never,
  );
  const s3 = await owner.c.from("sections").insert({
    school_id: A,
    year_id: Y2,
    term_id: await term(Y2),
    grade_id: g2,
    name: "ب",
    capacity: 30,
  });
  check("7 clearing the list does not offer every grade", !!s3.error);
  const audit =
    (
      await admin
        .from("access_audit")
        .select("id")
        .eq("org_id", org)
        .eq("action", "school_year_grades")
    ).data ?? [];
  check("8 changes logged", audit.length === 3, audit.length);
} catch (e) {
  bad++;
  console.error(e);
} finally {
  console.log(`\n${ok} passed, ${bad} failed`);
  await tr.deleteNotifications();
  for (const o of orgs) {
    await admin.from("access_audit").delete().eq("org_id", o);
    await admin.from("memberships").delete().eq("org_id", o);
    await tr.purgeOrg(o).catch(() => {});
    await admin.from("schools").delete().eq("org_id", o);
    await admin.from("organizations").delete().eq("id", o);
  }
  for (const u of tr.users) await admin.auth.admin.deleteUser(u);
  process.exit(bad ? 1 : 0);
}
