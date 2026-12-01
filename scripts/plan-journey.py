# Remedial plan wizard with synthetic rpx- accounts (needs: NODE_PATH=node_modules bun scripts/plan-e2e.ts --keep; then --teardown).
import asyncio, json, sys, os
from playwright.async_api import async_playwright, expect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib')); from session_login import sign_in
B = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8080"; F = json.load(open("/tmp/browser/plan/fixture.json")); SH = "/tmp/browser/plan/shots/"
os.makedirs(SH, exist_ok=True); ok = bad = 0
def check(n, c, e=""):
    global ok, bad
    ok += bool(c); bad += (not c); print("PASS" if c else "FAIL", n, "" if c else str(e)[:400])
async def nxt(o):
    b = o.get_by_role("button", name="التالي"); await b.evaluate("e => e.scrollIntoView({block: 'center'})"); await o.screenshot(path=SH+'nxt.png'); await b.click()
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch(headless=True)
        for phone in (False, True):
            tag = "phone" if phone else "desktop"
            ctx = await br.new_context(viewport={"width": 390, "height": 844} if phone else {"width": 1280, "height": 1800}); o = await ctx.new_page(); errs = []; o.on("pageerror", lambda e: errs.append(str(e)))
            await sign_in(o, B, F["users"]["t1"], F["pw"]); await o.wait_for_function("location.pathname.startsWith('/app')", timeout=30000)
            await o.goto(B + "/app/remedial-plans"); btn = o.get_by_role("button", name="إنشاء خطة")
            await btn.wait_for(timeout=40000); check(f"[{tag}] «إنشاء خطة» replaces «إضافة سجل»", await o.get_by_text("إضافة سجل").count() == 0)
            await btn.click(); stu = o.get_by_role("list", name="الطلاب").get_by_role("button").first
            await stu.wait_for(timeout=30000); txt = await o.get_by_role("list", name="الطلاب").inner_text()
            check(f"[{tag}] student cards show grade, section and C-Smart", "ثاني" in txt and "شعبة أ" in txt and "C-Smart" in txt, txt)
            await o.get_by_label("بحث عن طالب").fill(f"CS{F['run']}1"); await expect(o.get_by_role("list", name="الطلاب").get_by_role("button")).to_have_count(1, timeout=20000)
            await o.get_by_role("list", name="الطلاب").get_by_role("button").first.click()
            await o.locator("#plan-course").wait_for(timeout=20000); await o.locator("#plan-course").select_option(index=1)
            await o.screenshot(path=SH + f"step1_{tag}.png")
            await nxt(o); await o.locator("#plan-skill").fill("جمع الكسور"); await o.locator("#plan-skill").press("Enter")
            await o.locator("#plan-need").fill("يخطئ في توحيد المقامات"); await o.get_by_label("اختبار تشخيصي").check(); await o.get_by_label("عدد الإجابات الصحيحة من إجمالي").check()
            await o.get_by_label("الإجابات الصحيحة", exact=True).fill("1"); await o.get_by_label("إجمالي الأسئلة").fill("5"); await o.screenshot(path=SH + f"step2_{tag}.png")
            # leaving with unsaved changes asks first
            links = o.locator("aside a[href^='/app']")
            print("links", await links.count(), await links.first.get_attribute("href") if await links.count() else None)
            if not phone: await links.first.click()
            if not phone:
                dlg = o.get_by_role("alertdialog"); await o.screenshot(path=SH+"leave.png"); await dlg.wait_for(timeout=10000); check("[desktop] unsaved-changes warning before leaving", "غير محفوظة" in await dlg.inner_text()); await dlg.get_by_role("button", name="إلغاء").click()
                await expect(o.locator("#plan-need")).to_be_visible()
            await o.get_by_role("button", name="حفظ كمسودة").click(); await o.get_by_text("حُفظت المسودة").first.wait_for(timeout=20000); check(f"[{tag}] draft saved mid-way", True)
            await nxt(o); await o.get_by_role("button", name="إضافة هدف").click()
            await o.get_by_label("نص الهدف 1").fill("يجمع الطالب كسرين مختلفي المقام"); await o.locator("#g0-target").fill("4 من 5"); await o.locator("#g0-mastery").fill("4 من 5 مرتين")
            await o.locator("#g0-activity").fill("تدريب موجه"); await o.locator("#g0-verify").fill("اختبار قصير"); await o.screenshot(path=SH + f"step3_{tag}.png")
            await nxt(o); await nxt(o)
            x = await o.locator("body").inner_text(); check(f"[{tag}] review shows complete plan", "جاهزة للتنفيذ" in x and "1 صحيحة من 5" in x, x[:500]); await o.screenshot(path=SH + f"step5_{tag}.png")
            b = o.get_by_role("button", name="حفظ وجعلها جاهزة للتنفيذ"); await b.evaluate("e => e.scrollIntoView({block: 'center'})"); await b.click(); await o.get_by_role("button", name="بدء التنفيذ").wait_for(timeout=30000)
            d = await o.get_by_role("dialog").inner_text(); check(f"[{tag}] detail shows diagnosis + goal details + status", "جمع الكسور" in d and "الإتقان: 4 من 5 مرتين" in d and "جاهزة للتنفيذ" in d, d[:500]); await o.screenshot(path=SH + f"detail_{tag}.png")
            if not phone:
                dlg = o.get_by_role("dialog"); await dlg.get_by_role("button", name="بدء التنفيذ").click(); await dlg.get_by_role("button", name="إرسال للمراجعة").wait_for(timeout=20000)
                await dlg.get_by_role("tab", name="القياس").click(); await o.locator("#ms-phase").select_option("pre"); await o.locator("#ms-tool").fill("اختبار قصير"); await o.locator("#ms-score").fill("1"); await o.locator("#ms-total").fill("5")
                await dlg.get_by_role("button", name="تسجيل القياس").click(); await dlg.get_by_text("قياس و��حد فقط").wait_for(timeout=20000)
                await o.locator("#ms-phase").select_option("post"); await o.locator("#ms-score").fill("4"); await dlg.get_by_role("button", name="تسجيل القياس").click()
                await dlg.get_by_text("+3 من 5 (+60 نقطة مئوية)").wait_for(timeout=20000); check("[desktop] pre/post change shown on the same tool", True); await o.screenshot(path=SH + "measures.png")
                await dlg.get_by_role("tab", name="الجلسات والمتابعة").click(); await o.locator("#ses-act").fill("تدريب موجه على 5 مسائل"); await o.locator("#ses-ach").fill("حل 3 مسائل"); await dlg.get_by_role("button", name="تسجيل الجلسة").click()
                await dlg.get_by_text("ما أُنجز: حل 3 مسا��ل").wait_for(timeout=20000); check("[desktop] quick session logged", True)
                await dlg.get_by_role("tab", name="الأهداف والأنشطة").click(); g = dlg.get_by_role("region", name="الهدف 1")
                await g.get_by_role("button", name="تأكيد").first.click(); await g.get_by_role("button", name="تراجع").wait_for(timeout=20000)
                await g.get_by_role("button", name="تراجع").click(); a = o.get_by_role("alertdialog"); await a.get_by_role("textbox").fill("لم تكتمل الأنشطة"); await a.get_by_role("button", name="تسجيل التراجع").click()
                await g.get_by_text("لم تكتمل الأنشطة").wait_for(timeout=20000); check("[desktop] documented undo shows who and why", True); await o.screenshot(path=SH + "goals.png")
                await dlg.get_by_role("tab", name="سجل الإجراءات").click(); lg = await dlg.inner_text(); check("[desktop] action log lists session, measure and undo", "تسجيل جلسة متابعة" in lg and "تسجيل قياس" in lg and "تراجع موثّق" in lg, lg[-600:])
                await dlg.get_by_role("tab", name="الأدلة").click(); await o.locator("#ev-title").fill("ورقة الاختبار القصير")
                await o.get_by_label("اختيار صور أو PDF").set_input_files(["/tmp/browser/plan/page-a.png", "/tmp/browser/plan/page-b.png"])
                await dlg.get_by_role("button", name="تدوير الصفحة 1").click(); await dlg.get_by_role("button", name="تأخير الصفحة 1").click()
                order = await dlg.get_by_role("list", name="صفحات الدليل").inner_text(); check("[desktop] pages reorder before upload", order.index("page-b") < order.index("page-a"), order)
                await o.screenshot(path=SH + "evidence_pages.png"); await dlg.get_by_role("button", name="حفظ الدليل").click()
                await dlg.get_by_role("button", name="صفحة 2", exact=True).wait_for(timeout=30000); check("[desktop] evidence saved with 2 pages", True)
                async with ctx.expect_event("request", lambda q: "/object/sign/" in q.url and "token=" in q.url) as rq: await dlg.get_by_role("button", name="صفحة 1", exact=True).click()
                check("[desktop] page opens via short-lived signed link", "token=" in (await rq.value).url)
                await o.screenshot(path=SH + "evidence.png")
            check(f"[{tag}] no page errors", not errs, errs)
            await ctx.close()
        await br.close()
    print(f"\n{ok} passed, {bad} failed")
async def safe():
    try: await main()
    except Exception as e: print("Error", str(e)[:1500])
asyncio.run(safe())
