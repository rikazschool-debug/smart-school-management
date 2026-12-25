import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isConnectionTestBackend } from "./connection-test-policy";
import type { Phase1ReferencePage, Phase1Summary } from "./wafeq-phase1";

const scope = z.object({
  orgId: z.string().uuid(),
  connectionId: z.string().uuid(),
});
export const getWafeqSetupReference = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      resource: z.enum([
        "organizations",
        "branches",
        "customers",
        "suppliers",
        "items",
        "payment_accounts",
        "accounts",
        "tax_rates",
        "financial_settings",
      ]),
      q: z.string().max(120).default(""),
      offset: z.number().int().min(0).max(1000000).default(0),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      await requireLocalBranchAccess(context.userId, data.orgId, data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "_wf_phase1_reference" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _resource: data.resource,
        _q: data.q,
        _offset: data.offset,
      } as never,
    );
    if (result.error) throw new Error("setup_reference_refused");
    return result.data as unknown as Phase1ReferencePage;
  });
export const getWafeqSetupSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      throw new Error("test_environment_only");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "_wf_phase1_summary" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
      } as never,
    );
    if (result.error) throw new Error("setup_summary_refused");
    return result.data as unknown as Phase1Summary;
  });
export const saveWafeqSetupBranch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      id: z.string().uuid().nullable(),
      schoolId: z.string().uuid(),
      branchId: z.string().min(1).max(200),
      approved: z.boolean(),
      organization: z.string().min(1).max(200),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!isConnectionTestBackend(process.env["SUPABASE_URL"]))
      await requireLocalBranchAccess(context.userId, data.orgId, data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const result = await supabaseAdmin.rpc(
      "_wf_phase1_branch_save" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _id: data.id,
        _school: data.schoolId,
        _branch: data.branchId,
        _approved: data.approved,
        _organization: data.organization,
      } as never,
    );
    if (result.error)
      throw new Error("تعذر حفظ الربط؛ تحقق من المنشأة والفرع الحالي وأعد تحميل البيانات.");
    return { id: String(result.data) };
  });
async function requireLocalBranchAccess(actor: string, org: string, id: string) {
  const { liveReadRuntime } = await import("./wafeq.server");
  if (!liveReadRuntime()) throw new Error("test_environment_only");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const owner = await supabaseAdmin.rpc("_wf_owner", { _org: org, _actor: actor });
  if (owner.error || owner.data !== true) throw new Error("branch_access_refused");
  const result = await supabaseAdmin
    .from("wf_connections")
    .select("id")
    .eq("org_id", org)
    .eq("id", id)
    .eq("environment", "live")
    .eq("status", "connected")
    .eq("last_test_ok", true)
    .maybeSingle();
  if (result.error || !result.data) throw new Error("live_connection_required");
}
