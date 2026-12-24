import type { WafeqRow } from "@/lib/wafeq-display";
import { mappingKindOf } from "@/lib/wafeq-setup";
import type { MappingKind } from "@/lib/wafeq-model";

/** Only caller-authorized source catalog rows can start a new mapping draft. */
export function resolveMappingRepair(
  key: string,
  school: string,
  kinds: MappingKind[],
  mappings: WafeqRow[],
  sources: WafeqRow[],
) {
  if (!key || !school) return { state: "unavailable" as const };
  const candidates = mappings.filter(
    (m) =>
      m["key"] === key &&
      m["school_id"] === school &&
      !m["cancelled_at"] &&
      !m["disabled_at"] &&
      kinds.includes(mappingKindOf(m)),
  );
  if (candidates.length > 1) return { state: "ambiguous" as const };
  const mapping = candidates[0];
  if (mapping) return { state: "existing" as const, mapping };
  const source = sources.find(
    (s) => String(s["key"] ?? s["id"]) === key && (!s["school_id"] || s["school_id"] === school),
  );
  return source ? { state: "new" as const, source } : { state: "unavailable" as const };
}

export function repairKind(key: string, kinds: MappingKind[]) {
  const prefix = key.split(".")[0];
  const kind = mappingKindOf({
    key,
    ...(["payment", "expense", "tax", "receivable"].includes(prefix ?? "")
      ? { category: prefix }
      : {}),
  });
  return kinds.includes(kind) ? kind : undefined;
}

export function issueRecordIdentity(item: WafeqRow) {
  return String(item["key"] ?? item["mapping_key"] ?? item["code"] ?? "");
}

export function issueDescription(item: WafeqRow, key: string) {
  return [
    item["scope_label"],
    item["type_label"],
    item["reference"],
    key.startsWith("discount.") ? `مرجع الخصم: ${key.slice(9)}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
