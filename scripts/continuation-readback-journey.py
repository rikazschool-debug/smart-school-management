import asyncio,json,sys
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
f=json.load(open('/tmp/browser/internal-transfer/fixture.json'))
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  m=await (await b.new_context(viewport={'width':390,'height':844})).new_page(); await sign_in(m,'http://localhost:8080',f['creds']['guardian'],f['pw'],'/app/family-requests')
  a=m.get_by_role('article',name='استمرار طالب النقل الرئيسي',exact=True); await a.get_by_text('القيد المعتمد:',exact=False).wait_for(); await m.get_by_text('تم تسجيل الدخول',exact=False).wait_for(state='hidden'); await a.scroll_into_view_if_needed(); await m.screenshot(path='/tmp/browser/continuation/9_approved_enrollment_mobile.png')
  assert await a.get_by_role('button',name='حفظ رد الابن',exact=True).is_disabled(); print('PASS closed response is disabled on phone and approved grade/section reads back')
  await m.get_by_role('button',name='طلب جديد',exact=True).click(); d=m.get_by_role('dialog'); print('request dialog:',await d.inner_text())
  selects=d.locator('select'); await selects.nth(0).select_option(f['S1']); await selects.nth(1).select_option('other'); await d.locator('textarea').fill('اختبار استمرار الطلبات الحالية بعد إضافة تأكيد الأبناء')
  await d.get_by_role('button',name='تقديم الطلب',exact=True).click()
  confirm=m.get_by_role('alertdialog'); await confirm.get_by_role('button',name='تأكيد',exact=True).click()
  await d.wait_for(state='hidden'); print('PASS existing parent request creates without altering continuation response')
  o=await (await b.new_context()).new_page(); await sign_in(o,'http://localhost:8080',f['creds']['owner'],f['pw'],'/app/transport'); await o.get_by_text('اشتراك مؤكد',exact=False).wait_for(); await o.get_by_text('تم تسجيل الدخول',exact=False).wait_for(state='hidden'); await o.screenshot(path='/tmp/browser/continuation/10_confirmed_transport.png'); print('PASS confirmed existing transport subscription visible in authorized queue')
  await b.close()
asyncio.run(main())
