import { supabase } from "@/integrations/supabase/client";

type NullableContextRpc = (
  name: "set_active_context",
  args: { _role: string; _school: string | null },
) => PromiseLike<{ data: undefined | null; error: { message: string } | null }>;

/**
 * PostgreSQL accepts NULL for the central capacity. Generated RPC argument types
 * omit parameter nullability; keep that correction at this one SDK boundary.
 * The same session-bound client and SQL authorization remain authoritative.
 */
export function setActiveContext(role: string, school: string | null) {
  const client = supabase as unknown as { rpc: NullableContextRpc };
  return client.rpc("set_active_context", { _role: role, _school: school });
}
