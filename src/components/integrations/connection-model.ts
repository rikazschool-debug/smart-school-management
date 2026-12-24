import type { CatRes } from "./shared";

export type ConnectionPurpose = "read" | "events" | "receive";
export const READY_PROVIDERS = ["maqsam", "wati", "fingerprint"] as const;
export function connectionResources(
  catalog: CatRes[],
  purpose: ConnectionPurpose,
  disabled: Set<string>,
) {
  return catalog.filter(
    (r) =>
      !disabled.has(r.key) &&
      (purpose === "read" ? r.ops.read : purpose === "events" ? r.events?.length : r.ops.create),
  );
}
export function connectionScope(
  resource: CatRes,
  purpose: Exclude<ConnectionPurpose, "events">,
  fields: string[],
) {
  const allowed = resource.fields.filter((f) => purpose === "read" || f.c).map((f) => f.k);
  const chosen = fields.filter((f) => allowed.includes(f));
  return {
    read: purpose === "read",
    create: purpose === "receive",
    update: false,
    cancel: false,
    fields: purpose === "read" ? [...new Set(["id", ...chosen])] : ["id"],
    write_fields:
      purpose === "receive"
        ? [
            ...new Set([
              ...chosen,
              ...resource.fields
                .filter((f) => f.c && (f.r || (f.k === "school_id" && resource.area !== "central")))
                .map((f) => f.k),
            ]),
          ]
        : [],
  };
}
