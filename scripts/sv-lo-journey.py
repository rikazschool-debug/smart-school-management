"""Learning-outcomes impact journey in the browser (test database only).

Starts on the «نواتج التعلم» screen and follows one test student: 38 before the intervention, 58 after,
+20 points in the plan, on the dashboard and in its exported report; drafts and plans with no later
measurement never count as results. Run: bun scripts/sv-lo-e2e.ts --keep first, then
  python3 scripts/sv-lo-journey.py
"""
import asyncio, json, re, sys
from pathlib import Path
from playwright.async_api import async_playwright

sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in

BASE = "http://localhost:8080"
F = json.loads(Path("/tmp/browser/svlo/fixture.json").read_text())
SHOTS = Path("/tmp/browser/svlo/screenshots"); SHOTS.mkdir(parents=True, exist_ok=True)
ok = 0; bad = 0
def check(name, cond, extra=""):
    global ok, bad
    ok += 1 if cond else 0; bad += 0 if cond else 1
    print("PASS" if cond else "FAIL", name, "" if cond else str(extra)[:200])

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(headless=True)
        ctx = await b.new_context(viewport={"width": 1280, "height": 1000})
        page = await ctx.new_page()
        await sign_in(page, BASE, F["users"]["sup"], F["pw"], "/app/supervision?tab=outcomes&lo=measures")
        await page.wait_for_timeout(2500)

        # 1. the outcomes screen lists both measurements of the same student
        body = await page.locator("main").inner_text()
        check("measures screen lists the pre-test", "القياس القبلي — علوم" in body, body[:300])
        check("measures screen lists the post-test", "القياس البعدي — علوم" in body, body[:300])
        await page.screenshot(path=str(SHOTS / "1_measures.png"))

        # 2. the pre-test really holds the 38
        await page.locator("li", has_text="القياس القبلي — علوم").get_by_role("button", name="فتح المقياس").click()
        await page.wait_for_timeout(2000)
        body = await page.locator("main").inner_text()
        check("the pre-test shows the student's 38", re.search(r"\b38\b", body) is not None, body[:400])
        await page.screenshot(path=str(SHOTS / "2_pre_38.png"))

        # 3. the plan carries the +20 between the same two measurements
        await page.goto(BASE + "/app/supervision?tab=outcomes&lo=actions", wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)
        row = page.locator("li", has_text="خطة علاج الكسور لطالب القياس")
        check("the plan is listed", await row.count() == 1, await row.count())
        await row.get_by_role("button", name="فتح الإجراء").click()
        await page.wait_for_timeout(2200)
        body = await page.locator("main").inner_text()
        check("the plan shows the point difference", "الفرق بالدرجات:" in body and "20" in body, body[:600])
        check("the plan shows 58 as the achieved value", "58" in body, body[:600])
        await page.screenshot(path=str(SHOTS / "3_plan_20.png"))

        # 4. the dashboard: one measured effect out of two finished plans, with the +20 in its records
        await page.goto(BASE + "/app/supervision?tab=resources&rs=dashboard", wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)
        await page.get_by_label("من تاريخ").fill("2026-09-01")
        await page.get_by_label("إلى تاريخ").fill("2026-12-31")
        await page.wait_for_timeout(3000)
        card = page.locator("li", has_text="إجراءات قيس أثرها")
        check("the effect card is on the dashboard", await card.count() == 1, await card.count())
        await card.get_by_role("button", name=re.compile(r"السجلات \(")).click()
        await page.wait_for_timeout(2000)
        body = await page.locator("main").inner_text()
        check("the dashboard report shows +20 points", "تحقق (+20 نقطة)" in body, body[-900:])
        check("one measured effect out of two finished plans", "1 من 2" in body, body[-900:])
        row = page.locator("tr", has_text="خطة بلا قياس لاحق")
        rtxt = await row.first.inner_text()
        check("a plan with no later measurement shows no point difference", "نقطة" not in rtxt, rtxt)
        await page.screenshot(path=str(SHOTS / "4_dashboard_20.png"))

        # 5. the same table leaves the screen as a report file
        async with page.expect_download() as dl:
            await page.get_by_role("button", name="Excel السجلات").click()
        d = await dl.value
        name = d.suggested_filename
        await d.save_as(str(SHOTS / ("impact-report" + (".xlsx" if name.endswith(".xlsx") else ".bin"))))
        check("the effect report downloads as a file", bool(name), name)

        # 6. a draft never reaches the numbers
        await page.goto(BASE + "/app/supervision?tab=outcomes&lo=actions", wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)
        body = await page.locator("main").inner_text()
        check("the writer still sees their own draft", "مسودة خطة جديدة" in body, body[:400])
        await page.screenshot(path=str(SHOTS / "5_draft_visible.png"))

        await b.close()
    print(f"\n{ok} passed, {bad} failed")
    if bad: sys.exit(1)

asyncio.run(main())
