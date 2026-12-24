import { request } from "node:https";
export interface IsolatedTlsOptions {
  mode: "isolated";
  url: string;
  ca: string;
  cert: string;
  key: string;
  headers: Record<string, string>;
  bytes: Uint8Array;
  timeoutMs?: number;
}
/** Loopback-only transport lab. Never used by the live gateway; no external SNB endpoint is invented. */
export async function isolatedSnbPost(
  options: IsolatedTlsOptions,
): Promise<{ status: number; bytes: Uint8Array }> {
  const url = new URL(options.url);
  if (
    options.mode !== "isolated" ||
    url.protocol !== "https:" ||
    url.hostname !== "localhost" ||
    url.username ||
    url.password ||
    url.hash ||
    !url.port
  )
    throw new Error("snb_target_refused");
  if (!options.ca || !options.cert || !options.key || options.bytes.byteLength > 262144)
    throw new Error("snb_tls_required");
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "POST",
        family: 4,
        minVersion: "TLSv1.2",
        rejectUnauthorized: true,
        ca: options.ca,
        cert: options.cert,
        key: options.key,
        headers: options.headers,
        lookup: (_hostname, _options, callback) => callback(null, "127.0.0.1", 4),
      },
      (res) => {
        if ((res.statusCode ?? 500) >= 300 && (res.statusCode ?? 500) < 400) {
          res.destroy();
          reject(new Error("snb_redirect_refused"));
          return;
        }
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (part: Buffer) => {
          size += part.length;
          if (size > 262144) {
            res.destroy();
            reject(new Error("snb_response_too_large"));
          } else parts.push(part);
        });
        res.on("error", () => reject(new Error("snb_transport_failed")));
        res.on("end", () =>
          resolve({
            status: res.statusCode ?? 500,
            bytes: new Uint8Array(Buffer.concat(parts)),
          }),
        );
      },
    );
    req.setTimeout(options.timeoutMs ?? 5000, () => req.destroy(new Error("snb_timeout")));
    req.on("error", () => reject(new Error("snb_transport_failed")));
    req.end(options.bytes);
  });
}
