import { phase2Read } from "./wafeq-phase2.server";
import { issuedRepairFields } from "./wafeq/issued-repair";
import type { JsonRow } from "./wafeq/financial";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { phase2CalendarTerms } from "./wafeq-phase2";
import { invoiceAcademicFields } from "./wafeq/invoice-academic-fields";

/** Standard source invoices must use actual SALES IDs, just like the finance preview. */
export async function applyInvoiceGuardianFields(
  actor: string,
  org: string,
  connection: string,
  preview: {
    operation: string;
    source: JsonRow;
    payload: JsonRow;
    blockers: string[];
  },
) {
  const current = preview.payload["custom_fields"] as JsonRow | undefined;
  if (
    preview.operation !== "invoice.create" ||
    (!preview.source["year_id"] &&
      (!current || !("اسم ولي الأمر" in current || "رقم هوية ولي الأمر" in current)))
  )
    return;
  try {
    const definitions = await phase2Read(
      actor,
      org,
      connection,
      "custom-fields",
      "customers",
      {},
      undefined,
      { student: String(preview.source["student_id"]), action: "preview" },
    );
    if (current && ("اسم ولي الأمر" in current || "رقم هوية ولي الأمر" in current)) {
      const guardian = Object.fromEntries(
        Object.entries(current).filter(
          ([k]) => k === "اسم ولي الأمر" || k === "رقم هوية ولي الأمر",
        ),
      );
      const { values } = issuedRepairFields(definitions, {
        custom_fields: guardian,
      });
      preview.payload["custom_fields"] = {
        ...Object.fromEntries(
          Object.entries(current).filter(
            ([k]) => k !== "اسم ولي الأمر" && k !== "رقم هوية ولي الأمر",
          ),
        ),
        ...values,
      };
    }
    if (preview.source["year_id"]) {
      const [year, terms] = await Promise.all([
        supabaseAdmin
          .from("academic_years")
          .select("name")
          .eq("id", String(preview.source["year_id"]))
          .eq("school_id", String(preview.source["school_id"]))
          .single(),
        supabaseAdmin
          .from("terms")
          .select("id,available")
          .eq("year_id", String(preview.source["year_id"]))
          .eq("school_id", String(preview.source["school_id"]))
          .order("start_date")
          .order("name"),
      ]);
      if (year.error || terms.error || !year.data || !terms.data)
        preview.blockers.push("invoice_academic_source_unverified");
      else
        preview.blockers.push(
          ...invoiceAcademicFields(
            preview.payload,
            definitions,
            year.data.name,
            Number(preview.source["term"]),
            phase2CalendarTerms(terms.data),
          ).blockers,
        );
    }
  } catch {
    preview.blockers.push("guardian_sales_fields_unverified");
  }
}
