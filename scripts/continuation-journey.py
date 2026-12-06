import asyncio,json,sys,re
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
f=json.load(open('/tmp/browser/internal-transfer/fixture.json')); out=Path('/tmp/browser/continuation'); count=0
async def check(name,ok):
 global count
 assert ok,name
 count+=1; print('PASS',name)
async def shot(page,name): await page.screenshot(path=str(out/(name+'.png')))
async def save(page,a):
 async with page.expect_response(lambda r: '/rpc/cr_reply' in r.url) as resp: await a.get_by_role('button',name='حفظ رد الابن',exact=True).click()
 r=await resp.value
 assert r.status==200,await r.text()
 await page.reload()
 await page.get_by_role('heading',name='تأكيد استمرار الأبناء',exact=True).wait_for()
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  pa=await (await b.new_context()).new_page()
  await sign_in(pa,'http://localhost:8080',f['creds']['pa'],f['pw'],'/app/admissions?tab=family_requests')
  await pa.get_by_role('tab',name='استمرار الطلاب للعام الجديد',exact=True).click()
  await pa.get_by_label('العام الدراسي الجديد',exact=True).select_option(f['nextA'])
  await pa.get_by_label('آخر موعد',exact=True).fill('2027-05-01T23:59')
  await pa.get_by_role('checkbox',name=re.compile('أول')).check(); await pa.get_by_role('checkbox',name='فتح استقبال الردود',exact=True).check()
  await pa.get_by_role('button',name='حفظ استقبال الردود',exact=True).click(); await pa.get_by_text('4 طالب',exact=False).wait_for()
  await check('school opens next-year responses and includes all four eligible students',await pa.get_by_role('cell',name='لم يردّ',exact=True).count()>=1)
  await shot(pa,'1_school_campaign')
  g=await (await b.new_context()).new_page(); await sign_in(g,'http://localhost:8080',f['creds']['guardian'],f['pw'],'/app/family-requests')
  await g.get_by_role('heading',name='تأكيد استمرار الأبناء',exact=True).wait_for(); await check('verified guardian sees three independent eligible children',await g.get_by_role('article').count()==3)
  for name,choice,transport in [('طالب النقل الرئيسي','stay','outbound'),('طالب الرفض','transfer','round_trip'),('طالب الإلغاء','leave','none')]:
   a=g.get_by_role('article',name='استمرار '+name,exact=True); await a.get_by_label('رغبة الاستمرار',exact=True).select_option(choice)
   if choice=='transfer': await a.get_by_label('المدرسة المستقبلة',exact=True).select_option(f['B'])
   if choice!='leave':
    await a.get_by_label('رغبة المواصلات',exact=True).select_option(transport); await a.get_by_label('نقطة تجمع الذهاب',exact=True).fill('نقطة الذهاب التجريبية')
    if transport=='round_trip': await a.get_by_label('نقطة نزول العودة',exact=True).fill('نقطة العودة المستقلة')
   await save(g,a)
   await check(name+' saves its independent choice',await g.get_by_role('article',name='استمرار '+name,exact=True).get_by_label('رغبة الاستمرار').input_value()==choice)
  a=g.get_by_role('article',name='استمرار طالب الرفض',exact=True); await a.get_by_text('طلب النقل',exact=False).wait_for()
  await check('transfer readback preserves independent directions and missing fees',await a.get_by_label('نقطة نزول العودة').input_value()=='نقطة العودة المستقلة' and await a.get_by_text('رسوم المواصلات غير مهيّأة بعد',exact=True).is_visible())
  await save(g,a); await shot(g,'2_guardian_desktop')
  a=g.get_by_role('article',name='استمرار طالب النقل الرئيسي',exact=True); await a.get_by_label('رغبة المواصلات').select_option('return'); await a.get_by_label('نقطة نزول العودة').fill('عودة فقط'); await save(g,a)
  a=g.get_by_role('article',name='استمرار طالب النقل الرئيسي',exact=True); await check('return-only saves without outbound point',await a.get_by_label('رغبة المواصلات').input_value()=='return' and await a.get_by_label('نقطة تجمع الذهاب').count()==0)
  await a.get_by_label('رغبة المواصلات').select_option('none'); await save(g,a)
  a=g.get_by_role('article',name='استمرار طالب النقل الرئيسي',exact=True); await check('no subscription saves without directional inputs',await a.get_by_label('رغبة المواصلات').input_value()=='none' and await a.get_by_label('نقطة نزول العودة').count()==0)
  await a.get_by_label('رغبة المواصلات').select_option('outbound'); await a.get_by_label('نقطة تجمع الذهاب').fill('الذهاب النهائي'); await save(g,a)
  await pa.reload(); await pa.get_by_role('tab',name='استمرار الطلاب للعام الجديد',exact=True).click(); await pa.get_by_text('4 طالب',exact=False).wait_for()
  await check('school sees stay/transfer/decline and one nonresponse',await pa.get_by_role('cell',name='يرغب في الاستمرار',exact=True).count()==1 and await pa.get_by_role('cell',name='يرغب في النقل',exact=True).count()==1 and await pa.get_by_role('cell',name='لا يرغب في الاستمرار',exact=True).count()==1 and await pa.get_by_role('cell',name='لم يردّ',exact=True).count()==1)
  await pa.get_by_label('تصفية رغبة الاستمرار').select_option('unanswered'); await check('nonresponse filter selects only the unanswered child',await pa.get_by_role('cell',name='طالب السعة',exact=True).count()==1 and await pa.get_by_role('cell',name='طالب النقل الرئيسي',exact=True).count()==0); await pa.get_by_label('تصفية رغبة الاستمرار').select_option(''); await shot(pa,'3_school_responses')
  pb=await (await b.new_context()).new_page(); await sign_in(pb,'http://localhost:8080',f['creds']['pb'],f['pw'],'/app/admissions?tab=transfers&dir=incoming'); await pb.get_by_role('cell',name='طالب الرفض',exact=True).wait_for(); await check('one request appears in receiving school incoming',await pb.get_by_role('cell',name='طالب الرفض',exact=True).count()==1); await shot(pb,'4_receiving_transfer')
  owner=await (await b.new_context()).new_page(); await sign_in(owner,'http://localhost:8080',f['creds']['owner'],f['pw'],'/app/transport'); await owner.get_by_role('heading',name='رغبات المواصلات للعام الجديد',exact=True).wait_for(); await owner.get_by_text('طالب الرفض',exact=True).wait_for(); await check('authorized transport queue sees two pending wishes',await owner.get_by_text('رغبة اشتراك — بانتظار التأكيد',exact=False).count()>=2); await shot(owner,'5_transport_pending')
  m=await (await b.new_context(viewport={'width':390,'height':844})).new_page(); await sign_in(m,'http://localhost:8080',f['creds']['guardian'],f['pw'],'/app/family-requests'); a=m.get_by_role('article',name='استمرار طالب الرفض',exact=True); await a.wait_for(); await a.scroll_into_view_if_needed(); await shot(m,'6_guardian_mobile')
  await check('phone readback preserves transfer without horizontal page overflow',await a.get_by_label('رغبة الاستمرار').input_value()=='transfer' and await m.evaluate('document.documentElement.scrollWidth<=window.innerWidth'))
  await check('declining child hides transport choices',await m.get_by_role('article',name='استمرار طالب الإلغاء',exact=True).get_by_label('رغبة المواصلات').count()==0)
  print('RESULT',count); await b.close()
asyncio.run(main())
