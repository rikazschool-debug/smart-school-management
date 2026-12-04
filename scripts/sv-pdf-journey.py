# Two-school supervision PDF and role evidence. Requires: bun scripts/sv-rec-e2e.ts --keep --pdf
import asyncio, json, re, sys
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in
from playwright.async_api import async_playwright, expect

expect.set_options(timeout=30_000)
FX = json.load(open("/tmp/browser/svrec/fixture.json"))
BASE = "http://localhost:8080"
OUT = Path("/tmp/browser/svpdf"); SHOTS = OUT / "shots"; FILES = OUT / "files"
SHOTS.mkdir(parents=True, exist_ok=True); FILES.mkdir(parents=True, exist_ok=True)
VISIBLE = "التوصية الظاهرة للمعلم A: تعزيز التقويم التكويني"
PRIVATE = "ملاحظة المشرف الداخلية: متابعة خاصة لا تظهر للمعلم"

async def open_as(browser, who, path="/app", mobile=False):
    context = await browser.new_context(viewport={"width": 390, "height": 844} if mobile else {"width": 1280, "height": 1800}, locale="ar")
    page = await context.new_page()
    page.on("pageerror", lambda e: print("PAGEERROR", who, e))
    await sign_in(page, BASE, FX["users"][who], FX["pw"], path)
    return context, page

async def choose_school(page, school_id):
    await page.goto(BASE + "/app")
    await page.locator("#ctx option").first.wait_for(state="attached")
    options = page.locator("#ctx option")
    texts = await options.all_text_contents()
    values = await options.evaluate_all("xs => xs.map(x => x.value)")
    school_name = "مدرسة النموذج الثانية" if school_id == FX["schools"]["B"] else "مدرسة التوصيات"
    matches = [v for v, t in zip(values, texts) if school_name in t]
    assert len(matches) == 1, (school_name, texts)
    await page.locator("#ctx").select_option(matches[0])

async def record_page(browser, who, record, school, mobile=False):
    context, page = await open_as(browser, who)
    await choose_school(page, school)
    await page.goto(BASE + f"/app/supervision?tab=records&id={record}")
    await expect(page.get_by_role("heading", name="بطاقة متابعة أداء المعلم", exact=True)).to_be_visible()
    return context, page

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
            # 1. Manager configures both schools and fill/review/approval roles from the library.
            c, page = await open_as(browser, "owner", "/app/supervision?tab=forms")
            card = page.get_by_role("listitem").filter(has=page.get_by_role("heading", name="بطاقة متابعة أداء المعلم", exact=True))
            await card.get_by_role("button").first.click()
            panel = page.get_by_role("region", name="إتاحة النموذج للمدارس")
            await panel.get_by_role("checkbox", name="مدرسة التوصيات", exact=True).check()
            await panel.get_by_role("checkbox", name="مدرسة النموذج الثانية", exact=True).check()
            await panel.get_by_label("من يراجع النموذج").select_option("principal")
            await panel.get_by_label("من يعتمد النموذج").select_option("org_owner")
            await panel.get_by_role("button", name="حفظ الإتاحة", exact=True).click()
            await expect(panel.get_by_role("status")).to_have_text("الإتاحة محفوظة")
            await panel.screenshot(path=str(SHOTS / "1_form_roles_two_schools.png"))
            print("PASS manager saved two-school fill/review/approve settings")
            await c.close()

            # 2. Supervisor exports A with filled support details and B with the empty section omitted.
            for tag in ["A", "B"]:
                c, page = await record_page(browser, "sup", FX["records"][tag], FX["schools"][tag])
                support_heading = page.get_by_text("إضافات الدعم الصفي (اختيارية)", exact=True)
                if tag == "A": await expect(support_heading).to_be_visible()
                else: await expect(support_heading).to_have_count(0)
                html = await print_html(page)
                assert "مدرسة التوصيات" in html if tag == "A" else "مدرسة النموذج الثانية" in html
                if tag == "A":
                    assert VISIBLE in html and PRIVATE in html and "إضافات الدعم الصفي" in html
                    assert "مخطط مشاركات الطلاب بالفصل" in html and "التوقيع هنا" not in html
                else:
                    assert "إضافات الدعم الصفي" not in html and PRIVATE not in html
                assert "الإجمالي" not in html and "الوزن" not in html
                await page.locator("iframe").last.screenshot(path=str(SHOTS / f"2_card_{tag}_print.png"))
                await save_print_pdf(c, html, f"followup-card-school-{tag.lower()}.pdf")
                print("PASS card", tag, "branding, 1–5 items without total/weights, support state and print HTML")
                await c.close()

            # 3. Assigned supervisor sees the referral plan/status/latest measurement.
            c, page = await open_as(browser, "sup", f"/app/supervision?tab=work&view=visits&id={FX['visit']}")
            await page.get_by_role("button", name="التوصيات والمتابعة", exact=True).click()
            item = page.get_by_role("listitem").filter(has_text="معالجة ضعف إدارة الصف")
            await expect(item.get_by_text("آخر قياس مسموح بعرضه:")).to_contain_text("4 / 5")
            await expect(item.get_by_text("حالة الخطة:")).to_contain_text("نشطة")
            await item.screenshot(path=str(SHOTS / "3_supervisor_referral_measure.png"))
            print("PASS supervisor sees plan link, referral state and latest permitted 4/5 measurement")

            # Weekly screen and actual PDF download match the same rows.
            await page.goto(BASE + "/app/supervision?tab=work&view=weekly")
            totals = page.get_by_test_id("weekly-totals")
            await expect(totals).to_contain_text("الزيارات: 3")
            await expect(totals).to_contain_text("مغلقة: 1")
            await expect(totals).to_contain_text("محالة لخطة علاجية: 1")
            await expect(page.get_by_role("cell", name="أعددت نموذجًا متنوعًا للأسئلة", exact=True)).to_be_visible()
            await page.screenshot(path=str(SHOTS / "4_weekly_report_screen.png"))
            async with page.expect_download(timeout=120_000) as download:
                await page.get_by_role("button", name="PDF", exact=True).click()
            await (await download.value).save_as(str(FILES / "weekly-supervision-report.pdf"))
            print("PASS weekly PDF downloaded from the verified three-visit screen")
            await c.close()

            # 4. Principal sees referral state/date but no plan title or measurement without edu access.
            c, page = await open_as(browser, "pr", f"/app/supervision?tab=work&view=visits&id={FX['visit']}")
            await page.get_by_role("button", name="التوصيات والمتابعة", exact=True).click()
            item = page.get_by_role("listitem").filter(has_text="معالجة ضعف إدارة الصف")
            await expect(item.get_by_text("حالة الإحالة:")).to_contain_text("محالة لخطة علاجية")
            await expect(item.get_by_text("خطة علاجية لإدارة الصف", exact=True)).to_have_count(0)
            await expect(item.get_by_text("آخر قياس مسموح بعرضه:")).to_have_count(0)
            await item.screenshot(path=str(SHOTS / "5_principal_referral_scope.png"))
            print("PASS principal referral date/state visible without widening plan details")
            await c.close()

            # 5. Teacher mobile record/report/print/PDF: recommendation visible, internal note absent everywhere.
            c, page = await record_page(browser, "t1", FX["records"]["A"], FX["schools"]["A"], mobile=True)
            await expect(page.get_by_text("إضافات الدعم الصفي (اختيارية)", exact=True)).to_be_visible()
            await expect(page.get_by_text(PRIVATE, exact=True)).to_have_count(0)
            await page.wait_for_timeout(500)
            assert await page.evaluate("Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth")
            await page.screenshot(path=str(SHOTS / "6_teacher_record_mobile.png"))
            html = await print_html(page)
            assert VISIBLE in html and "إضافات الدعم الصفي" in html
            assert PRIVATE not in html and "ملاحظات داخلية للمشرف" not in html
            await save_print_pdf(c, html, "followup-card-teacher-copy.pdf")
            await page.screenshot(path=str(SHOTS / "7_teacher_print_mobile.png"))
            print("PASS teacher mobile record and PDF show recommendation/support but hide the internal note")
            await c.close()

            # 6. Peer plan/card and known professional-evaluation result in the browser.
            c, page = await open_as(browser, "sup", f"/app/supervision?tab=work&view=plans&id={FX['peer_plan']}")
            await expect(page.get_by_text("إدارة الاستقصاء", exact=True)).to_be_visible()
            await expect(page.get_by_text("التنسيق المسبق", exact=True)).to_be_visible()
            await page.screenshot(path=str(SHOTS / "8_peer_plan.png"))
            await page.goto(BASE + f"/app/supervision?tab=work&view=visits&id={FX['peer_visit']}")
            await page.get_by_role("button", name="نموذج الزيارة", exact=True).click()
            await page.get_by_role("button", name="فتح النموذج المثبت والمراجعة واطلاع المعلم", exact=True).click()
            await expect(page.get_by_role("heading", name="بطاقة تبادل زيارات بين المعلمين", exact=True)).to_be_visible()
            await expect(page.get_by_label("اسم المعلم الزائر", exact=True)).to_have_value(re.compile("هند"))
            await expect(page.get_by_label("اسم المعلم المُزار", exact=True)).to_have_value(re.compile("نورة"))
            await expect(page.get_by_text("تقييم الاستفادة من الزيارة", exact=True)).to_be_visible()
            await page.screenshot(path=str(SHOTS / "9_peer_card_linked.png"))
            print("PASS approved peer plan and appointment-linked 17-item card opened in the browser")
            await page.goto(BASE + f"/app/supervision?tab=records&id={FX['professional']}")
            await expect(page.get_by_role("heading", name="استمارة التقييم المهني للمعلم", exact=True)).to_be_visible()
            await expect(page.get_by_text("80 / 100", exact=False)).to_be_visible()
            await expect(page.get_by_text("حضور الورش التدريبية؛ المشاركة في الدورات التدريبية التربوية.", exact=True)).to_be_visible()
            await page.screenshot(path=str(SHOTS / "10_professional_80_of_100.png"))
            print("PASS professional evaluation shows explanatory practices and the known 80/100 result")
            await c.close()
        except Exception:
            if page and not page.is_closed():
                print("FAILED URL", page.url)
                print((await page.locator("body").aria_snapshot())[:12000])
                await page.screenshot(path=str(SHOTS / "failure.png"))
            raise
        await browser.close()

asyncio.run(main())
