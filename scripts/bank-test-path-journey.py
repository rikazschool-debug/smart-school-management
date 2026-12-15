import asyncio,json,sys
from pathlib import Path
from playwright.async_api import async_playwright,expect
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
F=json.load(open('/tmp/browser/bank/fixture.json'))
D=Path('/tmp/browser/mock-test-path')
async def main():
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True)
  context=await browser.new_context(viewport={'width':1280,'height':1800})
  page=await context.new_page()
  page.on('pageerror',lambda e: print('PAGEERROR',e))
  page.on('console',lambda m: print('CONSOLE',m.text) if m.type=='error' else None)
  try:
   await sign_in(page,'http://localhost:8080',F['users']['owner']['email'],F['pw'],'/app/banking?tab=accounts')
   table=page.get_by_test_id('bank-accounts')
   row=table.get_by_role('row').filter(has_text='محاكاة ربط البنات')
   await expect(row).to_be_visible()
   await row.get_by_role('button',name='تعديل',exact=True).click()
   dlg=page.get_by_role('dialog',name='تعديل حساب بنكي',exact=True)
   switch=dlg.get_by_role('switch',name='ربط بمسار الاختبار المالي',exact=True)
   await expect(switch).to_be_visible()
   await expect(switch).not_to_be_checked()
   print('check 1: MOCK option appears')
   await switch.click()
   await dlg.get_by_role('button',name='حفظ ربط الاختبار',exact=True).click()
   await expect(dlg.get_by_text('مرتبط بمسار الاختبار المالي',exact=True)).to_be_visible()
   await page.screenshot(path=str(D/'linked.png'))
   print('check 2: real server save verified')
   await page.reload(wait_until='domcontentloaded')
   row=page.get_by_test_id('bank-accounts').get_by_role('row').filter(has_text='محاكاة ربط البنات')
   await expect(row).to_be_visible()
   await row.get_by_role('button',name='تعديل',exact=True).click()
   dlg=page.get_by_role('dialog',name='تعديل حساب بنكي',exact=True)
   switch=dlg.get_by_role('switch',name='ربط بمسار الاختبار المالي',exact=True)
   await expect(switch).to_be_checked()
   print('check 3: link survives reload')
   await switch.click()
   await dlg.get_by_role('button',name='حفظ ربط الاختبار',exact=True).click()
   await expect(dlg.get_by_text('غير مرتبط بمسار الاختبار المالي',exact=True)).to_be_visible()
   await dlg.get_by_role('button',name='إلغاء',exact=True).click()
   real=page.get_by_test_id('bank-accounts').get_by_role('row').filter(has_text='الضاحية الأهلية للبنات (تجريبي)').filter(has_text='البنك الأهلي السعودي')
   await real.get_by_role('button',name='تعديل',exact=True).click()
   dlg=page.get_by_role('dialog',name='تعديل حساب بنكي',exact=True)
   await expect(dlg.get_by_role('switch',name='ربط بمسار الاختبار المالي',exact=True)).to_have_count(0)
   print('check 4: real account has no test-path control')
  except Exception:
   print(await page.locator('body').aria_snapshot())
   await page.screenshot(path=str(D/'failure.png'))
   raise
  finally:
   await browser.close()
asyncio.run(main())
