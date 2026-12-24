"use strict";
let state = null;
const byId = (id) => document.getElementById(id),
  formIds = ["org-form", "site-form", "device-form"];
let connectionRequest = 0;
const num = (x) => new Intl.NumberFormat("ar-SA").format(x || 0),
  time = (x) =>
    x
      ? new Intl.DateTimeFormat("ar-SA", {
          dateStyle: "medium",
          timeStyle: "short",
          timeZone: "Asia/Riyadh",
          calendar: "gregory",
        }).format(new Date(x))
      : "لم يسجل بعد";
function el(tag, text) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  return n;
}
function notify(text, error = false) {
  const n = byId("message");
  n.hidden = false;
  n.className = "notice " + (error ? "error" : "success");
  n.textContent = text;
}
function empty(id, text) {
  const n = byId(id);
  n.className = "empty";
  n.replaceChildren(el("b", text));
}
function table(id, headers, rows, settings = {}) {
  if (window.dashboard?.table) return window.dashboard.table(id, headers, rows, settings);
  if (!rows.length) {
    empty(id, "لا توجد بيانات مسجلة حتى الآن");
    return;
  }
  const box = byId(id);
  box.className = "table-wrap";
  const t = el("table"),
    h = el("tr");
  for (const v of headers) h.append(el("th", v));
  const th = el("thead");
  th.append(h);
  t.append(th);
  const body = el("tbody");
  for (const values of rows) {
    const tr = el("tr");
    for (const v of values) {
      const td = el("td");
      td.append(v instanceof Node ? v : document.createTextNode(v ?? "—"));
      tr.append(td);
    }
    body.append(tr);
  }
  t.append(body);
  box.replaceChildren(t);
}
function editButton(formId, row) {
  const b = el("button", "تعديل");
  b.type = "button";
  b.addEventListener("click", () => {
    const f = byId(formId);
    f.reset();
    for (const [k, v] of Object.entries(row)) {
      const field = f.elements.namedItem(k);
      if (!field) continue;
      if (field.type === "checkbox") field.checked = Boolean(v);
      else field.value = v ?? "";
    }
    if (formId === "device-form") {
      updateDeviceSites(row.site_id);
    }
    if (f.elements.namedItem("org_id")) f.elements.namedItem("org_id").disabled = true;
    if (f.closest("details")) f.closest("details").open = true;
    f.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  return b;
}
function options(select, rows, selected) {
  select.replaceChildren(el("option", "اختر"));
  select.firstChild.value = "";
  for (const row of rows) {
    const option = el("option", row.name);
    option.value = row.id;
    select.append(option);
  }
  if (selected) select.value = selected;
}
function updateDeviceSites(selected) {
  const f = byId("device-form");
  options(
    f.elements.site_id,
    state.sites.filter((s) => s.org_id === f.elements.org_id.value),
    selected ?? f.elements.site_id.value,
  );
}
const states = {
  local: "محفوظ محليًا — خارج طابور ركاز",
  pending: "معلق",
  sending: "قيد الإرسال",
  retry: "إعادة محاولة لاحقًا",
  delivered: "حفظ دائم في ركاز",
  review: "تحتاج مراجعة",
  held: "محجوب عن التسليم",
};
function render(data) {
  state = data;
  renderDeliveryControls(data);
  document.body.classList.remove("stale");
  byId("health").textContent = "الخدمة تعمل";
  byId("health").className = "pill good";
  byId("mode").textContent =
    (data.intake_enabled ? "خدمة الاستقبال تعمل؛ قبول كل جهاز مستقل" : "استقبال الأجهزة متوقف") +
    " — " +
    (data.delivery_enabled ? "عامل تسليم ركاز مجهّز؛ اعتماد كل جهاز مستقل" : "تسليم ركاز متوقف") +
    ". تغيير وضع الموقع لا يفعّل التسليم.";
  if (!window.dashboard)
    for (const [id, value] of [
      ["devices-total", data.devices.length],
      ["pending-total", data.counts.pending + data.counts.delivering],
      ["success-total", data.counts.success],
      ["failed-total", data.counts.failed],
    ])
      byId(id).textContent = num(value);
  if (!window.dashboard)
    byId("held-total").textContent = "محجوبة عن التسليم: " + num(data.counts.held);
  for (const fId of ["site-form", "device-form"]) {
    const f = byId(fId);
    options(f.elements.org_id, data.organizations, f.elements.org_id.value);
  }
  updateDeviceSites();
  table(
    "org-list",
    ["المؤسسة", "الحالة", "ربط ركاز", "الإجراء"],
    (window.dashboard?.visible("organizations", data.organizations) || data.organizations).map(
      (o) => [
        o.name,
        o.active ? "فعّالة" : "موقوفة",
        o.rikaz_org_id ? "مرتبط — التفعيل مستقل" : "غير مرتبط",
        editButton("org-form", o),
      ],
    ),
  );
  table(
    "site-list",
    [
      "الموقع",
      "المؤسسة",
      "الوضع",
      "المنطقة الزمنية",
      "الحالة",
      "التسليم",
      "مصدر الشبكة",
      "الإجراء",
    ],
    (window.dashboard?.visible("sites", data.sites) || data.sites).map((s) => [
      s.name,
      data.organizations.find((o) => o.id === s.org_id)?.name || s.org_id,
      s.mode === "local" ? "محلي فقط" + (s.local_lock ? " — قفل دائم" : "") : "مخصص لركاز",
      s.timezone,
      s.active ? "فعّال" : "موقوف",
      s.delivery_from ? "معتمد من " + time(s.delivery_from) : "غير مفعّل",
      s.ingress_source_approved_at ? JSON.parse(s.ingress_sources).join("، ") : "غير معتمد",
      siteActions(s),
    ]),
  );
  const actualConnection = (d) =>
    !d.active
      ? "موقوف"
      : !d.last_seen
        ? "لم يتصل بعد"
        : data.server_time - d.last_seen < 300000
          ? "آخر اتصال خلال ٥ دقائق"
          : "لا اتصال حديث";
  table(
    "device-list",
    [
      "الجهاز",
      "التسلسلي / الموديل",
      "الموقع",
      "التفعيل الإداري",
      "استقبال الحركات",
      "آخر اتصال",
      "آخر حركة",
      "الإجراء",
    ],
    (window.dashboard?.visible("devices", data.devices) || data.devices).map((d) => [
      d.name,
      d.serial_no + " / " + d.model,
      d.school || "ربط مستورد يحتاج مراجعة",
      d.active ? "فعّال" : "موقوف",
      d.ingress
        ? d.ingress.receiving_enabled
          ? "مفعّل — " +
            (d.ingress.expires_at ? "حتى " + time(d.ingress.expires_at) : "حتى الإيقاف اليدوي")
          : d.ingress.reason_ar
        : actualConnection(d),
      time(d.last_seen),
      time(d.last_punch),
      editButton("device-form", d),
    ]),
  );
  const connectionSelect = byId("connection-device"),
    chosen = connectionSelect.value,
    scopedDevices = window.dashboard?.visible("devices", data.devices) || data.devices;
  options(connectionSelect, scopedDevices, chosen || scopedDevices[0]?.id);
  loadReceiver();
  loadTrial();
  if (!scopedDevices.length) empty("connection-status", "لا توجد أجهزة في نطاق العرض الحالي");
  else if (!byId("ingress-form")?.dataset.dirty || byId("ingress-form").dataset.dirty !== "true")
    loadConnection();
  if (!window.dashboard)
    table(
      "records-list",
      [
        "الجهاز / موقع الحركة المرجعي",
        "رقم البصمة",
        "وقت الجهاز الخام",
        "الوقت UTC",
        "استلام الجسر",
        "جودة الوقت",
        "التسليم",
      ],
      data.events.map((e) => [
        e.device_name + " / " + (e.school || "غير مربوط"),
        e.employee_no,
        e.raw_device_time,
        e.occurred_at_utc || "غير صالح",
        time(e.received_at),
        e.quality === "valid" ? "صالح" : e.quality,
        states[e.state] || e.state,
      ]),
    );
  if (!window.dashboard)
    table(
      "attempt-list",
      ["الجهاز", "بدء المحاولة", "انتهاء المحاولة", "النتيجة", "التفصيل"],
      data.attempts.map((a) => [
        a.device_name,
        time(a.started_at),
        time(a.finished_at),
        states[a.state] || a.state,
        a.error_code || "—",
      ]),
    );
  if (!window.dashboard)
    table(
      "errors-list",
      ["وقت الخطأ", "رمز الخطأ"],
      data.errors.map((e) => [
        time(e.at),
        e.code === "http_pilot_approval_required"
          ? "قبول HTTP متوقف حتى الموافقة — لم تحفظ حركة"
          : e.code,
      ]),
    );
  table(
    "sync-list",
    [
      "معرّف المفتاح العام",
      "المؤسسة",
      "آخر اختبار ناجح",
      "آخر قراءة مزامنة",
      "آخر مؤشر",
      "آخر خطأ",
    ],
    data.integration_sync.map((s) => [
      s.key_id,
      data.organizations.find((o) => o.id === s.org_id)?.name || s.org_id,
      time(s.last_test),
      time(s.last_sync),
      String(s.last_cursor ?? "—"),
      s.last_error || "—",
    ]),
  );
  byId("updated").textContent = "آخر تحديث: " + time(data.server_time);
  document.dispatchEvent(new CustomEvent("bridge:summary", { detail: data }));
}
async function loadConnection() {
  const deviceId = byId("connection-device").value,
    request = ++connectionRequest,
    box = byId("connection-status");
  if (!deviceId) {
    empty("connection-status", "اختر الجهاز المطلوب");
    return;
  }
  byId("connection-refresh").disabled = true;
  try {
    const r = await fetch("/manage/api/devices/" + encodeURIComponent(deviceId) + "/connection", {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!r.ok) throw Error();
    const d = await r.json();
    if (request !== connectionRequest) return;
    if (d.onboarding) {
      renderIngress(box, d);
      return;
    }
    box.className = "connection-box";
    box.replaceChildren(el("h3", d.device_name));
    const message = el("p", d.ip_preparation?.reason_ar || d.reason_ar);
    message.className = d.status === "ready" ? "pill good" : "connection-blocked";
    box.append(message);
    box.append(
      el(
        "p",
        "إعدادات السيرفر أعلاه مشتركة. هذه البطاقة تتحقق من توافق الجهاز نفسه واعتماد مصدر اتصاله؛ لم نغيّر الجهاز.",
      ),
    );
    if (d.ip_preparation) {
      const ip = d.ip_preparation,
        pairs = [
          ["Server IP", ip.server_ip],
          ["Server Port", String(ip.server_port)],
          ["Enable Domain Name", "OFF — لإظهار خانة البورت المنفصلة"],
          ["Enable Proxy Server", "OFF"],
          ["طريقة النقل", "HTTP — غير مشفّر؛ لا تستخدم 443"],
          [
            "قبول حركات الجهاز",
            ip.record_intake_enabled
              ? "تجربة مؤقتة حتى " + time(ip.expires_at)
              : ip.closed_at || ip.expired
                ? "متوقف — أُغلقت تجربة HTTP"
                : "متوقف — ينتظر قرار تجربة HTTP",
          ],
          ["المصدر الذي رصد منه طلب الجهاز", ip.observed?.source_ip || "لم يرصد"],
          ["PUSH Version المرصود", ip.observed?.push_version || "لم يرصد"],
          ["طلب الرفض المرصود عند التهيئة", time(ip.observed?.last_rejected_at)],
        ];
      const ipDetails = el("dl");
      ipDetails.className = "connection-details";
      for (const [name, value] of pairs) {
        const pair = el("div");
        pair.append(el("dt", name), el("dd", value));
        ipDetails.append(pair);
      }
      box.append(
        ipDetails,
        el("p", ip.security_ar),
        el(
          "p",
          "وصول طلب مرفوض لا يعني نجاح الدخول أو حفظ حركة. لا تسجّل بصمة للاختبار قبل تفعيل تجربة الحفظ صراحةً.",
        ),
      );
    }
    const details = el("dl");
    details.className = "connection-details";
    const values = [
      ["الموديل", d.model],
      ["الرقم التسلسلي", d.serial_no],
      ["Firmware", d.firmware || "لم يوثق بعد"],
      [
        "حالة توصيل الجهاز",
        d.last_contact_at ? "آخر اتصال فعلي: " + time(d.last_contact_at) : "لم يصل اتصال فعلي",
      ],
      [
        "Server Address — اعتماد هذا الجهاز",
        d.settings?.server_address || "قيم السيرفر أعلاه؛ الجهاز لم يعتمد بعد",
      ],
      [
        "Server Port — اعتماد هذا الجهاز",
        d.settings ? String(d.settings.server_port) : "قيم السيرفر أعلاه؛ الجهاز لم يعتمد بعد",
      ],
      [
        "Domain Name",
        d.settings ? (d.settings.domain_name ? "ON" : "OFF") : "يتوقف على توافق الجهاز",
      ],
      ["HTTPS", d.settings ? (d.settings.https ? "ON" : "OFF") : "لم يثبت دعم هذا الإصدار"],
      ["الإرسال إلى ركاز", d.delivery_to_rikaz ? "مفعّل" : "متوقف"],
      ["نطاق الموقع", d.local_only ? "حفظ محلي فقط" : "نطاق تكامل — التفعيل مستقل"],
    ];
    for (const [name, value] of values.filter(
      ([name]) => !d.ip_preparation || !/^(Server |Domain Name|HTTPS)/.test(name),
    )) {
      const pair = el("div");
      pair.append(el("dt", name), el("dd", value));
      details.append(pair);
    }
    box.append(details);
    const checks = el("ul");
    checks.className = "connection-checks";
    for (const check of d.checks) {
      const item = el("li"),
        badge = el("span", check.passed ? "مكتمل" : "ينتظر التحقق");
      badge.className = "pill " + (check.passed ? "good" : "warning");
      item.append(el("span", check.label), badge);
      checks.append(item);
    }
    box.append(checks, el("p", d.scope_note), el("h3", "متطلبات شبكة موقع الجهاز"));
    const network = el("ul");
    for (const text of d.network_requirements) network.append(el("li", text));
    box.append(network, el("h3", "خطوات التحقق على الجهاز دون تعديل الإعدادات"));
    const steps = el("ol");
    for (const text of d.device_steps) steps.append(el("li", text));
    box.append(steps);
  } catch {
    if (request === connectionRequest) {
      box.className = "connection-box";
      box.replaceChildren(
        el("p", "تعذّر التحقق من الجاهزية. لا تعتبر أي إعداد سابق صالحًا قبل نجاح التحديث."),
      );
    }
  } finally {
    if (request === connectionRequest) byId("connection-refresh").disabled = false;
  }
}
async function refresh() {
  byId("refresh").disabled = true;
  try {
    const r = await fetch("/manage/api/summary", { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) throw Error();
    render(await r.json());
  } catch {
    document.body.classList.add("stale");
    byId("health").textContent = "تعذّر الاتصال — الحالة غير متاحة";
    byId("health").className = "pill warning";
    notify("تعذّر تحديث الحالة. لا تعتبر آخر اتصال معروض اتصالًا حاليًا.", true);
  } finally {
    byId("refresh").disabled = false;
  }
}
const errors = {
  serial_already_registered: "الرقم التسلسلي مسجل بالفعل؛ لا يمكن دمج جهازين تلقائيًا.",
  organization_scope_mismatch: "الموقع والمؤسسة لا يتطابقان.",
  ownership_immutable: "ملكية المؤسسة ثابتة؛ تحتاج المعالجة إلى إجراء إداري مستقل.",
  site_missing: "اختر موقعًا مسجلًا.",
  organization_missing: "أضف المؤسسة المالكة أولًا.",
  invalid_serial: "الرقم التسلسلي من ٦ إلى ٣٠ حرفًا إنجليزيًا أو رقمًا.",
};
Object.assign(errors, {
  public_ipv4_source_required:
    "أدخل عنوان IPv4 العام الفعلي للفرع، لا عنوان الشبكة الداخلي أو نطاقًا واسعًا.",
  public_ipv4_sources_required: "أدخل من عنوان عام واحد إلى ثمانية عناوين ثابتة محددة.",
  duplicate_source: "العنوان مكرر.",
  source_confirmation_required: "أكد مصدر الشبكة قبل اعتماده.",
  branch_source_unapproved: "اعتمد مصدر الشبكة من إدارة المواقع أولًا.",
  administrative_scope_inactive: "راجع التفعيل الإداري للمؤسسة والموقع والجهاز.",
  receiver_not_ready: "لم تعتمد خدمة الاستقبال على السيرفر.",
  local_storage_guard: "الحفظ المحلي وإيقاف إرسال ركاز شرطان للاستقبال.",
  adms_confirmation_required: "أكد وجود ADMS في الجهاز.",
  network_risk_confirmation_required: "يجب اعتماد حدود حماية مصدر الشبكة.",
  plaintext_confirmation_required: "يلزم قبول النقل غير المشفر للمدة المختارة.",
  tls_confirmation_required: "يلزم إثبات دعم HTTPS والتحقق من شهادة النطاق.",
  transport_not_prepared: "طريقة النقل غير مجهزة.",
  duration_required: "اختر مدة الاستقبال.",
});
async function policyPost(path, data) {
  const r = await fetch("/manage/api/" + path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": state.csrf },
    body: JSON.stringify(data),
  });
  const reply = await r.json();
  if (!r.ok)
    throw Error(errors[reply.error] || "تعذّر الاعتماد؛ راجع البيانات والتفعيل وصلاحية الدخول.");
  return reply;
}
function checkbox(form, name, text) {
  const label = el("label");
  label.className = "check";
  const input = el("input");
  input.type = "checkbox";
  input.name = name;
  input.required = true;
  label.append(input, document.createTextNode(text));
  form.append(label);
  return label;
}
function dirty(form) {
  form.addEventListener("input", () => {
    form.dataset.dirty = "true";
  });
  form.addEventListener("change", () => {
    form.dataset.dirty = "true";
  });
}
function siteActions(site) {
  const box = el("div");
  const b = el("button", "اعتماد شبكة الموقع");
  b.type = "button";
  b.addEventListener("click", () => editSources(site));
  box.append(editButton("site-form", site), b);
  return box;
}
function editSources(site) {
  let box = byId("site-source-editor");
  if (!box) {
    box = el("div");
    box.id = "site-source-editor";
    byId("site-list").after(box);
  }
  box.replaceChildren(el("h3", "مصدر شبكة: " + site.name));
  const form = el("form");
  form.id = "source-form";
  form.className = "policy-form";
  const label = el("label", "عناوين IPv4 العامة لخروج شبكة الموقع — عنوان كامل في كل سطر");
  const input = el("textarea");
  input.name = "sources";
  input.dir = "ltr";
  input.rows = 3;
  input.maxLength = 200;
  input.required = true;
  input.value = JSON.parse(site.ingress_sources || "[]").join("\n");
  label.append(input);
  form.append(label);
  form.append(
    el(
      "p",
      "استخدم عنوان الخروج العام الذي يراه السيرفر. تغيّر العنوان العام أو استخدام NAT مشترك قد يمنع الاتصال أو يسمح لأجهزة أخرى خلف المصدر نفسه. لا نحتاج عنوان الراوتر ولا نغيّر إعداداته. تغيير المصدر يوقف استقبال أجهزة الموقع حتى اعتماد كل جهاز مجددًا.",
    ),
  );
  checkbox(
    form,
    "confirm_source",
    "تحققت أن هذه عناوين خروج هذا الموقع وأعتمد حدود توثيق المصدر الشبكي.",
  );
  const save = el("button", "حفظ واعتماد المصدر");
  const revoke = el("button", "إلغاء اعتماد المصدر وإيقاف استقبال أجهزة الموقع");
  revoke.type = "button";
  const cancel = el("button", "إغلاق");
  cancel.type = "button";
  cancel.onclick = () => box.replaceChildren();
  form.append(save, revoke, cancel);
  dirty(form);
  box.append(form);
  box.scrollIntoView({ behavior: "smooth", block: "center" });
  async function submit(revoked) {
    if (!form.elements.confirm_source.checked) {
      notify(errors.source_confirmation_required, true);
      return;
    }
    save.disabled = revoke.disabled = true;
    try {
      await policyPost("sites/" + site.id + "/sources", {
        sources: input.value.split(/[\s,،]+/).filter(Boolean),
        confirm_source: true,
        revoke: revoked,
      });
      box.replaceChildren();
      notify("تم تحديث اعتماد مصدر الموقع. لم يُفعّل أي جهاز تلقائيًا.");
      await refresh();
    } catch (e) {
      notify(e.message, true);
    } finally {
      save.disabled = revoke.disabled = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    submit(false);
  };
  revoke.onclick = () => submit(true);
}
function renderIngress(box, device) {
  const d = device.onboarding;
  box.className = "connection-box";
  box.replaceChildren(el("h3", device.device_name));
  const status = el("p", d.reason_ar);
  status.className = d.receiving_enabled ? "pill good" : "connection-blocked";
  box.append(status);
  const details = el("dl");
  details.className = "connection-details";
  for (const [name, value] of [
    ["الموديل / SN", device.model + " / " + device.serial_no],
    ["فعال إداريًا", d.administrative_active ? "نعم — لا يكفي للاستقبال" : "لا"],
    ["استقبال الحركات", d.receiving_enabled ? "مفعّل" : "متوقف"],
    [
      "مصدر الموقع المعتمد",
      d.source_approved ? d.sources.join("، ") : "غير معتمد — اعتمده من إدارة المواقع",
    ],
    [
      "مدة الاعتماد",
      d.approved_at
        ? d.expires_at
          ? "حتى " + time(d.expires_at)
          : "حتى الإيقاف اليدوي"
        : "لم يعتمد",
    ],
    ["آخر اتصال بعد الاعتماد الحالي", time(d.last_contact_after_approval)],
    ["آخر محاولة من مصدر معتمد", time(d.last_attempt_at)],
    [
      "سبب آخر رفض أو خطأ",
      d.last_error_ar || "لا يوجد خطأ مرصود — غياب الاتصال لا يحدد سببًا وحده",
    ],
    ["الإرسال إلى ركاز", device.delivery?.reason_ar || "متوقف — الحفظ محلي فقط"],
  ]) {
    const pair = el("div");
    pair.append(el("dt", name), el("dd", value));
    details.append(pair);
  }
  box.append(details);
  box.append(
    el(
      "p",
      "طلبات المصادر غير المعتمدة تُرفض ولا تُنسب لجهاز اعتمادًا على SN مرسل من الخارج. عند غياب أي اتصال: راجع عنوان الخروج المعتمد، وGateway وDNS الفعليين للشبكة، ودعم ADMS، والعنوان والبورت. لا تعتبر اتصال التجربة السابقة اتصالًا بعد الاعتماد الحالي.",
    ),
  );
  const form = el("form");
  form.id = "ingress-form";
  form.className = "policy-form";
  const transportLabel = el("label", "طريقة النقل المتوافقة مع الجهاز");
  const select = el("select");
  select.name = "transport";
  select.required = true;
  for (const [value, text] of [
    ["", "اختر بعد التحقق من الجهاز"],
    ["http", "HTTP — Server IP وبورت منفصل، غير مشفر"],
    ["https", "HTTPS — اسم نطاق وشهادة موثوقة، عند ثبوت دعم الجهاز"],
  ]) {
    const option = el("option", text);
    option.value = value;
    select.append(option);
  }
  transportLabel.append(select);
  form.append(transportLabel);
  const endpoint = el("div");
  endpoint.id = "selected-endpoint";
  endpoint.className = "connection-box";
  form.append(endpoint);
  const durationLabel = el("label", "مدة استقبال هذا الجهاز");
  const duration = el("select");
  duration.name = "duration";
  for (const [value, text] of [
    ["30m", "30 دقيقة — اختبار أولي"],
    ["24h", "24 ساعة"],
    ["continuous", "مستمر حتى الإيقاف اليدوي"],
  ]) {
    const option = el("option", text);
    option.value = value;
    duration.append(option);
  }
  durationLabel.append(duration);
  form.append(durationLabel);
  checkbox(
    form,
    "adms_confirmed",
    "تحققت من وجود ADMS في هذا الجهاز، وأن تغيير وجهته لن يقطع برنامج حضور قائم.",
  );
  checkbox(
    form,
    "shared_risk_accepted",
    "أعتمد أن الحماية تعتمد على مصدر الإنترنت المعتمد + SN المسجل، وليست هوية مشفرة للجهاز؛ جهاز خلف نفس المصدر قد ينتحل SN.",
  );
  const plain = checkbox(
    form,
    "plaintext_accepted",
    "أوافق على HTTP غير المشفر لهذا الجهاز والمدة المختارة؛ رقم المستخدم والوقت قد يُقرآن أو يُعدّلان أثناء النقل.",
  );
  const tls = checkbox(
    form,
    "tls_confirmed",
    "ثبت دعم الجهاز HTTPS والتحقق من شهادة النطاق دون تجاوز التحقق.",
  );
  const domain = checkbox(
    form,
    "domain_confirmed",
    "يدعم الجهاز اسم النطاق والبورت 443 بالطريقة التي يحددها دليله؛ لا أفترض اختفاء خانة البورت يعني دعمه.",
  );
  const noteLabel = el("label", "ملاحظة الاعتماد (اختياري، دون كلمات مرور)");
  const note = el("input");
  note.name = "note";
  note.maxLength = 300;
  noteLabel.append(note);
  form.append(noteLabel);
  function selectTransport() {
    const https = select.value === "https",
      http = select.value === "http",
      s = d.available_endpoints[select.value];
    plain.hidden = !http;
    plain.querySelector("input").required = http;
    tls.hidden = domain.hidden = !https;
    tls.querySelector("input").required = domain.querySelector("input").required = https;
    endpoint.replaceChildren(
      el("b", s ? "قيم الخادم المجهزة — تُستخدم بعد اعتماد الاستقبال" : "اختر طريقة النقل"),
    );
    if (s)
      for (const [label, value] of [
        ["Server Address", s.server_address],
        ["Server Port", String(s.server_port)],
        ["Enable Domain Name", s.domain_name ? "ON" : "OFF"],
        ["HTTPS", s.https ? "ON — بعد إثبات التوافق" : "OFF — HTTP"],
        ["Server Mode", "ADMS"],
        ["Enable Proxy Server", "OFF — ما لم تكن شبكة الموقع تتطلب خلاف ذلك"],
      ])
        endpoint.append(el("div", label + ": " + value));
  }
  select.onchange = selectTransport;
  selectTransport();
  const save = el("button", "اعتماد وتفعيل استقبال الجهاز");
  const stop = el("button", "إيقاف استقبال الجهاز");
  stop.type = "button";
  stop.disabled = !d.requested_enabled;
  form.append(save, stop);
  dirty(form);
  box.append(form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    save.disabled = true;
    const payload = {
      enabled: true,
      transport: select.value,
      duration: duration.value,
      note: note.value,
    };
    for (const name of [
      "adms_confirmed",
      "shared_risk_accepted",
      "plaintext_accepted",
      "tls_confirmed",
      "domain_confirmed",
    ])
      payload[name] = form.elements[name].checked;
    try {
      await policyPost("devices/" + d.device_id + "/ingress", payload);
      form.dataset.dirty = "false";
      notify(
        "تم اعتماد الاستقبال المحلي. أدخل القيم المعروضة في الجهاز المتوافق؛ إرسال ركاز ما زال متوقفًا.",
      );
      await refresh();
    } catch (e) {
      notify(e.message, true);
    } finally {
      save.disabled = false;
    }
  };
  stop.onclick = async () => {
    stop.disabled = true;
    try {
      await policyPost("devices/" + d.device_id + "/ingress", { enabled: false });
      form.dataset.dirty = "false";
      notify("أُوقف استقبال هذا الجهاز مع حفظ حركاته السابقة.");
      await refresh();
    } catch (e) {
      notify(e.message, true);
      stop.disabled = false;
    }
  };
  box.append(
    el("h3", "خطوات الجهاز وشبكة الموقع"),
    el(
      "p",
      "بعد اعتماد المصدر والاستقبال: COMM ← Cloud Server Settings ← ADMS. في وضع HTTP اجعل Domain Name = OFF، وأدخل 2.25.3.1 وServer Port = 80، وProxy = OFF. احفظ من الجهاز بنفسك ثم راقب آخر اتصال وحركة جديدة. لا تغيّر منفذ Ethernet 4370؛ ليس منفذ ADMS. Gateway هو عنوان بوابة الشبكة الفعلي؛ DNS فعلي مطلوب لاسم النطاق، ولا نخمن عنوان الراوتر. لا تمسح سجلات الجهاز؛ قد يرسل أرشيفه تلقائيًا ويُحفظ وقته الخام محليًا مع منع تكرار الصف المطابق. سجلات تجربة HTTP القديمة تبقى في قسمها المعزول.",
    ),
  );
}
for (const fId of formIds) {
  const f = byId(fId);
  f.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state) return;
    const data = {};
    for (const field of f.elements) {
      if (!field.name) continue;
      if (field.type === "checkbox") data[field.name] = field.checked;
      else if (field.value || field.name !== "id") data[field.name] = field.value;
    }
    const button = f.querySelector("button");
    button.disabled = true;
    try {
      const endpoint = {
        "org-form": "organizations",
        "site-form": "sites",
        "device-form": "devices",
      }[fId];
      const r = await fetch("/manage/api/" + endpoint, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": state.csrf },
        body: JSON.stringify(data),
      });
      const response = await r.json();
      if (!r.ok) {
        notify(errors[response.error] || "تعذّر الحفظ. راجع البيانات وصلاحية الدخول.", true);
        return;
      }
      f.reset();
      f.dataset.dirty = "false";
      if (f.closest("details")) f.closest("details").open = false;
      f.elements.id.value = "";
      if (f.elements.org_id) f.elements.org_id.disabled = false;
      notify("تم الحفظ. لم يُفعّل استقبال جهاز أو إرسال إلى ركاز.");
      await refresh();
    } catch {
      notify("تعذّر الاتصال للحفظ؛ تحقق من النتيجة قبل إعادة المحاولة.", true);
    } finally {
      button.disabled = false;
    }
  });
}
for (const b of document.querySelectorAll("[data-reset]"))
  b.addEventListener("click", () => {
    const f = byId(b.dataset.reset);
    f.reset();
    f.dataset.dirty = "false";
    if (f.closest("details")) f.closest("details").open = false;
    f.elements.id.value = "";
    if (f.elements.org_id) f.elements.org_id.disabled = false;
  });
byId("device-form").elements.org_id.addEventListener("change", () => updateDeviceSites(""));
byId("refresh").addEventListener("click", refresh);
refresh();
setInterval(() => {
  if (
    !document.activeElement?.matches("input,select,textarea") &&
    !document.activeElement?.closest("form") &&
    !document.querySelector('form[data-dirty="true"]')
  )
    refresh();
}, 15000);
byId("connection-device").addEventListener("change", loadConnection);
byId("connection-refresh").addEventListener("click", () => {
  loadReceiver();
  loadConnection();
});

async function loadReceiver() {
  const box = byId("receiver-status");
  try {
    const r = await fetch("/manage/api/receiver", {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!r.ok) throw Error();
    const d = await r.json();
    if (d.managed) {
      box.replaceChildren(
        el("h3", "إعداد السيرفر المشترك"),
        el(
          "p",
          "التحكم في استقبال كل جهاز أصبح من المواقع وإعدادات التوصيل الحالية، دون تعديل ملفات السيرفر لكل جهاز. عدد الأجهزة المفعّل استقبالها: " +
            num(d.receiving_device_count),
        ),
        el(
          "p",
          "HTTP الرقمي: 2.25.3.1:80 مع Domain Name = OFF. HTTPS للنطاق attendance.kalmalki.com:443 للأجهزة التي ثبت توافقها فقط. اختيار البورت 443 وحده لا يثبت دعم HTTPS. كلتا الطريقتين تتطلبان اعتماد مصدر الشبكة والجهاز صراحةً. إرسال ركاز متوقف.",
        ),
      );
      return;
    }
    box.replaceChildren(el("h3", "استقبال ADMS مباشر عبر الإنترنت"));
    const status = el("p", d.reason_ar);
    status.className = d.server_prepared ? "pill good" : "connection-blocked";
    box.append(status);
    if (d.settings) {
      const s = d.settings,
        details = el("dl");
      details.className = "connection-details";
      const pairs = [
        ["Server Address", s.server_address],
        ["Server Port", String(s.server_port)],
        ["Enable Domain Name", "ON — عند دعم الجهاز"],
        ["HTTPS", "ON — يلزم إثبات دعمه في الجهاز قبل التفعيل"],
        ["Server Mode", "ADMS"],
        ["الحماية", "HTTPS + عنوان الإنترنت العام المعتمد للموقع + ربط الجهاز"],
        ["الأجهزة المسموح لها بالاستقبال", String(d.enrolled_device_count)],
        ["الحفظ والتسليم", "محلي فقط — إرسال ركاز متوقف"],
        ["آخر اختبار تجهيز الخادم", time(d.verified_at)],
        ["حالة الجهاز الفعلي", "لا يثبتها اختبار السيرفر؛ تظهر أسفل هذه البطاقة"],
      ];
      for (const [name, value] of pairs) {
        const pair = el("div");
        pair.append(el("dt", name), el("dd", value));
        details.append(pair);
      }
      box.append(details);
    }
    box.append(el("p", d.protection_ar));
    for (const [title, list] of [
      ["حدود الحماية قبل التفعيل", d.limits_ar],
      ["القيم المشتركة بين الأجهزة المتوافقة", d.shared_ar],
      ["ما يلزم اعتمادُه لكل جهاز", d.per_device_ar],
      ["متطلبات شبكة الجهاز", d.network_ar],
    ]) {
      box.append(el("h3", title));
      const ul = el("ul");
      for (const text of list) ul.append(el("li", text));
      box.append(ul);
    }
    const note = el("p", d.next_ar);
    note.className = "connection-blocked";
    box.append(note);
  } catch {
    box.replaceChildren(
      el("p", "تعذّر تأكيد تجهيز نقطة الاستقبال؛ لا تعتمد قيمًا قديمة قبل نجاح التحقق."),
    );
  }
}
async function loadTrial() {
  const box = byId("trial-status");
  try {
    const r = await fetch("/manage/api/trial", { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) throw Error();
    const d = await r.json();
    if (d.configured === false) {
      box.replaceChildren(el("p", "لم تُفتح تجربة معزولة بعد."));
      return;
    }
    document.dispatchEvent(new CustomEvent("bridge:trial", { detail: d }));
    const phase = d.active
      ? "النافذة مفتوحة"
      : d.closed_at
        ? "أُغلقت التجربة"
        : "النافذة غير مفعلة أو انتهت مهلتها";
    box.replaceChildren(el("h3", phase));
    const dl = el("dl");
    dl.className = "connection-details";
    for (const [name, value] of [
      ["الجهاز", d.serial_no],
      ["بداية النافذة", time(d.started_at)],
      ["نهاية النافذة", time(d.ends_at)],
      ["رقم المستخدم المستهدف", d.expected_pin || "لم يحدد"],
      ["أرشيف سابق للنافذة", num(d.counts.historical)],
      ["مرشحات داخل النافذة", num(d.counts.window_candidate)],
      ["أوقات تحتاج مراجعة", num(d.counts.clock_review)],
      ["صفوف مكررة لم تحفظ ثانية", num(d.duplicate_rows)],
      ["آخر دفعة حركات محفوظة", time(d.last_contact_at)],
      ["الإرسال إلى ركاز", "متوقف — التخزين في قاعدة تجربة منفصلة"],
    ]) {
      const pair = el("div");
      pair.append(el("dt", name), el("dd", value));
      dl.append(pair);
    }
    box.append(
      dl,
      el(
        "p",
        d.confirmed
          ? "تمت مطابقة حركات الاختبار مع عدد المحاولات وتأكيد المستخدم."
          : "السجل الحديث مرشح فقط؛ لا نعتبره بصمة الاختبار حتى مطابقة رقم المستخدم والوقت.",
      ),
    );
    table(
      "trial-candidates",
      ["رقم المستخدم", "وقت الجهاز", "UTC", "استلام الخادم", "المطابقة", "إعادات الإرسال"],
      d.candidates.map((e) => [
        e.pin,
        e.raw_device_time,
        e.occurred_at_utc || "غير صالح",
        time(e.received_at),
        (d.confirmed?.events || [d.confirmed?.event]).some((x) => x?.event_id === e.event_id)
          ? "مؤكد من المستخدم"
          : "داخل النافذة — يحتاج مطابقة",
        num(e.duplicate_count),
      ]),
    );
    table(
      "trial-history",
      ["رقم المستخدم", "وقت السجل القديم", "استلامه أثناء التجربة"],
      d.historical_sample.map((e) => [e.pin, e.raw_device_time, time(e.received_at)]),
    );
  } catch {
    box.replaceChildren(el("p", "تعذر قراءة حالة التجربة؛ لا تعتمد العرض السابق."));
  }
}

for (const formId of formIds) dirty(byId(formId));

function renderDeliveryControls(data) {
  const box = byId("delivery-controls");
  if (!box) return;
  box.replaceChildren(el("h3", "اعتماد تسليم الجهاز إلى ركاز"));
  box.append(
    el(
      "p",
      "الاستقبال من الجهاز والتسليم إلى ركاز اعتمادان مستقلان. تُحفظ الحركات قبل الإقرار، ويُرسل الجديد فقط بعد الاعتماد. أرشيف التجربة والسجلات المحلية السابقة لا تدخل الطابور. احتساب الحضور والرواتب لا يُفعّل من هنا.",
    ),
  );
  if (!data.devices.length) {
    box.append(el("p", "لا توجد أجهزة مسجلة."));
    return;
  }
  for (const device of data.devices) {
    const status = device.delivery || {},
      form = el("form");
    form.className = "integration-summary";
    form.append(el("b", device.name), el("p", status.reason_ar || "لم يكتمل تجهيز التكامل."));
    if (status.approved_from)
      form.append(el("p", "حد الحركات الجديدة: " + time(status.approved_from)));
    const label = el("label"),
      check = el("input");
    check.type = "checkbox";
    check.required = true;
    label.append(
      check,
      document.createTextNode(
        status.enabled
          ? " أؤكد إيقاف تسليم هذا الجهاز مع حفظ سجلاته"
          : " أوافق على إرسال الحركات الجديدة فقط لهذا الجهاز إلى مؤسسة ركاز المربوطة؛ دون إعادة إرسال السابق",
      ),
    );
    form.append(label);
    const button = el("button", status.enabled ? "إيقاف تسليم الجهاز" : "اعتماد إرسال الجديد");
    button.type = "submit";
    button.disabled = !status.enabled && (!status.prepared || !status.registry_synced);
    form.append(button);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      button.disabled = true;
      try {
        const response = await fetch("/manage/api/devices/" + device.id + "/delivery", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": state.csrf },
          body: JSON.stringify({ enabled: !status.enabled, confirm_new_only: check.checked }),
        });
        const result = await response.json();
        if (!response.ok) throw Error(result.error || "delivery_refused");
        notify(
          status.enabled
            ? "أُوقف التسليم مع حفظ السجلات"
            : "اعتمد تسليم الجديد فقط؛ لم يتغير إعداد الجهاز أو تفعيل استقباله",
        );
        await refresh();
      } catch (error) {
        notify("تعذر اعتماد التسليم: " + error.message, true);
        button.disabled = false;
      }
    });
    box.append(form);
  }
}
