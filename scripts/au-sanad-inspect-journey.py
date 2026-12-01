# Sanad rule inspection journey (needs scripts/au-d-browser-fixture.ts setup): the system manager picks a saved draft
# rule and asks Sanad to explain it, analyse a simulation and summarise runs. Nothing is saved, activated or sent.
import asyncio, json, sys
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from playwright.async_api import async_playwright, expect
from session_login import sign_in
F = json.load(open("/tmp/browser/aud/fixture.json")); D = Path("/tmp/browser/sanad-inspect"); B = "http://localhost:8080"
D.mkdir(parents=True, exist_ok=True); expect.set_options(timeout=30_000)
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        c = await b.new_context(locale="ar", viewport={"width": 1280, "height": 1800}); p = await c.new_page()
        p.on("pageerror", lambda e: print("PAGEERROR:", e))
        p.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        try:
            await sign_in(p, B, F["owner"], F["pw"], "/app/automation?tab=templates")
            box = p.get_by_role("region", name="سند: مراجعة قاعدة موجودة")
            pick = box.get_by_label("القاعدة التي يراجعها سند")
            await expect(pick.locator("option", has_text="صيانة قبل تجديد الشهادات")).to_have_count(1)
            await pick.select_option(F["rule"]); print("check 1 ok: saved rule listed and selected")
            await box.get_by_role("button", name="شرح القاعدة").click()
            await expect(box.get_by_text("المصدر:")).to_be_visible()
            await expect(box.get_by_text("غير مفعّلة", exact=False)).to_be_visible()
            steps = await box.locator("ol li").count(); print("check 2 ok: explanation shown, inactive, steps:", steps)
            await box.screenshot(path=str(D / "1_explain.png"))
            await box.get_by_role("button", name="تحليل المحاكاة").click()
            await expect(box.get_by_text("المطابقة:").or_(box.get_by_text("رفض المحرك المحاكاة"))).to_be_visible()
            print("check 3 ok: simulation analysed:", (await box.locator("[aria-live=polite]").last.inner_text())[:200].replace("\n", " | "))
            await box.screenshot(path=str(D / "2_simulate.png"))
            await box.get_by_role("button", name="تلخيص التنفيذ").click()
            await expect(box.get_by_text("عملية من مجموع")).to_be_visible()
            print("check 4 ok: runs summarised:", (await box.locator("[aria-live=polite]").last.inner_text())[:200].replace("\n", " | "))
            await box.screenshot(path=str(D / "3_runs.png"))
            await p.goto(B + "/app/automation?tab=rules")
            await expect(p.get_by_text("صيانة قبل تجديد الشهادا��").first).to_be_visible()
            print("check 5 ok: rule still listed after inspection")
        except Exception:
            print("FAILED at", p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=str(D / "failure.png")); raise
        await b.close()
asyncio.run(main())
