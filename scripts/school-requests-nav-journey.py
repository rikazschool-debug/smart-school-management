import asyncio,json,sys,re
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
f=json.load(open('/tmp/browser/internal-transfer/fixture.json'))
out=Path('/tmp/browser/school-requests-nav'); checks=0
async def check(name,ok):
 global checks
 assert ok,name
 checks+=1; print('PASS',name)
async def menu(page,mobile,group):
 if mobile: await page.get_by_role('button',name='القائمة',exact=True).click()
 nav=page.get_by_role('navigation',name='القائمة الرئيسية',exact=True)
 btn=nav.get_by_role('button',name=re.compile('^(فتح|طي) '+group+'$'))
 if await btn.get_attribute('aria-expanded')!='true': await btn.click()
 return nav
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  guardian=await (await b.new_context()).new_page()
  await sign_in(guardian,'http://localhost:8080',f['creds']['guardian'],f['pw'],'/app/family-requests')
  await guardian.get_by_role('button',name='طلب جديد',exact=True).click()
  dialog=guardian.get_by_role('dialog')
  await dialog.locator('select').nth(0).select_option(f['S1'])
  await dialog.locator('select').nth(1).select_option('other')
  await dialog.get_by_role('textbox').fill('طلب تجريبي للتحقق من تنظيم الطلبات في لوحة المدرسة')
  await dialog.get_by_role('button',name='تقديم الطلب',exact=True).click()
  confirm=guardian.get_by_role('alertdialog')
  await confirm.get_by_role('button',name='تأكيد',exact=True).click()
  await guardian.get_by_role('cell',name='طالب النقل الرئيسي',exact=True).first.wait_for()
  await check('guardian retains self-service and creates a real test request',True)
  for mobile in [False,True]:
   for role in ['pa','owner']:
    ctx=await b.new_context(**({'viewport':{'width':390,'height':844}} if mobile else {})); page=await ctx.new_page()
    start='/app/school-home?s='+f['A'] if role=='owner' else '/app/admissions'
    await sign_in(page,'http://localhost:8080',f['creds'][role],f['pw'],start)
    nav=await menu(page,mobile,'طلبات ولي الأمر')
    await page.screenshot(path=str(out/f'{role}_{mobile}_menu.png'))
    await nav.get_by_role('link',name='الطلبات',exact=True).click()
    await page.get_by_role('cell',name='طالب النقل الرئيسي',exact=True).first.wait_for()
    await check(f'{role}/{mobile}: school request menu opens the real guardian request', '/app/family-requests' in page.url and 'tab=requests' in page.url)
    await check(f'{role}/{mobile}: staff screen never exposes guardian create button', await page.get_by_role('button',name='طلب جديد',exact=True).count()==0)
    nav=await menu(page,mobile,'طلبات ولي الأمر')
    await nav.get_by_role('link',name='رغبات الاستمرار',exact=True).click()
    await page.get_by_role('cell',name='يرغب في الاستمرار',exact=True).wait_for()
    await check(f'{role}/{mobile}: wishes open saved students from the same section','tab=continuation' in page.url)
    await page.reload(); await page.get_by_role('cell',name='يرغب في النقل',exact=True).wait_for()
    await check(f'{role}/{mobile}: refresh retains wishes and saved choices',True)
    await page.screenshot(path=str(out/f'{role}_{mobile}_wishes.png'))
    if role=='owner':
     await page.goto('http://localhost:8080/app/school-home?s='+f['A'])
     nav=await menu(page,mobile,'المواصلات')
     await nav.get_by_role('link',name='طلبات المواصلات',exact=True).click()
     await page.get_by_text('طالب الرفض',exact=True).wait_for()
     await check(f'{role}/{mobile}: separate transport section opens the saved queue','/app/transport' in page.url)
     await page.screenshot(path=str(out/f'{role}_{mobile}_transport.png'))
    if mobile: await check(f'{role}: phone has no page-wide horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'))
    await ctx.close()
  print('RESULT',checks); await b.close()
asyncio.run(main())
