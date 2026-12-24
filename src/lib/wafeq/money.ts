/** Exact decimal formatting shared by browser statements and server contracts; no crypto or transport. */
export function money(value: unknown): bigint {
  const text = typeof value === "number" || typeof value === "string" ? String(value) : "";
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) throw new Error("invalid_money");
  const negative = text.startsWith("-");
  const [whole = "", fraction = ""] = text.replace(/^-/, "").split(".");
  return (BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"))) * (negative ? -1n : 1n);
}
export function moneyText(value: bigint): string {
  const abs = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}
