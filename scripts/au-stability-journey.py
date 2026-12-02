# Acceptance scenario 10 (stability) from the real screens (needs scripts/au-d-browser-fixture.ts setup):
# the system manager turns the group emergency stop on with a reason, the overview shows the engine stopped,
# the audit log records the reason, resuming returns the engine to running, and the monitor shows real engine cycles.
# Load/interruption/recovery evidence for the same scenario: automation-load-g-e2e (1k/10k/50k) and automation-recovery-g-e2e.
import asyncio, json, sys
sys.path.insert(0, "/dev-server/scripts/lib")
from playwright.async_api import async_playwright, expect
from session_login import sign_in
F = json.load(open("/tmp/browser/aud/fixture.json")); B = "http://localhost:8080"; D = "/tmp/browser/au-s10"
REASON = "اختبار السيناريو العاشر"
ok = bad = 0
def check(n, c):
    global ok, bad
    print(("OK " if c else "FAIL ") + n); ok += c; bad += (not c)
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        p = await (await br.new_context(viewport={"width": 1280, "height": 1800}, locale="ar")).new_page()
        p.on("pageerror", lambda e: print("PAGEERROR:", e))
        try:
            await sign_in(p, B, F["owner"], F["pw"], "/app/automation?tab=settings")
            await expect(p.get_by_role("heading", name="الإيقاف الطارئ للمجموعة")).to_be_visible(timeout=40_000)
            await p.get_by_role("button", name="إيقاف طارئ", exact=True).click()
            await p.get_by_role("alertdialog").get_by_label("سبب الإيقاف الطارئ").fill(REASON)
            await p.get_by_role("alertdialog").get_by_role("button", name="إيقاف كل الأتمتة").click()
            await expect(p.get_by_text(f"مفعّل — لا تُنفَّذ أي قاعدة. السبب: {REASON}")).to_be_visible()
            check("emergency stop turned on from the settings screen with a reason", True); await p.screenshot(path=f"{D}/1-stop-on.png")
            await p.goto(f"{B}/app/automation?tab=overview")
            await expect(p.get_by_text("المحرك المركزي: الإيقاف الطارئ مفعّل للمجموعة")).to_be_visible(timeout=30_000)
            check("overview shows the engine stopped for the group", True); await p.screenshot(path=f"{D}/2-overview-stopped.png")
            await p.goto(f"{B}/app/automation?tab=audit")
            await expect(p.get_by_text(f"تشغيل — {REASON}")).to_be_visible(timeout=30_000)
            check("audit log records the stop and its reason", True); await p.screenshot(path=f"{D}/3-audit.png")
            await p.goto(f"{B}/app/automation?tab=settings")
            await p.get_by_role("button", name="استئناف الأتمتة").click()
            await p.get_by_role("alertdialog").get_by_role("button", name="استئناف", exact=True).click()
            await expect(p.get_by_text("غير مفعّل. التفعيل يوقف كل القواعد ف��رً��", exact=False)).to_be_visible()
            check("resume from the settings screen", True)
            await p.goto(f"{B}/app/automation?tab=overview")
            await expect(p.get_by_text("المحرك المركزي: يعمل")).to_be_visible(timeout=30_000)
            await expect(p.get_by_text("· آخر دورة", exact=False)).to_be_visible()
            check("overview shows the engine running again with its last cycle", True); await p.screenshot(path=f"{D}/4-overview-running.png")
            await p.goto(f"{B}/app/automation?tab=audit")
            await expect(p.get_by_text("إلغاء", exact=True).first).to_be_visible(timeout=30_000)
            check("audit log records the resume", True)
        except Exception:
            print(await p.locator("body").aria_snapshot()); await p.screenshot(path=f"{D}/failure.png"); raise
        await br.close()
    print(f"{ok} passed, {bad} failed"); sys.exit(1 if bad else 0)
asyncio.run(main())
