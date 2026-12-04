"""National / standardized results (نافس، القدرات، التحصيلي) in the browser — test database only.

Starts on the «نواتج التعلم» screen: the national results are listed with their own kind, compared
only inside the same kind (+200 points for نافس), and the effect of the plan written from them shows
once on the dashboard. A teacher at phone width and an outsider see only what their own scope allows.
Run: bun scripts/sv-lo-std-e2e.ts first (it writes the fixture), then
  python3 scripts/sv-lo-std-journey.py
"""
import asyncio, json, re, sys
from pathlib import Path
from playwright.async_api import async_playwright

sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in

BASE = "http://localhost:8080"
F = json.loads(Path("/tmp/browser/svstd/fixture.json").read_text())
SHOTS = Path("/tmp/browser/svstd/screenshots"); SHOTS.mkdir(parents=True, exist_ok=True)
ok = 0; bad = 0
def check(name, cond, extra=""):
    global ok, bad
    ok += 1 if cond else 0; bad += 0 if cond else 1
    print("PASS" if cond else "FAIL", name, "" if cond else str(extra)[:220])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx = await b.new_context(viewport={"width": 1280, "height": 1000})
        page = await ctx.new_page()
        await sign_in(page, BASE, F["users"]["sup"], F["pw"], "/app/supervision?tab=outcomes&lo=measures")
        await page.wait_for_timeout(2500)

        # 1. the national results sit beside the school ones, each labelled with its own kind
        body = await page.locator("main").inner_text()
        check("the screen lists the نافس pre-test", "نافس — القياس القبلي" in body, body[:300])
        check("the screen lists the نافس post-test", "نافس — القياس البعدي" in body, body[:300])
        check("the national kinds are labelled", "القدرات" in body and "التحصيلي" in body, body[:400])
        await page.screenshot(path=str(SHOTS / "1_measures.png"))

        # 2. filtering by kind leaves only the national rows
        await page.get_by_label("تصفية نوع القياس").select_option(value="nafes")
        await page.wait_for_timeout(1500)
        body = await page.locator("main").inner_text()
        check("the kind filter keeps the نافس rows", "نافس — القياس القبلي" in body, body[:300])
        check("the kind filter hides the school test", "تشخيصي مدرسي — علوم" not in body, body[:400])
        await page.screenshot(path=str(SHOTS / "2_filter_nafes.png"))
        await page.get_by_label("تصفية نوع القياس").select_option(value="")
        await page.wait_for_timeout(1200)

        # 3. the pre-test really holds the 380 recorded from the documented file
        await page.locator("li", has_text="نافس — القياس القبلي").get_by_role("button", name="فتح المقياس").click()
        await page.wait_for_timeout(2200)
        body = await page.locator("main").inner_text()
        check("the pre-test shows the 380 result", re.search(r"\b380\b", body) is not None, body[:500])
        await page.screenshot(path=str(SHOTS / "3_pre_380.png"))

        # 4. comparison: only inside the same national kind, and the difference is +200
        await page.goto(BASE + "/app/supervision?tab=outcomes&lo=compare", wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)
        await page.get_by_label("القياس الأول").select_option(value=F["nafes"])
        await page.get_by_label("القياس الثاني").select_option(value=F["nafes2"])
        await page.get_by_role("button", name="قارن", exact=True).click()
        await page.wait_for_timeout(2200)
        res = page.locator("section").filter(has_text="الفرق بالدرجات").last
        rtxt = await res.inner_text()
        check("the two نافس measurements compare", "قابلان للمقارنة" in rtxt, rtxt[:400])
        check("the difference is +200 points", re.search(r"الفرق بالدرجات[^\d]*200", rtxt) is not None, rtxt[:500])
        check("both sides are labelled نافس", rtxt.count("نافس") >= 2, rtxt[:400])
        check("the small sample is warned about", "عينة صغيرة" in rtxt, rtxt[:500])
        await page.screenshot(path=str(SHOTS / "4_compare_200.png"))

        # 5. the same numbers cannot be compared with another national exam
        await page.get_by_label("القياس الثاني").select_option(value=F["tahsili"])
        await page.get_by_role("button", name="قارن", exact=True).click()
        await page.wait_for_timeout(2200)
        body = await page.locator("main").inner_text()
        check("نافس against التحصيلي is refused", "لا تصح المقارنة" in body, body[-500:])
        check("the reason names the different exam kind", "نوع القياس مختلف" in body, body[-500:])
        await page.screenshot(path=str(SHOTS / "5_compare_refused.png"))

        # 6. the plan written from the national result carries the same +200
        await page.goto(BASE + "/app/supervision?tab=outcomes&lo=actions", wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)
        row = page.locator("li", has_text="خطة رفع نتيجة نافس لطالب القياس")
        check("the plan is listed", await row.count() == 1, await row.count())
        await row.get_by_role("button", name="فتح الإجراء").click()
        await page.wait_for_timeout(2200)
        body = await page.locator("main").inner_text()
        check("the plan shows the point difference", "الفرق بالدرجات:" in body and "200" in body, body[:600])
        await page.screenshot(path=str(SHOTS / "6_plan_200.png"))

        # 7. the dashboard shows the effect once, in the same words
        await page.goto(BASE + "/app/supervision?tab=resources&rs=dashboard", wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)
        await page.get_by_label("من تاريخ").fill("2026-09-01")
        await page.get_by_label("إلى تاريخ").fill("2026-12-31")
        await page.wait_for_timeout(3000)
        card = page.locator("li", has_text="إجراءات قيس أثرها")
        check("the effect card is on the dashboard", await card.count() == 1, await card.count())
        await card.get_by_role("button", name=re.compile(r"السجلات \(")).click()
        await page.wait_for_timeout(2200)
        body = await page.locator("main").inner_text()
        check("the dashboard shows the +200 effect", "تحقق (+200 نقطة)" in body, body[-900:])
        await page.screenshot(path=str(SHOTS / "7_dashboard_200.png"))
        await ctx.close()

        # 8. a teacher at phone width sees only their own subject's national results
        ctx2 = await b.new_context(viewport={"width": 390, "height": 844})
        p2 = await ctx2.new_page()
        await sign_in(p2, BASE, F["users"]["t1"], F["pw"], "/app/supervision?tab=outcomes&lo=measures")
        await p2.wait_for_timeout(2600)
        body = await p2.locator("main").inner_text()
        check("the teacher does not see another subject's national result", "نافس — لغة عربية" not in body, body[:400])
        overflow = await p2.evaluate("document.body.scrollWidth - window.innerWidth")
        check("no horizontal overflow at phone width", overflow <= 2, overflow)
        await p2.screenshot(path=str(SHOTS / "8_teacher_390.png"))
        await ctx2.close()

        # 9. an outsider with no scope sees nothing at all
        ctx3 = await b.new_context(viewport={"width": 1280, "height": 1000})
        p3 = await ctx3.new_page()
        await sign_in(p3, BASE, F["users"]["out"], F["pw"], "/app/supervision?tab=outcomes&lo=measures")
        await p3.wait_for_timeout(3000)
        body = await p3.evaluate("document.body.innerText")
        check("an outsider sees no national results", "نافس" not in body, body[:400])
        await p3.screenshot(path=str(SHOTS / "9_outsider.png"))
        await ctx3.close()

        await b.close()
    print(f"\n{ok} passed, {bad} failed")
    if bad: sys.exit(1)

asyncio.run(main())
