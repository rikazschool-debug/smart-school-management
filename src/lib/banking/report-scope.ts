/** UI request fencing only. Every financial read still requires server authorization. */
export class ReportRequestFence {
  private sequence = 0;
  begin() {
    this.sequence += 1;
    return this.sequence;
  }
  invalidate() {
    this.sequence += 1;
  }
  current(token: number) {
    return token === this.sequence;
  }
}

export function settlementExportRows(
  lines: Record<string, unknown>[],
  kinds: Record<string, string>,
): (string | number | null)[][] {
  // Internal free-text notes, account fields and attachment metadata never enter exports.
  return lines.map((line) => [
    String(line["bank_ref"] ?? "—"),
    kinds[String(line["kind"])] ?? String(line["kind"] ?? "—"),
    typeof line["amount"] === "number" ? line["amount"] : null,
    typeof line["collected"] === "number" ? line["collected"] : null,
  ]);
}
