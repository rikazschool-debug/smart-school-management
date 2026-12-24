// Actual updated Bun processes over protected local sockets. No external database or bank.
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
  symlinkSync,
  readlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
const root = mkdtempSync(join(tmpdir(), "bank89-package-"));
const processes = [];
const results = [];
const check = (id, rule, passed, data = {}) => {
  results.push({ id, rule, passed, ...data });
  if (!passed) throw new Error(rule);
};
const token = "00000000-0000-0000-0000-000000000089";
const api = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  async fetch(req) {
    const name = new URL(req.url).pathname.split("/").at(-1);
    if (name === "_bank_notify_lookup")
      return Response.json({
        connection_id: token,
        bank_code: "MOCK",
        environment: "test",
        paused: false,
        inbound: ["127.0.0.1/32"],
        key: "synthetic-local-only",
      });
    if (name === "_bank_sync_tick") return Response.json(0);
    if (name === "_bank_sync_claim") return Response.json(null);
    return Response.json(null);
  },
});
function rss(pid) {
  const status = readFileSync(`/proc/${pid}/status`, "utf8");
  const row = /VmRSS:\s+(\d+) kB/.exec(status);
  return row ? Number(row[1]) * 1024 : 0;
}
async function start(file, env) {
  const p = Bun.spawn(["bun", file], {
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  processes.push(p);
  return p;
}
async function call(socket, path, body) {
  const args = [
    "curl",
    "--silent",
    "--max-time",
    "10",
    "--unix-socket",
    socket,
    "-o",
    join(root, "response.json"),
    "-w",
    "%{http_code}",
    `http://localhost${path}`,
  ];
  if (body)
    args.push(
      "--http1.1",
      "-H",
      "Transfer-Encoding: chunked",
      "-H",
      "X-Rikaz-Peer-IP: 127.0.0.1",
      "-H",
      "Content-Type: application/json",
      "--data-binary",
      "@" + body,
    );
  const p = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const code = Number(await new Response(p.stdout).text());
  await p.exited;
  return code;
}
try {
  const dir = join(root, "credentials");
  mkdirSync(dir, { mode: 0o700 });
  writeFileSync(join(dir, "supabase-key"), "synthetic-local-only", {
    mode: 0o600,
  });
  const env = {
    BANK_ISOLATED: "1",
    BANK_ENVIRONMENT: "test",
    SUPABASE_URL: api.url.origin,
    CREDENTIALS_DIRECTORY: dir,
    BANK_ENABLED: "1",
    BANK_SOCKET: join(root, "gateway.sock"),
    BANK_HEARTBEAT: join(root, "heartbeat.json"),
  };
  const gateway = await start("/tmp/p89-final/bundle/gateway.js", env);
  for (let i = 0; i < 100 && !existsSync(env.BANK_SOCKET); i++) await Bun.sleep(50);
  check(
    "PACKAGE_GATEWAY",
    "Updated actual gateway starts on a Unix socket",
    existsSync(env.BANK_SOCKET),
  );
  check(
    "PACKAGE_HEALTH",
    "Updated gateway reads ready health",
    (await call(env.BANK_SOCKET, "/healthz")) === 200,
  );
  const before = rss(gateway.pid);
  const body = join(root, "large.json");
  writeFileSync(body, "x".repeat(262145));
  check(
    "A083_INPUT",
    "Chunked over-limit body is refused by updated compiled gateway",
    (await call(env.BANK_SOCKET, "/api/public/bank/notify/" + token, body)) === 413,
  );
  const after = rss(gateway.pid);
  check(
    "A083_GATEWAY_RSS",
    "Local gateway RSS remains below its systemd 256MiB cap",
    before > 0 && after > 0 && Math.max(before, after) < 256 * 1024 * 1024,
    {
      beforeBytes: before,
      afterBytes: after,
      capBytes: 256 * 1024 * 1024,
      realVps: false,
    },
  );
  const worker = await start("/tmp/p89-final/bundle/worker.js", {
    ...env,
    BANK_ENABLED: "0",
  });
  for (let i = 0; i < 100 && !existsSync(env.BANK_HEARTBEAT); i++) await Bun.sleep(50);
  const memory = rss(worker.pid);
  check(
    "A083_WORKER_RSS",
    "Actual paused daemon heartbeat and RSS below 256MiB",
    existsSync(env.BANK_HEARTBEAT) && memory > 0 && memory < 256 * 1024 * 1024,
    { rssBytes: memory, capBytes: 256 * 1024 * 1024, realVps: false },
  );
  const release = join(root, "releases", "limited");
  mkdirSync(join(release, "ops/banking-vps"), { recursive: true });
  const artifacts = [
    ["gateway.mjs", "/tmp/p89-final/bundle/gateway.js"],
    ["worker.mjs", "/tmp/p89-final/bundle/worker.js"],
    ["database.mjs", "ops/banking-vps/database.mjs"],
  ];
  const checksums = artifacts.map(([name, source]) => {
    const bytes = readFileSync(source);
    writeFileSync(join(release, "ops/banking-vps", name), bytes);
    return createHash("sha256").update(bytes).digest("hex") + "  ops/banking-vps/" + name;
  });
  writeFileSync(join(release, "COMPATIBLE-P89-LIMITED-IDENTITY"), checksums.join("\n") + "\n");
  symlinkSync("unchanged", join(root, "current"));
  writeFileSync(join(root, "financial.json"), "original-financial-fixture");
  const rollback = Bun.spawn(["bash", "ops/banking-vps/bin/rollback.sh", "limited"], {
    env: { ...process.env, BANK_ISOLATED: "1", BANK_RELEASE_ROOT: root },
    stdout: "pipe",
    stderr: "pipe",
  });
  check(
    "A089",
    "Rollback accepts exact current limited-identity bundle and preserves finance",
    (await rollback.exited) === 0 &&
      readlinkSync(join(root, "current")) === release &&
      readFileSync(join(root, "financial.json"), "utf8") === "original-financial-fixture",
  );
  gateway.kill("SIGTERM");
  await gateway.exited;
  rmSync(env.BANK_SOCKET, { force: true });
  await start(join(root, "current", "ops/banking-vps/gateway.mjs"), {
    ...env,
    BANK_ENABLED: "0",
  });
  for (let i = 0; i < 100 && !existsSync(env.BANK_SOCKET); i++) await Bun.sleep(50);
  check(
    "A088",
    "Rolled-back approved bundle restarts paused, not active",
    (await call(env.BANK_SOCKET, "/healthz")) === 503,
  );
  console.log(
    JSON.stringify(
      {
        passed: results.length,
        failed: 0,
        environment: "isolated local compiled Bun processes",
        results,
      },
      null,
      2,
    ),
  );
} catch (e) {
  console.error(
    JSON.stringify(
      {
        passed: results.filter((x) => x.passed).length,
        failed: 1,
        results,
        error: e.message,
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
} finally {
  for (const p of processes) {
    try {
      p.kill("SIGTERM");
      await p.exited;
    } catch {}
  }
  api.stop(true);
  rmSync(root, { recursive: true, force: true });
}
