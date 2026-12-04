import asyncio,json,sys
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright,expect
F=json.load(open('/tmp/browser/svaccess/fixture.json')); BASE='http://localhost:8080'
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True); c=await b.new_context(viewport={'width':390,'height':844}); page=await c.new_page()
  await sign_in(page,BASE,F['users']['sup'],F['pw'],F['record_url'].replace(BASE,''))
  await page.get_by_role('button',name='عرض كل الأقسام',exact=True).click()
  switch=page.get_by_role('switch',name='إظهار تفاصيل الدعم الصفي'); await expect(switch).not_to_be_checked()
  await expect(page.get_by_label('ما طلبه المعلم',exact=False)).to_have_count(0)
  await switch.check(); await page.get_by_label('ما طلبه المعلم',exact=False).fill('دعم في إدارة الصف')
  await switch.uncheck(); await switch.check(); await expect(page.get_by_label('ما طلبه المعلم',exact=False)).to_have_value('دعم في إدارة الصف')
  await page.get_by_role('button',name='حفظ مسودة',exact=True).click(); await expect(page.get_by_role('button',name='حفظ مسودة',exact=True)).to_be_disabled()
  await page.reload(); await page.get_by_role('button',name='عرض كل الأقسام',exact=True).click()
  await expect(page.get_by_role('switch',name='إظهار تفاصيل الدعم الصفي')).to_be_checked()
  await expect(page.get_by_label('ما طلبه المعلم',exact=False)).to_have_value('دعم في إدارة الصف')
  await page.get_by_role('switch',name='إظهار تفاصيل الدعم الصفي').scroll_into_view_if_needed(); await page.screenshot(path='/tmp/browser/svaccess/shots/3_support_details_mobile.png')
  print('PASS mobile: support details hidden when empty, toggle preserves values, saved values reopen automatically')
  await b.close()
asyncio.run(main())
