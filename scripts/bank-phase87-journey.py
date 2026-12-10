import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright
F=Path('/tmp/browser/bank87/fixture.json')
async def main():
 f=json.loads(F.read_text())
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  context=await browser.new_context()
  page=await context.new_page()
  errors=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  await page.goto('http://localhost:8080',wait_until='domcontentloaded')
  await page.evaluate('([key,value])=>localStorage.setItem(key,value)',['sb-czoaudsfbinpkwqsmhrd-auth-token',json.dumps(f['session'])])
  await page.goto('http://localhost:8080/app/banking?tab=connections',wait_until='networkidle')
  await page.get_by_role('button',name='المزامنة والمراقبة',exact=True).click()
  dialog=page.get_by_role('dialog')
  await dialog.get_by_role('button',name='مزامنة الآن',exact=True).wait_for()
  await page.wait_for_timeout(800)
  assert not await dialog.get_by_role('button',name='مزامنة الآن',exact=True).is_disabled()
  await page.screenshot(path='/tmp/browser/bank87/screenshots/1_monitor.png')
  await dialog.get_by_role('button',name='مزامنة الآن',exact=True).click()
  await page.get_by_text('مكتملة',exact=True).last.wait_for()
  await page.wait_for_timeout(1500)
  assert await dialog.get_by_role('row').count()>=2
  await page.screenshot(path='/tmp/browser/bank87/screenshots/2_synced.png')
  await dialog.get_by_role('tab',name='سجل التشغيل',exact=True).click()
  assert await dialog.get_by_text('completed',exact=False).count()>0
  await dialog.get_by_role('tab',name='إشعارات مقبولة',exact=True).click()
  assert await dialog.get_by_text('حركات: 1').count()>0
  await dialog.get_by_role('tab',name='التنبيهات',exact=True).click()
  assert await dialog.get_by_text('قرب انتهاء الشهادة',exact=False).count()>0
  await page.screenshot(path='/tmp/browser/bank87/screenshots/3_alerts.png')
  await context.close()
  context=await browser.new_context(viewport={'width':390,'height':844})
  page=await context.new_page()
  await page.goto('http://localhost:8080',wait_until='domcontentloaded')
  await page.evaluate('([key,value])=>localStorage.setItem(key,value)',['sb-czoaudsfbinpkwqsmhrd-auth-token',json.dumps(f['session'])])
  await page.goto('http://localhost:8080/app/banking?tab=connections',wait_until='networkidle')
  await page.get_by_role('button',name='المزامنة والمراقبة',exact=True).click()
  dialog=page.get_by_role('dialog')
  await dialog.get_by_role('button',name='مزامنة الآن',exact=True).wait_for()
  await page.wait_for_timeout(800)
  bounds=await dialog.bounding_box()
  assert bounds and bounds['x']>=0 and bounds['x']+bounds['width']<=390
  dimensions=await page.evaluate('({w:innerWidth,body:document.body.scrollWidth})')
  assert dimensions['body']<=dimensions['w']
  await page.screenshot(path='/tmp/browser/bank87/screenshots/4_mobile.png')
  print(json.dumps({'url':page.url,'manual_pull':'read_back_in_jobs','tabs':['events','accepted','alerts'],'mobile':dimensions,'page_errors':errors},ensure_ascii=False))
  await browser.close()
asyncio.run(main())
