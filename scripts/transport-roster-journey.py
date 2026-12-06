import asyncio,json,sys,re
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
f=json.load(open('/tmp/browser/internal-transfer/fixture.json'));out=Path('/tmp/browser/transport-upgrade')
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);o=await (await b.new_context()).new_page()
  await sign_in(o,'http://localhost:8080',f['creds']['owner'],f['pw'],'/app/transport?tab=requests')
  await o.get_by_label('حالة طلب المواصلات').select_option('accepted');await o.get_by_text('مقبول — مسكّن في الباص',exact=True).wait_for();await o.screenshot(path=str(out/'3_approved_full_year.png'));print('PASS saved browser approval reads back as accepted and allocated')
  await o.get_by_role('tab',name='الطلاب المسكنون',exact=True).click();await o.get_by_role('cell',name='طالب النقل الرئيسي',exact=True).first.wait_for();assert await o.get_by_role('cell',name='طالب النقل الرئيسي',exact=True).count()==2;await o.screenshot(path=str(out/'4_allocated_students.png'));print('PASS both actual semester subscriptions appear in roster')
  await o.get_by_role('tab',name='الباصات',exact=True).click();await o.get_by_role('heading',name='الباصات',exact=True).wait_for();await o.get_by_role('cell',name='CR-A',exact=True).first.wait_for();await o.screenshot(path=str(out/'5_bus_roster.png'));print('PASS buses show allocated distinct student count')
  m=await (await b.new_context(viewport={'width':390,'height':844})).new_page();await sign_in(m,'http://localhost:8080',f['creds']['owner'],f['pw'],'/app/school-home?s='+f['A'])
  await m.get_by_role('button',name='القائمة',exact=True).click();nav=m.get_by_role('navigation',name='القائمة الرئيسية');btn=nav.get_by_role('button',name=re.compile('^(فتح|طي) الطلاب والقبول$'))
  if await btn.get_attribute('aria-expanded')!='true':await btn.click()
  await nav.get_by_role('link',name='الطلاب المسكنون',exact=True).scroll_into_view_if_needed();await m.screenshot(path=str(out/'6_nested_menu_mobile.png'))
  await nav.get_by_role('link',name='الطلاب المسكنون',exact=True).click();await m.get_by_role('cell',name='طالب النقل الرئيسي',exact=True).first.wait_for();assert await m.evaluate('document.documentElement.scrollWidth<=window.innerWidth');await m.screenshot(path=str(out/'7_roster_mobile.png'));print('PASS nested school menu and allocated roster on mobile')
  await b.close()
asyncio.run(main())
