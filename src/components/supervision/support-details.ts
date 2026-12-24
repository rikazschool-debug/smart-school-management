import type { SvSpec } from "./model";

type Section = SvSpec["sections"][number];
export function isSupportSection(section: Section): boolean {
  return (
    section.fields.some((f) => f.key === "teacher_request") &&
    section.fields.some((f) => f.key === "pre_meeting")
  );
}
export function supportHasData(
  section: Section,
  data: Record<string, unknown>,
  hidePrivate = false,
): boolean {
  return section.fields.some(
    (f) =>
      !(hidePrivate && f.private) &&
      typeof data[f.key] === "string" &&
      String(data[f.key]).trim().length > 0,
  );
}
