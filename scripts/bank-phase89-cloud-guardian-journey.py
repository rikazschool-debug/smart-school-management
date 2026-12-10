from pathlib import Path
exec((Path(__file__).resolve().parent/'bank-phase89-cloud-finance-journey.py').read_text().split('async def main():')[0])
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  for width in (1280,390):
   c=await b.new_context(accept_downloads=True,viewport={'width':width,'height':1800 if width==1280 else 844});page=await c.new_page();await login(page,'guardian')
   await page.goto('http://localhost:8080/app/family-finance',wait_until='domcontentloaded');await page.get_by_text('الحسابات البنكية والحوالات',exact=True).first.wait_for(timeout=40000)
   await page.get_by_text('متابعة الحوالات البنكية',exact=True).click();await page.get_by_label('بحث في الحوالات').fill('FINAL-LATE');await page.get_by_role('button',name='التفاصيل',exact=True).click();await page.get_by_role('button',name='تنزيل الملخص الموحد',exact=True).wait_for(timeout=20000)
   async with page.expect_download() as dl:await page.get_by_role('button',name='تنزيل الملخص الموحد',exact=True).click()
   path=OUT/('guardian-'+str(width)+'.pdf');await (await dl.value).save_as(str(path));check('GUARDIAN_RECEIPTS_PDF_'+str(width),path.stat().st_size>1000);await page.screenshot(path=str(OUT/'screenshots'/('guardian-'+str(width)+'.png')));await c.close()
  await b.close()
try:asyncio.run(main())
finally:(OUT/'guardian-checks.json').write_text(json.dumps({'realAuth':True,'results':checks},ensure_ascii=False,indent=2))
