import { money, moneyText } from "./wafeq/money";
import { p2Row, type P2Row } from "./wafeq-phase2";

/** Contact-tagged revenue, VAT and bank lines are not the student's receivable balance. */
export function studentReceivableRows(rows: P2Row[], accounts: P2Row[], contact: string) {
  const ids = new Set(
    accounts
      .filter(
        (a) =>
          a["account_type"] === "ACCOUNTS_RECEIVABLE" &&
          a["classification"] === "ASSET" &&
          a["is_posting"] === true,
      )
      .map((a) => String(a["id"])),
  );
  const all = new Set(accounts.map((a) => String(a["id"]))),
    missing = new Set<string>();
  if (!ids.size) missing.add("statement_receivable_account_unverified");
  for (const row of rows) {
    if (String(p2Row(row["contact"])["id"] ?? row["contact"]) !== contact)
      missing.add("statement_contact_scope_incomplete");
    if (!all.has(String(p2Row(row["account"])["id"] ?? row["account"])))
      missing.add("statement_account_scope_incomplete");
  }
  return {
    rows: rows.filter((row) => ids.has(String(p2Row(row["account"])["id"] ?? row["account"]))),
    missing: [...missing],
  };
}

/** Exact settlement arithmetic: provider fees never become an extra student charge. */
export function phase2SettlementPreview(gross: string, fee: string, feeVat: string, bank: string) {
  const amounts = [gross, fee, feeVat, bank].map(money) as [bigint, bigint, bigint, bigint];
  const [grossCents, feeCents, vatCents, bankCents] = amounts;
  if (
    grossCents <= 0n ||
    feeCents < 0n ||
    vatCents < 0n ||
    bankCents < 0n ||
    grossCents - feeCents - vatCents !== bankCents
  )
    throw new Error("settlement_amount_mismatch");
  return {
    customerPayment: moneyText(grossCents),
    customerBalanceDecrease: moneyText(grossCents),
    commission: moneyText(feeCents),
    commissionVat: moneyText(vatCents),
    providerCost: moneyText(feeCents + vatCents),
    bankSettlement: moneyText(bankCents),
    additionalStudentCharge: "0.00",
    duplicatePayment: false,
  };
}

export function phase2JournalStatement(input: {
  opening: string;
  providerClosing: string;
  complete: boolean;
  missing?: string[];
  lines: {
    id: string;
    date: string;
    description: string;
    amount: string;
    reference?: string;
    kind?: string;
  }[];
}) {
  if (!input.complete || input.missing?.length)
    return {
      status: "incomplete" as const,
      opening: null,
      closing: null,
      providerClosing: null,
      lines: [],
      reasons: [
        ...new Set(input.missing?.length ? input.missing : ["incomplete_journal_movements"]),
      ],
    };
  const opening = money(input.opening),
    provider = money(input.providerClosing);
  let balance = opening;
  const ids = new Set<string>();
  const lines = input.lines.map((line) => {
    if (!line.id || ids.has(line.id) || !/^\d{4}-\d{2}-\d{2}$/.test(line.date))
      throw new Error("invalid_journal_statement_line");
    ids.add(line.id);
    const amount = money(line.amount);
    balance += amount;
    return {
      id: line.id,
      date: line.date,
      description: line.description,
      reference: line.reference ?? null,
      kind: line.kind ?? "adjustment",
      debit: moneyText(amount > 0n ? amount : 0n),
      credit: moneyText(amount < 0n ? -amount : 0n),
      balance: moneyText(balance),
    };
  });
  return {
    status: balance === provider ? ("matched" as const) : ("mismatch" as const),
    opening: moneyText(opening),
    closing: moneyText(balance),
    providerClosing: moneyText(provider),
    lines,
    reasons: balance === provider ? [] : ["provider_journal_total_differs"],
  };
}

export type Phase2StatementMovement = {
  id: string;
  date: string;
  kind: "invoice" | "credit" | "payment" | "advance";
  amount: string;
  reference?: string;
};

/** A complete movement set can be reconciled; an incomplete set never becomes a zero closing balance. */
export function phase2Statement(input: {
  opening: string;
  movements: Phase2StatementMovement[];
  complete: boolean;
  missing?: string[];
  providerClosing?: string;
}) {
  if (!input.complete || input.missing?.length)
    return {
      status: "incomplete" as const,
      opening: null,
      closing: null,
      providerClosing: input.providerClosing ?? null,
      unallocated: null,
      lines: [],
      reasons: [
        ...new Set(input.missing?.length ? input.missing : ["incomplete_accounting_movements"]),
      ],
    };
  const opening = money(input.opening);
  const ids = new Set<string>();
  let balance = opening,
    unallocated = 0n;
  const lines = input.movements.map((movement) => {
    if (!movement.id || ids.has(movement.id) || !/^\d{4}-\d{2}-\d{2}$/.test(movement.date))
      throw new Error("invalid_statement_movement");
    ids.add(movement.id);
    const amount = money(movement.amount);
    if (amount <= 0n) throw new Error("invalid_statement_amount");
    const debit = movement.kind === "invoice" ? amount : 0n;
    const credit = movement.kind === "credit" || movement.kind === "payment" ? amount : 0n;
    if (movement.kind === "advance") unallocated += amount;
    else balance += debit - credit;
    return {
      id: movement.id,
      date: movement.date,
      kind: movement.kind,
      reference: movement.reference ?? null,
      debit: moneyText(debit),
      credit: moneyText(credit),
      balance: moneyText(balance),
    };
  });
  if (!input.providerClosing) throw new Error("provider_closing_required");
  const provider = money(input.providerClosing);
  return {
    status: balance === provider ? ("matched" as const) : ("mismatch" as const),
    opening: moneyText(opening),
    closing: moneyText(balance),
    providerClosing: moneyText(provider),
    unallocated: moneyText(unallocated),
    lines,
    reasons: balance === provider ? [] : ["provider_closing_differs"],
  };
}
