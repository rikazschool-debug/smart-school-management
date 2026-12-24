import "./lib/user-pool.ts";
// Group years approved per school: new years start «قيد التجهيز» in every school, approving makes it current for that school only and
// closes its previous year, closed years cannot be re-approved, only the owner approves, and school kind/activity are owner-only.
// Run: NODE_PATH=node_modules bun scripts/school-years-e2e.ts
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
const tr = new TestRun(admin, "school-years-e2e");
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
  const email = `sy-${tag}-${run}@rikaz.test`;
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
    _org_name: "مؤسسة أعوام",
    _school_name: "مدرسة أ",
  });
  orgs.push(org);
  const A = (await admin.from("schools").select("id").eq("org_id", org).single()).data!.id;
  tr.addSchool(A);
  const B = (
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة ب",
      _code: null,
      _city: null,
      _stage_type: null,
    })
  ).data as string;
  tr.addSchool(B);
  await admin.from("memberships").insert({
    user_id: p.id,
    org_id: org,
    school_id: A,
    role: "principal",
    is_active: true,
  });
  const y1 = await owner.c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "QA-2026",
    _start: "2026-08-01",
    _end: "2027-06-30",
    _current: null,
    _terms: [],
  });
  const y2 = await owner.c.rpc("org_year_save", {
    _org: org,
    _old: null,
    _name: "QA-2027",
    _start: "2027-08-01",
    _end: "2028-06-30",
    _current: null,
    _terms: [],
  });
  const ys = async (s: string) =>
    (await admin.from("academic_years").select("id,name,status,is_current").eq("school_id", s))
      .data!;
  const a = await ys(A),
    b = await ys(B);
  check(
    "1 year created once for the group reaches every school",
    !y1.error &&
      !y2.error &&
      a.filter((y) => y.name.startsWith("QA-")).length === 2 &&
      b.filter((y) => y.name.startsWith("QA-")).length === 2,
    [y1.error, y2.error],
  );
  check(
    "2 new years start «قيد التجهيز»",
    [...a, ...b]
      .filter((y) => y.name.startsWith("QA-"))
      .every((y) => y.status === "preparing" && !y.is_current),
  );
  const a26 = a.find((y) => y.name === "QA-2026")!.id,
    a27 = a.find((y) => y.name === "QA-2027")!.id;
  const pr = await p.c.rpc("school_year_approve", { _school: A, _year: a26 });
  check("3 principal cannot approve a year", !!pr.error);
  await owner.c.rpc("school_year_approve", { _school: A, _year: a26 });
  const ap = await owner.c.rpc("school_year_approve", {
    _school: A,
    _year: a27,
  });
  const a2 = await ys(A),
    b2 = await ys(B);
  check(
    "4 approval makes the year current for that school",
    !ap.error &&
      a2.find((y) => y.id === a27)?.status === "current" &&
      a2.filter((y) => y.is_current).length === 1,
    ap.error,
  );
  check(
    "5 the school's previous current year becomes closed",
    a2.find((y) => y.id === a26)?.status === "closed",
  );
  check(
    "6 other schools are untouched",
    b2
      .filter((y) => y.name.startsWith("QA-"))
      .every((y) => y.status === "preparing" && !y.is_current),
  );
  const re = await owner.c.rpc("school_year_approve", {
    _school: A,
    _year: a26,
  });
  check("7 a closed year cannot be re-approved", !!re.error);
  const wrong = await owner.c.rpc("school_year_approve", {
    _school: B,
    _year: a27,
  });
  check("8 a year of another school is refused", !!wrong.error);
  const audit =
    (
      await admin
        .from("access_audit")
        .select("id")
        .eq("org_id", org)
        .eq("action", "school_year_approve")
    ).data ?? [];
  check("9 approvals are logged", audit.length === 2, audit.length);
  const k = await owner.c.rpc("org_school_set_kind", {
    _id: B,
    _kind: "branch",
    _activity: "خدمات مساندة",
  });
  const kb = (await admin.from("schools").select("kind,activity").eq("id", B).single()).data;
  check(
    "10 owner marks a branch with its activity",
    !k.error && kb?.kind === "branch" && kb?.activity === "خدمات مساندة",
    k.error,
  );
  const kp = await p.c.rpc("org_school_set_kind", {
    _id: A,
    _kind: "branch",
    _activity: null,
  });
  check("11 principal cannot change the kind", !!kp.error);
  const bad1 = await owner.c.rpc("org_school_set_kind", {
    _id: A,
    _kind: "shop",
    _activity: null,
  });
  check("12 an unknown kind is refused", !!bad1.error);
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
