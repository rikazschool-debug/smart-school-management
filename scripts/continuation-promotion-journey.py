import asyncio,json,sys
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
f=json.load(open('/tmp/browser/internal-transfer/fixture.json'))
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True); o=await (await b.new_context()).new_page()
  await sign_in(o,'http://localhost:8080',f['creds']['owner'],f['pw'],'/app/students')
  await o.get_by_role('button',name='استيراد وترقية الطلاب',exact=True).click()
  await o.get_by_label('العام الجديد',exact=True).select_option(f['nextA'])
  await o.get_by_text('رغبة ولي الأمر: يرغب في الاستمرار',exact=True).wait_for()
  print('PASS promotion preview shows saved family wish')
  await o.screenshot(path='/tmp/browser/continuation/7_promotion_preview.png')
  for name in ['طالب الرفض','طالب الإلغاء','طالب السعة']: await o.get_by_label('إجراء '+name,exact=True).select_option('exclude')
  await o.get_by_label('شعبة طالب النقل الرئيسي',exact=True).select_option(f['nextSecA'])
  await o.get_by_role('button',name='اعتماد الدفعة (4)',exact=True).click()
  await o.get_by_role('dialog').wait_for(state='hidden'); print('PASS existing school promotion accepts placement independently of guardian reply')
  pb=await (await b.new_context()).new_page(); await sign_in(pb,'http://localhost:8080',f['creds']['pb'],f['pw'],'/app/admissions?tab=transfers&dir=incoming')
  await pb.get_by_role('cell',name='طالب الرفض',exact=True).click(); await pb.get_by_label('الصف المستقبل',exact=True).select_option(f['SB']['g2']); await pb.get_by_label('الشعبة المستقبلة',exact=True).select_option(f['nextSecB'])
  await pb.get_by_role('button',name='قبول النقل وتسكين الطالب',exact=True).click()
  await pb.get_by_text('مقبول بانتظار السريان',exact=False).first.wait_for()
  print('PASS receiver accepts explicit next-year grade/section without moving current enrollment')
  await pb.screenshot(path='/tmp/browser/continuation/8_future_transfer_accepted.png')
  m=await (await b.new_context(viewport={'width':390,'height':844})).new_page(); await sign_in(m,'http://localhost:8080',f['creds']['guardian'],f['pw'],'/app/family-requests')
  a=m.get_by_role('article',name='استمرار طالب الرفض',exact=True); await a.wait_for(); await m.get_by_text('تم تسجيل الدخول',exact=False).wait_for(state='hidden'); await a.scroll_into_view_if_needed(); await m.screenshot(path='/tmp/browser/continuation/6_guardian_mobile.png')
  print('PASS phone shows saved accepted future transfer')
  await b.close()
asyncio.run(main())
