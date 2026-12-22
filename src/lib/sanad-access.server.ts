import type { SupabaseClient } from "@supabase/supabase-js";
import { sanadIdentity } from "./sanad-identity";

export class SanadAccessError extends Error {
  constructor(public readonly code: "membership_read" | "authority_read" | "scope_denied") {
    super(
      code === "scope_denied"
        ? "لا تملك صلاحية الوصول إلى سند في المجموعة أو الفرع المحدد. اختر نطاقًا مصرحًا لك."
        : "تعذر التحقق من صلاحية سند الآن؛ لم تُنفذ أي عملية.",
    );
  }
}

/** Mirror existing Postgres authority, including platform admins, without creating grants. */
export async function resolveSanadIdentity(
  db: SupabaseClient,
  userId: string,
  orgId: string,
  schoolId: string | null,
) {
  let q = db
    .from("memberships")
    .select("role")
    .eq("user_id", userId)
    .eq("is_active", true)
    .eq("org_id", orgId);
  if (schoolId) q = q.or(`school_id.eq.${schoolId},school_id.is.null`);
  const [memberships, owner] = await Promise.all([q, db.rpc("is_org_owner", { _org: orgId })]);
  if (owner.error) throw new SanadAccessError("authority_read");
  if (owner.data === true) return sanadIdentity([{ role: "org_owner" }]);
  if (memberships.error) throw new SanadAccessError("membership_read");
  if (!memberships.data?.length) throw new SanadAccessError("scope_denied");
  return sanadIdentity(memberships.data);
}
