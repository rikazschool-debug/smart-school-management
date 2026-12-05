import asyncio,json,sys,secrets
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
F=json.load(open('/tmp/browser/payment-gateway/fixture.json')); B='http://localhost:8080'; OUT=Path('/tmp/browser/payment-gateway/evidence'); OUT.mkdir(parents=True,exist_ok=True)
ok=bad=0
def check(name,value):
 global ok,bad
 ok+=bool(value);bad+=not bool(value);print('PASS' if value else 'FAIL',name)
async def login(browser,tag,phone=False):
 c=await browser.new_context(**({'viewport':{'width':390,'height':844}} if phone else {}));p=await c.new_page();u=F['users'][tag];await sign_in(p,B,u['email'],u['password']);return c,p
async def select_child(p):
 await p.get_by_role('button',name='طالب دفع تجريبي',exact=False).wait_for()
 if not await p.get_by_role('button',name='ادفع الآن').count():await p.get_by_role('button',name='طالب دفع تجريبي',exact=False).click()
 await p.get_by_role('button',name='ادفع الآن').wait_for()
async def setup(p,name,school,second=False,unsupported=False):
 await p.get_by_role('button',name='إضافة ربط جديد',exact=True).click();await p.get_by_role('tab',name='بوابة دفع مخصّصة',exact=True).click()
 await p.get_by_label('اسم البوابة',exact=True).fill(name)
 if second:
  await p.get_by_label('طريقة المصادقة',exact=True).select_option('bearer');await p.get_by_label('وحدة المبلغ',exact=True).select_option('minor')
  for field,value in [('حقل المبلغ','order.total'),('حقل العملة','order.currency'),('حقل مرجع ركاز','merchant_reference'),('حقل رابط صفحة الدفع','payment.link'),('حقل معرّف العملية','payment.id'),('حقل مبلغ التأكيد','settled.value'),('حقل عملة التأكيد','settled.currency'),('حقل مرجع التأكيد','merchant_reference'),('حقل معرّف العملية في التأكيد','payment.id'),('حقل الحالة','payment.state'),('حالة النجاح','complete')]:await p.get_by_label(field,exact=True).fill(value)
  await p.get_by_label('طريقة التحقق',exact=True).select_option('hmac-sha256');await p.get_by_label('سر توقيع الإشعارات',exact=True).fill(secrets.token_urlsafe(32))
 if unsupported:await p.get_by_label('طريقة التحقق',exact=True).select_option('unsupported')
 await p.get_by_label('مفتاح البوابة',exact=True).fill(secrets.token_urlsafe(24));await p.get_by_role('button',name='حفظ مسودة',exact=True).click()
 await p.get_by_role('status').filter(has_text='حُفظت المسودة').wait_for(timeout=30000)
 check(name+' saved through screen',True);check(name+' credentials cleared',await p.get_by_label('مفتاح البوابة',exact=True).input_value()=='')
 await p.get_by_role('dialog').evaluate('(e)=>e.scrollTop=0');await p.screenshot(path=str(OUT/('2_provider_b.png' if second else '1_provider_a.png')))
 await p.get_by_role('button',name='اختبار الاتصال',exact=True).click()
 if unsupported:
  await p.get_by_role('status').filter(has_text='غير مدعومة').wait_for();check('unsupported verification cannot activate',not await p.get_by_role('button',name='تفعيل للمدارس المحددة').is_enabled());await p.screenshot(path=str(OUT/'3_unsupported.png'));await p.keyboard.press('Escape');return
 await p.get_by_role('status').filter(has_text='نجح اختبار الاتصال').wait_for()
 await p.get_by_role('button',name='تنفيذ دفعة اختبار').click();await p.get_by_role('status').filter(has_text='دفعة محاكاة متحقق منها').wait_for();check(name+' authenticated and verified trial',True)
 await p.get_by_role('checkbox',name=school,exact=True).check();cb=p.get_by_role('checkbox',name='البوابة الافتراضية',exact=True);await cb.nth(1 if second else 0).check()
 await p.get_by_role('button',name='تفعيل للمدارس المحددة').click();await p.get_by_role('status').filter(has_text='تم حفظ المدارس').wait_for();check(name+' school default saved',True);await p.screenshot(path=str(OUT/('5_school_b.png' if second else '4_school_a.png')));await p.keyboard.press('Escape')
async def main():
 global bad
 async with async_playwright() as pw:
  browser=await pw.chromium.launch(headless=True);c,p=await login(browser,'owner');await p.goto(B+'/app/integrations?tab=services');await p.get_by_role('button',name='إضافة ربط جديد').wait_for(timeout=30000)
  await setup(p,'بوابة تجربة أ','مدرسة الدفع أ');await setup(p,'بوابة تجربة ب','مدرسة الدفع ب',True);await setup(p,'بوابة تحقق غير مدعوم','مدرسة الدفع أ',unsupported=True);await c.close()
  c,p=await login(browser,'guardian');await p.goto(B+'/app/family-finance');await select_child(p)
  await p.get_by_label('مبلغ الدفع (ريال)').fill('400');await p.screenshot(path=str(OUT/'6_pay_now.png'))
  async with c.expect_page() as popup:await p.get_by_role('button',name='ادفع الآن').click()
  hosted=await popup.value;await hosted.wait_for_load_state();await hosted.get_by_role('button',name='سداد تجريبي ناجح').wait_for(timeout=30000)
  check('guardian hosted 400 payment opens', 'payment-test' in hosted.url and '٤٠٠' in await hosted.inner_text('main'))
  await p.get_by_role('button',name='تحقق من السداد').click();await p.get_by_role('status').filter(has_text='معلّق').wait_for();check('return/opening hosted page does not collect',True)
  await hosted.get_by_role('button',name='سداد تجريبي ناجح').click();await hosted.get_by_role('status').filter(has_text='سند داخلي واحد').wait_for(timeout=30000);await hosted.screenshot(path=str(OUT/'7_verified.png'))
  await hosted.get_by_role('button',name='سداد تجريبي ناجح').click();await hosted.get_by_role('status').filter(has_text='سند داخلي واحد').wait_for();check('repeated confirmation succeeds without duplicate',True)
  await p.get_by_role('button',name='تحقق من السداد').click();await p.get_by_role('status').filter(has_text='حُدّث الرصيد').wait_for();await p.reload();await select_child(p);await p.wait_for_timeout(1200)
  text=await p.inner_text('main');check('600 remaining and 400 receipt read back','٦٠٠' in text and '٤٠٠' in text);check('exactly one receipt row',await p.locator('tr').filter(has_text='RC-').count()==1);await p.screenshot(path=str(OUT/'8_balance_receipt.png'));await hosted.close()
  # Failure and cancellation are real server verification paths of the explicit test provider.
  for state,label in [('cancelled','إلغاء الدفع'),('failed','محاكاة فشل الدفع')]:
   await p.get_by_label('مبلغ الدفع (ريال)').fill('100')
   async with c.expect_page() as popup:await p.get_by_role('button',name='ادفع الآن').click()
   h=await popup.value;await h.get_by_role('button',name=label).wait_for(timeout=30000);await h.get_by_role('button',name=label).click();await h.get_by_role('status').filter(has_text='دون تحصيل').wait_for();check(state+' confirmed without collection',True);await h.screenshot(path=str(OUT/(state+'.png')));await h.close()
  await p.reload();await select_child(p);await p.wait_for_timeout(900);check('failures keep one receipt and 600 remaining',await p.locator('tr').filter(has_text='RC-').count()==1 and '٦٠٠' in await p.inner_text('main'));await c.close()
  c,p=await login(browser,'guardian',True);await p.goto(B+'/app/family-finance');await select_child(p);check('guardian phone pay button and no page overflow',await p.evaluate('document.documentElement.scrollWidth<=window.innerWidth'));await p.get_by_role('button',name='ادفع الآن').scroll_into_view_if_needed();await p.screenshot(path=str(OUT/'9_phone.png'));await c.close()
  c,p=await login(browser,'teacher');await p.goto(B+'/app/integrations?tab=services');await p.wait_for_timeout(1500);check('staff cannot open gateway settings',await p.get_by_role('button',name='إضافة ربط جديد').count()==0);await p.screenshot(path=str(OUT/'10_staff_refused.png'));await c.close();await browser.close()
 print(f'{ok} passed / {bad} failed');(OUT/'browser-results.json').write_text(json.dumps({'passed':ok,'failed':bad}))
 if bad:raise SystemExit(1)
asyncio.run(main())