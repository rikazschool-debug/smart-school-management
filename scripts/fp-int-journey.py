import asyncio, json, sys
from pathlib import Path
sys.path.insert(0, '/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright

F = json.load(open('/tmp/browser/fp-int/fixture.json'))
B = 'http://localhost:8080'
OUT = Path('/mnt/documents/fingerprint-service-2026-12-05')
OUT.mkdir(parents=True, exist_ok=True)
ok = bad = 0

def check(name, condition, evidence=''):
    global ok, bad
    ok, bad = (ok + 1, bad) if condition else (ok, bad + 1)
    print('PASS' if condition else 'FAIL', name, '' if condition else str(evidence)[:400])

async def login(browser, tag, vp={'width': 1280, 'height': 1800}):
    ctx = await browser.new_context(viewport=vp)
    pg = await ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    await sign_in(pg, B, F['creds'][tag], F['pw'], '/app')
    await pg.wait_for_timeout(2500)
    return ctx, pg, errors

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        ca, pa, ea = await login(browser, 'owner')

        # 1. the card is in the connected-services grid
        await pa.goto(B + '/app/integrations?tab=services')
        await pa.wait_for_timeout(4500)
        grid = await pa.inner_text('main')
        check('1 owner sees the fingerprint card in connected services', 'أجهزة البصمة' in grid and 'ربط أجهزة الحضور' in grid, grid[:600])
        await pa.screenshot(path=str(OUT / '1_card.png'))

        # 2. the card opens the panel: method + status + receiver address
        await pa.locator('section[aria-label="أجهزة البصمة"]').get_by_role('button', name='إدارة التكامل').click()
        await pa.wait_for_timeout(4000)
        panel = await pa.inner_text('main')
        check('2 panel shows the link method and both supported methods',
              'طريقة الربط' in panel and 'جسر ADMS' in panel and 'الدفع المباشر من الأجهزة' in panel, panel[:800])
        check('3 panel shows the link status and the receiver address',
              'حالة الربط' in panel and '/api/integrations/adms/v1/events' in panel, panel[:800])
        await pa.screenshot(path=str(OUT / '2_panel.png'))

        # 3. the direct-push method shows the devices of that method
        await pa.get_by_role('tab', name='الدفع المباشر من الأجهزة').click()
        await pa.wait_for_timeout(2500)
        legacy = await pa.inner_text('main')
        check('4 direct-push method shows its devices and address',
              'أجهزة الدفع المباشر' in legacy and '/api/public/hr/attendance' in legacy, legacy[:800])
        await pa.screenshot(path=str(OUT / '3_legacy.png'))

        # 4. HR attendance keeps records and links to the same panel
        await pa.goto(B + '/app/hr/attendance?tab=shifts')
        await pa.wait_for_timeout(5000)
        hr = await pa.inner_text('main')
        check('5 HR attendance no longer carries the link tools inline',
              'أجهزة جسر الحضور' not in hr and 'إدارة التكامل' in hr, hr[:900])
        await pa.get_by_role('button', name='إدارة التكامل').first.click()
        await pa.wait_for_timeout(4000)
        dlg = pa.get_by_role('dialog')
        dtxt = await dlg.inner_text()
        check('6 the HR link opens the same integration panel',
              'طريقة الربط' in dtxt and 'حالة الربط' in dtxt, dtxt[:600])
        await pa.screenshot(path=str(OUT / '4_hr_dialog.png'))
        await pa.keyboard.press('Escape')
        await ca.close()

        # 5. an unauthorized user cannot reach the panel at all
        cb, pb, eb = await login(browser, 'teacher')
        await pb.goto(B + '/app/integrations?tab=services&svc=fingerprint')
        await pb.wait_for_timeout(4000)
        tmain = await pb.inner_text('main')
        check('7 teacher cannot open the fingerprint panel',
              'حالة الربط' not in tmain and 'أجهزة البصمة' not in tmain, tmain[:600])
        await pb.screenshot(path=str(OUT / '5_teacher_refused.png'))
        await pb.goto(B + '/app/hr/attendance?tab=shifts')
        await pb.wait_for_timeout(4000)
        th = await pb.inner_text('main')
        check('8 teacher has no manage-integration entry in HR attendance', 'إدارة التكامل' not in th, th[:600])
        await cb.close()

        # 6. the same screen on a phone
        cc, pc, ec = await login(browser, 'owner', vp={'width': 390, 'height': 844})
        await pc.goto(B + '/app/integrations?tab=services')
        await pc.wait_for_timeout(4500)
        await pc.locator('section[aria-label="أجهزة البصمة"]').get_by_role('button', name='إدارة التكامل').click()
        await pc.wait_for_timeout(4000)
        pm = await pc.inner_text('main')
        check('9 the panel works on a phone', 'طريقة الربط' in pm and 'حالة الربط' in pm, pm[:600])
        await pc.screenshot(path=str(OUT / '6_phone_panel.png'))
        await cc.close()

        print('\nconsole errors:', len(ea) + len(eb) + len(ec), (ea + eb + ec)[:3])
        print(f'{ok} passed, {bad} failed')
        await browser.close()
        sys.exit(1 if bad else 0)

asyncio.run(main())
