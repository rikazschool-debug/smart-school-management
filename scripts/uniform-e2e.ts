import "./lib/user-pool.ts";
// School uniforms on the authorized TEST database only. Two schools, two grades per uniform,
// private images, draft/publish/hide, exact guardian-enrollment matching and cross-school denial.
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { TestRun } from "./lib/test-run";
import { acadRow } from "./lib/academic-fixture";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const URL = env["VITE_SUPABASE_URL"],
  PK = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (
  !URL?.includes("czoaudsfbinpkwqsmhrd") ||
  !PK ||
  env["VITE_SUPABASE_PROJECT_ID"] !== "czoaudsfbinpkwqsmhrd"
)
  throw Error("test DB only");
const serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (!serviceUrl?.includes("czoaudsfbinpkwqsmhrd") || !serviceKey)
  throw Error("test service DB only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const shim =
  (key: string) =>
  (input: RequestInfo | URL, init: RequestInit = {}) => {
    const h = new Headers(init.headers);
    if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
    h.set("apikey", key);
    return fetch(input, { ...init, headers: h });
  };
const tr = new TestRun(admin, "uniform-e2e");
const run = Date.now(),
  password = `Uniform-${crypto.randomUUID()}`;
let ok = 0,
  bad = 0,
  org = "";
const paths: string[] = [];
const check = (name: string, condition: boolean, evidence: unknown = "") => {
  if (condition) {
    ok++;
  } else {
    bad++;
  }
  console.log(
    condition ? "PASS" : "FAIL",
    name,
    condition ? "" : JSON.stringify(evidence).slice(0, 500),
  );
};
const must = <T>(r: { data: T; error: unknown }, what: string): T => {
  if (r.error) throw Error(`${what}: ${JSON.stringify(r.error)}`);
  return r.data;
};
type Account = { id: string; email: string; password: string };
const accounts: Record<string, Account> = {};
async function user(tag: string) {
  const email = `unif-${tag}-${run}@rikaz.test`;
  const made = must(
    (await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: `اختبار الزي ${tag}` },
    })) as { data: { user: { id: string } }; error: unknown },
    "user",
  );
  tr.addUser(made.user.id);
  const c = createClient(URL!, PK!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim(PK!) },
  });
  must(await c.auth.signInWithPassword({ email, password }), "sign in");
  accounts[tag] = { id: made.user.id, email, password };
  return { c, id: made.user.id };
}
async function cleanup() {
  for (const school of tr.schools) {
    const { data: objects } = await admin.storage.from("rikaz-files").list(school, { limit: 1000 });
    const schoolPaths = (objects ?? [])
      .filter((object) => object.name !== ".emptyFolderPlaceholder")
      .map((object) => `${school}/${object.name}`);
    if (schoolPaths.length) await admin.storage.from("rikaz-files").remove(schoolPaths);
  }
  if (paths.length) await admin.storage.from("rikaz-files").remove(paths);
  await tr.deleteNotifications();
  if (org) await tr.purgeOrg(org);
  for (const id of tr.users) await admin.auth.admin.deleteUser(id);
}
const fixture = "/tmp/browser/uniform/fixture.json";
if (process.argv.includes("--teardown")) {
  const f = JSON.parse(readFileSync(fixture, "utf8")) as {
    org: string;
    schools: string[];
    users: Account[];
    paths: string[];
  };
  org = f.org;
  f.schools.forEach((s) => tr.addSchool(s));
  f.users.forEach((u) => tr.addUser(u.id));
  paths.push(...f.paths);
  await cleanup();
  console.log("uniform fixture removed");
  process.exit(0);
}
try {
  const owner = await user("owner"),
    pa = await user("pa"),
    pb = await user("pb"),
    guardian = await user("guardian"),
    outsider = await user("outsider");
  org = must(
    await owner.c.rpc("create_organization", {
      _org_name: `مؤسسة الزي التجريبية ${run}`,
      _school_name: "مدرسة الزي أ",
    }),
    "org",
  ) as string;
  const A = must(await admin.from("schools").select("id").eq("org_id", org).single(), "A")
    .id as string;
  tr.addSchool(A);
  const B = must(
    await owner.c.rpc("org_school_save", {
      _org: org,
      _id: null,
      _name: "مدرسة الزي ب",
      _code: null,
      _city: null,
      _stage_type: null,
    }),
    "B",
  ) as string;
  tr.addSchool(B);
  must(
    await admin.from("memberships").insert([
      {
        user_id: pa.id,
        org_id: org,
        school_id: A,
        role: "principal",
        is_active: true,
      },
      {
        user_id: pb.id,
        org_id: org,
        school_id: B,
        role: "principal",
        is_active: true,
      },
      {
        user_id: guardian.id,
        org_id: org,
        school_id: A,
        role: "guardian",
        is_active: true,
      },
      {
        user_id: guardian.id,
        org_id: org,
        school_id: B,
        role: "guardian",
        is_active: true,
      },
    ]),
    "memberships",
  );
  must(
    await owner.c.rpc("org_year_save", {
      _org: org,
      _old: null,
      _name: "2026/2027",
      _start: "2026-08-01",
      _end: "2027-06-30",
      _current: null,
      _terms: [
        {
          name: "الفصل الأول",
          start_date: "2026-08-01",
          end_date: "2026-12-31",
        },
      ],
    }),
    "year",
  );
  const years = must(
    await admin.from("academic_years").select("id,school_id").in("school_id", [A, B]),
    "years",
  );
  const YA = years.find((y) => y.school_id === A)!.id,
    YB = years.find((y) => y.school_id === B)!.id;
  must(await owner.c.rpc("school_year_approve", { _school: A, _year: YA }), "approve A");
  must(await owner.c.rpc("school_year_approve", { _school: B, _year: YB }), "approve B");
  const structure = async (school: string, year: string) => {
    const stage = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "stage",
        _name: "الابتدائية",
        _stage: null,
        _order: 0,
      }),
      "stage",
    ) as string;
    const g1 = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "grade",
        _name: "أول",
        _stage: stage,
        _order: 1,
      }),
      "g1",
    ) as string;
    const g2 = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "grade",
        _name: "ثاني",
        _stage: stage,
        _order: 2,
      }),
      "g2",
    ) as string;
    const g3 = must(
      await owner.c.rpc("school_year_structure_add", {
        _school: school,
        _year: year,
        _kind: "grade",
        _name: "ثالث",
        _stage: stage,
        _order: 3,
      }),
      "g3",
    ) as string;
    return { stage, g1, g2, g3 };
  };
  const SA = await structure(A, YA),
    SB = await structure(B, YB);
  const section = async (school: string, year: string, grade: string, name: string) =>
    must(
      await owner.c
        .from("sections")
        .insert(
          await acadRow(owner.c, "sections", {
            school_id: school,
            year_id: year,
            grade_id: grade,
            name,
            capacity: 30,
          }),
        )
        .select("id")
        .single(),
      "section",
    ).id as string;
  const secA1 = await section(A, YA, SA.g1, "أول أ"),
    secA3 = await section(A, YA, SA.g3, "ثالث أ"),
    secB1 = await section(B, YB, SB.g1, "أول ب");
  const students = must(
    await admin
      .from("students")
      .insert([
        { school_id: A, full_name: "ابن الصف المطابق" },
        { school_id: A, full_name: "ابن الصف غير المختار" },
        { school_id: B, full_name: "ابنة المدرسة الثانية" },
        { school_id: A, full_name: "طالب خارج الأسرة" },
      ])
      .select("id,full_name"),
    "students",
  );
  const kid1 = students.find((s) => s.full_name === "ابن الصف المطابق")!.id,
    kid2 = students.find((s) => s.full_name === "ابن الصف غير المختار")!.id,
    kid3 = students.find((s) => s.full_name === "ابنة المدرسة الثانية")!.id,
    kidOut = students.find((s) => s.full_name === "طالب خارج الأسرة")!.id;
  must(
    await admin.from("enrollments").insert([
      {
        school_id: A,
        student_id: kid1,
        section_id: secA1,
        year_id: YA,
        status: "active",
      },
      {
        school_id: A,
        student_id: kid2,
        section_id: secA3,
        year_id: YA,
        status: "active",
      },
      {
        school_id: B,
        student_id: kid3,
        section_id: secB1,
        year_id: YB,
        status: "active",
      },
    ]),
    "enrollments",
  );
  const ga = must(
    await admin
      .from("guardians")
      .insert({ school_id: A, user_id: guardian.id, full_name: "ولي الزي" })
      .select("id")
      .single(),
    "guardian A",
  ).id;
  const gb = must(
    await admin
      .from("guardians")
      .insert({ school_id: B, user_id: guardian.id, full_name: "ولي الزي" })
      .select("id")
      .single(),
    "guardian B",
  ).id;
  must(
    await admin.from("student_guardians").insert([
      {
        school_id: A,
        student_id: kid1,
        guardian_id: ga,
        relationship: "father",
        can_follow: true,
        verified: true,
      },
      {
        school_id: A,
        student_id: kid2,
        guardian_id: ga,
        relationship: "father",
        can_follow: true,
        verified: true,
      },
      {
        school_id: B,
        student_id: kid3,
        guardian_id: gb,
        relationship: "father",
        can_follow: true,
        verified: true,
      },
    ]),
    "links",
  );
  const payload = {
    school_id: A,
    year_id: YA,
    stage_id: SA.stage,
    grade_ids: [SA.g1, SA.g2],
    name: "الزي اليومي التجريبي",
    description: "قميص وبنطال للصفوف المختارة",
    supplier_name: "مورد الزي المعتمد",
    supplier_address: "الرياض — حي الاختبار",
    map_url: "https://maps.google.com/?q=Riyadh",
  };
  const uid = must(
    await pa.c.rpc("uniform_save", { _id: null, _rev: null, _p: payload }),
    "save draft",
  ) as string;
  const listed = must(
    await pa.c.rpc("uniform_admin_list", { _school: A, _year: YA }),
    "admin list",
  ) as unknown as {
    id: string;
    status: string;
    rev: number;
    grades: unknown[];
  }[];
  check(
    "principal saves two-grade draft",
    listed[0]?.id === uid && listed[0]?.status === "draft" && listed[0]?.grades.length === 2,
    listed,
  );
  check(
    "other-school principal cannot list",
    !!(await pb.c.rpc("uniform_admin_list", { _school: A, _year: YA })).error,
  );
  check(
    "other-school principal cannot edit",
    !!(await pb.c.rpc("uniform_save", { _id: uid, _rev: 1, _p: payload })).error,
  );
  check(
    "grade from another school refused",
    !!(
      await pa.c.rpc("uniform_save", {
        _id: null,
        _rev: null,
        _p: { ...payload, grade_ids: [SB.g1] },
      })
    ).error,
  );
  check(
    "unallocated grade refused",
    !!(
      await pa.c.rpc("uniform_save", {
        _id: null,
        _rev: null,
        _p: { ...payload, grade_ids: [crypto.randomUUID()] },
      })
    ).error,
  );
  check(
    "guardian cannot save",
    !!(
      await guardian.c.rpc("uniform_save", {
        _id: null,
        _rev: null,
        _p: payload,
      })
    ).error,
  );
  check(
    "guardian sees no draft",
    (
      must(await guardian.c.rpc("uniform_family", { _student: kid1 }), "family draft") as {
        uniforms: unknown[];
      }
    ).uniforms.length === 0,
  );
  check(
    "guardian direct draft refused",
    !!(
      await guardian.c.rpc("uniform_family_get", {
        _student: kid1,
        _uniform: uid,
      })
    ).error,
  );
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const files: { id: string; path: string }[] = [];
  for (const name of ["front.png", "back.png"]) {
    const rec = (
      must(
        await pa.c.rpc("uniform_file_add", {
          _uniform: uid,
          _name: name,
          _mime: "image/png",
          _size: png.length,
        }),
        "file add",
      ) as unknown as { id: string; storage_path: string }[]
    )[0]!;
    must(
      await pa.c.storage
        .from("rikaz-files")
        .upload(rec.storage_path, png, { contentType: "image/png" }),
      "image upload",
    );
    files.push({ id: rec.id, path: rec.storage_path });
    paths.push(rec.storage_path);
  }
  must(
    await pa.c.rpc("uniform_images_set", {
      _uniform: uid,
      _order: [files[1]!.id, files[0]!.id],
      _primary: files[1]!.id,
    }),
    "reorder",
  );
  const withImages = (
    must(await pa.c.rpc("uniform_admin_list", { _school: A, _year: YA }), "images") as unknown as {
      images: { file_id: string; position: number; is_primary: boolean }[];
    }[]
  )[0]!;
  check(
    "two images reordered with selected primary",
    withImages.images.length === 2 &&
      withImages.images[0]?.file_id === files[1]!.id &&
      withImages.images[0]?.is_primary === true,
    withImages.images,
  );
  check(
    "guardian cannot read draft image",
    (await guardian.c.rpc("can_read_file", { _file: files[0]!.id })).data !== true,
  );
  check(
    "principal reads draft image",
    (await pa.c.rpc("can_read_file", { _file: files[0]!.id })).data === true,
  );
  must(
    await pa.c.rpc("uniform_status", {
      _id: uid,
      _rev: 1,
      _status: "published",
    }),
    "publish",
  );
  const fam1 = must(await guardian.c.rpc("uniform_family", { _student: kid1 })) as unknown as {
    uniforms: { id: string; map_url: string; images: unknown[] }[];
  };
  check(
    "published uniform matches selected grade",
    fam1.uniforms[0]?.id === uid &&
      fam1.uniforms[0]?.images.length === 2 &&
      fam1.uniforms[0]?.map_url.startsWith("https://"),
    fam1,
  );
  check(
    "unselected grade has honest empty result",
    (
      must(await guardian.c.rpc("uniform_family", { _student: kid2 }), "other grade") as {
        uniforms: unknown[];
      }
    ).uniforms.length === 0,
  );
  check(
    "other school has no A uniform",
    (
      must(await guardian.c.rpc("uniform_family", { _student: kid3 }), "other school") as {
        uniforms: unknown[];
      }
    ).uniforms.length === 0,
  );
  check(
    "published direct read succeeds",
    !(
      await guardian.c.rpc("uniform_family_get", {
        _student: kid1,
        _uniform: uid,
      })
    ).error,
  );
  check(
    "direct read refused for unselected grade",
    !!(
      await guardian.c.rpc("uniform_family_get", {
        _student: kid2,
        _uniform: uid,
      })
    ).error,
  );
  check(
    "unlinked child refused",
    !!(await guardian.c.rpc("uniform_family", { _student: kidOut })).error,
  );
  check("outsider refused", !!(await outsider.c.rpc("uniform_family", { _student: kid1 })).error);
  check(
    "guardian signs private published image",
    !!(await guardian.c.storage.from("rikaz-files").createSignedUrl(files[0]!.path, 60)).data
      ?.signedUrl,
  );
  check(
    "guardian cannot publish",
    !!(
      await guardian.c.rpc("uniform_status", {
        _id: uid,
        _rev: 2,
        _status: "hidden",
      })
    ).error,
  );
  check(
    "stale status revision refused",
    !!(await pa.c.rpc("uniform_status", { _id: uid, _rev: 1, _status: "hidden" })).error,
  );
  const ub = must(
    await pb.c.rpc("uniform_save", {
      _id: null,
      _rev: null,
      _p: {
        ...payload,
        school_id: B,
        year_id: YB,
        stage_id: SB.stage,
        grade_ids: [SB.g1],
        name: "زي المدرسة ب",
      },
    }),
    "B draft",
  ) as string;
  must(
    await pb.c.rpc("uniform_status", {
      _id: ub,
      _rev: 1,
      _status: "published",
    }),
    "B publish",
  );
  const famB = must(await guardian.c.rpc("uniform_family", { _student: kid3 })) as unknown as {
    uniforms: { id: string }[];
  };
  check(
    "second school child sees only B uniform",
    famB.uniforms.length === 1 && famB.uniforms[0]?.id === ub,
    famB,
  );
  const directRead = await guardian.c.from("school_uniforms").select("*");
  check(
    "direct table read denied",
    !!directRead.error || (directRead.data ?? []).length === 0,
    directRead.data,
  );
  const directWrite = await pa.c
    .from("school_uniforms")
    .update({ name: "تجاوز" })
    .eq("id", uid)
    .select();
  check(
    "direct table write denied",
    !!directWrite.error || (directWrite.data ?? []).length === 0,
    directWrite.data,
  );
  must(await pa.c.rpc("uniform_status", { _id: uid, _rev: 2, _status: "hidden" }), "hide");
  check(
    "hidden uniform disappears",
    (
      must(await guardian.c.rpc("uniform_family", { _student: kid1 }), "hidden") as {
        uniforms: unknown[];
      }
    ).uniforms.length === 0,
  );
  check(
    "hidden direct read refused",
    !!(
      await guardian.c.rpc("uniform_family_get", {
        _student: kid1,
        _uniform: uid,
      })
    ).error,
  );
  check(
    "hidden image no longer readable",
    (await guardian.c.rpc("can_read_file", { _file: files[0]!.id })).data !== true,
  );
  if (process.argv.includes("--keep")) {
    must(
      await pa.c.rpc("uniform_status", {
        _id: uid,
        _rev: 3,
        _status: "published",
      }),
      "republish for browser",
    );
    mkdirSync("/tmp/browser/uniform", { recursive: true });
    writeFileSync(
      fixture,
      JSON.stringify(
        {
          org,
          schools: [A, B],
          users: Object.values(accounts),
          paths,
          A,
          B,
          YA,
          YB,
          uid,
          ub,
          kid1,
          kid2,
          kid3,
          map: payload.map_url,
        },
        null,
        2,
      ),
    );
    console.log("KEEP", fixture);
    console.log(`RESULT ${ok}/${ok + bad}`);
    process.exit(bad ? 1 : 0);
  }
  await cleanup();
  console.log(`RESULT ${ok}/${ok + bad}`);
  if (bad) process.exit(1);
} catch (error) {
  console.error("JOURNEY ERROR", error);
  await cleanup();
  process.exit(1);
}
