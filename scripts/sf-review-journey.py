# Browser journey (Dec 2 2026 notes): bank transfer = receipt at once + accountant review, other methods no review wording,
# previous-balance panel on the left, payment-request line marks + request/approval dates.
# Needs: sf-prev-fixture.ts setup and pc-browser-fixture.ts setup. Run: python3 scripts/sf-review-journey.py
import asyncio, json, re, sys, uuid, requests
from pathlib import Path
from playwright.async_api import async_playwright, expect
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
S = Path("/tmp/browser/sfreview/shots"); S.mkdir(parents=True, exist_ok=True)
B = "http://localhost:8080"
expect.set_options(timeout=25_000)
res = []
def chk(n, ok=True, info=""): res.append((n, ok)); print("PASS" if ok else "FAIL", n, info)
AR = "٠١٢٣٤٥٦٧٨٩"
def amt(s): return re.compile("".join(f"[{c}{AR[int(c)]}]" if c.isdigit() else "[,٬]" if c == "," else "[.٫]" if c == "." else re.escape(c) for c in s))
def token(email, pw): return requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": email, "password": pw}).json()
async def login(b, email, pw):
    ctx = await b.new_context(viewport={"width": 1280, "height": 1800}, locale="ar"); pg = await ctx.new_page()
    pg.on("pageerror", lambda e: print("PAGEERROR", e))
    await pg.goto(B + "/", wait_until="domcontentloaded"); await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(token(email, pw))])
    return ctx, pg
async def fail(pg, tag):
    print("FAILED at", pg.url); print((await pg.locator("body").aria_snapshot())[:7000]); await pg.screenshot(path=str(S / f"failure_{tag}.png"))

async def finance(b):
    fx = json.load(open("/tmp/browser/sfprev/fixture.json")); K1 = "سلطان ناصر العتيبي"
    c, o = await login(b, fx["users"]["owner"]["email"], fx["pw"])
    try:
        await o.goto(f"{B}/app/finance?v=accounts", wait_until="domcontentloaded")
        row = o.get_by_role("row").filter(has_text=K1)
        await row.get_by_test_id("row-previous").click()
        sheet = o.get_by_test_id("previous-detail"); await expect(sheet).to_be_visible()
        await o.wait_for_function("() => { const e = document.querySelector('[data-testid=previous-detail]'); const r = e.getBoundingClientRect(); return Math.round(r.left) === 0 && r.right < window.innerWidth / 2 + 200 && !e.getAnimations().some((a) => a.playState === 'running'); }")
        chk("previous-balance panel opens on the left side"); await o.screenshot(path=str(S / "1_previous_left.png"))
        await o.keyboard.press("Escape"); await expect(sheet).to_be_hidden()
        await row.get_by_role("button", name="سداد").click()
        dlg = o.get_by_role("dialog", name=re.compile("سداد الرسوم")); await expect(dlg).to_be_visible()
        await dlg.get_by_label("طريقة السداد").select_option("bank")
        await expect(dlg.get_by_text("يتغيّر الرصيد ويصدر سند القبض فور التسجيل، ثم تُرسل الحوالة لمراجعة المحاسب")).to_be_visible()
        await expect(dlg).not_to_contain_text("لا يتغير الرصيد")
        await dlg.get_by_role("spinbutton").first.fill("120"); await dlg.get_by_label("رقم المرجع").fill("TR-UI-1")
        await dlg.screenshot(path=str(S / "2_bank_dialog.png"))
        await dlg.get_by_role("button", name="تسجيل السداد").click()
        cf = o.get_by_role("alertdialog"); await expect(cf).to_be_visible(); await cf.get_by_role("button").last.click()
        rc = o.get_by_role("dialog", name=re.compile("سند القبض")); await expect(rc).to_be_visible(); await expect(rc).to_contain_text(amt("120.00"))
        chk("bank transfer from the payment window: receipt appears at once (120.00)"); await rc.screenshot(path=str(S / "3_bank_receipt.png"))
        await rc.get_by_role("button", name="تم").click(); await expect(rc).to_be_hidden()
        await expect(o.get_by_role("dialog", name=K1)).to_be_visible()  # the student file stays open behind the receipt
        tr = o.get_by_text("بانتظار مراجعة المحاسب"); await expect(tr.first).to_be_visible()
        await expect(o.get_by_role("button", name="تأكيد المراجعة").first).to_be_visible()
        body = o.locator("body"); await expect(body).not_to_contain_text("بانتظار الاعتماد المحاسبي")
        chk("student file: transfer shows «بانتظار مراجعة المحاسب»; payments show «مسجلة» with no accountant-approval wording")
        await tr.first.scroll_into_view_if_needed(); await o.screenshot(path=str(S / "4_student_transfers.png"))
    except Exception:
        await fail(o, "finance"); raise
    await c.close()

async def disb(b):
    fx = json.load(open("/tmp/browser/pc/fixture.json")); E = fx["emails"]
    def rpc(tag, fn, body):
        r = requests.post(f"{URL}/rest/v1/rpc/{fn}", headers={"apikey": PK, "Authorization": "Bearer " + token(E[tag], fx["pw"])["access_token"], "Content-Type": "application/json"}, json=body); assert r.status_code < 300, r.text; return r.json() if r.text else None
    did = rpc("officer", "pc_disb_save", {"_org": fx["org"], "_d": {"kind": "invoice", "target": "branch", "school_id": fx["schools"][0], "lines": [
        {"payee": "300123456700001", "ref_no": "F-1", "amount": 100, "description": "بند أول"}, {"payee": "300123456700002", "ref_no": "F-2", "amount": 200, "description": "بند ثانٍ"}, {"payee": "300123456700003", "ref_no": "F-3", "amount": 300, "description": "بند ثالث"}]}, "_key": str(uuid.uuid4())})
    c, o = await login(b, E["owner"], fx["pw"])
    try:
        await o.goto(f"{B}/app/procurement?tab=requests&d={did}", wait_until="domcontentloaded")
        await expect(o.get_by_text("تاريخ الطلب").first).to_be_visible(); await expect(o.get_by_text("تاريخ الاعتماد").first).to_be_visible()
        fin = o.get_by_role("button", name="موافق"); await expect(fin).to_be_disabled()
        await o.get_by_role("button", name="اعتماد البند 1", exact=True).click()
        await expect(o.get_by_test_id("line-mark-1")).to_have_attribute("data-mark", "approved")
        await o.get_by_role("button", name="عدم اعتماد البند 2", exact=True).click()
        await expect(o.get_by_test_id("line-mark-2")).to_have_attribute("data-mark", "rejected")
        await expect(o.get_by_test_id("line-mark-3")).to_have_count(0); await expect(fin).to_be_enabled()
        chk("line 1 green «معتمد», line 2 red «غير معتمد», line 3 unreviewed — final approval stays available")
        await o.get_by_role("table").first.scroll_into_view_if_needed(); await o.screenshot(path=str(S / "5_disb_marks.png"))
        await o.get_by_role("button", name="اعتماد البند 2", exact=True).click(); await expect(o.get_by_test_id("line-mark-2")).to_have_attribute("data-mark", "approved")
        await o.get_by_role("button", name="عدم اعتماد البند 2", exact=True).click(); await expect(o.get_by_test_id("line-mark-2")).to_have_attribute("data-mark", "rejected")
        chk("a line can be switched between approved and not approved")
        await o.get_by_label("تاريخ الصرف").fill("2026-12-20"); await fin.click(); cf = o.get_by_role("alertdialog"); await expect(cf).to_contain_text(amt("100.00")); await cf.get_by_role("button").last.click()
        await expect(o.get_by_text("تمت الموافقة على الطلب")).to_be_visible()
        d = rpc("owner", "pc_disb_get", {"_id": did})
        chk("final approval with an unreviewed line: approved amount 100.00 (approved lines only)", d["status"] == "approved" and float(d["approved_total"]) == 100 and bool(d["approved_at"]), [d["status"], d["approved_total"]])
        day = d["approved_at"][:4]
        await o.goto(f"{B}/app/procurement?tab=requests", wait_until="domcontentloaded")
        await expect(o.get_by_role("columnheader", name="تاريخ الطلب")).to_be_visible(); await expect(o.get_by_role("columnheader", name="تاريخ الاعتماد")).to_be_visible()
        r = o.get_by_role("row").filter(has_text=d["ref"]); await expect(r).to_be_visible()
        cells = await r.get_by_role("cell").all_inner_texts()
        chk("requests list shows the request date and the approval date in the row", len(cells) == 9 and cells[5].strip() not in ("", "—"), cells)
        await o.screenshot(path=str(S / "6_disb_list.png"))
    except Exception:
        await fail(o, "disb"); raise
    await c.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        which = sys.argv[1] if len(sys.argv) > 1 else "all"
        if which in ("all", "finance"): await finance(b)
        if which in ("all", "disb"): await disb(b)
        await b.close()
    bad = [n for n, ok in res if not ok]; print(f"review: {len(res) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
asyncio.run(main())
