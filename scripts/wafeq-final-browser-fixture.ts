import "./lib/user-pool";
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { assertTestUrl } from "./lib/cleanup-policy";
const url = process.env["SUPABASE_URL"];
assertTestUrl(url);
const admin = createClient(url!, process.env["SUPABASE_SERVICE_ROLE_KEY"]!, {
  auth: { persistSession: false },
});
const f = JSON.parse(readFileSync("/tmp/browser/wafeq-v4-v2/fixture.json", "utf8"));
const must = async <T>(p: PromiseLike<{ data: T; error: unknown }>) => {
  const r = await p;
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
};
const connection = (await must(
  admin.rpc("_wf_connection_save", {
    _actor: f.owner,
    _org: f.org,
    _id: null,
    _p: {
      name: "رحلة المتصفح الاصطناعية",
      environment: "demo",
      auth_method: "api_key",
    },
    _api_key: "synthetic_browser",
  }),
)) as string;
const organization = `synthetic-browser-${crypto.randomUUID()}`;
await must(
  admin.rpc("_wf_record_test", {
    _actor: f.owner,
    _connection: connection,
    _revision: 1,
    _ok: true,
    _state: "connected",
    _error: null,
    _organization: { id: organization, name: "Synthetic Browser" },
  }),
);
await must(
  admin.rpc("_wf_read_approve", {
    _actor: f.owner,
    _org: f.org,
    _connection: connection,
    _revision: 1,
    _organization: organization,
    _resources: [
      "organizations",
      "organization",
      "accounts",
      "branches",
      "customers",
      "invoices",
      "webhooks",
    ],
    _expires_at: new Date(Date.now() + 3600000).toISOString(),
    _origin: "https://rikaz.test",
  }),
);
await must(
  admin.from("wf_school_links").insert({
    school_id: f.schools[0],
    connection_id: connection,
    approved: true,
    created_by: f.owner,
  }),
);
await must(
  admin.from("wf_mappings").insert(
    [
      { key: "D02", value: { customer_type: "student" } },
      { key: "D04", value: { currency: "SAR" } },
      { key: "D18", value: { period_open: true } },
    ].map((m) => ({
      ...m,
      connection_id: connection,
      category: "policy",
      approved: true,
      created_by: f.owner,
    })),
  ),
);
const student = await must(
  admin
    .from("students")
    .insert({
      school_id: f.schools[0],
      full_name: "طالب رحلة المتصفح الاصطناعي",
      status: "active",
    })
    .select("id")
    .single(),
);
mkdirSync("/tmp/browser/wafeq-final-complete", { recursive: true });
writeFileSync(
  "/tmp/browser/wafeq-final-complete/fixture.json",
  JSON.stringify({ ...f, connection, student: student.id }),
);
console.log("Isolated browser fixture ready");
