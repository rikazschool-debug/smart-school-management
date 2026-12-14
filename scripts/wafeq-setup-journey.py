import asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect
D = Path('/tmp/browser/wafeq-setup')
F = json.loads((D / 'fixture.json').read_text())
expect.set_options(timeout=25000)
async def main():
 async with async_playwright() as p:
  browser = await p.chromium.launch(headless=True)
  context = await browser.new_context(viewport={'width':1280,'height':1800}, locale='ar', storage_state={'cookies':[], 'origins':[{'origin':'http://localhost:8080','localStorage':[{'name':'sb-czoaudsfbinpkwqsmhrd-auth-token','value':json.dumps(F['ownerSession'])}]}]})
  page = await context.new_page(); errors=[]; external=[]; bad=[]; checks=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
  page.on('response',lambda r:bad.append(f'{r.status} {r.url}') if r.status>=400 else None)
  async def block(route): external.append(route.request.url); await route.abort()
  await context.route('https://api.wafeq.com/**',block); await context.route('https://app.wafeq.com/**',block)
  def done(name): checks.append(name); print('PASS',name,flush=True)
  async def choose(label, search, option):
   await page.get_by_role('button',name=label,exact=True).click()
   await page.get_by_role('textbox',name=f'بحث في {label}',exact=True).fill(search)
   item=page.get_by_role('option',name=re.compile(option))
   await expect(item).to_be_visible(); await item.get_by_role('button').click()
  async def confirm(reason=None):
   dialog=page.get_by_role('alertdialog'); await expect(dialog).to_be_visible()
   if reason is not None: await dialog.get_by_role('textbox').fill(reason)
   await dialog.get_by_role('button',name='تأكيد',exact=True).click()
  try:
   await page.goto(f"http://localhost:8080/app/finance?v=wafeq&wf_tab=accounts&wf_connection={F['connection']}",wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='التعيينات المحفوظة',exact=True)).to_be_visible()
   await expect(page.get_by_text('الرسوم الدراسية',exact=True).first).to_be_visible(); done('saved mappings table shows source names and approval states')
   await choose('المصدر في ركاز','رسوم النقل','رسوم النقل')
   await choose('حساب الإيراد','Other Charges','رسوم أخرى')
   await choose('ضريبة المبيعات','VAT on Sales','ضريبة القيمة المضافة على المبيعات')
   done('search selects actual fee, revenue account and sales tax by bilingual names')
   await page.get_by_role('checkbox',name=re.compile('راجعت الاختيارات')).check()
   await page.get_by_role('button',name='حفظ التعيين',exact=True).click(); await confirm()
   await expect(page.get_by_role('status').filter(has_text='تم تنفيذ الإجراء')).to_be_visible()
   row=page.locator('tr').filter(has_text='رسوم النقل').first
   await expect(row).to_be_visible(); await expect(row.get_by_text('معتمد',exact=True)).to_be_visible(); done('new approved mapping saves and reads back without IDs')
   await row.get_by_role('button',name='تعطيل',exact=True).click(); await confirm('تعطيل من رحلة المتصفح')
   await expect(page.get_by_role('status').filter(has_text='عُطّل التعيين مؤقتًا')).to_be_visible()
   await expect(row.get_by_text('معطّل مؤقتًا',exact=True)).to_be_visible(); done('temporary disable updates the saved row')
   await row.get_by_role('button',name='إعادة تفعيل',exact=True).click(); await confirm()
   await expect(page.get_by_role('status').filter(has_text='أُعيد تفعيل التعيين')).to_be_visible(); done('re-enable restores the same mapping')
   await page.screenshot(path=str(D/'mappings-desktop.png'))
   nav=page.get_by_role('navigation',name='أقسام التكامل المحاسبي',exact=True)
   await nav.get_by_role('button',name='طرق السداد والضرائب',exact=True).click()
   await expect(page.get_by_text('ضريبة القيمة المضافة على المبيعات',exact=True).first).to_be_visible()
   await expect(page.get_by_text('VAT on Sales',exact=True).first).to_be_visible(); done('tax list shows Arabic and original names')
   await page.goto(f"http://localhost:8080/app/integrations?tab=services&svc=wafeq&wf_tab=schools&wf_connection={F['connection']}",wait_until='domcontentloaded')
   await expect(page.get_by_role('heading',name='المدارس والفروع المرتبطة',exact=True)).to_be_visible()
   await expect(page.get_by_text('مدارس غير مرتبطة:',exact=False)).to_be_visible(); done('school-link table and unlinked summary are visible')
   await page.goto(f"http://localhost:8080/app/finance?v=wafeq&wf_tab=overview&wf_connection={F['connection']}",wait_until='domcontentloaded')
   await expect(page.get_by_role('progressbar',name='نسبة اكتمال الإعداد')).to_be_visible()
   await expect(page.get_by_text('العناصر الناقصة',exact=True)).to_be_visible(); done('completion percentage and missing elements are visible')
   body=await page.locator('body').inner_text()
   assert 'acc_' not in body and 'tax_' not in body and 'br_' not in body; done('long provider IDs are absent from the interface')
   await page.set_viewport_size({'width':390,'height':844})
   assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'); done('phone layout has no horizontal page overflow')
   await page.screenshot(path=str(D/'setup-mobile.png'))
   assert not errors,errors; assert not external,external; assert not bad,bad
   done('no browser errors, failed requests or external Wafeq calls')
   (D/'browser-results.json').write_text(json.dumps({'passed':len(checks),'checks':checks,'errors':errors,'external':external,'badResponses':bad},ensure_ascii=False,indent=2))
  except Exception:
   print('FAILED_URL',page.url); print('BAD',bad); print(await page.locator('body').aria_snapshot()); await page.screenshot(path=str(D/'browser-failure.png')); raise
  finally: await browser.close()
asyncio.run(main())
