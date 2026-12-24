import { WAFEQ_PHASE2_ITEMS } from "./wafeq-phase2-map";
export type P2Row = Record<string, unknown>;
export const p2Rows = (value: unknown): P2Row[] =>
  Array.isArray(value)
    ? (value.filter((v) => v && typeof v === "object" && !Array.isArray(v)) as P2Row[])
    : [];
export const p2Row = (value: unknown): P2Row =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as P2Row) : {};
export const STUDENT_REQUIRED = {
  student_number: "رقم الطالب",
  name: "اسم الطالب الكامل",
  national_id: "هوية الطالب أو إقامته",
  address: "العنوان",
  guardian_name: "اسم ولي الأمر",
  guardian_national_id: "هوية ولي الأمر",
  phone: "رقم الجوال",
} as const;
export type Phase2FieldSpec = {
  key: string;
  label: string;
  name: string;
  applyTo: "CONTACTS" | "SALES";
};
export const PHASE2_CONTACT_FIELD_SPECS = [
  {
    key: "student_number",
    label: "رقم الطالب",
    name: "Student number",
    applyTo: "CONTACTS",
  },
  {
    key: "rikaz_number",
    label: "رقم ركاز",
    name: "Rikaz number",
    applyTo: "CONTACTS",
  },
  {
    key: "guardian_name",
    label: "اسم ولي الأمر",
    name: "Guardian name",
    applyTo: "CONTACTS",
  },
  {
    key: "guardian_national_id",
    label: "رقم هوية ولي الأمر",
    name: "Guardian national ID",
    applyTo: "CONTACTS",
  },
  {
    key: "school",
    label: "المدرسة والفرع",
    name: "School and branch",
    applyTo: "CONTACTS",
  },
  {
    key: "academic_year",
    label: "العام الدراسي",
    name: "Academic year",
    applyTo: "CONTACTS",
  },
  {
    key: "stage",
    label: "المرحلة",
    name: "Academic stage",
    applyTo: "CONTACTS",
  },
  { key: "grade", label: "الصف", name: "Academic grade", applyTo: "CONTACTS" },
  {
    key: "section",
    label: "الشعبة",
    name: "Academic section",
    applyTo: "CONTACTS",
  },
  {
    key: "guardian_relationship",
    label: "صلة ولي الأمر",
    name: "Guardian relationship",
    applyTo: "CONTACTS",
  },
  {
    key: "birth_date",
    label: "تاريخ الميلاد",
    name: "Birth date",
    applyTo: "CONTACTS",
  },
  { key: "gender", label: "الجنس", name: "Gender", applyTo: "CONTACTS" },
] as const satisfies readonly Phase2FieldSpec[];
export const PHASE2_ACADEMIC_YEAR_FIELD = {
  key: "academic_year",
  label: "العام الدراسي",
  name: "Academic year",
  applyTo: "SALES",
} as const satisfies Phase2FieldSpec;
export function phase2TextField(fields: P2Row[], spec: Phase2FieldSpec) {
  const candidates = fields.filter(
    (f) =>
      (f["name_ar"] === spec.label || f["name"] === spec.label || f["name"] === spec.name) &&
      f["is_active"] !== false &&
      !f["is_line_item_field"] &&
      Array.isArray(f["apply_to"]) &&
      f["apply_to"].includes(spec.applyTo),
  );
  const field = candidates.length === 1 ? candidates[0] : undefined;
  return field &&
    /^cf_[A-Za-z0-9_]+$/.test(String(field["id"])) &&
    p2Row(field["config"])["field_type"] === "TEXT"
    ? field
    : undefined;
}
export function phase2ContactFieldMap(fields: P2Row[]) {
  return Object.fromEntries(
    PHASE2_CONTACT_FIELD_SPECS.flatMap((spec) => {
      const field = phase2TextField(fields, spec);
      return field ? [[spec.key, String(field["id"])]] : [];
    }),
  ) as Record<string, string>;
}
export function phase2ContactFieldsReady(fields: P2Row[]) {
  return PHASE2_CONTACT_FIELD_SPECS.every((spec) => !!phase2TextField(fields, spec));
}
export function phase2AcademicYearField(fields: P2Row[]) {
  return phase2TextField(fields, PHASE2_ACADEMIC_YEAR_FIELD);
}
// The official invoice create contract has no address field or general address prerequisite.
// Keep the stored optional address visible, but never let its absence block a contact or invoice.
export function studentMissing(s: P2Row) {
  return Object.entries(STUDENT_REQUIRED)
    .filter(
      ([key]) =>
        key !== "address" &&
        (typeof s[key] !== "string" || !String(s[key]).trim() || /[{}]/.test(String(s[key]))),
    )
    .map(([, label]) => label);
}
export function studentContactMissing(s: P2Row) {
  return studentMissing(s);
}
export function studentNumberField(fields: P2Row[]) {
  const spec = PHASE2_CONTACT_FIELD_SPECS.find((item) => item.key === "student_number");
  return spec ? phase2TextField(fields, spec) : undefined;
}
export function contactIdentity(c: P2Row) {
  return p2Rows(c["company_identification"])
    .filter((i) => ["NAT", "IQA"].includes(String(i["type"])))
    .map((i) => i["value"]);
}
export function studentReferenceEvidence(student: P2Row, reference: P2Row) {
  const number = reference["student_number"],
    canonical = student["csmart_no"];
  const conflict = !!number && number !== canonical;
  return {
    student_number: conflict ? "" : (number ?? ""),
    address: reference["address"] ?? "",
    numberSource: conflict
      ? "تعارض بين رقم C-Smart والمرجع المحفوظ؛ لا تغيير تلقائي"
      : number
        ? "رقم C-Smart المعتمد محفوظ نصيًا كمرجع ثابت على مستوى المجموعة"
        : "رقم C-Smart غير محفوظ كمرجع متحقق؛ لا يُنشأ رقم بديل",
    referenceConflict: conflict,
    csmartAvailable: !!canonical,
    addressSource: reference["address"]
      ? "عنوان محفوظ صراحة في مرجع الربط"
      : "يلزم استكمال عنوان المرجع المحاسبي؛ عنوان النقل لا يُفترض أنه عنوان الطالب",
  };
}
export type StudentMatch = {
  state: "linked" | "ready" | "missing" | "conflict" | "review" | "incomplete";
  reason: string;
  contactId?: string;
};
export function matchStudent(
  s: P2Row,
  contacts: P2Row[],
  complete: boolean,
  field?: P2Row,
  previous?: string,
): StudentMatch {
  if (!complete)
    return {
      state: "review",
      reason: "تعذر اكتمال القراءة؛ لا تعني النتيجة عدم وجود العميل",
    };
  if (studentContactMissing(s).length)
    return {
      state: "incomplete",
      reason: `بانتظار استكمال البيانات: ${studentContactMissing(s).join("، ")}`,
    };
  if (!field) return { state: "review", reason: "يلزم تهيئة حقل رقم الطالب في وافق" };
  const number = s["student_number"];
  const customMatches = contacts.filter(
    (c) => p2Row(c["custom_fields"])[String(field["id"])] === number,
  );
  if (
    customMatches.length > 1 ||
    customMatches.some(
      (c) =>
        ["external_id", "code"].some((k) => !!c[k] && c[k] !== number) ||
        !contactIdentity(c).includes(s["national_id"]),
    )
  )
    return {
      state: "conflict",
      reason:
        "حقل رقم الطالب مستخدم بهوية أو معرّف فوترة أو مرجع خارجي مختلف أو لدى أكثر من جهة؛ لا إنشاء أو استبدال تلقائي",
    };
  const exact = contacts.filter((c) => c["external_id"] === number || c["code"] === number);
  if (exact.length > 1)
    return {
      state: "conflict",
      reason: "تعدد جهات الاتصال المطابقة لرقم الطالب أو معرّف الفوترة",
    };
  if (exact.length === 1) {
    const c = exact[0]!;
    if (
      contacts.some(
        (other) => other["id"] !== c["id"] && contactIdentity(other).includes(s["national_id"]),
      )
    )
      return {
        state: "conflict",
        reason: "هوية الطالب موجودة في أكثر من جهة؛ يلزم مراجعة دون دمج تلقائي",
      };
    if (
      c["is_customer"] !== true ||
      !contactIdentity(c).includes(s["national_id"]) ||
      (previous && previous !== c["id"]) ||
      ["external_id", "code"].some((k) => !!c[k] && c[k] !== number)
    )
      return {
        state: "conflict",
        reason: "تعارض الهوية أو معرّف الفوترة أو المرجع الخارجي أو الربط السابق",
      };
    const custom = p2Row(c["custom_fields"])[String(field["id"])];
    if (custom !== number && custom != null && custom !== "")
      return {
        state: "conflict",
        reason: "حقل رقم الطالب يحمل مرجعًا مختلفًا؛ لا يُستبدل",
      };
    if (custom !== number || c["external_id"] !== number || c["code"] !== number)
      return {
        state: "review",
        reason:
          "الهوية والمراجع الموجودة مطابقة؛ يلزم استكمال معرّف الفوترة والمرجع الخارجي وحقل رقم الطالب بتأكيد صريح",
      };
    return {
      state: previous ? "linked" : "ready",
      reason: "تطابق نصي تام للرقم والهوية ومعرّف الفوترة والحقل المخصص",
      contactId: String(c["id"]),
    };
  }
  if (previous) return { state: "review", reason: "فقدان ربط سابق؛ لا يُنشأ عميل بديل" };
  const old = contacts.filter((c) => contactIdentity(c).includes(s["national_id"]));
  if (
    old.length > 1 ||
    old.some((c) => ["external_id", "code"].some((k) => !!c[k] && c[k] !== number))
  )
    return {
      state: "conflict",
      reason: "تعارض معرّف عميل قديم أو تعدد نتائج الهوية",
    };
  if (old.length)
    return {
      state: "review",
      reason: "عميل قديم مطابق بالهوية؛ يحتاج استكمال معرّف الفوترة والمرجعين بتصريح مستقل",
    };
  return {
    state: "missing",
    reason: "غير موجود بعد اكتمال البحث؛ الإنشاء التجريبي يتطلب تأكيد مدير النظام",
  };
}
export function studentContactPayload(
  s: P2Row,
  field: P2Row,
  fields: P2Row[] = [field],
  current: P2Row = {},
): P2Row {
  if (studentContactMissing(s).length || !studentNumberField([field]))
    throw new Error("student_contact_not_ready");
  const ids = phase2ContactFieldMap(fields);
  if (ids["student_number"] !== String(field["id"])) throw new Error("student_contact_not_ready");
  const values: Record<string, unknown> = {
    student_number: s["student_number"],
    rikaz_number: s["rikaz_number"] ?? s["student_no"] ?? "",
    guardian_name: s["guardian_name"],
    guardian_national_id: s["guardian_national_id"],
    school: s["school"] ?? "",
    academic_year: s["academic_year"] ?? s["year"] ?? "",
    stage: s["stage"] ?? "",
    grade: s["grade"] ?? "",
    section: s["section"] ?? "",
    guardian_relationship: s["guardian_relationship"] ?? "",
    birth_date: s["birth_date"] ?? "",
    gender: s["gender"] ?? "",
  };
  const customFields = { ...p2Row(current["custom_fields"]) };
  for (const spec of PHASE2_CONTACT_FIELD_SPECS) {
    const id = ids[spec.key];
    if (!id) continue;
    const value = values[spec.key];
    customFields[id] = typeof value === "string" || typeof value === "number" ? String(value) : "";
  }
  const email = typeof s["guardian_email"] === "string" ? s["guardian_email"].trim() : "";
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("guardian_email_invalid");
  const identity = [
    {
      type: String(s["national_id"]).startsWith("1") ? "NAT" : "IQA",
      value: s["national_id"],
    },
  ];
  const otherIdentities = p2Rows(current["company_identification"]).filter(
    (item) => !["NAT", "IQA"].includes(String(item["type"])),
  );
  return {
    name: s["name"],
    code: s["student_number"],
    external_id: s["student_number"],
    is_customer: true,
    party_type: "individual",
    ...(typeof s["address"] === "string" && s["address"].trim() ? { address: s["address"] } : {}),
    phone: s["phone"],
    ...(email ? { email } : {}),
    company_identification: [...otherIdentities, ...identity],
    custom_fields: customFields,
  };
}
export function contactPayloadMatches(contact: P2Row, payload: P2Row) {
  for (const key of [
    "name",
    "code",
    "external_id",
    "is_customer",
    "party_type",
    "phone",
    "email",
    "address",
  ]) {
    if (Object.hasOwn(payload, key) && contact[key] !== payload[key]) return false;
  }
  const expectedIdentity = p2Rows(payload["company_identification"]).filter((item) =>
    ["NAT", "IQA"].includes(String(item["type"])),
  );
  if (expectedIdentity.some((item) => !contactIdentity(contact).includes(item["value"])))
    return false;
  const currentCustom = p2Row(contact["custom_fields"]),
    expectedCustom = p2Row(payload["custom_fields"]);
  return Object.entries(expectedCustom).every(([key, value]) => currentCustom[key] === value);
}
export function supplierContactPayload(name: string): P2Row {
  if (!name.trim()) throw new Error("supplier_name_required");
  return { name: name.trim(), is_supplier: true };
}
export function verifyPhase2Items(items: P2Row[]) {
  return WAFEQ_PHASE2_ITEMS.map((m) => {
    const exact = items.filter(
      (i) => i["id"] === m.wafeq_item_id && i["sku"] === m.sku && i["is_active"] !== false,
    );
    const sameSku = items.filter((i) => i["sku"] === m.sku && i["is_active"] !== false);
    const state =
      exact.length === 1 && sameSku.length === 1
        ? "verified"
        : sameSku.length
          ? "conflict"
          : "missing";
    return {
      ...m,
      state,
      itemId: state === "verified" ? m.wafeq_item_id : null,
    };
  });
}
export function phase2Term(field: P2Row | undefined, term: number, enabledTerms: number[]) {
  if (
    !enabledTerms.includes(term) ||
    ![1, 2, 3].includes(term) ||
    !field ||
    field["is_active"] === false ||
    field["is_line_item_field"] ||
    !Array.isArray(field["apply_to"]) ||
    !field["apply_to"].includes("SALES") ||
    p2Row(field["config"])["field_type"] !== "SELECT"
  )
    return undefined;
  if (!/^cf_[A-Za-z0-9_]+$/.test(String(field["id"]))) return undefined;
  const choices = p2Rows(p2Row(p2Row(field["config"])["metadata"])["choices"]);
  const label = ["الأول", "الثاني", "الثالث"][term - 1],
    historic = ["fohqc", "4gji7", "dh301"][term - 1];
  const matches = choices.filter(
    (c) => c["label"] === label || (!c["label"] && c["value"] === historic),
  );
  const value = matches.length === 1 ? matches[0]?.["value"] : undefined;
  return typeof value === "string" &&
    value &&
    choices.filter((c) => c["value"] === value).length === 1
    ? { [String(field["id"])]: value }
    : undefined;
}
export function phase2TermField(fields: P2Row[]) {
  const candidates = fields.filter(
    (f) =>
      (f["name_ar"] === "الفصل الدراسي" ||
        f["name"] === "الفصل الدراسي" ||
        f["name"] === "Academic term") &&
      f["is_active"] !== false &&
      !f["is_line_item_field"] &&
      Array.isArray(f["apply_to"]) &&
      f["apply_to"].includes("SALES") &&
      p2Row(f["config"])["field_type"] === "SELECT",
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}
/** Rows retain the same start_date/name ordering as Rikaz's financial term ordinal. */
export function phase2CalendarTerms(orderedTerms: P2Row[]) {
  return orderedTerms.flatMap((t, index) =>
    t["available"] === true && index < 3 ? [index + 1] : [],
  );
}
/** Five map categories; incomplete records remain review with their exact missing-field reason. */
export function studentMatchCategory(match: StudentMatch) {
  return match.state === "incomplete" ? "review" : match.state;
}
/** A narrow plan, not permission to send. Legacy repair never replaces a nonempty foreign reference. */
export function studentContactPlan(
  student: P2Row,
  contacts: P2Row[],
  complete: boolean,
  field?: P2Row,
  previous?: string,
  fields: P2Row[] = field ? [field] : [],
) {
  const match = matchStudent(student, contacts, complete, field, previous);
  if (!complete || !field || studentContactMissing(student).length || match.state === "conflict")
    return { action: "blocked" as const, match };
  if (match.contactId && ["linked", "ready"].includes(match.state)) {
    const current = contacts.find((contact) => contact["id"] === match.contactId);
    if (!current) return { action: "blocked" as const, match };
    if (current["is_supplier"] === true && current["party_type"] !== "individual") {
      return {
        action: "blocked" as const,
        match: {
          ...match,
          state: "review" as const,
          reason: "الجهة مسجلة كمورد؛ يلزم مراجعة نوعها دون تغيير تلقائي",
        },
      };
    }
    const payload = studentContactPayload(student, field, fields, current);
    return contactPayloadMatches(current, payload)
      ? { action: "reuse" as const, match, contactId: match.contactId }
      : {
          action: "update" as const,
          match,
          contactId: match.contactId,
          payload,
        };
  }
  if (match.state === "missing")
    return {
      action: "create" as const,
      match,
      payload: studentContactPayload(student, field, fields),
    };
  const legacy = contacts.filter((c) => contactIdentity(c).includes(student["national_id"]));
  const old = legacy[0],
    number = student["student_number"],
    key = String(field["id"]);
  if (
    previous ||
    legacy.length !== 1 ||
    !old ||
    !old["id"] ||
    ["external_id", "code"].some((k) => old[k] && old[k] !== number) ||
    (p2Row(old["custom_fields"])[key] && p2Row(old["custom_fields"])[key] !== number)
  )
    return { action: "blocked" as const, match };
  if (old["is_supplier"] === true && old["party_type"] !== "individual") {
    return {
      action: "blocked" as const,
      match: {
        ...match,
        state: "review" as const,
        reason: "الجهة مسجلة كمورد؛ يلزم مراجعة نوعها دون تغيير تلقائي",
      },
    };
  }
  return {
    action: "repair" as const,
    match,
    contactId: String(old["id"]),
    payload: studentContactPayload(student, field, fields, old),
  };
}
/** Supplier identity is the selected registry record, never a similar name or a student's reference. */
export function supplierMatch(supplier: P2Row, contacts: P2Row[], previous?: string) {
  const externalId = `rikaz:supplier:${String(supplier["id"])}`;
  const exact = contacts.filter((c) => c["external_id"] === externalId);
  if (!supplier["id"] || !supplier["name"] || supplier["active"] !== true)
    return { state: "review", reason: "يلزم مورد مسجل ومفعّل في ركاز" };
  if (exact.length > 1)
    return {
      state: "conflict",
      reason: "تعدد جهات المورد بالمرجع نفسه؛ لا دمج تلقائي",
    };
  if (!exact.length)
    return previous
      ? { state: "review", reason: "فقدان ربط المورد السابق؛ لا يُنشأ بديل" }
      : {
          state: "missing",
          reason: "لا يوجد مورد بالمرجع المسجل؛ الأسماء لا تُستخدم للربط",
        };
  const contact = exact[0]!;
  if (
    contact["is_supplier"] !== true ||
    contact["name"] !== supplier["name"] ||
    (previous && previous !== contact["id"])
  )
    return {
      state: "conflict",
      reason: "تعارض صفة المورد أو بياناته أو الربط السابق",
    };
  return {
    state: previous ? "linked" : "ready",
    reason: "المورد يطابق المرجع المسجل والمنشأة",
    contactId: String(contact["id"]),
  };
}
