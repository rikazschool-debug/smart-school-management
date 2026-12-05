# Supervision menu navigation: start at /app/supervision, click visible menu items only (owner, principal A, teacher A; desktop + phone).
# Needs the sv-pd fixture after sv-pd-journey.py parts 1-2 (plan2 approved, res2 published).
import asyncio, json, sys, os
from playwright.async_api import async_playwright, expect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib')); from session_login import sign_in
B = "http://localhost:8080"; F = json.load(open("/tmp/browser/svpd/fixture.json")); SH = "/tmp/browser/svmenu/shots/"; ok = bad = 0
VPS = [({"width": 1280, "height": 1800}, "desk"), ({"width": 390, "height": 844}, "phone")]
def check(n, c, e=""):
    global ok, bad
    ok += bool(c); bad += (not c); print("PASS" if c else "FAIL", n, "" if c else str(e)[:400])
async def step(n, coro):
    try: await coro; check(n, True); return True
    except Exception as e: check(n, False, e); return False
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch(headless=True)
        for who, label in [("owner", "system manager"), ("pr", "principal A"), ("t1", "teacher A")]:
            for vp, tag in VPS:
                p = await (await br.new_context(viewport=vp)).new_page(); await sign_in(p, B, F[who], F["pw"])
                await p.wait_for_function("location.pathname.startsWith('/app')", timeout=30000)
                await p.goto(B + "/app/supervision"); n = f"{label} {tag}"
                pd = p.get_by_role("button", name="المعلمون والتطوير").filter(visible=True)
                if not await step(f"{n}: «المعلمون والتطوير» visible", expect(pd).to_be_visible(timeout=30000)):
                    print(await p.locator("body").aria_snapshot()); await p.context.close(); continue
                await pd.click(); dv = p.get_by_role("button", name="خطط التطوير", exact=True).filter(visible=True)
                await step(f"{n}: «خطط التطوير» visible", expect(dv).to_be_visible(timeout=20000)); await dv.click()
                op = p.get_by_role("button", name="فتح الخطة").filter(visible=True).first
                if await step(f"{n}: plan list shows plans", expect(op).to_be_visible(timeout=30000)):
                    await op.click()
                    await step(f"{n}: opening the plan shows plan detail", expect(p.get_by_text("خطة تطوير فردية", exact=False).filter(visible=True).first).to_be_visible(timeout=20000))
                    check(f"{n}: URL is the plans view with an id", "pd=devplans" in p.url and "id=" in p.url, p.url)
                if tag == "phone": await p.screenshot(path=SH + f"{who}_plans_phone.png", full_page=True)
                await p.goto(B + "/app/supervision")
                rsb = p.get_by_role("button", name="الموارد والتقارير").filter(visible=True)
                await step(f"{n}: «الموارد والتقارير» visible", expect(rsb).to_be_visible(timeout=30000)); await rsb.click()
                lib = p.get_by_role("button", name="النشرات والموارد المنشورة").filter(visible=True).first
                await step(f"{n}: library item visible", expect(lib).to_be_visible(timeout=20000)); await lib.click()
                it = p.get_by_text("نشرة التقويم الصفي").filter(visible=True).first
                if await step(f"{n}: published bulletin listed", expect(it).to_be_visible(timeout=30000)):
                    await p.locator("li").filter(has_text="نشرة التقويم الصفي").filter(visible=True).first.get_by_role("button", name="فتح").click()
                    await expect(p).to_have_url(__import__("re").compile("id="), timeout=20000)
                    await step(f"{n}: bulletin opens the right record", expect(p.get_by_text("نشرة قصيرة عن إدارة وقت الحصة").filter(visible=True).first).to_be_visible(timeout=20000))
                    check(f"{n}: URL carries resource id {F['res2']}", F["res2"] in p.url, p.url)
                check(f"{n}: no horizontal overflow", await p.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
                if tag == "phone": await p.screenshot(path=SH + f"{who}_resources_phone.png", full_page=True)
                if who == "t1":
                    m = p.get_by_role("button", name="المسودات والمراجعة").filter(visible=True)
                    check(f"{n}: no manage/review menu for teacher", await m.count() == 0, await m.count())
                await p.context.close()
        await br.close()
    print(f"\n{ok} passed, {bad} failed")
asyncio.run(main())
