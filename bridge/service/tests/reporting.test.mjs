import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Store, decodeAttlog } from "../core.mjs";
import { HttpTrial } from "../http-trial.mjs";
import { buildReport } from "../reporting.mjs";
function fixture(n = 80) {
  const s = new Store(":memory:"),
    o = s.saveOrg({ name: "Synthetic report institution" }),
    site = s.saveSite({ org_id: o.id, name: "Synthetic report site", mode: "local", active: true }),
    d = s.saveDevice({
      org_id: o.id,
      site_id: site.id,
      name: "Synthetic device",
      model: "Synthetic ADMS",
      serial_no: "REPORT001",
      active: true,
    });
  const config = {
    intake_enabled: true,
    storage_only: true,
    delivery_enabled: false,
    delivery_url: null,
    admin_hash: "never-export-this-secret",
    managed_ingress: {
      enabled: true,
      server_ip: "2.25.3.1",
      http_port: 80,
      https_host: "attendance.kalmalki.com",
      https_port: 443,
    },
  };
  for (let i = 0; i < n; i++) {
    const now = Date.parse("2026-11-12T10:00:00Z") + i * 1000,
      raw = new Date(now + 10800000).toISOString().slice(0, 19).replace("T", " ");
    s.enqueue(d, decodeAttlog("000" + ((i % 4) + 1) + "\t" + raw + "\t0\t1", d, now), now, true);
  }
  const report = (params = {}, trial = null) =>
    buildReport(
      s,
      config,
      trial,
      new URL("http://fixture/manage/api/reports?" + new URLSearchParams(params)),
    );
  return { s, o, site, d, config, report };
}
test("attempt date filters follow the attempt time even when its event was received earlier", () => {
  const f = fixture(1);
  try {
    const e = f.s.db.prepare("SELECT event_id FROM bridge_events").get();
    f.s.db
      .prepare(
        "INSERT INTO bridge_attempts(event_id,attempted_at,finished_at,state,code)VALUES(?,?,?,?,?)",
      )
      .run(
        e.event_id,
        Date.parse("2026-11-14T10:00:00Z"),
        Date.parse("2026-11-14T10:00:01Z"),
        "held",
        "synthetic-only",
      );
    assert.equal(
      f.report({ dataset: "attempts", from: "2026-11-14", to: "2026-11-14" }).sections[0].total,
      1,
    );
    assert.equal(
      f.report({ dataset: "records", from: "2026-11-14", to: "2026-11-14" }).sections[0].total,
      0,
    );
    assert.equal(
      f.report({ dataset: "attempts", from: "2026-11-12", to: "2026-11-12" }).sections[0].total,
      0,
    );
  } finally {
    f.s.close();
  }
});
test("paginated full history and exports include rows beyond the old latest-60 summary, preserving literal PINs", () => {
  const f = fixture();
  try {
    assert.equal(f.s.summary(f.config, Date.now()).events.length, 60);
    const first = f.report({ dataset: "records", size: "25" }).sections[0];
    assert.equal(first.total, 80);
    assert.equal(first.rows.length, 25);
    const last = f.report({ dataset: "records", size: "25", page: "4" }).sections[0];
    assert.equal(last.rows.length, 5);
    const full = f.report({ dataset: "records", export: "1" }).sections[0];
    assert.equal(full.rows.length, 80);
    assert.equal(full.rows[0][3], "0004");
    assert.equal(full.rows.at(-1)[3], "0001");
    assert.equal(f.report({ dataset: "records", q: "' OR 1=1--" }).sections[0].total, 0);
    assert.equal(f.report({ dataset: "records", q: "0001" }).sections[0].total, 20);
  } finally {
    f.s.close();
  }
});
test("stats are true aggregates over the same selected scope and time, with no invented online devices", () => {
  const f = fixture();
  try {
    const o2 = f.s.saveOrg({ name: "Other synthetic institution" }),
      s2 = f.s.saveSite({
        org_id: o2.id,
        name: "Other synthetic site",
        mode: "local",
        active: true,
      }),
      d2 = f.s.saveDevice({
        org_id: o2.id,
        site_id: s2.id,
        name: "Other synthetic device",
        model: "Synthetic",
        serial_no: "REPORT002",
        active: true,
      });
    f.s.enqueue(
      d2,
      decodeAttlog("9\t2026-11-12 13:00:00", d2),
      Date.parse("2026-11-12T10:00:00Z"),
      true,
    );
    const r = f.report({
      dataset: "overview",
      org_id: f.o.id,
      from: "2026-11-12",
      to: "2026-11-12",
    });
    assert.equal(r.metrics.events, 80);
    assert.equal(r.metrics.devices, 1);
    assert.equal(r.metrics.users, 4);
    assert.equal(r.metrics.receiving, 0);
    assert.equal(r.metrics.online, 0);
    assert.equal(r.metrics.local, 80);
    assert.equal(r.metrics.pending, 0);
    assert.equal(
      r.metrics.trend.reduce((n, x) => n + x.count, 0),
      80,
    );
    assert.equal(r.metrics.by_site[0].records, 80);
    assert.equal(r.isolated_trial_excluded_from_metrics, true);
    assert.equal(
      f.report({ dataset: "overview", from: "2026-11-13", to: "2026-11-13" }).metrics.events,
      0,
    );
    assert.throws(
      () => f.report({ dataset: "records", org_id: f.o.id, site_id: s2.id }),
      /invalid_report_scope/,
    );
  } finally {
    f.s.close();
  }
});
test("Riyadh date boundaries are inclusive at local midnight and exclusive at the following midnight", () => {
  const f = fixture(0);
  try {
    for (const [i, time] of [
      "2026-11-11T20:59:59Z",
      "2026-11-11T21:00:00Z",
      "2026-11-12T20:59:59Z",
      "2026-11-12T21:00:00Z",
    ].entries())
      f.s.enqueue(
        f.d,
        decodeAttlog(String(i) + "\t2026-11-12 12:00:0" + i, f.d),
        Date.parse(time),
        true,
      );
    assert.equal(
      f.report({ dataset: "records", from: "2026-11-12", to: "2026-11-12" }).sections[0].total,
      2,
    );
    for (const params of [
      { from: "2026-02-30" },
      { from: "bad" },
      { to: "9999-99-99" },
      { from: "2026-11-12", to: "2026-11-11" },
      { size: "10000" },
      { page: "-1" },
      { dataset: "keys" },
      { org_id: "' OR true" },
      { state: "wrong" },
      { quality: "wrong" },
    ])
      assert.throws(() => f.report(params));
    assert.throws(
      () => buildReport(f.s, f.config, null, new URL("http://local/?dataset=records&dataset=all")),
      /invalid_report_query/,
    );
  } finally {
    f.s.close();
  }
});
test("export refuses oversize history instead of silently truncating it; pagination remains complete", () => {
  const f = fixture(0);
  try {
    f.s.db
      .prepare(
        "WITH RECURSIVE counter(x)AS(SELECT 1 UNION ALL SELECT x+1 FROM counter WHERE x<50001) INSERT INTO bridge_events(event_id,device_id,org_id,site_id,pin,raw_device_time,timezone,received_at,quality,fingerprint)SELECT 'fixture-'||x,?,?,?,'0001','2026-11-12 13:00:00','Asia/Riyadh',?,'valid','fixture-'||x FROM counter",
      )
      .run(f.d.id, f.o.id, f.site.id, Date.parse("2026-11-12T10:00:00Z"));
    assert.throws(() => f.report({ dataset: "records", export: "1" }), /report_too_large/);
    const last = f.report({ dataset: "records", page: "501", size: "100" }).sections[0];
    assert.equal(last.total, 50001);
    assert.equal(last.rows.length, 1);
  } finally {
    f.s.close();
  }
});
test("trial export reads its full independent archive, exposes no raw payloads and never mixes trial rows into stats or normal records", () => {
  const f = fixture(0),
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "report-trial-")),
    now = Date.now(),
    config = {
      storage_only: true,
      delivery_enabled: false,
      delivery_url: null,
      ip_adms: {
        enabled: true,
        accept_records: true,
        unencrypted_risk_accepted: true,
        isolation_required: true,
        approved_at: new Date(now - 1000).toISOString(),
        expires_at: new Date(now + 60000).toISOString(),
        device_id: f.d.id,
        serial_no: f.d.serial_no,
        trial: {
          enabled: true,
          storage: "separate_sqlite",
          session_id: "12345678-1234-4234-8234-123456789abc",
          directory: dir,
          expected_pin: "0001",
        },
      },
    };
  const trial = new HttpTrial(config);
  try {
    const body = Array.from(
      { length: 45 },
      (_, i) =>
        "0001\t" +
        new Date(now - 5000 + i * 1000 + 10800000).toISOString().slice(0, 19).replace("T", " "),
    ).join("\n");
    trial.receive(f.d, decodeAttlog(body, f.d, now), body, now);
    trial.close("fixture", now + 1000);
    const before = fs.readFileSync(trial.filename),
      out = f.report({ dataset: "all", export: "1" }, trial),
      section = out.sections.find((s) => s.key === "trial");
    assert.equal(section.total, 45);
    assert.equal(section.rows.length, 45);
    assert.equal(out.metrics.events, 0);
    assert.equal(out.sections.find((s) => s.key === "records").total, 0);
    assert.equal(JSON.stringify(out).includes("payload_sha"), false);
    assert.equal(JSON.stringify(out).includes("never-export-this-secret"), false);
    assert.equal(JSON.stringify(out).includes("csrf"), false);
    assert.deepEqual(fs.readFileSync(trial.filename), before);
    assert.equal(f.s.db.prepare("SELECT count(*)n FROM bridge_outbox").get().n, 0);
  } finally {
    trial.closeDatabase();
    f.s.close();
    fs.rmSync(dir, { recursive: true });
  }
});
