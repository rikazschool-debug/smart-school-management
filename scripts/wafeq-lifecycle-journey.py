import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

D = Path('/tmp/browser/wafeq-lifecycle')
F = json.loads((D / 'fixture.json').read_text())
expect.set_options(timeout=20000)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width': 1280, 'height': 1800}, locale='ar', storage_state={'cookies': [], 'origins': [{'origin': 'http://localhost:8080', 'localStorage': [{'name': 'sb-czoaudsfbinpkwqsmhrd-auth-token', 'value': json.dumps(F['ownerSession'])}]}]})
        page = await context.new_page()
        errors, external, checks, bad_responses = [], [], [], []
        page.on('response', lambda r: bad_responses.append(f'{r.status} {r.url}') if r.status >= 400 else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        async def block(route):
            external.append(route.request.url)
            await route.abort()
        await context.route('https://api.wafeq.com/**', block)
        await context.route('https://app.wafeq.com/**', block)
        def done(name):
            checks.append(name)
            print('PASS', name, flush=True)
        async def open_sections():
            # Wafeq sections are collapsed by design; open them through their visible summaries.
            await expect(page.locator('details > summary').filter(visible=True).first).to_be_visible()
            summaries = page.locator('details:not([open]) > summary').filter(visible=True)
            while await summaries.count():
                await summaries.first.click()
        async def confirm():
            dialog = page.get_by_role('alertdialog')
            await expect(dialog).to_be_visible()
            await dialog.get_by_role('button', name='تأكيد', exact=True).click()
            await expect(dialog).to_be_hidden()
            await open_sections()
        async def select_connection(cid):
            await page.get_by_role('combobox', name='الاتصال', exact=True).select_option(cid)
            await expect(page.get_by_role('combobox', name='الاتصال', exact=True)).to_have_value(cid)
            await open_sections()
        async def create_oauth(name, client, secret):
            await page.get_by_role('button', name='إضافة اتصال', exact=True).click()
            await expect(page.get_by_role('combobox', name='الاتصال', exact=True)).to_have_value('')
            await expect(page.locator('details > summary').filter(has_text='إنشاء اتصال')).to_be_attached()
            await open_sections()
            await expect(page.get_by_label('اسم الاتصال', exact=True)).to_be_editable()
            await page.get_by_label('اسم الاتصال', exact=True).fill(name)
            await page.get_by_role('combobox', name='المصادقة', exact=True).select_option('oauth')
            await page.get_by_label('معرف تطبيق OAuth', exact=True).fill(client)
            await page.get_by_label('سر تطبيق OAuth', exact=True).fill(secret)
            await expect(page.get_by_label('رابط إعادة التوجيه OAuth – Redirect URI', exact=True)).to_have_attribute('readonly', '')
            await page.get_by_role('button', name='حفظ التغييرات', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='حُفظت إعدادات الاتصال')).to_be_visible()
            await expect(page.get_by_role('combobox', name='الاتصال', exact=True)).not_to_have_value('')
            await expect(page.locator('details > summary').filter(has_text='تعديل الاتصال')).to_be_attached()
            await open_sections()
        try:
            await page.goto(f"http://localhost:8080/app/integrations?tab=services&svc=wafeq&wf_tab=connection&wf_connection={F['connections']['keepId']}", wait_until='domcontentloaded')
            await expect(page.get_by_role('heading', name='الربط مع وافق', exact=True)).to_be_visible()
            await open_sections()
            await expect(page.get_by_role('button', name='إضافة اتصال', exact=True)).to_be_visible()
            done('owner opens current five-tab connection settings')

            await create_oauth('اتصال واجهة للحذف', 'browser-delete-client', 'browser-delete-secret')
            done('new OAuth connection created without external request')

            await page.get_by_label('اسم الاتصال', exact=True).fill('اتصال واجهة معدل')
            await page.get_by_role('button', name='حفظ التغييرات', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='حُفظت إعدادات الاتصال')).to_be_visible()
            await expect(page.get_by_label('معرف تطبيق OAuth', exact=True)).to_have_value('browser-delete-client')
            done('settings edit retains OAuth client ID')

            await page.get_by_role('button', name='تعطيل الاتصال', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='حُدثت حالة الاتصال')).to_be_visible()
            await expect(page.get_by_text('معطّل', exact=True)).to_be_visible()
            await expect(page.get_by_role('button', name='إعادة تمكين الاتصال', exact=True)).to_be_visible()
            done('temporary disable updates current state and actions')

            await page.get_by_role('button', name='إعادة تمكين الاتصال', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='حُدثت حالة الاتصال')).to_be_visible()
            await expect(page.get_by_text('بانتظار التحقق', exact=True)).to_be_visible()
            done('re-enable restores pending verification')

            await page.get_by_role('button', name='إلغاء التفويض', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='أُلغي التفويض')).to_be_visible()
            await expect(page.get_by_text('معطّل', exact=True)).to_be_visible()
            done('OAuth revocation clears authorization locally')

            await page.get_by_role('button', name='حذف نهائي', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='حُذف الاتصال غير المستخدم')).to_be_visible()
            done('unused connection deletes after confirmation')

            await create_oauth('اتصال واجهة للأرشفة', 'browser-archive-client', 'browser-archive-secret')
            await page.get_by_role('button', name='أرشفة الاتصال', exact=True).click()
            await confirm()
            await expect(page.locator('[data-sonner-toast][data-front="true"]').filter(has_text='أُرشف الاتصال')).to_be_visible()
            await expect(page.get_by_role('button', name='حذف نهائي', exact=True)).to_have_count(0)
            await expect(page.get_by_role('button', name='تعطيل الاتصال', exact=True)).to_have_count(0)
            await expect(page.get_by_role('button', name='إلغاء التفويض', exact=True)).to_have_count(0)
            await expect(page.get_by_role('button', name='حفظ التغييرات', exact=True)).to_be_disabled()
            done('archive is read-only and offers no delete or runtime actions')

            await select_connection(F['connections']['archiveId'])
            await expect(page.get_by_text('مؤرشف', exact=True)).to_be_visible()
            await page.get_by_role('button', name='المزامنة والسجلات', exact=True).click()
            await expect(page.locator('details > summary').filter(has_text='سجل تدقيق الاتصال')).to_be_visible()
            await open_sections()
            await expect(page.get_by_text(re.compile(r'^connection\.archive ·'))).to_be_visible()
            done('archived financial connection retains visible audit history')
            await page.screenshot(path=str(D / 'archived-audit.png'))
            assert not errors, errors
            assert not external, external
            assert 'browser-delete-secret' not in await page.locator('body').inner_text()
            assert 'browser-archive-secret' not in await page.locator('body').inner_text()
            done('no secrets, external calls or browser errors')
            (D / 'browser-results.json').write_text(json.dumps({'passed': len(checks), 'checks': checks, 'errors': errors, 'externalCalls': external}, indent=2))
        except Exception:
            print('FAILED_URL', page.url)
            print('BAD_RESPONSES', bad_responses)
            print(await page.locator('body').aria_snapshot())
            await page.screenshot(path=str(D / 'browser-failure.png'))
            raise
        finally:
            await browser.close()

asyncio.run(main())
