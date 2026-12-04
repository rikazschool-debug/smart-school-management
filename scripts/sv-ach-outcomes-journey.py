import asyncio,json,sys
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright,expect
FX=json.load(open('/tmp/browser/svach/fixture.json'))
BASE='http://localhost:8080'
OUT=Path('/tmp/browser/sv-outcomes')
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True)
  for who in ['sup','owner','pr','t1']:
   ctx=await browser.new_context(viewport={'width':390,'height':844} if who=='t1' else {'width':1280,'height':1800})
   page=await ctx.new_page(); errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   await sign_in(page,BASE,FX['users'][who],FX['pw'],'/app/supervision?tab=outcomes&lo=documents')
   section=page.get_by_role('region',name='سجلات التحصيل',exact=True)
   await expect(section).to_be_visible(timeout=45000)
   rows=section.locator('tbody tr'); n=await rows.count()
   assert n>=8,(who,n)
   assert await section.get_by_label('نموذج التحصيل').locator('option').count()==9
   if who=='sup':
    await section.get_by_label('نموذج التحصيل').select_option('achievement_diagnosis')
    await expect(rows).to_have_count(1)
    async with page.expect_download() as d:
     await page.get_by_role('button',name='تصدير سجلات التحصيل Excel',exact=True).click()
    await (await d.value).save_as(str(OUT/'diagnosis.xlsx'))
    async with page.expect_download(timeout=120000) as pdf:
     await page.get_by_role('button',name='تصدير سجلات التحصيل PDF',exact=True).click()
    await (await pdf.value).save_as(str(OUT/'diagnosis.pdf'))
    await page.screenshot(path=str(OUT/'1_supervisor_documents.png'))
    await section.get_by_role('button',name='فتح المصدر:',exact=False).click()
    await expect(page).to_have_url(__import__('re').compile('tab=records.*id='))
    await expect(page.get_by_role('heading',name='سجل التشخيص وتصنيف الطلاب',exact=True)).to_be_visible()
    assert '38' in await page.locator('body').inner_text()
    await page.screenshot(path=str(OUT/'2_diagnosis_source.png'))
    await page.get_by_role('link',name='سجلات التحصيل في نواتج التعلم').click()
    await expect(section).to_be_visible()
   if who=='owner':
    opts=section.get_by_label('مدرسة سجلات التحصيل').locator('option')
    assert await opts.count()==2
    assert FX['school_b'] not in await opts.evaluate_all('(xs)=>xs.map(x=>x.value)')
    await section.get_by_label('مدرسة سجلات التحصيل').select_option(FX['school'])
    assert await rows.count()>=8
    await page.screenshot(path=str(OUT/'3_owner_school_filter.png'))
   if who in ['sup','pr','t1']:
    vals=await section.get_by_label('مدرسة سجلات التحصيل').locator('option').evaluate_all('(xs)=>xs.map(x=>x.value)')
    assert FX['school_b'] not in vals
   if who=='t1':
    overflow=await page.evaluate('document.documentElement.scrollWidth>window.innerWidth')
    assert await section.evaluate('(x)=>x.clientWidth<=window.innerWidth')
    assert await page.locator('main').evaluate('(x)=>x.scrollWidth==x.clientWidth')
    await page.screenshot(path=str(OUT/'4_teacher_phone.png'))
   assert not errors,errors
   print('PASS',who,'documents, school scope, source access; rows',n)
   await ctx.close()
  await browser.close()
asyncio.run(main())
