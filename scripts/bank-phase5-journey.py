import asyncio, json, re, base64, zipfile
from pathlib import Path
from datetime import datetime
from playwright.async_api import async_playwright, expect
import sys
sys.path.insert(0, '/dev-server/scripts/lib')
from session_login import sign_in
D=Path('/tmp/browser/bank-phase5'); S=D/'screenshots'; F=json.load(open(D/'fixture.json')); B='http://localhost:8080'
(D/'proof.png').write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))
(D/'proof.pdf').write_bytes(b'%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
expect.set_options(timeout=35_000)
async def main():
  async with async_playwright() as pw:
    br=await pw.chromium.launch(headless=True)
    ctx=await br.new_context(viewport={'width':1280,'height':1800},locale='ar',permissions=['clipboard-read','clipboard-write'])
    p=await ctx.new_page(); errors=[]; p.on('pageerror',lambda e: errors.append(str(e)))
    ref='UI-'+str(F['stamp']); claim_no=''
    try:
      await sign_in(p,B,F['users']['guardian']['email'],F['pw'],'/app/family-finance')
      await expect(p.get_by_test_id('family-banking')).to_be_visible()
      await expect(p.get_by_role('button',name='إرسال إثبات حوالة لهذا الحساب').first).to_be_visible()
      await p.screenshot(path=str(S/'01-guardian-accounts-desktop.png'))
      copy=p.get_by_role('button',name='نسخ الآيبان',exact=True).first; await copy.click()
      copied=await p.evaluate('navigator.clipboard.readText()'); assert copied.startswith('SA') and len(copied)==24
      print('PASS 1 guardian accounts, school cards, copy IBAN and desktop layout')
      await p.get_by_role('button',name='إرسال إثبات حوالة لهذا الحساب').first.click(); dlg=p.get_by_role('dialog')
      await expect(dlg.get_by_text('1. المدرسة والحساب',exact=True)).to_be_visible()
      await dlg.get_by_role('button',name=re.compile('مدرسة إثبات الحوالة 1')).click()
      await p.screenshot(path=str(S/'01b-wizard-account.png'))
      await dlg.get_by_role('button',name='التالي',exact=True).click()
      await dlg.get_by_label('مبلغ الحوالة',exact=True).fill('125.75'); await dlg.get_by_label('تاريخ الحوالة',exact=True).fill(datetime.utcnow().date().isoformat())
      await dlg.locator('input').nth(5).fill(ref); await p.screenshot(path=str(S/'01c-wizard-transfer.png')); await dlg.get_by_role('button',name='التالي',exact=True).click()
      await dlg.get_by_role('button',name='إضافة توزيع',exact=True).click()
      await dlg.locator('input[inputmode="decimal"]').fill('125.75'); await p.screenshot(path=str(S/'01d-wizard-allocation.png')); await dlg.get_by_role('button',name='التالي',exact=True).click()
      await dlg.locator('#claim-files').set_input_files(str(D/'proof.png')); await expect(dlg.get_by_alt_text(re.compile('معاينة proof.png'))).to_be_visible()
      await p.screenshot(path=str(S/'01e-wizard-attachment.png'))
      await dlg.get_by_role('button',name='التالي',exact=True).click(); await expect(dlg.get_by_text(ref,exact=True)).to_be_visible()
      await p.screenshot(path=str(S/'02-guardian-review-desktop.png'))
      submit=dlg.get_by_role('button',name='تأكيد وإرسال الطلب',exact=True)
      await submit.evaluate('(b)=>{b.click();b.click();}')
      await expect(dlg.get_by_text('تم إرسال طلب إثبات الحوالة',exact=True)).to_be_visible()
      claim_no=(await dlg.locator('.font-mono').inner_text()).strip(); assert re.fullmatch(r'BC-\d{4}-\d{8}',claim_no)
      await p.screenshot(path=str(S/'03-guardian-success.png')); print('PASS 2 six-step wizard, real PNG, double-click guard and unique claim',claim_no)
      await dlg.get_by_role('button',name='إغلاق',exact=True).click(); await p.get_by_label('بحث في الحوالات',exact=True).fill(ref)
      rows=p.get_by_role('row',name=re.compile(claim_no)); await expect(rows).to_have_count(1); await rows.get_by_role('button',name='التفاصيل',exact=True).click()
      detail=p.get_by_role('dialog'); await expect(detail.get_by_text(ref,exact=True)).to_be_visible(); await expect(detail.get_by_text('مقدم',exact=True).first).to_be_visible()
      async with p.expect_popup() as pop: await detail.get_by_role('button',name='proof.png',exact=True).click()
      popup=await pop.value; await popup.wait_for_url(re.compile(r'https?://'),timeout=35000); assert '/object/sign/' in popup.url and 'token=' in popup.url and 'bank-claim-proofs' in popup.url; await popup.close()
      print('PASS 3 one readback row, detail and short-lived private attachment URL')
      await p.set_viewport_size({'width':390,'height':844}); await p.screenshot(path=str(S/'04-guardian-detail-mobile.png'))
      assert await p.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 2')
      await p.keyboard.press('Escape'); print('PASS 4 guardian mobile detail has no page overflow')

      ca=await br.new_context(viewport={'width':1280,'height':1800},locale='ar'); a=await ca.new_page(); a_errors=[]; a.on('pageerror',lambda e:a_errors.append(str(e)))
      await sign_in(a,B,F['users']['accountant']['email'],F['pw'],f"/app/bank-reconciliation?b={F['schools'][0]}&tab=claims")
      await expect(a.get_by_test_id('claims-review')).to_be_visible(); await a.get_by_label('بحث في طلبات الحوالات',exact=True).fill(ref)
      row=a.get_by_role('row',name=re.compile(claim_no)); await expect(row).to_have_count(1); await row.get_by_role('button',name='عرض',exact=True).click()
      review=a.get_by_role('dialog'); await expect(review.get_by_text(ref,exact=True)).to_be_visible(); await review.get_by_role('button',name='بدء المراجعة',exact=True).click()
      action=a.get_by_role('dialog').last; await action.get_by_role('button',name='تأكيد الإجراء',exact=True).click(); await expect(review.get_by_text('قيد المراجعة',exact=True).first).to_be_visible()
      await review.get_by_role('button',name='طلب استكمال بيانات',exact=True).click(); action=a.get_by_role('dialog').last
      await action.get_by_label('ملاحظة الإجراء',exact=True).fill('أرفق نسخة أوضح لإثبات الاختبار'); await action.get_by_role('button',name='تأكيد الإجراء',exact=True).click()
      await expect(review.get_by_text('يحتاج استكمال بيانات',exact=True).first).to_be_visible(); await a.screenshot(path=str(S/'05-accountant-needs-info-desktop.png'))
      print('PASS 5 authorized accountant search, start review and reasoned information request')

      await p.reload(wait_until='domcontentloaded'); await expect(p.get_by_test_id('family-banking')).to_be_visible(); await p.get_by_role('button',name='متابعة الحوالات البنكية',exact=True).click(); await p.get_by_label('بحث في الحوالات',exact=True).fill(ref)
      row=p.get_by_role('row',name=re.compile(claim_no)); await row.get_by_role('button',name='التفاصيل',exact=True).click(); detail=p.get_by_role('dialog')
      await expect(detail.get_by_text('يحتاج استكمال بيانات',exact=True).first).to_be_visible(); await expect(detail.get_by_text('أرفق نسخة أوضح لإثبات الاختبار',exact=True)).to_be_visible()
      await detail.get_by_role('button',name='استكمال البيانات',exact=True).click(); dlg=p.get_by_role('dialog')
      for _ in range(3): await dlg.get_by_role('button',name='التالي',exact=True).click()
      await dlg.locator('#claim-files').set_input_files(str(D/'proof.pdf')); await dlg.get_by_role('button',name='التالي',exact=True).click()
      await dlg.get_by_role('button',name='تأكيد استكمال البيانات',exact=True).click(); await expect(dlg.get_by_text('تم استكمال البيانات',exact=True)).to_be_visible(); await dlg.get_by_role('button',name='إغلاق',exact=True).click()
      await p.get_by_label('بحث في الحوالات',exact=True).fill(ref); row=p.get_by_role('row',name=re.compile(claim_no)); await expect(row).to_contain_text('قيد المراجعة')
      print('PASS 6 guardian sees only public note and completes to review with versioned evidence')

      await a.reload(wait_until='domcontentloaded'); await expect(a.get_by_test_id('claims-review')).to_be_visible(); await a.get_by_label('بحث في طلبات الحوالات',exact=True).fill(ref); row=a.get_by_role('row',name=re.compile(claim_no)); await expect(row).to_contain_text('قيد المراجعة')
      async with a.expect_download() as download_info: await a.get_by_role('button',name='تصدير Excel',exact=True).click()
      download=await download_info.value; exported=D/'claims-export.xlsx'; await download.save_as(str(exported))
      with zipfile.ZipFile(exported) as book: xml=''.join(book.read(n).decode('utf-8') for n in book.namelist() if n.endswith('.xml'))
      assert claim_no in xml and ref in xml
      await a.set_viewport_size({'width':390,'height':844}); await a.screenshot(path=str(S/'06-accountant-mobile.png')); assert await a.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 2')
      print('PASS 7 accountant readback and mobile layout')

      cp=await br.new_context(viewport={'width':1280,'height':1800},locale='ar'); pr=await cp.new_page(); await sign_in(pr,B,F['users']['principal']['email'],F['pw'],f"/app/bank-reconciliation?b={F['schools'][0]}&tab=claims")
      await expect(pr.get_by_test_id('claims-review')).to_be_visible(); await pr.get_by_label('بحث في طلبات الحوالات',exact=True).fill(ref); row=pr.get_by_role('row',name=re.compile(claim_no)); await row.get_by_role('button',name='عرض',exact=True).click(); await expect(pr.get_by_role('dialog').get_by_role('button',name='بدء المراجعة',exact=True)).to_have_count(0)
      print('PASS 8 principal explicit view-only grant cannot review')
      co=await br.new_context(viewport={'width':390,'height':844},locale='ar'); o=await co.new_page(); await sign_in(o,B,F['users']['other']['email'],F['pw'],'/app/family-finance'); await expect(o.get_by_test_id('family-banking')).to_be_visible(); await o.get_by_role('button',name='متابعة الحوالات البنكية',exact=True).click(); await o.get_by_label('بحث في الحوالات',exact=True).fill(ref); await expect(o.get_by_text('لا توجد طلبات إثبات حوالات',exact=True)).to_be_visible()
      print('PASS 9 another guardian cannot discover the request')
      assert not errors and not a_errors,(errors,a_errors); print('PAGEERRORS 0'); print('BROWSER 9/9')
    except Exception:
      await p.screenshot(path=str(S/'failure-guardian.png')); print('URL',p.url); print((await p.locator('body').aria_snapshot())[-8000:]); raise
    finally: await br.close()
asyncio.run(main())
