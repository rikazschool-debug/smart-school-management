# Test-only Wafeq browser journey; needs phase03-e2e --keep and always teardown afterward.
import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
F=json.load(open('/tmp/browser/wafeq-phase03/fixture.json'));D=Path('/tmp/browser/wafeq-phase03-check');expect.set_options(timeout=15000)
checks=[]
async def main():
 async with async_playwright() as p:
  b=await p.chromium.launch(headless=True)
  c=await b.new_context(viewport={'width':1280,'height':1800},locale='ar',storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8080','localStorage':[{'name':'sb-czoaudsfbinpkwqsmhrd-auth-token','value':json.dumps(F['users']['owner']['session'])}]}]})
  page=await c.new_page();errs=[];external=[];page.on('pageerror',lambda e:errs.append(str(e)));page.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
  async def block(route):
   external.append(route.request.url);await route.abort()
  await c.route('https://api.wafeq.com/**',block);await c.route('https://app.wafeq.com/**',block)
  def done(n):checks.append(n);print('PASS',n,flush=True)
  try:
   await page.goto('http://localhost:8080/app/integrations?tab=services&svc=wafeq',wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='مساحة وافق',exact=True)).to_be_visible()
   nav=page.get_by_role('navigation',name='أقسام وافق',exact=True)
   await expect(nav).to_be_visible();done('workspace opens in the existing integrations center')
   sections=['نظرة عامة','إعدادات الاتصال','المنشآت والمدارس','الحسابات ومراكز التكلفة','العملاء والخدمات والرسوم','طرق السداد والضرائب','السياسات D01–D23','المزامنة والمطابقة','العمليات','التدقيق']
   for i,name in enumerate(sections):
    button=nav.get_by_role('button',name=name,exact=True);await button.click();await expect(button).to_have_attribute('aria-current','page');done('section '+name)
    if name=='السياسات D01–D23':await expect(page.get_by_text('غير محدد / غير معتمد',exact=True)).to_have_count(23);await expect(page.get_by_role('combobox',name='العميل المحاسبي',exact=True)).to_be_visible();done('all 23 policy decisions are unapproved and have explicit fields')
    if name=='العمليات':
     await expect(page.get_by_text('عدد النتائج: 2001',exact=True)).to_be_visible()
     await page.get_by_label('من تاريخ',exact=True).fill('2026-12-13');await expect(page.get_by_text('عدد النتائج: 1',exact=True)).to_be_visible();done('date filter narrows original synthetic preview')
     async with page.expect_download() as d:
      await page.get_by_role('button',name='تصدير صفحة النتائج Excel',exact=True).click()
     download=await d.value;await download.save_as(D/'export.xlsx');done('Excel download succeeds')
     await page.get_by_role('combobox',name='المصدر المالي',exact=True).select_option('students');await page.get_by_label('معرف السجل في ركاز',exact=True).fill(F['student']);await page.get_by_role('button',name='معاينة المصدر المحفوظ',exact=True).click();await expect(page.get_by_role('status').filter(has_text='حُفظت معاينة اختبارية')).to_be_visible();done('server-derived contact preview has no financial send')
     card=page.get_by_role('article').filter(has_text=F['student']);await expect(card).to_have_count(1)
     await card.get_by_role('button',name='تشغيل محاكاة آمنة',exact=True).click();await expect(page.get_by_role('status').filter(has_text='نتيجة اصطناعية فقط')).to_be_visible();await expect(card.get_by_text('حالة الإرسال الحقيقي: محظور',exact=True)).to_be_visible();done('simulation outcome remains explicitly synthetic')
     await page.screenshot(path=str(D/'operations-desktop.png'))
   await page.screenshot(path=str(D/'audit-desktop.png'))
   await nav.get_by_role('button',name='العمليات',exact=True).click();await expect(page.get_by_role('combobox',name='المصدر المالي',exact=True)).to_be_visible();await page.set_viewport_size({'width':390,'height':844});await expect(page.get_by_role('button',name='معاينة المصدر المحفوظ',exact=True)).to_be_visible()
   if not await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'):raise AssertionError('mobile overflow')
   await page.get_by_role('heading',name='معاينة الترحيل — محاكاة فقط',exact=True).scroll_into_view_if_needed();await page.screenshot(path=str(D/'operations-mobile.png'));done('390px mobile has no horizontal overflow')
   body=await page.locator('body').inner_text();assert 'synthetic-never-sent' not in body;assert not external;assert not errs,errs;done('no secret, Wafeq request, console or runtime error')
   json.dump({'passed':len(checks),'checks':checks,'errors':errs,'externalCalls':external},open(D/'results.json','w'),ensure_ascii=False,indent=2)
  except Exception:
   print('URL',page.url);print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(D/'failure.png'));raise
  finally:await b.close()
asyncio.run(main())
