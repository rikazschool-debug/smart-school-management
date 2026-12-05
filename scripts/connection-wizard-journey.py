import asyncio,json,sys
from pathlib import Path
sys.path.insert(0,'/dev-server/scripts/lib')
from session_login import sign_in
from playwright.async_api import async_playwright
F=json.load(open('/tmp/browser/fp-int/fixture.json')); B='http://localhost:8080'; OUT=Path('/tmp/browser/new-connection'); ok=bad=0

def check(name,value):
 global ok,bad
 if value: ok+=1
 else: bad+=1
 print('PASS' if value else 'FAIL',name)
async def close_dialogs(pg):
 for i in range(3):
  if await pg.get_by_role('dialog').count(): await pg.keyboard.press('Escape'); await pg.wait_for_timeout(250)
async def login(browser,tag,phone=False):
 c=await browser.new_context(**({'viewport':{'width':390,'height':844}} if phone else {})); pg=await c.new_page()
 await sign_in(pg,B,F['creds'][tag],F['pw'],'/app'); return c,pg
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True); c,pg=await login(browser,'owner')
  await pg.goto(B+'/app/integrations?tab=services'); await pg.wait_for_timeout(1800)
  check('add button above supported provider cards',await pg.get_by_role('button',name='إضافة ربط جديد').is_visible()); await pg.screenshot(path=str(OUT/'1_button.png'))
  await pg.get_by_role('button',name='إضافة ربط جديد').click()
  await pg.locator('#connection-provider').select_option('maqsam'); await pg.get_by_role('button',name='إدارة التكامل الحالي').click(); await pg.wait_for_timeout(1200)
  mq=await pg.get_by_role('dialog').inner_text(); check('Maqsam opens existing credential settings','مقسم' in mq); await pg.screenshot(path=str(OUT/'2_ready_maqsam.png'))
  await pg.locator('#connection-provider').select_option('wati'); await pg.get_by_role('button',name='إدارة التكامل الحالي').click(); await pg.wait_for_timeout(900)
  wa=await pg.get_by_role('dialog').inner_text(); check('WATI differs and reports unbound instead of creating duplicate','غير مربوط بهذه المجموعة' in wa and wa!=mq); await pg.screenshot(path=str(OUT/'3_ready_wati.png'))
  await pg.locator('#connection-provider').select_option('fingerprint'); await pg.locator('#connection-method').select_option('direct_push'); await pg.get_by_role('button',name='إدارة التكامل الحالي').click(); await pg.wait_for_timeout(1500)
  fp=await pg.get_by_role('dialog').inner_text(); check('fingerprint direct method opens existing receiver','/api/public/hr/attendance' in fp); await pg.screenshot(path=str(OUT/'4_ready_direct.png'))
  await pg.get_by_role('tab',name='ربط مخصص',exact=True).click(); await pg.wait_for_timeout(900)
  await pg.locator('#connection-purpose').select_option('events'); await pg.wait_for_timeout(900)
  check('outgoing reuses manual dispatch UI','إرسال' in await pg.get_by_role('dialog').inner_text()); await pg.screenshot(path=str(OUT/'5_manual_webhooks.png'))
  await close_dialogs(pg)
  # Existing read connection is the one saved from the actual wizard earlier.
  card=pg.locator('section[aria-label="ربط ربط طلاب تجريبي"]')
  await card.get_by_role('button',name='إدارة التكامل').click(); await pg.get_by_role('button',name='اختبار البيانات التجريبية').click(); await pg.wait_for_timeout(1400)
  read=await pg.get_by_role('dialog').inner_text(); print('READ',read[-1000:]); check('read test returns only school A data','طالب الربط أ' in read and 'طالب الربط ب' not in read); await pg.screenshot(path=str(OUT/'6_read_result.png')); await close_dialogs(pg)
  await pg.get_by_role('button',name='إضافة ربط جديد').click(); await pg.get_by_role('tab',name='ربط مخصص',exact=True).click(); await pg.wait_for_timeout(700)
  await pg.locator('#connection-purpose').select_option('receive'); await pg.locator('#connection-name').fill('ربط القبول التجريبي'); await pg.locator('#connection-operation').select_option('admissions')
  await pg.get_by_role('checkbox',name='مدرسة البصمة أ',exact=True).check(); print('INCOMING FIELDS',await pg.get_by_role('dialog').locator('label').all_text_contents())
  # Grant only catalog-supported optional fields; required ones are already fixed checked.
  for label in ['معرّف خارجي','اسم الطالب','جوال ولي الأمر']:
   cb=pg.get_by_role('dialog').get_by_role('checkbox',name=label,exact=True)
   if await cb.count() and await cb.is_enabled(): await cb.check()
  cb=pg.get_by_role('checkbox',name='تفعيل استقبال طلبات القبول داخل بيئة الاختبار فقط'); check('actual execution offered only on test backend',await cb.is_visible()); await cb.check()
  await pg.screenshot(path=str(OUT/'7_custom_incoming.png')); await pg.get_by_role('button',name='حفظ الإعداد التجريبي').click(); await pg.wait_for_timeout(1000); await close_dialogs(pg)
  card=pg.locator('section[aria-label="ربط ربط القبول التجريبي"]'); await card.wait_for(); check('card persisted after save',await card.is_visible()); await pg.screenshot(path=str(OUT/'8_saved_card.png'))
  await card.get_by_role('button',name='إدارة التكامل').click()
  payload={'school_id':F['A'],'external_id':'wizard-acceptance-1','student_name':'متقدم اختبار الربط','guardian_phone':'0551112222'}
  await pg.get_by_role('textbox',name='بيانات الاختبار').fill(json.dumps(payload,ensure_ascii=False))
  await pg.get_by_role('button',name='اختبار البيانات التجريبية').click(); await pg.wait_for_timeout(1300)
  dry=await pg.get_by_role('dialog').inner_text(); print('DRY',dry[-1400:]); dry_json=json.loads(await pg.get_by_role('dialog').locator('pre').inner_text()); check('validation is successful and explicitly dry run',dry_json['status']<300 and dry_json['body'].get('dry_run') is True)
  await pg.get_by_role('button',name='تنفيذ طلب قبول على بيانات الاختبار').click(); await pg.wait_for_timeout(2000)
  actual=await pg.get_by_role('dialog').inner_text(); print('ACTUAL',actual[-1800:]); actual_json=json.loads(await pg.get_by_role('dialog').locator('pre').inner_text()); check('incoming test operation succeeds',actual_json['status'] in [200,201] and bool(actual_json['body'].get('data',{}).get('id'))); await pg.screenshot(path=str(OUT/'9_incoming_result.png'))
  await pg.get_by_role('button',name='تنفيذ طلب قبول على بيانات الاختبار').click(); await pg.wait_for_timeout(1500)
  replay=await pg.get_by_role('dialog').inner_text(); replay_json=json.loads(await pg.get_by_role('dialog').locator('pre').inner_text()); check('same event safely replays',replay_json['status']<300 and replay_json['body'].get('data',{}).get('id')==actual_json['body'].get('data',{}).get('id')); await close_dialogs(pg)
  await pg.reload(); await pg.wait_for_timeout(1800); await card.get_by_role('button',name='إدارة التكامل').click(); await pg.wait_for_timeout(800)
  check('operation log persists on reopen','HTTP 201' in await pg.get_by_role('dialog').inner_text() or 'HTTP 200' in await pg.get_by_role('dialog').inner_text()); await pg.screenshot(path=str(OUT/'10_reopened_log.png')); await close_dialogs(pg)
  await pg.goto(B+'/app/admissions'); await pg.wait_for_timeout(1600)
  ad=await pg.inner_text('main'); print('ADMISSIONS',ad[-1700:]); check('incoming result visible in admissions section','متقدم اختبار الربط' in ad); await pg.screenshot(path=str(OUT/'11_admissions_result.png'))
  await c.close()
  c,pg=await login(browser,'teacher'); await pg.goto(B+'/app/integrations?tab=services'); await pg.wait_for_timeout(1200)
  check('teacher refused wizard via direct link',await pg.get_by_role('button',name='إضافة ربط جديد').count()==0); await pg.screenshot(path=str(OUT/'12_teacher_refused.png')); await c.close()
  c,pg=await login(browser,'owner',True); await pg.goto(B+'/app/integrations?tab=services'); await pg.wait_for_timeout(1500)
  await pg.get_by_role('button',name='إضافة ربط جديد').click(); await pg.get_by_role('tab',name='ربط مخصص',exact=True).click(); await pg.wait_for_timeout(800)
  check('phone wizard fits without horizontal overflow',await pg.evaluate('document.documentElement.scrollWidth<=window.innerWidth'))
  await pg.screenshot(path=str(OUT/'13_phone_wizard.png')); await c.close(); await browser.close()
 print(f'{ok} passed / {bad} failed')
 if bad: raise SystemExit(1)
asyncio.run(main())
