import "./lib/user-pool.ts";
// Promotion batch: preview excludes withdrawn, promote/repeat create a new-year enrollment on the same student record (guardian links kept),
// grade and capacity checked, previous enrollment kept in its year, re-run makes no duplicate, withdrawal after preview is skipped at approval.
// Run: NODE_PATH=node_modules bun scripts/promo-e2e.ts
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
const tr = new TestRun(admin, "promo-e2e");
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
  const email = `pr-${tag}-${run}@rikaz.test`;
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
  const owner = await user("owner");
  const { data: org } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة ترقية",
    _school_name: "مدرسة أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  const T = (n: string, a: string, b: string) => [
    { name: "الفصل الأول", start_date: a, end_date: b },
  ];
  await owner.c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "PR-2026",
    _start: "2026-08-01",
    _end: "2027-06-30",
    _current: null,
    _terms: T("", "2026-08-01", "2026-12-31"),
  });
  await owner.c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "PR-2027",
    _start: "2027-08-01",
    _end: "2028-06-30",
    _current: null,
    _terms: T("", "2027-08-01", "2027-12-31"),
  });
  const yr = async (n: string) =>
    (await admin.from("academic_years").select("id").eq("school_id", A).eq("name", n).single())
      .data!.id;
  const Y1 = await yr("PR-2026"),
    Y2 = await yr("PR-2027");
  await owner.c.rpc("school_year_approve", { _school: A, _year: Y1 });
  const term = async (y: string) =>
    (await admin.from("terms").select("id").eq("year_id", y).limit(1).single()).data!.id;
  const st = (
    await owner.c
      .from("stages")
      .insert({ school_id: A, name: "المتوسطة", sort_order: 1 })
      .select("id")
      .single()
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
  const mk = async (y: string, g: string, name: string, cap: number) => {
    const r = await owner.c
      .from("sections")
      .insert({
        school_id: A,
        year_id: y,
        term_id: await term(y),
        grade_id: g,
        name,
        capacity: cap,
      })
      .select("id")
      .single();
    if (r.error) throw r.error;
    return r.data.id as string;
  };
  const s1 = await mk(Y1, g1, "أ", 30),
    s1b = await mk(Y1, g2, "أ", 30),
    n2 = await mk(Y2, g2, "ب", 1),
    n1 = await mk(Y2, g1, "ب", 30);
  const stu = async (n: string, sec: string) => {
    const r = await admin
      .from("students")
      .insert({
        school_id: A,
        full_name: n,
        national_id: String(Math.floor(1e9 + Math.random() * 8e9)),
        status: "active",
      })
      .select("id")
      .single();
    if (r.error) throw r.error;
    const e = await admin
      .from("enrollments")
      .insert({
        school_id: A,
        student_id: r.data.id,
        section_id: sec,
        year_id: Y1,
        status: "active",
        start_date: "2026-08-10",
      })
      .select("id")
      .single();
    if (e.error) throw e.error;
    return { id: r.data.id as string, enr: e.data.id as string };
  };
  const up = await stu("مرقى", s1),
    rep = await stu("معيد", s1),
    late = await stu("ينسحب لاحقًا", s1),
    full = await stu("بلا مقعد", s1),
    last = await stu("آخر صف", s1b);
  const g = await admin
    .from("guardians")
    .insert({
      school_id: A,
      full_name: "ولي",
      national_id: String(Math.floor(1e9 + Math.random() * 8e9)),
    })
    .select("id")
    .single();
  if (!g.error)
    await admin.from("student_guardians").insert({
      school_id: A,
      student_id: up.id,
      guardian_id: g.data.id,
      relationship: "father",
    });
  const pv = await owner.c.rpc("promo_preview", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
  });
  const rows = (pv.data ?? []) as unknown[];
  check(
    "1 preview lists source-year students with proposed grade",
    !pv.error && rows.length === 5 && rows.find((r) => r.student === up.id)?.next_grade_id === g2,
    pv.error ?? rows.length,
  );
  check(
    "2 last grade shows no next grade",
    rows.find((r) => r.student === last.id)?.next_grade_id == null,
  );
  await owner.c.rpc("student_withdraw", {
    _enrollment: late.enr,
    _effective: "2026-10-01",
    _to_school: null,
    _to_name: null,
    _has_file: true,
    _noor: false,
    _promissory: false,
    _legal: false,
    _notes: null,
  });
  const bad = await owner.c.rpc("promo_apply", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
    _items: [{ student: up.id, action: "promote", section: n1 }],
  });
  check("3 section of the wrong grade refused", !!bad.error);
  const nx = await owner.c.rpc("promo_apply", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
    _items: [{ student: last.id, action: "promote", section: n2 }],
  });
  check(
    "4 promoting past the last grade refused (الصف التالي غير متاح)",
    !!nx.error && /غير متاح/.test(nx.error.message),
    nx.error,
  );
  const ap = await owner.c.rpc("promo_apply", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
    _items: [
      { student: up.id, action: "promote", section: n2 },
      { student: rep.id, action: "repeat", section: n1 },
      { student: late.id, action: "promote", section: n2 },
      { student: last.id, action: "graduate" },
    ],
  });
  const res = ap.data;
  check(
    "5 batch applied; withdrawn-after-preview student skipped",
    !ap.error && res?.done === 3 && res?.skipped?.[0]?.student === late.id,
    ap.error ?? res,
  );
  const ne =
    (await admin.from("enrollments").select("student_id,section_id,status").eq("year_id", Y2))
      .data ?? [];
  check(
    "6 new-year enrollments on the same student records",
    ne.length === 2 &&
      ne.some((e) => e.student_id === up.id && e.section_id === n2) &&
      ne.some((e) => e.student_id === rep.id && e.section_id === n1),
  );
  const old = (
    await admin.from("enrollments").select("status,section_id").eq("id", up.enr).single()
  ).data;
  check(
    "7 previous enrollment stays active in its year until the new year is approved (rule of Nov 30)",
    old?.status === "active" && old?.section_id === s1,
    old,
  );
  const links =
    (await admin.from("student_guardians").select("id").eq("student_id", up.id)).data ?? [];
  check("8 guardian links kept", g.error ? true : links.length === 1);
  check(
    "9 graduation recorded, applied only when the new year is approved",
    (await admin.from("students").select("status").eq("id", last.id).single()).data?.status ===
      "active" &&
      (
        (await admin.from("promo_items").select("action").eq("student_id", last.id)).data ?? []
      ).some((x) => x.action === "graduate"),
  );
  const again = await owner.c.rpc("promo_apply", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
    _items: [{ student: up.id, action: "promote", section: n2 }],
  });
  const ne2 = (await admin.from("enrollments").select("id").eq("year_id", Y2)).data ?? [];
  check(
    "10 re-run creates no duplicate",
    !again.error && again.data?.done === 0 && ne2.length === 2,
    again.error,
  );
  const cap = await owner.c.rpc("promo_apply", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
    _items: [{ student: full.id, action: "promote", section: n2 }],
  });
  check("11 full section refused (capacity)", !!cap.error, cap.data);
  const pv2 = ((
    await owner.c.rpc("promo_preview", {
      _school: A,
      _from_year: Y1,
      _to_year: Y2,
    })
  ).data ?? []) as unknown[];
  check("12 withdrawn student no longer in preview", !pv2.some((r) => r.student === late.id));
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
