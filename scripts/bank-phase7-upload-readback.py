"""Read back the receipt for the exact guardian-uploaded claim on the isolated app."""
import asyncio
import hashlib
import json
from pathlib import Path
import sys

from pypdf import PdfReader
from playwright.async_api import async_playwright

CONFIG = Path(sys.argv[1])
BASE = Path('/tmp/p7/fullstack')
OUT = Path(__file__).resolve().parents[1] / 'docs/banking-phase7-evidence'


async def main():
    cfg = json.loads(CONFIG.read_text())
    checks = []
    def record(rule, actual=True):
        checks.append({'rule': rule, 'passed': bool(actual)})
        print('PASS' if actual else 'FAIL', rule, flush=True)
        if not actual:
            raise AssertionError(rule)

    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width': 1280, 'height': 1000}, accept_downloads=True)
        page = await context.new_page()
        page.set_default_timeout(45000)
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        await page.goto(cfg['app'] + '/auth', wait_until='domcontentloaded')
        await page.evaluate("""async (session) => {
          const {supabase} = await import('/src/integrations/supabase/client.ts');
          const {error} = await supabase.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
          if (error) throw new Error(error.message);
        }""", cfg['sessions']['5'])
        await page.goto(cfg['app'] + '/app/family-finance', wait_until='domcontentloaded')
        await page.get_by_role('button', name='متابعة الحوالات البنكية', exact=True).click()
        await page.get_by_text(cfg['uploadedClaimNo'], exact=True).wait_for()
        row = page.locator('tr').filter(has_text=cfg['uploadedClaimNo'])
        await row.get_by_role('button', name='التفاصيل', exact=True).click()
        dialog = page.get_by_role('dialog')
        await dialog.get_by_text('معتمد', exact=True).first.wait_for()
        await dialog.get_by_text(cfg['uploadedReceipt'], exact=False).first.wait_for()
        record('الطلب المرفوع نفسه يظهر معتمدًا ومعه رقم السند الصادر', True)
        async with page.expect_download() as download_event:
            await dialog.get_by_role('button', name='تنزيل الملخص الموحد', exact=True).click()
        download = await download_event.value
        path = BASE / 'downloads' / 'uploaded-family-summary.pdf'
        await download.save_as(path)
        reader = PdfReader(str(path))
        record('ملخص الطلب المرفوع PDF صالح ويحمل العنوان الصحيح', path.read_bytes().startswith(b'%PDF-') and len(reader.pages) >= 1 and 'ملخص الحوالة' in str(reader.metadata.title or ''))
        await page.screenshot(path=str(BASE / 'screenshots' / 'guardian-upload-approved-desktop.png'))
        record('لا توجد أخطاء JavaScript في قراءة السند المرفوع', not errors)
        await context.close()
        await browser.close()
    result = {'passed': True, 'checks': checks, 'claimNo': cfg['uploadedClaimNo'], 'receiptNumber': cfg['uploadedReceipt'],
              'pdfSha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'pageErrors': errors}
    (OUT / 'upload-cycle-browser.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except Exception:
        (OUT / 'upload-cycle-browser.json').write_text(json.dumps({'passed': False}, indent=2))
        raise
    finally:
        CONFIG.unlink(missing_ok=True)
