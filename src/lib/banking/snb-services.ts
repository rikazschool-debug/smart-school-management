import { BankAdapterError } from "./types";
import { parseSnbSwift, type SwiftStatement } from "./snb-swift";

export type SnbStatementService = "MT940" | "MT942";
export const SNB_MAX_STATEMENT_BYTES = 5 * 1024 * 1024;
/** A bank-confirmed schema selector is mandatory; PascalCase/camelCase are never silently aliased. */
export interface SnbStatementEnvelope {
  count: number;
  statements: { account: string; transactionData: string }[];
}
export async function decodeSnbStatements(
  body: unknown,
  service: SnbStatementService,
  account: string,
  currency: string,
  select: (body: unknown) => SnbStatementEnvelope,
): Promise<SwiftStatement[]> {
  const envelope = select(body);
  if (
    !Number.isSafeInteger(envelope.count) ||
    envelope.count < 0 ||
    envelope.count !== envelope.statements.length ||
    envelope.count > 500
  )
    throw new BankAdapterError("invalid_payload", false);
  if (
    envelope.statements.reduce(
      (size, part) => size + new TextEncoder().encode(part.transactionData).length,
      0,
    ) > SNB_MAX_STATEMENT_BYTES
  )
    throw new BankAdapterError("invalid_payload", false);
  const out: SwiftStatement[] = [];
  for (const part of envelope.statements) {
    if (part.account !== account) throw new BankAdapterError("invalid_payload", false);
    const statements = await parseSnbSwift(part.transactionData, service, currency);
    if (statements.some((s) => s.account !== account))
      throw new BankAdapterError("invalid_payload", false);
    out.push(...statements);
  }
  return out;
}

/** Coverage decision is only a local check; it does not certify a bank statement to Postgres. */
export function snbCoverage(statements: SwiftStatement[]) {
  if (
    !statements.length ||
    statements.some((s) => !s.balanced) ||
    !statements[0]?.openingFinal ||
    !statements.at(-1)?.closingFinal
  )
    return false;
  const first = statements[0];
  if (!first) return false;
  const sequence = statements.map((s) => /^(\d+)\/(\d+)$/.exec(s.sequence));
  if (sequence.some((s) => !s)) return statements.length === 1 && /^\d+$/.test(first.sequence);
  return (
    sequence.every((s, i) => s?.[1] === sequence[0]?.[1] && Number(s?.[2]) === i + 1) &&
    statements.every(
      (s, i) =>
        s.account === first.account &&
        (i === 0 || statements[i - 1]?.closing === s.opening) &&
        (i === 0 || !s.openingFinal) &&
        (i === statements.length - 1 || !s.closingFinal),
    )
  );
}
