# Browser journey for the previous-balance panels, the guardian children list and the procurement forms.
# Needs: sf-prev-fixture.ts setup (+ pc-browser-fixture.ts setup --open for `forms`).
# Run: python3 scripts/sf-prev-journey.py before | after | forms     (`after` = once sf-prev-e2e.ts pay has recorded the 400)
import asyncio, json, re, sys, requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
MODE = sys.argv[1] if len(sys.argv) > 1 else "before"
S = Path("/tmp/browser/sfprev/shots"); S.mkdir(parents=True, exist_ok=True)
B = "http://localhost:8080"
expect.set_options(timeout=25_000)
res = []
def chk(n, ok=True, info=""): res.append((n, ok)); print("PASS" if ok else "FAIL", n, info)
AR = "٠١٢٣٤٥٦٧٨٩"
def amt(s):  # the same amount in Latin or Arabic digits
    return re.compile("".join(f"[{c}{AR[int(c)]}]" if c.isdigit() else "[,٬]" if c == "," else "[.٫]" if c == "." else re.escape(c) for c in s))
async def login(b, email, pw, mobile=False):
    vp = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 1800}
    ctx = await b.new_context(viewport=vp, locale="ar"); pg = await ctx.new_page()
    pg.on("pageerror", lambda e: print("PAGEERROR", email.split("-")[1], e))
    tok = requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": email, "password": pw}).json()
    await pg.goto(B + "/", wait_until="domcontentloaded"); await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(tok)])
    return ctx, pg
async def no_overflow(pg, name):
    w = await pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
    chk(f"{name}: no sideways scroll on phone", w[0] <= w[1] + 1, w)
async def settled(pg):  # the side panel slides in; shoot only once it has stopped inside the viewport
    await pg.wait_for_function("() => { const e = document.querySelector('[data-testid=previous-detail]'); if (!e) return false; const r = e.getBoundingClientRect(); return Math.round(r.left) === 0 && !e.getAnimations().some((a) => a.playState === 'running'); }")
async def fail(pg, tag):
    print("FAILED at", pg.url); print((await pg.locator("body").aria_snapshot())[:6000]); await pg.screenshot(path=str(S / f"failure_{tag}.png"))

async def finance(b):
    fx = json.load(open("/tmp/browser/sfprev/fixture.json")); U = fx["users"]
    E = {"k1": "1,000.00", "k2": "500.00", "family": "1,500.00", "school": "2,500.00"} if MODE == "before" else {"k1": "600.00", "k2": "500.00", "family": "1,100.00", "school": "2,100.00"}
    K1, K2 = "سلطان ناصر العتيبي", "ريم ناصر العتيبي"
    # ---- guardian
    c, g = await login(b, U["guardian"]["email"], fx["pw"])
    try:
        await g.goto(f"{B}/app/family-finance", wait_until="domcontentloaded")
        nav = g.get_by_test_id("family-finance-nav")
        await expect(nav.get_by_role("link", name=K1)).to_be_visible(); await expect(nav.get_by_role("link", name=K2)).to_be_visible()
        await expect(nav.get_by_role("link", name="ملخص الأسرة")).to_be_visible()
        chk("guardian side menu lists «ملخص الأسرة» and both children under «الحسابات المالية»")
        await expect(g.get_by_test_id("family-previous")).to_contain_text(amt(E["family"]))
        chk(f"family summary shows previous balance {E['family']}")
        await g.get_by_test_id("family-previous").click()
        sheet = g.get_by_test_id("previous-detail")
        await expect(sheet.get_by_test_id("prev-students").get_by_role("button")).to_have_count(2)
        await expect(sheet.get_by_test_id("prev-students").get_by_role("button", name=K1)).to_contain_text(amt(E["k1"]))
        await expect(sheet.get_by_test_id("prev-students").get_by_role("button", name=K2)).to_contain_text(amt(E["k2"]))
        await expect(sheet.get_by_test_id("prev-sum")).to_contain_text(amt(E["family"])); await expect(sheet.get_by_text("مطابق للمبلغ المعروض")).to_be_visible()
        chk(f"family panel splits {E['family']} by child ({E['k1']} + {E['k2']}) and the sum matches")
        await sheet.get_by_test_id("prev-students").get_by_role("button", name=K2).click()
        await expect(sheet.get_by_test_id("prev-items").get_by_role("listitem").filter(has_text="مواصلات")).to_have_count(1)
        await expect(sheet.get_by_test_id("prev-items")).not_to_contain_text("دراسة"); await expect(sheet.get_by_test_id("prev-sum")).to_contain_text(amt(E["k2"]))
        chk("second child inside the panel: transport item only")
        await g.keyboard.press("Escape"); await expect(sheet).to_be_hidden()
        await nav.get_by_role("link", name=K1).click()
        panel = g.get_by_test_id("child-panel")
        await expect(panel).to_contain_text(f"رسوم {K1}"); await expect(panel.get_by_test_id("child-previous")).to_contain_text(amt(E["k1"]))
        await expect(g.get_by_role("heading", name=re.compile("سندات القبض — " + K1))).to_be_visible()
        chk(f"choosing the first child from the side menu shows his fees, previous balance {E['k1']} and his receipts only")
        await g.get_by_test_id("family-children").scroll_into_view_if_needed()
        await g.screenshot(path=str(S / f"3_guardian_child_{MODE}.png"))
        await panel.get_by_test_id("child-previous").click()
        await expect(sheet.get_by_test_id("prev-items").get_by_role("listitem").filter(has_text="دراسة")).to_have_count(1)
        await expect(sheet.get_by_test_id("prev-items")).not_to_contain_text("مواصلات"); await expect(sheet.get_by_test_id("prev-sum")).to_contain_text(amt(E["k1"]))
        await expect(sheet.get_by_test_id("prev-items")).to_contain_text("ناصر العتيبي"); await expect(sheet.get_by_test_id("prev-items")).to_contain_text("العام الأصلي")
        if MODE == "after":
            await expect(sheet.get_by_test_id("prev-items")).to_contain_text(amt("400.00"))
            await sheet.get_by_role("button", name=re.compile("سند")).last.click()
            await expect(g.get_by_role("dialog", name="سند القبض")).to_be_visible(); await g.keyboard.press("Escape"); await expect(g.get_by_role("dialog", name="سند القبض")).to_be_hidden()
            chk("guardian opens the receipt of the 400 payment from the item")
        chk("first child's panel: tuition item only, with guardian, original year and amounts")
        await settled(g); await sheet.screenshot(path=str(S / f"3b_guardian_previous_{MODE}.png"))
        await g.keyboard.press("Escape"); await expect(sheet).to_be_hidden()
        await nav.get_by_role("link", name=K2).click()
        await expect(panel).to_contain_text(f"رسوم {K2}"); await expect(panel).to_contain_text("رسوم العام غير مهيّأة")
        await expect(panel.get_by_test_id("child-previous")).to_contain_text(amt(E["k2"]))
        chk("second child: fees «غير مهيّأة» while the previous balance still shows")
    except Exception:
        await fail(g, "guardian"); raise
    await c.close()
    # ---- accounting (granted accountant)
    c, a = await login(b, U["accountant"]["email"], fx["pw"])
    try:
        await a.goto(f"{B}/app/finance?v=dashboard", wait_until="domcontentloaded")
        kpi = a.get_by_test_id("kpi-previous-remaining")
        await expect(kpi).to_contain_text(amt(E["school"])); await kpi.click()
        sheet = a.get_by_test_id("previous-detail")
        st = sheet.get_by_test_id("prev-students")
        await expect(st.get_by_role("button")).to_have_count(4)
        await expect(st.get_by_role("button", name=K1)).to_contain_text(amt(E["k1"])); await expect(st.get_by_role("button", name=K2)).to_contain_text(amt(E["k2"]))
        await expect(st.get_by_role("button", name=K1)).to_contain_text("ناصر العتيبي"); await expect(st.get_by_role("button", name="طالب بلا ولي أمر مرتبط")).to_contain_text("غير مرتبط")
        await expect(sheet.get_by_test_id("prev-expected")).to_contain_text(amt(E["school"])); await expect(sheet.get_by_test_id("prev-sum")).to_contain_text(amt(E["school"]))
        chk(f"accounting card {E['school']} opens the split by student; sum matches; guardian names and «غير مرتبط» shown")
        await settled(a); await a.screenshot(path=str(S / f"2_accounting_previous_{MODE}.png"))
        await st.get_by_role("button", name=K1).click()
        items = sheet.get_by_test_id("prev-items")
        await expect(items.get_by_role("listitem").filter(has_text="دراسة")).to_have_count(1); await expect(sheet.get_by_test_id("prev-sum")).to_contain_text(amt(E["k1"]))
        for t in ["المبلغ الأصلي", "الخصم", "المسدد", "المتبقي", "العام الأصلي", "مدرسة الرصيد السابق التجريبية"]: await expect(items).to_contain_text(t)
        await items.screenshot(path=str(S / f"2b_accounting_items_{MODE}.png"))
        await a.keyboard.press("Escape"); await expect(sheet).to_be_hidden()
        await expect(a).to_have_url(re.compile(r"v=dashboard"))
        await a.goto(f"{B}/app/finance?v=accounts", wait_until="domcontentloaded")
        row = a.get_by_role("row").filter(has_text=K1)
        await expect(row.get_by_test_id("row-previous")).to_contain_text(amt(E["k1"]))
        await expect(a.get_by_role("row").filter(has_text=K2).get_by_test_id("row-previous")).to_contain_text(amt(E["k2"]))
        await expect(a.get_by_role("row").filter(has_text=K2)).to_contain_text("رسوم العام غير مهيّأة")
        await row.get_by_test_id("row-previous").click()
        await expect(items.locator("> li")).to_have_count(1); await expect(sheet.get_by_test_id("prev-expected")).to_contain_text(amt(E["k1"])); await expect(sheet.get_by_test_id("prev-sum")).to_contain_text(amt(E["k1"]))
        await expect(sheet.get_by_text("مطابق للمبلغ المعروض")).to_be_visible()
        chk(f"student row «رصيد سابق» {E['k1']} opens his items directly; sibling row stays {E['k2']}")
        if MODE == "after":
            await expect(items).to_contain_text(amt("400.00"))
            await items.get_by_role("button", name=re.compile("سند")).last.click()
            dlg = a.get_by_role("dialog", name="سند القبض"); await expect(dlg).to_be_visible(); await expect(dlg).to_contain_text(amt("400.00"))
            chk("accounting opens the original receipt of the 400 payment")
            await a.keyboard.press("Escape")
        else:
            # the first child's item has no payment yet; another student's partly-paid item carries its original receipt
            await a.keyboard.press("Escape"); await expect(sheet).to_be_hidden()
            await a.get_by_role("row").filter(has_text="مها سعيد القحطاني").get_by_test_id("row-previous").click()
            await expect(items).to_contain_text(amt("300.00")); await items.get_by_role("button", name=re.compile("سند")).first.click()
            await expect(a.get_by_role("dialog", name="سند القبض")).to_be_visible(); chk("accounting opens the original receipt from a partly-paid item"); await a.keyboard.press("Escape")
    except Exception:
        await fail(a, "accounting"); raise
    await c.close()
    # ---- phone width
    c, m = await login(b, U["guardian"]["email"], fx["pw"], mobile=True)
    try:
        await m.goto(f"{B}/app/family-finance?c={fx['K1']}", wait_until="domcontentloaded")
        await expect(m.get_by_test_id("child-panel").get_by_test_id("child-previous")).to_contain_text(amt(E["k1"]))
        await no_overflow(m, "guardian accounts")
        await m.get_by_test_id("child-panel").scroll_into_view_if_needed(); await m.screenshot(path=str(S / f"m3_guardian_child_{MODE}.png"))
        await m.get_by_test_id("child-previous").click(); await expect(m.get_by_test_id("previous-detail").get_by_test_id("prev-sum")).to_contain_text(amt(E["k1"]))
        await settled(m); await no_overflow(m, "guardian previous panel"); await m.screenshot(path=str(S / f"m3b_guardian_previous_{MODE}.png"))
    except Exception:
        await fail(m, "guardian_phone"); raise
    await c.close()
    c, m = await login(b, U["accountant"]["email"], fx["pw"], mobile=True)
    try:
        await m.goto(f"{B}/app/finance?v=dashboard", wait_until="domcontentloaded")
        await m.get_by_test_id("kpi-previous-remaining").click()
        await expect(m.get_by_test_id("previous-detail").get_by_test_id("prev-sum")).to_contain_text(amt(E["school"]))
        await settled(m); await no_overflow(m, "accounting previous panel"); await m.screenshot(path=str(S / f"m2_accounting_previous_{MODE}.png"))
    except Exception:
        await fail(m, "accounting_phone"); raise
    await c.close()

async def forms(b):
    fx = json.load(open("/tmp/browser/pc/fixture.json"))
    c, o = await login(b, fx["emails"]["owner"], fx["pw"])
    try:
        # supplier form: groups, inline error, save
        await o.goto(f"{B}/app/procurement?tab=suppliers", wait_until="domcontentloaded")
        await o.get_by_role("button", name="إضافة مورد").click()
        for t in ["بيانات المورد", "أرقام التواصل"]: await expect(o.get_by_role("heading", name=t)).to_be_visible()
        await o.get_by_label("الرقم الضريبي").fill("123"); await o.get_by_role("button", name="حفظ", exact=True).click()
        await expect(o.get_by_role("alert").filter(has_text="اكتب اسم المورد")).to_be_visible(); await expect(o.get_by_role("alert").filter(has_text="الرقم الضريبي 15 رقمًا")).to_be_visible()
        await expect(o.get_by_label("الرقم الضريبي")).to_have_value("123")
        chk("supplier form: grouped; errors beside the fields; typed value kept")
        await o.get_by_label("اسم المورد").fill("مكتبة الرياض التجريبية"); await o.get_by_label("الرقم الضريبي").fill("310123456700003")
        await o.get_by_role("button", name="حفظ", exact=True).click()
        await expect(o.get_by_role("row").filter(has_text="مكتبة الرياض التجريبية")).to_contain_text("310123456700003"); chk("supplier saved through the form")
        # custody form
        await o.goto(f"{B}/app/procurement?tab=custodies&new=custody", wait_until="domcontentloaded")
        for t in ["بيانات العهدة", "المسؤول عن العهدة", "التسوية والفروع المستفيدة"]: await expect(o.get_by_role("heading", name=t)).to_be_visible()
        await o.get_by_role("button", name="حفظ واعتماد").click()
        await expect(o.get_by_role("alert").filter(has_text="اختر نوع العهدة")).to_be_visible(); await expect(o.get_by_role("alert").filter(has_text="أدخل قيمة العهدة")).to_be_visible()
        await o.get_by_label("نوع العهدة").select_option("sustainable"); await o.get_by_label(re.compile("المبلغ")).fill("2500")
        await expect(o.get_by_role("alert").filter(has_text="اختر نوع العهدة")).to_be_hidden()
        await expect(o.get_by_test_id("custody-summary")).to_contain_text("مستدامة"); await expect(o.get_by_test_id("custody-summary")).to_contain_text(amt("2,500.00"))
        chk("custody form: three groups, required errors beside fields, type and value shown clearly")
        await o.screenshot(path=str(S / "1_custody_form.png"))
        await expect(o.get_by_role("alert").filter(has_text="اكتب الغرض من العهدة")).to_be_visible(); await expect(o.get_by_role("alert").filter(has_text="حدّد موعد التسوية")).to_be_visible()
        await o.get_by_label("الغرض").fill("مشتريات تجريبية للنموذج"); await o.get_by_label("موعد التسوية", exact=True).fill("2027-01-15")
        await o.get_by_role("radio", name="سعد المشتريات").check(); await o.get_by_role("button", name="حفظ واعتماد").click()
        await expect(o).to_have_url(re.compile(r"[?&]c=[0-9a-f-]{36}")); await expect(o.get_by_text(amt("2,500.00")).first).to_be_visible()
        chk("custody saved and approved from the regrouped form (2,500.00, sustainable)")
        # top-up: balance before / after
        await o.goto(f"{B}/app/procurement?tab=custodies&c={fx['custody']}", wait_until="domcontentloaded")
        await o.get_by_role("button", name="تعزيز العهدة").click()
        flow = o.get_by_test_id("balance-flow"); before = (await flow.get_by_test_id("balance-before").inner_text())
        await o.get_by_role("button", name="تنفيذ التعزيز").click(); await expect(o.get_by_role("alert").filter(has_text="أدخل مبلغ التعزيز")).to_be_visible()
        await o.get_by_label("مبلغ التعزيز").fill("500")
        await expect(flow.get_by_test_id("balance-before")).to_contain_text(amt("770.00")); await expect(flow.get_by_test_id("balance-after")).to_contain_text(amt("1,270.00"))
        chk("top-up: balance before 770.00 (1,000 − 230 invoice) and after 1,270.00 update while typing", True, before)
        await flow.scroll_into_view_if_needed(); await o.screenshot(path=str(S / "1b_topup_form.png"))
        await o.get_by_role("button", name="تنفيذ التعزيز").click()
        d = o.get_by_role("alertdialog"); await expect(d).to_be_visible(); await d.get_by_role("button").last.click(); await expect(d).to_be_hidden()
        row = o.get_by_test_id("custody-history").get_by_role("row").filter(has_text="تعزيز العهدة")
        await expect(row).to_have_count(1); await expect(row).to_contain_text(amt("770.00")); await expect(row).to_contain_text(amt("1,270.00"))
        chk("top-up executed: history row shows 770.00 → 1,270.00")
        await o.get_by_role("button", name="تعديل العهدة").click()
        for t in ["بيانات العهدة", "المورد"]: await expect(o.get_by_role("heading", name=t, exact=True)).to_be_visible()
        await o.get_by_label("نوع العهدة").select_option("sustainable"); await o.get_by_role("button", name="حفظ", exact=True).click()
        await expect(o.get_by_role("heading", name="بيانات العهدة", exact=True)).to_be_hidden(); await expect(o.get_by_text("مستدامة").first).to_be_visible()
        chk("custody edit panel: grouped and saves the type")
        await o.goto(f"{B}/app/procurement?tab=custodies&c={fx['custody']}", wait_until="domcontentloaded")
        await o.get_by_role("button", name="طلب تعزيز").click()
        for t in ["نوع الطلب", "العهدة والمبلغ", "التفاصيل"]: await expect(o.get_by_role("heading", name=t, exact=True)).to_be_visible()
        await o.get_by_label("المبلغ", exact=True).fill("300")
        await expect(o.get_by_test_id("balance-before")).to_contain_text(amt("1,270.00")); await expect(o.get_by_test_id("balance-after")).to_contain_text(amt("1,570.00"))
        await o.get_by_label("المبلغ", exact=True).fill(""); await o.get_by_role("button", name="حفظ مسودة").click()
        await expect(o.get_by_role("alert").filter(has_text="أدخل مبلغًا أكبر من صفر")).to_be_visible()
        chk("custody request form (top-up): grouped; balance before 1,270.00 / after 1,570.00; amount error beside its field")
        # purchases registration: supplier + VAT number beside it, grouped, live totals
        await o.goto(f"{B}/app/procurement?tab=expenses&new=expense", wait_until="domcontentloaded")
        for t in ["مصدر الصرف", "المورد والفاتورة", "المبالغ"]: await expect(o.get_by_role("heading", name=t, exact=True)).to_be_visible()
        sup = o.get_by_role("combobox", name=re.compile("المورد.* 1$")); await expect(sup.get_by_role("option", name="مكتبة الرياض التجريبية")).to_be_attached()
        await sup.select_option(label="مكتبة الرياض التجريبية")
        await expect(o.get_by_label("الرقم الضريبي 1", exact=True)).to_have_value("310123456700003")
        await o.get_by_role("textbox", name=re.compile("المبلغ.* 1$")).fill("100")
        await expect(o.get_by_test_id("grid-total")).to_contain_text(amt("100.00"))
        await o.get_by_role("button", name="حفظ", exact=True).click()
        await expect(o.get_by_role("alert").filter(has_text="العهدة")).to_be_visible(); await expect(o.get_by_label("الرقم الضريبي 1", exact=True)).to_have_value("310123456700003")
        chk("purchases registration: grouped; VAT number filled beside the chosen supplier; missing custody shown beside its field, values kept")
        await o.screenshot(path=str(S / "1c_purchase_form.png"))
        # single-invoice form opened from a custody (same grouping)
        await o.goto(f"{B}/app/procurement?tab=expenses&new=expense&for={fx['custody']}", wait_until="domcontentloaded")
        for t in ["مصدر الصرف", "المورد والفاتورة", "البنود والمبالغ", "تفاصيل ومرفقات"]: await expect(o.get_by_role("heading", name=t)).to_be_visible()
        await o.get_by_label("اسم المورد").select_option(label="مكتبة الرياض التجريبية (SP-2026-0001)")
        await expect(o.get_by_label("الرقم الضريبي", exact=True)).to_have_value("310123456700003")
        chk("invoice form from a custody: grouped; VAT number beside the supplier")
        # disbursement request: live total
        await o.goto(f"{B}/app/procurement?tab=requests&disb=1", wait_until="domcontentloaded")
        tot = o.get_by_test_id("disb-total")
        await o.get_by_label("المبلغ 1").fill("100"); await expect(tot).to_contain_text(amt("100.00"))
        await o.get_by_role("button", name="إضافة بند آخر").click(); await o.get_by_label("المبلغ 2").fill("250.5"); await expect(tot).to_contain_text(amt("350.50"))
        await o.get_by_label("المبلغ 1").fill("200"); await expect(tot).to_contain_text(amt("450.50"))
        await o.get_by_role("button", name="إزالة البند").last.click(); await expect(tot).to_contain_text(amt("200.00"))
        await o.get_by_role("button", name="تقديم الطلب").click(); await expect(o.get_by_role("alert").filter(has_text="اختر نوع الطلب")).to_be_visible(); await expect(o.get_by_label("المبلغ 1")).to_have_value("200")
        chk("disbursement request: total follows add / edit / remove (100 → 350.50 → 450.50 → 200); errors keep values")
        await o.screenshot(path=str(S / "1d_disb_form.png"))
    except Exception:
        await fail(o, "forms"); raise
    await c.close()
    c, m = await login(b, fx["emails"]["owner"], fx["pw"], mobile=True)
    try:
        for name, url, head in [("custody form", "tab=custodies&new=custody", "بيانات العهدة"), ("purchases registration", "tab=expenses&new=expense", "المورد والفاتورة"), ("disbursement form", "tab=requests&disb=1", "بنود الطلب")]:
            await m.goto(f"{B}/app/procurement?{url}", wait_until="domcontentloaded"); await expect(m.get_by_role("heading", name=head)).to_be_visible()
            await no_overflow(m, name); await m.get_by_role("heading", name=head).scroll_into_view_if_needed(); await m.screenshot(path=str(S / f"m1_{url.split('=')[-1]}.png"))
    except Exception:
        await fail(m, "forms_phone"); raise
    await c.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        await (forms(b) if MODE == "forms" else finance(b))
        await b.close()
    bad = [n for n, ok in res if not ok]
    print(f"\n{MODE}: {len(res) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
asyncio.run(main())
