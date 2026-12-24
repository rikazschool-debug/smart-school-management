import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Store } from "../core.mjs";
import { ipPilotActive, authenticateIp, ipPreparation } from "../ip-adms.mjs";
import { connectionStatus } from "../device-connection.mjs";
function fixture(file = ":memory:") {
  const store = new Store(file),
    org = store.saveOrg({ name: "Isolated IP pilot" }),
    site = store.saveSite({
      org_id: org.id,
      name: "Synthetic local site",
      mode: "local",
      active: true,
    }),
    device = store.saveDevice({
      org_id: org.id,
      site_id: site.id,
      name: "Synthetic IP device",
      serial_no: "IPTEST01",
      model: "Synthetic observed ADMS",
      active: true,
    }),
    now = Date.now();
  const config = {
      intake_socket: "/run/bridge/intake.sock",
      storage_only: true,
      delivery_enabled: false,
      delivery_url: null,
      ip_adms: {
        enabled: true,
        device_id: device.id,
        serial_no: device.serial_no,
        device_epoch: device.epoch,
        site_id: site.id,
        server_ip: "2.25.3.1",
        server_port: 80,
        allowed_sources: ["203.0.113.4/32"],
        accept_records: false,
        unencrypted_risk_accepted: false,
        approved_at: null,
        expires_at: null,
        prepared_at: new Date(now).toISOString(),
      },
    },
    keys = {
      csrf_key: crypto.randomBytes(32).toString("hex"),
      registry_key: "unused-fixture",
      transport_proxy_secret: crypto.randomBytes(32).toString("hex"),
    };
  const req = {
      socket: {},
      headers: {
        "x-adms-proxy-key": keys.transport_proxy_secret,
        "x-adms-transport": "ip-http",
        "x-adms-https": "off",
        "x-real-ip": "203.0.113.4",
      },
    },
    url = new URL("http://isolated/iclock/cdata?SN=IPTEST01");
  return { store, org, site, device, config, keys, req, url, now };
}
test("IP pilot is opt-in, bounded to thirty minutes and cannot coexist with outbound delivery", () => {
  const f = fixture(),
    p = f.config.ip_adms;
  assert.equal(ipPilotActive(f.config), false);
  p.accept_records = true;
  assert.equal(ipPilotActive(f.config), false);
  p.unencrypted_risk_accepted = true;
  p.approved_at = new Date(f.now - 1000).toISOString();
  p.expires_at = new Date(f.now + 60000).toISOString();
  assert.equal(ipPilotActive(f.config, f.now), true);
  p.expires_at = new Date(f.now - 1).toISOString();
  assert.equal(ipPilotActive(f.config, f.now), false);
  p.expires_at = new Date(f.now + 1800000).toISOString();
  assert.equal(ipPilotActive(f.config, f.now), false);
  p.expires_at = new Date(f.now + 60000).toISOString();
  f.config.delivery_enabled = true;
  assert.equal(ipPilotActive(f.config, f.now), false);
  f.config.delivery_enabled = false;
  f.config.delivery_url = "https://not-permitted.invalid";
  assert.equal(ipPilotActive(f.config, f.now), false);
  f.store.close();
});
test("IP preparation identifies a separate numeric-IP server route and does not imply accepted records or real contact", () => {
  const f = fixture(),
    p = ipPreparation(f.config, f.device);
  assert.equal(p.server_ip, "2.25.3.1");
  assert.equal(p.server_port, 80);
  assert.equal(p.domain_name, false);
  assert.equal(p.transport, "HTTP");
  assert.equal(p.https, false);
  assert.equal(p.record_intake_enabled, false);
  assert.equal(f.store.device(f.device.id).last_seen, null);
  f.config.ip_adms.serial_no = "CHANGED";
  assert.equal(ipPreparation(f.config, f.device), null);
  f.store.close();
});
test("IP transport checks trusted edge, exact source, one serial and current device/site binding", () => {
  const f = fixture(),
    auth = () => authenticateIp(f.store, f.config, f.keys, f.req, f.url);
  assert.equal(auth().id, f.device.id);
  for (const h of ["x-adms-proxy-key", "x-adms-transport", "x-adms-https", "x-real-ip"]) {
    const v = f.req.headers[h];
    delete f.req.headers[h];
    assert.throws(auth);
    f.req.headers[h] = v;
  }
  f.req.socket.remoteAddress = "203.0.113.4";
  assert.throws(auth, /trusted_ip_transport_required/);
  delete f.req.socket.remoteAddress;
  f.req.headers["x-real-ip"] = "203.0.113.5";
  assert.throws(auth, /device_source_refused/);
  f.req.headers["x-real-ip"] = "203.0.113.4";
  f.url.searchParams.append("SN", "IPTEST01");
  assert.throws(auth, /device_binding_refused/);
  f.url.searchParams.delete("SN");
  f.url.searchParams.set("SN", "IPTEST01");
  f.config.ip_adms.allowed_sources = ["0.0.0.0/0"];
  assert.throws(auth, /device_source_refused/);
  f.config.ip_adms.allowed_sources = ["203.0.113.4/32"];
  f.config.ip_adms.device_epoch++;
  assert.throws(auth, /device_binding_refused/);
  f.store.close();
});
test("unit photographs plus actual observed ADMS can confirm ADMS without inventing firmware or TLS capability", () => {
  const f = fixture();
  f.config.intake_enabled = true;
  f.config.transport_approved = true;
  f.keys.devices = {};
  f.config.device_connection_evidence = {
    [f.device.id]: {
      serial_no: f.device.serial_no,
      model: f.device.model,
      firmware: null,
      adms_unit_observed: true,
      adms_support: "verified",
      support_evidence: "Synthetic unit evidence, not a real device",
      secure_transport_verified: false,
    },
  };
  const c = connectionStatus(f.store, f.config, f.keys, f.device.id);
  assert.equal(c.firmware, null);
  assert.equal(c.reason, "transport_unverified");
  assert.equal(c.checks.find((x) => x.key === "adms_support_verified").passed, true);
  assert.equal(c.settings, null);
  assert.equal(c.ip_preparation.server_port, 80);
  assert.equal(c.ip_preparation.record_intake_enabled, false);
  assert.equal(c.last_contact_at, null);
  f.store.close();
});
test("real HTTP service refuses receipts while paused; isolated approved pilot stores one durable event without duplicate or outbox", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ip-pilot-")),
    database = path.join(dir, "bridge.sqlite"),
    f = fixture(database);
  f.store.close();
  let child;
  async function port() {
    const s = http.createServer();
    await new Promise((r) => s.listen(0, "127.0.0.1", r));
    const p = s.address().port;
    await new Promise((r) => s.close(r));
    return p;
  }
  const salt = crypto.randomBytes(16).toString("hex"),
    password = crypto.randomBytes(32).toString("hex");
  const config = {
    ...f.config,
    intake_socket: null,
    bind_host: "127.0.0.1",
    admin_port: await port(),
    intake_port: await port(),
    trusted_proxies: ["127.0.0.1/32"],
    admin_username: "fixture",
    admin_hash:
      salt + ":" + crypto.scryptSync(password, Buffer.from(salt, "hex"), 64).toString("hex"),
    public_origin: "https://isolated.invalid",
    intake_enabled: true,
    transport_approved: true,
    keys_file: path.join(dir, "keys.json"),
    database_file: database,
  };
  const cfg = path.join(dir, "config.json");
  fs.writeFileSync(config.keys_file, JSON.stringify(f.keys));
  async function start() {
    fs.writeFileSync(cfg, JSON.stringify(config));
    child = spawn(
      process.execPath,
      [fileURLToPath(new URL("../adms-bridge.mjs", import.meta.url))],
      { env: { ...process.env, BRIDGE_CONFIG: cfg }, stdio: "ignore" },
    );
    for (let n = 0; n < 100; n++) {
      try {
        if ((await fetch(`http://127.0.0.1:${config.admin_port}/healthz`)).ok) return;
      } catch {}
      if (child.exitCode !== null) throw Error("Isolated IP service stopped");
      await new Promise((r) => setTimeout(r, 30));
    }
    throw Error("Isolated IP service timed out");
  }
  async function stop() {
    if (child?.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await new Promise((r) => child.once("exit", r));
    }
  }
  const url = `http://127.0.0.1:${config.intake_port}/iclock/cdata?SN=IPTEST01`,
    headers = f.req.headers,
    raw = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 19).replace("T", " "),
    body = "71\t" + raw + "\t0\t1\t0";
  try {
    await start();
    assert.equal((await fetch(url, { headers })).status, 503);
    assert.equal(
      (await fetch(url + "&table=ATTLOG", { method: "POST", headers, body })).status,
      503,
    );
    assert.equal(
      (await fetch(url, { headers: { ...headers, "x-real-ip": "203.0.113.5" } })).status,
      403,
    );
    let s = new Store(database);
    assert.equal(s.device(f.device.id).last_seen, null);
    assert.equal(s.db.prepare("SELECT count(*)n FROM errors").get().n, 0);
    assert.equal(s.db.prepare("SELECT count(*)n FROM bridge_events").get().n, 0);
    s.close();
    await stop();
    config.ip_adms.accept_records = true;
    config.ip_adms.unencrypted_risk_accepted = true;
    config.ip_adms.approved_at = new Date(Date.now() - 100).toISOString();
    config.ip_adms.expires_at = new Date(Date.now() + 60000).toISOString();
    await start();
    let r = await fetch(url, { headers });
    assert.equal(r.status, 200);
    assert.match(await r.text(), /GET OPTION FROM: IPTEST01/);
    r = await fetch(url + "&table=ATTLOG", { method: "POST", headers, body });
    assert.equal(await r.text(), "OK: 1");
    assert.equal(r.headers.get("x-bridge-new-rows"), "1");
    r = await fetch(url + "&table=ATTLOG", { method: "POST", headers, body });
    assert.equal(r.headers.get("x-bridge-new-rows"), "0");
    await stop();
    config.ip_adms.expires_at = new Date(Date.now() - 1).toISOString();
    await start();
    assert.equal((await fetch(url, { headers })).status, 503);
    s = new Store(database);
    assert.equal(s.db.prepare("SELECT count(*)n FROM bridge_events").get().n, 1);
    assert.equal(s.db.prepare("SELECT count(*)n FROM bridge_outbox").get().n, 0);
    assert.equal(s.db.prepare("SELECT count(*)n FROM bridge_attempts").get().n, 0);
    assert.ok(s.device(f.device.id).last_seen);
    assert.equal(s.db.prepare("pragma integrity_check").get().integrity_check, "ok");
    s.close();
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
