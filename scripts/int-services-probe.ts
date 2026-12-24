// Read-only provider connection check for «الخدمات المتصلة» on the authorized TEST project. Uses the same saved settings and
// helpers as the app (Maqsam: stored org key → GET /v1/agents; WATI: project settings → one template list page). Never places a
// call or sends a message, never prints a credential. Records each result through the same service-only writers the buttons use.
// Run: NODE_PATH=node_modules bun scripts/int-services-probe.ts
import { orgCreds, probe, LEGACY_ORG } from "../src/lib/maqsam-creds.server";
import { watiProbe } from "../src/lib/integration-services.server";
import { safeError } from "../src/lib/integration-services";
import { supabaseAdmin } from "../src/integrations/supabase/client.server";

if (!(process.env["SUPABASE_URL"] ?? "").includes("czoaudsfbinpkwqsmhrd"))
  throw new Error("test project only");
const org = LEGACY_ORG;
const out: Record<string, unknown> = {};
try {
  const cr = await orgCreds(org);
  if (!cr) throw new Error("لا يوجد ربط محفوظ");
  const agents = await probe(cr.base, cr.auth);
  out["maqsam"] = { ok: true, agents };
  await supabaseAdmin.rpc(
    "_mq_test_result" as never,
    { _org: org, _ok: true, _err: null } as never,
  );
} catch (e) {
  out["maqsam"] = { ok: false, error: safeError(e) };
  await supabaseAdmin.rpc(
    "_mq_test_result" as never,
    { _org: org, _ok: false, _err: safeError(e) } as never,
  );
}
try {
  const n = await watiProbe(process.env);
  out["wati"] = { ok: true, templatesOnFirstPage: n };
  await supabaseAdmin.rpc(
    "_int_check_put" as never,
    {
      _org: org,
      _provider: "wati",
      _ok: true,
      _err: null,
      _user: null,
    } as never,
  );
} catch (e) {
  out["wati"] = { ok: false, error: safeError(e) };
  await supabaseAdmin.rpc(
    "_int_check_put" as never,
    {
      _org: org,
      _provider: "wati",
      _ok: false,
      _err: safeError(e),
      _user: null,
    } as never,
  );
}
console.log(JSON.stringify(out));
