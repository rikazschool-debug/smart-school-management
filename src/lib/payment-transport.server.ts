/** VPS-only outbound transport: validate every DNS answer, then pin the TLS socket to it. */
import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";

export function publicAddress(address: string) {
  if (isIP(address) === 4) {
    const [a = 0, b = 0, c = 0] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  if (isIP(address) !== 6 || address.includes(".")) return false;
  const [left = "", right] = address.toLowerCase().split("::"),
    head = left ? left.split(":") : [],
    tail = right ? right.split(":") : [];
  const words = (
    right === undefined
      ? head
      : [...head, ...Array<string>(8 - head.length - tail.length).fill("0"), ...tail]
  ).map((x) => parseInt(x, 16));
  const first = words[0] ?? 0,
    second = words[1] ?? 0;
  // Only global-unicast; exclude transition, benchmark, documentation and special-use prefixes.
  return (
    first >= 0x2000 &&
    first <= 0x3fff &&
    !(
      (first === 0x2001 && (second <= 0x1ff || second === 0xdb8)) ||
      first === 0x2002 ||
      first === 0x3ffe ||
      first === 0x3fff
    )
  );
}

export function publicPaymentUrl(value: string, hosts: string[]) {
  try {
    const u = new URL(value),
      h = u.hostname.toLowerCase();
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      (u.port && u.port !== "443") ||
      u.hash ||
      isIP(h.replace(/^\[|\]$/g, "")) ||
      !h.includes(".") ||
      h.endsWith(".") ||
      /(^|\.)(localhost|local|internal|test|invalid|arpa)$/.test(h) ||
      !hosts.includes(h)
    )
      throw new Error();
    return u;
  } catch {
    throw new Error("عنوان HTTPS عام غير صالح أو خارج نطاقات البوابة المعتمدة");
  }
}

export async function resolvePaymentUrl(value: string, hosts: string[]) {
  const url = publicPaymentUrl(value, hosts);
  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(url.hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("تعذّر حل نطاق المزوّد؛ راجع عنوان API دون إعادة إرسال دفعة");
  }
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw new Error("عنوان البوابة يشير إلى شبكة خاصة أو محجوزة؛ الاتصال مرفوض");
  return { url, address: addresses[0]! };
}

export async function paymentJson(
  value: string,
  hosts: string[],
  method: string,
  headers: Headers,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const { url, address } = await resolvePaymentUrl(value, hosts);
  return new Promise((resolve, reject) => {
    const fail = (message: string) => reject(new Error(message));
    const req = request(
      url,
      {
        method,
        headers: Object.fromEntries(headers),
        agent: false,
        servername: url.hostname,
        family: address.family,
        // No second DNS lookup, proxy or automatic redirect. TLS identity is still the original host.
        lookup: (_host, _options, callback) => callback(null, address.address, address.family),
        signal: AbortSignal.timeout(10000),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.destroy();
          fail("إعادة توجيه غير مسموحة");
          return;
        }
        if (status < 200 || status >= 300) {
          res.destroy();
          fail(`رفض المزوّد الاتصال (${status})`);
          return;
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 100000) {
            res.destroy();
            fail("استجابة أكبر من الحد المسموح");
          } else chunks.push(chunk);
        });
        res.on("error", () => fail("تعذّر قراءة استجابة المزوّد"));
        res.on("end", () => {
          try {
            const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
            resolve(data as Record<string, unknown>);
          } catch {
            fail("المزوّد لم يُرجع كائن JSON صالحًا");
          }
        });
      },
    );
    req.on("error", () => fail("تعذّر الاتصال بالمزوّد؛ لم تُعد محاولة إنشاء الدفع تلقائيًا"));
    req.end(body ? JSON.stringify(body) : undefined);
  });
}
