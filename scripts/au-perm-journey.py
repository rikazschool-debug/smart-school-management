# Acceptance scenario 9 (permissions and isolation) from the real screens (needs scripts/au-d-browser-fixture.ts setup):
# a principal without an automation grant is refused the automation center but opens the report shared with them;
# the system manager of another group cannot open the first group's rule or report by link; the rules screen fits a phone.
import asyncio, json, sys
sys.path.insert(0, "/dev-server/scripts/lib")
from playwright.async_api import async_playwright, expect
from session_login import sign_in
F = json.load(open("/tmp/browser/aud/fixture.json")); B = "http://localhost:8080"; D = "/tmp/browser/au-perm"
ok = bad = 0
def check(n, c):
    global ok, bad
    print(("OK " if c else "FAIL ") + n); ok += c; bad += (not c)
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch()
        async def page(w=1280, h=1800):
            return await (await br.new_context(viewport={"width": w, "height": h}, locale="ar")).new_page()
        p = await page()
        await sign_in(p, B, F["pr"], F["pw"], "/app/automation")
        await expect(p.get_by_text("ليست لديك صلاحية لهذه ��لص��حة في السياق الحالي.")).to_be_visible(timeout=30_000)
        check("principal without a grant is refused the automation center", True); await p.screenshot(path=f"{D}/1-principal-denied.png")
        await p.goto(f"{B}/app/auto-reports/{F['report']}")
        await expect(p.get_by_text("تقرير الحضور الأسبوعي").first).to_be_visible(timeout=30_000)
        check("principal opens the report shared with them", True); await p.screenshot(path=f"{D}/2-principal-report.png")
        q = await page()
        await sign_in(q, B, F["outsider"], F["pw"], f"/app/automation?tab=designer&rule={F['rule']}")
        await expect(q.get_by_role("button", name="تحقق ومحاكاة").or_(q.get_by_text("ليست لديك صلاحية لهذه الصفحة في السياق الحالي.")).or_(q.get_by_role("alert")).first).to_be_visible(timeout=30_000)
        await expect(q.get_by_text("صيانة قبل تجديد الشهادات")).to_have_count(0)
        await expect(q.get_by_text("ليست لديك صلاحية لهذا الإجراء.").or_(q.get_by_text("ليست لديك صلاحية لهذه الصفحة في السياق الحالي.")).first).to_be_visible(timeout=15_000)
        check("another group's manager cannot open the first group's rule by link", True); await q.screenshot(path=f"{D}/3-outsider-rule.png")
        await q.goto(f"{B}/app/auto-reports/{F['report']}")
        await expect(q.get_by_role("link", name="الشاشة الرئيسية").or_(q.get_by_role("button", name="الشاشة الرئيسية")).first).to_be_visible(timeout=30_000)
        await expect(q.get_by_text("فحص طفايات").or_(q.get_by_text("حاضر", exact=True))).to_have_count(0)
        check("another group's manager cannot read the first group's report", await q.get_by_text("بانتظار المراجعة").count() == 0); await q.screenshot(path=f"{D}/4-outsider-report.png")
        m = await page(390, 844)
        await sign_in(m, B, F["owner"], F["pw"], "/app/automation?tab=rules")
        await expect(m.get_by_text("صيانة قبل تجديد الشهادات").first).to_be_visible(timeout=30_000)
        over = await m.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"rules screen fits a phone (overflow {over}px)", over <= 1); await m.screenshot(path=f"{D}/5-owner-phone.png", full_page=True)
        await br.close()
try: asyncio.run(main())
except Exception as e:
    bad += 1; print("FAIL", str(e)[:600])
print(f"\n{ok} passed, {bad} failed")
