# Browser evidence for linking a supervision record to the section it belongs to.
# Requires: NODE_PATH=node_modules bun scripts/sv-ach-e2e.ts   (keeps /tmp/browser/svach/fixture.json on success)
# Covers: the trip report opened from the record screen shows its existing link, a supervisor re-links it to
# another trip from the screen and the new target survives a reload, the remedial card reads back its plan with
# the plan's status, and the teacher of the same record sees that it is linked without seeing the trip itself.
import asyncio, json, sys
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in
from playwright.async_api import async_playwright, expect

expect.set_options(timeout=30_000)
FX = json.load(open("/tmp/browser/svach/fixture.json"))
BASE = "http://localhost:8080"
OUT = Path("/tmp/browser/svach/link-journey"); SHOTS = OUT / "shots"
SHOTS.mkdir(parents=True, exist_ok=True)

TRIP_REC = FX["records"]["trip_report"]
CARD_REC = FX["records"]["remedial_student_card"]
TRIP_PATH = f"/app/supervision?tab=records&id={TRIP_REC}"
CARD_PATH = f"/app/supervision?tab=records&id={CARD_REC}"
TRIP_URL = BASE + TRIP_PATH
CARD_URL = BASE + CARD_PATH

ok = bad = 0
def check(name, cond, seen=""):
    global ok, bad
    ok += cond; bad += not cond
    print("PASS" if cond else "FAIL", name, "" if cond else str(seen)[:220])

async def open_as(browser, who, path):
    context = await browser.new_context(viewport={"width": 1280, "height": 1800}, locale="ar")
    page = await context.new_page()
    page.on("pageerror", lambda e: print("PAGEERROR", who, e))
    await sign_in(page, BASE, FX["users"][who], FX["pw"], path)
    return context, page

async def linked_line(page):
    block = page.locator("section", has=page.get_by_text("مرتبط بـ:")).first
    await block.wait_for(state="visible")
    return (await block.inner_text()).replace("\n", " ")

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)

        ctx, page = await open_as(browser, "sup", TRIP_PATH)
        head = page.get_by_role("heading", name="ربط بسجل الرحلة")
        await head.wait_for(state="visible")
        before = await linked_line(page)
        check("the trip report opens already linked to its trip", "مرتبط بـ" in before and "رحلة" in before, before)
        await page.screenshot(path=str(SHOTS / "1_trip_linked_before.png"))

        sel = page.get_by_label("الرحلة", exact=True)
        await sel.wait_for(state="visible")
        labels = [l for l in await sel.locator("option").all_inner_texts() if l.strip() and l != "اختر الرحلة"]
        check("the supervisor is offered the trips of this school", len(labels) >= 1, labels)
        target = next((l for l in labels if "إثراء" in l), labels[0])
        await sel.select_option(label=target)
        await page.get_by_label("ملاحظة الربط", exact=True).fill("عن رحلة الإثراء")
        await page.get_by_role("button", name="حفظ الربط").click()
        await expect(page.get_by_text("رُبط السجل")).to_be_visible()
        # the toast arrives as soon as the write answers; the panel behind it refreshes a moment later,
        # so reading the linked line before the new note shows up would report the link that was there before
        block = page.locator("section", has=page.get_by_text("مرتبط بـ:")).first
        await expect(block.get_by_text("عن رحلة الإثراء")).to_be_visible()
        after = await linked_line(page)
        check("re-linking from the screen points the record at the chosen trip", target in after and "عن رحلة الإثراء" in after, after)
        await page.screenshot(path=str(SHOTS / "2_trip_linked_after.png"))

        await page.goto(TRIP_URL, wait_until="domcontentloaded")
        reloaded = await linked_line(page)
        check("the new link survives a reload", target in reloaded and "عن رحلة الإثراء" in reloaded, reloaded)
        await page.screenshot(path=str(SHOTS / "3_trip_linked_reloaded.png"))

        await page.goto(CARD_URL, wait_until="domcontentloaded")
        await page.get_by_role("heading", name="ربط بالخطة العلاجية").wait_for(state="visible")
        card = await linked_line(page)
        check("the remedial card reads back linked to its plan", "خطة" in card and "حالة الخطة" in card, card)
        await page.screenshot(path=str(SHOTS / "4_card_linked.png"))
        await ctx.close()

        tctx, tpage = await open_as(browser, "t1", TRIP_PATH)
        await tpage.get_by_role("heading", name="ربط بسجل الرحلة").wait_for(state="visible")
        tline = await linked_line(tpage)
        check("the teacher sees that the record is linked", "مرتبط بـ" in tline, tline)
        check("the teacher is not shown the trip itself", "غير متاحة لك" in tline, tline)
        check("the teacher is not offered a new link", await tpage.get_by_label("الرحلة", exact=True).count() == 0, "select found")
        await tpage.screenshot(path=str(SHOTS / "5_teacher_sees_link_only.png"))
        await tctx.close()

        await browser.close()
    print(f"sv-ach-link-journey: {ok} passed, {bad} failed")

asyncio.run(main())
