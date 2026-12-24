/** Pure plans only. A trusted projection supplies facts, approved policies and scoped references. */
import { buildSourcePreview, validateContract, type DocumentKind, type JsonRow } from "./financial";
import { prepareCorrectivePlan, type CorrectivePlan } from "./corrective";

export interface JourneyScope {
  organization: string;
  connection: string;
  school: string;
}
export type PolicyId =
  `D${"01" | "02" | "03" | "04" | "05" | "06" | "07" | "08" | "09" | "10" | "11" | "12" | "13" | "14" | "15" | "16" | "17" | "18" | "19" | "20" | "21" | "22" | "23"}`;
export type JourneyPolicies = Partial<Record<PolicyId, { approved: boolean; value: JsonRow }>>;
export interface JourneyReference {
  scope: JourneyScope;
  kind: DocumentKind | "account" | "taxRate" | "costCenter" | "branch" | "project" | "warehouse";
  /** Exactly one of these. Existing IDs must come from an authorized projection. */
  nodeKey?: string;
  id?: string;
}
export interface JourneyBindings {
  scope: JourneyScope;
  references: Record<string, JourneyReference>;
}
export interface JourneyResolvedId {
  id: string;
  scope: JourneyScope;
  kind: JourneyReference["kind"];
}
export type JourneyResolvedIds = Record<string, JourneyResolvedId>;
export interface JourneyDocument {
  /** Stable business identity, never an array index, timestamp or random request ID. */
  key: string;
  /** Required for Bill/Expense: stable identity of the one economic fact. */
  economicKey?: string;
  scope: JourneyScope;
  kind: DocumentKind;
  method?: "POST" | "PATCH";
  target?: string;
  dependsOn?: string[];
  input:
    | { source: JsonRow; mappingSnapshot: JsonRow }
    | {
        payload: JsonRow;
        corrective?: Omit<CorrectivePlan, "organization" | "policies" | "payload">;
      };
}
export type JourneyFlow =
  | { type: "sale"; contact: string; invoices: string[]; payment: string }
  | { type: "contactUpdate"; contact: string }
  | {
      type: "advance" | "unallocated";
      payment: string;
      invoice: string;
      application: string;
      credit: string;
    }
  | {
      type: "customerCorrection" | "supplierCorrection";
      original: string;
      note: string;
      application: string;
      refund?: string;
    }
  | { type: "feeIncrease"; original: string; invoice: string }
  | {
      type: "feeReduction" | "withdrawal";
      original: string;
      note: string;
      application: string;
      refund?: string;
    }
  | { type: "opening"; journal: string }
  | {
      type: "intercompany";
      journal: string;
      counterpart: {
        scope: JourneyScope;
        journeyKey: string;
        approved: boolean;
      };
    }
  | { type: "procurement"; order: string; bill: string; payment: string }
  | { type: "expense"; expense: string }
  | { type: "custody"; custody: string; settlement: string };
export interface JourneyRequest {
  scope: JourneyScope;
  policies: JourneyPolicies;
  documents: JourneyDocument[];
  bindings: JourneyBindings;
  flows: JourneyFlow[];
}
export interface JourneyNode {
  key: string;
  scope: JourneyScope;
  kind: DocumentKind;
  method: "POST" | "PATCH";
  payload: JsonRow;
  target?: string;
  dependsOn: string[];
  source?: { type: string; id: string };
}
export interface JourneyPlan {
  nodes: JourneyNode[];
  order: string[];
  bindings: JourneyBindings;
  blockers: string[];
  counterparts: Extract<JourneyFlow, { type: "intercompany" }>["counterpart"][];
  simulationOnly: true;
  realPostingEnabled: false;
}
const sameScope = (a: JourneyScope, b: JourneyScope) =>
  a.organization === b.organization && a.connection === b.connection && a.school === b.school;
const validScope = (s: JourneyScope) =>
  [s.organization, s.connection, s.school].every((x) => typeof x === "string" && x.length > 0);
export function journeyNodeKey(
  scope: JourneyScope,
  sourceType: string,
  sourceId: string,
  operation: string,
): string {
  if (!validScope(scope) || ![sourceType, sourceId, operation].every(Boolean))
    throw new Error("invalid_semantic_identity");
  return [scope.organization, scope.connection, scope.school, sourceType, sourceId, operation]
    .map(encodeURIComponent)
    .join("/");
}
export function journeyPlaceholder(key: string): string {
  if (!key || /[[\]\r\n]/.test(key)) throw new Error("invalid_placeholder_key");
  return `[[wafeq:${encodeURIComponent(key)}]]`;
}
function referenceFor(marker: string, bindings: JourneyBindings): JourneyReference {
  const match = /^\[\[wafeq:([^\]]+)\]\]$/.exec(marker);
  if (!match) throw new Error("invalid_placeholder");
  const key = decodeURIComponent(match[1]!);
  if (journeyPlaceholder(key) !== marker || !Object.hasOwn(bindings.references, key))
    throw new Error("undeclared_placeholder");
  const ref = bindings.references[key];
  if (!ref) throw new Error("undeclared_placeholder");
  if (!validScope(ref.scope) || !sameScope(ref.scope, bindings.scope))
    throw new Error("cross_scope_reference");
  if (Boolean(ref.nodeKey) === Boolean(ref.id)) throw new Error("invalid_reference");
  return ref;
}
const idFields: Record<string, JourneyReference["kind"] | undefined> = {
  contact: "contact",
  invoice: "invoice",
  bill: "bill",
  credit_note: "credit",
  debit_note: "debit",
  purchase_order: "purchaseOrder",
  account: "account",
  paid_through_account: "account",
  item: "item",
  tax_rate: "taxRate",
  cost_center: "costCenter",
  branch: "branch",
  project: "project",
  warehouse: "warehouse",
  discount_account: "account",
  discount_tax_rate: "taxRate",
  discount_cost_center: "costCenter",
  prepayment_invoice: "invoice",
};
function visit(
  value: unknown,
  bindings: JourneyBindings,
  resolve: (ref: JourneyReference) => string,
  field = "",
): unknown {
  if (typeof value === "string" && value.includes("[[wafeq:")) {
    const ref = referenceFor(value, bindings);
    if (idFields[field] && ref.kind !== idFields[field]) throw new Error(`reference_kind:${field}`);
    return resolve(ref);
  }
  if (idFields[field] && value != null)
    throw new Error(`official_id_requires_placeholder:${field}`);
  if (Array.isArray(value)) return value.map((v) => visit(v, bindings, resolve));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, visit(v, bindings, resolve, k)]),
    );
  return value;
}
/** Never interpolates strings, invents IDs, or accepts an ID from another scope/kind. */
export function resolveJourneyPayload(
  payload: JsonRow,
  bindings: JourneyBindings,
  resolvedIds: JourneyResolvedIds,
): JsonRow {
  if (!validScope(bindings.scope)) throw new Error("invalid_scope");
  return visit(payload, bindings, (ref) => {
    const resolved = ref.nodeKey
      ? Object.hasOwn(resolvedIds, ref.nodeKey)
        ? resolvedIds[ref.nodeKey]
        : undefined
      : ref;
    if (!resolved?.id || resolved.id.includes("[[wafeq:"))
      throw new Error("unresolved_official_id");
    if (!sameScope(resolved.scope, bindings.scope) || resolved.kind !== ref.kind)
      throw new Error("cross_scope_or_kind_id");
    return resolved.id;
  }) as JsonRow;
}

/** A blocked graph is review evidence, not permission to stage any subset of its nodes. */
export function planWafeqJourney(request: JourneyRequest): JourneyPlan {
  const { scope, policies, bindings } = request;
  const blockers: string[] = [];
  const nodes: JourneyNode[] = [];
  const counterparts: JourneyPlan["counterparts"] = [];
  const fail = (message: string) => {
    blockers.push(message);
  };
  if (!validScope(scope) || !sameScope(scope, bindings.scope)) fail("cross_scope_bindings");
  for (const key of Object.keys(bindings.references))
    try {
      referenceFor(journeyPlaceholder(key), bindings);
    } catch (e) {
      fail(e instanceof Error ? e.message : "invalid_reference");
    }
  const requirePolicies = (ids: PolicyId[]) => {
    for (const id of ids) if (policies[id]?.approved !== true) fail(`policy:${id}`);
    if (policies.D18?.approved !== true || policies.D18.value["period_open"] !== true)
      fail("financial_period_unapproved_or_closed");
  };
  const byKey = new Map<string, JourneyNode>();
  for (const doc of request.documents) {
    if (byKey.has(doc.key)) {
      fail(`duplicate_node:${doc.key}`);
      continue;
    }
    if (!doc.key) {
      fail("empty_node_key");
      continue;
    }
    if (!sameScope(doc.scope, scope)) fail(`cross_scope_node:${doc.key}`);
    if ((doc.kind === "bill" || doc.kind === "expense") && !doc.economicKey)
      fail(`economic_identity_required:${doc.key}`);
    if (
      (doc.method === "PATCH" && (doc.kind !== "contact" || !doc.target)) ||
      (doc.target && doc.method !== "PATCH")
    )
      fail(`invalid_update:${doc.key}`);
    let payload: JsonRow = {};
    try {
      if ("source" in doc.input) {
        const s = doc.input.source;
        if (s["org_id"] !== scope.organization || s["school_id"] !== scope.school)
          fail(`cross_scope_source:${doc.key}`);
        const snapshot = doc.input.mappingSnapshot;
        for (const row of [
          snapshot,
          ...(Array.isArray(snapshot["mappings"]) ? snapshot["mappings"] : []),
        ]) {
          if (
            row &&
            typeof row === "object" &&
            ((row.org_id != null && row.org_id !== scope.organization) ||
              (row.connection_id != null && row.connection_id !== scope.connection))
          )
            fail(`cross_scope_mapping:${doc.key}`);
        }
        const preview = buildSourcePreview(s, snapshot);
        if (preview.kind !== doc.kind) fail(`source_kind:${doc.key}`);
        preview.blockers.forEach((b) => fail(`${doc.key}:${b}`));
        payload = preview.payload;
      } else {
        payload = doc.input.payload;
        if (doc.input.corrective) {
          const prepared = prepareCorrectivePlan({
            ...doc.input.corrective,
            organization: scope.organization,
            policies,
            payload,
          });
          if (prepared.kind !== doc.kind) fail(`corrective_kind:${doc.key}`);
          prepared.blockers.forEach((b) => fail(`${doc.key}:${b}`));
          payload = prepared.payload;
        }
      }
      payload = validateContract(doc.kind, payload, doc.method ?? "POST");
    } catch (e) {
      fail(`${doc.key}:${e instanceof Error ? e.message : "invalid_contract"}`);
    }
    const node: JourneyNode = {
      key: doc.key,
      scope: doc.scope,
      kind: doc.kind,
      method: doc.method ?? "POST",
      payload,
      ...(doc.target ? { target: doc.target } : {}),
      ...("source" in doc.input
        ? {
            source: {
              type: String(doc.input.source["source_type"]),
              id: String(doc.input.source["id"]),
            },
          }
        : {}),
      dependsOn: [...(doc.dependsOn ?? [])],
    };
    byKey.set(node.key, node);
    nodes.push(node);
  }
  const get = (key: string, kind?: DocumentKind) => {
    const node = byKey.get(key);
    if (!node) throw new Error(`missing_node:${key}`);
    if (kind && node.kind !== kind) throw new Error(`node_kind:${key}:${kind}`);
    return node;
  };
  const existing = (key: string, kind: DocumentKind) => {
    if (byKey.has(key)) {
      get(key, kind);
      return false;
    }
    const ref = bindings.references[key];
    if (!ref?.id || ref.nodeKey || ref.kind !== kind || !sameScope(ref.scope, scope))
      throw new Error(`original_reference_required:${key}`);
    return true;
  };
  const depend = (child: string, parent: string) => {
    get(child).dependsOn.push(get(parent).key);
  };
  const marker = (key: string) => {
    const matches = Object.entries(bindings.references).filter(([, r]) => r.nodeKey === key);
    if (matches.length !== 1) throw new Error(`node_binding_required:${key}`);
    const bindingKey = matches[0]?.[0];
    if (!bindingKey) throw new Error(`node_binding_required:${key}`);
    return journeyPlaceholder(bindingKey);
  };
  const linked = (child: string, field: string, parent: string) => {
    if (byKey.has(parent)) depend(child, parent);
    if (
      get(child).payload[field] !==
      (byKey.has(parent) ? marker(parent) : journeyPlaceholder(parent))
    )
      throw new Error(`missing_link:${child}:${field}`);
  };
  const allocation = (payment: string, field: string, parent: string) => {
    depend(payment, parent);
    const lines = get(payment, "payment").payload[`${field}_payments`];
    if (!Array.isArray(lines) || !lines.some((l) => l[field] === marker(parent)))
      throw new Error(`missing_allocation:${payment}:${parent}`);
  };
  const correction = (
    flow: {
      original: string;
      note: string;
      application: string;
      refund?: string;
    },
    supplier = false,
  ) => {
    const originalExists = existing(flow.original, supplier ? "bill" : "invoice");
    get(flow.note, supplier ? "debit" : "credit");
    get(flow.application, supplier ? "debitApply" : "creditApply");
    if (!originalExists) depend(flow.note, flow.original);
    linked(flow.application, supplier ? "bill" : "invoice", flow.original);
    linked(flow.application, supplier ? "debit_note" : "credit_note", flow.note);
    if (flow.refund) {
      allocation(flow.refund, supplier ? "debit_note" : "credit_note", flow.note);
      depend(flow.refund, flow.application);
    }
  };
  for (const flow of request.flows)
    try {
      switch (flow.type) {
        case "sale":
          requirePolicies([
            "D02",
            "D03",
            "D04",
            "D05",
            "D06",
            "D07",
            "D08",
            "D10",
            "D17",
            "D18",
            "D21",
          ]);
          get(flow.contact, "contact");
          if (!flow.invoices.length) throw new Error("sale_requires_invoice");
          for (const invoice of flow.invoices) {
            get(invoice, "invoice");
            linked(invoice, "contact", flow.contact);
            allocation(flow.payment, "invoice", invoice);
          }
          break;
        case "contactUpdate": {
          requirePolicies(["D02", "D18"]);
          const n = get(flow.contact, "contact");
          if (n.method !== "PATCH" || !n.target) throw new Error("contact_update_target_required");
          if (referenceFor(n.target, bindings).kind !== "contact")
            throw new Error("contact_update_target_kind");
          break;
        }
        case "advance":
        case "unallocated": {
          requirePolicies(
            flow.type === "advance" ? ["D04", "D10", "D18"] : ["D04", "D10", "D18", "D22"],
          );
          get(flow.payment, "payment");
          get(flow.invoice, "invoice");
          get(flow.application, "creditApply");
          if (referenceFor(flow.credit, bindings).kind !== "credit")
            throw new Error("advance_credit_reference_required");
          linked(flow.application, "invoice", flow.invoice);
          if (get(flow.application).payload["credit_note"] !== flow.credit)
            throw new Error("advance_credit_link_required");
          depend(flow.application, flow.payment);
          // Embedded payment credit notes have their own official IDs; never substitute the payment ID.
          const p = get(flow.payment).payload;
          if (
            !Array.isArray(p["credit_notes"]) ||
            !p["credit_notes"].length ||
            (Array.isArray(p["invoice_payments"]) && p["invoice_payments"].length)
          )
            throw new Error("advance_credit_lines_required");
          break;
        }
        case "customerCorrection":
          requirePolicies(["D04", "D10", "D11", "D17", "D18"]);
          correction(flow);
          break;
        case "feeReduction":
        case "withdrawal":
          requirePolicies(["D04", "D11", "D17", "D18", "D21"]);
          correction(flow);
          break;
        case "supplierCorrection":
          requirePolicies(["D04", "D11", "D13", "D17", "D18"]);
          correction(flow, true);
          break;
        case "feeIncrease":
          requirePolicies(["D03", "D04", "D05", "D11", "D17", "D18", "D21"]);
          get(flow.invoice, "invoice");
          if (!existing(flow.original, "invoice")) depend(flow.invoice, flow.original);
          break;
        case "opening":
          requirePolicies(["D04", "D09", "D18"]);
          get(flow.journal, "journal");
          if (policies.D09?.value["opening_mode"] !== "approved_opening_journal")
            throw new Error("existing_debt_not_new_revenue");
          break;
        case "intercompany":
          requirePolicies(["D01", "D04", "D18"]);
          get(flow.journal, "journal");
          if (
            !flow.counterpart.approved ||
            !flow.counterpart.journeyKey ||
            !validScope(flow.counterpart.scope) ||
            flow.counterpart.scope.organization === scope.organization ||
            policies.D01?.value["organization_model"] !== "multiple" ||
            policies.D04?.value["intercompany_approved"] !== true
          )
            throw new Error("intercompany_counterpart_unapproved");
          // Counterpart execution is a separately scoped plan, never a cross-organization edge or ID.
          counterparts.push(flow.counterpart);
          break;
        case "procurement":
          requirePolicies(["D04", "D12", "D13", "D16", "D17", "D18"]);
          get(flow.order, "purchaseOrder");
          get(flow.bill, "bill");
          depend(flow.bill, flow.order);
          allocation(flow.payment, "bill", flow.bill);
          break;
        case "expense":
          requirePolicies(["D04", "D05", "D13", "D18"]);
          get(flow.expense, "expense");
          break;
        case "custody":
          requirePolicies(["D04", "D12", "D16", "D18", "D21"]);
          get(flow.custody, "journal");
          get(flow.settlement, "journal");
          depend(flow.settlement, flow.custody);
          break;
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : "invalid_flow");
    }
  // An economic source must choose Bill OR Expense, including across declared flows.
  const economic = new Map<string, Set<DocumentKind>>();
  for (const doc of request.documents) {
    const key =
      "source" in doc.input
        ? `${String(doc.input.source["source_type"])}:${String(doc.input.source["id"])}`
        : doc.economicKey;
    if (!key) continue;
    const kinds = economic.get(key) ?? new Set<DocumentKind>();
    kinds.add(doc.kind);
    economic.set(key, kinds);
    if (kinds.has("bill") && kinds.has("expense")) fail(`bill_and_expense:${key}`);
  }
  for (const node of nodes)
    try {
      const inspect = (ref: JourneyReference) => {
        if (ref.nodeKey) {
          const parent = get(ref.nodeKey);
          if (parent.kind !== ref.kind) throw new Error("reference_node_kind");
          node.dependsOn.push(parent.key);
        }
        return ref.id ?? "unresolved-for-planning";
      };
      visit(node.payload, bindings, inspect);
      if (node.target) inspect(referenceFor(node.target, bindings));
    } catch (e) {
      fail(`${node.key}:${e instanceof Error ? e.message : "invalid_reference"}`);
    }
  const order: string[] = [],
    active = new Set<string>(),
    done = new Set<string>();
  const walk = (key: string) => {
    if (active.has(key)) {
      fail(`cycle:${key}`);
      return;
    }
    if (done.has(key)) return;
    const node = byKey.get(key);
    if (!node) {
      fail(`missing_dependency:${key}`);
      return;
    }
    active.add(key);
    node.dependsOn = [...new Set(node.dependsOn)].sort();
    node.dependsOn.forEach(walk);
    active.delete(key);
    done.add(key);
    order.push(key);
  };
  [...byKey.keys()].sort().forEach(walk);
  return {
    nodes,
    order: blockers.length ? [] : order,
    bindings,
    counterparts,
    blockers: [...new Set(blockers)],
    simulationOnly: true,
    realPostingEnabled: false,
  };
}
