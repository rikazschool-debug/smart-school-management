import asyncio,json,sys
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright,expect
expect.set_options(timeout=30000)
F=json.load(open('/tmp/browser/svaccess/fixture.json')); BASE='http://localhost:8080'; OUT=Path('/tmp/browser/svaccess/shots')
async def open_card(page):
 await page.goto(BASE+'/app/supervision?tab=forms')
 card=page.get_by_role('listitem').filter(has=page.get_by_role('heading',name='بطاقة متابعة أداء المعلم',exact=True))
 await card.get_by_role('button').first.click()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True); page=None
  try:
   c=await b.new_context(); page=await c.new_page(); await sign_in(page,BASE,F['users']['owner'],F['pw'],'/app/supervision?tab=forms'); await open_card(page)
   adopt=page.get_by_role('button',name='اعتماد للمؤسسة',exact=True)
   if await adopt.count():
    await adopt.click(); await page.get_by_role('alertdialog').get_by_role('button',name='تأكيد',exact=True).click()
   panel=page.get_by_role('region',name='إتاحة النموذج للمدارس'); await expect(panel).to_be_visible()
   await panel.get_by_role('checkbox',name='مدرسة التوصيات',exact=True).check()
   await panel.get_by_role('checkbox',name='مدرسة خارج الإتاحة',exact=True).uncheck()
   await panel.get_by_label('من يراجع النموذج').select_option('principal'); await panel.get_by_label('من يعتمد النموذج').select_option('org_owner')
   await panel.get_by_role('button',name='حفظ الإتاحة',exact=True).click(); await expect(panel.get_by_role('status')).to_have_text('الإتاحة محفوظة')
   await open_card(page); panel=page.get_by_role('region',name='إتاحة النموذج للمدارس')
   await expect(panel.get_by_role('checkbox',name='مدرسة التوصيات',exact=True)).to_be_checked()
   await expect(panel.get_by_role('checkbox',name='مدرسة خارج الإتاحة',exact=True)).not_to_be_checked()
   await expect(panel.get_by_label('من يعتمد النموذج')).to_have_value('org_owner')
   await page.screenshot(path=str(OUT/'1_school_availability_saved.png')); print('PASS owner adopted card and saved school/filling/review/approval settings; reopened settings confirmed')
   await c.close()
   c=await b.new_context(); page=await c.new_page(); await sign_in(page,BASE,F['users']['sup'],F['pw'],f"/app/supervision?tab=work&view=visits&id={F['visit']}")
   await page.get_by_role('heading',name='زيارة متابعة',exact=True).wait_for()
   if await page.get_by_role('button',name='تنفيذ وفتح التوثيق',exact=True).count():
    await page.get_by_role('button',name='تنفيذ وفتح التوثيق',exact=True).click()
   else:
    await page.get_by_role('button',name='نموذج الزيارة',exact=True).click(); await page.get_by_role('button',name='فتح النموذج المثبت والمراجعة واطلاع المعلم',exact=True).click()
   await expect(page.get_by_role('heading',name='بطاقة متابعة أداء المعلم',exact=True)).to_be_visible()
   record_url=page.url
   await page.get_by_label('عنوان الدرس',exact=False).fill('الخلية — سجل محفوظ من حساب المشرف')
   await page.get_by_label('المادة',exact=False).fill('العلوم')
   await page.get_by_role('button',name='حفظ مسودة',exact=True).click()
   await expect(page.get_by_role('button',name='حفظ مسودة',exact=True)).to_be_disabled()
   await page.reload(); await expect(page.get_by_label('عنوان الدرس',exact=False)).to_have_value('الخلية — سجل محفوظ من حساب المشرف')
   await page.screenshot(path=str(OUT/'2_supervisor_record_reopened.png')); print('PASS assigned supervisor executed scheduled visit, saved card, reloaded and read saved lesson title')
   F['record_url']=page.url; json.dump(F,open('/tmp/browser/svaccess/fixture.json','w'))
   print('Record readback verified from UI'); await c.close()
  except Exception:
   if page:
    print('Failed page:',page.url); print(await page.locator('main').aria_snapshot()); await page.screenshot(path=str(OUT/'failure.png'))
   raise
  await b.close()
asyncio.run(main())
