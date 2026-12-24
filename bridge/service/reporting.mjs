// Read-only reporting over the existing registry, events and isolated trial.
import { Refusal } from "./legacy-v1.mjs";
const fail = (ok, code) => {
  if (!ok) throw new Refusal(422, code);
};
const stamp = (n) =>
  n
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Riyadh",
        dateStyle: "short",
        timeStyle: "medium",
      }).format(new Date(n))
    : "—";
const yn = (n) => (n ? "فعال" : "موقوف");
const states = {
  local: "محفوظ محليًا",
  pending: "معلق",
  sending: "قيد الإرسال",
  retry: "إعادة محاولة",
  delivered: "تم التسليم",
  review: "تحتاج مراجعة",
  held: "محجوب",
};
const quality = {
  valid: "صالح",
  old_clock: "وقت قديم",
  future_clock: "وقت مستقبلي",
  invalid_time: "وقت غير صالح",
  legacy_review: "مستورد للمراجعة",
};
const datasets = [
  "overview",
  "organizations",
  "sites",
  "devices",
  "connections",
  "records",
  "trial",
  "attempts",
  "errors",
  "integration",
  "diagnostics",
  "all",
];
const MAX_EXPORT = 50000;
export function reportFilters(url, store) {
  const p = url.searchParams,
    allowed = [
      "dataset",
      "org_id",
      "site_id",
      "device_id",
      "from",
      "to",
      "q",
      "state",
      "quality",
      "page",
      "size",
      "export",
    ];
  fail(
    [...p.keys()].every((k) => allowed.includes(k) && p.getAll(k).length === 1),
    "invalid_report_query",
  );
  const f = Object.fromEntries(p);
  f.dataset ||= "overview";
  fail(datasets.includes(f.dataset), "invalid_report_dataset");
  for (const k of ["org_id", "site_id", "device_id"])
    if (f[k])
      fail(/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(f[k]), "invalid_report_scope");
  const org = f.org_id ? store.org(f.org_id) : null,
    site = f.site_id ? store.site(f.site_id) : null,
    device = f.device_id ? store.device(f.device_id) : null;
  fail(
    (!f.org_id || org) &&
      (!f.site_id || site) &&
      (!f.device_id || device) &&
      (!org || !site || site.org_id === org.id) &&
      (!device || ((!org || device.org_id === org.id) && (!site || device.site_id === site.id))),
    "invalid_report_scope",
  );
  for (const k of ["from", "to"])
    if (f[k]) {
      const n = Date.parse(f[k] + "T00:00:00Z");
      fail(
        /^\d{4}-\d{2}-\d{2}$/.test(f[k]) &&
          Number.isFinite(n) &&
          new Date(n).toISOString().slice(0, 10) === f[k],
        "invalid_report_date",
      );
    }
  if (f.from && f.to) fail(f.from <= f.to, "invalid_report_date");
  fail(!f.q || f.q.length <= 100, "invalid_report_search");
  fail(!f.state || Object.hasOwn(states, f.state), "invalid_report_state");
  fail(!f.quality || Object.hasOwn(quality, f.quality), "invalid_report_quality");
  f.page = Number(f.page || 1);
  f.size = Number(f.size || 25);
  fail(
    Number.isSafeInteger(f.page) &&
      f.page > 0 &&
      f.page < 1000000 &&
      [10, 25, 50, 100].includes(f.size),
    "invalid_report_page",
  );
  fail(f.export === undefined || f.export === "1", "invalid_report_query");
  f.start = f.from ? Date.parse(f.from + "T00:00:00+03:00") : null;
  f.end = f.to ? Date.parse(f.to + "T00:00:00+03:00") + 86400000 : null;
  return f;
}
function eventWhere(f) {
  const w = { parts: [], args: [] };
  for (const key of ["org_id", "site_id", "device_id"])
    if (f[key]) {
      w.parts.push("e." + key + "=?");
      w.args.push(f[key]);
    }
  if (f.start !== null) {
    w.parts.push("e.received_at>=?");
    w.args.push(f.start);
  }
  if (f.end !== null) {
    w.parts.push("e.received_at<?");
    w.args.push(f.end);
  }
  if (f.state) {
    w.parts.push("COALESCE(q.state,'local')=?");
    w.args.push(f.state);
  }
  if (f.quality) {
    w.parts.push("e.quality=?");
    w.args.push(f.quality);
  }
  if (f.q) {
    w.parts.push(
      "(instr(lower(e.pin||' '||d.name||' '||d.serial_no||' '||COALESCE(s.name,'')),lower(?))>0)",
    );
    w.args.push(f.q.trim());
  }
  return w;
}
const sqlWhere = (w) => (w.parts.length ? " WHERE " + w.parts.join(" AND ") : "");
const eventJoin =
  " FROM bridge_events e JOIN bridge_devices d ON d.id=e.device_id LEFT JOIN bridge_sites s ON s.id=e.site_id LEFT JOIN bridge_outbox q USING(event_id)";
function page(
  store,
  select,
  from,
  w,
  f,
  order = "e.received_at DESC,e.occurred_at_utc DESC,e.event_id DESC",
) {
  const total = store.db.prepare("SELECT count(*)n " + from + sqlWhere(w)).get(...w.args).n;
  if (f.export && total > MAX_EXPORT) throw new Refusal(413, "report_too_large");
  const current = Math.min(f.page, Math.max(1, Math.ceil(total / f.size))),
    rows = store.db
      .prepare(select + " " + from + sqlWhere(w) + " ORDER BY " + order + " LIMIT ? OFFSET ?")
      .all(...w.args, f.export ? MAX_EXPORT : f.size, f.export ? 0 : (current - 1) * f.size);
  return { rows, total, page: current, size: f.size };
}
function registry(store, config, f) {
  const orgs = store.db.prepare("SELECT *FROM bridge_orgs ORDER BY name").all(),
    sites = store.db.prepare("SELECT *FROM bridge_sites ORDER BY name").all(),
    devices = store.db.prepare("SELECT *FROM bridge_devices ORDER BY name").all();
  const selectedDevices = devices.filter(
    (d) =>
      (!f.org_id || d.org_id === f.org_id) &&
      (!f.site_id || d.site_id === f.site_id) &&
      (!f.device_id || d.id === f.device_id),
  );
  return {
    orgs: orgs.filter((o) => !f.org_id || o.id === f.org_id),
    sites: sites.filter(
      (s) => (!f.org_id || s.org_id === f.org_id) && (!f.site_id || s.id === f.site_id),
    ),
    devices: selectedDevices.map((d) => ({ ...d, ingress: store.ingressStatus(config, d.id) })),
    orgName: (id) => orgs.find((o) => o.id === id)?.name || "—",
    siteName: (id) => sites.find((s) => s.id === id)?.name || "غير مربوط",
  };
}
function metrics(store, config, f, r) {
  const w = eventWhere(f),
    counts = store.db
      .prepare(
        "SELECT count(*)events,min(e.received_at)first_received,count(DISTINCT e.pin)users,COALESCE(sum(COALESCE(q.state,'local')='local'),0)local,COALESCE(sum(q.state IN('pending','sending','retry')),0)pending,COALESCE(sum(q.state='delivered'),0)delivered,COALESCE(sum(e.quality!='valid'),0)review " +
          eventJoin +
          sqlWhere(w),
      )
      .get(...w.args);
  const day = new Date(Date.now() + 10800000).toISOString().slice(0, 10),
    end = f.end ?? Date.parse(day + "T00:00:00+03:00") + 86400000,
    start =
      f.start ??
      (counts.first_received === null
        ? end - 7 * 86400000
        : Date.parse(
            new Date(counts.first_received + 10800000).toISOString().slice(0, 10) +
              "T00:00:00+03:00",
          ));
  fail(end > start && end - start <= 3660 * 86400000, "report_range_too_large");
  const step = Math.max(1, Math.ceil((end - start) / 86400000 / 14)),
    trend = [];
  for (let at = start; at < end; at += step * 86400000)
    trend.push({
      from: new Date(at + 10800000).toISOString().slice(0, 10),
      to: new Date(Math.min(end, at + step * 86400000) - 1 + 10800000).toISOString().slice(0, 10),
      count: 0,
    });
  const tw = eventWhere({
    ...f,
    start: Math.max(start, f.start ?? start),
    end: Math.min(end, f.end ?? end),
  });
  const daily = store.db
    .prepare(
      "SELECT date(e.received_at/1000,'unixepoch','+3 hours')day,count(*)n " +
        eventJoin +
        sqlWhere(tw) +
        " GROUP BY day",
    )
    .all(...tw.args);
  for (const row of daily) {
    const bucket = trend.find((b) => row.day >= b.from && row.day <= b.to);
    if (bucket) bucket.count += row.n;
  }
  const siteRows = store.db
    .prepare("SELECT e.site_id,count(*)n " + eventJoin + sqlWhere(w) + " GROUP BY e.site_id")
    .all(...w.args);
  return {
    ...counts,
    organizations: r.orgs.length,
    sites: r.sites.length,
    devices: r.devices.length,
    administrative_active: r.devices.filter((d) => d.active).length,
    receiving: r.devices.filter((d) => d.ingress.receiving_enabled).length,
    online: r.devices.filter((d) => d.ingress.physical_connection_recent).length,
    approved_sources: r.sites.filter((s) => s.ingress_source_approved_at).length,
    device_errors: r.devices.filter((d) => d.last_ingress_error).length,
    trend,
    by_site: r.sites.map((s) => ({
      id: s.id,
      name: s.name,
      devices: r.devices.filter((d) => d.site_id === s.id).length,
      receiving: r.devices.filter((d) => d.site_id === s.id && d.ingress.receiving_enabled).length,
      records: siteRows.find((x) => x.site_id === s.id)?.n || 0,
    })),
    storage_only: config.storage_only === true,
    delivery_enabled: config.delivery_enabled === true,
  };
}
function trialSection(trial, f, r) {
  const columns = [
    "رقم المستخدم",
    "وقت الجهاز الخام",
    "الوقت UTC",
    "استلام الجسر — الرياض",
    "التصنيف",
    "المطابقة",
    "إعادات الإرسال",
  ];
  if (!trial) return { key: "trial", title: "أرشيف التجربة المعزول", columns, rows: [], total: 0 };
  const session = trial.session(),
    match = r.devices.some((d) => d.id === session.device_id);
  if (!match) return { key: "trial", title: "أرشيف التجربة المعزول", columns, rows: [], total: 0 };
  const w = { parts: [], args: [] };
  if (f.start !== null) {
    w.parts.push("received_at>=?");
    w.args.push(f.start);
  }
  if (f.end !== null) {
    w.parts.push("received_at<?");
    w.args.push(f.end);
  }
  if (f.q) {
    w.parts.push("instr(lower(pin),lower(?))>0");
    w.args.push(f.q.trim());
  }
  const total = trial.db
    .prepare("SELECT count(*)n FROM trial_events" + sqlWhere(w))
    .get(...w.args).n;
  if (f.export && total > MAX_EXPORT) throw new Refusal(413, "report_too_large");
  const current = Math.min(f.page, Math.max(1, Math.ceil(total / f.size))),
    confirmed = new Set(
      session.confirmed_event_ids
        ? JSON.parse(session.confirmed_event_ids)
        : [session.confirmed_event_id],
    ),
    rows = trial.db
      .prepare(
        "SELECT event_id,pin,raw_device_time,occurred_at_utc,received_at,bucket,duplicate_count FROM trial_events" +
          sqlWhere(w) +
          " ORDER BY received_at DESC,occurred_at_utc DESC,event_id DESC LIMIT ? OFFSET ?",
      )
      .all(...w.args, f.export ? MAX_EXPORT : f.size, f.export ? 0 : (current - 1) * f.size)
      .map((e) => [
        e.pin,
        e.raw_device_time,
        e.occurred_at_utc || "غير صالح",
        stamp(e.received_at),
        {
          historical: "أرشيف قبل التجربة",
          window_candidate: "داخل نافذة التجربة",
          clock_review: "الوقت يحتاج مراجعة",
        }[e.bucket],
        confirmed.has(e.event_id) ? "مؤكد من المستخدم" : "غير مؤكد",
        e.duplicate_count,
      ]);
  return {
    key: "trial",
    title: "أرشيف التجربة المعزول — خارج الحضور وركاز",
    columns,
    rows,
    total,
    page: current,
    size: f.size,
  };
}
export function buildReport(store, config, trial, url) {
  const f = reportFilters(url, store),
    r = registry(store, config, f),
    sections = [],
    want = (k) =>
      f.dataset === "all" ||
      f.dataset === k ||
      (f.dataset === "diagnostics" && ["attempts", "errors"].includes(k)),
    add = (key, title, columns, rows) =>
      sections.push({ key, title, columns, rows, total: rows.length });
  const brand = r.orgs.length === 1 ? r.orgs[0].name : "ركاز — إدارة أجهزة الحضور",
    filters = [
      f.org_id ? "المؤسسة: " + r.orgName(f.org_id) : "كل المؤسسات",
      f.site_id ? "الموقع: " + r.siteName(f.site_id) : "كل المواقع",
      f.from ? "من " + f.from : "من بداية السجلات",
      f.to ? "إلى " + f.to : "حتى الآن",
      f.device_id ? "الجهاز: " + r.devices.find((d) => d.id === f.device_id)?.name : null,
      f.q ? "بحث: " + f.q : null,
      f.state ? "التسليم: " + states[f.state] : null,
      f.quality ? "جودة الوقت: " + quality[f.quality] : null,
    ].filter(Boolean);
  if (want("organizations"))
    add(
      "organizations",
      "المؤسسات",
      ["المؤسسة", "الحالة الإدارية", "المواقع", "الأجهزة", "ربط ركاز"],
      r.orgs.map((o) => [
        o.name,
        yn(o.active),
        r.sites.filter((s) => s.org_id === o.id).length,
        r.devices.filter((d) => d.org_id === o.id).length,
        o.rikaz_org_id ? "مرتبط" : "غير مرتبط",
      ]),
    );
  if (want("sites"))
    add(
      "sites",
      "المواقع",
      [
        "الموقع",
        "المؤسسة",
        "الاستخدام",
        "الحالة الإدارية",
        "الأجهزة",
        "اعتماد المصدر",
        "مصادر IPv4",
        "المنطقة الزمنية",
      ],
      r.sites.map((s) => [
        s.name,
        r.orgName(s.org_id),
        s.mode === "local" ? "محلي فقط" : "مخصص لركاز",
        yn(s.active),
        r.devices.filter((d) => d.site_id === s.id).length,
        s.ingress_source_approved_at ? "معتمد" : "غير معتمد",
        JSON.parse(s.ingress_sources || "[]").join("، "),
        s.timezone,
      ]),
    );
  if (want("devices"))
    add(
      "devices",
      "الأجهزة",
      [
        "الجهاز",
        "المؤسسة",
        "الموقع",
        "الموديل",
        "SN",
        "التفعيل الإداري",
        "استقبال الحركات",
        "سبب الحالة",
        "آخر اتصال — الرياض",
        "آخر حركة UTC",
      ],
      r.devices.map((d) => [
        d.name,
        r.orgName(d.org_id),
        r.siteName(d.site_id),
        d.model,
        d.serial_no,
        yn(d.active),
        d.ingress.receiving_enabled ? "مفعّل" : "متوقف",
        d.ingress.reason_ar,
        stamp(d.last_seen),
        d.last_punch || "—",
      ]),
    );
  if (want("connections"))
    add(
      "connections",
      "إعدادات التوصيل",
      [
        "الجهاز",
        "SN",
        "الموقع",
        "استقبال الحركات",
        "النقل المعتمد",
        "Server Address",
        "Server Port",
        "Domain Name",
        "HTTPS",
        "مصادر الفرع",
        "ينتهي — الرياض",
        "آخر خطأ",
      ],
      r.devices.map((d) => {
        const p = d.ingress,
          s = p.settings;
        return [
          d.name,
          d.serial_no,
          r.siteName(d.site_id),
          p.receiving_enabled ? "مفعّل" : "متوقف",
          p.transport || "لم يعتمد",
          s?.server_address || "لم يعتمد",
          s?.server_port || "—",
          s ? (s.domain_name ? "ON" : "OFF") : "—",
          s ? (s.https ? "ON" : "OFF") : "—",
          p.sources.join("، "),
          p.approved_at ? (p.expires_at ? stamp(p.expires_at) : "حتى الإيقاف اليدوي") : "لم يعتمد",
          p.last_error_ar || "—",
        ];
      }),
    );
  if (want("records")) {
    const p = page(
      store,
      "SELECT e.pin,e.raw_device_time,e.occurred_at_utc,e.received_at,e.quality,d.name device_name,d.serial_no,s.name site_name,COALESCE(q.state,'local')state",
      eventJoin,
      eventWhere(f),
      f,
    );
    sections.push({
      key: "records",
      title: "الحركات المحفوظة",
      columns: [
        "الجهاز",
        "SN الحالي",
        "موقع الحركة",
        "رقم المستخدم",
        "وقت الجهاز الخام",
        "الوقت UTC",
        "استلام الجسر — الرياض",
        "جودة الوقت",
        "التسليم",
      ],
      ...p,
      rows: p.rows.map((e) => [
        e.device_name,
        e.serial_no,
        e.site_name || "غير مربوط",
        e.pin,
        e.raw_device_time,
        e.occurred_at_utc || "غير صالح",
        stamp(e.received_at),
        quality[e.quality] || e.quality,
        states[e.state] || e.state,
      ]),
    });
  }
  if (want("trial")) sections.push(trialSection(trial, f, r));
  if (want("attempts")) {
    const w = eventWhere({ ...f, state: null, quality: null, start: null, end: null });
    if (f.start !== null) {
      w.parts.push("a.attempted_at>=?");
      w.args.push(f.start);
    }
    if (f.end !== null) {
      w.parts.push("a.attempted_at<?");
      w.args.push(f.end);
    }
    const from =
      " FROM bridge_attempts a JOIN bridge_events e USING(event_id) JOIN bridge_devices d ON d.id=e.device_id LEFT JOIN bridge_sites s ON s.id=e.site_id LEFT JOIN bridge_outbox q USING(event_id)";
    const p = page(
      store,
      "SELECT a.attempted_at,a.finished_at,a.state,a.code,d.name device_name",
      from,
      w,
      f,
      "a.attempted_at DESC,a.id DESC",
    );
    sections.push({
      key: "attempts",
      title: "محاولات التسليم",
      columns: ["الجهاز", "بدء المحاولة — الرياض", "انتهاء المحاولة — الرياض", "الحالة", "التفصيل"],
      ...p,
      rows: p.rows.map((a) => [
        a.device_name,
        stamp(a.attempted_at),
        stamp(a.finished_at),
        states[a.state] || a.state,
        a.code || "—",
      ]),
    });
  }
  if (want("errors")) {
    const w = { parts: [], args: [] };
    if (f.start !== null) {
      w.parts.push("at>=?");
      w.args.push(f.start);
    }
    if (f.end !== null) {
      w.parts.push("at<?");
      w.args.push(f.end);
    }
    const total = store.db.prepare("SELECT count(*)n FROM errors" + sqlWhere(w)).get(...w.args).n;
    if (f.export && total > MAX_EXPORT) throw new Refusal(413, "report_too_large");
    const current = Math.min(f.page, Math.max(1, Math.ceil(total / f.size)));
    sections.push({
      key: "errors",
      title: "أخطاء الخدمة العامة — لا تنسب لموقع",
      columns: ["الوقت — الرياض", "رمز الخطأ"],
      total,
      page: current,
      size: f.size,
      rows: store.db
        .prepare("SELECT at,code FROM errors" + sqlWhere(w) + " ORDER BY id DESC LIMIT ? OFFSET ?")
        .all(...w.args, f.export ? MAX_EXPORT : f.size, f.export ? 0 : (current - 1) * f.size)
        .map((e) => [stamp(e.at), e.code]),
    });
  }
  if (want("integration"))
    add(
      "integration",
      "تكامل ركاز",
      ["المؤسسة", "آخر اختبار ناجح — الرياض", "آخر مزامنة — الرياض", "آخر مؤشر", "آخر خطأ"],
      store.db
        .prepare(
          "SELECT org_id,last_test,last_sync,last_cursor,last_error FROM bridge_sync" +
            (f.org_id ? " WHERE org_id=?" : ""),
        )
        .all(...(f.org_id ? [f.org_id] : []))
        .map((s) => [
          r.orgName(s.org_id),
          stamp(s.last_test),
          stamp(s.last_sync),
          s.last_cursor ?? "—",
          s.last_error || "—",
        ]),
    );
  const overview =
    f.dataset === "overview" || f.dataset === "all" ? metrics(store, config, f, r) : null;
  if (overview) {
    sections.unshift({
      key: "overview",
      title: "ملخص التشغيل",
      columns: ["المؤشر", "القيمة"],
      rows: [
        ["المؤسسات", overview.organizations],
        ["المواقع", overview.sites],
        ["الأجهزة", overview.devices],
        ["استقبال مفعّل", overview.receiving],
        ["اتصال حديث بعد الاعتماد", overview.online],
        ["الحركات في الفترة", overview.events],
        ["أرقام المستخدمين المختلفة في الحركات", overview.users],
        ["حفظ محلي", overview.local],
        ["معلّق للتسليم", overview.pending],
        ["تم التسليم", overview.delivered],
        ["جودة الوقت تحتاج مراجعة", overview.review],
        ["الإرسال إلى ركاز", overview.delivery_enabled ? "مفعّل" : "متوقف"],
      ],
      total: 12,
    });
  }
  if (f.export && sections.reduce((n, s) => n + s.rows.length, 0) > MAX_EXPORT)
    throw new Refusal(413, "report_too_large");
  return {
    generated_at: new Date().toISOString(),
    brand,
    title:
      f.dataset === "all"
        ? "التقرير الشامل لإدارة أجهزة الحضور"
        : sections[0]?.title || "إحصائيات الحضور",
    filters,
    date_basis:
      "الحركات حسب استلام الجسر بتوقيت الرياض؛ وقت الجهاز الخام محفوظ. المحاولات والأخطاء حسب وقتها. القوائم الإدارية تعكس حالتها الحالية.",
    isolated_trial_excluded_from_metrics: true,
    metrics: overview,
    sections,
  };
}
