# Closure journey: titles, custody-form VAT, invoice once, print/PDF of approved 350, payment rules, EN/AR switch.
import asyncio, json, re, requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
S = Path("/tmp/browser/pc3k/shots"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/pc3/fixture.json")); B = "http://localhost:8080"
expect.set_options(timeout=20_000)
res = []; toks = {}
def chk(n, ok, info=""): res.append((n, ok)); print("PASS" if ok else "FAIL", n, "" if ok else str(info)[:500], flush=True)
def tok(tag):
    if tag not in toks: toks[tag] = requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": fx["emails"][tag], "password": fx["pw"]}).json()
    return toks[tag]
def rpc(tag, fn, body):
    return requests.post(f"{URL}/rest/v1/rpc/{fn}", headers={"apikey": PK, "Authorization": f"Bearer {tok(tag)['access_token']}", "Content-Type": "application/json"}, json=body)
async def login(b, tag, mobile=False):
    ctx = await b.new_context(viewport={"width": 390, "height": 844} if mobile else {"width": 1280, "height": 1800}, locale="ar", accept_downloads=True)
    pg = await ctx.new_page(); pg.on("pageerror", lambda e: print("PAGEERROR", tag, e))
    await pg.goto(B + "/", wait_until="domcontentloaded"); await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(tok(tag))])
    return ctx, pg
async def ok_dialog(pg, name):
    d = pg.get_by_role("alertdialog"); await expect(d).to_be_visible()
    await d.get_by_role("button", name=name).click(); await expect(d).to_be_hidden()
async def snap(pg, n):
    print(f"FAILED {n} at", pg.url); print((await pg.locator("body").aria_snapshot())[:2500]); await pg.screenshot(path=str(S / f"fail_{n}.png"))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        # A. titles
        _, a = await login(b, "accountant"); _, f = await login(b, "officer")
        for pg in (a, f): await pg.goto(f"{B}/app/procurement?tab=summary", wait_until="domcontentloaded")
        nav_a = a.get_by_role("navigation", name="القائمة الرئيسية"); nav_f = f.get_by_role("navigation", name="القائمة الرئيسية")
        try:
            await expect(nav_a.get_by_text("محاسب", exact=True).first).to_be_visible(); await expect(nav_f.get_by_text("مسؤول المشتريات", exact=True).first).to_be_visible()
            chk("A1 accountant account shows «محاسب»; procurement officer shows «مسؤول المشتريات»", await nav_a.get_by_text("مسؤول المشتريات", exact=True).count() == 0)
        except Exception as e: await snap(a, "title"); chk("A1 titles", False, e)
        caps_a = rpc("accountant", "pc_me", {"_org": fx["org"]}).json()["caps"]
        chk("A2 accountant real permissions unchanged (view+export org, no create/approve/disburse)", caps_a["view"] == "org" and caps_a["export"] == "org" and not caps_a["create"] and not caps_a["approve"] and not caps_a["disburse"], caps_a)
        # B. custody form shows supplier VAT
        try:
            await f.goto(f"{B}/app/procurement?tab=custodies&new=1", wait_until="domcontentloaded")
            if await f.get_by_label("اسم المورد").count() == 0:
                await f.get_by_role("button", name=re.compile("عهدة جديدة|طلب عهدة")).first.click()
            sel = f.get_by_label("اسم المورد"); await expect(sel).to_be_visible()
            await expect(sel.locator("option").filter(has_text="مؤسسة النور")).to_have_count(1)
            target = [x for x in await sel.locator("option").all_inner_texts() if "مؤسسة النور" in x][0]
            await sel.select_option(label=target)
            await expect(f.get_by_label("الرقم الضريبي")).to_have_value("300123456700003")
            await f.screenshot(path=str(S / "B_custody_vat.png")); chk("B1 custody form: choosing the supplier shows its VAT number", True)
        except Exception as e: await snap(f, "custody"); chk("B1 custody VAT", False, e)
        # C. invoice appears once
        try:
            await f.goto(f"{B}/app/procurement?tab=invoices", wait_until="domcontentloaded")
            await expect(f.get_by_text("INV-P3B-1").first).to_be_visible()
            n = await f.get_by_role("row").filter(has_text="INV-P3B-1").count()
            chk("C1 saved purchase appears exactly once in «الفواتير المسجلة»", n == 1, n)
        except Exception as e: await snap(f, "invoices"); chk("C1 invoice once", False, e)
        # D. 3-line request approved at 350 by the accountant (UI path proven in pc3-journey; set up via RPC here)
        r = rpc("employee", "pc_disb_save", {"_org": fx["org"], "_d": {"kind": "invoice", "target": "branch", "school_id": fx["school"], "lines": [
            {"payee": "300123456700001", "ref_no": "F-1", "amount": 100, "description": "بند أول"}, {"payee": "300123456700002", "ref_no": "F-2", "amount": 200, "description": "بند ثانٍ"}, {"payee": "300123456700003", "ref_no": "F-3", "amount": 300, "description": "بند ثالث"}]}, "_key": __import__("uuid").uuid4().hex[:8] + fx["org"][8:]})
        did = r.json(); g = lambda tag="accountant": rpc(tag, "pc_disb_get", {"_id": did}).json()
        early = rpc("disburser", "pc_disb_pay", {"_id": did, "_note": None})
        chk("E1 payment before final approval is refused", early.status_code >= 400 and "بعد الاعتماد النهائي" in early.text, early.text)
        L = {l["pos"]: l["id"] for l in g()["lines"]}
        rpc("accountant", "pc_disb_line_action", {"_line": L[1], "_action": "approve", "_d": {}, "_rev": g()["rev"]})
        rpc("accountant", "pc_disb_line_action", {"_line": L[2], "_action": "edit", "_d": {"amount": 250}, "_rev": g()["rev"]})
        rpc("accountant", "pc_disb_line_action", {"_line": L[2], "_action": "approve", "_d": {}, "_rev": g()["rev"]})
        rpc("accountant", "pc_disb_line_action", {"_line": L[3], "_action": "delete", "_d": {"reason": "مكرر"}, "_rev": g()["rev"]})
        fin = rpc("accountant", "pc_disb_finalize", {"_id": did, "_rev": g()["rev"]})
        d0 = g(); chk("E2 final approval alone records no payment (approved 350, paid empty)", fin.status_code < 300 and d0["status"] == "approved" and float(d0["approved_total"]) == 350 and d0["paid_at"] is None, [fin.text, d0.get("status"), d0.get("paid_at")])
        ref = d0["ref"]
        # print + PDF
        _, ow = await login(b, "owner")
        try:
            await ow.goto(f"{B}/app/procurement?tab=requests&d={did}", wait_until="domcontentloaded")
            await expect(ow.get_by_text(ref).first).to_be_visible()
            async with ow.context.expect_page() as np:
                await ow.get_by_role("button", name="طبا��ة", exact=True).click()
            pp = await np.value; await pp.wait_for_load_state("domcontentloaded")
            body = await pp.locator("body").inner_text()
            await pp.screenshot(path=str(S / "D_print_preview.png"), full_page=True); await pp.close()
            need = [ref, "معتمد", "100.00", "250.00", "350.00", fx["names"]["accountant"], "بنود محذوفة", "300.00", "حذف بند"]
            miss = [w for w in need if w not in body]
            chk("D1 print preview: number, status, final lines 100+250, total 350, approver, deleted line kept separately and in log", not miss, miss)
            tot = body.split("الإجمالي (بدون المحذوف)")[1].split("\n")[0] if "الإجمالي (بدون المحذوف)" in body else ""
            chk("D2 deleted 300 excluded from printed total", "350.00" in tot and "650" not in tot, tot)
            async with ow.expect_download() as dl:
                await ow.get_by_role("button", name="PDF", exact=True).click()
            pdfp = "/tmp/browser/pc3k/disb-350.pdf"; await (await dl.value).save_as(pdfp)
            chk("D3 PDF downloaded", Path(pdfp).stat().st_size > 20000, Path(pdfp).stat().st_size)
        except Exception as e: await snap(ow, "print"); chk("D print/pdf", False, e)
        # E. pay: unauthorized, authorized once, double-click
        bad = rpc("accountant", "pc_disb_pay", {"_id": did, "_note": None}); bad2 = rpc("employee", "pc_disb_pay", {"_id": did, "_note": None})
        chk("E3 accountant (no disburse) and requester cannot record payment", bad.status_code >= 400 and bad2.status_code >= 400 and "لا تملك تسجيل الدفع" in bad.text, [bad.text, bad2.text])
        _, ds = await login(b, "disburser")
        try:
            await ds.goto(f"{B}/app/procurement?tab=requests&d={did}", wait_until="domcontentloaded")
            btn = ds.get_by_role("button", name="تسجيل الدفع", exact=True); await expect(btn).to_be_enabled()
            await btn.click(); d = ds.get_by_role("alertdialog"); await expect(d).to_be_visible()
            await d.get_by_role("textbox").fill("TRX-P3B-9"); ok = d.get_by_role("button", name="تسجيل الدفع")
            await ok.dblclick()
            await expect(ds.get_by_text(re.compile("مدفوع ·")).first).to_be_visible()
            await expect(ds.get_by_role("button", name="تسجيل الدفع", exact=True)).to_have_count(0)
            await ds.screenshot(path=str(S / "E_after_payment.png"))
            again = rpc("disburser", "pc_disb_pay", {"_id": did, "_note": "x"})
            d1 = g("disburser"); paid_logs = [l for l in d1["log"] if l["action"] == "paid"]
            chk("E4 authorized disburser pays once: paid by him, approved 350, one payment log; repeat refused", d1["paid_by"] == fx["names"]["disburser"] and float(d1["approved_total"]) == 350 and len(paid_logs) == 1 and paid_logs[0]["actor"] == fx["names"]["disburser"] and again.status_code >= 400 and "مسبقًا" in again.text, [d1.get("paid_by"), len(paid_logs), again.text])
        except Exception as e: await snap(ds, "pay"); chk("E pay", False, e)
        # F. English / Arabic on the same request
        try:
            await ds.get_by_role("button", name="التبديل إلى الإنجليزية").click()
            await expect(ds.locator("html")).to_have_attribute("dir", "ltr")
            for w in ["Lines", "Activity log", "Total (excluding deleted)", "Approved amount", "Final approval", "Record payment", "Line deleted", "Print"]:
                await expect(ds.get_by_text(w, exact=True).first).to_be_visible()
            await expect(ds.get_by_text("بند ثانٍ").first).to_be_visible()  # user text kept
            await expect(ds.get_by_text("Disbursement officer", exact=True).first).to_be_visible()
            await ds.screenshot(path=str(S / "F_english.png"))
            async with ds.context.expect_page() as np:
                await ds.get_by_role("button", name="Print", exact=True).click()
            pp = await np.value; await pp.wait_for_load_state("domcontentloaded")
            pdir = await pp.locator("div[dir]").first.get_attribute("dir"); pbody = await pp.locator("body").inner_text(); await pp.close()
            chk("F1 English: LTR page, labels/log/status in English, user text kept as entered, print in English LTR", pdir == "ltr" and "Payment request" in pbody and "Deleted lines" in pbody, [pdir, pbody[:200]])
            await ds.get_by_role("button", name=re.compile("Switch to Arabic|العربية|AR")).first.click()
            await expect(ds.locator("html")).to_have_attribute("dir", "rtl"); await expect(ds.get_by_text("سجل الحركات").first).to_be_visible()
            chk("F2 back to Arabic on the same request: RTL and Arabic labels", True)
        except Exception as e: await snap(ds, "lang"); chk("F lang", False, e)
        await b.close()
    print(f"\n{sum(1 for _, x in res if x)}/{len(res)} passed")
asyncio.run(main())
