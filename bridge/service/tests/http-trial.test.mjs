import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Store, decodeAttlog } from "../core.mjs";
import { HttpTrial } from "../http-trial.mjs";
import { ipPilotActive } from "../ip-adms.mjs";
const stamp = (n) => new Date(n + 10800000).toISOString().slice(0, 19).replace("T", " ");
function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "http-isolation-")),
    main = path.join(directory, "main.sqlite"),
    store = new Store(main),
    org = store.saveOrg({ name: "Isolated trial fixture" }),
    site = store.saveSite({
      org_id: org.id,
      name: "Temporary test site",
      mode: "local",
      active: true,
    }),
    device = store.saveDevice({
      org_id: org.id,
      site_id: site.id,
      name: "Temporary native device",
      serial_no: "ISOTRIAL01",
      model: "Synthetic",
      active: true,
    }),
    now = Date.now();
  const config = {
    storage_only: true,
    delivery_enabled: false,
    delivery_url: null,
    ip_adms: {
      enabled: true,
      accept_records: true,
      unencrypted_risk_accepted: true,
      isolation_required: true,
      approved_at: new Date(now - 5000).toISOString(),
      expires_at: new Date(now + 60000).toISOString(),
      device_id: device.id,
      serial_no: device.serial_no,
      site_id: site.id,
      device_epoch: device.epoch,
      allowed_sources: ["203.0.113.8/32"],
      trial: {
        enabled: true,
        storage: "separate_sqlite",
        session_id: crypto.randomUUID(),
        directory,
        expected_pin: "2184",
      },
    },
  };
  return { directory, main, store, device, config, now };
}
function cleanup(f, t) {
  t?.closeDatabase();
  f.store.close();
  fs.rmSync(f.directory, { recursive: true, force: true });
}
test("separate trial DB preserves old records, candidates and invalid/future clocks without ordinary events or outbox", () => {
  const f = fixture(),
    t = new HttpTrial(f.config),
    body = [
      `2184\t${stamp(f.now - 86400000)}\t0\t1\t0`,
      `2184\t${stamp(f.now)}\t0\t1\t0`,
      `8\t${stamp(f.now + 300000)}\t0\t1\t0`,
      "9\t2026-02-31 13:00:00",
    ].join("\n");
  try {
    const rows = decodeAttlog(body, f.device, f.now);
    assert.equal(t.receive(f.device, rows, body, f.now, () => f.now).inserted, 4);
    const s = t.snapshot(f.now);
    assert.deepEqual(s.counts, { historical: 1, window_candidate: 1, clock_review: 2 });
    assert.equal(s.confirmed, null);
    assert.equal(s.delivery_to_rikaz, false);
    assert.equal(f.store.db.prepare("SELECT count(*)n FROM bridge_events").get().n, 0);
    assert.equal(f.store.db.prepare("SELECT count(*)n FROM bridge_outbox").get().n, 0);
    assert.equal(t.db.prepare("SELECT body FROM payloads").get().body, body);
  } finally {
    cleanup(f, t);
  }
});
test("exact repeats are durable across restart and rejected expiry rolls back payloads and receipts", () => {
  const f = fixture();
  let t = new HttpTrial(f.config);
  const body = `2184\t${stamp(f.now)}\t0\t1\t0`,
    rows = decodeAttlog(body, f.device, f.now);
  try {
    assert.equal(t.receive(f.device, rows, body, f.now, () => f.now).inserted, 1);
    t.closeDatabase();
    t = new HttpTrial(f.config);
    assert.equal(t.receive(f.device, rows, body, f.now, () => f.now).duplicates, 1);
    assert.equal(t.snapshot(f.now).duplicate_rows, 1);
    const other = `2184\t${stamp(f.now + 1000)}\t0\t1\t0`;
    assert.throws(
      () =>
        t.receive(
          f.device,
          decodeAttlog(other, f.device, f.now),
          other,
          f.now,
          () => f.now + 120000,
        ),
      /http_pilot_expired/,
    );
    assert.equal(t.db.prepare("SELECT count(*)n FROM trial_events").get().n, 1);
    assert.equal(t.db.prepare("SELECT count(*)n FROM payloads").get().n, 1);
    assert.equal(t.db.prepare("SELECT count(*)n FROM receipts").get().n, 2);
    assert.equal(t.db.prepare("pragma integrity_check").get().integrity_check, "ok");
  } finally {
    cleanup(f, t);
  }
});
test("the expected PIN does not turn an old record into a confirmed test and human confirmation needs a prompt", () => {
  const f = fixture(),
    t = new HttpTrial(f.config),
    body = `2184\t${stamp(f.now - 86400000)}\n2184\t${stamp(f.now)}`;
  try {
    t.receive(f.device, decodeAttlog(body, f.device, f.now), body, f.now, () => f.now);
    let s = t.snapshot(f.now);
    assert.throws(
      () => t.confirm(s.candidates[0].event_id, "Synthetic user time", f.now),
      /test_confirmation_refused/,
    );
    t.markPrompt(f.now - 2000);
    assert.throws(
      () => t.confirm(s.historical_sample[0].event_id, "Synthetic user time", f.now),
      /test_confirmation_refused/,
    );
    s = t.confirm(s.candidates[0].event_id, "Synthetic user time", f.now);
    assert.equal(s.confirmed.event.pin, "2184");
    t.close("test-end", f.now);
    assert.equal(t.snapshot(f.now).active, false);
    assert.throws(
      () => t.receive(f.device, decodeAttlog(body, f.device, f.now), body, f.now, () => f.now),
      /http_pilot_expired/,
    );
  } finally {
    cleanup(f, t);
  }
});
test("requiring isolation fails closed when its session configuration is missing", () => {
  const f = fixture();
  try {
    assert.equal(ipPilotActive(f.config, f.now), true);
    delete f.config.ip_adms.trial;
    assert.equal(ipPilotActive(f.config, f.now), false);
  } finally {
    cleanup(f);
  }
});
test("actual HTTP listener acknowledges only the isolated durable store and dashboard protects its trial view", async () => {
  const f = fixture();
  f.store.close();
  let child;
  async function port() {
    const s = http.createServer();
    await new Promise((r) => s.listen(0, "127.0.0.1", r));
    const n = s.address().port;
    await new Promise((r) => s.close(r));
    return n;
  }
  const password = crypto.randomBytes(32).toString("hex"),
    salt = crypto.randomBytes(16).toString("hex"),
    secret = crypto.randomBytes(32).toString("hex"),
    config = {
      ...f.config,
      intake_enabled: true,
      transport_approved: true,
      bind_host: "127.0.0.1",
      trusted_proxies: ["127.0.0.1/32"],
      admin_port: await port(),
      intake_port: await port(),
      admin_username: "fixture",
      admin_hash:
        salt + ":" + crypto.scryptSync(password, Buffer.from(salt, "hex"), 64).toString("hex"),
      public_origin: "https://isolated.invalid",
      database_file: f.main,
      keys_file: path.join(f.directory, "keys.json"),
    };
  fs.writeFileSync(
    config.keys_file,
    JSON.stringify({
      csrf_key: "test-fixture-unused",
      registry_key: "test-fixture-unused",
      transport_proxy_secret: secret,
      devices: {},
    }),
  );
  const cfg = path.join(f.directory, "config.json");
  fs.writeFileSync(cfg, JSON.stringify(config));
  child = spawn(process.execPath, [fileURLToPath(new URL("../adms-bridge.mjs", import.meta.url))], {
    env: { ...process.env, BRIDGE_CONFIG: cfg },
    stdio: "ignore",
  });
  try {
    for (let n = 0; n < 100; n++) {
      try {
        if ((await fetch(`http://127.0.0.1:${config.admin_port}/healthz`)).ok) break;
      } catch {}
      if (child.exitCode !== null) throw Error("Isolated service exited");
      await new Promise((r) => setTimeout(r, 30));
    }
    const admin = `http://127.0.0.1:${config.admin_port}`,
      url = `http://127.0.0.1:${config.intake_port}/iclock/cdata?SN=ISOTRIAL01&table=ATTLOG`,
      headers = {
        "x-adms-transport": "ip-http",
        "x-adms-proxy-key": secret,
        "x-adms-https": "off",
        "x-real-ip": "203.0.113.8",
      },
      body = `2184\t${stamp(f.now - 86400000)}\n2184\t${stamp(f.now)}`;
    let r = await fetch(url, { method: "POST", headers, body });
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "OK: 2");
    r = await fetch(url, { method: "POST", headers, body });
    assert.equal(r.headers.get("x-bridge-new-rows"), "0");
    assert.equal((await fetch(admin + "/manage/api/trial")).status, 401);
    const s = await (
      await fetch(admin + "/manage/api/trial", {
        headers: {
          Authorization: "Basic " + Buffer.from("fixture:" + password).toString("base64"),
        },
      })
    ).json();
    assert.equal(s.counts.historical, 1);
    assert.equal(s.counts.window_candidate, 1);
    assert.equal(s.duplicate_rows, 2);
    assert.equal(s.confirmed, null);
    const main = new Store(f.main);
    assert.equal(main.db.prepare("SELECT count(*)n FROM bridge_events").get().n, 0);
    assert.equal(main.db.prepare("SELECT count(*)n FROM bridge_outbox").get().n, 0);
    assert.equal(main.db.prepare("SELECT count(*)n FROM bridge_attempts").get().n, 0);
    main.close();
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGTERM");
      await new Promise((r) => child.once("exit", r));
    }
    fs.rmSync(f.directory, { recursive: true, force: true });
  }
});

test("observed MB2000 trailing-tab padding preserves full data tuple and deduplicates with unpadded rows", () => {
  const f = fixture();
  try {
    const body = `2184\t${stamp(f.now)}\t0\t15\t0\t0\t0\t0\t0\t0`,
      a = decodeAttlog(body, f.device, f.now)[0],
      b = decodeAttlog(body + "\t", f.device, f.now)[0];
    assert.equal(a.fingerprint, b.fingerprint);
    assert.equal(b.verification, "15");
    assert.throws(() => decodeAttlog(body + "\t7", f.device, f.now), /invalid_attendance_line/);
    const t = new HttpTrial(f.config);
    t.quarantine(body + "\t", "invalid_attendance_line", f.now);
    assert.equal(t.snapshot(f.now).quarantined_payloads, 1);
    t.receive(f.device, [b], body + "\t", f.now, () => f.now);
    assert.equal(t.snapshot(f.now).recovered_payloads, 1);
    assert.equal(t.snapshot(f.now).quarantined_payloads, 0);
    assert.equal(t.receive(f.device, [a], body, f.now, () => f.now).duplicates, 1);
    t.closeDatabase();
  } finally {
    cleanup(f);
  }
});

test("two user-confirmed attempts stay separate and exact replay does not create extra attempts", () => {
  const f = fixture(),
    t = new HttpTrial(f.config),
    body = `2184\t${stamp(f.now)}\n2184\t${stamp(f.now + 1000)}`;
  try {
    t.markPrompt(f.now - 2000);
    const rows = decodeAttlog(body, f.device, f.now);
    t.receive(f.device, rows, body, f.now, () => f.now);
    let s = t.snapshot(f.now);
    assert.equal(s.candidates.length, 2);
    s = t.confirmMany(
      s.candidates.map((x) => x.event_id),
      "Synthetic user confirms two attempts",
      f.now,
    );
    assert.equal(s.confirmed.events.length, 2);
    assert.equal(t.receive(f.device, rows, body, f.now, () => f.now).inserted, 0);
    assert.equal(t.snapshot(f.now).total_events, 2);
    assert.throws(
      () =>
        t.confirmMany(
          [s.confirmed.events[0].event_id, s.confirmed.events[0].event_id],
          "Duplicate selection",
          f.now,
        ),
      /test_confirmation_refused/,
    );
  } finally {
    cleanup(f, t);
  }
});
