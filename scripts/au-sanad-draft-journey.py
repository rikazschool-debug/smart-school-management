# Sanad draft journey (needs scripts/au-d-browser-fixture.ts setup): the system manager describes an automation, Sanad
# prepares a draft that passes the engine check, the user saves it and it opens in the designer; it stays inactive.
import asyncio, json, sys, requests
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from playwright.async_api import async_playwright, expect
from session_login import sign_in
F = json.load(open("/tmp/browser/aud/fixture.json")); D = Path("/tmp/browser/sanad-draft"); B = "http://localhost:8080"
expect.set_options(timeout=30_000)
TEXT = "أريد كل يوم متابعة طلبات الصيانة المفتوحة المتأخرة أكثر من 3 أيام، وتذكير المعالج بها، ثم التصعيد لمسؤول الصيانة في المدرسة إذا تجاوز التأخر 7 أيام."
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        c = await b.new_context(locale="ar", viewport={"width": 1280, "height": 1800}); p = await c.new_page()
        p.on("pageerror", lambda e: print("PAGEERROR:", e))
        p.on("console", lambda m: m.type == "error" and print("CONSOLE ERROR:", m.text))
        try:
            await sign_in(p, B, F["owner"], F["pw"], "/app/automation?tab=templates")
            box = p.get_by_role("region", name="إنشاء مسودة بمساعدة سند")
            await expect(box.get_by_label("وصف الأتمتة المطلوبة")).to_be_visible(timeout=90_000)
            await box.get_by_label("وصف الأتمتة المطلوبة").fill(TEXT)
            await box.get_by_role("button", name="إعداد المسودة").click()
            print("check 1 ok: request sent to Sanad")
            ok = box.get_by_text("اجتازت فحص المحرك")
            await expect(ok.or_(box.get_by_text("رفضها المحرك")).or_(box.get_by_text("يحتاج سند إلى توضيح")).first).to_be_visible(timeout=120_000)
            await box.screenshot(path=str(D / "1_draft.png"))
            await expect(ok).to_be_visible(timeout=1000)
            print("check 2 ok: draft passed the engine check:", (await box.locator("[aria-live=polite]").last.inner_text())[:160].replace("\n", " | "))
            await box.get_by_role("button", name="حفظ كمسودة وفتحها في المصمم").click()
            await expect(p.get_by_role("button", name="تحقق ومحاكاة")).to_be_visible(timeout=30_000)
            await p.screenshot(path=str(D / "2_designer.png"))
            print("check 3 ok: saved draft opened in the designer:", p.url)
            await p.get_by_role("button", name="محاكاة", exact=True).click()
            await expect(p.get_by_role("heading", name="نتيجة المحاكاة")).to_be_visible(timeout=60_000)
            await p.locator("#au-sim-result").screenshot(path=str(D / "3_sim.png"))
            print("check 4 ok: simulated from the designer, nothing sent")
            import os, re
            rid = re.search(r"rule=([0-9a-f-]{36})", p.url).group(1)
            k = os.environ["SUPABASE_SERVICE_ROLE_KEY"]; h = {"apikey": k}
            if not k.startswith("sb_"): h["Authorization"] = "Bearer " + k
            row = requests.get(os.environ["SUPABASE_URL"] + f"/rest/v1/au_rules?id=eq.{rid}&select=active,org_id,approved_version", headers=h).json()[0]
            assert row["active"] is False and row["approved_version"] is None and row["org_id"] == F["org"], row
            print("check 5 ok: saved rule is an inactive, unapproved draft in the test group")
        except Exception:
            print("FAILED at", p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=str(D / "failure.png")); raise
        await b.close()
asyncio.run(main())
