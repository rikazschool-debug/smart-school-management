import asyncio, json, sys
from pathlib import Path
sys.path.insert(0, '/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright, expect

BASE = 'http://localhost:8080'
F = json.loads(Path('/tmp/browser/internal-transfer/fixture.json').read_text())
OUT = Path('/tmp/browser/admissions-tabs')
OUT.mkdir(parents=True, exist_ok=True)

async def main():
    count = 0
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for role in ['pa', 'pb']:
            for device, viewport in [('desktop', {'width': 1280, 'height': 1800}), ('phone', {'width': 390, 'height': 844})]:
                ctx = await browser.new_context(viewport=viewport)
                page = await ctx.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                await sign_in(page, BASE, F['creds'][role], F['pw'], '/app/admissions')
                await page.get_by_role('tab', name='طلبات القبول الخارجية', exact=True).wait_for()
                await page.get_by_role('tab', name='طلبات القبول الداخلية', exact=True).click()
                direction = 'الطلبات الصادرة' if role == 'pa' else 'الطلبات الواردة'
                await page.get_by_role('tab', name=direction, exact=True).click()
                await page.get_by_role('row').filter(has_text='طالب النقل الرئيسي').wait_for()
                assert await page.get_by_role('heading', name='طلبات القبول', exact=True).count() == 1
                assert await page.get_by_role('tab', name=direction, exact=True).get_attribute('aria-selected') == 'true'
                await page.screenshot(path=str(OUT / f'{role}-{device}-internal.png'))
                await page.get_by_role('row').filter(has_text='طالب النقل الرئيسي').click()
                await page.get_by_text(F['S1'], exact=True).wait_for()
                await page.get_by_role('button', name='رجوع إلى الصادرة' if role == 'pa' else 'رجوع إلى الواردة').click()
                other = 'الطلبات الواردة' if role == 'pa' else 'الطلبات الصادرة'
                await page.get_by_role('tab', name=other, exact=True).click()
                await page.get_by_text('لا توجد طلبات نقل واردة' if role == 'pa' else 'لا توجد طلبات نقل صادرة', exact=True).wait_for()
                await page.get_by_role('tab', name='طلبات القبول الخارجية', exact=True).click()
                await expect(page.get_by_role('tab', name='طلبات القبول الخارجية', exact=True)).to_have_attribute('data-state', 'active')
                await page.screenshot(path=str(OUT / f'{role}-{device}-external.png'))
                await page.goto(BASE + '/app/admissions?tab=family_requests')
                await page.get_by_role('heading', name='طلبات ولي الأمر', exact=True).wait_for()
                await page.screenshot(path=str(OUT / f'{role}-{device}-family-title.png'))
                assert not errors, errors
                print('PASS', role, device, 'tabs, same record, direction scope, section heading')
                count += 1
                await ctx.close()
        await browser.close()
    print(f'RESULT {count}/4')

asyncio.run(main())