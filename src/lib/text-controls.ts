/** C0 control characters, with the explicit text-file whitespace exception. */
export function hasC0Control(value: string, allowTextWhitespace = false): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 32 && !(allowTextWhitespace && (code === 9 || code === 10 || code === 13))) {
      return true;
    }
  }
  return false;
}

/** Preserve CSV formula escaping even when an attacker prefixes invisible controls. */
export function hasSpreadsheetFormulaPrefix(value: string): boolean {
  let i = 0;
  while (i < value.length) {
    const char = value[i]!;
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127 || /\s/u.test(char)) i++;
    else break;
  }
  return ["=", "+", "-", "@"].includes(value[i] ?? "");
}
