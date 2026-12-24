import type { WafeqSourceProjection } from "./wafeq/rpc-results";
/** Builds documents only from authorized actual lifecycle rows. No operational money writes. */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { buildSourcePreview, money, moneyText, type JsonRow } from "./wafeq/financial";
async function rpc<T = unknown>(name: string, args: JsonRow): Promise<T> {
  const r = await supabaseAdmin.rpc(name as never, args as never);
  if (r.error) throw new Error(`procurement_journey_failed:${r.error.message}`);
  return r.data as T;
}
export async function stageWafeqProcurementJourney(
  actor: string,
  org: string,
  connection: string,
  type: string,
  id: string,
) {
  const project = (sourceType: string, sourceId: string) =>
    rpc<WafeqSourceProjection>("_wf_source_projection", {
      _actor: actor,
      _org: org,
      _connection: connection,
      _type: sourceType,
      _id: sourceId,
    });
  const projection = await project(type, id),
    source = projection.source as JsonRow;
  const nodes: JsonRow[] = [];
  const add = (
    key: string,
    p: WafeqSourceProjection,
    operation?: string,
    payload?: JsonRow,
    dependencies: string[] = [],
    bindings: JsonRow[] = [],
  ) => {
    const preview = buildSourcePreview(p.source, p.mapping_snapshot);
    nodes.push({
      key,
      source_type: p.source.source_type,
      source_id: p.source.id,
      source_hash: p.source_hash,
      operation: operation ?? preview.operation,
      request: {
        ...(payload ?? preview.payload),
        _document_kind: operation === "contact.create" ? "contact" : preview.kind,
        _simulation_blockers:
          operation === "contact.create"
            ? p.source.status === "approved"
              ? []
              : ["expense_not_approved"]
            : preview.blockers,
      },
      mapping: p.mapping_snapshot,
      dependencies,
      bindings,
    });
    return nodes[nodes.length - 1]!;
  };
  const expenseGraph = async (expenseId: string) => {
    const p = await project("pc_expenses", expenseId),
      e = p.source as JsonRow;
    if (e["corrects_id"]) throw new Error("original_expense_required");
    const supplier = String(e["supplier"] ?? "").trim();
    if (!supplier) throw new Error("supplier_source_required");
    const billPreview = buildSourcePreview(e, p.mapping_snapshot);
    const deps: string[] = [],
      bindings: JsonRow[] = [];
    if (billPreview.kind === "bill" && !billPreview.payload["contact"]) {
      add(`supplier:${expenseId}`, p, "contact.create", {
        name: supplier,
        is_supplier: true,
        external_id: `rikaz:supplier:${e["supplier_id"] ?? expenseId}`,
      });
      deps.push(`supplier:${expenseId}`);
      bindings.push({ path: "contact", dependency: `supplier:${expenseId}` });
      billPreview.payload["contact"] = {
        $wf_dependency: `supplier:${expenseId}`,
      };
    }
    if (e["purchase_request_id"]) {
      const order = await project("pc_requests", String(e["purchase_request_id"]));
      if (order.source["kind"] !== "need") {
        add(`order:${e["purchase_request_id"]}`, order);
        deps.push(`order:${e["purchase_request_id"]}`);
      }
    }
    add(`expense:${expenseId}`, p, undefined, billPreview.payload, deps, bindings);
    let paymentKey: string | undefined;
    if (billPreview.kind === "bill" && e["paid_from_custody"] === true && e["own_funds"] !== true) {
      paymentKey = `payment:${expenseId}`;
      const paid = add(
        paymentKey,
        p,
        "payment.create",
        {
          amount: e["amount"],
          currency: billPreview.payload["currency"],
          date: e["date"],
          external_id: `rikaz:pc-expense-payment:${expenseId}`,
          paid_through_account: paymentAccount(p),
          bill_payments: [
            {
              bill: { $wf_dependency: `expense:${expenseId}` },
              amount: e["amount"],
              amount_to_pcy: e["amount"],
            },
          ],
        },
        [`expense:${expenseId}`],
        [{ path: "bill_payments[0].bill", dependency: `expense:${expenseId}` }],
      );
      (paid["request"] as JsonRow)["_document_kind"] = "payment";
      if (!paymentAccount(p))
        ((paid["request"] as JsonRow)["_simulation_blockers"] as string[]).push(
          "expense_payment_account_required",
        );
    }
    return {
      p,
      e,
      key: `expense:${expenseId}`,
      contact: billPreview.payload["contact"],
      supplierKey: deps.find((k) => k.startsWith("supplier:")),
      paymentKey,
    };
  };
  if (type === "pc_expenses" && !source["corrects_id"]) {
    await expenseGraph(id);
  } else if (type === "pc_refunds" || (type === "pc_expenses" && source["corrects_id"])) {
    const original = await expenseGraph(String(source["expense_id"] ?? source["corrects_id"]));
    if (buildSourcePreview(original.e, original.p.mapping_snapshot).kind !== "bill")
      throw new Error("original_supplier_bill_required");
    const preview = buildSourcePreview(source, projection.mapping_snapshot);
    preview.blockers = preview.blockers.filter(
      (b) =>
        !["original_supplier_bill_mapping_required", "required:contact"].includes(b) &&
        !b.startsWith("mapping:expense.refund."),
    );
    const account = (original.p.mapping_snapshot.mappings as JsonRow[]).find(
      (m) =>
        m["category"] === "expense" &&
        ["default", "expense.default"].includes(String(m["key"])) &&
        m["approved"] === true,
    )?.["value"] as JsonRow | undefined;
    const payload = {
      ...preview.payload,
      contact: original.contact,
      line_items:
        type === "pc_refunds"
          ? [
              {
                description: "استرداد مورد محصل",
                quantity: 1,
                unit_amount: source["amount"],
                account: account?.["account_id"],
              },
            ]
          : preview.payload["line_items"],
    };
    const noteKey = "root",
      deps = [original.key, ...(original.paymentKey ? [original.paymentKey] : [])],
      binds = original.supplierKey ? [{ path: "contact", dependency: original.supplierKey }] : [];
    const note = add(noteKey, projection, undefined, payload, deps, binds);
    (note["request"] as JsonRow)["_simulation_blockers"] = preview.blockers;
    const amount = type === "pc_refunds" ? source["amount"] : moneyText(-money(source["amount"]));
    const apply = add(
      "application",
      projection,
      "debit.create",
      {
        debit_note: { $wf_dependency: noteKey },
        bill: { $wf_dependency: original.key },
        amount,
      },
      [noteKey, original.key],
      [
        { path: "debit_note", dependency: noteKey },
        { path: "bill", dependency: original.key },
      ],
    );
    (apply["request"] as JsonRow)["_document_kind"] = "debitApply";
    (apply["request"] as JsonRow)["_simulation_blockers"] = preview.blockers;
    apply["operation"] = `journey.supplier-application.${id}.create`;
    if (
      source["status"] === "collected" ||
      (source["paid_from_custody"] === true && source["own_funds"] !== true)
    ) {
      const refundPayment = add(
        "refund-payment",
        projection,
        "payment.create",
        {
          amount,
          currency: preview.payload["currency"],
          date: source["date"],
          external_id: `rikaz:supplier-refund-payment:${type}:${id}`,
          paid_through_account: paymentAccount(projection),
          debit_note_payments: [
            {
              debit_note: { $wf_dependency: noteKey },
              amount,
              amount_to_pcy: amount,
            },
          ],
        },
        ["application"],
        [{ path: "debit_note_payments[0].debit_note", dependency: noteKey }],
      );
      (refundPayment["request"] as JsonRow)["_document_kind"] = "payment";
      (refundPayment["request"] as JsonRow)["_simulation_blockers"] = [
        ...preview.blockers,
        ...(!paymentAccount(projection) ? ["expense_payment_account_required"] : []),
      ];
    }
  } else {
    add("root", projection);
  }
  const blockers = [
    ...new Set(
      nodes.flatMap((node) => (node["request"] as JsonRow)["_simulation_blockers"] as string[]),
    ),
  ];
  const ids = await rpc<Record<string, string>>("_wf_stage_journey", {
    _actor: actor,
    _org: org,
    _connection: connection,
    _nodes: nodes,
  });
  return {
    id: ids["root"] ?? ids[`expense:${id}`],
    dependencies: Object.values(ids).slice(0, -1),
    blockers,
    simulationOnly: true,
    realPostingEnabled: false,
    externalPostingEnabled: false,
  };
}
function paymentAccount(projection: WafeqSourceProjection) {
  const source = projection.source as JsonRow;
  const entries = (projection.mapping_snapshot.mappings as JsonRow[]).filter(
    (m) =>
      m["category"] === "payment" &&
      ["expense", "payment.expense"].includes(String(m["key"])) &&
      m["approved"] === true &&
      (m["school_id"] == null || m["school_id"] === source["school_id"]),
  );
  const scoped = entries.filter((m) => m["school_id"] === source["school_id"]);
  const selected = scoped.length ? scoped : entries;
  return selected.length === 1 ? (selected[0]?.["value"] as JsonRow)?.["account_id"] : undefined;
}
