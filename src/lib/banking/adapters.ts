import type { BankAdapter, BankCode, FetchResult, FetchWindow, NormalizedTxn } from "./types";
import { BankAdapterError } from "./types";
import { validateTxn } from "./normalize";

/** In-memory mock bank for tests: returns only the transactions it was given. No network. */
export class MockBankAdapter implements BankAdapter {
  readonly bank = "MOCK"; readonly kind = "mock" as const;
  constructor(private txns: NormalizedTxn[] = []) {}
  async fetchTransactions(w: FetchWindow): Promise<FetchResult> {
    return { txns: this.txns.filter((t) => !t.valueDate || (t.valueDate >= w.from && t.valueDate <= w.to)).map(validateTxn) };
  }
}
/** Placeholder for SNB / Al Rajhi until official API documents arrive: always refuses, never calls out. */
export class PendingSpecAdapter implements BankAdapter {
  readonly kind = "api" as const;
  constructor(readonly bank: BankCode) {}
  async fetchTransactions(): Promise<FetchResult> { throw new BankAdapterError("not_configured", false, `${this.bank}: awaiting official bank specification`); }
}
/** Statement file adapter contract; parsing is implemented in phase 3. */
export class FileImportAdapter implements BankAdapter {
  readonly kind = "file" as const;
  constructor(readonly bank: BankCode) {}
  async fetchTransactions(): Promise<FetchResult> { throw new BankAdapterError("unsupported", false, "file import is not implemented yet"); }
}
const registry = new Map<string, () => BankAdapter>([["SNB", () => new PendingSpecAdapter("SNB")], ["RJHI", () => new PendingSpecAdapter("RJHI")], ["MOCK", () => new MockBankAdapter()]]);
export function adapterFor(bank: BankCode): BankAdapter {
  const f = registry.get(bank); if (!f) throw new BankAdapterError("unsupported", false, `no adapter for ${bank}`); return f();
}
export function registerAdapter(bank: BankCode, make: () => BankAdapter) { registry.set(bank, make); }
