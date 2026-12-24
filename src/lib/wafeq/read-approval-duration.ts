export const READ_APPROVAL_DURATION_VALUES = [
  "1d",
  "7d",
  "30d",
  "90d",
  "180d",
  "365d",
  "until_revoked",
] as const;
export type ReadApprovalDuration = (typeof READ_APPROVAL_DURATION_VALUES)[number];
export const READ_APPROVAL_DURATIONS: ReadonlyArray<{
  value: ReadApprovalDuration;
  label: string;
  hours: number | null;
}> = [
  { value: "1d", label: "يوم واحد", hours: 24 },
  { value: "7d", label: "7 أيام", hours: 168 },
  { value: "30d", label: "30 يومًا", hours: 720 },
  { value: "90d", label: "90 يومًا", hours: 2160 },
  { value: "180d", label: "180 يومًا", hours: 4320 },
  { value: "365d", label: "سنة", hours: 8760 },
  { value: "until_revoked", label: "مستمر حتى الإلغاء", hours: null },
];
export function readApprovalExpiry(
  duration: ReadApprovalDuration,
  now = Date.now(),
): string | null {
  const option = READ_APPROVAL_DURATIONS.find((item) => item.value === duration);
  if (!option) throw new Error("invalid_read_approval_duration");
  return option.hours === null ? null : new Date(now + option.hours * 3_600_000).toISOString();
}
/** Legacy approvals without a duration stay fixed; indefinite access requires both explicit markers. */
export function readApprovalIsCurrent(approval: unknown, now = Date.now()): boolean {
  if (!approval || typeof approval !== "object" || Array.isArray(approval)) return false;
  const value = approval as Record<string, unknown>;
  if (value["duration"] === "until_revoked") return value["expiresAt"] === null;
  const expiresAt = value["expiresAt"];
  return (
    typeof expiresAt === "string" &&
    Number.isFinite(Date.parse(expiresAt)) &&
    Date.parse(expiresAt) > now
  );
}
