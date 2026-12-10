// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:https";
import { isolatedSnbPost } from "../../ops/banking-vps/snb-transport";

// Generated throwaway certificates reside outside the project; no credentials are saved or printed.
let cert = ""; let key = ""; let directory = "";
let server: Server; let url = ""; let last = Buffer.alloc(0);
beforeAll(async () => {
  directory = mkdtempSync(join(tmpdir(), "rikaz-snb-tls-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(directory, "key.pem"), "-out", join(directory, "cert.pem"), "-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
  cert = readFileSync(join(directory, "cert.pem"), "utf8"); key = readFileSync(join(directory, "key.pem"), "utf8");
  server = createServer({ cert, key, ca: cert, requestCert: true, rejectUnauthorized: true, minVersion: "TLSv1.2" }, (req, res) => {
    const chunks: Buffer[] = []; req.on("data", (c: Buffer) => chunks.push(c)); req.on("end", () => { last = Buffer.concat(chunks); if (req.url === "/redirect") { res.writeHead(302, { Location: "https://unapproved.invalid" }); res.end(); } else if (req.url === "/large") res.end("a".repeat(262145)); else res.end("<ok/>"); });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve)); const address = server.address(); if (!address || typeof address === "string") throw new Error("address missing"); url = `https://localhost:${address.port}`;
});
afterAll(async () => { if (server) await new Promise<void>((resolve) => server.close(() => resolve())); if (directory) rmSync(directory, { recursive: true, force: true }); });
const options = () => ({ mode: "isolated" as const, url, ca: cert, cert, key, headers: { "Content-Type": "application/xml" }, bytes: new TextEncoder().encode("<Message>\r\nاختبار</Message>") });
describe("actual loopback HTTPS mutual TLS", () => {
  it("uses trusted mutual TLS and sends the exact original bytes", async () => { const o = options(); expect((await isolatedSnbPost(o)).status).toBe(200); expect(last).toEqual(Buffer.from(o.bytes)); });
  it("refuses a missing client identity", async () => { await expect(isolatedSnbPost({ ...options(), cert: "" })).rejects.toThrow("snb_tls_required"); });
  it("rejects an untrusted server certificate without disabling verification", async () => { await expect(isolatedSnbPost({ ...options(), ca: "not a certificate" })).rejects.toThrow(); });
  it("refuses redirects instead of forwarding credentials", async () => { await expect(isolatedSnbPost({ ...options(), url: `${url}/redirect` })).rejects.toThrow("snb_redirect_refused"); });
  it("bounds response size", async () => { await expect(isolatedSnbPost({ ...options(), url: `${url}/large` })).rejects.toThrow("snb_response_too_large"); });
  it.each(["https://example.com:443", "http://localhost:1234", "https://user:password@localhost:1234", "https://127.0.0.1:1234"])("rejects targets outside the isolated lab", async (target) => { await expect(isolatedSnbPost({ ...options(), url: target })).rejects.toThrow("snb_target_refused"); });
});