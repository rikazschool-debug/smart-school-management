# Custody role split journey (needs pc4-roles-fixture setup; teardown after):
# accountant disburses 1,000 → requests top-up 500 → approver approves → accountant pays it → officer records 1,200 →
# officer files settlement (only settlement offered) → accountant receives 300 back → approver approves settlement → closed at 0.
# Separate case: approver carries the 300 left in another custody into a second open custody.
import asyncio, json, re, requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
S = Path("/tmp/browser/pc4j/shots"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/pc4/fixture.json")); B = "http://localhost:8080"; C = fx["custody"]
expect.set_options(timeout=20_000)
res = []; toks = {}
def chk(n, ok, info=""): res.append((n, ok)); print("PASS" if ok else "FAIL", n, "" if ok else str(info)[:400], flush=True)
def tok(tag):
    if tag not in toks: toks[tag] = requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": fx["emails"][tag], "password": fx["pw"]}).json()
    return toks[tag]
def rpc(tag, fn, body):
    return requests.post(f"{URL}/rest/v1/rpc/{fn}", headers={"apikey": PK, "Authorization": f"Bearer {tok(tag)['access_token']}", "Content-Type": "application/json"}, json=body)
def bal(cid): return rpc("accountant", "pc_custody_get", {"_id": cid}).json()
async def login(b, tag):
    ctx = await b.new_context(viewport={"width": 1280, "height": 1800}, locale="ar")
    pg = await ctx.new_page(); pg.on("pageerror", lambda e: print("PAGEERROR", tag, e))
    await pg.goto(B + "/", wait_until="domcontentloaded"); await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(tok(tag))])
    return pg
async def confirm(pg):
    d = pg.get_by_role("alertdialog"); await expect(d).to_be_visible()
    await d.get_by_role("button", name="تأكيد", exact=True).click(); await expect(d).to_be_hidden()
async def custody(pg, cid=C):
    await pg.goto(f"{B}/app/procurement?tab=custodies&c={cid}", wait_until="domcontentloaded")
    await expect(pg.get_by_text("سجل حركات العهدة")).to_be_visible()
async def step(name, pg, fn):
    try: await fn(); chk(name, True)
    except Exception as e:
        print("FAILED at", pg.url); print((await pg.locator("body").aria_snapshot())[:3000]); await pg.screenshot(path=str(S / f"fail_{len(res)+1}.png")); chk(name, False, e)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        acc, off, apr = await login(b, "accountant"), await login(b, "officer"), await login(b, "approver")
        async def s1():
            await custody(acc); await acc.get_by_role("button", name="صرف", exact=True).click()
            await acc.get_by_label("طريقة الصرف").select_option(index=0)
            await acc.get_by_role("button", name="تأكيد الصرف").click(); await confirm(acc)
            await expect(acc.get_by_test_id("custody-history").get_by_text("1,000.00").first).to_be_visible()
            await acc.screenshot(path=str(S / "1_accountant_disbursed_1000.png"))
            assert float(bal(C)["bal"]["book"]) == 1000
        await step("1 accountant disburses 1,000 (no proof file)", acc, s1)
        moves = rpc("officer", "pc_custody_history", {"_id": C}).json()["moves"]
        for m in moves:
            if m.get("can_ack") or not m.get("ack_at"): rpc("officer", "pc_ack", {"_move": m["id"]})
        async def s2():
            await custody(off)
            await expect(off.get_by_role("button", name="طلب تعزيز")).to_have_count(0)
            await expect(off.get_by_role("button", name="استلام مبلغ معاد")).to_have_count(0)
            await expect(off.get_by_role("button", name="تسوية ومراجعة العهدة")).to_be_visible()
            await off.screenshot(path=str(S / "2_officer_custody_no_topup.png"))
            await off.get_by_role("button", name="تسوية ومراجعة العهدة").click()
            kinds = off.get_by_role("button", name="تسوية عهدة", exact=True); await expect(kinds).to_be_visible()
            for n in ["تعزيز عهدة", "معالجة عجز/زيادة", "نقل عهدة لشخص آخر"]: await expect(off.get_by_role("button", name=n, exact=True)).to_have_count(0)
            await expect(kinds).to_have_attribute("aria-pressed", "true")
            assert "tab=custodies" in off.url
            await off.screenshot(path=str(S / "3_officer_request_types_settlement_only.png"))
            await off.get_by_role("button", name="إلغاء", exact=True).last.click()
            r = rpc("officer", "pc_request_save", {"_org": fx["org"], "_id": None, "_d": {"kind": "topup", "custody_id": C, "amount": 500, "purpose": "محاولة تعزيز"}, "_rev": 0, "_key": None})
            assert r.status_code >= 400 and "المحاسب" in r.text, r.text
        await step("2 officer sees balance, no top-up/return; request types = settlement only; server refuses his top-up", off, s2)
        rid = {}
        async def s3():
            await custody(acc); await acc.get_by_role("button", name="طلب تعزيز").click()
            await expect(acc.get_by_role("button", name="تعزيز عهدة", exact=True)).to_have_attribute("aria-pressed", "true")
            await acc.get_by_label("المبلغ", exact=True).fill("500"); await acc.get_by_label("الغرض").fill("تعزيز لشراء مستلزمات إضافية")
            await acc.get_by_role("button", name="حفظ وإرسال").click()
            await expect(acc.get_by_text("طلبات العهدة")).to_be_visible(); assert "tab=custodies" in acc.url
            caps = rpc("accountant", "pc_custody_caps", {"_id": C}).json()
            rid["t"] = next(x["id"] for x in caps["requests"] if x["kind"] == "topup" and x["status"] == "submitted")
            await expect(acc.get_by_text("بانتظار", exact=False).first).to_be_visible()
            await acc.screenshot(path=str(S / "4_accountant_topup_request_500.png"))
        await step("3 accountant files a 500 top-up request", acc, s3)
        async def s4():
            await apr.goto(f"{B}/app/procurement?tab=requests&r={rid['t']}", wait_until="domcontentloaded")
            await apr.get_by_role("button", name="اعتماد", exact=True).click(); await confirm(apr)
            await expect(apr.get_by_role("button", name="اعتماد", exact=True)).to_have_count(0)
            await apr.screenshot(path=str(S / "5_approver_topup_approved.png"))
        await step("4 approver approves the top-up", apr, s4)
        async def s5():
            await acc.goto(f"{B}/app/procurement?tab=requests&r={rid['t']}", wait_until="domcontentloaded")
            await acc.get_by_role("button", name="صرف التعزيز").click()
            await acc.get_by_label("طريقة الصرف").select_option(index=0)
            await acc.get_by_role("button", name="تأكيد الصرف").click(); await confirm(acc)
            await expect(acc.get_by_role("button", name="صرف التعزيز")).to_have_count(0)
            await acc.screenshot(path=str(S / "6_accountant_topup_paid.png"))
            assert float(bal(C)["bal"]["book"]) == 1500, bal(C)["bal"]
        await step("5 accountant pays the top-up (balance 1,500)", acc, s5)
        for m in rpc("officer", "pc_custody_history", {"_id": C}).json()["moves"]:
            if not m.get("ack_at"): rpc("officer", "pc_ack", {"_move": m["id"]})
        today = __import__("datetime").datetime.now().strftime("%Y-%m-%d")
        for no, amt in (("INV-J-1", 700), ("INV-J-2", 500)):
            e = rpc("officer", "pc_expense_save", {"_org": fx["org"], "_id": None, "_d": {"custody_id": C, "purchase_date": today, "description": "مستلزمات " + no, "supplier": "مكتبة الرواد", "invoice_no": no, "invoice_date": today, "tax_invoice": False, "vat_inclusive": False, "lines": [{"description": "مستلزمات", "amount": amt, "taxable": False}]}, "_rev": 0, "_key": None}).json()
            assert isinstance(e, str), e; eid = e
            ev = rpc("officer", "pc_expense_get", {"_id": eid}).json()
            rs = rpc("officer", "pc_expense_action", {"_id": eid, "_action": "submit", "_rev": ev["rev"], "_reason": None}); assert rs.status_code < 300, rs.text
            ev = rpc("accountant", "pc_expense_get", {"_id": eid}).json()
            rv = rpc("accountant", "pc_expense_action", {"_id": eid, "_action": "review", "_rev": ev["rev"], "_reason": None}); assert rv.status_code < 300, rv.text
        chk("6 officer records purchases 700 + 500 = 1,200 (via API, then sent for review)", float(bal(C)["bal"]["pending"]) == 1200, bal(C)["bal"])
        async def s7():
            await custody(off); await off.get_by_role("button", name="تسوية ومراجعة العهدة").click()
            await expect(off.get_by_role("button", name="تسوية عهدة", exact=True)).to_have_attribute("aria-pressed", "true")
            await off.get_by_label("الغرض").fill("تسوية عهدة الفصل الأول")
            await off.get_by_role("button", name="حفظ وإرسال").click()
            await expect(off.get_by_role("button", name="حفظ وإرسال")).to_have_count(0)
            await expect(off.get_by_text("طلبات العهدة")).to_be_visible(); assert "tab=custodies" in off.url
            listed = rpc("officer", "pc_request_list", {"_org": fx["org"], "_kind": None, "_status": None, "_q": None, "_custody": C, "_from": None, "_to": None, "_limit": 20, "_offset": 0}).json()
            rid["s"] = next(x["id"] for x in listed["rows"] if x.get("purpose") == "تسوية عهدة الفصل الأول")
            await off.screenshot(path=str(S / "7_officer_settlement_submitted.png"))
        await step("7 officer files the settlement request", off, s7)
        async def s8():
            await custody(acc); await acc.get_by_role("button", name="استلام مبلغ معاد").click()
            await acc.get_by_label("المبلغ", exact=True).fill("300"); await acc.get_by_label("الطريقة").select_option(index=0)
            await acc.locator("input[type=file]").first.set_input_files("/tmp/browser/pc4j/receipt.pdf")
            sel = acc.get_by_label("سند الاستلام", exact=True); await expect(sel.locator("option", has_text="receipt.pdf")).to_have_count(1)
            await sel.select_option(label="receipt.pdf")
            await acc.get_by_role("button", name="تأكيد الاستلام").click(); await confirm(acc)
            await expect(acc.get_by_role("button", name="تأكيد الاستلام")).to_have_count(0)
            await acc.screenshot(path=str(S / "8_accountant_received_300.png"))
            assert float(bal(C)["bal"]["book"]) == 1200, bal(C)["bal"]
        await step("8 accountant reviews the settlement and receives 300 back", acc, s8)
        async def s9():
            await apr.goto(f"{B}/app/procurement?tab=requests&r={rid['s']}", wait_until="domcontentloaded")
            await apr.get_by_role("button", name="اعتماد", exact=True).click(); await confirm(apr)
            await custody(apr); await expect(apr.get_by_text("مغلقة").first).to_be_visible()
            await apr.get_by_test_id("custody-history").screenshot(path=str(S / "9_closed_history.png"))
            await apr.screenshot(path=str(S / "9_approver_closed_zero.png"))
            g = bal(C); assert g["status"] == "closed" and float(g["bal"]["book"]) == 0, (g["status"], g["bal"])
        await step("9 approver approves the settlement → custody closed at 0", apr, s9)
        h = rpc("accountant", "pc_custody_history", {"_id": C}).json()["moves"]
        chk("10 every move logged with actor, time, before/after", all(m.get("actor") and m.get("at") and m.get("before") is not None and m.get("after") is not None for m in h), h)
        async def s11():
            await custody(acc, fx["carryFrom"]); await expect(acc.get_by_role("button", name="عهدة جديدة يُضاف إليها المتبقي")).to_have_count(0)
            await custody(apr, fx["carryFrom"]); await apr.get_by_role("button", name="عهدة جديدة يُضاف إليها المتبقي").click()
            t = apr.get_by_label("العهدة الجديدة"); await t.select_option(index=1)
            await apr.get_by_label("مبلغ الترحيل").fill("300"); await apr.get_by_label("السبب").fill("ترحيل المتبقي للفصل الثاني")
            await apr.get_by_role("button", name="اعتماد الترحيل").click(); await confirm(apr)
            await expect(apr.get_by_role("button", name="اعتماد الترحيل")).to_have_count(0)
            await apr.screenshot(path=str(S / "11_approver_carry_300.png"))
            assert float(bal(fx["carryFrom"])["bal"]["book"]) == 0 and float(bal(fx["carryTo"])["bal"]["book"]) == 700
        await step("11 carry case: approver moves 300 to the officer's other custody (0 / 700)", apr, s11)
        k = rpc("officer", "pc_custody_topup", {"_id": C, "_amount": 10, "_note": None, "_key": "00000000-0000-4000-8000-000000000001"})
        chk("12 officer cannot top up through the server", k.status_code >= 400, k.text)
        await b.close()
    print(f"{sum(1 for _, o in res if o)}/{len(res)} passed")
    if any(not o for _, o in res): raise SystemExit(1)
asyncio.run(main())
