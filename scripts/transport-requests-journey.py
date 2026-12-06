import asyncio,json,sys
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
f=json.load(open('/tmp/browser/internal-transfer/fixture.json'));out=Path('/tmp/browser/transport-upgrade')
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  g=await (await b.new_context(viewport={'width':390,'height':844})).new_page()
  await sign_in(g,'http://localhost:8080',f['creds']['guardian'],f['pw'],'/app/family-requests')
  for name,duration in [('طالب النقل الرئيسي','year'),('طالب الرفض','term2')]:
   a=g.get_by_role('article',name='استمرار '+name,exact=True);await a.wait_for()
   await a.get_by_label('رغبة الاستمرار',exact=True).select_option('stay')
   await a.get_by_label('رغبة المواصلات',exact=True).select_option('outbound')
   await a.get_by_label('مدة الاشتراك',exact=True).select_option(duration)
   for label,value in [('المسار المطلوب','المسار الشمالي'),('الحي','حي الاختبار'),('العنوان','شارع الاختبار 8'),('تفاصيل المبنى','مبنى 12، شقة 3'),('نقطة تجمع الذهاب','بوابة المبنى')]: await a.get_by_label(label,exact=True).fill(value)
   async with g.expect_response(lambda r:'/rpc/cr_reply_transport' in r.url) as resp: await a.get_by_role('button',name='حفظ رد الابن',exact=True).click()
   assert (await resp.value).status==200
   await g.reload(); await g.get_by_role('article',name='استمرار '+name,exact=True).wait_for()
   print('PASS guardian saves complete subscription',duration)
  a=g.get_by_role('article',name='استمرار طالب النقل الرئيسي',exact=True)
  assert await a.get_by_label('تفاصيل المبنى').input_value()=='مبنى 12، شقة 3'
  await a.get_by_label('مدة الاشتراك').scroll_into_view_if_needed();await g.screenshot(path=str(out/'1_guardian_details_mobile.png'))
  print('PASS mobile saved address and year duration survive reload')
  o=await (await b.new_context()).new_page();await sign_in(o,'http://localhost:8080',f['creds']['owner'],f['pw'],'/app/transport?tab=requests')
  a=o.get_by_role('article',name='طلب مواصلات طالب النقل الرئيسي',exact=True);await a.wait_for();assert await a.get_by_text('سنة كاملة',exact=True).is_visible();assert await a.get_by_text('مبنى 12، شقة 3',exact=True).is_visible()
  await a.get_by_label('ملاحظة طالب النقل الرئيسي').fill('تمت مراجعة العنوان والمسار')
  await a.get_by_role('button',name='حفظ الملاحظة',exact=True).click();await o.get_by_role('alertdialog').get_by_role('button',name='تأكيد',exact=True).click();await a.get_by_text('ملاحظة المدرسة: تمت مراجعة العنوان والمسار',exact=True).wait_for()
  print('PASS school adds an attributed note to full request')
  a=o.get_by_role('article',name='طلب مواصلات طالب الرفض',exact=True)
  await a.get_by_label('ملاحظة طالب الرفض').fill('الطلب لا يناسب المسار')
  await a.get_by_role('button',name='رفض الطلب',exact=True).click();await o.get_by_role('alertdialog').get_by_role('button',name='تأكيد',exact=True).click()
  await o.get_by_label('حالة طلب المواصلات').select_option('rejected');await o.get_by_text('ملاحظة المدرسة: الطلب لا يناسب المسار',exact=True).wait_for();await o.screenshot(path=str(out/'2_rejected_request.png'))
  print('PASS school rejects request with visible reason')
  await g.reload();await g.get_by_text('سبب رفض المواصلات: الطلب لا يناسب المسار',exact=True).wait_for();print('PASS guardian sees rejection reason')
  await b.close()
asyncio.run(main())
