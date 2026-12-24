import { p2Row, p2Rows, phase2Term, type P2Row } from "../wafeq-phase2";

/** Document and line definitions are separate scopes; never coerce a full year into NUMBER. */
export function invoiceAcademicFields(
  payload: P2Row,
  fields: P2Row[],
  year: string,
  term: number,
  enabledTerms: number[],
) {
  const blockers: string[] = [],
    deferredFields: string[] = [];
  const document = { ...p2Row(payload["custom_fields"]) },
    lineValues: P2Row = {};
  const labels = ["الأول", "الثاني", "الثالث"];
  const calendarOK = enabledTerms.includes(term) && [1, 2, 3].includes(term);
  if (!year.trim()) blockers.push("يلزم اسم العام الدراسي من الاستحقاق الأصلي");
  if (!calendarOK) blockers.push("يلزم حقل الفصل الدراسي وخيار مطابق لتقويم العام");
  for (const [label, english, value] of [
    ["العام الدراسي", "Academic year", year.trim()],
    ["الفصل الدراسي", "Academic term", labels[term - 1] ?? ""],
  ] as const) {
    const related = fields.filter(
      (f) =>
        (f["name_ar"] === label || f["name"] === label || f["name"] === english) &&
        Array.isArray(f["apply_to"]) &&
        f["apply_to"].includes("SALES"),
    );
    if (!related.length) {
      deferredFields.push(label);
      continue;
    }
    for (const line of [false, true]) {
      const candidates = related.filter((f) => (f["is_line_item_field"] === true) === line);
      if (!candidates.length) continue;
      const field = candidates[0],
        id = field?.["id"];
      if (
        candidates.length !== 1 ||
        !field ||
        field["is_active"] === false ||
        typeof id !== "string" ||
        !/^cf_[A-Za-z0-9_]+$/.test(id)
      ) {
        blockers.push(`تعريف حقل ${label} مكرر أو غير متوافق`);
        continue;
      }
      const type = p2Row(field["config"])["field_type"];
      const target = line ? lineValues : document;
      if (label === "الفصل الدراسي" && !calendarOK) continue;
      if (type === "TEXT" && value) target[id] = value;
      else if (label === "الفصل الدراسي" && type === "SELECT") {
        const selected = phase2Term({ ...field, is_line_item_field: false }, term, enabledTerms);
        if (selected) Object.assign(target, selected);
        else blockers.push("يلزم حقل الفصل الدراسي وخيار مطابق لتقويم العام");
      } else blockers.push(`تعريف حقل ${label} مكرر أو غير متوافق`);
    }
  }
  payload["custom_fields"] = document;
  if (Object.keys(lineValues).length)
    payload["line_items"] = p2Rows(payload["line_items"]).map((l) => ({
      ...l,
      custom_fields: { ...p2Row(l["custom_fields"]), ...lineValues },
    }));
  return { blockers: [...new Set(blockers)], deferredFields };
}
