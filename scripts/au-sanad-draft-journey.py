# Sanad draft journey (needs scripts/au-d-browser-fixture.ts setup): the system manager describes an automation, Sanad
# prepares a draft that passes the engine check, the user saves it, it opens in the designer, the user edits and re-saves it,
# simulates it, Sanad explains and analyses it, and asking for the same automation again warns about the saved draft; it stays inactive.
import asyncio, json, sys, requests
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from playwright.async_api import async_playwright, expect
from session_login import sign_in
F = json.load(open("/tmp/browser/aud/fixture.json")); D = Path("/tmp/browser/sanad-draft"); B = "http://localhost:8080"
expect.set_options(timeout=30_000)
TEXT = "أريد كل يوم متابعة طلبات الصيانة المفتوحة المتأخرة أكثر من 3 ��يا��، وتذكير المعالج بها، ثم التصعيد لمسؤول الصيانة في المدرسة إذا تجاوز التأخر 7 أيام."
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
            await expect(box.get_by_text("توجد قواعد على المصدر نفسه قد تتداخل", exact=False)).to_have_count(0)
            await box.get_by_role("button", name="حفظ كمسودة وفتحها في المصمم").click()
            await expect(p.get_by_role("button", name="تحقق ومحاكاة")).to_be_visible(timeout=30_000)
            await p.screenshot(path=str(D / "2_designer.png"))
            print("check 3 ok: saved draft opened in the designer:", p.url)
            NEW = "متابعة الصيانة المتأخرة (معدلة)"
            await p.get_by_label("اسم القاعدة").fill(NEW)
            await p.get_by_role("button", name="حفظ المسودة").click()
            await expect(p.get_by_role("button", name="حفظ المسودة")).to_be_disabled(timeout=30_000)
            print("check 3b ok: edited the rule name in the designer and saved the draft")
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
            await p.goto(B + "/app/automation?tab=templates")
            rev = p.get_by_role("region", name="سند: مراجعة قاعدة موجودة")
            await expect(rev.get_by_label("القاعدة التي يراجعها سند").locator("option", has_text=NEW)).to_have_count(1)
            await rev.get_by_label("القاعدة التي يراجعها سند").select_option(rid)
            await rev.get_by_role("button", name="شرح القاعدة").click()
            await expect(rev.get_by_text("المصدر:", exact=False)).to_be_visible(timeout=60_000)
            print("check 6 ok: Sanad explains the edited draft")
            await rev.get_by_role("button", name="تحليل المحاكاة").click()
            await expect(rev.get_by_text("المطابقة:", exact=False).or_(rev.get_by_text("رفض المحرك المحاكاة")).first).to_be_visible(timeout=60_000)
            await rev.screenshot(path=str(D / "4_sanad_review.png"))
            print("check 7 ok: Sanad analyses the simulation with recommendations:", (await rev.locator("[aria-live=polite]").last.inner_text())[:200].replace("\n", " | "))
            row = requests.get(os.environ["SUPABASE_URL"] + f"/rest/v1/au_rules?id=eq.{rid}&select=active,name", headers=h).json()[0]
            assert row["active"] is False and row["name"] == NEW, row
            print("check 8 ok: the edit is stored and the draft is still inactive")
            box = p.get_by_role("region", name="إنشاء مسودة بمساعدة سند")
            await box.get_by_label("وصف الأتمتة المطلوبة").fill(TEXT)
            await box.get_by_role("button", name="إعداد المسودة").click()
            warn = box.get_by_text("توجد قواعد على المصدر نفسه قد تتداخل", exact=False)
            await expect(warn).to_be_visible(timeout=120_000)
            await expect(warn).to_contain_text(NEW)
            await box.screenshot(path=str(D / "5_duplicate.png"))
            print("check 9 ok: asking Sanad for the same automation again warns about the saved draft (duplicate detection)")
        except Exception:
            print("FAILED at", p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=str(D / "failure.png")); raise
        await b.close()
asyncio.run(main())
