# Acceptance scenarios 1-6 + 8 from the real UI (needs scripts/au-d-browser-fixture.ts setup): for each scenario the
# system manager opens the matching ready-made template, customises it, creates a draft, the designer opens, the
# draft is edited (renamed) and saved in the designer, then "تحقق ومحاكاة" runs and the engine's simulation is shown.
# Scenario 8 (Sanad) edits and re-simulates a Sanad-made draft. Nothing is approved, activated or sent.
import asyncio, json, sys, os, re, requests
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts/lib")
from playwright.async_api import async_playwright, expect
from session_login import sign_in
F = json.load(open("/tmp/browser/aud/fixture.json")); D = Path("/tmp/browser/au-accept"); B = "http://localhost:8080"
expect.set_options(timeout=30_000)
ONLY = os.environ.get("ONLY")
SC = [("1-المالية", "مطالبة أولياء الأمور بالمتأخرات"), ("2-الوثائق", "متابعة انتهاء وثائق وتراخيص المدارس"),
      ("3-التقارير", "تقرير الحضور الأسبوعي"), ("4أ-صيانة المباني", "متابعة طلبات الصيانة المتأخرة"),
      ("4ب-الحافلات", "متابعة رخص وفحص الحافلات وموعد صيانتها"), ("5-الموارد البشرية", "طلب خطاب تجديد عقد"),
      ("6-تشغيلية بلا رسائل", "تقرير تشغيلي بطلبات الصيانة المف��وح��")]
K = os.environ["SUPABASE_SERVICE_ROLE_KEY"]; H = {"apikey": K}
if not K.startswith("sb_"): H["Authorization"] = "Bearer " + K
def rule(rid): return requests.get(os.environ["SUPABASE_URL"] + f"/rest/v1/au_rules?id=eq.{rid}&select=name,active,approved_version,stage", headers=H).json()[0]
results = []
async def designer_cycle(p, tag):
    await expect(p.get_by_role("button", name="تحقق ومحاكاة")).to_be_visible(timeout=30_000)
    rid = re.search(r"rule=([0-9a-f-]{36})", p.url).group(1)
    name = p.get_by_label("اسم القاعدة") if await p.get_by_label("اسم القاعدة").count() else None
    if name is None:
        await p.get_by_text("البداية", exact=True).first.click()
        name = p.get_by_label("اسم القاعدة")
    await name.fill(f"قبول {tag}")
    await p.get_by_role("button", name="حفظ المسودة").click()
    for _ in range(40):
        if rule(rid)["name"] == f"قبول {tag}": break
        await asyncio.sleep(0.5)
    assert rule(rid)["name"] == f"قبول {tag}", "designer edit was not saved"
    await expect(p.get_by_role("button", name="تحقق ومحاكاة")).to_be_enabled(timeout=20_000)
    await p.get_by_role("button", name="تحقق ومحاكاة").click()
    await expect(p.get_by_role("heading", name="نتيجة المحاكاة").or_(p.get_by_text("لا يمكن المحاكاة")).first).to_be_visible(timeout=60_000)
    ok = await p.get_by_role("heading", name="نتيجة المحاكاة").count() > 0 and await p.get_by_text("لا يمكن المحاكاة").count() == 0
    r = rule(rid); return rid, ok, r
async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(headless=True)
        c = await b.new_context(locale="ar", viewport={"width": 1280, "height": 1800}); p = await c.new_page()
        p.on("pageerror", lambda e: print("PAGEERROR:", e))
        try:
            await sign_in(p, B, F["owner"], F["pw"], "/app/automation?tab=templates")
            for tag, tname in SC:
                if ONLY and not tag.startswith(ONLY): continue
                await p.goto(B + "/app/automation?tab=templates")
                card = p.locator("article").filter(has=p.get_by_role("heading", name=tname, exact=True))
                await expect(card).to_be_visible(timeout=90_000)
                await card.get_by_role("button", name="معاينة").click()
                det = p.get_by_role("region", name=f"تفاصيل {tname}")
                use = det.get_by_role("button", name="استخدام القالب وإنشاء مسودة")
                await expect(use).to_be_visible()
                prob = det.locator("p.bg-warning\\/10")
                if not await use.is_enabled():
                    msg = await prob.inner_text() if await prob.count() else "disabled"
                    results.append((tag, "غير مكتمل", msg)); print("SKIP", tag, msg); continue
                await use.click()
                try:
                    rid, ok, r = await designer_cycle(p, tag)
                except Exception as e:
                    await p.screenshot(path=str(D / f"{tag}-fail.png")); results.append((tag, "فشل", str(e)[:200])); print("FAIL", tag, str(e)[:200]); continue
                await p.screenshot(path=str(D / f"{tag}.png"))
                good = ok and r["active"] is False and r["approved_version"] is None
                results.append((tag, "نجح" if good else "فشل", r)); print("OK" if good else "FAIL", tag, r)
            if ONLY: return
            # scenario 8: Sanad draft -> save -> designer -> edit -> simulate
            await p.goto(B + "/app/automation?tab=templates")
            box = p.get_by_role("region", name="إنشاء مسودة بمساعدة سند")
            await expect(box.get_by_label("وصف الأتمتة المطلوبة")).to_be_visible(timeout=90_000)
            await box.get_by_label("وصف الأتمتة المطلوبة").fill("أريد كل يوم متابعة طلبات الصيانة المفتوحة المتأخرة أكثر من 3 أيام وتذكير المعالج بها.")
            await box.get_by_role("button", name="إعداد المسودة").click()
            await expect(box.get_by_text("اجتازت فحص المحرك")).to_be_visible(timeout=120_000)
            await box.get_by_role("button", name="حفظ كمسودة وفتحها في المصمم").click()
            rid, ok, r = await designer_cycle(p, "8-سند")
            await p.screenshot(path=str(D / "8-سند.png"))
            good = ok and r["active"] is False; results.append(("8-سند", "نجح" if good else "فشل", r)); print("OK" if good else "FAIL", "8-سند", r)
        except Exception:
            print("FAILED at", p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=str(D / "failure.png")); raise
        finally:
            json.dump(results, open(D / "results.json", "w"), ensure_ascii=False, indent=1)
        await b.close()
asyncio.run(main())
