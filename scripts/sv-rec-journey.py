# Recommendation journey in the browser: supervisor → teacher reply → close / link remedial plan → weekly report (needs sv-rec-e2e --browser).
import asyncio, json, sys
sys.path.insert(0, "/dev-server/scripts/lib")
from session_login import sign_in
from playwright.async_api import async_playwright, expect
expect.set_options(timeout=20_000)
FX = json.load(open("/tmp/browser/svrec/fixture.json")); U = FX["users"]; BASE = "http://localhost:8080"; OUT = "/tmp/browser/svrec/shots/"
VISIT = f"/app/supervision?tab=work&view=visits&id={FX['visit']}"
async def open_as(b, who, path, w=1280, h=1800):
    c = await b.new_context(viewport={"width": w, "height": h}, locale="ar"); p = await c.new_page()
    p.on("pageerror", lambda e: print("PAGEERROR", who, e))
    await sign_in(p, BASE, U[who], FX["pw"], path); return c, p
async def recs_tab(p):
    await p.get_by_role("button", name="التوصيات والمتابعة", exact=True).click()
async def add_rec(p, action, due, ev):
    await p.get_by_role("button", name="توصية جديدة").click()
    await p.get_by_label("إجراء التوصية").fill(action)
    sel = p.get_by_label("مسؤول التوصية"); await expect(sel.locator("option", has_text="نورة")).to_have_count(1)
    await sel.select_option(value=await sel.locator("option", has_text="نورة").get_attribute("value"))
    await p.get_by_label("موعد التوصية").fill(due); await p.get_by_label("دليل التوصية المتوقع").fill(ev)
    await p.get_by_role("button", name="حفظ التوصية").click()
    await expect(p.get_by_role("heading", name=action)).to_be_visible()
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True); p = None
        try:
            c, p = await open_as(b, "sup", VISIT); await recs_tab(p)
            await add_rec(p, "تنويع أسئلة التقويم", "2026-12-20", "نموذج أسئلة")
            await add_rec(p, "معالجة ضعف إدارة الصف", "2026-12-25", "خطة علاجية")
            await p.screenshot(path=OUT + "1_supervisor_recs.png"); print("1 ok: supervisor added two recommendations"); await c.close()

            c, p = await open_as(b, "t1", VISIT, 390, 844); await recs_tab(p)
            card = p.get_by_role("listitem").filter(has_text="تنويع أسئلة التقويم")
            await card.get_by_role("button", name="تقديم للتحقق").click()
            await p.get_by_label("تحديث التوصية والدليل").fill("أعددت نموذجًا متنوعًا للأسئلة")
            await p.get_by_role("button", name="حفظ تحديث التوصية").click()
            await expect(card.get_by_text("أعددت نموذجًا متنوعًا للأسئلة")).to_be_visible()
            await expect(p.get_by_role("button", name="ربط بخطة علاجية")).to_have_count(0)
            await expect(card.get_by_role("button", name="تحقق من الإكمال")).to_have_count(0)
            await p.screenshot(path=OUT + "2_teacher_reply_phone.png"); print("2 ok: teacher replied on phone, no close/link buttons"); await c.close()

            c, p = await open_as(b, "sup", VISIT); await recs_tab(p)
            card = p.get_by_role("listitem").filter(has_text="تنويع أسئلة التقويم")
            await expect(card.get_by_text("أعددت نموذجًا متنوعًا للأسئلة")).to_be_visible()
            await card.get_by_role("button", name="تحقق من الإكمال").click()
            await p.get_by_label("تحديث التوصية والدليل").fill("تحققت من النموذج")
            await p.get_by_role("button", name="حفظ تحديث التوصية").click()
            await expect(card.get_by_text("مكتملة").or_(card.get_by_text("تم التحقق"))).to_have_count(1)
            print("3 ok: supervisor closed the first recommendation")
            card2 = p.get_by_role("listitem").filter(has_text="معالجة ضعف إدارة الصف")
            await card2.get_by_role("button", name="ربط بخطة علاجية").click()
            await card2.get_by_label("الخطة العلاجية").select_option(label="خطة علاجية لإدارة الصف")
            await card2.get_by_label("سبب الربط").fill("تحتاج متابعة ضمن خطة علاجية")
            await card2.get_by_role("button", name="حفظ الربط").click()
            await expect(card2.get_by_text("محالة لخطة علاجية")).to_be_visible()
            await expect(card2.get_by_text("خطة علاجية لإدارة الصف")).to_be_visible()
            await p.screenshot(path=OUT + "3_closed_and_linked.png"); print("4 ok: second recommendation linked to the remedial plan")

            await p.goto(BASE + "/app/supervision?tab=work&view=weekly")
            tot = p.get_by_test_id("weekly-totals"); await expect(tot).to_contain_text("الزيارات: 1")
            await expect(tot).to_contain_text("مغلقة: 1"); await expect(tot).to_contain_text("محالة لخطة علاجية: 1")
            await expect(p.get_by_role("cell", name="خطة علاجية: خطة علاجية لإدارة الصف")).to_be_visible()
            await expect(p.get_by_role("cell", name="أعددت نموذجًا متنوعًا للأسئلة")).to_be_visible()
            await p.screenshot(path=OUT + "4_weekly_report.png"); print("5 ok: weekly report shows closure, reply and remedial link")
            async with p.expect_download() as d: await p.get_by_role("button", name="Excel").click()
            print("6 ok: weekly Excel downloaded", (await d.value).suggested_filename); await c.close()
        except Exception:
            if p: print("FAILED at", p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=OUT + "failure.png")
            raise
        await b.close()
asyncio.run(main())
