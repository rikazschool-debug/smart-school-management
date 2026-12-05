"""Own-request tracking regression; needs pc-browser-fixture setup, then teardown."""
import asyncio
import json
import sys
import uuid
from pathlib import Path
import requests
from playwright.async_api import async_playwright, expect

sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in

BASE = "http://localhost:8080"
SHOTS = Path("/tmp/browser/pc-own-requests")
SHOTS.mkdir(parents=True, exist_ok=True)
FX = json.loads(Path("/tmp/browser/pc/fixture.json").read_text())
ENV = dict(line.split("=", 1) for line in Path("/dev-server/.env").read_text().splitlines() if "=" in line)
URL = ENV["VITE_SUPABASE_URL"].strip('"')
KEY = ENV["VITE_SUPABASE_PUBLISHABLE_KEY"].strip('"')
assert URL == "https://czoaudsfbinpkwqsmhrd.supabase.co"

def rpc_for(role):
    response = requests.post(URL + "/auth/v1/token?grant_type=password", headers={"apikey": KEY}, json={"email": FX["emails"][role], "password": FX["pw"]})
    response.raise_for_status()
    token = response.json()["access_token"]
    def rpc(name, data):
        return requests.post(URL + "/rest/v1/rpc/" + name, headers={"apikey": KEY, "Authorization": "Bearer " + token}, json=data)
    return rpc

async def main():
    expect.set_options(timeout=30000)
    staff_rpc = rpc_for("officer")
    me = staff_rpc("pc_me", {"_org": FX["org"]}).json()
    assert me["caps"]["view"] and not me["caps"]["review"] and not me["caps"]["approve"]
    other_rpc = rpc_for("officer2")
    result = other_rpc("pc_disb_save", {"_org": FX["org"], "_key": str(uuid.uuid4()), "_d": {"target": "branch", "school_id": FX["schools"][0], "lines": [{"kind": "invoice", "description": "طلب موظف آخر لا يظهر", "amount": 80, "payee": "TEST-BILLER", "ref_no": "TEST-OTHER"}]}})
    result.raise_for_status()
    other_id = result.json()
    other_ref = other_rpc("pc_disb_get", {"_id": other_id}).json()["ref"]
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context()
        page = await context.new_page()
        await sign_in(page, BASE, FX["emails"]["officer"], FX["pw"], "/app/procurement?tab=requests")
        await page.get_by_role("button", name="طلب صرف جديد", exact=True).click()
        await page.get_by_label("الجهة", exact=True).select_option("branch")
        await page.get_by_label("الفرع", exact=True).select_option(FX["schools"][0])
        await page.get_by_label("نوع الطلب 1", exact=True).select_option("invoice")
        await page.get_by_label("الوصف 1", exact=True).fill("متابعة طلب الموظف التجريبي")
        await page.get_by_label("المبلغ 1", exact=True).fill("125")
        await page.get_by_label("رقم المفوتر 1", exact=True).fill("TEST-BILLER")
        await page.get_by_label("رقم الفاتورة 1", exact=True).fill("TEST-OWN")
        await page.get_by_role("button", name="تقديم الطلب", exact=True).click()
        await page.wait_for_url("**&d=*")
        own_id = page.url.split("d=")[-1].split("&")[0]
        detail = staff_rpc("pc_disb_get", {"_id": own_id}).json()
        own_ref = detail["ref"]
        assert detail["status"] == "running" and not detail["can"]["review"] and not detail["can"]["approve"]
        await expect(page.get_by_text("متابعة طلب الموظف التجريبي", exact=True)).to_be_visible()
        await expect(page.get_by_role("button", name="اعتماد البند", exact=True)).to_have_count(0)
        await page.screenshot(path=str(SHOTS / "1_staff_submitted.png"))
        print("PASS 1: procurement-view staff submits and opens own request without review/approval rights")

        for device in ["desktop", "mobile"]:
            if device == "mobile":
                await page.set_viewport_size({"width": 390, "height": 844})
            await page.goto(BASE + "/app/procurement?tab=requests")
            row = page.get_by_role("row").filter(has_text=own_ref)
            await expect(row).to_have_count(1)
            await expect(row).to_contain_text("جارية")
            await expect(page.get_by_role("row").filter(has_text=other_ref)).to_have_count(0)
            await page.screenshot(path=str(SHOTS / ("2_" + device + "_own_list.png")))
            await row.screenshot(path=str(SHOTS / ("2_" + device + "_own_row.png")))
            await row.click()
            await page.wait_for_url("**d=" + own_id)
            await expect(page.get_by_text("متابعة طلب الموظف التجريبي", exact=True)).to_be_visible()
            print("PASS: " + device + " list contains own request once with status; row opens same ID; other staff request excluded")

        rejected = staff_rpc("pc_disb_get", {"_id": other_id})
        assert rejected.status_code >= 400
        await page.goto(BASE + "/app/procurement?tab=requests&d=" + other_id)
        await expect(page.get_by_text("الطلب غير موجود أو خارج نطاقك", exact=False)).to_be_visible()
        await page.screenshot(path=str(SHOTS / "3_other_request_refused.png"))
        print("PASS 4: unrelated request refused through RPC and direct browser link")
        await context.close()

        for role in ["owner", "approver"]:
            ctx = await browser.new_context()
            pg = await ctx.new_page()
            await sign_in(pg, BASE, FX["emails"][role], FX["pw"], "/app/procurement?tab=requests")
            await expect(pg.get_by_role("row").filter(has_text=own_ref)).to_have_count(1)
            await expect(pg.get_by_role("row").filter(has_text=other_ref)).to_have_count(1)
            await pg.screenshot(path=str(SHOTS / ("4_" + role + "_review_pool.png")))
            print("PASS: " + role + " retains both authorized requests")
            await ctx.close()
        await browser.close()
    print("Browser regression: 6/6 passed")

asyncio.run(main())