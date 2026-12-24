// Worker-side service item: the invoice a worker sends must carry the same owner-approved, per-grade Wafeq item
// the finance preview shows (wf_phase2_service_links), and never an item that Wafeq no longer has.
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { serviceBinding } from "./wafeq-phase2-services";
import type { JsonRow } from "./wafeq/financial";

type Bound = { itemId?: string; description?: string; blockers: string[] };
const row = (v: unknown): JsonRow =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as JsonRow) : {};

/** Pure decision, shared by the worker and its test. `links` are the service links of the source school+year. */
export function decideServiceItem(
  source: JsonRow,
  mappedItem: string,
  enrollment: JsonRow | null,
  links: JsonRow[],
  connection: { organization: unknown; revision: unknown },
  items: JsonRow[],
): Bound {
  const live = items
    .filter((i) => !i["removed_at"] && row(i["payload"])["is_active"] !== false)
    .map((i) => ({
      sku: row(i["payload"])["sku"],
      itemId: i["external_id"],
      state: "verified",
    }));
  // Same dimensions as the finance preview: tuition by the student's stage+grade, transport by the recorded transport type.
  const kind = source["kind"];
  const kindLinks = links.filter((l) => l["kind"] === kind);
  if ((kind === "tuition" || kind === "transport") && kindLinks.length) {
    if (kind === "tuition" && !enrollment) return { blockers: ["service_item_binding_required"] };
    const bound = serviceBinding(
      source,
      enrollment ?? {},
      kindLinks,
      connection.organization,
      connection.revision,
      live,
    );
    if (bound.blocker || !bound.itemId) return { blockers: ["service_item_binding_required"] };
    return {
      itemId: bound.itemId,
      ...(bound.description ? { description: bound.description } : {}),
      blockers: [],
    };
  }
  // No per-grade link for this source: the approved mapping item stays, unless Wafeq no longer has it.
  const known = items.find((i) => i["external_id"] === mappedItem);
  if (mappedItem && known && (known["removed_at"] || row(known["payload"])["is_active"] === false))
    return { blockers: ["service_item_removed"] };
  return { blockers: [] };
}

export async function resolveServiceItem(
  connection: string,
  source: JsonRow,
  mappedItem: string,
): Promise<Bound> {
  try {
    const school = String(source["school_id"] ?? ""),
      year = String(source["year_id"] ?? ""),
      student = String(source["student_id"] ?? "");
    const [conn, links, enrollment] = await Promise.all([
      supabaseAdmin
        .from("wf_connections")
        .select("revision,wafeq_organization_id")
        .eq("id", connection)
        .single(),
      school && year
        ? supabaseAdmin
            .from("wf_phase2_service_links")
            .select("*")
            .eq("connection_id", connection)
            .eq("school_id", school)
            .eq("year_id", year)
        : Promise.resolve({ data: [], error: null }),
      school && year && student
        ? supabaseAdmin
            .from("enrollments")
            .select("sections(grade_id,grades(stage_id))")
            .eq("student_id", student)
            .eq("year_id", year)
            .eq("school_id", school)
            .eq("status", "active")
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (conn.error || links.error || enrollment.error)
      return { blockers: ["service_item_unverified"] };
    const linkRows = (links.data ?? []) as JsonRow[];
    if (source["kind"] === "transport" && school && year && student) {
      const tr = await supabaseAdmin
        .from("sf_transport")
        .select("transport_type")
        .eq("student_id", student)
        .eq("school_id", school)
        .eq("year_id", year)
        .eq("term", Number(source["term"]))
        .eq("active", true)
        .maybeSingle();
      if (tr.error) return { blockers: ["service_item_unverified"] };
      source = { ...source, transport: { type: tr.data?.transport_type } };
    }
    const ids = [
      ...new Set(
        [mappedItem, ...linkRows.map((l) => String(l["wafeq_item_id"] ?? ""))].filter(Boolean),
      ),
    ];
    const items = ids.length
      ? await supabaseAdmin
          .from("wf_reference")
          .select("external_id,payload,removed_at")
          .eq("connection_id", connection)
          .eq("resource", "items")
          .in("external_id", ids)
      : { data: [], error: null };
    if (items.error) return { blockers: ["service_item_unverified"] };
    const section = row((enrollment.data as JsonRow | null)?.["sections"]);
    const placed = section["grade_id"]
      ? {
          grade_id: section["grade_id"],
          stage_id: row(section["grades"])["stage_id"],
        }
      : null;
    return decideServiceItem(
      source,
      mappedItem,
      placed,
      linkRows,
      {
        organization: conn.data.wafeq_organization_id,
        revision: conn.data.revision,
      },
      (items.data ?? []) as JsonRow[],
    );
  } catch {
    return { blockers: ["service_item_unverified"] };
  }
}

/** Applies the decision to an invoice preview payload; other documents pass through untouched. */
export async function applyServiceItem(
  connection: string,
  preview: {
    operation: string;
    source: JsonRow;
    payload: JsonRow;
    blockers: string[];
  },
) {
  if (preview.operation !== "invoice.create" || !Array.isArray(preview.payload["line_items"]))
    return;
  const lines = preview.payload["line_items"] as JsonRow[];
  const bound = await resolveServiceItem(
    connection,
    preview.source,
    String(lines[0]?.["item"] ?? ""),
  );
  preview.blockers.push(...bound.blockers);
  if (bound.itemId)
    preview.payload["line_items"] = lines.map((l) => ({
      ...l,
      item: bound.itemId,
      ...(bound.description
        ? {
            description: `${bound.description}\nالفصل الدراسي ${String(preview.source["term"] ?? "")}`,
          }
        : {}),
    }));
}

/** Last check before a stored invoice request leaves Rikaz: true when a line item is gone from Wafeq or cannot be verified. */
export async function sendsRemovedServiceItem(
  connection: string,
  payload: JsonRow,
): Promise<boolean> {
  const lines = Array.isArray(payload["line_items"]) ? (payload["line_items"] as JsonRow[]) : [];
  const ids = [...new Set(lines.map((l) => String(l["item"] ?? "")).filter(Boolean))];
  if (!ids.length) return false;
  const found = await supabaseAdmin
    .from("wf_reference")
    .select("external_id,removed_at,payload")
    .eq("connection_id", connection)
    .eq("resource", "items")
    .in("external_id", ids);
  if (found.error) return true;
  return (found.data as JsonRow[]).some(
    (i) => !!i["removed_at"] || row(i["payload"])["is_active"] === false,
  );
}
