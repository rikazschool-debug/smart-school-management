# Supervision closure evidence (test DB only): peer visit scheduled from the screen, card print, weekly report scope.
# Requires: NODE_PATH=node_modules bun scripts/sv-rec-e2e.ts --keep --pdf
import asyncio, datetime, json, re, sys
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in
from playwright.async_api import async_playwright, expect

expect.set_options(timeout=30_000)
FX = json.load(open("/tmp/browser/svrec/fixture.json"))
BASE = "http://localhost:8080"
OUT = Path("/tmp/browser/svclose"); SHOTS = OUT / "shots"; FILES = OUT / "files"
SHOTS.mkdir(parents=True, exist_ok=True); FILES.mkdir(parents=True, exist_ok=True)
SCHOOL_A = "مدرسة التوصيات"; SCHOOL_B = "مدرسة النموذج الثانية"
AR_DAYS = ["الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد"]  # Python weekday(): 0=Monday .. 6=Sunday


def school_day(n):
    """The n-th Riyadh school day (Sunday..Thursday) after today, with its Arabic weekday."""
    today = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=3))).date()
    d, seen = today, 0
    while True:
        d += datetime.timedelta(days=1)
        if d.weekday() in (6, 0, 1, 2, 3):
            seen += 1
            if seen == n:
                return d.isoformat(), AR_DAYS[d.weekday()]


async def open_as(browser, who, path="/app", mobile=False):
    context = await browser.new_context(viewport={"width": 390, "height": 844} if mobile else {"width": 1280, "height": 1800}, locale="ar")
    page = await context.new_page()
    page.set_default_timeout(30_000)
    page.on("pageerror", lambda e: print("PAGEERROR", who, e))
    await sign_in(page, BASE, FX["users"][who], FX["pw"], path)
    await wait_app(page)
    return context, page


async def wait_app(page):
    """The dev server can hand over a blank shell right after a rebuild; reload until the app renders."""
    shell = page.locator("a[href='/app/supervision']").first
    for _ in range(4):
        try:
            await expect(shell).to_be_visible(timeout=8_000)
            return
        except AssertionError:
            await page.reload()
    raise AssertionError("the app shell never rendered")


async def wait_options(select, seconds=25):
    """The pool query refetches when the school changes; wait until real options arrive."""
    opts = []
    for _ in range(seconds * 2):
        opts = await select.locator("option").evaluate_all("xs => xs.map(x => ({v: x.value, t: (x.textContent || '')}))")
        if any(o["v"] for o in opts):
            return opts
        await asyncio.sleep(0.5)
    raise AssertionError(f"no options ever arrived: {[o['t'] for o in opts]}")


async def first_option_value(select):
    return next(o["v"] for o in await wait_options(select) if o["v"])


async def select_by_text(select, needle):
    opts = await wait_options(select)
    hit = next((o for o in opts if o["v"] and needle in o["t"]), None)
    assert hit, f"no option containing {needle!r}: {[o['t'] for o in opts]}"
    await select.select_option(value=hit["v"])


async def schedule_visit(page, kind, visitor=None, day_index=3):
    """Fill the on-screen scheduling form and save it; returns (date, arabic weekday) of the saved visit."""
    day, day_name = school_day(day_index)
    await page.goto(BASE + "/app/supervision?tab=work&view=visits")
    await wait_app(page)
    new_visit = page.get_by_role("button", name="جدولة زيارة", exact=True)
    await expect(new_visit).to_be_visible()
    await new_visit.click()
    await page.get_by_label("فرع الزيارة").select_option(label=SCHOOL_A)
    await page.get_by_label("نوع الزيارة").select_option(kind)
    await select_by_text(page.get_by_label("معلم الزيارة"), "نورة")
    if kind == "peer":
        await select_by_text(page.get_by_label("المعلم الزائر"), visitor)
    course = page.get_by_label("مقرر الزيارة")
    await course.wait_for()
    await course.select_option(value=await first_option_value(course))
    await page.get_by_label("تاريخ الزيارة").fill(day)
    # A free timetable slot when the school week offers one; otherwise an explicit time on that day.
    slots = page.get_by_label("حصة الزيارة")
    await asyncio.sleep(1.5)
    slot_opts = await slots.locator("option").evaluate_all("xs => xs.map(x => ({v: x.value, t: (x.textContent || '')})).filter(o => o.v)")
    if slot_opts:
        await slots.select_option(value=slot_opts[0]["v"])
    else:
        await page.get_by_label("بداية الزيارة").fill(f"{day}T08:00")
        await page.get_by_label("نهاية الزيارة").fill(f"{day}T08:45")
    await page.get_by_label("هدف الزيارة").fill("زيارة اختبار من شاشة الجدولة")
    seen = {}
    async def on_response(resp):
        if "sv3_visit_save" in resp.url:
            try:
                seen["body"] = await resp.text()
            except Exception:
                pass
    page.on("response", on_response)
    await page.get_by_role("button", name="حفظ الزيارة", exact=True).click()
    try:
        # The saved visit opens as the visit detail: the screen's own address carries the new id.
        await page.wait_for_url(re.compile(r"[?&]id="), timeout=30_000)
        await expect(page.get_by_text("زيارة اختبار من شاشة الجدولة").first).to_be_visible()
    except AssertionError:
        raise AssertionError(f"visit not saved on {day}; server said: {seen.get('body', 'no response')}; url={page.url}")
    page.remove_listener("response", on_response)
    return day, day_name


async def counters(page):
    text = await page.get_by_test_id("weekly-totals").inner_text()
    m = re.search(r"الزيارات:\s*(\d+)", text); visits = int(m.group(1)) if m else -1
    m = re.search(r"التوصيات:\s*(\d+)", text); recs = int(m.group(1)) if m else -1
    return visits, recs


async def print_html(page):
    await page.get_by_role("button", name="شكل الطباعة", exact=True).click()
    frame = page.locator("iframe").last
    await frame.wait_for()
    return await frame.evaluate("f => f.srcdoc")


async def save_print_pdf(context, html, name):
    page = await context.new_page()
    await page.set_content(html, wait_until="networkidle")
    await page.evaluate("document.fonts.ready")
    path = FILES / name
    await page.pdf(path=str(path), print_background=True, prefer_css_page_size=True)
    await page.close()
    print("PDF saved", name, path.stat().st_size)


async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        page = None
        try:
            # ---- 1. Peer visit scheduled from the screen with two different teachers ----
            c, page = await open_as(browser, "sup", "/app/supervision?tab=work&view=visits")
            day, day_name = await schedule_visit(page, "peer", "هند", day_index=11)
            await page.screenshot(path=str(SHOTS / "1_visit_scheduled_from_screen.png"))
            print("PASS peer visit saved from the scheduling screen for", day, day_name)
            await page.get_by_role("button", name="تنفيذ وفتح التوثيق", exact=True).click()
            await expect(page.get_by_role("heading", name="بطاقة تبادل زيارات بين المعلمين", exact=True)).to_be_visible()
            await expect(page.get_by_label("اسم المعلم الزائر")).to_have_value(re.compile("هند"))
            await expect(page.get_by_label("اسم المعلم المُزار")).to_have_value(re.compile("نورة"))
            await expect(page.get_by_label("اليوم")).to_have_value(re.compile(day_name))
            await expect(page.get_by_label("التاريخ")).to_have_value(day)
            await page.screenshot(path=str(SHOTS / "2_peer_card_visitor_visited.png"))
            print("PASS card reads the visiting teacher, the visited teacher and the day matching the date")
            await c.close()

            # ---- 2. Classroom visit from the screen -> follow-up card prints in two pages ----
            c, page = await open_as(browser, "sup", "/app/supervision?tab=work&view=visits")
            day2, day_name2 = await schedule_visit(page, "classroom", day_index=12)
            await page.get_by_role("button", name="تنفيذ وفتح التوثيق", exact=True).click()
            await expect(page.get_by_role("heading", name="بطاقة متابعة أداء المعلم", exact=True)).to_be_visible()
            await expect(page.get_by_label("اليوم")).to_have_value(re.compile(day_name2))
            await expect(page.get_by_label("التاريخ")).to_have_value(day2)
            html = await print_html(page)
            assert day2 in html, "date missing from the printed card"
            assert day_name2 in html, "day missing from the printed card"
            await page.locator("iframe").last.screenshot(path=str(SHOTS / "3_followup_card_print.png"))
            await save_print_pdf(c, html, "followup-card-printed.pdf")
            from pypdf import PdfReader
            pages = len(PdfReader(str(FILES / "followup-card-printed.pdf")).pages)
            assert pages == 2, f"printed card is {pages} pages, expected 2 like the reference"
            print("PASS printed follow-up card is 2 pages and carries the day matching its date")
            await c.close()

            # ---- 3. Weekly report: consolidated vs one school ----
            c, page = await open_as(browser, "sup", "/app/supervision?tab=work&view=weekly")
            await expect(page.get_by_test_id("weekly-scope")).to_contain_text("تقرير مجمّع")
            all_visits, all_recs = await counters(page)
            per = page.get_by_test_id("weekly-per-school")
            await expect(per).to_contain_text(SCHOOL_A)
            await expect(per).to_contain_text(SCHOOL_B)
            await page.screenshot(path=str(SHOTS / "4_weekly_consolidated.png"))
            async with page.expect_download(timeout=120_000) as dl:
                await page.get_by_role("button", name="PDF", exact=True).click()
            await (await dl.value).save_as(str(FILES / "weekly-report-all-schools.pdf"))
            print("PASS consolidated weekly report:", all_visits, "visits,", all_recs, "recommendations, both schools listed")
            await page.get_by_label("تصفية المدرسة في التقرير الأسبوعي").select_option(label=SCHOOL_A)
            await expect(page.get_by_test_id("weekly-scope")).to_have_text(SCHOOL_A)
            a_visits, a_recs = await counters(page)
            assert 0 < a_visits < all_visits, (a_visits, all_visits)
            await expect(page.get_by_test_id("weekly-per-school")).to_have_count(0)
            await page.screenshot(path=str(SHOTS / "5_weekly_one_school.png"))
            async with page.expect_download(timeout=120_000) as dl:
                await page.get_by_role("button", name="PDF", exact=True).click()
            await (await dl.value).save_as(str(FILES / "weekly-report-one-school.pdf"))
            print("PASS one-school weekly report:", a_visits, "visits of", all_visits, "— header, counters and rows all follow the school")
            await c.close()

            # ---- 4. Professional evaluation known result 80/100 ----
            c, page = await open_as(browser, "sup", f"/app/supervision?tab=records&id={FX['professional']}")
            await expect(page.get_by_role("heading", name="استمارة التقييم المهني للمعلم", exact=True)).to_be_visible()
            await page.get_by_role("button", name="شكل الطباعة", exact=True).click()
            frame = page.locator("iframe").last
            await frame.wait_for()
            html = await frame.evaluate("f => f.srcdoc")
            plain = re.sub(r"<[^>]+>", " ", html)
            assert re.search(r"الإجمالي[\s\S]{0,120}?\b80\b[\s\S]{0,60}?\b100\b", plain), "the printed professional form does not show the known 80 of 100 total"
            await frame.screenshot(path=str(SHOTS / "6_professional_80_of_100.png"))
            await save_print_pdf(c, html, "professional-evaluation-printed.pdf")
            print("PASS professional evaluation shows the known 80/100 result")
            await c.close()
        except Exception:
            if page and not page.is_closed():
                print("FAILED URL", page.url)
                print((await page.locator("body").aria_snapshot())[:12000])
                await page.screenshot(path=str(SHOTS / "failure.png"))
            raise
        await browser.close()

asyncio.run(main())
