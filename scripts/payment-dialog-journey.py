import asyncio, json, re, sys, requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
S = Path(__file__).parent / "screenshots"; S.mkdir(exist_ok=True)
B = "http://localhost:8080"; expect.set_options(timeout=25_000)
fx = json.load(open("/tmp/browser/paydlg/fixture.json"))
tok = requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": fx["owner"]["email"], "password": fx["owner"]["password"]}).json()
def rest(path): return requests.get(f"{URL}/rest/v1/{path}", headers={"apikey": PK, "Authorization": "Bearer " + tok["access_token"]}).json()
def rpc(fn, body): return requests.post(f"{URL}/rest/v1/rpc/{fn}", headers={"apikey": PK, "Authorization": "Bearer " + tok["access_token"], "Content-Type": "application/json"}, json=body).json()
n = 0
def ok(msg): 
    global n; n += 1; print(f"check {n} ok: {msg}")
async def open_dialog(b, size, tag):
    ctx = await b.new_context(viewport=size, locale="ar"); pg = await ctx.new_page()
    pg.on("pageerror", lambda e: print("PAGEERROR:", e))
    pg.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text[:300]))
    await pg.goto(B + "/", wait_until="domcontentloaded")
    await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(tok)])
    try:
        await pg.goto(f"{B}/app/finance?v=collect&b={fx['S']}", wait_until="domcontentloaded")
        row = pg.get_by_role("row").filter(has_text="ريم اختبار السداد")
        await expect(row).to_be_visible()
        await row.get_by_role("button").first.click()
        pay = pg.get_by_role("button", name="سداد الرسوم", exact=True)
        if not await pg.get_by_role("dialog").filter(has_text="توزيع مبلغ السداد").count():
            await expect(pay).to_be_visible(); await pay.click()
        dlg = pg.get_by_role("dialog").filter(has_text="توزيع مبلغ السداد")
        await expect(dlg).to_be_visible()
        return ctx, pg, dlg
    except Exception:
        print("FAILED at", pg.url); print((await pg.locator("body").aria_snapshot())[:6000]); await pg.screenshot(path=str(S / f"failure_{tag}.png")); raise
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx, pg, dlg = await open_dialog(b, {"width": 1280, "height": 1800}, "desktop")
        try:
            payer = dlg.get_by_label("اسم المسدد", exact=True)
            await expect(payer).to_have_value("خالد ولي أمر اصطناعي"); ok("default guardian chosen as payer")
            late = dlg.locator("div.border-destructive\\/40")
            await expect(late).to_have_count(1); await expect(late.get_by_text("متأخر", exact=True)).to_be_visible(); ok("only the overdue fee has the red frame and badge")
            await dlg.get_by_label("مبلغ توزيع السداد").fill("1500")
            await dlg.get_by_role("button", name="توزيع مبلغ السداد").click()
            await expect(late.get_by_text("المخصص 1000.00 · المتبقي بعد السداد 0.00")).to_be_visible()
            await expect(dlg.get_by_text("المخصص 500.00 · المتبقي بعد السداد 1500.00")).to_be_visible(); ok("1500 goes to the overdue fee first, then 500 to the next fee")
            await late.screenshot(path=str(S / "overdue_row_desktop.png")); await dlg.screenshot(path=str(S / "dialog_desktop.png"))
            await dlg.get_by_label("مبلغ توزيع السداد").fill("3500"); await dlg.get_by_role("button", name="توزيع مبلغ السداد").click()
            await expect(dlg.get_by_role("alert").filter(has_text="الفرق الزائد 500.00")).to_be_visible()
            await expect(dlg.get_by_role("button", name=re.compile("تسجيل|تأكيد")).last).to_be_disabled(); ok("an amount above the total shows the difference and blocks confirmation")
            await dlg.get_by_label("مبلغ توزيع السداد").fill("1500"); await dlg.get_by_role("button", name="توزيع مبلغ السداد").click()
            await payer.fill("عمّ الطالبة سالم"); await dlg.get_by_role("button", name="حفظ المسدد").click()
            await expect(dlg.get_by_label("مسدد محفوظ").locator("option", has_text="عمّ الطالبة سالم")).to_have_count(1); ok("alternative payer saved for later use")
            await dlg.get_by_role("button", name=re.compile("تسجيل|تأكيد")).last.click()
            await pg.get_by_role("alertdialog").get_by_role("button").first.click() if await pg.get_by_role("alertdialog").count() else None
        except Exception:
            print("FAILED at", pg.url); print((await pg.locator("body").aria_snapshot())[:7000]); await pg.screenshot(path=str(S / "failure.png")); raise
        await ctx.close()
        ctx, pg, dlg = await open_dialog(b, {"width": 390, "height": 844}, "mobile")
        late = dlg.locator("div.border-destructive\\/40")
        await expect(late.get_by_text("متأخر", exact=True)).to_be_visible(); await late.screenshot(path=str(S / "overdue_row_mobile.png"))
        box = await late.bounding_box(); assert box and box["x"] >= 0 and box["x"] + box["width"] <= 390, box; ok("overdue row fits the phone width")
        await ctx.close(); await b.close()
asyncio.run(main())
