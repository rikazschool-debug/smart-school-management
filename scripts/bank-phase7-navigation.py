"""Read-only central-bank navigation acceptance using bank-ui-fixture.ts setup/teardown."""
import asyncio
import json
import urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

D = Path('/tmp/browser/p7-navigation')
D.mkdir(parents=True, exist_ok=True)
F = json.loads(Path('/tmp/browser/bank/fixture.json').read_text())
env = dict(line.split('=', 1) for line in Path('/dev-server/.env').read_text().splitlines() if '=' in line)
env = {k: v.strip('"') for k, v in env.items()}
if env['VITE_SUPABASE_PROJECT_ID'] != 'czoaudsfbinpkwqsmhrd':
    raise RuntimeError('Only the approved test environment is allowed')
B = 'http://localhost:8080'
expect.set_options(timeout=20000)

def session(who):
    request = urllib.request.Request(env['VITE_SUPABASE_URL'] + '/auth/v1/token?grant_type=password',
        data=json.dumps({'email': F['users'][who]['email'], 'password': F['pw']}).encode(),
        headers={'apikey': env['VITE_SUPABASE_PUBLISHABLE_KEY'], 'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(request))

async def open_account(browser, who):
    context = await browser.new_context()
    page = await context.new_page()
    await page.goto(B, wait_until='domcontentloaded')
    await page.evaluate('([k,v])=>localStorage.setItem(k,v)',
        [f"sb-{env['VITE_SUPABASE_PROJECT_ID']}-auth-token", json.dumps(session(who))])
    return context, page

async def main():
    checks = []
    errors = []
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context, page = await open_account(browser, 'owner')
        page.on('pageerror', lambda error: errors.append(str(error)))
        try:
            await page.goto(B + '/app', wait_until='domcontentloaded')
            card = page.get_by_role('region', name='التكاملات وواجهات API', exact=True)
            shortcut = card.get_by_role('link', name='إدارة الربط البنكي', exact=True)
            await expect(shortcut).to_be_visible()
            await card.screenshot(path=str(D / '01-card-shortcut.png'))
            checks.append('dashboard shortcut visible without expanding card')
            await expect(shortcut).to_have_attribute('href', '/app/banking')
            await page.wait_for_load_state('networkidle')
            await shortcut.click()
            print('shortcut destination', page.url)
            await expect(page.get_by_test_id('bank-overview')).to_be_visible()
            nav = page.get_by_role('navigation', name='أقسام التكاملات وواجهات API')
            banking = nav.get_by_role('button', name='إدارة الربط البنكي', exact=True)
            await expect(banking).to_have_attribute('aria-current', 'page')
            await page.screenshot(path=str(D / '02-banking-main-tab-desktop.png'))
            checks.append('shortcut opens existing banking path with active main tab')
            await nav.get_by_role('button', name='نظرة عامة', exact=True).click()
            await expect(page).to_have_url(B + '/app/integrations?tab=overview')
            await expect(page.get_by_test_id('integrations-banking-entry')).to_have_count(0)
            checks.append('independent strip removed, overview unchanged')
            nav = page.get_by_role('navigation', name='أقسام التكاملات وواجهات API')
            await nav.get_by_role('button', name='إدارة الربط البنكي', exact=True).click()
            await expect(page.get_by_test_id('bank-overview')).to_be_visible()
            checks.append('main integrations tab opens canonical banking route')
            await page.goto(B + '/app/banking?tab=accounts', wait_until='domcontentloaded')
            await expect(page.get_by_test_id('bank-accounts')).to_be_visible()
            checks.append('existing banking accounts deep link preserved')
            await page.get_by_role('link', name='رجوع إلى التكاملات وواجهات API').click()
            await expect(page.get_by_role('navigation', name='أقسام التكاملات وواجهات API').get_by_role('button', name='إدارة الربط البنكي')).to_be_visible()
            checks.append('existing back link preserved')
            await page.goto(B + '/app/integrations?tab=banking', wait_until='domcontentloaded')
            await expect(page.get_by_test_id('bank-overview')).to_be_visible()
            checks.append('banking search alias renders existing overview')
            await page.set_viewport_size({'width': 390, 'height': 844})
            await page.goto(B + '/app/integrations', wait_until='domcontentloaded')
            nav = page.get_by_role('navigation', name='أقسام التكاملات وواجهات API')
            await nav.get_by_role('button', name='إدارة الربط البنكي').click()
            await expect(page.get_by_test_id('bank-overview')).to_be_visible()
            await expect(page.get_by_role('navigation', name='أقسام التكاملات وواجهات API').get_by_role('button', name='إدارة الربط البنكي')).to_have_attribute('aria-current', 'page')
            await page.screenshot(path=str(D / '03-banking-main-tab-mobile.png'))
            if await page.evaluate('document.documentElement.scrollWidth > innerWidth'):
                raise AssertionError('mobile page overflow')
            checks.append('mobile main-tab navigation and no horizontal page overflow')
            c2, staff = await open_account(browser, 'accountant')
            for path in ['/app/banking', '/app/integrations?tab=banking']:
                await staff.goto(B + path, wait_until='domcontentloaded')
                await expect(staff.get_by_test_id('bank-overview')).to_have_count(0)
                await expect(staff.get_by_text('لا تملك صلاحية').or_(staff.get_by_text('غير مصرح')).or_(staff.get_by_text('صلاحية')).first).to_be_visible()
                checks.append('non-owner central access refused: ' + path)
            await staff.screenshot(path=str(D / '04-staff-central-forbidden.png'))
            await staff.goto(B + '/app/bank-reconciliation?b=' + F['schools'][0], wait_until='domcontentloaded')
            await expect(staff.get_by_text('المطابقة البنكية', exact=True).first).to_be_visible()
            await expect(staff.get_by_role('navigation', name='أقسام التكاملات وواجهات API')).to_have_count(0)
            await staff.screenshot(path=str(D / '05-school-reconciliation-unchanged.png'))
            checks.append('school reconciliation remains independent at original path')
            if errors:
                raise AssertionError('page errors: ' + '; '.join(errors))
            checks.append('no runtime page errors')
            (D / 'results.json').write_text(json.dumps({'passed': len(checks), 'checks': checks, 'page_errors': errors}, indent=2))
            for check in checks:
                print('PASS', check)
            print('navigation', len(checks), '/', len(checks))
        except Exception:
            print('failure URL', page.url, 'page errors', errors)
            print((await page.locator('body').aria_snapshot())[:1500])
            await page.screenshot(path=str(D / 'failure.png'))
            raise
        finally:
            await browser.close()

asyncio.run(main())