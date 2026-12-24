import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  chmodSync,
  readFileSync,
  existsSync,
  symlinkSync,
  readlinkSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
import { configuration, readCredential, rpcClient } from "../ops/banking-vps/runtime.mjs";
import { workerCycle } from "../ops/banking-vps/worker.mjs";
import { gatewayHandler } from "../ops/banking-vps/gateway.mjs";
import { PGlite } from "@electric-sql/pglite";
const root = mkdtempSync(join(tmpdir(), "bank88-")),
  results = [];
const check = (id, ok) => {
  results.push({ id, passed: !!ok });
  if (!ok) throw new Error(id);
};
let gateway, worker, api;
const processes = [];
async function start(file, env) {
  const p = Bun.spawn(["bun", file], {
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  processes.push(p);
  return p;
}
async function curl(socket, path, body, headers = {}) {
  const args = [
    "curl",
    "--silent",
    "--max-time",
    "5",
    "--unix-socket",
    socket,
    "-w",
    "\n%{http_code}",
    `http://localhost${path}`,
  ];
  if (body !== undefined) args.push("-X", "POST", "--data-binary", body);
  for (const [k, v] of Object.entries(headers)) args.push("-H", `${k}: ${v}`);
  const p = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
  const text = await new Response(p.stdout).text();
  await p.exited;
  return { status: Number(text.trim().split("\n").at(-1)), text };
}
try {
  const creds = join(root, "creds");
  mkdirSync(creds, { mode: 0o700 });
  writeFileSync(join(creds, "supabase-key"), "synthetic-service-key", {
    mode: 0o600,
  });
  let page = 0,
    count = 0,
    delivery = false,
    paused = false;
  const token = "00000000-0000-0000-0000-000000000088",
    key = "synthetic-notification-key";
  api = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const name = new URL(req.url).pathname.split("/").at(-1);
      const args = await req.json();
      let data = null;
      switch (name) {
        case "_bank_notify_lookup":
          data = {
            connection_id: token,
            bank_code: "MOCK",
            environment: "test",
            paused,
            inbound: ["127.0.0.1/32"],
            key,
          };
          break;
        case "_bank_notify_reject":
          break;
        case "_bank_notify_ingest":
          data = {
            status: delivery ? "duplicate" : "accepted",
            created: delivery ? 0 : 1,
            duplicates: delivery ? 1 : 0,
            review: 0,
            reversals: 0,
          };
          delivery = true;
          break;
        case "_bank_sync_tick":
          data = 0;
          break;
        case "_bank_sync_claim":
          data = page
            ? null
            : {
                id: token,
                connection_id: token,
                account_id: token,
                environment: "test",
                lease_token: token,
                cursor: null,
                page_no: 0,
                attempt: 1,
                from_date: "2026-12-01",
                to_date: "2026-12-10",
              };
          break;
        case "_bank_sync_runtime":
          data = {
            iban: "TEST",
            currency: "SAR",
            bank_code: "MOCK",
            runtime: { environment: "test", kind: "mock" },
            fixture: {
              transactions: [
                {
                  bankTxnId: "persisted-id",
                  amount: "1.01",
                  currency: "SAR",
                  direction: "in",
                  account: { iban: "TEST" },
                  source: "mock",
                  raw: {},
                },
              ],
              page_size: 2,
              delay_ms: 0,
              fail_attempts: 0,
            },
          };
          break;
        case "_bank_sync_commit":
          if (args._page !== page)
            return Response.json({ message: "bank_sync:lease_lost" }, { status: 409 });
          page++;
          count += args._txns.length;
          data = { job: token, state: "completed", created: 1, duplicates: 0 };
          break;
        default:
          return Response.json({ message: "forbidden" }, { status: 403 });
      }
      return Response.json(data);
    },
  });
  const env = {
    BANK_ENVIRONMENT: "test",
    BANK_ISOLATED: "1",
    SUPABASE_URL: api.url.origin,
    CREDENTIALS_DIRECTORY: creds,
    BANK_ENABLED: "1",
    BANK_SOCKET: join(root, "gateway.sock"),
    BANK_HEARTBEAT: join(root, "worker.json"),
    BANK_WORKER_ONCE: "1",
  };
  check(
    "P88-01 default production refused",
    (() => {
      try {
        configuration({ ...env, BANK_ENVIRONMENT: "production" });
        return false;
      } catch {
        return true;
      }
    })(),
  );
  check(
    "P88-02 nonapproved backend refused",
    (() => {
      try {
        configuration({ ...env, SUPABASE_URL: "https://bank.invalid" });
        return false;
      } catch {
        return true;
      }
    })(),
  );
  chmodSync(join(creds, "supabase-key"), 0o644);
  check(
    "P88-03 credential permissions enforced",
    (() => {
      try {
        readCredential(join(creds, "supabase-key"));
        return false;
      } catch {
        return true;
      }
    })(),
  );
  chmodSync(join(creds, "supabase-key"), 0o600);
  check("P88-04 defaults paused", !configuration({ ...env, BANK_ENABLED: "0" }).enabled);
  let stopped = false,
    commits = 0;
  const stoppedRpc = async (name) => {
    if (name === "_bank_sync_tick") return 0;
    if (name === "_bank_sync_claim")
      return { id: token, lease_token: token, page_no: 0, attempt: 1 };
    if (name === "_bank_sync_runtime") {
      stopped = true;
      return {
        iban: "TEST",
        currency: "SAR",
        bank_code: "MOCK",
        runtime: { environment: "test" },
        fixture: null,
      };
    }
    if (name === "_bank_sync_commit") commits++;
    return null;
  };
  check(
    "P88-20 in-flight local stop fences commit",
    (await workerCycle(configuration(env), stoppedRpc, () => stopped).then(
      () => false,
      () => true,
    )) && commits === 0,
  );
  let calls = 0;
  const pausedResponse = await gatewayHandler(
    configuration(env),
    async () => {
      calls++;
      return null;
    },
    () => true,
  )(
    new Request("http://localhost/api/public/bank/notify/" + token, {
      method: "POST",
    }),
  );
  check(
    "P88-21 local stop refuses gateway before RPC",
    pausedResponse.status === 503 && calls === 0,
  );
  const rpc = rpcClient(configuration(env));
  check(
    "P88-05 restricted RPC dispatch",
    await rpc("sf_collect", {}).then(
      () => false,
      () => true,
    ),
  );
  gateway = await start(process.env.BANK_VPS_GATEWAY_ENTRY ?? "ops/banking-vps/gateway.mjs", env);
  for (let i = 0; i < 100 && !existsSync(env.BANK_SOCKET); i++) await Bun.sleep(50);
  check("P88-06 gateway real process starts", existsSync(env.BANK_SOCKET));
  check("P88-07 health ready", (await curl(env.BANK_SOCKET, "/healthz")).status === 200);
  const body = '{"transactions":[]}',
    ts = String(Math.floor(Date.now() / 1000));
  const headers = {
    "Content-Type": "application/json",
    "X-Rikaz-Delivery": token,
    "X-Rikaz-Timestamp": ts,
    "X-Rikaz-Signature":
      "sha256=" + createHmac("sha256", key).update(`${ts}.${body}`).digest("hex"),
    "X-Rikaz-Peer-IP": "127.0.0.1",
  };
  const first = await curl(env.BANK_SOCKET, `/api/public/bank/notify/${token}`, body, headers);
  check(
    "P88-08 shared handler signed ingest",
    first.status === 200 && first.text.includes("accepted"),
  );
  const replay = await curl(env.BANK_SOCKET, `/api/public/bank/notify/${token}`, body, headers);
  check("P88-09 replay retained", replay.status === 200 && replay.text.includes("duplicate"));
  paused = true;
  check(
    "P88-10 paused connection 503",
    (await curl(env.BANK_SOCKET, `/api/public/bank/notify/${token}`, body, headers)).status === 503,
  );
  paused = false;
  check(
    "P88-11 peer spoof denied",
    (
      await curl(env.BANK_SOCKET, `/api/public/bank/notify/${token}`, body, {
        ...headers,
        "X-Rikaz-Peer-IP": "192.0.2.9",
        "CF-Connecting-IP": "127.0.0.1",
      })
    ).status === 403,
  );
  worker = await start(process.env.BANK_VPS_WORKER_ENTRY ?? "ops/banking-vps/worker.mjs", env);
  check(
    "P88-12 daemon commits through current engine",
    (await worker.exited) === 0 && page === 1 && count === 1,
  );
  worker = await start(process.env.BANK_VPS_WORKER_ENTRY ?? "ops/banking-vps/worker.mjs", env);
  check("P88-13 restarted daemon no repeat", (await worker.exited) === 0 && count === 1);
  check(
    "P88-14 heartbeat readable",
    JSON.parse(readFileSync(env.BANK_HEARTBEAT)).state === "processed",
  );
  writeFileSync(
    join(root, "worker.json"),
    JSON.stringify({ at: "2000-01-01T00:00:00Z", state: "processed" }),
  );
  const health = Bun.spawn(["bash", "ops/banking-vps/bin/health.sh"], {
    env: { ...process.env, BANK_HEARTBEAT: env.BANK_HEARTBEAT },
    stdout: "pipe",
  });
  check("P88-15 stale heartbeat rejected", (await health.exited) !== 0);

  const nginxBinary = process.env.BANK_NGINX_BINARY ?? "nginx",
    tls = join(root, "tls");
  mkdirSync(tls);
  async function openssl(...args) {
    const p = Bun.spawn(["openssl", ...args], {
      cwd: tls,
      stdout: "pipe",
      stderr: "pipe",
    });
    await new Response(p.stderr).text();
    if ((await p.exited) !== 0) throw new Error("synthetic_certificate_failed");
  }
  await openssl(
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    "ca.key",
    "-out",
    "ca.crt",
    "-days",
    "2",
    "-subj",
    "/CN=Synthetic CA",
    "-addext",
    "basicConstraints=critical,CA:TRUE",
    "-addext",
    "keyUsage=critical,keyCertSign,cRLSign",
  );
  for (const name of ["server", "client"]) {
    await openssl(
      "req",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-keyout",
      name + ".key",
      "-out",
      name + ".csr",
      "-subj",
      "/CN=localhost",
    );
    writeFileSync(
      join(tls, name + ".ext"),
      "subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth,clientAuth\n".replaceAll(
        "\\n",
        "\n",
      ),
    );
    await openssl(
      "x509",
      "-req",
      "-in",
      name + ".csr",
      "-CA",
      "ca.crt",
      "-CAkey",
      "ca.key",
      "-CAcreateserial",
      "-days",
      "2",
      "-out",
      name + ".crt",
      "-extfile",
      name + ".ext",
    );
    chmodSync(join(tls, name + ".key"), 0o600);
  }
  writeFileSync(join(root, "ips.conf"), "allow 127.0.0.1; deny all;");
  let nginxConfig = readFileSync("ops/banking-vps/nginx/banking.conf.example", "utf8")
    .replace("listen 443 ssl;", "listen 127.0.0.1:18488 ssl;")
    .replace("bank-gateway.invalid", "localhost")
    .replace("/etc/rikaz-bank/tls/server-fullchain.pem", join(tls, "server.crt"))
    .replace("/etc/rikaz-bank/tls/server-key.pem", join(tls, "server.key"))
    .replace("/etc/rikaz-bank/tls/bank-client-ca.pem", join(tls, "ca.crt"))
    .replace("/etc/rikaz-bank/approved-inbound-ips.conf", join(root, "ips.conf"))
    .replace("/run/rikaz-bank/gateway.sock", env.BANK_SOCKET);
  nginxConfig = `user root; daemon off; pid ${root}/nginx.pid; error_log /dev/null crit; events {} http { client_body_temp_path ${root}/body; ${nginxConfig} }`;
  writeFileSync(join(root, "nginx.conf"), nginxConfig);
  const syntax = Bun.spawn([nginxBinary, "-t", "-c", join(root, "nginx.conf"), "-p", root], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const nginxError = await new Response(syntax.stderr).text();
  if ((await syntax.exited) !== 0) console.error(nginxError);
  check("P88-23 nginx configuration valid", (await syntax.exited) === 0);
  const ng = Bun.spawn([nginxBinary, "-c", join(root, "nginx.conf"), "-p", root], {
    stdout: "pipe",
    stderr: "pipe",
  });
  processes.push(ng);
  await Bun.sleep(300);
  async function httpsCall(cert) {
    const args = [
      "curl",
      "--silent",
      "--max-time",
      "5",
      "--cacert",
      join(tls, "ca.crt"),
      "-w",
      "\n%{http_code}",
      `https://localhost:18488/api/public/bank/notify/${token}`,
      "--data-binary",
      body,
    ];
    if (cert) args.push("--cert", join(tls, "client.crt"), "--key", join(tls, "client.key"));
    for (const [k, v] of Object.entries(headers)) args.push("-H", `${k}: ${v}`);
    const p = Bun.spawn(args, { stdout: "pipe", stderr: "pipe" });
    const text = await new Response(p.stdout).text();
    await p.exited;
    return Number(text.trim().split("\n").at(-1));
  }
  check("P88-24 real HTTPS mTLS nginx gateway ingest", (await httpsCall(true)) === 200);
  check("P88-25 nginx missing client certificate refused", (await httpsCall(false)) !== 200);
  ng.kill("SIGTERM");
  await ng.exited;

  gateway.kill("SIGTERM");
  await gateway.exited;
  rmSync(env.BANK_SOCKET, { force: true });
  gateway = await start(process.env.BANK_VPS_GATEWAY_ENTRY ?? "ops/banking-vps/gateway.mjs", {
    ...env,
    BANK_ENABLED: "0",
  });
  for (let i = 0; i < 100 && !existsSync(env.BANK_SOCKET); i++) await Bun.sleep(50);
  check("P88-16 restart paused", (await curl(env.BANK_SOCKET, "/healthz")).status === 503);
  const releases = join(root, "releases");
  mkdirSync(releases);
  mkdirSync(join(releases, "new"));
  const previousBuild = Bun.spawn(
    ["bash", "ops/banking-vps/bin/build-package.sh", join(releases, "old")],
    {
      env: {
        ...process.env,
        BANK_SOURCE_COMMIT:
          process.env.BANK_SOURCE_COMMIT ?? "0000000000000000000000000000000000000088",
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  await Promise.all([
    new Response(previousBuild.stdout).text(),
    new Response(previousBuild.stderr).text(),
  ]);
  check(
    "P88-26 previous compatible release compiles",
    (await previousBuild.exited) === 0 &&
      existsSync(join(releases, "old", "COMPATIBLE-P89-LIMITED-IDENTITY")),
  );
  symlinkSync(join(releases, "new"), join(root, "current"));
  writeFileSync(join(root, "finance.json"), '{"receipt":"original","amount":"10000.00"}');
  const original = readFileSync(join(root, "finance.json"), "utf8");
  const rollback = Bun.spawn(["bash", "ops/banking-vps/bin/rollback.sh", "old"], {
    env: { ...process.env, BANK_ISOLATED: "1", BANK_RELEASE_ROOT: root },
    stdout: "pipe",
  });
  check(
    "A089 compatible code rollback",
    (await rollback.exited) === 0 && readlinkSync(join(root, "current")) === join(releases, "old"),
  );
  check(
    "A088 financial fixture unchanged on rollback",
    readFileSync(join(root, "finance.json"), "utf8") === original,
  );
  gateway.kill("SIGTERM");
  await gateway.exited;
  rmSync(env.BANK_SOCKET, { force: true });
  gateway = await start(join(root, "current", "ops/banking-vps/gateway.mjs"), {
    ...env,
    BANK_ENABLED: "0",
  });
  for (let i = 0; i < 100 && !existsSync(env.BANK_SOCKET); i++) await Bun.sleep(50);
  check(
    "P88-27 rolled-back release runs paused",
    (await curl(env.BANK_SOCKET, "/healthz")).status === 503 &&
      readFileSync(join(root, "finance.json"), "utf8") === original,
  );
  const blocked = Bun.spawn(["bash", "ops/banking-vps/bin/rollback.sh", "../bad"], {
    env: { ...process.env, BANK_ISOLATED: "1", BANK_RELEASE_ROOT: root },
    stdout: "pipe",
  });
  check("P88-17 rollback path traversal refused", (await blocked.exited) !== 0);
  // Execute the actual staged scheduler migration in a local PostgreSQL engine, not the shared database.
  const db = new PGlite();
  await db.exec(
    `create table bank_sync_schedules(connection_id uuid primary key,enabled boolean,interval_minutes int,next_run_at timestamptz,certificate_warning_days int);create table bank_connections(id uuid,org_id uuid,environment text,config_revision int,cert_fingerprint text,cert_expires_at date);create table bank_connection_accounts(connection_id uuid,account_id uuid);create table organizations(id uuid,is_active boolean);create table bank_sync_jobs(id uuid default gen_random_uuid(),connection_id uuid,account_id uuid,org_id uuid,environment text,origin text,config_revision int,from_date date,to_date date,state text default 'queued');create unique index one_live on bank_sync_jobs(account_id,environment) where state in('queued','running','retry','paused');create table bank_sync_events(job_id uuid,org_id uuid,action text);create table bank_sync_alerts(connection_id uuid,org_id uuid,kind text,code text,dedupe_key text,unique(connection_id,dedupe_key));create function _bank_halted() returns boolean language sql as 'select false';create function _bank_sync_allowed(uuid,uuid,text) returns boolean language sql as 'select true';insert into bank_connections values('${token}','${token}','test',1,null,null);insert into organizations values('${token}',true);insert into bank_connection_accounts values('${token}','${token}');insert into bank_sync_schedules values('${token}',true,1,now()-interval '400 days',30);`,
  );
  await db.exec(readFileSync("db/banking-phase88-catchup.sql", "utf8"));
  await db.exec(`update bank_sync_schedules set coverage_start=current_date-400;`);
  await db.exec(
    "select _bank_sync_tick('test'); update bank_sync_schedules set next_run_at=now()-interval '1 second';select _bank_sync_tick('test');",
  );
  check(
    "P88-22 live backfill prevents overlapping job",
    (await db.query("select count(*)::int n from bank_sync_jobs")).rows[0].n === 1,
  );
  await db.exec("delete from bank_sync_jobs;");
  let windows = [];
  for (let i = 0; i < 6; i++) {
    await db.exec(
      `update bank_sync_schedules set next_run_at=now()-interval '1 second';select _bank_sync_tick('test');`,
    );
    const r = await db.query(
      `select from_date::text f,to_date::text t,to_date-from_date days from bank_sync_jobs where state='queued'`,
    );
    check(`P88-catchup-${i} bounded window`, r.rows.length === 1 && r.rows[0].days <= 93);
    windows.push(r.rows[0]);
    await db.exec(`update bank_sync_jobs set state='completed' where state='queued';`);
  }
  check(
    "P88-18 outage 400 days continuous",
    windows.every((w, i) => i === 0 || w.f <= windows[i - 1].t) &&
      windows.at(-1).t === new Date().toISOString().slice(0, 10),
  );
  const before = await db.query("select count(*)::int n from bank_sync_jobs");
  await db.exec("select _bank_sync_tick('production');");
  const after = await db.query("select count(*)::int n from bank_sync_jobs");
  check("A087 production scheduler closed", before.rows[0].n === after.rows[0].n);
  await db.exec("begin; update bank_sync_jobs set state='failed'; rollback;");
  check(
    "P88-19 transaction rollback preserves jobs",
    (await db.query("select count(*)::int n from bank_sync_jobs where state='failed'")).rows[0]
      .n === 0,
  );
  await db.close();
  console.log(JSON.stringify({ passed: results.length, failed: 0, results }, null, 2));
} catch (e) {
  console.error(
    JSON.stringify({
      passed: results.filter((x) => x.passed).length,
      failed: 1,
      results,
      error: e.message,
    }),
  );
  process.exitCode = 1;
} finally {
  for (const p of processes) {
    try {
      p.kill("SIGTERM");
      await p.exited;
    } catch {}
  }
  api?.stop(true);
  rmSync(root, { recursive: true, force: true });
}
