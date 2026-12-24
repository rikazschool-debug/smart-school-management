import "./lib/user-pool.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";
import { acadRow } from "./lib/academic-fixture";
import type { Row } from "@/components/crud-page";
const env = Object.fromEntries(
  readFileSync("/dev-server/.env", "utf8")
    .split("\n")
    .filter((l) => l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    }),
);
const url = env["VITE_SUPABASE_URL"],
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"],
  serviceUrl = process.env["SUPABASE_URL"],
  serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
if (
  !url?.includes("czoaudsfbinpkwqsmhrd") ||
  !key ||
  !serviceUrl?.includes("czoaudsfbinpkwqsmhrd") ||
  !serviceKey
)
  throw Error("test backend only");
const admin = createClient(serviceUrl, serviceKey, {
  auth: { persistSession: false },
});
const path = "/tmp/browser/internal-transfer/fixture.json";
const f: Row = JSON.parse(readFileSync(path, "utf8"));
if (!f["org"] || !f["A"] || !f["B"]) throw Error("registered internal-transfer fixture required");
const must = <T>(r: { data: T; error: unknown }, label: string): T => {
  if (r.error) throw Error(`${label}: ${JSON.stringify(r.error)}`);
  return r.data;
};
const client = async (role: string) => {
  const c = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init = {}) => {
        const h = new Headers(init.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  must(
    await c.auth.signInWithPassword({
      email: f["creds"][role],
      password: f["pw"],
    }),
    "login",
  );
  return c;
};
const owner = await client("owner"),
  guardian = await client("guardian"),
  pa = await client("pa"),
  pb = await client("pb"),
  outsider = await client("outsider");
const rpc = async <T = Row>(c: SupabaseClient, name: string, args: Row = {}) =>
  must(await c.rpc(name, args), name) as T;
let passed = 0,
  failed = 0;
function check(name: string, condition: boolean) {
  if (condition) passed++;
  else failed++;
  console.log(condition ? "PASS" : "FAIL", name);
}
if (process.argv.includes("setup")) {
  await rpc(owner, "org_year_save", {
    _org: f["org"],
    _old: null,
    _name: "2027/2028",
    _start: "2027-08-01",
    _end: "2028-06-30",
    _current: null,
    _terms: [
      { name: "الفصل الأول", start_date: "2027-08-01", end_date: "2027-12-31" },
      {
        name: "الفصل الثاني",
        start_date: "2028-01-01",
        end_date: "2028-06-30",
      },
    ],
  });
  const years = must(
    await admin
      .from("academic_years")
      .select("id,school_id")
      .in("school_id", [f["A"], f["B"]])
      .eq("name", "2027/2028"),
    "years",
  );
  f["nextA"] = years.find((y) => y.school_id === f["A"])?.id;
  f["nextB"] = years.find((y) => y.school_id === f["B"])?.id;
  if (!f["nextA"] || !f["nextB"]) throw Error("target years absent");
  for (const tag of ["A", "B"]) {
    const y = f[`next${tag}`],
      school = f[tag],
      g = f[`S${tag}`]["g2"];
    await rpc(owner, "school_year_structure_add", {
      _school: school,
      _year: y,
      _kind: "stage",
      _name: "الابتدائية",
      _stage: null,
      _order: 0,
    });
    await rpc(owner, "school_year_structure_add", {
      _school: school,
      _year: y,
      _kind: "grade",
      _name: "ثاني",
      _stage: f[`S${tag}`]["stage"],
      _order: 2,
    });
    f[`nextSec${tag}`] = must(
      await owner
        .from("sections")
        .insert(
          await acadRow(owner, "sections", {
            school_id: school,
            year_id: y,
            grade_id: g,
            name: `ثاني العام الجديد ${tag}`,
            capacity: 30,
          }),
        )
        .select("id")
        .single(),
      "new section",
    ).id;
  }
  const ga = must(
    await admin
      .from("guardians")
      .select("id")
      .eq("user_id", f["users"].find((u: Row) => u["email"] === f["creds"]["guardian"])?.["id"])
      .eq("school_id", f["A"])
      .single(),
    "guardian A",
  );
  must(
    await admin.from("student_guardians").insert(
      [f["S2"], f["S3"]].map((student) => ({
        student_id: student,
        school_id: f["A"],
        guardian_id: ga.id,
        verified: true,
        can_follow: true,
        relationship: "father",
      })),
    ),
    "siblings",
  );
  for (const type of ["outbound", "return", "round_trip"])
    await rpc(owner, "sf_setup_save", {
      _school: f["A"],
      _kind: "price",
      _p: {
        year_id: f["nextA"],
        kind: "transport",
        transport_type: type,
        term1: type === "round_trip" ? 500 : 250,
        term2: type === "round_trip" ? 600 : 300,
        status: "approved",
      },
    });
  f["busA"] = must(
    await admin
      .from("mt_buses")
      .insert({
        org_id: f["org"],
        school_id: f["A"],
        code: "CR-A",
        plate: "CR-TEST",
        capacity: 2,
        active: true,
        op_status: "available",
        created_by: f["users"].find((u: Row) => u["email"] === f["creds"]["owner"])?.["id"],
      })
      .select("id")
      .single(),
    "test bus",
  ).id;
  writeFileSync(path, JSON.stringify(f));
  console.log("SETUP ready: registered two-school sibling fixture");
} else if (process.argv.includes("lifecycle")) {
  const staff = await rpc<Row>(pa, "cr_staff", { _school: f["A"] });
  const c = staff["campaigns"][0];
  let children = await rpc<Row[]>(guardian, "cr_family");
  let child = children.find((r) => r["student_id"] === f["S2"]);
  if (!child?.["response"]) throw Error("transfer response missing");
  const firstTransfer = child["response"]["transfer_id"];
  await rpc(guardian, "cr_reply", {
    _campaign: c.id,
    _student: f["S2"],
    _rev: child["response"]["rev"],
    _p: { choice: "stay", transport_type: "none" },
  });
  check(
    "guardian can withdraw accepted future transfer when changing wish",
    (await rpc<Row>(pb, "ad_transfer_get", { _id: firstTransfer }))["transfer"]["status"] ===
      "cancelled",
  );
  children = await rpc<Row[]>(guardian, "cr_family");
  child = children.find((r) => r["student_id"] === f["S2"]);
  await rpc(guardian, "cr_reply", {
    _campaign: c.id,
    _student: f["S2"],
    _rev: child?.["response"]?.rev,
    _p: {
      choice: "transfer",
      destination_school_id: f["B"],
      transport_type: "round_trip",
      outbound_point: "ذهاب مستقل",
      return_point: "عودة مستقلة",
    },
  });
  check(
    "changing back creates only one live transfer",
    must(
      await admin
        .from("ad_transfers")
        .select("id")
        .eq("student_id", f["S2"])
        .in("status", ["pending", "accepted"]),
      "live transfers",
    ).length === 1,
  );
  children = await rpc<Row[]>(guardian, "cr_family");
  child = children.find((r) => r["student_id"] === f["S2"]);
  const id = child?.["response"]?.transfer_id;
  await rpc(owner, "sf_setup_save", {
    _school: f["B"],
    _kind: "price",
    _p: {
      year_id: f["nextB"],
      kind: "transport",
      transport_type: "round_trip",
      term1: 700,
      term2: 800,
      status: "approved",
    },
  });
  await rpc(pb, "ad_transfer_act", {
    _id: id,
    _rev: 1,
    _action: "accept",
    _p: { section: f["nextSecB"] },
    _key: crypto.randomUUID(),
  });
  child = (await rpc<Row[]>(guardian, "cr_family")).find((r) => r["student_id"] === f["S2"]);
  check(
    "receiving acceptance marks changed transport fees for guardian reconfirmation",
    child?.["response"]?.transport_state === "reconfirm",
  );
  await rpc(guardian, "cr_transport_reconfirm", {
    _response: child?.["response"]?.id,
    _p: {
      transport_type: "round_trip",
      outbound_point: "ذهاب مستقل",
      return_point: "عودة مستقلة",
    },
  });
  child = (await rpc<Row[]>(guardian, "cr_family")).find((r) => r["student_id"] === f["S2"]);
  check(
    "guardian reconfirm stores actual receiving-school fee snapshot",
    Number(child?.["response"]?.price_snapshot?.term1) === 700 &&
      child?.["response"]?.transport_state === "pending",
  );
  await rpc(owner, "school_year_approve", {
    _school: f["A"],
    _year: f["nextA"],
  });
  let main = (await rpc<Row[]>(guardian, "cr_family")).find((r) => r["student_id"] === f["S1"]);
  check(
    "approved school placement appears for guardian with same student identity",
    main?.["enrollment"]?.section === "ثاني العام الجديد A" && main["student_id"] === f["S1"],
  );
  await rpc(owner, "cr_transport_confirm", {
    _response: main?.["response"]?.id,
    _rev: main?.["response"]?.rev,
    _bus: f["busA"],
    _term: 1,
  });
  const subscriptions = must(
    await admin
      .from("sf_transport")
      .select("id,transport_type")
      .eq("student_id", f["S1"])
      .eq("year_id", f["nextA"])
      .eq("term", 1),
    "confirmed subscription",
  );
  const obligations = must(
    await admin
      .from("sf_obligations")
      .select("amount")
      .eq("student_id", f["S1"])
      .eq("year_id", f["nextA"])
      .eq("term", 1)
      .eq("kind", "transport"),
    "confirmed transport fee",
  );
  check(
    "confirmation uses existing single subscription and configured 250 SAR fee",
    subscriptions.length === 1 &&
      subscriptions[0]?.transport_type === "outbound" &&
      Number(obligations[0]?.amount) === 250,
  );
  main = (await rpc<Row[]>(guardian, "cr_family")).find((r) => r["student_id"] === f["S1"]);
  check(
    "repeated confirmation cannot duplicate a seat or fee",
    !!(
      await owner.rpc("cr_transport_confirm", {
        _response: main?.["response"]?.id,
        _rev: main?.["response"]?.rev,
        _bus: f["busA"],
        _term: 1,
      })
    ).error,
  );
  check(
    "guardian cannot confirm financial subscription",
    !!(
      await guardian.rpc("cr_transport_confirm", {
        _response: main?.["response"]?.id,
        _rev: main?.["response"]?.rev,
        _bus: f["busA"],
        _term: 2,
      })
    ).error,
  );
} else if (process.argv.includes("deadline")) {
  const campaign = await rpc<Row>(pa, "cr_staff", { _school: f["A"] });
  const c = campaign["campaigns"][0];
  must(
    await admin
      .from("cr_campaigns")
      .update({ deadline: new Date(Date.now() - 1000).toISOString() })
      .eq("id", c.id),
    "expire isolated campaign",
  );
  const denied = await guardian.rpc("cr_reply", {
    _campaign: c.id,
    _student: f["S3"],
    _rev: 1,
    _p: { choice: "stay", transport_type: "none" },
  });
  check(
    "server rejects response past Riyadh deadline",
    !!denied.error && denied.error.message.includes("أُغلق استقبال الردود"),
  );
  const read = await rpc<Row[]>(guardian, "cr_family");
  check(
    "expired campaign readback is locked",
    read.filter((r) => r["campaign_id"] === c.id).every((r) => !r["can_reply"]),
  );
  if (process.argv.includes("--restore"))
    await rpc(pa, "cr_campaign_save", {
      _school: f["A"],
      _year: f["nextA"],
      _grades: c.grade_ids,
      _deadline: "2027-05-01T23:59",
      _opened: true,
    });
} else if (process.argv.includes("verify")) {
  const s = await rpc<Row>(pa, "cr_staff", { _school: f["A"] });
  const c = s["campaigns"][0];
  if (!c) throw Error("browser must open the campaign first");
  const roster = await rpc<Row[]>(pa, "cr_roster", { _campaign: c.id });
  check(
    "eligible roster has all four children including nonresponse",
    roster.length === 4 && roster.some((r) => r["student_id"] === f["S4"] && !r["response"]),
  );
  check(
    "three independent child responses saved",
    roster.filter((r) => !!r["response"]).length === 3,
  );
  check(
    "school B cannot read school A campaign",
    !!(await pb.rpc("cr_roster", { _campaign: c.id })).error,
  );
  check(
    "outsider cannot read or manage campaign",
    !!(await outsider.rpc("cr_staff", { _school: f["A"] })).error &&
      !!(
        await outsider.rpc("cr_campaign_save", {
          _school: f["A"],
          _year: f["nextA"],
          _grades: [f["SA"]["g1"]],
          _deadline: "2027-05-01T23:59",
          _opened: true,
        })
      ).error,
  );
  check(
    "guardian cannot manage campaign",
    !!(
      await guardian.rpc("cr_campaign_save", {
        _school: f["A"],
        _year: f["nextA"],
        _grades: [f["SA"]["g1"]],
        _deadline: "2027-05-01T23:59",
        _opened: true,
      })
    ).error,
  );
  check(
    "unlinked child response refused",
    !!(
      await guardian.rpc("cr_reply", {
        _campaign: c.id,
        _student: f["S4"],
        _rev: 0,
        _p: { choice: "stay" },
      })
    ).error,
  );
  const children = await rpc<Row[]>(guardian, "cr_family");
  const transfer = children.find((r) => r["student_id"] === f["S2"])?.["transfer"];
  if (!transfer) throw Error("browser transfer missing");
  const incoming = await rpc<Row>(pb, "ad_transfer_list", {
    _org: f["org"],
    _direction: "incoming",
  });
  check(
    "guardian transfer reuses receiving incoming list",
    incoming["rows"].filter((r: Row) => r["id"] === transfer.id).length === 1,
  );
  check(
    "guardian cannot accept transfer",
    !!(
      await guardian.rpc("ad_transfer_act", {
        _id: transfer.id,
        _rev: 1,
        _action: "accept",
        _p: { section: f["nextSecB"] },
        _key: crypto.randomUUID(),
      })
    ).error,
  );
  check(
    "guardian cannot read another internal transfer",
    !!(await guardian.rpc("ad_transfer_get", { _id: transfer.id })).error,
  );
  check(
    "next-year transfer retains target year",
    (await rpc<Row>(pb, "ad_transfer_get", { _id: transfer.id }))["options"]["year"]["id"] ===
      f["nextB"],
  );
  const subscriptions = must(
    await admin.from("sf_transport").select("id").in("school_id", [f["A"], f["B"]]),
    "subscriptions",
  );
  const obligations = must(
    await admin
      .from("sf_obligations")
      .select("id")
      .in("school_id", [f["A"], f["B"]])
      .eq("kind", "transport"),
    "transport obligations",
  );
  check(
    "pending wishes reserve no seats and create no fees",
    subscriptions.length === 0 && obligations.length === 0,
  );
  check(
    "current enrollment remains unchanged",
    must(
      await admin
        .from("enrollments")
        .select("id")
        .eq("student_id", f["S2"])
        .eq("year_id", f["YA"])
        .eq("status", "active"),
      "old enrollment",
    ).length === 1,
  );
  const pv = await rpc<Row[]>(owner, "cr_promotion", {
    _school: f["A"],
    _year: f["nextA"],
  });
  check(
    "promotion sees saved continuation choices",
    pv.length === 3 && pv.some((r) => r["student_id"] === f["S2"] && r["choice"] === "transfer"),
  );
  for (const table of ["cr_campaigns", "cr_responses", "cr_events"]) {
    const direct = await guardian.from(table).select("id");
    check(`direct ${table} reads denied`, !!direct.error || direct.data?.length === 0);
  }
  const responses = must(
    await admin.from("cr_responses").select("id,rev,student_id").eq("campaign_id", c.id),
    "responses",
  );
  check(
    "one reply per student/year",
    new Set(responses.map((r) => r.student_id)).size === responses.length,
  );
  const r = responses.find((r) => r.student_id === f["S1"]);
  check(
    "confirmation waits for actual new-year placement",
    !!(
      await owner.rpc("cr_transport_confirm", {
        _response: r?.id,
        _rev: r?.rev,
        _bus: f["busA"],
        _term: 1,
      })
    ).error,
  );
  check(
    "all changes retain attributed history",
    must(await admin.from("cr_events").select("actor").eq("campaign_id", c.id), "history").length >=
      4,
  );
}
if (passed || failed) {
  console.log(`RESULT ${passed}/${passed + failed}`);
  if (failed) process.exitCode = 1;
}
