import { money, moneyText } from "./money";
import { p2Row, p2Rows, type P2Row } from "../wafeq-phase2";

export type WafeqStatementDocuments = {
  invoices: P2Row[];
  payments: P2Row[];
  credits: P2Row[];
  paymentError?: string | null;
  creditError?: string | null;
  paymentScopeNotice?: string | null;
};

/** Independent control total from official issued documents, never from the journal rows being checked. */
export function wafeqStatementControl(documents: WafeqStatementDocuments) {
  const missing = new Set<string>();
  if (documents.paymentError) missing.add("statement_payments_unavailable");
  if (documents.creditError) missing.add("statement_credits_unavailable");
  if (documents.paymentScopeNotice) missing.add("statement_payment_scope_incomplete");
  let providerClosing = 0n,
    unallocated = 0n;
  for (const invoice of documents.invoices) {
    if (!["FINALIZED", "SENT", "PAID", "PARTIALLY_PAID"].includes(String(invoice["status"])))
      continue;
    if (invoice["currency"] !== "SAR" || invoice["balance"] == null) {
      missing.add("statement_invoice_balance_unverified");
      continue;
    }
    try {
      providerClosing += money(String(invoice["balance"]));
    } catch {
      missing.add("statement_invoice_balance_unverified");
    }
  }
  for (const payment of documents.payments) {
    try {
      if (payment["currency"] !== "SAR") {
        missing.add("statement_payment_currency_unverified");
        continue;
      }
      const amount = money(String(payment["amount"]));
      let allocated = 0n;
      for (const value of p2Rows(payment["invoice_payments"])) {
        const allocation = money(String(value["amount"]));
        if (allocation < 0n) throw new Error("invalid_allocation");
        allocated += allocation;
      }
      if (allocated > amount) missing.add("statement_payment_allocation_invalid");
      else unallocated += amount - allocated;
    } catch {
      missing.add("statement_payment_amount_unverified");
    }
  }
  return {
    providerClosing: moneyText(providerClosing),
    totalDue: moneyText(providerClosing),
    unallocated: moneyText(unallocated),
    missing: [...missing],
  };
}

function documentReferences(document: P2Row, keys: string[]) {
  return [document["id"], ...keys.map((key) => document[key])].flatMap((value) => {
    if (value == null) return [];
    const nested = p2Row(value)["id"];
    const text = String(nested ?? value);
    return text && text !== "[object Object]" ? [text] : [];
  });
}

/** Resolve the movement type only from an exact official document reference; unknown journals remain adjustments. */
export function wafeqStatementMovementKind(reference: string, documents: WafeqStatementDocuments) {
  if (
    documents.invoices.some((invoice) =>
      documentReferences(invoice, ["invoice_number", "journal"]).includes(reference),
    )
  )
    return "invoice" as const;
  if (
    documents.payments.some((payment) =>
      documentReferences(payment, ["reference", "payment_number", "journal"]).includes(reference),
    )
  )
    return "payment" as const;
  if (
    documents.credits.some((credit) =>
      documentReferences(credit, ["credit_note_number", "reference", "journal"]).includes(
        reference,
      ),
    )
  )
    return "credit" as const;
  return "adjustment" as const;
}

/** Only exact official identities may supply document prose; never guess by amount or local fees. */
export function wafeqVisibleReference(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  return /^(jou_|inv_|pay_|[0-9a-f]{8}-[0-9a-f]{4}-)/i.test(text) ? "" : text;
}

export function wafeqStatementMovementDetail(
  references: string[],
  journalDescription: string,
  documents: WafeqStatementDocuments,
) {
  const candidates = [
    ...documents.invoices.map((document) => ({
      document,
      kind: "invoice",
      keys: ["invoice_number", "journal"],
    })),
    ...documents.payments.map((document) => ({
      document,
      kind: "payment",
      keys: ["reference", "payment_number", "journal"],
    })),
    ...documents.credits.map((document) => ({
      document,
      kind: "credit",
      keys: ["credit_note_number", "reference", "journal"],
    })),
  ].filter((candidate) =>
    documentReferences(candidate.document, candidate.keys).some((ref) => references.includes(ref)),
  );
  if (candidates.length !== 1)
    return {
      kind: "adjustment",
      reference: wafeqVisibleReference(references[0]),
      description: wafeqVisibleReference(journalDescription),
    };
  const { document, kind } = candidates[0]!;
  const ownLines = p2Rows(document["line_items"]);
  const allocatedLines =
    kind === "payment"
      ? p2Rows(document["invoice_payments"]).flatMap((allocation) => {
          const invoiceId = p2Row(allocation["invoice"])["id"] ?? allocation["invoice"];
          const invoice = documents.invoices.find((i) => i["id"] === invoiceId);
          return invoice ? p2Rows(invoice["line_items"]) : [];
        })
      : [];
  const descriptions = (ownLines.length ? ownLines : allocatedLines)
    .map((line) => line["description"])
    .filter((value): value is string => typeof value === "string" && !!value.trim());
  const description = descriptions.length
    ? [...new Set(descriptions)].join("\n")
    : typeof document["description"] === "string" && document["description"].trim()
      ? document["description"]
      : wafeqVisibleReference(journalDescription);
  const reference =
    document["invoice_number"] ||
    document["payment_number"] ||
    document["reference"] ||
    document["credit_note_number"];
  return { kind, reference: wafeqVisibleReference(reference), description };
}

export type WafeqStatementLine = {
  id: string;
  date: string;
  kind?: string;
  reference?: string | null;
  description: string;
  debit: string;
  credit: string;
  balance: string;
};

/** Date filtering retains a real opening balance from prior complete movements and recomputes only the displayed period. */
export function wafeqStatementDateView(
  opening: string,
  lines: WafeqStatementLine[],
  from = "",
  to = "",
) {
  if (from && to && from > to) throw new Error("invalid_statement_period");
  let periodOpening = money(opening);
  if (from) {
    const prior = lines.filter((line) => line.date < from).at(-1);
    if (prior) periodOpening = money(prior.balance);
  }
  let balance = periodOpening;
  const selected = lines
    .filter((line) => (!from || line.date >= from) && (!to || line.date <= to))
    .map((line) => {
      balance += money(line.debit) - money(line.credit);
      return { ...line, balance: moneyText(balance) };
    });
  return {
    opening: moneyText(periodOpening),
    closing: moneyText(balance),
    lines: selected,
  };
}
