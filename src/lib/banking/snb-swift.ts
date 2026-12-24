import { read } from "mt940-js";
import { BankAdapterError, type NormalizedTxn } from "./types";

export interface SwiftEntry {
  amount: string;
  currency: string;
  direction: "in" | "out" | "reversal" | "return";
  valueDate: string;
  customerReference: string;
  bankReference: string;
  description: string;
}
export interface SwiftStatement {
  account: string;
  reference: string;
  sequence: string;
  entries: SwiftEntry[];
  opening: string | null;
  closing: string | null;
  balanced: boolean;
  complete: boolean;
  openingFinal: boolean;
  closingFinal: boolean;
}
const invalid = (): never => {
  throw new BankAdapterError("invalid_payload", false);
};
function amount(raw: string) {
  if (!/^\d{1,12},\d{0,2}$/.test(raw)) return invalid();
  const [whole, fraction = ""] = raw.split(",");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}
const cents = (s: string) => BigInt(s.replace(".", ""));
function balance(raw: string) {
  const m = /^([CD])(\d{6})([A-Z]{3})(\d{1,12},\d{0,2})$/.exec(raw);
  if (!m?.[1] || !m[2] || !m[3] || !m[4]) return invalid();
  date(m[2]);
  return {
    currency: m[3],
    amount: amount(m[4]),
    sign: m[1] === "C" ? 1n : -1n,
  };
}
function date(raw: string) {
  const y = Number(raw.slice(0, 2));
  const full = `${y >= 70 ? 1900 + y : 2000 + y}-${raw.slice(2, 4)}-${raw.slice(4, 6)}`;
  const d = new Date(`${full}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== full) return invalid();
  return full;
}

/** Standard SWIFT parser plus exact raw decimal validation. Library floats/MD5 IDs are NEVER financial or identity authority. */
export async function parseSnbSwift(
  raw: string,
  kind: "MT940" | "MT942",
  currency: string,
): Promise<SwiftStatement[]> {
  if (new TextEncoder().encode(raw).length > 5 * 1024 * 1024 || !/^[A-Z]{3}$/.test(currency))
    return invalid();
  const fields: { tag: string; value: string }[] = [];
  let terminated = false;
  for (const line of raw.replace(/\r\n/g, "\n").split("\n")) {
    // ISD pp62/243–246 use a final standalone '-' SWIFT terminator.
    if (line.trim() === "-") {
      if (terminated) return invalid();
      terminated = true;
      continue;
    }
    if (terminated && line.trim()) return invalid();
    const m = /^:(\d{2}[A-Z]?):(.*)$/.exec(line);
    if (m?.[1] && m[2] !== undefined) fields.push({ tag: m[1], value: m[2] });
    else if (line.trim()) {
      const last = fields.at(-1);
      if (!last || !["61", "86"].includes(last.tag)) return invalid();
      last.value += `\n${line}`;
    }
  }
  const groups: (typeof fields)[] = [];
  for (const field of fields) {
    if (field.tag === "20") groups.push([]);
    const group = groups.at(-1);
    if (!group) return invalid();
    group.push(field);
  }
  const statements: SwiftStatement[] = [];
  for (const group of groups) {
    const get = (tag: string) => group.find((f) => f.tag === tag)?.value;
    for (const tag of ["20", "25", "28C", "60F", "60M", "62F", "62M"])
      if (group.filter((f) => f.tag === tag).length > 1) return invalid();
    const account = get("25"),
      reference = get("20"),
      sequence = get("28C");
    if (!account || !reference || !sequence) return invalid();
    const openRaw = get("60F") ?? get("60M"),
      closeRaw = get("62F") ?? get("62M");
    if ((get("60F") && get("60M")) || (get("62F") && get("62M"))) return invalid();
    const open = openRaw ? balance(openRaw) : null,
      close = closeRaw ? balance(closeRaw) : null;
    if ((open && open.currency !== currency) || (close && close.currency !== currency))
      return invalid();
    const available = get("64");
    if (available && balance(available).currency !== currency) return invalid();
    const entries: SwiftEntry[] = [];
    for (let i = 0; i < group.length; i++) {
      const field = group[i];
      if (field?.tag !== "61") continue;
      const m =
        /^(\d{6})(?:\d{4})?(RC|RD|C|D)(?:[A-Z])?(\d{1,12},\d{0,2})[A-Z][A-Z0-9]{3}([^\n]*)(?:\n([\s\S]*))?$/.exec(
          field.value,
        );
      if (!m?.[1] || !m[2] || !m[3] || m[4] === undefined) return invalid();
      const refs = m[4].split("//");
      const next = group[i + 1];
      entries.push({
        amount: amount(m[3]),
        currency,
        direction:
          m[2] === "C" ? "in" : m[2] === "D" ? "out" : m[2] === "RC" ? "reversal" : "return",
        valueDate: date(m[1]),
        customerReference: refs[0] ?? "",
        bankReference: refs[1] ?? "",
        description: [m[5] ?? "", next?.tag === "86" ? next.value : ""].filter(Boolean).join("\n"),
      });
    }
    // Delegate standard MT940 grammar to the established parser, but discard generated IDs and numeric amounts.
    if (kind === "MT940") {
      try {
        await read(
          new TextEncoder().encode(group.map((f) => `:${f.tag}:${f.value}`).join("\r\n")).buffer,
          { getTransactionId: () => "not-an-identity" },
        );
      } catch {
        return invalid();
      }
    }
    const delta = entries.reduce(
      (sum, e) =>
        sum + cents(e.amount) * (e.direction === "in" || e.direction === "return" ? 1n : -1n),
      0n,
    );
    statements.push({
      account,
      reference,
      sequence,
      entries,
      opening: open ? `${open.sign < 0n ? "-" : ""}${open.amount}` : null,
      closing: close ? `${close.sign < 0n ? "-" : ""}${close.amount}` : null,
      balanced:
        !!open &&
        !!close &&
        cents(open.amount) * open.sign + delta === cents(close.amount) * close.sign,
      complete: kind === "MT940" && !!get("60F") && !!get("62F"),
      openingFinal: kind === "MT940" && !!get("60F"),
      closingFinal: kind === "MT940" && !!get("62F"),
    });
  }
  if (!statements.length) return invalid();
  return statements;
}

/** Identity mapping must be confirmed externally; no amount/name/date or statement sequence becomes a transaction ID. */
export function swiftTransactions(
  statement: SwiftStatement,
  identify: (
    entry: SwiftEntry,
  ) => Pick<NormalizedTxn, "bankTxnId" | "bankRef" | "reversalOfBankTxnId">,
): NormalizedTxn[] {
  return statement.entries.map((e) => ({
    source: "api",
    amount: e.amount,
    currency: e.currency,
    direction: e.direction,
    valueDate: e.valueDate,
    description: e.description,
    account: { accountNumber: statement.account },
    raw: {},
    ...identify(e),
  }));
}
