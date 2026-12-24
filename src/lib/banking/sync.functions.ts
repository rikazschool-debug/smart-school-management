import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
export const bankSyncNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        connection_id: z.string().uuid(),
        account_id: z.string().uuid(),
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    if ((await s.serverEnvironment()) !== "test")
      return { job: null, state: "environment_refused" };
    // RLS-bound owner RPC is the authority to enqueue. Only after it succeeds may the privileged worker handle that job.
    const job = await s.userRpc<string>(context.supabase, "bank_sync_request", {
      _conn: data.connection_id,
      _account: data.account_id,
      _from: data.from,
      _to: data.to,
    });
    const worker = await import("./sync.server");
    return worker.runAuthorizedJob(job);
  });
export const bankSyncContinue = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ connection_id: z.string().uuid(), job_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./connections.server");
    const job = await s.userRpc<{ id: string; state: string } | null>(
      context.supabase,
      "bank_sync_job",
      { _conn: data.connection_id, _job: data.job_id },
    );
    if (!job) throw new Error("not allowed");
    if (job.state === "paused" || job.state === "failed")
      await s.userRpc<void>(context.supabase, "bank_sync_resume", {
        _job: job.id,
      });
    const worker = await import("./sync.server");
    return worker.runAuthorizedJob(job.id);
  });
