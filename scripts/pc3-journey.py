import asyncio, json, re, requests
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
from pathlib import Path
from playwright.async_api import async_playwright, expect
S = Path("/tmp/browser/pc3j/shots"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/pc3/fixture.json")); B = "http://localhost:8080"
expect.set_options(timeout=20_000)
res = []
def chk(n, ok, info=""): res.append((n, ok)); print("PASS" if ok else "FAIL", n, info)
async def login(b, tag, mobile=False):
    vp = {"width": 390, "height": 844} if mobile else {"width": 1280, "height": 1800}
    ctx = await b.new_context(viewport=vp, locale="ar"); pg = await ctx.new_page()
    pg.on("pageerror", lambda e: print("PAGEERROR", tag, e))
    tok = requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": fx["emails"][tag], "password": fx["pw"]}).json()
    await pg.goto(B + "/", wait_until="domcontentloaded"); await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(tok)])
    return ctx, pg
async def ok_dialog(pg, name=None):
    d = pg.get_by_role("alertdialog"); await expect(d).to_be_visible()
    btns = d.get_by_role("button")
    await (btns.filter(has_text=name).first if name else btns.last).click()
    await expect(d).to_be_hidden()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        # 1 owner: custody top-up 500 and movement history
        c, o = await login(b, "owner")
        try:
            await o.goto(f"{B}/app/procurement?tab=custodies&c={fx['custody']}", wait_until="domcontentloaded")
            await expect(o.get_by_role("button", name="تعزيز العهدة")).to_be_visible()
            await expect(o.get_by_text("مستدامة").first).to_be_visible()
            await o.get_by_role("button", name="تعزيز العهدة").click()
            await o.get_by_label("مبلغ التعزيز").fill("500"); await o.get_by_label("ملاحظة").fill("تعزيز تجريبي")
            await o.get_by_role("button", name="تنفيذ التعزيز").click(); await ok_dialog(o)
            hist = o.get_by_test_id("custody-history")
            await expect(hist.get_by_role("row").filter(has_text="تعزيز العهدة")).to_have_count(1)
            row = hist.get_by_role("row").filter(has_text="تعزيز العهدة")
            await expect(row).to_contain_text(fx["names"]["owner"]); await expect(row).to_contain_text("1,500")
            await expect(o.get_by_text(re.compile("الرصيد الحالي")).locator("..")).to_contain_text("1,500")
            await hist.screenshot(path=str(S / "1_custody_history.png"))
            chk("1 owner tops up 1,000 custody by 500 → 1,500; one top-up row with owner's name and before/after", True)
            # 2 suppliers tab, export Excel, import with leading zero
            await o.goto(f"{B}/app/procurement?tab=suppliers", wait_until="domcontentloaded")
            await expect(o.get_by_role("cell", name="0551234567")).to_be_visible()
            async with o.expect_download() as dl:
                await o.get_by_role("button", name="Excel", exact=True).click()
            path = "/tmp/browser/pc3j/export.xlsx"; await (await dl.value).save_as(path)
            import openpyxl
            wb = openpyxl.load_workbook(path); vals = [str(c.value) for r in wb.active.iter_rows() for c in r if c.value is not None]
            chk("2 suppliers exported to Excel with contact 0551234567 kept as text", "0551234567" in vals)
            wb2 = openpyxl.Workbook(); ws = wb2.active
            ws.append(["رقم المورد", "اسم المورد", "الرقم الضريبي", "النشاط", "رقم التواصل ١"]); ws.append(["0099", "مورد مستورد تجريبي", "300000000000003", "صيانة", "0501112222"]); ws.append(["", "مؤسسة النور للقرطاسية", "", "", ""])
            for r in ws.iter_rows():
                for cell in r: cell.number_format = "@"
            wb2.save("/tmp/browser/pc3j/import.xlsx")
            async with o.expect_file_chooser() as fc:
                await o.get_by_role("button", name="استيراد Excel").click()
            await (await fc.value).set_files("/tmp/browser/pc3j/import.xlsx")
            await expect(o.get_by_text("معاينة الاستيراد")).to_be_visible()
            await expect(o.get_by_text("اسم المورد مسجّل مسبقًا")).to_be_visible()
            await expect(o.get_by_role("button", name="اعتماد الاستيراد")).to_be_disabled()
            await o.screenshot(path=str(S / "2_import_preview.png"))
            ws.delete_rows(3); wb2.save("/tmp/browser/pc3j/import.xlsx")
            await o.get_by_role("button", name="إلغاء").first.click()
            async with o.expect_file_chooser() as fc:
                await o.get_by_role("button", name="استيراد Excel").click()
            await (await fc.value).set_files("/tmp/browser/pc3j/import.xlsx")
            await o.get_by_role("button", name="اعتماد الاستيراد").click()
            await expect(o.get_by_role("cell", name="0501112222")).to_be_visible(); await expect(o.get_by_role("cell", name="0099")).to_be_visible()
            chk("3 import preview flags duplicate row and blocks approval; fixed file imports with 0099 / 0501112222", True)
            # 3 owner side menu order (finance)
            await o.goto(f"{B}/app/finance", wait_until="domcontentloaded")
            nav = o.locator("[data-workspace-nav]").first
            await expect(nav.get_by_role("link", name="حسابات الطلاب")).to_be_visible()
            txt = await nav.inner_text()
            chk("4 «المالية والمحاسبة» opens student accounts; «العهد والمشتريات» listed after it", txt.find("حسابات الطلاب") < txt.find("العهد والمشتريات") and "المالية والمحاسبة" in await o.locator("nav").first.inner_text(), txt[:200])
            await nav.get_by_role("link", name="العهد والمشتريات").click()
            await expect(o).to_have_url(re.compile("/app/procurement"))
            await expect(nav.get_by_role("link", name="الموردون")).to_be_visible()
            labels = [l.strip() for l in (await nav.inner_text()).split("\n") if l.strip()]
            want = ["العهد", "تسجيل المشتريات", "الفواتير المسجلة", "طلبات الصرف", "الموردون"]
            idx = [labels.index(w) if w in labels else -1 for w in want]
            chk("5 procurement sub-menu without needs: العهد، تسجيل المشتريات، الفواتير المسجلة، طلبات الصرف، الموردون", -1 not in idx and idx == sorted(idx) and "طلبات الاحتياج" not in labels, labels)
            await o.screenshot(path=str(S / "3_finance_menu.png"))
            # 4 transport + properties menus, old link redirect
            await o.goto(f"{B}/app/operations", wait_until="domcontentloaded")
            await expect(o).to_have_url(re.compile(r"/app/bus-maintenance\?tab=buses"))
            labels = [l.strip() for l in (await nav.inner_text()).split("\n") if l.strip()]
            want = ["المركبات وحالة التشغيل", "طلبات صيانة المركبات", "المواصلات"]
            idx = [labels.index(w) if w in labels else -1 for w in want]
            chk("6 /app/operations redirects to vehicles; menu order المركبات وحالة التشغيل → طلبات صيانة المركبات → المواصلات; no «بوابة النقل والصيانة»", -1 not in idx and idx == sorted(idx) and "بوابة النقل والصيانة" not in labels, labels)
            await o.screenshot(path=str(S / "4_transport_menu.png"))
            await o.goto(f"{B}/app/properties", wait_until="domcontentloaded")
            await expect(nav.get_by_role("link", name="العقارات", exact=True)).to_be_visible()
            labels = [l.strip() for l in (await nav.inner_text()).split("\n") if l.strip()]
            i1 = labels.index("العقارات") if "العقارات" in labels else -1; i2 = max((i for i, l in enumerate(labels) if l == "إدارة العقارات وصيانة المباني"), default=-1)
            chk("7 properties menu: «العقارات» then «إدارة العقارات وصيانة المباني»", 0 <= i1 < i2, labels)
        except Exception:
            print("FAILED owner at", o.url); print((await o.locator("body").aria_snapshot())[:3000]); await o.screenshot(path=str(S / "fail_owner.png")); raise
        # 5 employee submits 3-line request
        ce, e = await login(b, "employee")
        try:
            await e.goto(f"{B}/app/procurement?tab=needs", wait_until="domcontentloaded")
            await expect(e.get_by_role("heading", name="طلبات الصرف", exact=True)).to_be_visible()
            chk("legacy «طلبات الاحتياج» link opens the unified payment-requests workspace", True)
            await e.get_by_role("button", name="طلب صرف جديد").click()
            await e.get_by_label("نوع الطلب").select_option("invoice"); await e.get_by_label("الجهة").select_option("branch"); await e.get_by_label("الفرع", exact=True).select_option(fx["school"])
            for i, (amt, d) in enumerate([("100", "بند أول"), ("200", "بند ثانٍ"), ("300", "بند ثالث")], start=1):
                if i > 1: await e.get_by_role("button", name="إضافة بند آخر").click()
                await e.get_by_label(f"رقم المفوتر {i}").fill(f"30012345670000{i}"); await e.get_by_label(f"رقم الفاتورة {i}").fill(f"F-{i}")
                await e.get_by_label(f"المبلغ {i}").fill(amt); await e.get_by_label(f"الوصف {i}").fill(d)
            await expect(e.get_by_test_id("disb-total")).to_contain_text("600")
            await e.screenshot(path=str(S / "5_need_form.png"))
            await e.get_by_role("button", name="تقديم الطلب").click()
            await expect(e.get_by_text("جارية").first).to_be_visible()
            ref = re.search(r"DR-\d{4}-\d{4}", await e.get_by_text(re.compile(r"DR-\d{4}-\d{4}")).first.inner_text()).group(0)
            chk("8 employee submits 3-line request (600) with status «جارية»", True, ref)
        except Exception:
            print("FAILED employee at", e.url); print((await e.locator("body").aria_snapshot())[:3000]); await e.screenshot(path=str(S / "fail_emp.png")); raise
        # 6 accountant reviews
        ca, a = await login(b, "accountant")
        try:
            await a.goto(f"{B}/app/procurement?tab=requests", wait_until="domcontentloaded")
            await a.get_by_role("cell", name=ref, exact=True).click()
            await expect(a.get_by_role("button", name="اعتماد البند").first).to_be_visible()
            await a.get_by_role("button", name="اعتماد البند").first.click(); await expect(a.get_by_role("button", name="اعتماد البند")).to_have_count(2)
            await a.get_by_role("button", name="تعديل البند 2").click(); await a.get_by_label("المبلغ", exact=True).fill("250"); await a.get_by_role("button", name="حفظ التعديل").click()
            await expect(a.get_by_role("cell", name=re.compile("250"))).to_be_visible()
            await expect(a.get_by_role("button", name="اعتماد البند")).to_have_count(2)
            await a.get_by_role("row").filter(has_text="بند ثانٍ").get_by_role("button", name="اعتماد البند").click()
            await expect(a.get_by_role("row").filter(has_text="بند ثانٍ")).to_contain_text("معتمد")
            await expect(a.get_by_role("button", name="اعتماد البند")).to_have_count(1)
            await a.get_by_role("button", name="حذف البند 3").click(); await ok_dialog(a, "حذف")
            await expect(a.get_by_role("button", name="اعتماد البند")).to_have_count(0)
            await a.get_by_role("button", name="موافق").click()
            d = a.get_by_role("alertdialog"); await expect(d).to_contain_text("350"); await ok_dialog(a, "موافق")
            await expect(a.get_by_text("معتمد").first).to_be_visible(); await expect(a.get_by_role("button", name="موافق")).to_have_count(0)
            await a.screenshot(path=str(S / "6_disb_after_approval.png"))
            log = (await a.get_by_role("main").inner_text()).split("سجل الحركات", 1)[-1]
            chk("9 accountant alone: approve line 1, edit line 2 (→250) then approve, delete line 3, final approval 350; log has each step", all(w in log for w in ["اعتماد بند", "تعديل بند", "حذف بند", "موافق"]) and fx["names"]["accountant"] in log, log[:400])
        except Exception:
            print("FAILED accountant at", a.url); print((await a.locator("body").aria_snapshot())[:3000]); await a.screenshot(path=str(S / "fail_acc.png")); raise
        await e.goto(f"{B}/app/procurement?tab=requests", wait_until="domcontentloaded")
        row = e.get_by_role("row").filter(has_text=ref); await expect(row).to_contain_text("معتمد"); await expect(row).to_contain_text("350")
        chk("10 employee sees «معتمد» and approved 350 for the same number", True)
        # 7 owner alone approves second request
        await o.goto(f"{B}/app/procurement?tab=requests&d={fx['disb2']}", wait_until="domcontentloaded")
        await o.get_by_role("button", name="اعتماد البند").click(); await expect(o.get_by_role("button", name="اعتماد البند")).to_have_count(0)
        await o.get_by_role("button", name="موافق").click(); await ok_dialog(o, "موافق")
        await expect(o.get_by_text(fx["names"]["owner"]).first).to_be_visible()
        chk("11 system manager alone gives final approval on a separate request", True)
        # 8 officer purchase with supplier; invoice appears once
        cf, f = await login(b, "officer")
        try:
            await f.goto(f"{B}/app/procurement?tab=custodies&c={fx['custody']}", wait_until="domcontentloaded")
            await f.get_by_role("button", name=re.compile("تسجيل مصروف|مصروف")).first.click()
            sel = f.get_by_label("اسم المورد"); await expect(sel).to_be_visible(); await sel.select_option(label="مؤسسة النور للقرطاسية (SP-" + "")  if False else None
            opts = await sel.locator("option").all_inner_texts(); target = [x for x in opts if "مؤسسة النور" in x][0]
            await sel.select_option(label=target)
            await expect(f.get_by_label("الرقم الضريبي")).to_have_value("300123456700003")
            await f.screenshot(path=str(S / "7_purchase_supplier.png"))
            chk("12 purchase form: picking the supplier fills its VAT number", True)
        except Exception:
            print("FAILED officer at", f.url); print((await f.locator("body").aria_snapshot())[:3000]); await f.screenshot(path=str(S / "fail_off.png")); raise
        # 9 mobile menu
        cm, m = await login(b, "owner", mobile=True)
        await m.goto(f"{B}/app/procurement?tab=summary", wait_until="domcontentloaded")
        await expect(m.get_by_text("أرصدة العهد المفتوحة")).to_be_visible()
        await m.screenshot(path=str(S / "8_mobile_summary.png"))
        chk("13 phone width: custody & procurement summary with real indicators renders", True)
        await b.close()
    print(f"\n{sum(1 for _, x in res if x)}/{len(res)} passed")
asyncio.run(main())
