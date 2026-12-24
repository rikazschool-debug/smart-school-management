"use strict";
(() => {
  const icons = {
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    building:
      '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 7h1m4 0h1M9 11h1m4 0h1M9 15h1m4 0h1M10 21v-3h4v3"/>',
    pin: '<path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    device:
      '<rect x="5" y="2" width="14" height="20" rx="2.5"/><path d="M9 5h6M10 19h4M8 10h8M8 13h8"/>',
    link: '<path d="m10 13 4-4m-6 7-2 2a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m4 0 2-2a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0" transform="translate(1 0)"/>',
    sync: '<path d="M20 7h-5m5 0V2M4 17h5m-5 0v5M5 8a8 8 0 0 1 14-3l1 2M4 17l1 2a8 8 0 0 0 14-3"/>',
    shield: '<path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z"/><path d="m8 12 3 3 5-6"/>',
    archive: '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M9 12h6"/>',
    home: '<path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-7h6v7"/>',
    refresh:
      '<path d="M20 7h-5m5 0V2M4 17h5m-5 0v5M5 8a8 8 0 0 1 14-3l1 2M4 17l1 2a8 8 0 0 0 14-3"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
    document: '<path d="M14 2H5v20h14V7Zm0 0v5h5M8 12h8M8 16h8"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
    arrow: '<path d="M20 12H4m6-6-6 6 6 6"/>',
    plus: '<path d="M12 4v16M4 12h16"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
    fingerprint:
      '<path d="M5 9a7 7 0 0 1 14 0m-9 11c2-4 2-7 2-11m-5 0a5 5 0 0 1 10 0c0 6-1 10-2 13M3 14V9a9 9 0 0 1 18 0v4M7 9c0 5-1 8-3 11m4-3c1-3 1-5 1-8a3 3 0 0 1 6 0c0 6-1 10-2 13M19 16l-1 6"/>',
  };
  function icon(name) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "icon");
    s.setAttribute("aria-hidden", "true");
    s.innerHTML = icons[name] || icons.grid;
    return s;
  }
  function decorate(root = document) {
    for (const n of root.querySelectorAll("[data-icon]:not([data-ready])")) {
      n.replaceChildren(icon(n.dataset.icon));
      n.dataset.ready = "true";
    }
  }
  const number = (n) => new Intl.NumberFormat("ar-SA-u-nu-latn").format(n || 0),
    tables = new Map(),
    pages = {},
    sizes = {},
    controllers = new Map();
  const views = {
    overview: ["نظرة عامة", "صورة واضحة عن الأجهزة والحركات وحالة التشغيل.", "overview"],
    organizations: [
      "المؤسسات",
      "الجهات المالكة، ومواقعها، وأجهزة الحضور التابعة لها.",
      "organizations",
    ],
    locations: ["المواقع والفروع", "تنظيم المواقع واعتماد مصادر اتصالها.", "sites"],
    devices: ["أجهزة الحضور", "إدارة الأجهزة ومتابعة حالتها الإدارية واستقبال حركاتها.", "devices"],
    "device-connection": [
      "إعدادات التوصيل",
      "اعتماد استقبال كل جهاز، وعرض بيانات اتصاله الفعلية.",
      "connections",
    ],
    records: ["الحركات والسجلات", "بحث وتصفية ومراجعة كاملة للحركات المحفوظة.", "records"],
    integration: [
      "تكامل ركاز",
      "حالة الربط والمزامنة والتسليم، مستقلة عن الاستقبال المحلي.",
      "integration",
    ],
    diagnostics: [
      "المحاولات والأخطاء",
      "مراقبة محاولات التسليم وأخطاء تشغيل الخدمة.",
      "diagnostics",
    ],
    "http-trial": [
      "أرشيف التجربة المعزول",
      "سجلات تجربة الربط محفوظة مستقلًا، دون تأثير على الحضور أو الرواتب.",
      "trial",
    ],
  };
  let current = "overview",
    context = { org_id: "", site_id: "", from: "", to: "" },
    recordScope = {},
    trialSearch = "",
    exporting = false,
    lastSummary = null;
  function defaults() {
    const end = new Date(Date.now() + 10800000),
      start = new Date(end.getTime() - 6 * 86400000);
    return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
  }
  Object.assign(context, defaults());
  byId("filter-from").value = context.from;
  byId("filter-to").value = context.to;
  function visible(kind, rows) {
    return rows.filter(
      (x) =>
        (!context.org_id || (kind === "organizations" ? x.id : x.org_id) === context.org_id) &&
        (!context.site_id ||
          (kind === "sites"
            ? x.id === context.site_id
            : kind === "devices"
              ? x.site_id === context.site_id
              : true)),
    );
  }
  function value(x) {
    return x instanceof Node ? x.textContent : String(x ?? "");
  }
  function filtered(cache) {
    const excluded = cache.headers.findIndex((h) => h === "الإجراء"),
      rows = cache.rows.filter(
        (row) =>
          !cache.q ||
          row
            .filter((_, i) => i !== excluded)
            .map(value)
            .join(" ")
            .toLocaleLowerCase("ar")
            .includes(cache.q.toLocaleLowerCase("ar")),
      );
    if (cache.sort !== null)
      rows.sort(
        (a, b) =>
          value(a[cache.sort]).localeCompare(value(b[cache.sort]), "ar", { numeric: true }) *
          cache.dir,
      );
    return rows;
  }
  function badge(v) {
    const text = String(v ?? "—");
    if (
      ["فعّال", "فعّالة", "مفعّل", "فعال", "صالح", "تم التسليم", "مؤكد من المستخدم"].includes(text)
    ) {
      const n = el("span", text);
      n.className = "pill good";
      return n;
    }
    if (["موقوف", "موقوفة", "متوقف", "غير معتمد", "غير مفعّل", "غير مرتبط"].includes(text)) {
      const n = el("span", text);
      n.className = "pill neutral";
      return n;
    }
    if (
      ["تحتاج مراجعة", "وقت غير صالح", "وقت مستقبلي", "وقت قديم", "إعادة محاولة", "محجوب"].includes(
        text,
      )
    ) {
      const n = el("span", text);
      n.className = "pill warning";
      return n;
    }
    return document.createTextNode(text);
  }
  function dataTable(id, headers, rows, settings = {}) {
    const box = byId(id);
    if (!box) return;
    const previous = tables.get(id),
      cache = {
        q: previous?.q || "",
        page: previous?.page || 1,
        size: previous?.size || 10,
        sort: previous?.sort ?? null,
        dir: previous?.dir || 1,
        headers,
        rows,
        settings,
      };
    tables.set(id, cache);
    box.className = "data-table";
    box.replaceChildren();
    const server = settings.server,
      toolbar = el("div");
    toolbar.className = "table-toolbar";
    if (!server && !settings.compact) {
      const label = el("label");
      label.className = "table-search";
      label.append(icon("search"));
      const search = el("input");
      search.type = "search";
      search.placeholder = "بحث في هذا الجدول…";
      search.setAttribute("aria-label", "البحث في الجدول");
      search.value = cache.q;
      search.oninput = () => {
        cache.q = search.value;
        cache.page = 1;
        paint();
      };
      label.append(search);
      toolbar.append(label);
    }
    const tools = el("div");
    tools.className = "table-tools";
    if (!settings.compact) {
      tools.append(el("span", "عدد الصفوف"));
      const size = el("select");
      size.setAttribute("aria-label", "عدد الصفوف في الصفحة");
      for (const n of [10, 25, 50, 100]) {
        const option = el("option", number(n));
        option.value = String(n);
        size.append(option);
      }
      size.value = String(server?.size || cache.size);
      size.onchange = () => {
        if (server) server.onPage(1, Number(size.value));
        else {
          cache.size = Number(size.value);
          cache.page = 1;
          paint();
        }
      };
      tools.append(size);
      toolbar.append(tools);
      box.append(toolbar);
    }
    const wrap = el("div");
    wrap.className = "table-wrap";
    const t = el("table"),
      head = el("thead"),
      body = el("tbody");
    t.append(head, body);
    wrap.append(t);
    const blank = el("div");
    blank.className = "empty";
    const foot = el("div");
    foot.className = "table-pagination";
    box.append(wrap, blank, foot);
    function paint() {
      const list = server ? rows : filtered(cache),
        total = server?.total ?? list.length,
        size = server?.size || cache.size,
        page = server?.page ?? Math.min(cache.page, Math.max(1, Math.ceil(total / size))),
        shown = server || settings.compact ? list : list.slice((page - 1) * size, page * size);
      cache.page = page;
      head.replaceChildren();
      body.replaceChildren();
      const tr = el("tr");
      for (const [i, h] of headers.entries()) {
        const th = el("th");
        th.scope = "col";
        if (!server && !settings.compact && h !== "الإجراء") {
          const b = el("button", h + (cache.sort === i ? (cache.dir === 1 ? " ↑" : " ↓") : ""));
          b.className = "sort-button";
          b.type = "button";
          b.onclick = () => {
            cache.dir = cache.sort === i ? -cache.dir : 1;
            cache.sort = i;
            paint();
          };
          th.append(b);
        } else th.textContent = h;
        tr.append(th);
      }
      head.append(tr);
      for (const row of shown) {
        const rowNode = el("tr");
        for (const v of row) {
          const td = el("td");
          td.append(v instanceof Node ? v : badge(v));
          rowNode.append(td);
        }
        body.append(rowNode);
      }
      wrap.hidden = !shown.length;
      blank.hidden = shown.length > 0;
      blank.replaceChildren(
        icon(id.includes("record") ? "activity" : "search"),
        el("b", total ? "لا توجد نتائج مطابقة للبحث" : "لا توجد سجلات في نطاق العرض الحالي"),
        el(
          "p",
          id.includes("record")
            ? "تظهر الحركات هنا بعد اتصال جهاز معتمد وحفظ حركاته. أرشيف التجربة مستقل."
            : "تظهر هنا البيانات المسجلة فعليًا. يمكنك تعديل الفلاتر أو إضافة بيانات من القسم نفسه.",
        ),
      );
      foot.replaceChildren();
      if (settings.compact) {
        foot.hidden = true;
        return;
      }
      foot.hidden = false;
      foot.append(
        el(
          "span",
          total
            ? "عرض " +
                number((page - 1) * size + 1) +
                "–" +
                number(Math.min(total, (page - 1) * size + shown.length)) +
                " من " +
                number(total) +
                " سجل"
            : "عدد السجلات: 0",
        ),
      );
      const actions = el("div");
      actions.className = "pager-buttons";
      const back = el("button", "السابق"),
        next = el("button", "التالي");
      back.type = next.type = "button";
      back.disabled = page <= 1;
      next.disabled = page * size >= total;
      const turn = (n) => {
        if (server) server.onPage(n, size);
        else {
          cache.page = n;
          paint();
        }
      };
      back.onclick = () => turn(page - 1);
      next.onclick = () => turn(page + 1);
      actions.append(
        back,
        el("span", "صفحة " + number(page) + " / " + number(Math.max(1, Math.ceil(total / size)))),
        next,
      );
      foot.append(actions);
    }
    paint();
  }
  function query(dataset, full = false) {
    const p = new URLSearchParams({ dataset });
    for (const [k, v] of Object.entries(context)) if (v) p.set(k, v);
    if (dataset === "records" || (dataset === "all" && current === "records")) {
      for (const [key, v] of Object.entries(recordScope)) if (v) p.set(key, v);
    }
    if (dataset === "trial" && trialSearch) p.set("q", trialSearch);
    if (dataset === "connections" && byId("connection-device").value)
      p.set("device_id", byId("connection-device").value);
    if (full) p.set("export", "1");
    else {
      p.set("page", String(pages[dataset] || 1));
      p.set("size", String(sizes[dataset] || 25));
    }
    return p;
  }
  const reportErrors = {
    invalid_report_date: "راجع تاريخ البداية والنهاية.",
    invalid_report_scope: "الفلاتر لا تتطابق مع المؤسسة أو الموقع أو الجهاز.",
    report_too_large: "التقرير أكبر من 50 ألف صف؛ ضيّق الفترة أو الموقع ثم أعد التصدير.",
    report_range_too_large: "اختر فترة أقصر للإحصائيات.",
    invalid_report_query: "تعذّر قراءة فلاتر التقرير.",
  };
  async function getReport(dataset, full = false, overrides = {}) {
    const key = dataset + (full ? "export" : "view");
    if (!full) controllers.get(key)?.abort();
    const controller = new AbortController();
    controllers.set(key, controller);
    const params = query(dataset, full);
    for (const [k, v] of Object.entries(overrides)) params.set(k, v);
    const response = await fetch("/manage/api/reports?" + params, {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    });
    const data = await response.json();
    if (!response.ok)
      throw Error(
        reportErrors[data.error] || "تعذّر تحميل التقرير؛ تحقق من الاتصال وصلاحية الدخول.",
      );
    return data;
  }
  function chart(metrics) {
    const host = byId("trend-chart");
    host.replaceChildren();
    const ns = "http://www.w3.org/2000/svg",
      svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 620 225");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "عدد الحركات حسب وقت الاستلام");
    const max = Math.max(1, ...metrics.trend.map((x) => x.count));
    function shape(tag, attrs, text) {
      const n = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (text !== undefined) n.textContent = text;
      svg.append(n);
      return n;
    }
    for (let i = 0; i < 4; i++) {
      const y = 18 + i * 52;
      shape("line", {
        x1: 35,
        y1: y,
        x2: 610,
        y2: y,
        stroke: "#edf2ed",
        "stroke-dasharray": "4 5",
      });
      shape(
        "text",
        { x: 25, y: y + 3, fill: "#a4b0a4", "font-size": 10, "text-anchor": "end" },
        number(Math.round((max * (3 - i)) / 3)),
      );
    }
    const n = metrics.trend.length,
      w = 560 / Math.max(1, n);
    for (const [i, b] of metrics.trend.entries()) {
      const h = (156 * b.count) / max,
        x = 42 + i * w;
      const bar = shape("rect", {
          x: x + w * 0.2,
          y: 174 - h,
          width: w * 0.6,
          height: h,
          rx: 4,
          fill: "#4d8b6b",
        }),
        title = document.createElementNS(ns, "title");
      title.textContent = b.from + (b.from === b.to ? "" : " — " + b.to) + ": " + b.count;
      bar.append(title);
      if (n <= 7 || i % 2 === 0 || i === n - 1)
        shape(
          "text",
          { x: x + w / 2, y: 201, fill: "#9dac9f", "font-size": 10, "text-anchor": "middle" },
          b.from.slice(8) + "/" + b.from.slice(5, 7),
        );
    }
    host.append(svg);
    if (!metrics.events) {
      const message = el("div");
      message.className = "chart-empty";
      message.append(
        icon("activity"),
        el("b", "لا توجد حركات محفوظة خلال هذه الفترة"),
        el("small", "ستظهر الإحصائيات تلقائيًا بعد استقبال حركات فعلية."),
      );
      host.append(message);
    }
    const box = byId("device-chart");
    box.replaceChildren();
    const donut = el("div");
    donut.className = "donut";
    donut.style.setProperty(
      "--slice",
      (metrics.devices ? (360 * metrics.receiving) / metrics.devices : 0) + "deg",
    );
    const center = el("div");
    center.className = "donut-center";
    center.append(el("b", number(metrics.devices)), el("span", "إجمالي الأجهزة"));
    donut.append(center);
    box.append(donut);
    const legend = el("div");
    legend.className = "chart-legend";
    for (const [label, count, off] of [
      ["الاستقبال مفعّل", metrics.receiving, false],
      ["الاستقبال متوقف", metrics.devices - metrics.receiving, true],
    ]) {
      const item = el("span");
      item.className = "legend-item" + (off ? " off" : "");
      item.append(el("i"), el("span", label), el("b", number(count)));
      legend.append(item);
    }
    box.append(legend);
  }
  function showMetrics(m) {
    for (const [id, n] of [
      ["devices-total", m.devices],
      ["receiving-total", m.receiving],
      ["events-total", m.events],
      ["sites-total", m.sites],
      ["local-total", m.local],
      ["pending-total", m.pending],
      ["success-total", m.delivered],
      ["failed-total", m.review],
    ])
      byId(id).textContent = number(n);
    byId("devices-sub").textContent = number(m.administrative_active) + " فعّال إداريًا";
    byId("online-sub").textContent = number(m.online) + " باتصال حديث بعد الاعتماد";
    byId("users-sub").textContent = number(m.users) + " رقم مستخدم مختلف في الحركات";
    byId("sources-sub").textContent = number(m.approved_sources) + " موقع بمصدر شبكة معتمد";
    byId("records-nav-count").textContent = number(m.events);
    byId("records-nav-count").title = "حركات الفترة المحددة";
    chart(m);
    const box = byId("site-distribution");
    box.replaceChildren();
    if (!m.by_site.length) {
      box.className = "empty";
      box.append(icon("pin"), el("b", "لا توجد مواقع في نطاق العرض"));
    } else {
      box.className = "";
      const max = Math.max(1, ...m.by_site.map((s) => s.devices));
      for (const site of [...m.by_site].sort((a, b) => b.devices - a.devices)) {
        const row = el("div");
        row.className = "site-row";
        row.append(
          el("span", site.name),
          el("small", "الأجهزة: " + number(site.devices) + " · الحركات: " + number(site.records)),
        );
        const bar = el("div");
        bar.className = "site-bar";
        const fill = el("span");
        fill.style.width = (100 * site.devices) / max + "%";
        bar.append(fill);
        row.append(bar);
        box.append(row);
      }
    }
  }
  async function serverTable(dataset, id) {
    const data = await getReport(dataset),
      section = data.sections.find((s) => s.key === dataset);
    if (!section) return;
    dataTable(id, section.columns, section.rows, {
      server: {
        total: section.total,
        page: section.page,
        size: section.size,
        onPage: (p, s) => {
          pages[dataset] = p;
          sizes[dataset] = s;
          loadView();
        },
      },
    });
    if (dataset === "records") byId("records-nav-count").textContent = number(section.total);
  }
  async function loadView() {
    if (!lastSummary) return;
    const requested = current;
    try {
      if (current === "overview") {
        const [report, latest] = await Promise.all([
          getReport("overview"),
          getReport("records", false, { page: 1, size: 10 }),
        ]);
        if (current !== requested) return;
        showMetrics(report.metrics);
        const section = latest.sections[0];
        dataTable("overview-records", section.columns, section.rows.slice(0, 5), { compact: true });
      } else if (current === "records") await serverTable("records", "records-list");
      else if (current === "http-trial") await serverTable("trial", "trial-records-list");
      else if (current === "diagnostics")
        await Promise.all([
          serverTable("attempts", "attempt-list"),
          serverTable("errors", "errors-list"),
        ]);
    } catch (e) {
      if (e.name !== "AbortError") {
        notify(e.message, true);
        const target = {
          overview: "trend-chart",
          records: "records-list",
          "http-trial": "trial-records-list",
          diagnostics: "attempt-list",
        }[current];
        if (target) {
          const box = byId(target);
          box.replaceChildren(
            el("p", "تعذر تحديث البيانات. أعد المحاولة؛ لا تعتبر العرض السابق حالة حالية."),
          );
        }
      }
    }
  }
  function route() {
    current = Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : "overview";
    for (const section of document.querySelectorAll(".view"))
      section.hidden = section.id !== current;
    for (const a of document.querySelectorAll("nav a")) {
      const active = a.hash === "#" + current;
      a.classList.toggle("active", active);
      if (active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    byId("page-title").textContent = views[current][0];
    byId("page-description").textContent = views[current][1];
    byId("breadcrumb-current").textContent = views[current][0];
    document.title = views[current][0] + " | ركاز للحضور";
    loadView();
  }
  function selectOptions(select, rows, chosen, all) {
    select.replaceChildren();
    const blank = el("option", all);
    blank.value = "";
    select.append(blank);
    for (const row of rows) {
      const option = el("option", row.name);
      option.value = row.id;
      select.append(option);
    }
    select.value = chosen || "";
  }
  function summary(data) {
    lastSummary = data;
    selectOptions(byId("filter-org"), data.organizations, context.org_id, "كل المؤسسات");
    selectOptions(
      byId("filter-site"),
      data.sites.filter((s) => !context.org_id || s.org_id === context.org_id),
      context.site_id,
      "كل المواقع",
    );
    selectOptions(
      byId("record-device"),
      visible("devices", data.devices),
      byId("record-device").value,
      "كل الأجهزة",
    );
    byId("devices-nav-count").textContent = number(data.devices.length);
    byId("rail-mode").textContent = data.delivery_enabled
      ? "تسليم ركاز مفعّل"
      : "الحفظ المحلي · تسليم ركاز متوقف";
    byId("integration-mode").textContent = data.delivery_enabled
      ? "التسليم مفعّل"
      : "التسليم متوقف";
    byId("integration-mode").className = "pill " + (data.delivery_enabled ? "good" : "neutral");
    byId("integration-title").textContent = data.delivery_enabled
      ? "تسليم الحركات إلى ركاز مفعّل"
      : "الحفظ محلي — الإرسال إلى ركاز متوقف";
    for (const n of document.querySelectorAll("[data-count]"))
      n.textContent = number(visible(n.dataset.count, data[n.dataset.count]).length) + " مسجّل";
    byId("mode").textContent =
      (data.intake_enabled
        ? "خدمة الاستقبال جاهزة؛ تفعيل كل جهاز مستقل."
        : "استقبال الأجهزة متوقف.") +
      " " +
      (data.delivery_enabled ? "تسليم ركاز مفعّل." : "تسليم ركاز متوقف — الحركات تُحفظ محليًا.");
    decorate();
    loadView();
  }
  function trialSummary(d) {
    byId("trial-phase").textContent = d.active
      ? "النافذة مفتوحة"
      : d.closed_at
        ? "تجربة مغلقة ومحفوظة"
        : "غير مفعلة";
    byId("trial-phase").className = "pill " + (d.active ? "warning" : "neutral");
    byId("trial-nav-count").textContent = number(d.total_events);
    const box = byId("trial-metrics");
    box.replaceChildren();
    for (const [label, count] of [
      ["إجمالي الأرشيف", d.total_events],
      ["سجلات قبل النافذة", d.counts.historical],
      ["حركات مؤكدة", d.confirmed?.events?.length || 0],
      ["صفوف مكررة مستبعدة", d.duplicate_rows],
    ]) {
      const card = el("article");
      card.append(el("b", number(count)), el("span", label));
      box.append(card);
    }
  }
  async function exportTo(format) {
    if (exporting || !lastSummary) return;
    exporting = true;
    for (const id of ["export-xlsx", "export-pdf"]) byId(id).disabled = true;
    byId("export-progress").hidden = false;
    try {
      const dataset = byId("export-scope").value === "all" ? "all" : views[current][2],
        report = await getReport(dataset, true),
        tableId = {
          organizations: "org-list",
          sites: "site-list",
          devices: "device-list",
          integration: "sync-list",
        }[dataset],
        cache = tables.get(tableId);
      if (cache) {
        const action = cache.headers.findIndex((h) => h === "الإجراء"),
          headers = cache.headers.filter((_, i) => i !== action),
          rows = filtered(cache).map((row) => row.filter((_, i) => i !== action).map(value));
        report.sections = [
          { key: dataset, title: report.title, columns: headers, rows, total: rows.length },
        ];
        if (cache.q) report.filters.push("بحث الجدول: " + cache.q);
      }
      await window.BridgeExport.run(format, report, (text) => {
        byId("export-progress-text").textContent = text;
      });
      notify("تم تنزيل تقرير " + (format === "xlsx" ? "Excel" : "PDF") + " المطابق للفلاتر.");
    } catch (e) {
      notify(
        e.name === "AbortError"
          ? "أُلغي طلب التصدير؛ حاول مجددًا."
          : e.message || "تعذّر إنشاء الملف؛ لم تتغير البيانات.",
        true,
      );
    } finally {
      exporting = false;
      byId("export-progress").hidden = true;
      for (const id of ["export-xlsx", "export-pdf"]) byId(id).disabled = false;
    }
  }
  window.dashboard = {
    table: dataTable,
    visible,
    decorate,
    exportTo,
    get current() {
      return current;
    },
  };
  document.addEventListener("bridge:summary", (e) => summary(e.detail));
  document.addEventListener("bridge:trial", (e) => trialSummary(e.detail));
  window.addEventListener("hashchange", () => {
    route();
    window.scrollTo(0, 0);
  });
  window.addEventListener("load", () => window.scrollTo(0, 0));
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || !Object.hasOwn(views, a.hash.slice(1))) return;
    e.preventDefault();
    history.pushState(null, "", a.hash);
    route();
    window.scrollTo(0, 0);
  });
  byId("context-filters").onsubmit = (e) => {
    e.preventDefault();
    const next = {
      org_id: byId("filter-org").value,
      site_id: byId("filter-site").value,
      from: byId("filter-from").value,
      to: byId("filter-to").value,
    };
    if (next.from && next.to && next.from > next.to) {
      notify("تاريخ البداية يجب أن يسبق تاريخ النهاية.", true);
      return;
    }
    context = next;
    byId("context-filters").dataset.dirty = "false";
    for (const k of Object.keys(pages)) pages[k] = 1;
    if (state) render(state);
  };
  byId("filter-org").onchange = () =>
    selectOptions(
      byId("filter-site"),
      lastSummary?.sites.filter(
        (s) => !byId("filter-org").value || s.org_id === byId("filter-org").value,
      ) || [],
      "",
      "كل المواقع",
    );
  byId("clear-filters").onclick = () => {
    context = { org_id: "", site_id: "", ...defaults() };
    byId("filter-from").value = context.from;
    byId("filter-to").value = context.to;
    byId("record-filters").reset();
    byId("trial-search").value = "";
    recordScope = {};
    trialSearch = "";
    for (const id of ["context-filters", "record-filters", "trial-filters"])
      byId(id).dataset.dirty = "false";
    for (const k of Object.keys(pages)) pages[k] = 1;
    if (state) render(state);
  };
  byId("record-filters").onsubmit = (e) => {
    e.preventDefault();
    recordScope = {
      q: byId("record-search").value,
      device_id: byId("record-device").value,
      state: byId("record-state").value,
      quality: byId("record-quality").value,
    };
    byId("record-filters").dataset.dirty = "false";
    pages.records = 1;
    loadView();
  };
  byId("trial-filters").onsubmit = (e) => {
    e.preventDefault();
    trialSearch = byId("trial-search").value;
    byId("trial-filters").dataset.dirty = "false";
    pages.trial = 1;
    loadView();
  };
  byId("export-xlsx").onclick = () => exportTo("xlsx");
  byId("export-pdf").onclick = () => exportTo("pdf");
  for (const id of ["context-filters", "record-filters", "trial-filters"]) dirty(byId(id));
  decorate();
  route();
})();
