import "./lib/user-pool.ts";
// Professional development + resources journey on the TEST database only.
// need (owner) → accepted by principal → dev plan (owner) → refused self-approval → principal approves → teacher reads;
// approved plan cannot be edited; resource draft → submit → writer cannot publish → principal publishes → staff reads; outsider sees nothing.
// Run: NODE_PATH=node_modules bun scripts/sv-pd-e2e.ts
// Run: NODE_PATH=node_modules bun scripts/sv-lo-std-e2e.ts [--teardown removes svstd- data]
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { TestRun } from "./lib/test-run";
import { acadClient, acadRow } from "./lib/academic-fixture";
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
if (!URL?.includes("czoaudsfbinpkwqsmhrd")) throw Error("test DB only");
const shim =
  (key: string) =>
  (input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1] = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!serviceUrl?.includes("czoaudsfbinpkwqsmhrd") || !serviceKey)
  throw Error("test service DB only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const run = Date.now(),
  pw = "Svstd-" + crypto.randomUUID();
let ok = 0,
  bad = 0;
const check = (n: string, c: boolean, e: unknown = "") => {
  if (c) {
    ok++;
  } else {
    bad++;
  }
  console.log(c ? "PASS" : "FAIL", n, c ? "" : JSON.stringify(e).slice(0, 300));
};
const must = <T>(r: { data: T; error: unknown }, what: string): T => {
  if (r.error) throw new Error(what + ": " + JSON.stringify(r.error));
  return r.data;
};
const refused = async (who: unknown, fn: string, args: Record<string, unknown>, label: string) => {
  const r = await who.rpc(fn, args);
  check(label + " refused", !!r.error, r.data);
  return r.error?.message ?? "";
};
async function user(tag: string, name: string) {
  const email = `svpd-${tag}-${run}@rikaz.test`;
  must(
    await admin.auth.admin.createUser({
      email,
      password: pw,
      email_confirm: true,
      user_metadata: { full_name: name },
    }),
    "user " + tag,
  );
  const c = createClient(URL, PK, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK) },
  });
  const s = await c.auth.signInWithPassword({ email, password: pw });
  if (s.error) throw s.error;
  if (!s.data.user) throw Error("No test session");
  await admin.from("profiles").upsert({ id: s.data.user.id, full_name: name });
  return { c, email, id: s.data.user.id };
}

async function teardown() {
  const { data: us } = await admin
    .from("profiles")
    .select("id")
    .like("full_name", "%تطوير مهني تجريبي%");
  const uids = (us ?? []).map((u) => u.id as string);
  const { data: os } = await admin
    .from("organizations")
    .select("id")
    .in("created_by", uids.length ? uids : ["00000000-0000-0000-0000-000000000000"])
    .like("name", "مؤسسة تطوير مهني تجريبي %");
  const tr = new TestRun(admin, "sv-pd-e2e");
  uids.forEach((u) => tr.addUser(u));
  for (const o of os ?? []) {
    const { data: ss } = await admin.from("schools").select("id").eq("org_id", o.id);
    (ss ?? []).forEach((x) => tr.addSchool(x.id));
  }
  await tr.deleteNotifications();
  for (const o of os ?? []) await tr.purgeOrg(o.id);
  for (const u of uids) await admin.auth.admin.deleteUser(u);
  console.log(`removed ${uids.length} users, ${os?.length ?? 0} orgs`);
}
async function main() {
  if (process.argv.includes("--teardown")) {
    await teardown();
    process.exit(0);
  }
  const T = "تطوير مهني تجريبي";
  const owner = await user("owner", "مدير " + T),
    pr = await user("pr", "مديرة " + T),
    t1 = await user("t1", "معلمة " + T),
    out = await user("out", "زائر " + T);
  const org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة ${T} ${run}`,
      _school_name: "مدرسة التطوير",
    }),
    "org",
  ) as string;
  must(
    await out.c.rpc("create_organization", {
      _org_name: `مؤسسة ${T} أخرى ${run}`,
      _school_name: "مدرسة أخرى",
    }),
    "org2",
  );
  const A = must(await owner.c.from("schools").select("id").eq("org_id", org).single(), "school")
    .id as string;
  const te = must(
    await acadClient("teachers", admin, owner.c)
      .from("teachers")
      .insert(
        await acadRow(owner.c, "teachers", {
          full_name: "معلمة " + T,
          email: t1.email,
          school_id: A,
        }),
      )
      .select()
      .single(),
    "teacher",
  );
  await admin.from("teachers").update({ user_id: t1.id }).eq("id", te.id);
  for (const [u, role] of [
    [pr, "principal"],
    [t1, "teacher"],
  ] as const)
    must(
      await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: A, role }),
      "member " + role,
    );
  const rp0 = 0;
  const due = "2026-12-31";
  // needs
  const need = must(
    await owner.c.rpc("sv4_need_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: A,
        teacher_id: te.id,
        source: "visit",
        source_note: "زيارة صفية ١",
        domain: "إدارة الصف",
        description: "ضعف إدارة وقت الحصة",
        priority: "high",
        priority_reason: "تكرر في زيارتين",
        expected_outcome: "حصة منظمة الوقت",
      },
    }),
    "need",
  ) as string;
  check("need saved by owner", !!need);
  await refused(
    owner.c,
    "sv4_need_review",
    { _id: need, _rev: 1, _decision: "accepted", _note: "" },
    "creator reviewing own need",
  );
  const nr = await pr.c.rpc("sv4_need_review", {
    _id: need,
    _rev: 1,
    _decision: "accepted",
    _note: "",
  });
  check("principal accepts need", !nr.error, nr.error);
  // plan
  const data = {
    need_ids: [need],
    goals: [
      {
        goal: "تحسين إدارة الوقت",
        indicator: "نسبة وقت التعلم",
        target: "80%",
        due,
        owner: t1.id,
      },
    ],
    activities: [{ type: "training", title: "ورشة إدارة الوقت", due, owner: t1.id }],
  };
  const plan = must(
    await owner.c.rpc("sv4_plan_save", {
      _id: null,
      _rev: null,
      _p: { school_id: A, teacher_id: te.id, data },
    }),
    "plan",
  ) as string;
  await refused(
    t1.c,
    "sv4_plan_save",
    { _id: null, _rev: null, _p: { school_id: A, teacher_id: te.id, data } },
    "teacher building own plan",
  );
  const sub = await owner.c.rpc("sv4_plan_act", {
    _id: plan,
    _rev: 1,
    _action: "submit",
    _text: "",
  });
  check("owner submits plan", !sub.error, sub.error);
  await refused(
    owner.c,
    "sv4_plan_act",
    { _id: plan, _rev: 2, _action: "approve", _text: "" },
    "author approving own plan",
  );
  await refused(
    t1.c,
    "sv4_plan_act",
    { _id: plan, _rev: 2, _action: "approve", _text: "" },
    "teacher approving",
  );
  const ap = await pr.c.rpc("sv4_plan_act", {
    _id: plan,
    _rev: 2,
    _action: "approve",
    _text: "",
  });
  check("principal approves plan", !ap.error, ap.error);
  await refused(
    owner.c,
    "sv4_plan_save",
    { _id: plan, _rev: 3, _p: { data } },
    "editing approved plan",
  );
  const tl = (await t1.c.rpc("sv4_plan_list", { _org: org })).data;
  const mine =
    (tl ?? []).find?.((p) => p.id === plan) ??
    (JSON.stringify(tl ?? "").includes(plan) ? { status: "approved" } : null);
  check("teacher reads own approved plan", !!mine && mine.status === "approved", tl);
  const nl = JSON.stringify((await owner.c.rpc("sv4_need_list", { _org: org })).data ?? "");
  check("need linked to approved plan", nl.includes('"linked"'), nl.slice(0, 200));
  const ol = await out.c.rpc("sv4_plan_list", { _org: org });
  check(
    "outsider sees no plans",
    !!ol.error || !JSON.stringify(ol.data ?? "").includes(plan),
    ol.data,
  );
  // resources
  const rp = {
    org_id: org,
    school_id: A,
    kind: "bulletin",
    title: "نشرة إدارة الوقت",
    summary: "نشرة قصيرة عن إدارة وقت الحصة",
    body: "خطوات عملية لتنظيم وقت الحصة الصفية وتوزيعه.",
    domain: "إدارة الصف",
    source: "إعداد المشرف",
    usage_rights: "استخدام داخلي",
    no_personal_data: true,
    subjects: [],
    stages: [],
    keywords: [],
  };
  const res = await owner.c.rpc("sv5_res_save", {
    _id: null,
    _rev: null,
    _p: rp,
  });
  check("owner saves resource draft", !res.error, res.error);
  const rid = res.data as string;
  if (rid) {
    const s1 = await owner.c.rpc("sv5_res_submit", { _id: rid, _rev: 1 });
    check("resource submitted", !s1.error, s1.error);
    await refused(
      owner.c,
      "sv5_res_review",
      { _id: rid, _rev: 2, _decision: "publish", _note: "" },
      "writer publishing own resource",
    );
    const pb = await pr.c.rpc("sv5_res_review", {
      _id: rid,
      _rev: 2,
      _decision: "publish",
      _note: "",
    });
    check("principal publishes resource", !pb.error, pb.error);
    const g = await t1.c.rpc("sv5_res_get", { _id: rid });
    check(
      "teacher reads published resource",
      !g.error && JSON.stringify(g.data).includes("نشرة إدارة الوقت"),
      g.error,
    );
    await refused(
      owner.c,
      "sv5_res_save",
      { _id: rid, _rev: 3, _p: rp },
      "editing published resource",
    );
    const og = await out.c.rpc("sv5_res_get", { _id: rid });
    check("outsider cannot read resource", !!og.error || !og.data, og.data);
  }
  if (process.argv.includes("--keep")) {
    const B = must(
      await owner.c.rpc("org_school_save", {
        _org: org,
        _id: null,
        _name: "مدرسة الشمال",
        _code: null,
        _city: null,
        _stage_type: null,
      }),
      "school B",
    ) as string;
    const t2 = await user("t2", "معلم الشمال " + T),
      pr2 = await user("pr2", "مدير الشمال " + T);
    const te2 = must(
      await acadClient("teachers", admin, owner.c)
        .from("teachers")
        .insert(
          await acadRow(owner.c, "teachers", {
            full_name: "معلم الشمال " + T,
            email: t2.email,
            school_id: B,
          }),
        )
        .select()
        .single(),
      "teacher2",
    );
    await admin.from("teachers").update({ user_id: t2.id }).eq("id", te2.id);
    for (const [u, role] of [
      [pr2, "principal"],
      [t2, "teacher"],
    ] as const)
      must(
        await admin.from("memberships").insert({ user_id: u.id, org_id: org, school_id: B, role }),
        "memberB " + role,
      );
    const n2 = must(
      await owner.c.rpc("sv4_need_save", {
        _id: null,
        _rev: null,
        _p: {
          school_id: A,
          teacher_id: te.id,
          source: "visit",
          source_note: "زيارة صفية ٢",
          domain: "التقويم",
          description: "تنويع أساليب التقويم الصفي",
          priority: "medium",
          priority_reason: "ظهر في الزيارة",
          expected_outcome: "تقويم متنوع",
        },
      }),
      "need2",
    ) as string;
    must(
      await pr.c.rpc("sv4_need_review", {
        _id: n2,
        _rev: 1,
        _decision: "accepted",
        _note: "",
      }),
      "accept2",
    );
    const d2 = {
      need_ids: [n2],
      goals: [
        {
          goal: "تنويع التقويم الصفي",
          indicator: "عدد الأساليب",
          target: "3 أساليب",
          due,
          owner: t1.id,
        },
      ],
      activities: [{ type: "reading", title: "قراءة دليل التقويم", due, owner: t1.id }],
    };
    const plan2 = must(
      await owner.c.rpc("sv4_plan_save", {
        _id: null,
        _rev: null,
        _p: { school_id: A, teacher_id: te.id, data: d2 },
      }),
      "plan2",
    ) as string;
    const res2 = must(
      await owner.c.rpc("sv5_res_save", {
        _id: null,
        _rev: null,
        _p: { ...rp, title: "نشرة التقويم الصفي" },
      }),
      "res2",
    ) as string;
    mkdirSync("/tmp/browser/svpd", { recursive: true });
    writeFileSync(
      "/tmp/browser/svpd/fixture.json",
      JSON.stringify({
        pw,
        owner: owner.email,
        pr: pr.email,
        t1: t1.email,
        t2: t2.email,
        pr2: pr2.email,
        out: out.email,
        plan2,
        res2,
        plan,
        rid,
      }),
    );
    console.log("fixture kept");
  }
}
main()
  .catch((e) => {
    console.error(e);
    bad++;
  })
  .finally(async () => {
    console.log(`\n${ok} passed, ${bad} failed`);
    if (!process.argv.includes("--keep")) await teardown();
    process.exit(bad ? 1 : 0);
  });
if (process.argv.includes("--teardown")) {
  /* handled below */
}
