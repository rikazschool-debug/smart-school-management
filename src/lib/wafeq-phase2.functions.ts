import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
const scope = z.object({
  orgId: z.string().uuid(),
  connectionId: z.string().uuid(),
});
export const getWafeqPhase2Catalog = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return JSON.stringify(await s.phase2Catalog(context.userId, data.orgId, data.connectionId));
  });
export const getWafeqPhase2Students = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      offset: z.number().int().min(0).max(1000000).default(0),
      q: z.string().max(100).default(""),
      preview: z.boolean().default(false),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return JSON.stringify(
      await (data.preview
        ? s.phase2BulkPreview(context.userId, data.orgId, data.connectionId, data.offset, data.q)
        : s.phase2Students(context.userId, data.orgId, data.connectionId, data.offset, data.q)),
    );
  });
export const saveWafeqStudentReference = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      number: z.string().regex(/^[A-Za-z0-9-]{1,40}$/),
      address: z.string().max(1000),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    await s.phase2Access(context.userId, data.orgId, data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc(
      "_wf_phase2_ref_save" as never,
      {
        _actor: context.userId,
        _org: data.orgId,
        _connection: data.connectionId,
        _student: data.studentId,
        _number: data.number,
        _address: data.address,
      } as never,
    );
    if (r.error)
      throw new Error("تعذر حفظ الرقم؛ يجب أن يكون فريدًا وثابتًا ولا يمكن إعادة ترقيمه");
    return { saved: true, noProviderWrites: true };
  });
export const lookupWafeqStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      save: z.boolean().default(false),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return s.phase2Lookup(context.userId, data.orgId, data.connectionId, data.studentId, data.save);
  });
export const previewWafeqStudentInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      obligationId: z.string().uuid(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return JSON.stringify(
      await s.phase2PreviewSource(
        context.userId,
        data.orgId,
        data.connectionId,
        data.studentId,
        data.obligationId,
      ),
    );
  });
export const readWafeqStudentDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    const documents = await s.phase2Documents(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
    );
    const { readReceiptIdentity } = await import("./wafeq-receipt-identity.server");
    const identity = await readReceiptIdentity(context.supabase, data.studentId);
    documents.payments = (
      await s.supplementReceiptPayments(
        context.supabase,
        data.orgId,
        data.connectionId,
        data.studentId,
        documents.payments,
      )
    ).map((p) => ({ ...p, rikaz_identity: identity }));
    return JSON.stringify({ ...documents, identity });
  });
export const readWafeqStudentStatement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    const statement = await s.phase2StudentStatement(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
    );
    const { readReceiptIdentity } = await import("./wafeq-receipt-identity.server");
    return JSON.stringify({
      ...statement,
      identity: await readReceiptIdentity(context.supabase, data.studentId),
    });
  });
export const downloadWafeqStudentInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      invoiceId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return s.phase2Download(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      data.invoiceId,
    );
  });
export const getWafeqStudentConnections = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { authorizedWafeqPlane } = await import("./wafeq/environment");
    const environment = authorizedWafeqPlane(
      process.env["SUPABASE_URL"],
      process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" &&
        (await import("./wafeq.server")).liveReadRuntime(),
    );
    if (!environment) return [];
    const student = await context.supabase
      .from("students")
      .select("school_id")
      .eq("id", data.studentId)
      .single();
    if (student.error) return [];
    const school = await context.supabase
      .from("schools")
      .select("org_id")
      .eq("id", student.data.school_id)
      .single();
    if (school.error) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin
      .from("wf_connections")
      .select("id,name,org_id")
      .eq("org_id", school.data.org_id)
      .eq("status", "connected")
      .eq("environment", environment);
    if (r.error) return [];
    const permitted = [];
    for (const c of r.data) {
      const a = await supabaseAdmin.rpc("_wf_p2_authorize", {
        _actor: context.userId,
        _org: c.org_id,
        _connection: c.id,
        _student: data.studentId,
        _action: "read",
      });
      if (!a.error) {
        const caps = a.data as unknown as Record<string, boolean>;
        permitted.push({
          id: c.id,
          name: c.name,
          orgId: c.org_id,
          canPreview: caps["can_preview"] === true,
          canReference: caps["can_reference"] === true,
          canDiscount: caps["can_discount"] === true,
          family: caps["family"] === true,
        });
      }
    }
    return permitted;
  });
/** Discover only verified linked identities; document reads still enforce their own live fences. */
export const getWafeqReceiptConnections = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      schoolId: z.string().uuid(),
      studentIds: z.array(z.string().uuid()).min(1).max(1000),
    }),
  )
  .handler(async ({ data, context }) => {
    const { authorizedWafeqPlane } = await import("./wafeq/environment");
    const environment = authorizedWafeqPlane(
      process.env["SUPABASE_URL"],
      process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" &&
        (await import("./wafeq.server")).liveReadRuntime(),
    );
    if (!environment) throw new Error("قراءة وافق غير متاحة في هذه البيئة");
    const school = await context.supabase
      .from("schools")
      .select("org_id")
      .eq("id", data.schoolId)
      .single();
    const students = await context.supabase
      .from("students")
      .select("id")
      .eq("school_id", data.schoolId)
      .in("id", data.studentIds);
    if (school.error || students.error) throw new Error("تعذر قراءة نطاق الطلاب");
    if (!students.data.length) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const connections = await supabaseAdmin
      .from("wf_connections")
      .select("id,org_id,wafeq_organization_id")
      .eq("org_id", school.data.org_id)
      .eq("status", "connected")
      .eq("environment", environment);
    if (connections.error) throw new Error("تعذر قراءة اتصالات وافق");
    const permitted: { studentId: string; id: string; orgId: string }[] = [];
    const owner = await supabaseAdmin.rpc("_wf_owner", {
      _org: school.data.org_id,
      _actor: context.userId,
    });
    if (owner.error) throw new Error("تعذر التحقق من صلاحية قراءة وافق");
    for (const connection of connections.data) {
      // Only the owner already authorized for organization-wide reads may use this fast path.
      // Delegated users retain the individual student read path; no wider provider read is attempted.
      let receiptContacts: Set<string> | null = null;
      if (owner.data === true) {
        const { phase2Read } = await import("./wafeq-phase2.server");
        const payments = await phase2Read(
          context.userId,
          connection.org_id,
          connection.id,
          "payments",
          "payments",
        );
        receiptContacts = new Set(
          payments.map((payment) => {
            const contact = payment["contact"];
            return String(
              contact && typeof contact === "object" && !Array.isArray(contact)
                ? ((contact as Record<string, unknown>)["id"] ?? "")
                : (contact ?? ""),
            );
          }),
        );
      }
      const links = await supabaseAdmin
        .from("wf_customer_links")
        .select("party_id,wafeq_contact_id")
        .eq("org_id", connection.org_id)
        .eq("connection_id", connection.id)
        .eq("wafeq_organization_id", connection.wafeq_organization_id ?? "")
        .eq("party_kind", "student")
        .eq("status", "linked")
        .is("ended_at", null)
        .not("verified_at", "is", null)
        .in(
          "party_id",
          students.data.map((student) => student.id),
        );
      if (links.error) throw new Error("تعذر قراءة روابط وافق");
      for (const studentId of new Set(
        links.data
          .filter((link) => !receiptContacts || receiptContacts.has(link.wafeq_contact_id ?? ""))
          .map((link) => link.party_id),
      )) {
        if (!studentId) continue;
        const access = await supabaseAdmin.rpc("_wf_p2_authorize", {
          _actor: context.userId,
          _org: connection.org_id,
          _connection: connection.id,
          _student: studentId,
          _action: "read",
        });
        if (!access.error)
          permitted.push({
            studentId,
            id: connection.id,
            orgId: connection.org_id,
          });
      }
    }
    return permitted;
  });
export const simulateWafeqPhase2 = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    await s.phase2Access(context.userId, data.orgId, data.connectionId);
    const { simulatePhase2Acceptance } = await import("./wafeq-phase2-simulation.server");
    return simulatePhase2Acceptance();
  });
export const simulateWafeqSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ name: z.string().trim().min(1).max(200) }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    await s.phase2Access(context.userId, data.orgId, data.connectionId);
    const { phase2SimulateSupplier } = await import("./wafeq-phase2-execution.server");
    return phase2SimulateSupplier(context.userId, data.orgId, data.connectionId, data.name);
  });
export const simulateWafeqStudentCredit = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      invoiceId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
      lineIndex: z.number().int().min(0).max(1000).optional(),
      amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
      reason: z.string().trim().min(3).max(500),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const allowed = await supabaseAdmin.rpc("_wf_p2_authorize", {
      _actor: context.userId,
      _org: data.orgId,
      _connection: data.connectionId,
      _student: data.studentId,
      _action: "discount",
    });
    if (allowed.error) throw new Error("لا تملك صلاحية خصم المبيعات");
    const s = await import("./wafeq-phase2.server");
    const initial = await s.phase2Access(context.userId, data.orgId, data.connectionId, {
      student: data.studentId,
      action: "read",
    });
    const original = await s.phase2InvoiceDetail(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      data.invoiceId,
    );
    const { phase2CreditPreview } = await import("./wafeq-phase2-invoice.server");
    const preview = phase2CreditPreview(
      original,
      data.amount,
      data.reason,
      data.date,
      `SYN-${data.invoiceId}`,
      data.lineIndex,
    );
    const { createIsolatedProvider } = await import("./wafeq/isolated-provider");
    const { dispatchFinancial } = await import("./wafeq/worker");
    const r = await dispatchFinancial(createIsolatedProvider(), {
      kind: "credit",
      method: "POST",
      payload: preview.payload,
      organization: "isolated-phase2",
      idempotencyKey: "00000000-0000-4000-8000-000000000004",
    });
    if (r.outcome !== "succeeded") throw new Error("تعذر إكمال محاكاة الإشعار");
    const { savePhase2Simulation, phase2SimulationSource } =
      await import("./wafeq-phase2-execution.server");
    const source = phase2SimulationSource([
      "credit",
      data.studentId,
      data.invoiceId,
      data.lineIndex ?? 0,
    ]);
    const saved = await savePhase2Simulation(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      source,
      "credit.create",
      {
        ...preview.payload,
        originalInvoiceId: preview.originalInvoiceId,
        application: preview.application,
      },
      {
        outcome: r.outcome,
        originalInvoiceId: preview.originalInvoiceId,
        documentId: r.result["documentId"],
        noOriginalEdit: true,
      },
      { student: data.studentId, action: "read" },
      initial,
    );
    return {
      ...saved,
      outcome: r.outcome,
      originalInvoiceId: preview.originalInvoiceId,
      noOriginalEdit: true,
    };
  });
const discount = z.object({
  kind: z.enum(["fixed", "percent"]),
  value: z.string().regex(/^\d+(\.\d{1,2})?$/),
});
export const previewWafeqMultiInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      obligationIds: z.array(z.string().uuid()).min(1).max(10),
      edits: z
        .array(
          z.object({
            obligationId: z.string().uuid(),
            quantity: z.string().regex(/^\d+(\.\d{1,2})?$/),
            unitAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
            discount: discount.optional(),
            eligible: z.boolean(),
          }),
        )
        .max(10)
        .default([]),
      invoiceDiscount: discount.optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-execution.server");
    return JSON.stringify(
      await s.phase2MultiPreview(context.userId, data.orgId, data.connectionId, data),
    );
  });
export const getWafeqPhase2Services = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      schoolId: z.string().uuid().optional(),
      yearId: z.string().uuid().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-services.server");
    return JSON.stringify(
      await s.serviceSetup(
        context.userId,
        data.orgId,
        data.connectionId,
        data.schoolId,
        data.yearId,
      ),
    );
  });
export const saveWafeqPhase2Service = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      school_id: z.string().uuid(),
      year_id: z.string().uuid(),
      stage_id: z.string().uuid().nullable(),
      grade_id: z.string().uuid().nullable(),
      source_transport_type: z.enum(["", "outbound", "return", "round_trip"]),
      sku: z.string().max(80),
      approved: z.boolean(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-services.server");
    return s.serviceSave(context.userId, data.orgId, data.connectionId, data);
  });
export const approveWafeqPhase2ServiceMatches = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ schoolId: z.string().uuid(), yearId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-services.server");
    return s.approveServiceMatches(
      context.userId,
      data.orgId,
      data.connectionId,
      data.schoolId,
      data.yearId,
    );
  });
export const saveWafeqScopedStudentReference = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      number: z.string().regex(/^[A-Za-z0-9-]{1,40}$/),
      address: z.string().max(1000),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    await s.phase2Access(context.userId, data.orgId, data.connectionId, {
      student: data.studentId,
      action: "reference",
    });
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc("_wf_p2_ref_save", {
      _actor: context.userId,
      _org: data.orgId,
      _connection: data.connectionId,
      _student: data.studentId,
      _number: data.number,
      _address: data.address,
    });
    if (r.error) throw new Error("تعذر حفظ المرجع الثابت؛ تحقق من التفرد والصلاحية");
    return { saved: true };
  });
export const lookupWafeqScopedStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      save: z.boolean().default(false),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return s.phase2Lookup(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      data.save,
      { student: data.studentId, action: "reference" },
    );
  });

export const readWafeqStudentInvoiceDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      invoiceId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return JSON.stringify(
      await s.phase2InvoiceDetail(
        context.userId,
        data.orgId,
        data.connectionId,
        data.studentId,
        data.invoiceId,
      ),
    );
  });

export const getWafeqPhase2Suppliers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ q: z.string().max(100).default("") }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return JSON.stringify(
      await s.phase2Suppliers(context.userId, data.orgId, data.connectionId, data.q),
    );
  });
export const readWafeqStudentDocumentDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      documentId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
      kind: z.enum(["credit", "payment"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    const detail = await s.phase2DocumentDetail(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      data.documentId,
      data.kind,
    );
    if (data.kind !== "payment") return JSON.stringify(detail);
    const { readReceiptIdentity } = await import("./wafeq-receipt-identity.server");
    return JSON.stringify({
      ...(
        await s.supplementReceiptPayments(
          context.supabase,
          data.orgId,
          data.connectionId,
          data.studentId,
          [detail],
        )
      )[0],
      rikaz_identity: await readReceiptIdentity(context.supabase, data.studentId),
    });
  });
export const getWafeqScopedStudentReference = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    const r = await s.phase2Students(
      context.userId,
      data.orgId,
      data.connectionId,
      0,
      "",
      data.studentId,
      { student: data.studentId, action: "reference" },
    );
    const student = r.students[0];
    if (!student) throw new Error("الطالب خارج النطاق");
    return {
      number: student.student_number,
      address: student.address,
      numberSource: student.numberSource,
      addressSource: student.addressSource,
    };
  });

export const simulateWafeqStudentContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-execution.server");
    return JSON.stringify(
      await s.phase2SimulateStudent(context.userId, data.orgId, data.connectionId, data.studentId),
    );
  });
export const simulateWafeqMultiInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      obligationIds: z.array(z.string().uuid()).min(1).max(10),
      edits: z
        .array(
          z.object({
            obligationId: z.string().uuid(),
            quantity: z.string().regex(/^\d+(\.\d{1,2})?$/),
            unitAmount: z.string().regex(/^\d+(\.\d{1,2})?$/),
            discount: discount.optional(),
            eligible: z.boolean(),
          }),
        )
        .max(10)
        .default([]),
      invoiceDiscount: discount.optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-execution.server");
    return JSON.stringify(
      await s.phase2SimulateDraft(context.userId, data.orgId, data.connectionId, data),
    );
  });
export const readWafeqPhase2Simulation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid().nullable(),
      sourceId: z.string().uuid(),
      operation: z.enum([
        "student.create",
        "student.repair",
        "supplier.create",
        "invoice.create",
        "credit.create",
      ]),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-execution.server");
    return JSON.stringify(
      await s.readPhase2Simulation(
        context.userId,
        data.orgId,
        data.connectionId,
        data.studentId,
        data.sourceId,
        data.operation,
      ),
    );
  });
export const downloadWafeqStudentDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      documentId: z.string().regex(/^[A-Za-z0-9_-]{1,200}$/),
      kind: z.enum(["credit", "payment"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    return s.phase2Download(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      data.documentId,
      data.kind,
    );
  });
export const readWafeqMultiInvoiceSimulation = createServerFn({
  method: "POST",
})
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      studentId: z.string().uuid(),
      obligationIds: z.array(z.string().uuid()).min(1).max(10),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-execution.server");
    const source = s.phase2SimulationSource([
      "invoice",
      data.studentId,
      [...data.obligationIds].sort(),
    ]);
    return JSON.stringify(
      await s.readPhase2Simulation(
        context.userId,
        data.orgId,
        data.connectionId,
        data.studentId,
        source,
        "invoice.create",
      ),
    );
  });
export const getWafeqRegisteredSuppliers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-suppliers.server");
    return JSON.stringify(
      await s.phase2RegisteredSuppliers(context.userId, data.orgId, data.connectionId),
    );
  });
export const lookupWafeqRegisteredSupplier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      supplierId: z.string().uuid(),
      action: z.enum(["preview", "link", "simulate", "create"]),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-suppliers.server");
    return JSON.stringify(
      await s.phase2SupplierLookup(
        context.userId,
        data.orgId,
        data.connectionId,
        data.supplierId,
        data.action,
      ),
    );
  });

export const syncWafeqStudentReferences = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    await s.phase2Access(context.userId, data.orgId, data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const r = await supabaseAdmin.rpc("_wf_p2_ref_sync_batch", {
      _actor: context.userId,
      _org: data.orgId,
      _connection: data.connectionId,
    });
    if (r.error) throw new Error("تعذر تثبيت المراجع؛ تحقق من تفرد أرقام C-Smart وثباتها");
    return r.data;
  });
export const getWafeqPhase2Readiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope)
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2.server");
    await s.phase2Access(context.userId, data.orgId, data.connectionId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Existing SQL authorization requires the owner before any aggregate reads below.
    const r = await supabaseAdmin.rpc("_wf_p2_readiness", {
      _actor: context.userId,
      _org: data.orgId,
      _connection: data.connectionId,
    });
    if (r.error) throw new Error("تعذر قراءة جاهزية الطلاب");
    const { MATCHING_TEST_STUDENTS, incompleteMatchingTestRecords } =
      await import("./wafeq-matching-readiness");
    const connection = await supabaseAdmin
      .from("wf_connections")
      .select("wafeq_organization_id")
      .eq("org_id", data.orgId)
      .eq("id", data.connectionId)
      .single();
    if (connection.error || !connection.data.wafeq_organization_id)
      throw new Error("تعذر إثبات منشأة الاتصال");
    const links = () =>
      supabaseAdmin
        .from("wf_customer_links")
        .select("id", { count: "exact", head: true })
        .eq("org_id", data.orgId)
        .eq("connection_id", data.connectionId)
        .eq("party_kind", "student")
        .eq("status", "linked")
        .is("ended_at", null);
    const [linked, documented, tests] = await Promise.all([
      links(),
      links()
        .not("verified_at", "is", null)
        .eq("wafeq_organization_id", connection.data.wafeq_organization_id),
      supabaseAdmin
        .from("students")
        .select("id,csmart_no,national_id,schools!inner(org_id)")
        .in("id", [...MATCHING_TEST_STUDENTS])
        .eq("schools.org_id", data.orgId),
    ]);
    if (
      linked.error ||
      documented.error ||
      tests.error ||
      linked.count == null ||
      documented.count == null
    )
      throw new Error("تعذر قراءة مؤشرات المطابقة");
    return {
      ...(r.data as Record<string, unknown>),
      linked: linked.count,
      documented: documented.count,
      undocumented: linked.count - documented.count,
      incompleteTestRecords: incompleteMatchingTestRecords(tests.data ?? []),
    };
  });
export const executeWafeqStudentContact = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(scope.extend({ studentId: z.string().uuid(), confirmed: z.literal(true) }))
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-contact.server");
    return s.executePhase2Contact(
      context.userId,
      data.orgId,
      data.connectionId,
      data.studentId,
      data.confirmed,
    );
  });
export const executeWafeqPhase2CourseItem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    scope.extend({
      sku: z.enum(["DHB-COURSE-ACH", "DHB-COURSE-APT"]),
      confirmed: z.literal(true),
    }),
  )
  .handler(async ({ data, context }) => {
    const s = await import("./wafeq-phase2-items.server");
    return s.executePhase2CourseItem(
      context.userId,
      data.orgId,
      data.connectionId,
      data.sku,
      data.confirmed,
    );
  });

export const getWafeqStudentSyncStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ studentId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { authorizedWafeqPlane } = await import("./wafeq/environment");
    const environment = authorizedWafeqPlane(
      process.env["SUPABASE_URL"],
      process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" &&
        (await import("./wafeq.server")).liveReadRuntime(),
    );
    if (!environment) throw new Error("قراءة وافق غير متاحة في هذه البيئة");
    const student = await context.supabase
      .from("students")
      .select("id,school_id,updated_at")
      .eq("id", data.studentId)
      .maybeSingle();
    if (student.error || !student.data) throw new Error("تعذر قراءة حالة مزامنة الطالب");
    const school = await context.supabase
      .from("schools")
      .select("org_id")
      .eq("id", student.data.school_id)
      .single();
    if (school.error) throw new Error("تعذر قراءة حالة مزامنة الطالب");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const connections = await supabaseAdmin
      .from("wf_connections")
      .select("id")
      .eq("org_id", school.data.org_id)
      .eq("environment", environment)
      .eq("status", "connected");
    if (connections.error) throw new Error("تعذر قراءة حالة مزامنة الطالب");
    const ids = connections.data.map((connection) => connection.id);
    if (!ids.length)
      return {
        state: "not_started",
        reason: "",
        updated_at: student.data.updated_at,
        hasVerifiedLink: false,
      };
    const [outbox, links] = await Promise.all([
      supabaseAdmin
        .from("wf_phase2_contact_outbox")
        .select("state,reason,updated_at")
        .eq("student_id", data.studentId)
        .in("connection_id", ids)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabaseAdmin
        .from("wf_customer_links")
        .select("id")
        .eq("party_id", data.studentId)
        .eq("party_kind", "student")
        .is("ended_at", null)
        .not("verified_at", "is", null)
        .in("connection_id", ids)
        .limit(1),
    ]);
    if (outbox.error || links.error) throw new Error("تعذر قراءة حالة مزامنة الطالب");
    const hasVerifiedLink = links.data.length > 0,
      pendingUpdate =
        !!outbox.data && ["pending", "processing", "review"].includes(outbox.data.state);
    const state = pendingUpdate
      ? outbox.data!.state
      : hasVerifiedLink
        ? "succeeded"
        : (outbox.data?.state ?? "not_started");
    return {
      state,
      reason: state === "succeeded" ? "" : (outbox.data?.reason ?? ""),
      updated_at: outbox.data?.updated_at ?? student.data.updated_at,
      hasVerifiedLink,
    };
  });
