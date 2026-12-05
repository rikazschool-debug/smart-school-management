# PD plan + resources browser journey, two schools, desktop + phone (needs: NODE_PATH=node_modules bun scripts/sv-pd-e2e.ts --keep; then --teardown).
import asyncio, json, sys, os, re
from playwright.async_api import async_playwright, expect
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'lib')); from session_login import sign_in
B = "http://localhost:8080"; F = json.load(open("/tmp/browser/svpd/fixture.json")); SH = "/tmp/browser/svpd/shots/"; ok = bad = 0
DESK = {"width": 1280, "height": 1800}; PHONE = {"width": 390, "height": 844}
def check(n, c, e=""):
    global ok, bad
    ok += bool(c); bad += (not c); print("PASS" if c else "FAIL", n, "" if c else str(e)[:300])
async def step(n, coro):
    try: await coro; check(n, True)
    except Exception as e: check(n, False, e)
async def login(br, who, vp=DESK):
    p = await (await br.new_context(viewport=vp)).new_page(); await sign_in(p, B, F[who], F["pw"])
    await p.wait_for_function("location.pathname.startsWith('/app')", timeout=30000); return p
PLAN = lambda i: f"/app/supervision?tab=pd&pd=devplans&id={i}"
RES = lambda i, rs="manage": f"/app/supervision?tab=resources&rs={rs}&id={i}"
async def main():
    async with async_playwright() as pw:
        br = await pw.chromium.launch(headless=True)
        if "--only-scope" not in sys.argv:
          await part12(br)
        await part3(br)
        await br.close()
    print(f"\n{ok} passed, {bad} failed")
async def part12(br):
        # 0. both areas exist
        o = await login(br, "owner"); await o.goto(B + "/app/supervision")
        await step("owner sees «المعلمون والتطوير» tab", expect(o.get_by_role("button", name="المعلمون والتطوير")).to_be_visible(timeout=30000))
        await step("owner sees «الموارد والتقارير» tab", expect(o.get_by_role("button", name="الموارد والتقارير")).to_be_visible())
        await o.get_by_role("button", name="المعلمون والتطوير").click(); await o.get_by_role("button", name="خطط التطوير", exact=True).click()
        await step("plans list shows the draft plan", expect(o.get_by_role("button", name="فتح الخطة").first).to_be_visible(timeout=30000))
        # 1. plan: owner submits, cannot approve
        await o.goto(B + PLAN(F["plan2"]))
        sub = o.get_by_role("button", name="إرسال للمراجعة")
        await step("owner opens draft plan by link", expect(sub).to_be_visible(timeout=30000))
        await sub.click(); await step("owner submitted plan", expect(o.get_by_text("أُرسلت الخطة للمراجعة")).to_be_visible(timeout=20000))
        await o.reload(); await expect(o.get_by_text("خطة تطوير فردية", exact=False).first).to_be_visible(timeout=30000)
        check("owner (creator) has no «اعتماد الخطة» button", await o.get_by_role("button", name="اعتماد الخطة").count() == 0)
        await o.screenshot(path=SH + "1a_owner_submitted_no_approve_desk.png", full_page=True)
        # principal approves
        p = await login(br, "pr"); await p.goto(B + PLAN(F["plan2"]))
        ap = p.get_by_role("button", name="اعتماد الخطة")
        await step("principal (school A) sees approve", expect(ap).to_be_visible(timeout=30000))
        await ap.click(); await p.get_by_role("button", name="تأكيد الاعتماد").click()
        await step("principal approved plan", expect(p.get_by_text("اعتُمدت الخطة")).to_be_visible(timeout=20000))
        await p.screenshot(path=SH + "1b_principal_approved_desk.png", full_page=True)
        # teacher opens, read-only, desktop + phone
        for vp, tag in [(DESK, "desk"), (PHONE, "phone")]:
            t = await login(br, "t1", vp); await t.goto(B + PLAN(F["plan2"]))
            await step(f"teacher A opens approved plan ({tag})", expect(t.get_by_text("تنويع التقويم الصفي").first).to_be_visible(timeout=30000))
            n = sum([await t.get_by_role("button", name=x).count() for x in ["اعتماد الخطة", "إرسال للمراجعة", "إعادة للاستكمال"]])
            check(f"teacher A plan is read-only ({tag})", n == 0, n)
            check(f"teacher A: no horizontal overflow ({tag})", await t.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
            await t.screenshot(path=SH + f"1c_teacher_readonly_{tag}.png", full_page=True); await t.context.close()
        # 2. resource: owner submits, cannot publish
        await o.goto(B + RES(F["res2"]))
        rs = o.get_by_role("button", name="إرسال للمراجعة")
        await step("owner opens resource draft by link", expect(rs).to_be_visible(timeout=30000))
        await rs.click(); await step("resource sent to review", expect(o.get_by_text("أُرسل للمراجعة").first).to_be_visible(timeout=20000))
        await o.reload(); await expect(o.get_by_text("نشرة التقويم الصفي").first).to_be_visible(timeout=30000)
        check("owner (writer) has no «نشر» button", await o.get_by_role("button", name="نشر", exact=True).count() == 0)
        await o.screenshot(path=SH + "2a_owner_res_submitted_no_publish_desk.png", full_page=True)
        await p.goto(B + RES(F["res2"])); pb = p.get_by_role("button", name="نشر", exact=True)
        await step("principal sees «نشر»", expect(pb).to_be_visible(timeout=30000)); await pb.click()
        await step("principal published resource", expect(p.get_by_text("نُشر المورد")).to_be_visible(timeout=20000))
        await p.screenshot(path=SH + "2b_principal_published_desk.png", full_page=True)
        for vp, tag in [(DESK, "desk"), (PHONE, "phone")]:
            t = await login(br, "t1", vp); await t.goto(B + "/app/supervision?tab=resources&rs=library")
            item = t.get_by_text("نشرة التقويم الصفي").first
            await step(f"teacher A sees bulletin in library ({tag})", expect(item).to_be_visible(timeout=30000))
            await item.click(); await step(f"library link opens the right resource ({tag})", expect(t.get_by_text("نشرة قصيرة عن إدارة وقت الحصة").first).to_be_visible(timeout=20000))
            check(f"teacher A cannot publish ({tag})", await t.get_by_role("button", name="نشر", exact=True).count() == 0)
            await t.screenshot(path=SH + f"2c_teacher_library_{tag}.png", full_page=True); await t.context.close()
async def part3(br):
        # 3. out-of-scope direct links
        for who, label in [("t2", "teacher school B"), ("pr2", "principal school B"), ("out", "other organisation")]:
            for vp, tag in [(DESK, "desk"), (PHONE, "phone")]:
                x = await login(br, who, vp); await x.goto(B + PLAN(F["plan2"]))
                await expect(x.get_by_text("الإشراف", exact=False).filter(visible=True).first).to_be_visible(timeout=30000)
                await x.wait_for_function("document.body.innerText.length > 50 && !document.querySelector('main .animate-pulse, .animate-pulse')", timeout=30000)
                hits = await x.get_by_text("تنويع التقويم الصفي").count()
                check(f"{label} cannot open plan by direct link ({tag})", hits == 0, hits)
                await x.goto(B + RES(F["res2"], "library")); await x.wait_for_function("document.body.innerText.length > 50 && !document.querySelector('main .animate-pulse, .animate-pulse')", timeout=30000)
                body = await x.locator("body").inner_text()
                check(f"{label} cannot open school-A resource by direct link ({tag})", "نشرة قصيرة عن إدارة وقت الحصة" not in body, body[:200])
                await x.screenshot(path=SH + f"3_{who}_direct_link_{tag}.png", full_page=True); await x.context.close()
asyncio.run(main())
