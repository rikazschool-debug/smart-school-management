import asyncio,json,os,re
from pathlib import Path
import requests
from playwright.async_api import async_playwright,expect
ROOT=Path('/tmp/browser/intelligence-package3')
async def main():
 f=json.loads(Path('/tmp/browser/intelligence-p2/fixture.json').read_text())
 s=f['sessions']['owner'];url=os.environ['SUPABASE_URL'];pk=os.environ['SUPABASE_PUBLISHABLE_KEY']
 r=requests.post(url+'/auth/v1/token?grant_type=refresh_token',headers={'apikey':pk},json={'refresh_token':s['refresh_token']});r.raise_for_status();s=r.json();f['sessions']['owner']=s;Path('/tmp/browser/intelligence-p2/fixture.json').write_text(json.dumps(f))
 ref=os.environ['VITE_SUPABASE_PROJECT_ID'];checks=[]
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);context=await browser.new_context(viewport={'width':1280,'height':1800});page=await context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   await page.goto('http://localhost:8080/auth',wait_until='domcontentloaded')
   await page.evaluate('([key,s])=>localStorage.setItem(key,JSON.stringify(s))',[f'sb-{ref}-auth-token',s])
   await page.goto('http://localhost:8080/app/intelligence?tab=decisions&scope=school',wait_until='domcontentloaded')
   await expect(page.get_by_test_id('intelligence-ready')).to_be_visible();editor=page.get_by_test_id('study-editor');await expect(editor).to_be_visible()
   await editor.get_by_role('button',name='تحميل مثال اصطناعي 3 × 4',exact=True).click();title='دراسة ربط المصدر للحزمة الثالثة — تحقق بصري'
   await editor.get_by_label('عنوان الدراسة',exact=True).fill(title)
   checkbox=editor.get_by_role('checkbox',name=re.compile('occupancy')).first
   await checkbox.check();await expect(checkbox).to_be_checked()
   await editor.get_by_role('button',name='حفظ دراسة مسودة',exact=True).click()
   await expect(page.get_by_text('حُفظ إصدار الدراسة دون إجراء تشغيلي',exact=True)).to_be_visible()
   link=page.get_by_role('link',name=re.compile('^'+title));await expect(link).to_be_visible();await link.click()
   detail=page.get_by_test_id('study-detail');await expect(detail).to_be_visible()
   await expect(detail.get_by_role('heading',name='مصادر النتائج المرتبطة',exact=True)).to_be_visible()
   source=detail.get_by_text(re.compile('occupancy · الإصدار .*المصدر sections'))
   await expect(source).to_be_visible();checks.append({'name':'browser study saved with same-school occupancy source','passed':True})
   await source.scroll_into_view_if_needed();await page.screenshot(path=str(ROOT/'source-link-desktop.png'))
   await page.reload(wait_until='domcontentloaded');detail=page.get_by_test_id('study-detail');await expect(detail).to_be_visible();await expect(detail.get_by_text(re.compile('occupancy · الإصدار .*المصدر sections'))).to_be_visible();checks.append({'name':'saved source survives reload','passed':True})
   await page.set_viewport_size({'width':390,'height':844});await expect(detail).to_be_visible();await detail.get_by_text(re.compile('occupancy · الإصدار .*المصدر sections')).scroll_into_view_if_needed();await page.screenshot(path=str(ROOT/'source-link-mobile.png'))
   assert await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),'mobile overflow';checks.append({'name':'mobile source detail no horizontal overflow','passed':True})
   assert not errors,errors;checks.append({'name':'no browser runtime errors','passed':True})
   (ROOT/'checks.json').write_text(json.dumps({'checks':checks,'url':page.url},ensure_ascii=False,indent=2));print('SOURCE_LINK_BROWSER',len(checks),'PASS')
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(ROOT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
