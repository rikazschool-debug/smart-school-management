import "./lib/user-pool.ts";
// New year runs alongside the current one: promotion keeps the current placement until the owner approves the new year;
// promotion without a section + later placement; past-year access grants (person beats role, owner always, revoke).
// Run: NODE_PATH=node_modules bun scripts/year-transition-e2e.ts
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
const tr = new TestRun(admin, "year-transition-e2e");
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
  const email = `yt-${tag}-${run}@rikaz.test`;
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
    t1 = await user("teacher1"),
    t2 = await user("teacher2"),
    su = await user("student");
  const { data: org } = await owner.c.rpc("create_organization", {
    _org_name: "مؤسسة انتقال",
    _school_name: "مدرسة أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  for (const u of [t1, t2])
    await admin.from("memberships").insert({
      user_id: u.id,
      org_id: org,
      school_id: A,
      role: "teacher",
      is_active: true,
    });
  const mk = async (n: string, s: string, e: string) => {
    await owner.c.rpc("org_year_save", {
      _org: org,
      _old: null,
      _name: n,
      _start: s,
      _end: e,
      _current: null,
      _terms: [{ name: "ف1", start_date: s, end_date: s.replace("-08-01", "-12-31") }],
    });
    return (
      await admin.from("academic_years").select("id").eq("school_id", A).eq("name", n).single()
    ).data!.id as string;
  };
  const Y0 = await mk("YT-2025", "2025-08-01", "2026-06-30"),
    Y1 = await mk("YT-2026", "2026-08-01", "2027-06-30"),
    Y2 = await mk("YT-2027", "2027-08-01", "2028-06-30");
  await owner.c.rpc("school_year_approve" as never, { _school: A, _year: Y0 } as never);
  await owner.c.rpc("school_year_approve" as never, { _school: A, _year: Y1 } as never);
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
  const s1 = (
    await owner.c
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
      .single()
  ).data!.id;
  const s2 = (
    await owner.c
      .from("sections")
      .insert({
        school_id: A,
        year_id: Y2,
        term_id: await term(Y2),
        grade_id: g2,
        name: "أ",
        capacity: 30,
      })
      .select("id")
      .single()
  ).data!.id;
  const mkStu = async (n: string, i: number) =>
    (
      await admin
        .from("students")
        .insert({
          school_id: A,
          full_name: n,
          national_id: String(i) + String(run).slice(-9),
          status: "active",
        })
        .select("id")
        .single()
    ).data!.id as string;
  const a = await mkStu("طالب يُرقّى", 3),
    b = await mkStu("طالب دون شعبة", 4),
    c = await mkStu("طالب يتخرج", 5);
  await admin.from("students").update({ user_id: su.id }).eq("id", a);
  const e0: Record<string, string> = {};
  for (const x of [a, b, c])
    e0[x] = (
      await admin
        .from("enrollments")
        .insert({
          school_id: A,
          student_id: x,
          section_id: s1,
          year_id: Y1,
          status: "active",
          start_date: "2026-08-10",
        })
        .select("id")
        .single()
    ).data!.id;
  const subj = (
    await admin.from("subjects").insert({ school_id: A, name: "علوم" }).select("id").single()
  ).data!.id;
  const crs = (
    await admin
      .from("courses")
      .insert({
        school_id: A,
        year_id: Y1,
        term_id: await term(Y1),
        subject_id: subj,
        section_id: s1,
      })
      .select("id")
      .single()
  ).data!.id;
  const ap = await owner.c.rpc("promo_apply", {
    _school: A,
    _from_year: Y1,
    _to_year: Y2,
    _items: [
      { student: a, action: "promote", section: s2 },
      { student: b, action: "promote", section: null },
      { student: c, action: "graduate" },
    ],
  });
  check(
    "1 batch with a no-section student accepted",
    !ap.error && ap.data?.done === 3,
    ap.error ?? ap.data,
  );
  const old =
    (await admin.from("enrollments").select("id,status").in("id", Object.values(e0))).data ?? [];
  check(
    "2 before approval current-year placements stay active",
    old.length === 3 && old.every((x) => x.status === "active"),
    old,
  );
  const cs = (await admin.from("students").select("status").eq("id", c).single()).data;
  check("3 graduation waits for approval", cs?.status === "active", cs);
  const sees = ((await su.c.from("courses").select("id").eq("id", crs)).data ?? []).length === 1;
  check("4 promoted student still sees the current-year course", sees);
  const ne =
    (await admin.from("enrollments").select("id").eq("student_id", b).eq("year_id", Y2)).data ?? [];
  check("5 no-section student has no new-year placement yet (غير مسكّن)", ne.length === 0, ne);
  const item = (
    await admin.from("promo_items").select("id").eq("student_id", b).eq("to_year_id", Y2).single()
  ).data!.id;
  const wrong = (
    await owner.c
      .from("sections")
      .insert({
        school_id: A,
        year_id: Y2,
        term_id: await term(Y2),
        grade_id: g1,
        name: "ب",
        capacity: 30,
      })
      .select("id")
      .single()
  ).data!.id;
  const pw1 = await owner.c.rpc("promo_place" as never, { _item: item, _section: wrong } as never);
  check("6 later placement into a wrong-grade section refused", !!pw1.error);
  const pl = await owner.c.rpc("promo_place" as never, { _item: item, _section: s2 } as never);
  check("7 later placement into the right section works", !pl.error, pl.error);
  const again = await owner.c.rpc("promo_place" as never, { _item: item, _section: s2 } as never);
  check("8 second placement refused (no duplicate)", !!again.error);
  const apr = await owner.c.rpc("school_year_approve" as never, { _school: A, _year: Y2 } as never);
  const after =
    (await admin.from("enrollments").select("status").in("id", Object.values(e0))).data ?? [];
  check(
    "9 approving the new year ends the previous placements",
    !apr.error && after.every((x) => x.status === "ended"),
    apr.error ?? after,
  );
  const cs2 = (await admin.from("students").select("status").eq("id", c).single()).data;
  check("10 graduation applied at approval", cs2?.status === "graduated", cs2);
  // past-year access: Y0 and Y1 are now closed
  const allowed = async (u: typeof t1, y: string) =>
    !!(await u.c.rpc("year_allowed" as never, { _year: y } as never)).data;
  check("11 closed year hidden by default", !(await allowed(t1, Y1)));
  check("12 owner always reaches closed years", await allowed(owner, Y1));
  const bad1 = await t1.c.rpc(
    "year_access_set" as never,
    {
      _school: A,
      _years: [Y1],
      _user: t1.id,
      _role: null,
      _allow: true,
    } as never,
  );
  check("13 teacher cannot grant access", !!bad1.error);
  const lvl = (u: string, y: string, l: string) =>
    owner.c.rpc(
      "year_access_level" as never,
      { _school: A, _years: [y], _user: u, _level: l } as never,
    );
  const roleTry = await owner.c.rpc(
    "year_access_set" as never,
    {
      _school: A,
      _years: [Y1],
      _user: null,
      _role: "teacher",
      _allow: true,
    } as never,
  );
  check("14 role-based grant refused (per-user only)", !!roleTry.error && !(await allowed(t1, Y1)));
  await lvl(t1.id, Y1, "view");
  check(
    "15 view grant opens the year for that user only",
    (await allowed(t1, Y1)) && !(await allowed(t2, Y1)),
  );
  check("16 grant is per year (other year stays hidden)", !(await allowed(t1, Y0)));
  const ya = (await t1.c.from("year_access" as never).select("id")).data ?? [];
  check("18 non-owners cannot read access settings", (ya as unknown[]).length === 0);
  await lvl(t1.id, Y1, "closed");
  check("17 closing hides it again on the next request", !(await allowed(t1, Y1)));
  // server-side: closed-year lists follow the grant (direct table reads, as reports/exports use)
  const secRead = async (u: typeof t1) =>
    ((await u.c.from("sections").select("id").eq("year_id", Y1)).data ?? []).length;
  await admin
    .from("memberships")
    .update({ role: "principal" })
    .eq("user_id", t1.id)
    .eq("org_id", org);
  const hidden = await secRead(t1);
  await lvl(t1.id, Y1, "view");
  const shown = await secRead(t1);
  check(
    "19a closed-year sections hidden from a principal without grant, shown after grant",
    hidden === 0 && shown >= 1,
    { hidden, shown },
  );
  const w1 = await t1.c.from("sections").update({ capacity: 31 }).eq("id", s1).select("id");
  const cap1 = (await admin.from("sections").select("capacity").eq("id", s1).single()).data
    ?.capacity;
  check(
    "19e view-only refuses saving in the closed year",
    (!!w1.error || !(w1.data ?? []).length) && cap1 === 30,
    { e: w1.error, cap1 },
  );
  await admin
    .from("memberships")
    .update({ role: "vice_principal" })
    .eq("user_id", t1.id)
    .eq("org_id", org);
  await lvl(t1.id, Y1, "edit");
  const w2 = await t1.c.from("sections").update({ capacity: 32 }).eq("id", s1).select("id");
  const cap2 = (await admin.from("sections").select("capacity").eq("id", s1).single()).data
    ?.capacity;
  check("19f view+edit allows saving within own permissions", !w2.error && cap2 === 32, {
    e: w2.error,
    cap2,
  });
  const w3 = await t2.c.from("sections").update({ capacity: 33 }).eq("id", s1).select("id");
  check(
    "19g edit grant does not reopen the year for others",
    !!w3.error || !(w3.data ?? []).length,
  );
  await lvl(t1.id, Y1, "view");
  const w4 = await t1.c.from("sections").update({ capacity: 34 }).eq("id", s1).select("id");
  const cap4 = (await admin.from("sections").select("capacity").eq("id", s1).single()).data
    ?.capacity;
  check("19h downgrade to view-only refuses the next save from an open page", cap4 === 32, {
    e: w4.error,
    cap4,
  });
  await lvl(t1.id, Y1, "closed");
  check("19b revoking hides them again on the next request", (await secRead(t1)) === 0);
  check("19c owner still reads closed-year sections", (await secRead(owner)) >= 1);
  // non-educational branch refuses school data on the server
  const Bid = (
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مستودع",
      _code: null,
      _city: null,
      _stage_type: null,
    })
  ).data as string;
  tr.addSchool(Bid);
  await owner.c.rpc(
    "org_school_set_kind" as never,
    { _id: Bid, _kind: "branch", _activity: "مستودع" } as never,
  );
  const bs = await owner.c.from("stages").insert({ school_id: Bid, name: "مرحلة" });
  check("19d branch refuses academic structure on the server", !!bs.error, bs.error);
  const audit =
    (
      await admin
        .from("access_audit")
        .select("id")
        .eq("org_id", org)
        .eq("action", "year_access_level")
    ).data ?? [];
  check("19 access changes logged with the actor", audit.length === 6, audit.length);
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
