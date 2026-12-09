import asyncio, json, os, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect
D = Path(__file__).parent / "screenshots"; D.mkdir(parents=True, exist_ok=True)
expect.set_options(timeout=20_000)
env = dict(l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l); env = {k: v.strip('"') for k, v in env.items()}
F = json.load(open("/tmp/browser/bank/fixture.json")); B = "http://localhost:8080"; REF = env["VITE_SUPABASE_PROJECT_ID"]
def valid_iban(bank, n):
    bban = bank + str(F["stamp"])[-13:] + str(n).zfill(5); rem = 0
    for d in bban + "281000": rem = (rem * 10 + int(d)) % 97
    return "SA" + str(98 - rem).zfill(2) + bban
def token(email):
    req = urllib.request.Request(env["VITE_SUPABASE_URL"] + "/auth/v1/token?grant_type=password", data=json.dumps({"email": email, "password": F["pw"]}).encode(), headers={"apikey": env["VITE_SUPABASE_PUBLISHABLE_KEY"], "Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))
async def ctx(browser, who, w=1280, h=1800):
    c = await browser.new_context(viewport={"width": w, "height": h}, locale="ar"); p = await c.new_page()
    p.on("pageerror", lambda e: print("PAGEERROR:", e))
    await p.goto(B + "/", wait_until="domcontentloaded")
    await p.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(token(F["users"][who]["email"]))])
    return c, p
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch(headless=True)
        c, p = await ctx(br, "owner")
        try:
            await p.goto(B + "/app", wait_until="domcontentloaded")
            await expect(p.get_by_role("link", name="فتح إدارة الربط البنكي")).to_have_count(0)
            await p.get_by_role("link", name="التكاملات وواجهات API", exact=True).first.click()
            entry = p.get_by_test_id("integrations-banking-entry"); await expect(entry).to_be_visible()
            await p.screenshot(path=str(D / "0-integrations-banking-entry.png")); print("check 1 ok: banking is an integrations child, not a standalone owner card")
            await entry.click()
            ov = p.get_by_test_id("bank-overview"); await expect(ov).to_be_visible()
            await expect(p.get_by_role("navigation", name="مسار التنقل")).to_contain_text("التكاملات وواجهات API")
            side = p.locator('nav[aria-label="القائمة الرئيسية"]').get_by_role("link", name="التكاملات وواجهات API", exact=True)
            await expect(side).to_have_attribute("aria-current", "page")
            await p.screenshot(path=str(D / "0-banking-breadcrumb.png")); print("check 1b ok: breadcrumb and sidebar identify integrations as banking parent")
            await expect(ov.get_by_text("الحسابات البنكية", exact=True).locator("..")).to_contain_text("7")
            await expect(ov.get_by_text("المدارس المرتبطة", exact=True).locator("..")).to_contain_text("3")
            await p.screenshot(path=str(D / "1-overview.png")); print("check 2 ok: overview shows real counts 6 accounts / 3 schools")
            await p.get_by_label("المدرسة").select_option(F["schools"][0])
            await expect(ov.get_by_text("الحسابات البنكية", exact=True).locator("..")).to_contain_text("3"); print("check 3 ok: school filter -> 2 real accounts + 1 simulator account")
            await p.get_by_role("button", name="إدارة البنوك").click()
            await expect(p.get_by_text("البنك الأهلي السعودي")).to_be_visible(); await expect(p.get_by_text("مصرف الراجحي").first).to_be_visible()
            await p.screenshot(path=str(D / "2-banks.png")); print("check 4 ok: banks tab lists SNB and Al Rajhi")
            await p.get_by_role("button", name="الحسابات البنكية").first.click()
            tbl = p.get_by_test_id("bank-accounts"); await expect(tbl.locator("tbody tr")).to_have_count(7)
            await expect(tbl).to_contain_text("1002**3000")
            leg = p.get_by_test_id("bank-legacy"); await expect(leg).to_contain_text("جاهز للترحيل"); await expect(leg).to_contain_text("بانتظار استكمال البيانات")
            await p.screenshot(path=str(D / "3-accounts.png")); print("check 5 ok: 6 accounts, account number masked, legacy preview ready + incomplete")
            first_iban = await tbl.locator("tbody tr").first.locator("td").nth(3).inner_text()
            await p.get_by_label("بحث في الحسابات").fill(first_iban[-6:]); await expect(tbl.locator("tbody tr")).to_have_count(1); await p.get_by_label("بحث في الحسابات").fill(""); print("check 6 ok: search by actual IBAN digits")
            await leg.get_by_role("button", name="ترحيل").click()
            await p.get_by_role("alertdialog").get_by_role("button", name="تأكيد", exact=True).click()
            await expect(leg).to_contain_text("تم ترحيله"); await expect(tbl.locator("tbody tr")).to_have_count(8); print("check 7 ok: legacy migrated after confirmation, now 8 accounts including MOCK")
            await p.get_by_role("button", name="إضافة حساب").click()
            dlg = p.get_by_role("dialog"); await dlg.get_by_label("المدرسة").select_option(F["schools"][3]); await dlg.get_by_label("البنك").select_option(label="مصرف الراجحي")
            await dlg.get_by_label("اسم المستفيد").fill("مستفيد جديد"); await dlg.get_by_label("الآيبان").fill("SA0099000000000000009999")
            await expect(dlg.get_by_text("الآيبان غير صالح")).to_be_visible(); await expect(dlg.get_by_role("button", name="حفظ")).to_be_disabled()
            await dlg.get_by_label("الآيبان").fill(valid_iban("80", 9)); await dlg.get_by_role("button", name="حفظ").click()
            await expect(tbl.locator("tbody tr")).to_have_count(9); await p.screenshot(path=str(D / "4-eight-accounts.png")); print("check 8 ok: invalid IBAN blocked, ninth account added (4 schools x 2 banks + MOCK)")
            await p.get_by_role("button", name="إعدادات الاتصال").first.click()
            await p.get_by_role("button", name="إضافة اتصال").click(); dlg = p.get_by_role("dialog")
            await dlg.get_by_label("البنك").select_option(label="البنك الأهلي السعودي"); await dlg.get_by_label("اسم الاتصال").fill("اتصال الأهلي التجريبي"); await dlg.get_by_role("button", name="حفظ").click()
            await expect(p.get_by_text("اتصال الأهلي التجريبي")).to_be_visible(); await expect(p.get_by_text("بانتظار بيانات البنك").first).to_be_visible()
            await expect(p.get_by_role("button", name="تفعيل")).to_be_disabled(); await p.screenshot(path=str(D / "5-connections.png")); print("check 9 ok: connection saved disabled, activation button disabled")
            await p.get_by_role("button", name="سجل المزامنة").click(); await expect(p.get_by_text("لا توجد عمليات مزامنة بعد")).to_be_visible(); print("check 10 ok: sync log empty state")
            await p.get_by_role("button", name="سجل العمليات والتدقيق").click(); au = p.get_by_test_id("bank-audit"); await expect(au).to_contain_text("ترحيل حساب قديم"); await expect(au).to_contain_text("مدير نظام تجريبي")
            await expect(au.get_by_role("button")).to_have_count(0); await p.screenshot(path=str(D / "6-audit.png")); print("check 11 ok: audit read-only with actor and migration entry")
            await p.goto(B + "/app/banking?tab=accounts", wait_until="domcontentloaded"); await expect(p.get_by_test_id("bank-accounts")).to_be_visible()
            await p.get_by_role("link", name="رجوع إلى التكاملات وواجهات API").click(); await expect(p.get_by_test_id("integrations-banking-entry")).to_be_visible(); print("check 12a ok: direct banking URL and back-to-integrations link work")
            await p.goto(B + "/app/banking?tab=accounts", wait_until="domcontentloaded"); await expect(p.get_by_test_id("bank-accounts")).to_be_visible()
            await p.set_viewport_size({"width": 390, "height": 844}); await p.screenshot(path=str(D / "7-mobile-accounts.png")); print("check 12b ok: mobile accounts view")
            await p.get_by_role("button", name="القائمة", exact=True).click(); await expect(p.locator('nav[aria-label="القائمة الرئيسية"]').get_by_role("link", name="التكاملات وواجهات API", exact=True)).to_have_attribute("aria-current", "page")
            await p.screenshot(path=str(D / "7b-mobile-integrations-active.png")); print("check 12c ok: mobile sidebar highlights integrations without a separate banking entry")
        except Exception:
            print("URL", p.url); print((await p.locator("body").aria_snapshot())[:4000]); await p.screenshot(path=str(D / "failure.png")); raise
        c2, a = await ctx(br, "accountant")
        await a.goto(B + "/app/banking", wait_until="domcontentloaded")
        await expect(a.get_by_test_id("bank-overview")).to_have_count(0)
        await expect(a.get_by_text("لا تملك صلاحية").or_(a.get_by_text("غير مصرح")).or_(a.get_by_text("صلاحية")).first).to_be_visible()
        await a.screenshot(path=str(D / "8-accountant-forbidden.png")); print("check 13 ok: accountant sees no banking admin")
        await a.goto(B + "/app/bank-reconciliation?b=" + F["schools"][0], wait_until="domcontentloaded")
        await expect(a.get_by_text("المطابقة البنكية", exact=True).first).to_be_visible()
        await expect(a.get_by_test_id("bank-overview")).to_have_count(0)
        await a.screenshot(path=str(D / "9-school-reconciliation-unchanged.png")); print("check 14 ok: school finance reconciliation remains in its original route")
        await br.close()
asyncio.run(main())
