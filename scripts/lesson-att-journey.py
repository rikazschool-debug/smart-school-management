import asyncio, json, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect

DIR = Path(__file__).parent
F = json.loads((DIR / "sessions.json").read_text())
expect.set_options(timeout=15000)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for who in (["substitute"] if "--substitute" in sys.argv else ["teacher", "principal"]):
            context = await browser.new_context(viewport={"width": 1280, "height": 1800})
            page = await context.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            try:
                await page.goto("http://localhost:8080/auth", wait_until="domcontentloaded")
                await page.evaluate("([k,v])=>localStorage.setItem(k,v)", [F["key"], json.dumps(F["sessions"][who])])
                await page.goto("http://localhost:8080/app/attendance", wait_until="domcontentloaded")
                await expect(page.get_by_role("tab", name="رصد حضور اليوم", exact=True)).to_be_visible()
                await page.get_by_role("tab", name="رصد حضور اليوم", exact=True).click()
                if who in ["teacher", "substitute"]:
                    await expect(page.get_by_test_id("lesson")).to_have_count(1)
                    await page.get_by_test_id("lesson").get_by_role("button", name="عرض", exact=True).click()
                else:
                    await expect(page.get_by_role("button", name="التفاصيل", exact=True)).to_be_visible()
                    await page.get_by_role("button", name="التفاصيل", exact=True).click()
                await expect(page.get_by_test_id("mark")).to_have_count(3)
                group = page.get_by_role("radiogroup", name="حالة سعد الاختبار", exact=True)
                if who == "substitute":
                    await expect(group.get_by_role("radio", name="متأخر", exact=True)).to_be_checked()
                    print("PASS browser active substitute reads same assigned sheet")
                elif who == "teacher":
                    await expect(group.get_by_role("radio", name="متأخر", exact=True)).to_be_checked()
                    await group.get_by_role("radio", name="بعذر", exact=True).click()
                    await page.get_by_role("button", name="حفظ التعديل (بسبب)", exact=True).click()
                    dialog = page.get_by_role("alertdialog")
                    await expect(dialog).to_be_visible()
                    await dialog.get_by_role("textbox", name="سبب تعديل الحضور بعد الاعتماد", exact=True).fill("تصحيح تجريبي عبر الشاشة")
                    await dialog.get_by_role("button", name="حفظ التعديل", exact=True).click()
                    await expect(page.get_by_text("حُفظ التعديل وسُجّل", exact=True)).to_be_visible()
                    await expect(group.get_by_role("radio", name="بعذر", exact=True)).to_be_checked()
                    await page.reload(wait_until="domcontentloaded")
                    await expect(page.get_by_role("tab", name="رصد حضور اليوم", exact=True)).to_be_visible()
                    await page.get_by_role("tab", name="رصد حضور اليوم", exact=True).click()
                    await page.get_by_test_id("lesson").get_by_role("button", name="عرض", exact=True).click()
                    await expect(page.get_by_role("radiogroup", name="حالة سعد الاختبار", exact=True).get_by_role("radio", name="بعذر", exact=True)).to_be_checked()
                    print("PASS browser teacher saved reasoned correction and reloaded same sheet")
                else:
                    await expect(group.get_by_role("radio", name="بعذر", exact=True)).to_be_checked()
                    print("PASS browser principal sees same corrected sheet")
                await page.screenshot(path=str(DIR / (who + "-daily.png")))
                if errors:
                    raise AssertionError(errors)
            except Exception:
                print("ERRORS", errors)
                print(await page.locator("body").aria_snapshot())
                await page.screenshot(path=str(DIR / "failure.png"))
                raise
            finally:
                await context.close()
        await browser.close()

asyncio.run(main())
