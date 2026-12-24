import "./lib/user-pool.ts";
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { runSanadTool } from "../src/lib/sanad-tools.server";
import { isConnectionTestBackend } from "../src/lib/connection-test-policy";
if (!isConnectionTestBackend(process.env["SUPABASE_URL"])) throw Error("Test backend only");
const f = JSON.parse(readFileSync("/tmp/browser/sanad-services/fixture.json", "utf8")) as {
  org: string;
  school: string;
  year: string;
  caseId: string;
  assign: Record<string, unknown>;
  owner: { id: string; email: string; password: string };
  counselor: { id: string; email: string; password: string };
};
const url = process.env["SUPABASE_URL"]!,
  key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
const client = () =>
  createClient(url, key, {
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
const owner = client(),
  counselor = client(),
  anon = client();
const must = <T>(r: { data: T; error: { message: string } | null }): T => {
  if (r.error) throw Error(r.error.message);
  return r.data;
};
must(await owner.auth.signInWithPassword(f.owner));
must(await counselor.auth.signInWithPassword(f.counselor));
const ctx = {
  orgId: f.org,
  schoolId: f.school,
  yearId: f.year,
  userId: f.owner.id,
  roleLabel: "مدير النظام",
};
let count = 0;
const check = (label: string, ok: boolean) => {
  if (!ok) throw Error(label);
  count++;
  console.log("PASS", label);
};
const declined = async (label: string, fn: () => Promise<unknown>) => {
  let refused = false;
  try {
    await fn();
  } catch {
    refused = true;
  }
  check(label, refused);
};
check(
  "anonymous preview refused",
  !!(
    await anon.rpc("sanad_academic_prepare", {
      _school: f.school,
      _year: f.year,
      _kind: "substitute_assign",
      _p: f.assign,
    })
  ).error,
);
const active = must(
  await owner
    .from("substitutions")
    .select("id")
    .eq("school_id", f.school)
    .eq("status", "active")
    .single(),
);
const cancel = await runSanadTool(
  owner,
  "prepare_substitute_cancel",
  { substitutionId: active.id, reason: "إنهاء اختبار الواجهة" },
  ctx,
);
if (!cancel.action?.actionId) throw Error("cancel preview missing");
check(
  "another actor cannot execute owner's confirmed action",
  !!(
    await counselor.rpc("sanad_academic_execute", {
      _action: cancel.action.actionId,
    })
  ).error,
);
check(
  "original actor can still execute after foreign attempt",
  (
    must(
      await owner.rpc("sanad_academic_execute", {
        _action: cancel.action.actionId,
      }),
    ) as {
      status: string;
    }
  ).status === "succeeded",
);
check(
  "cancellation replay does not duplicate",
  (
    must(
      await owner.rpc("sanad_academic_execute", {
        _action: cancel.action.actionId,
      }),
    ) as {
      replayed: boolean;
    }
  ).replayed === true,
);
const future = must(
  await owner
    .from("academic_years")
    .insert({
      school_id: f.school,
      name: "2027/2028",
      start_date: "2027-08-01",
      end_date: "2028-07-31",
      is_current: false,
    })
    .select("id")
    .single(),
);
await declined("future-year selected context cannot read old case", () =>
  runSanadTool(owner, "guidance_record", { id: f.caseId }, { ...ctx, yearId: future.id }),
);
await declined("future-year context cannot assign current period", () =>
  runSanadTool(owner, "prepare_substitute_assign", f.assign, {
    ...ctx,
    yearId: future.id,
  }),
);
const preview = await runSanadTool(owner, "prepare_substitute_assign", f.assign, ctx);
if (!preview.action?.actionId) throw Error("assign preview missing");
must(
  await owner.rpc("record_absence", {
    _teacher: f.assign["teacherId"],
    _date: must(await owner.rpc("school_today", {})),
    _note: "غياب طرأ بعد المعاينة",
  }),
);
const result = must(
  await owner.rpc("sanad_academic_execute", {
    _action: preview.action.actionId,
  }),
) as { status: string; code: string };
check(
  "new absence after preview invalidates substitute action",
  result.status === "failed" && result.code === "preview_stale",
);
check(
  "invalidated preview creates no active substitute",
  must(
    await owner.from("substitutions").select("id").eq("school_id", f.school).eq("status", "active"),
  ).length === 0,
);
check(
  "base timetable still has its original teacher",
  must(
    await owner.from("timetable_slots").select("teacher_id").eq("id", f.assign["slotId"]).single(),
  ).teacher_id !== f.assign["teacherId"],
);
console.log(`SERVICES_BOUNDARIES ${count}/${count}`);
