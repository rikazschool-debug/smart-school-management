// CIDR membership for IPv4/IPv6 (used to enforce a connection's inbound allow-list on bank notifications).
function v4(ip: string): bigint | null {
  const p = ip.split(".");
  if (p.length !== 4) return null;
  let n = 0n;
  for (const s of p) {
    if (!/^\d{1,3}$/.test(s)) return null;
    const v = Number(s);
    if (v > 255) return null;
    n = (n << 8n) | BigInt(v);
  }
  return n;
}
function words6(list: string[]): string[] | null {
  const out: string[] = [];
  for (const w of list) {
    if (w.includes(".")) {
      const x = v4(w);
      if (x === null) return null;
      out.push(((x >> 16n) & 0xffffn).toString(16), (x & 0xffffn).toString(16));
    } else out.push(w);
  }
  return out;
}
function v6(ip: string): bigint | null {
  if (!/^[0-9a-fA-F:.]+$/.test(ip)) return null;
  const halves = ip.split("::");
  if (halves.length > 2) return null;
  const part = (s: string) => (s ? s.split(":") : []);
  const h = words6(part(halves[0] ?? ""));
  const t = words6(part(halves[1] ?? ""));
  if (!h || !t) return null;
  const fill = halves.length === 2 ? 8 - h.length - t.length : 0;
  if (fill < 0 || (halves.length === 1 && h.length !== 8)) return null;
  let n = 0n;
  for (const w of [...h, ...Array<string>(fill).fill("0"), ...t]) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(w)) return null;
    n = (n << 16n) | BigInt(parseInt(w, 16));
  }
  return n;
}
export function ipInCidr(ip: string, cidr: string): boolean {
  const [base, lenText] = cidr.split("/");
  if (!base) return false;
  const isV4 = base.includes(".") && !base.includes(":");
  const bits = isV4 ? 32 : 128;
  const len = lenText === undefined ? bits : Number(lenText);
  if (!Number.isInteger(len) || len < 0 || len > bits) return false;
  const a = isV4 ? v4(ip) : v6(ip);
  const b = isV4 ? v4(base) : v6(base);
  if (a === null || b === null) return false;
  const shift = BigInt(bits - len);
  return a >> shift === b >> shift;
}
export const ipAllowed = (ip: string | null, list: string[]) =>
  list.length === 0 || (!!ip && list.some((c) => ipInCidr(ip, c)));
