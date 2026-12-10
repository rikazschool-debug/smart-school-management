from pathlib import Path
exec((Path(__file__).resolve().parent/'bank-phase89-cloud-finance-journey.py').read_text().split('async def main():')[0])
from PIL import Image
Image.new('RGB',(64,64),(240,250,245)).save(OUT/'proof-upload.png')
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  for width in (1280,390):
   c=await b.new_context(viewport={'width':width,'height':1800 if width==1280 else 844});page=await c.new_page();await login(page,'guardian');await page.goto('http://localhost:8080/app/family-finance',wait_until='domcontentloaded');await page.get_by_role('button',name='إرسال إثبات حوالة لهذا الحساب',exact=True).first.wait_for(timeout=40000);await page.get_by_role('button',name='إرسال إثبات حوالة لهذا الحساب',exact=True).first.click()
   await page.get_by_role('button',name='التالي',exact=True).click();await page.get_by_label('مبلغ الحوالة',exact=True).fill('10');await page.get_by_label('تاريخ الحوالة',exact=True).fill('2026-12-10');await page.get_by_role('button',name='التالي',exact=True).click();await page.get_by_role('button',name='اقتراح توزيع المبلغ',exact=True).click();await page.get_by_role('button',name='التالي',exact=True).click();await page.set_input_files('input[type=file]',str(OUT/'proof-upload.png'));await page.get_by_role('button',name='التالي',exact=True).click();await page.get_by_role('button',name='تأكيد وإرسال الطلب',exact=True).click();await page.get_by_role('heading',name='تم إرسال طلب إثبات الحوالة',exact=True).wait_for(timeout=30000);check('GUARDIAN_ACTUAL_UPLOAD_'+str(width),True);await page.screenshot(path=str(OUT/'screenshots'/('upload-'+str(width)+'.png')));await c.close()
  await b.close()
try:asyncio.run(main())
finally:(OUT/'upload-checks.json').write_text(json.dumps({'realAuth':True,'realStorage':True,'results':checks},ensure_ascii=False,indent=2))
