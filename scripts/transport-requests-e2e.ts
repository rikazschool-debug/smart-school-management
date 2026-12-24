import "./lib/user-pool.ts";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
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
  key = env["VITE_SUPABASE_PUBLISHABLE_KEY"];
if (!url?.includes("czoaudsfbinpkwqsmhrd") || !key) throw Error("test only");
const f = JSON.parse(readFileSync("/tmp/browser/internal-transfer/fixture.json", "utf8"));
const login = async (role: string) => {
  const c = createClient(url, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init = {}) => {
        const h = new Headers(init.headers);
        if (h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
  const r = await c.auth.signInWithPassword({
    email: f.creds[role],
    password: f.pw,
  });
  if (r.error) throw r.error;
  return c;
};
const owner = await login("owner"),
  g = await login("guardian"),
  pb = await login("pb");
const rpc = async (c: SupabaseClient, n: string, p: Record<string, unknown> = {}) => {
  const r = await c.rpc(n, p);
  if (r.error) throw r.error;
  return r.data;
};
let count = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) throw Error(name);
  console.log("PASS", name);
  count++;
};
if (process.argv.includes("seed")) {
  await rpc(owner, "cr_campaign_save", {
    _school: f.A,
    _year: f.nextA,
    _grades: [f.SA.g1],
    _deadline: "2027-05-01T23:59",
    _opened: true,
  });
  console.log("SEED ready");
} else if (process.argv.includes("place")) {
  await rpc(owner, "school_year_approve", { _school: f.A, _year: f.nextA });
  await rpc(owner, "student_place", { _student: f.S1, _section: f.nextSecA });
  console.log("PLACEMENT ready");
} else {
  const rows = await rpc(owner, "cr_transport_requests", { _org: f.org });
  const main = rows.find((r: Record<string, unknown>) => r["student_id"] === f.S1);
  check("saved request contains year duration", main?.transport_details.duration === "year");
  check(
    "saved request contains actual address and building",
    main?.transport_details.district === "حي الاختبار" &&
      main.transport_details.building === "مبنى 12، شقة 3",
  );
  check(
    "guardian cannot approve",
    !!(
      await g.rpc("cr_transport_act", {
        _response: main.id,
        _rev: main.rev,
        _action: "approve",
        _bus: f.busA,
      })
    ).error,
  );
  check(
    "other school cannot act",
    !!(
      await pb.rpc("cr_transport_act", {
        _response: main.id,
        _rev: main.rev,
        _action: "reject",
        _note: "خارج نطاق المدرسة",
      })
    ).error,
  );
  check(
    "other school transport pool hides school A",
    (await rpc(pb, "cr_transport_requests", { _org: f.org })).length === 0,
  );
  if (process.argv.includes("final")) {
    const w = await rpc(owner, "cr_transport_workspace", { _org: f.org });
    const placed = w.students.filter((r: Record<string, unknown>) => r["student_id"] === f.S1);
    check(
      "full year places exactly two semester subscriptions",
      placed.length === 2 &&
        placed.some((r: Record<string, unknown>) => r["term"] === 1) &&
        placed.some((r: Record<string, unknown>) => r["term"] === 2),
    );
    check(
      "both semesters use selected bus",
      placed.every((r: Record<string, unknown>) => r["bus_id"] === f.busA),
    );
    check(
      "repeat approval cannot duplicate placement",
      !!(
        await owner.rpc("cr_transport_act", {
          _response: main.id,
          _rev: main.rev,
          _action: "approve",
          _bus: f.busA,
        })
      ).error,
    );
    check(
      "rejected child never occupies a seat",
      !w.students.some((r: Record<string, unknown>) => r["student_id"] === f.S2),
    );
    check(
      "rejected request keeps rejection note",
      rows.some(
        (r: Record<string, unknown>) =>
          r["student_id"] === f.S2 &&
          r["transport_decision"] === "rejected" &&
          r["transport_note"] === "الطلب لا يناسب المسار",
      ),
    );
    const rejected = rows.find((r: Record<string, unknown>) => r["student_id"] === f.S2);
    check(
      "legacy confirmation cannot bypass rejection",
      !!(
        await owner.rpc("cr_transport_confirm", {
          _response: rejected.id,
          _rev: rejected.rev,
          _bus: f.busA,
          _term: 2,
        })
      ).error,
    );
  } else {
    check(
      "approval before enrollment refuses atomically",
      !!(
        await owner.rpc("cr_transport_act", {
          _response: main.id,
          _rev: main.rev,
          _action: "approve",
          _bus: f.busA,
        })
      ).error,
    );
    const w = await rpc(owner, "cr_transport_workspace", { _org: f.org });
    check("pending requests create no allocated students", w.students.length === 0);
    check(
      "reject requires reason",
      !!(
        await owner.rpc("cr_transport_act", {
          _response: main.id,
          _rev: main.rev,
          _action: "reject",
          _note: "",
        })
      ).error,
    );
    const family = await rpc(g, "cr_family");
    const c = family.find((r: Record<string, unknown>) => r["student_id"] === f.S1);
    check(
      "missing address refused",
      !!(
        await g.rpc("cr_reply_transport", {
          _campaign: c.campaign_id,
          _student: f.S1,
          _rev: main.rev,
          _p: {
            choice: "stay",
            transport_type: "outbound",
            outbound_point: "A",
          },
          _details: { duration: "year", route: "مسار" },
        })
      ).error,
    );
  }
  console.log("RESULT", count);
}
