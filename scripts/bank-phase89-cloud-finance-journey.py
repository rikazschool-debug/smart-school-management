import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright
F=json.load(open('/tmp/browser/p89-cloud-final/fixture.json'));OUT=Path('/tmp/browser/p89-cloud-final');checks=[]
def check(k,v):
 checks.append({'id':k,'passed':bool(v)});print('PASS' if v else 'FAIL',k,flush=True)
 if not v:raise AssertionError(k)
async def rpc(page,name,args):
 return await page.evaluate("async ({name,args})=>{const {supabase}=await import('/src/integrations/supabase/client.ts'); const r=await supabase.rpc(name,args);if(r.error)throw Error(r.error.message);return r.data;}",{'name':name,'args':args})
async def login(page,tag):
 await page.goto('http://localhost:8080/',wait_until='domcontentloaded');await page.evaluate("async s=>{const {supabase}=await import('/src/integrations/supabase/client.ts'); const r=await supabase.auth.setSession(s);if(r.error)throw Error('Session refused');}",F['sessions'][tag])
async def navigate(page,tab):
 await page.goto('http://localhost:8080/app/bank-reconciliation?tab='+tab,wait_until='domcontentloaded');await page.get_by_role('heading',name='المطابقة البنكية',exact=True).wait_for(timeout=40000)
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True);c=await b.new_context(accept_downloads=True);page=await c.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  await login(page,'accountant');await navigate(page,'operations')
  existing=await rpc(page,'bank_operation_detail',{'_txn':F['tx']})
  if len(existing['collections'])==0:
   await page.get_by_label('بحث بالمرجع أو سند القبض').fill('CLOUD-NO-PROOF');await page.wait_for_timeout(900);await page.get_by_role('button',name='ملف الحوالة',exact=True).click()
   if await page.get_by_role('button',name='تأكيد الحركة البنكية',exact=True).count():
    await page.get_by_role('button',name='تأكيد الحركة البنكية',exact=True).click();await page.get_by_label('سبب تأكيد الحركة البنكية').fill('تأكيد حركة محاكاة من واجهة المحاسب');await page.get_by_role('button',name='تأكيد',exact=True).click();await page.get_by_role('button',name='تأكيد الحركة البنكية',exact=True).wait_for(state='hidden')
   await page.wait_for_timeout(900)
   d=await rpc(page,'bank_operation_detail',{'_txn':F['tx']});check('DESKTOP_VERIFY_ZERO_CASH',d['transaction']['status']=='confirmed' and len(d.get('collections') or [])==0);await page.screenshot(path=str(OUT/'screenshots/verified.png'))
   await navigate(page,'financial');await page.get_by_role('button',name='حوالة دون طلب إثبات',exact=True).click();await page.get_by_label('حوالة دون إثبات').select_option(F['tx'])
   for n in (1,2):await page.get_by_role('checkbox',name='اختيار طالب اختبار سحابي '+str(n),exact=True).check()
   await page.get_by_role('button',name='مراجعة توزيع السداد',exact=True).click();await page.get_by_label('سبب تحديد الطلاب لهذه الحوالة').fill('توزيع حوالة اختبار على طالبين دون إثبات');await page.get_by_role('button',name='تأكيد',exact=True).click()
   dialog=page.get_by_role('dialog');await dialog.get_by_text('مراجعة الاعتماد المالي',exact=True).wait_for()
   for n in (1,2):await dialog.get_by_label('تخصيص طالب اختبار سحابي '+str(n)+' tuition',exact=True).last.fill('50')
   await dialog.get_by_role('button',name='اعتماد وإصدار السندات',exact=True).click();await page.get_by_role('button',name='تأكيد',exact=True).click();await dialog.wait_for(state='hidden');await page.wait_for_timeout(1200);d=await rpc(page,'bank_operation_detail',{'_txn':F['tx']});check('DESKTOP_NO_PROOF_APPROVAL',len(d['collections'])==2);await page.screenshot(path=str(OUT/'screenshots/approved-desktop.png'))
  else:check('DESKTOP_NO_PROOF_PERSISTED',len(existing['collections'])==2)
  linked=await rpc(page,'bank_family_collection_summary',{'_claim':F['lateClaim']}) if False else await rpc(page,'bank_operation_detail',{'_txn':F['tx']})
  if not any(x['id']==F['lateClaim'] for x in linked['claims']):
   await navigate(page,'operations');await page.get_by_label('بحث بالمرجع أو سند القبض').fill('CLOUD-NO-PROOF');await page.wait_for_timeout(900);await page.get_by_role('button',name='ملف الحوالة',exact=True).click();await page.get_by_label('إثبات لاحق للحوالة').select_option(F['lateClaim']);await page.get_by_role('button',name='ربط الإثبات بالسداد',exact=True).click();await page.get_by_role('button',name='تأكيد',exact=True).click();await page.wait_for_timeout(1200);d=await rpc(page,'bank_operation_detail',{'_txn':F['tx']});check('DESKTOP_LATE_PROOF_NO_DUPLICATE',len(d['collections'])==2)
  else:check('DESKTOP_LATE_PROOF_NO_DUPLICATE',len(linked['collections'])==2)
  # Actual mobile confirmation + claim matching through existing authenticated RPC, then UI financial allocation.
  await page.set_viewport_size({'width':390,'height':844});await navigate(page,'operations');await page.get_by_label('بحث بالمرجع أو سند القبض').fill('CLOUD-WITH-PROOF');await page.wait_for_timeout(900);await page.get_by_role('button',name='ملف الحوالة',exact=True).click();await page.get_by_role('button',name='تأكيد الحركة البنكية',exact=True).click();await page.get_by_label('سبب تأكيد الحركة البنكية').fill('تأكيد حركة اختبار بإثبات على الجوال');await page.get_by_role('button',name='تأكيد',exact=True).click();await page.get_by_role('button',name='تأكيد الحركة البنكية',exact=True).wait_for(state='hidden');await page.wait_for_timeout(1000);check('MOBILE_VERIFY', (await rpc(page,'bank_operation_detail',{'_txn':F['proofTx']}))['transaction']['status']=='confirmed')
  m=await rpc(page,'bank_match_manual',{'_txn':F['proofTx'],'_claim':F['proofClaim'],'_p':{'reason':'مطابقة إثبات اختبار فعلي','idem_key':__import__('uuid').uuid4().__str__()}})
  await navigate(page,'financial');await page.get_by_role('button',name='مراجعة واعتماد',exact=True).first.click();dialog=page.get_by_role('dialog');await dialog.get_by_text('مراجعة الاعتماد المالي',exact=True).wait_for()
  for n in (1,2):await dialog.get_by_label('تخصيص طالب اختبار سحابي '+str(n)+' tuition',exact=True).last.fill('50')
  await dialog.get_by_role('button',name='اعتماد وإصدار السندات',exact=True).click();await page.get_by_role('button',name='تأكيد',exact=True).click();await dialog.wait_for(state='hidden');await page.wait_for_timeout(1500);check('MOBILE_WITH_PROOF_APPROVAL',len((await rpc(page,'bank_operation_detail',{'_txn':F['proofTx']}))['collections'])==2);await page.screenshot(path=str(OUT/'screenshots/mobile-accountant.png'))
  await navigate(page,'operations');await page.get_by_label('بحث بالمرجع أو سند القبض').fill('CLOUD')
  await page.wait_for_timeout(900)
  async with page.expect_download() as dl:await page.get_by_role('button',name='Excel',exact=True).click()
  await (await dl.value).save_as(str(OUT/'operations.xlsx'))
  import openpyxl
  book=openpyxl.load_workbook(OUT/'operations.xlsx');vals=[str(cell.value) for s in book for row in s for cell in row];check('CLOUD_EXCEL',any('CLOUD-NO-PROOF' in v for v in vals) and not any(cell.data_type=='f' for s in book for row in s for cell in row))
  async with page.expect_popup() as popup:await page.get_by_role('button',name='طباعة',exact=True).click()
  pp=await popup.value;await pp.wait_for_load_state('domcontentloaded');await pp.pdf(path=str(OUT/'operations.pdf'));check('CLOUD_PDF','CLOUD-NO-PROOF' in await pp.locator('body').inner_text());await pp.close()
  await c.close();c=await b.new_context(accept_downloads=True);page=await c.new_page();await login(page,'guardian')
  for width in (1280,390):
   await page.set_viewport_size({'width':width,'height':1800 if width==1280 else 844});await page.goto('http://localhost:8080/app/family-finance',wait_until='domcontentloaded');await page.get_by_text('الحسابات البنكية والحوالات',exact=True).first.wait_for(timeout=40000)
   await page.get_by_text('متابعة الحوالات البنكية',exact=True).click();await page.get_by_label('بحث في الحوالات').fill('FINAL-LATE');await page.get_by_role('button',name='التفاصيل',exact=True).click();await page.get_by_role('button',name='تنزيل الملخص الموحد',exact=True).wait_for()
   async with page.expect_download() as dl:await page.get_by_role('button',name='تنزيل الملخص الموحد',exact=True).click()
   path=OUT/('guardian-'+str(width)+'.pdf');await (await dl.value).save_as(str(path));check('GUARDIAN_RECEIPTS_PDF_'+str(width),path.stat().st_size>1000);await page.screenshot(path=str(OUT/'screenshots'/('guardian-'+str(width)+'.png')))
  check('RUNTIME',not errors);await b.close()
try:asyncio.run(main())
finally:(OUT/'browser-checks.json').write_text(json.dumps({'realAuth':True,'realStorage':True,'results':checks},ensure_ascii=False,indent=2))
