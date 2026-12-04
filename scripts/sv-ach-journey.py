# Browser evidence for the eight achievement-improvement forms.
# Requires: NODE_PATH=node_modules bun scripts/sv-ach-e2e.ts   (keeps /tmp/browser/svach/fixture.json on success)
# Covers: availability edited from the library screen and read back after a reload, a record started from the
# screen in the covered school, the same form absent in a school left out of availability and present again
# once that school is added, and a PDF per form printed from the record screen.
import asyncio, json, sys
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in
from playwright.async_api import async_playwright, expect

expect.set_options(timeout=30_000)
FX = json.load(open("/tmp/browser/svach/fixture.json"))
BASE = "http://localhost:8080"
OUT = Path("/tmp/browser/svach/journey"); SHOTS = OUT / "shots"; FILES = OUT / "files"
SHOTS.mkdir(parents=True, exist_ok=True); FILES.mkdir(parents=True, exist_ok=True)

TITLES = {
  "achievement_plan": "الخطة الشاملة لتحسين مستوى التحصيل الدراسي",
  "achievement_diagnosis": "سجل التشخيص وتصنيف الطلاب",
  "enrichment_tracking": "سجل متابعة البرنامج الإثرائي",
  "remedial_student_card": "بطاقة متابعة الطالب في البرنامج العلاجي",
  "achievement_change_card": "بطاقة رصد التغير في مستوى التحصيل",
  "results_decision_log": "سجل تفسير النتائج واتخاذ القرار",
  "achievement_final_report": "نموذج التقرير الختامي لقياس أثر الخطة",
  "trip_report": "تقرير فني لرحلة",
}
SCHOOL_A = "مدرسة التوصيات"; SCHOOL_B = "مدرسة خارج الإتاحة"
PROBE = "achievement_diagnosis"

# The create screen's model list arrives from an async query, so "settled" means either the option is
# there or the empty-state hint is — reading before that would report a list that never finished loading.
SETTLED = """(k) => {
  const s = document.querySelector('select[aria-label="النموذج"]');
  if (!s) return false;
  const has = Array.from(s.options).some(o => o.value === k);
  const hint = Array.from(document.querySelectorAll('p')).some(p => (p.textContent || '').includes('لا توجد نماذج'));
  return has || hint;
}"""

async def open_as(browser, who, path="/app"):
    context = await browser.new_context(viewport={"width": 1280, "height": 1800}, locale="ar")
    page = await context.new_page()
    page.on("pageerror", lambda e: print("PAGEERROR", who, e))
    await sign_in(page, BASE, FX["users"][who], FX["pw"], path)
    return context, page

async def open_form_detail(page, title):
    card = page.get_by_role("listitem").filter(has=page.get_by_role("heading", name=title, exact=True))
    await card.get_by_role("button", name="معاينة وتفاصيل", exact=True).click()
    panel = page.get_by_role("region", name="إتاحة النموذج للمدارس")
    await panel.wait_for(state="visible")
    return panel

async def state_of(panel):
    out = {}
    for name in (SCHOOL_A, SCHOOL_B):
        out[name] = await panel.get_by_role("checkbox", name=name, exact=True).is_checked()
    out["review"] = await panel.get_by_label("من يراجع النموذج").input_value()
    out["approve"] = await panel.get_by_label("من يعتمد النموذج").input_value()
    return out

async def save(panel, page):
    await panel.get_by_role("button", name="حفظ الإتاحة", exact=True).click()
    # the saved-state line is already on screen before the write lands, so wait for the confirmation toast
    await page.locator("[data-sonner-toast]").filter(has_text="حُفظت إتاحة النموذج").first.wait_for(state="visible")
    await page.wait_for_timeout(400)

async def set_scope(browser, add_b, reviewer):
    """Open the form's availability panel from the library and store the wanted scope, then confirm it."""
    c, page = await open_as(browser, "owner", "/app/supervision?tab=forms")
    panel = await open_form_detail(page, TITLES[PROBE])
    box = panel.get_by_role("checkbox", name=SCHOOL_B, exact=True)
    if await box.is_checked() != add_b:
        await box.click()
    await panel.get_by_label("من يراجع النموذج").select_option(reviewer)
    await save(panel, page)
    await page.reload(wait_until="domcontentloaded")
    panel = await open_form_detail(page, TITLES[PROBE])
    st = await state_of(panel)
    await c.close()
    return st

async def form_options(page, school_id):
    await page.goto(f"{BASE}/app/supervision?tab=records", wait_until="domcontentloaded")
    await page.get_by_role("button", name="نموذج جديد", exact=True).click()
    await page.get_by_label("الفرع", exact=True).select_option(school_id)
    sel = page.get_by_label("النموذج", exact=True)
    await sel.wait_for(state="visible")
    try:
        await page.wait_for_function(SETTLED, arg=PROBE, timeout=20_000)
    except Exception:
        pass
    return await sel.evaluate("s => Array.from(s.options).map(o => o.value)")

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        results = []
        try:
            # 1. put the scope where the journey needs it: school A only, principal reviewing
            st = await set_scope(browser, False, "principal")
            results.append(("scope set to school A only from the screen",
                            st[SCHOOL_A] and not st[SCHOOL_B] and st["review"] == "principal", st))

            # 2. a record started from the screen in the covered school
            c, page = await open_as(browser, "sup", "/app/supervision?tab=records")
            await page.get_by_role("button", name="نموذج جديد", exact=True).click()
            await page.get_by_label("الفرع", exact=True).select_option(FX["school"])
            sel = page.get_by_label("النموذج", exact=True)
            await sel.wait_for(state="visible")
            await page.wait_for_function(SETTLED, arg=PROBE, timeout=20_000)
            opts = await sel.evaluate("s => Array.from(s.options).map(o => o.value)")
            results.append(("the covered school offers the form", PROBE in opts, opts))
            await sel.select_option(PROBE)
            t_sel = page.get_by_label("المعلم", exact=True)
            await t_sel.wait_for(state="visible")
            await t_sel.select_option(index=1)
            await page.get_by_role("button", name="إنشاء مسودة", exact=True).click()
            try:
                await page.get_by_role("heading", name=TITLES[PROBE], exact=True).wait_for(state="visible", timeout=20_000)
                opened = True
            except Exception:
                opened = False
            results.append(("a record opened from the screen in school A", opened, page.url))
            await page.screenshot(path=str(SHOTS / "2_record_started_in_school_a.png"))
            await c.close()

            # 3. the school left out of availability must not offer the form, although the supervisor
            #    holds a live assignment there — so what blocks it is availability, not scope
            c, page = await open_as(browser, "sup", "/app")
            opts = await form_options(page, FX["school_b"])
            results.append(("the uncovered school does not offer the form", PROBE not in opts, opts))
            await page.screenshot(path=str(SHOTS / "3_form_absent_in_school_b.png"))
            await c.close()

            # 4. add that school from the screen and the form appears there — availability is the cause
            st = await set_scope(browser, True, "org_owner")
            results.append(("school B and the reviewer read back after reload",
                            st[SCHOOL_A] and st[SCHOOL_B] and st["review"] == "org_owner", st))
            c, page = await open_as(browser, "sup", "/app")
            opts = await form_options(page, FX["school_b"])
            results.append(("adding the school from the screen makes the form available there", PROBE in opts, opts))
            await page.screenshot(path=str(SHOTS / "1_availability_two_schools.png"))
            await c.close()

            # 5. put the scope back to school A only and confirm the form disappears again
            st = await set_scope(browser, False, "principal")
            results.append(("scope restored to school A only",
                            st[SCHOOL_A] and not st[SCHOOL_B] and st["review"] == "principal", st))
            c, page = await open_as(browser, "sup", "/app")
            opts = await form_options(page, FX["school_b"])
            results.append(("removing the school from the screen hides the form again", PROBE not in opts, opts))
            await c.close()

            # 6. one PDF per form, printed from the record screen with its saved data
            c, page = await open_as(browser, "sup", "/app")
            for key, title in TITLES.items():
                await page.goto(f"{BASE}/app/supervision?tab=records&id={FX['records'][key]}", wait_until="domcontentloaded")
                await page.get_by_role("heading", name=title, exact=True).wait_for(state="visible")
                await page.get_by_role("button", name="شكل الطباعة", exact=True).click()
                frame = page.locator("iframe").last
                await frame.wait_for(state="attached")
                html = await frame.evaluate("f => f.srcdoc")
                p = await c.new_page()
                await p.set_content(html, wait_until="networkidle")
                await p.evaluate("document.fonts.ready")
                path = FILES / f"{key}.pdf"
                await p.pdf(path=str(path), print_background=True, prefer_css_page_size=True)
                await p.close()
                results.append((f"PDF for {title}", path.stat().st_size > 5000, str(path)))
            await c.close()
        finally:
            await browser.close()
        print("\n=== results ===")
        failed = 0
        for name, ok, detail in results:
            print(("PASS" if ok else "FAIL"), name, "" if ok else json.dumps(detail, ensure_ascii=False)[:300])
            if not ok: failed += 1
        print(f"sv-ach-journey: {len(results) - failed} passed, {failed} failed")
        sys.exit(1 if failed else 0)

asyncio.run(main())
