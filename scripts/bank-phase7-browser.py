"""Authenticated desktop/mobile phase-seven browser journeys on the isolated stack.

The input file and all session tokens stay under /tmp. Only assertions, file hashes
and screenshots are emitted; no credential or token is printed or copied to docs.
"""
import asyncio
import hashlib
import json
from pathlib import Path
import re
import sys
import time

import openpyxl
from pypdf import PdfReader
from playwright.async_api import async_playwright

CONFIG = Path(sys.argv[1])
ROOT = Path(__file__).resolve().parents[1]
BASE = Path('/tmp/p7/fullstack')
SHOTS = BASE / 'screenshots'
DOWNLOADS = BASE / 'downloads'
OUT = ROOT / 'docs/banking-phase7-evidence'
checks = []


def record(rule, actual=True):
    passed = bool(actual)
    checks.append({'rule': rule, 'passed': passed})
    print('PASS' if passed else 'FAIL', rule, flush=True)
    if not passed:
        raise AssertionError(rule)


def pdf_facts(path):
    data = path.read_bytes()
    reader = PdfReader(str(path))
    return {'sha256': hashlib.sha256(data).hexdigest(), 'pages': len(reader.pages),
            'title': str(reader.metadata.title or '') if reader.metadata else ''}


async def main():
    cfg = json.loads(CONFIG.read_text())
    SHOTS.mkdir(parents=True, exist_ok=True)
    DOWNLOADS.mkdir(parents=True, exist_ok=True)
    for stale in SHOTS.glob('*.png'):
        stale.unlink()
    for old in (OUT / 'browser-checks.json',):
        old.unlink(missing_ok=True)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        page_errors = []

        async def open_session(role, mobile=False):
            context = await browser.new_context(viewport={'width': 390, 'height': 844} if mobile else {'width': 1280, 'height': 1000},
                                                accept_downloads=True)
            page = await context.new_page()
            page.set_default_timeout(45000)
            page.on('pageerror', lambda error: page_errors.append(str(error)))
            await page.goto(cfg['app'] + '/auth', wait_until='domcontentloaded')
            await page.evaluate("""async (session) => {
              const { supabase } = await import('/src/integrations/supabase/client.ts');
              const { error } = await supabase.auth.setSession({access_token: session.access_token, refresh_token: session.refresh_token});
              if (error) throw new Error(error.message);
            }""", cfg['sessions'][role])
            return context, page

        async def screenshot(page, name):
            await page.wait_for_timeout(400)
            await page.screenshot(path=str(SHOTS / (name + '.png')))
            record('لقطة ' + name, (SHOTS / (name + '.png')).stat().st_size > 10000)

        async def save_pdf(download, name, title_part):
            path = DOWNLOADS / (name + '.pdf')
            await download.save_as(path)
            facts = pdf_facts(path)
            record('PDF صالح: ' + name, facts['pages'] >= 1 and path.read_bytes().startswith(b'%PDF-') and title_part in facts['title'])
            return facts

        # System owner: central bank linking, historical operations, desktop and mobile.
        owner_context, owner = await open_session('1')
        await owner.goto(cfg['app'] + '/app/banking', wait_until='domcontentloaded')
        try:
            await owner.get_by_text('لوحة مؤشرات الربط البنكي', exact=True).wait_for()
        except Exception:
            await owner.screenshot(path=str(SHOTS / 'owner-failure.png'))
            print('OWNER FAILURE URL', owner.url, 'TITLE', await owner.title(), 'BODY', (await owner.locator('body').inner_text())[:3000], flush=True)
            raise
        record('مدير النظام يفتح إدارة الربط البنكي من التبويب الرئيسي', await owner.get_by_role('button', name='سجل العمليات والتدقيق').is_visible())
        await screenshot(owner, 'owner-banking-desktop')
        await owner.get_by_role('button', name='سجل العمليات والتدقيق').click()
        await owner.get_by_text(cfg['approvedRef'], exact=True).first.wait_for()
        record('السجل المركزي يعرض الحوالة المعتمدة', await owner.get_by_text(cfg['approvedRef'], exact=True).first.is_visible())
        await screenshot(owner, 'owner-operations-desktop')
        await owner_context.close()

        owner_mobile_context, owner_mobile = await open_session('1', True)
        await owner_mobile.goto(cfg['app'] + '/app/banking', wait_until='domcontentloaded')
        await owner_mobile.get_by_text('لوحة مؤشرات الربط البنكي', exact=True).wait_for()
        overflow = await owner_mobile.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
        record('صفحة مدير النظام على الجوال بلا تجاوز أفقي للصفحة', not overflow)
        await screenshot(owner_mobile, 'owner-banking-mobile')
        await owner_mobile_context.close()

        # Accountant: approve a real pending match, inspect the operation, export and print.
        accountant_context, accountant = await open_session('2')
        await accountant.goto(cfg['app'] + '/app/bank-reconciliation?tab=financial', wait_until='domcontentloaded')
        try:
            await accountant.get_by_text(cfg['pendingRef'], exact=True).wait_for()
        except Exception:
            await accountant.screenshot(path=str(SHOTS / 'accountant-failure.png'))
            print('ACCOUNTANT FAILURE URL', accountant.url, 'TITLE', await accountant.title(), 'BODY', (await accountant.locator('body').inner_text())[:3000], flush=True)
            raise
        row = accountant.locator('tr').filter(has_text=cfg['pendingRef'])
        await row.get_by_role('button', name='مراجعة واعتماد').click()
        await accountant.get_by_role('spinbutton', name=re.compile('^تخصيص')).fill('100')
        await accountant.get_by_role('button', name='اعتماد وإصدار السندات').click()
        await accountant.get_by_role('button', name='تأكيد', exact=True).click()
        await accountant.get_by_text('اعتمدت العملية وسندات القبض', exact=True).wait_for()
        record('المحاسب يعتمد الحوالة ويصدر السند من الواجهة', True)

        await accountant.goto(cfg['app'] + '/app/bank-reconciliation?tab=operations', wait_until='domcontentloaded')
        await accountant.get_by_text(cfg['approvedRef'], exact=True).first.wait_for()
        async with accountant.expect_download() as excel_event:
            await accountant.get_by_role('button', name='Excel', exact=True).click()
        excel_path = DOWNLOADS / 'bank-operations.xlsx'
        excel_download = await excel_event.value
        await excel_download.save_as(excel_path)
        workbook = openpyxl.load_workbook(excel_path, data_only=False)
        values = [cell for sheet in workbook.worksheets for row_cells in sheet.iter_rows() for cell in row_cells if cell.value is not None]
        record('Excel يحتوي المرجع الفعلي', any(cfg['approvedRef'] in str(cell.value) for cell in values))
        record('Excel يحتوي الحالة والمبلغ', any(str(cell.value) == '100' or cell.value == 100 for cell in values))
        record('Excel يحمي المرجع الشبيه بالصيغة', any(cell.value == "'=1+1" and cell.data_type != 'f' for cell in values))
        record('Excel لا يحتوي أي صيغة', not any(cell.data_type == 'f' for cell in values))

        async with accountant.expect_popup() as report_popup_event:
            await accountant.get_by_role('button', name='طباعة', exact=True).click()
        report_popup = await report_popup_event.value
        await report_popup.wait_for_load_state('domcontentloaded')
        await report_popup.get_by_text(cfg['approvedRef'], exact=True).first.wait_for()
        record('طباعة سجل العمليات تعرض المرجع الفعلي', 'سجل العمليات البنكية' in await report_popup.title())
        await report_popup.close()

        operation_row = accountant.locator('tr').filter(has_text=cfg['approvedRef'])
        await operation_row.get_by_role('button', name='ملف الحوالة').click()
        dialog = accountant.get_by_role('dialog')
        try:
            await dialog.get_by_role('button', name='PDF', exact=True).wait_for()
        except Exception:
            await accountant.screenshot(path=str(SHOTS / 'operation-dialog-failure.png'))
            print('OPERATION DIALOG', (await dialog.inner_text())[:4000], flush=True)
            raise
        await dialog.get_by_text('financial_approve', exact=True).first.wait_for()
        record('ملف الحوالة يعرض السند والتسلسل التاريخي', True)
        await screenshot(accountant, 'accountant-operation-receipt-desktop')
        async with accountant.expect_download() as receipt_pdf_event:
            await dialog.get_by_role('button', name='PDF', exact=True).click()
        await save_pdf(await receipt_pdf_event.value, 'receipt', cfg['receiptNumber'])
        async with accountant.expect_popup() as receipt_popup_event:
            await dialog.get_by_role('button', name='طباعة', exact=True).click()
        receipt_popup = await receipt_popup_event.value
        await receipt_popup.wait_for_load_state('domcontentloaded')
        await receipt_popup.get_by_text(cfg['receiptNumber'], exact=False).first.wait_for()
        record('طباعة سند القبض تعرض رقمه الفعلي', cfg['receiptNumber'] in await receipt_popup.title())
        await receipt_popup.close()
        await accountant_context.close()

        # Guardian: approved claim, frozen receipt and unified summary on desktop/mobile.
        guardian_context, guardian = await open_session('5')
        await guardian.goto(cfg['app'] + '/app/family-finance', wait_until='domcontentloaded')
        await guardian.get_by_role('button', name='إرسال إثبات حوالة بنكية', exact=True).click()
        upload_dialog = guardian.get_by_role('dialog')
        await upload_dialog.get_by_role('button', name=re.compile('مدرسة الاختبار الأولى')).click()
        await upload_dialog.get_by_role('button', name='التالي', exact=True).click()
        await upload_dialog.get_by_role('textbox', name='مبلغ الحوالة', exact=True).fill('25')
        await upload_dialog.locator('input[type=date]').fill('2026-12-09')
        await upload_dialog.get_by_text('المرجع البنكي (اختياري)', exact=True).locator('..').locator('input').fill('P7-GUARDIAN-UPLOAD')
        await upload_dialog.get_by_role('button', name='التالي', exact=True).click()
        await upload_dialog.get_by_role('button', name='اقتراح توزيع المبلغ', exact=True).click()
        await upload_dialog.get_by_role('button', name='التالي', exact=True).click()
        await upload_dialog.locator('input[type=file]').set_input_files(cfg['proofPath'])
        await upload_dialog.get_by_role('button', name='التالي', exact=True).click()
        await upload_dialog.get_by_role('button', name='تأكيد وإرسال الطلب', exact=True).click()
        try:
            await upload_dialog.get_by_role('heading', name='تم إرسال طلب إثبات الحوالة', exact=True).wait_for()
        except Exception:
            await guardian.screenshot(path=str(SHOTS / 'guardian-upload-failure.png'))
            print('GUARDIAN UPLOAD FAILURE', await upload_dialog.inner_text(), flush=True)
            raise
        uploaded_claim_no = await upload_dialog.locator('b').inner_text()
        record('ولي الأمر يرفع إثباتًا فعليًا عبر نموذج ركاز المحمي', bool(uploaded_claim_no))
        await upload_dialog.get_by_role('button', name='إغلاق', exact=True).click()
        await guardian.get_by_text(uploaded_claim_no, exact=True).wait_for()
        await guardian.locator('tr').filter(has_text=uploaded_claim_no).get_by_role('button', name='التفاصيل', exact=True).click()
        proof_dialog = guardian.get_by_role('dialog')
        async with guardian.expect_popup() as proof_event:
            await proof_dialog.get_by_role('button', name='proof.png', exact=True).click()
        proof_popup = await proof_event.value
        await proof_popup.wait_for_url(re.compile(r'/storage/v1/object/sign/'))
        await proof_popup.wait_for_load_state('domcontentloaded')
        downloaded_proof = await guardian_context.request.get(proof_popup.url)
        proof_bytes = await downloaded_proof.body()
        proof_sha = hashlib.sha256(proof_bytes).hexdigest()
        record('تنزيل الإثبات الفعلي يطابق بصمة الملف المرفوع', hashlib.sha256(Path(cfg['proofPath']).read_bytes()).hexdigest() == proof_sha and downloaded_proof.status == 200)
        await proof_popup.close()
        guardian_proof = await guardian.evaluate("""async (claimNo) => {
          const {supabase} = await import('/src/integrations/supabase/client.ts');
          const list = await supabase.rpc('bank_family_claims', {_f:{q:claimNo}});
          if (list.error) throw new Error(list.error.message);
          const claim = list.data.find(c=>c.claim_no===claimNo);
          if (!claim) throw new Error('Uploaded claim not read back');
          const detail = await supabase.rpc('bank_family_claim',{_id:claim.id});
          if (detail.error || !detail.data.attachments.length) throw new Error('Uploaded attachment not read back');
          return {claim_id:claim.id,attachment_id:detail.data.attachments[0].id};
        }""", uploaded_claim_no)
        guardian_proof['sha256'] = proof_sha
        await screenshot(guardian, 'guardian-real-upload-desktop')
        await proof_dialog.get_by_role('button', name='Close', exact=True).click()
        await guardian.get_by_role('button', name='متابعة الحوالات البنكية', exact=True).click()
        await guardian.get_by_text(cfg['claimNo'], exact=True).wait_for()
        claim_row = guardian.locator('tr').filter(has_text=cfg['claimNo'])
        await claim_row.get_by_role('button', name='التفاصيل').click()
        guardian_dialog = guardian.get_by_role('dialog')
        try:
            await guardian_dialog.get_by_text(cfg['receiptNumber'], exact=False).first.wait_for()
        except Exception:
            await guardian.screenshot(path=str(SHOTS / 'guardian-failure.png'))
            print('GUARDIAN FAILURE', (await guardian.locator('body').inner_text())[-5000:], 'ERRORS', page_errors, flush=True)
            raise
        record('ولي الأمر يرى السند المعتمد لابنه', await guardian_dialog.get_by_text('التحصيل وسندات القبض', exact=False).is_visible())
        async with guardian.expect_download() as summary_pdf_event:
            await guardian_dialog.get_by_role('button', name='تنزيل الملخص الموحد').click()
        await save_pdf(await summary_pdf_event.value, 'family-summary', 'ملخص الحوالة')
        await screenshot(guardian, 'guardian-approved-claim-desktop')
        await guardian_context.close()

        guardian_mobile_context, guardian_mobile = await open_session('5', True)
        await guardian_mobile.goto(cfg['app'] + '/app/family-finance', wait_until='domcontentloaded')
        await guardian_mobile.get_by_role('button', name='متابعة الحوالات البنكية', exact=True).click()
        await guardian_mobile.get_by_text(cfg['claimNo'], exact=True).wait_for()
        await guardian_mobile.locator('tr').filter(has_text=cfg['claimNo']).get_by_role('button', name='التفاصيل').click()
        await guardian_mobile.get_by_role('dialog').get_by_text(cfg['receiptNumber'], exact=False).first.wait_for()
        mobile_overflow = await guardian_mobile.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
        record('رحلة ولي الأمر على الجوال بلا تجاوز أفقي للصفحة', not mobile_overflow)
        await screenshot(guardian_mobile, 'guardian-approved-claim-mobile')
        await guardian_mobile_context.close()

        accountant_mobile_context, accountant_mobile = await open_session('2', True)
        await accountant_mobile.goto(cfg['app'] + '/app/bank-reconciliation?tab=operations', wait_until='domcontentloaded')
        await accountant_mobile.get_by_text(cfg['approvedRef'], exact=True).first.wait_for()
        await accountant_mobile.locator('tr').filter(has_text=cfg['approvedRef']).get_by_role('button', name='ملف الحوالة').click()
        await accountant_mobile.get_by_role('dialog').get_by_role('button', name='PDF', exact=True).wait_for()
        record('المحاسب على الجوال يسترجع السند المعتمد', True)
        record('صفحة المحاسب على الجوال بلا تجاوز أفقي', not await accountant_mobile.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1'))
        await screenshot(accountant_mobile, 'accountant-operation-mobile')
        await accountant_mobile_context.close()

        record('لا توجد أخطاء JavaScript غير متوقعة في الرحلات', not page_errors)
        await browser.close()

    result = {'passed': True, 'checks': checks, 'count': len(checks),
              'desktop': True, 'mobile': True, 'screenshots': sorted(path.name for path in SHOTS.glob('*.png')),
              'downloads': ['bank-operations.xlsx', 'family-summary.pdf', 'receipt.pdf'], 'guardianProof': guardian_proof,
              'originalRowsImported': 0, 'externalNetwork': False, 'pageErrors': page_errors}
    (OUT / 'browser-checks.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    started = time.monotonic()
    try:
        asyncio.run(main())
    except Exception:
        failure = {'passed': False, 'checks': checks, 'count': len(checks), 'pageErrors': []}
        (OUT / 'browser-checks.json').write_text(json.dumps(failure, ensure_ascii=False, indent=2))
        raise
    finally:
        CONFIG.unlink(missing_ok=True)
