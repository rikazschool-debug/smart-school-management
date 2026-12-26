import { useSession } from "@/lib/session";

/** Keep existing query prefixes for live invalidation, never reuse data after a context switch. */
export function useWaScope() {
  const { user, active } = useSession();
  return {
    userId: user.id,
    orgId: active?.orgId ?? null,
    schoolId: active?.schoolId ?? null,
    role: active?.role ?? null,
    context: active?.key ?? null,
  };
}
