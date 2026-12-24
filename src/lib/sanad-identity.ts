import { ROLE_LABELS, type Role } from "@/lib/roles";

/** Assistant identity comes only from active memberships returned by the caller-bound database client. */
export function sanadIdentity(memberships: readonly { role: string }[]) {
  const roles = [...new Set(memberships.map((row) => row.role))];
  const staff = roles.some((role) => role !== "guardian" && role !== "student") || !roles.length;
  const roleLabel = roles
    .map((role) => ROLE_LABELS[role as Role] ?? "")
    .filter(Boolean)
    .join("، ");
  return { roles, staff, roleLabel: roleLabel || "مستخدم" };
}
