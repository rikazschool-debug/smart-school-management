import "./lib/user-pool.ts";
// Optional real internal-transfer acceptance for school uniforms, using the isolated fixture from uniform-e2e --keep.
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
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
const serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !URL?.includes("czoaudsfbinpkwqsmhrd") ||
  !PK ||
  !serviceUrl?.includes("czoaudsfbinpkwqsmhrd") ||
  !serviceKey
)
  throw Error("test DB only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const fx = JSON.parse(readFileSync("/tmp/browser/uniform/fixture.json", "utf8")) as {
  org: string;
  A: string;
  B: string;
  YA: string;
  YB: string;
  kid1: string;
  uid: string;
  users: { id: string; email: string; password: string }[];
};
const account = (tag: string) => fx.users.find((u) => u.email.startsWith(`unif-${tag}-`))!;
const shim = (input: RequestInfo | URL, init: RequestInit = {}) => {
  const h = new Headers(init.headers);
  if (h.get("Authorization") === `Bearer ${PK}`) h.delete("Authorization");
  h.set("apikey", PK!);
  return fetch(input, { ...init, headers: h });
};
const client = async (tag: string) => {
  const a = account(tag);
  const c = createClient(URL!, PK!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: shim },
  });
  const r = await c.auth.signInWithPassword({
    email: a.email,
    password: a.password,
  });
  if (r.error) throw r.error;
  return c;
};
const must = <T>(r: { data: T; error: unknown }, what: string): T => {
  if (r.error) throw Error(`${what}: ${JSON.stringify(r.error)}`);
  return r.data;
};
let ok = 0,
  bad = 0;
const check = (name: string, condition: boolean, evidence: unknown = "") => {
  if (condition) {
    ok++;
  } else {
    bad++;
  }
  console.log(
    condition ? "PASS" : "FAIL",
    name,
    condition ? "" : JSON.stringify(evidence).slice(0, 400),
  );
};
try {
  const owner = await client("owner"),
    pb = await client("pb"),
    guardian = await client("guardian");
  must(
    await owner.rpc("org_year_save", {
      _org: fx.org,
      _old: null,
      _name: "2027/2028",
      _start: "2027-08-01",
      _end: "2028-06-30",
      _current: null,
      _terms: [
        {
          name: "الفصل الأول",
          start_date: "2027-08-01",
          end_date: "2027-12-31",
        },
      ],
    }),
    "next years",
  );
  const years = must(
    await admin
      .from("academic_years")
      .select("id,school_id,name")
      .in("school_id", [fx.A, fx.B])
      .eq("name", "2027/2028"),
    "next year ids",
  );
  const nextA = years.find((y) => y.school_id === fx.A)!.id,
    nextB = years.find((y) => y.school_id === fx.B)!.id;
  // Deliberately no next grade in A: the real promotion rule therefore offers receiving school B.
  const stageB = must(
    await owner.rpc("school_year_structure_add", {
      _school: fx.B,
      _year: nextB,
      _kind: "stage",
      _name: "الابتدائية",
      _stage: null,
      _order: 0,
    }),
    "B next stage",
  ) as string;
  const gradeB = must(
    await owner.rpc("school_year_structure_add", {
      _school: fx.B,
      _year: nextB,
      _kind: "grade",
      _name: "ثاني",
      _stage: stageB,
      _order: 2,
    }),
    "B next grade",
  ) as string;
  const sectionB = must(
    await owner
      .from("sections")
      .insert(
        await acadRow(owner, "sections", {
          school_id: fx.B,
          year_id: nextB,
          grade_id: gradeB,
          name: "ثاني المستقبل",
          capacity: 30,
        }),
      )
      .select("id")
      .single(),
    "B next section",
  ).id as string;
  const nextUniform = must(
    await pb.rpc("uniform_save", {
      _id: null,
      _rev: null,
      _p: {
        school_id: fx.B,
        year_id: nextB,
        stage_id: stageB,
        grade_ids: [gradeB],
        name: "زي المدرسة المستقبلة بعد النقل",
        description: "ظهور حسب القيد الجديد",
        supplier_name: "مورد المدرسة ب",
        supplier_address: "عنوان المدرسة ب",
        map_url: "https://maps.google.com/?q=Riyadh",
      },
    }),
    "receiving uniform",
  ) as string;
  must(
    await pb.rpc("uniform_status", {
      _id: nextUniform,
      _rev: 1,
      _status: "published",
    }),
    "publish receiving uniform",
  );
  const options = must(
    await owner.rpc("promo_receiving_options", {
      _school: fx.A,
      _from_year: fx.YA,
      _to_year: nextA,
    }),
    "receiving options",
  ) as unknown as { school: string; sections: { id: string }[] }[];
  check(
    "real transfer journey offers B next section",
    options.some(
      (option) =>
        option.school === fx.B && option.sections.some((section) => section.id === sectionB),
    ),
    options,
  );
  const prepared = must(
    await owner.rpc("promo_apply_with_transfers", {
      _school: fx.A,
      _from_year: fx.YA,
      _to_year: nextA,
      _items: [
        {
          student: fx.kid1,
          action: "promote",
          receiving_school: fx.B,
          section: sectionB,
        },
      ],
    }),
    "prepare transfer",
  ) as { done: number };
  check("transfer prepared once", prepared.done === 1, prepared);
  check(
    "before effective date/source approval child keeps A uniform",
    (
      must(await guardian.rpc("uniform_family", { _student: fx.kid1 }), "before transfer") as {
        student: { school_id: string };
      }
    ).student.school_id === fx.A,
  );
  must(
    await owner.rpc("school_year_approve", { _school: fx.A, _year: nextA }),
    "approve and finalize transfer",
  );
  const after = must(await guardian.rpc("uniform_family", { _student: fx.kid1 })) as unknown as {
    student: { school_id: string; year_id: string; grade: string };
    uniforms: { id: string; name: string }[];
  };
  check(
    "after transfer guardian sees receiving school/year/grade",
    after.student.school_id === fx.B &&
      after.student.year_id === nextB &&
      after.student.grade === "ثاني",
    after.student,
  );
  check(
    "after transfer only receiving-school matching uniform appears",
    after.uniforms.length === 1 && after.uniforms[0]?.id === nextUniform,
    after.uniforms,
  );
  check(
    "old school direct uniform refused after transfer",
    !!(
      await guardian.rpc("uniform_family_get", {
        _student: fx.kid1,
        _uniform: fx.uid,
      })
    ).error,
  );
  console.log(`RESULT ${ok}/${ok + bad}`);
  if (bad) process.exit(1);
} catch (error) {
  console.error("TRANSFER ERROR", error);
  process.exit(1);
}
