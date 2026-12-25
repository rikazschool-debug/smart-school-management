import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { phase2Access, phase2Read } from "./wafeq-phase2.server";
import {
  documentId,
  documentRow,
  documentRows,
  accountingBranch,
  reconcileExternalDocument,
  documentOrigin,
  type DocumentRow,
} from "./wafeq-documents";
import { wafeqNames } from "./wafeq-display";
import { approvedRead, connectionRead, liveReadRuntime } from "./wafeq.server";
async function call(name: string, args: DocumentRow) {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error) throw new Error("تعذر قراءة المستندات؛ تحقق من الصلاحية ونطاق الاتصال");
  return r.data as unknown;
}
export async function approvedDocumentScopes(
  actor: string,
  org: string,
  connection: string,
  student?: string,
) {
  if (
    !(process.env["RIKAZ_PAYMENT_RUNTIME"] === "production" && liveReadRuntime()) &&
    connection !== "b95a27b8-6adc-4f04-b752-1b8e1d7850f5"
  )
    return []; // Existing unrelated demo readers retain their original branch guards.
  return documentRows(
    await call("_wf_document_scopes", {
      _actor: actor,
      _org: org,
      _connection: connection,
      ...(student ? { _student: student } : {}),
    }),
  );
}
/** Decoration never modifies provider branch or invents its provenance. Scope rows are server-verified only. */
export function decorateDocument(
  d: DocumentRow,
  resource: string,
  scopes: DocumentRow[],
  lines: DocumentRow[],
  complete: boolean,
): DocumentRow {
  const evidence = accountingBranch(d, lines, complete),
    approved = scopes.find(
      (s) =>
        s["resource"] === resource && s["external_id"] === d["id"] && s["state"] === "approved",
    );
  return {
    ...d,
    _accounting_branch: evidence.branchId,
    _branch_evidence: evidence,
    _display_branch: evidence.branchId ?? approved?.["branch_id"] ?? null,
    _display_source: evidence.branchId
      ? evidence.source
      : approved
        ? "approved_display_scope"
        : "needs_review",
    _display_school: approved?.["school_id"] ?? null,
  };
}
export async function documentWorkspace(actor: string, org: string, connection: string) {
  await call("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "view",
  });
  const scopes = documentRows(
    await call("_wf_document_scopes", {
      _actor: actor,
      _org: org,
      _connection: connection,
    }),
  );
  const owner = (await call("_wf_owner", { _actor: actor, _org: org })) === true;
  const approve =
    owner ||
    (await call("perm_scope", {
      _org: org,
      _user: actor,
      _section: "wafeq",
      _action: "branch_approve",
    })) === "org";
  const [conn, schoolResult, linkResult] = await Promise.all([
    supabaseAdmin
      .from("wf_connections")
      .select("revision,wafeq_organization_id")
      .eq("id", connection)
      .eq("org_id", org)
      .single(),
    supabaseAdmin.from("schools").select("id,name").eq("org_id", org),
    supabaseAdmin
      .from("wf_school_links")
      .select("school_id,branch_id,approved")
      .eq("connection_id", connection)
      .eq("approved", true),
  ]);
  if (conn.error || schoolResult.error || linkResult.error)
    throw new Error("تعذر إثبات نطاق المستندات");
  const references: DocumentRow[] = [];
  for (let offset = 0; ; offset += 500) {
    const r = await supabaseAdmin
      .from("wf_reference")
      .select("resource,external_id,payload,synced_at")
      .eq("connection_id", connection)
      .in("resource", [
        "invoices",
        "payments",
        "credit_notes",
        "debit_notes",
        "customers",
        "accounts",
        "branches",
        "manual_journals",
        "items",
        "tax_rates",
      ])
      .is("removed_at", null)
      .order("id")
      .range(offset, offset + 499);
    if (r.error) throw new Error("تعذر قراءة المستندات المحفوظة");
    references.push(...documentRows(r.data));
    if (r.data.length < 500) break;
    if (offset >= 9500) throw new Error("قراءة المستندات غير مكتملة؛ يلزم تضييق نطاقها");
  }
  const links = await supabaseAdmin
    .from("wf_customer_links")
    .select("party_id,wafeq_contact_id")
    .eq("connection_id", connection)
    .eq("org_id", org)
    .eq("party_kind", "student")
    .eq("wafeq_organization_id", String(conn.data.wafeq_organization_id))
    .not("verified_at", "is", null)
    .is("ended_at", null);
  if (links.error) throw new Error("تعذر إثبات روابط الطلاب");
  const ids = links.data.map((l) => l.party_id),
    students = ids.length
      ? await supabaseAdmin
          .from("students")
          .select("id,full_name,csmart_no,school_id")
          .in("id", ids)
      : { data: [], error: null };
  if (students.error) throw new Error("تعذر قراءة هوية الطلاب");
  const permissions = new Map<string, boolean>(),
    proposals = new Map<string, boolean>();
  for (const s of schoolResult.data) {
    permissions.set(
      s.id,
      owner ||
        (await call("_perm_allows_user", {
          _school: s.id,
          _uid: actor,
          _section: "student_finance",
          _action: "view",
        })) === true,
    );
    proposals.set(
      s.id,
      owner ||
        (permissions.get(s.id) === true &&
          (await call("_perm_allows_user", {
            _school: s.id,
            _uid: actor,
            _section: "wafeq",
            _action: "branch_propose",
          })) === true),
    );
  }
  const operationsResult = await supabaseAdmin
    .from("wf_operations")
    .select("wafeq_id,state,request_payload")
    .eq("connection_id", connection)
    .not("wafeq_id", "is", null)
    .limit(1000);
  if (operationsResult.error) throw new Error("تعذر إثبات مصدر المستند");
  const operations = documentRows(operationsResult.data),
    invoices = references
      .filter((r) => r["resource"] === "invoices")
      .map((r) => documentRow(r["payload"])),
    payments = references
      .filter((r) => r["resource"] === "payments")
      .map((r) => documentRow(r["payload"]));
  const lookup = (resource: string, id: string) =>
    documentRow(
      references.find((r) => r["resource"] === resource && r["external_id"] === id)?.["payload"],
    );
  let journalLines: DocumentRow[] = [],
    journalComplete = false,
    journalNotice: string | null = null;
  if (
    owner &&
    references.some(
      (r) =>
        ["invoices", "payments", "credit_notes"].includes(String(r["resource"])) &&
        !documentRow(r["payload"])["branch"],
    )
  ) {
    try {
      journalLines = await phase2Read(actor, org, connection, "journal-line-items", "journals", {
        expand: "journal,account",
      });
      journalComplete = true;
    } catch {
      journalNotice = "تعذر إثبات قراءة القيود كاملة؛ تبقى المستندات غير محددة الفرع في المراجعة";
    }
  }
  const displaySchool = (d: DocumentRow) => {
    const matches = linkResult.data.filter(
      (l) =>
        l.branch_id === d["_display_branch"] &&
        (!d["_display_school"] || l.school_id === d["_display_school"]),
    );
    return matches.length === 1 ? matches[0]?.school_id : undefined;
  };
  const permittedInvoices = invoices
    .map((i) => decorateDocument(i, "invoices", scopes, journalLines, journalComplete))
    .filter((i) => owner || (!!displaySchool(i) && permissions.get(displaySchool(i)!)));
  const docs: DocumentRow[] = references
    .filter((r) =>
      ["invoices", "payments", "credit_notes", "debit_notes"].includes(String(r["resource"])),
    )
    .flatMap((r) => {
      const raw = documentRow(r["payload"]),
        resource = String(r["resource"]),
        d = decorateDocument(raw, resource, scopes, journalLines, journalComplete);
      if (resource === "payments" && !owner) {
        const allocations = documentRows(d["invoice_payments"]);
        if (
          !allocations.length ||
          allocations.some(
            (a) =>
              !permittedInvoices.some(
                (i) =>
                  i["id"] === documentId(a["invoice"]) &&
                  documentId(i["contact"]) === documentId(d["contact"]),
              ),
          )
        )
          return [];
      }
      if (resource === "payments" && !d["_display_branch"]) {
        const allocations = documentRows(d["invoice_payments"]),
          parents = allocations.map((a) =>
            permittedInvoices.find(
              (i) =>
                i["id"] === documentId(a["invoice"]) &&
                documentId(i["contact"]) === documentId(d["contact"]),
            ),
          );
        const branches = new Set(parents.map((i) => i?.["_display_branch"]).filter(Boolean));
        if (
          allocations.length &&
          parents.every((i) => !!i?.["_display_branch"]) &&
          branches.size === 1
        ) {
          d["_display_branch"] = [...branches][0];
          d["_display_source"] = "invoice_allocations";
          const schools = new Set(parents.map((i) => (i ? displaySchool(i) : undefined)));
          if (schools.size === 1 && !schools.has(undefined)) d["_display_school"] = [...schools][0];
        }
      }
      const school = displaySchool(d);
      const reviewScope = scopes.find(
        (s) => s["resource"] === resource && s["external_id"] === d["id"],
      );
      if (
        !owner &&
        !approve &&
        (!school || !permissions.get(school)) &&
        !(reviewScope?.["state"] === "proposed" && reviewScope["proposed_by"] === actor)
      )
        return [];
      if (!owner && approve && !school && !reviewScope) return [];
      const cl = links.data.filter((l) => l.wafeq_contact_id === documentId(d["contact"])),
        student =
          cl.length === 1 ? students.data?.find((s) => s.id === cl[0]?.party_id) : undefined;
      const customer = lookup("customers", documentId(d["contact"])),
        scope = scopes.find((s) => s["resource"] === resource && s["external_id"] === d["id"]);
      const allocationInvoices = documentRows(d["invoice_payments"])
        .map((a) => invoices.find((i) => i["id"] === documentId(a["invoice"])))
        .filter((i): i is DocumentRow => !!i);
      // A payment with missing branch is review-only until its own scope or every allocated invoice has an authorized scope.
      return [
        {
          ...d,
          resource,
          syncedAt: r["synced_at"],
          studentId: student?.id ?? null,
          studentName: student?.full_name ?? null,
          studentNumber: student?.csmart_no ?? null,
          studentSchool: schoolResult.data.find((s) => s.id === student?.school_id)?.name ?? null,
          customerName: customer["name"] ?? null,
          displaySchool: schoolResult.data.find((s) => s.id === school)?.name ?? null,
          account: lookup("accounts", documentId(d["paid_through_account"])),
          accountingBranchName:
            wafeqNames(lookup("branches", String(d["_accounting_branch"] ?? ""))).primary || null,
          line_items: documentRows(d["line_items"]).map((l) => ({
            ...l,
            serviceCode: lookup("items", documentId(l["item"]))["sku"] ?? null,
            accountLabel: wafeqNames(lookup("accounts", documentId(l["account"]))).primary || null,
            accountCode: lookup("accounts", documentId(l["account"]))["account_code"] ?? null,
          })),
          review: scope ?? null,
          origin: documentOrigin(documentId(d["id"]), operations),
          reconciliation: reconcileExternalDocument(
            resource,
            d,
            references
              .filter((x) =>
                ["invoices", "payments", "credit_notes", "debit_notes"].includes(
                  String(x["resource"]),
                ),
              )
              .map((x) => ({
                ...documentRow(x["payload"]),
                resource: x["resource"],
              })),
            operations,
          ),
          allocationInvoices: allocationInvoices.map((i) => ({
            id: i["id"],
            number: i["invoice_number"],
          })),
        },
      ];
    });
  await call("_wf_connection_authorize", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _action: "view",
  });
  if ((await call("_wf_owner", { _actor: actor, _org: org })) !== owner)
    throw new Error("تغيرت صلاحية مدير النظام أثناء القراءة");
  if (
    !owner &&
    ((await call("perm_scope", {
      _org: org,
      _user: actor,
      _section: "wafeq",
      _action: "branch_approve",
    })) ===
      "org") !==
      approve
  )
    throw new Error("تغيرت صلاحية اعتماد نطاق العرض");
  const finalScopes = await approvedDocumentScopes(actor, org, connection);
  if (JSON.stringify(finalScopes) !== JSON.stringify(scopes))
    throw new Error("تغيرت مراجعة نطاق العرض أثناء القراءة");
  for (const [school, wasAllowed] of permissions)
    if (
      !owner &&
      wasAllowed &&
      (await call("_perm_allows_user", {
        _school: school,
        _uid: actor,
        _section: "student_finance",
        _action: "view",
      })) !== true
    )
      throw new Error("تغيرت صلاحية الفرع أثناء القراءة");
  return {
    documents: docs,
    schools: schoolResult.data.filter((s) => proposals.get(s.id)),
    owner,
    canPropose: owner || [...proposals.values()].some(Boolean),
    canApprove: approve,
    readAt: new Date().toISOString(),
    noEconomicWrites: true,
    journalNotice,
  };
}
/** Explicit GET inspection; no cache write and no approval creation. */
export async function inspectDocumentBranch(
  actor: string,
  org: string,
  connection: string,
  resource: string,
  id: string,
) {
  const allowed = await documentWorkspace(actor, org, connection),
    doc = allowed.documents.find((d) => d["resource"] === resource && d["id"] === id);
  if (!doc) throw new Error("المستند خارج نطاق العرض");
  // Owner-only unscoped provider inspection; student-scoped paths use phase2Documents instead.
  if (!allowed.owner) throw new Error("فحص القيد غير محدد الفرع متاح لمدير النظام فقط");
  const secret = await phase2Access(actor, org, connection);
  if (process.env["RIKAZ_PAYMENT_RUNTIME"] === "production")
    connectionRead(secret, connection, "journals");
  else approvedRead(secret, connection, "journals");
  const path =
    resource === "invoices" ? "invoices" : resource === "payments" ? "payments" : "credit-notes";
  const d = (
    await phase2Read(
      actor,
      org,
      connection,
      path,
      resource === "invoices" ? "invoices" : resource === "payments" ? "payments" : "creditNotes",
      {},
      id,
    )
  )[0];
  if (!d) throw new Error("تعذر قراءة تفاصيل المستند");
  const journal = documentId(d["journal"]);
  const lines = journal
    ? await phase2Read(actor, org, connection, "journal-line-items", "journals", {
        journal,
        expand: "journal,account",
      })
    : [];
  return {
    evidence: accountingBranch(d, lines, true),
    readAt: new Date().toISOString(),
    noWrites: true,
  };
}
