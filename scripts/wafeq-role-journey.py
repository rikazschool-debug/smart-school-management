"""Actual signed-in app + read-only server-function scope checks; no provider data or mocked responses."""
import asyncio,json
from pathlib import Path
from playwright.async_api import async_playwright,expect
D=Path('/tmp/browser/wafeq-roles');F=json.loads((D/'fixture.json').read_text());expect.set_options(timeout=20000)
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);checks=[]
  for role,actor in F['actors'].items():
   context=await browser.new_context(viewport={'width':1280,'height':1800},locale='ar',storage_state={'cookies':[],'origins':[{'origin':'http://localhost:8080','localStorage':[{'name':'sb-czoaudsfbinpkwqsmhrd-auth-token','value':json.dumps(actor['session'])}]}]})
   page=await context.new_page();errors=[];external=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
   async def block(route):external.append(route.request.url);await route.abort()
   await context.route('https://api.wafeq.com/**',block)
   try:
    await page.goto('http://localhost:8080/app',wait_until='domcontentloaded')
    await expect(page.get_by_role('main')).to_be_visible()
    identity=await page.evaluate("async()=>{const {supabase}=await import('/src/integrations/supabase/client.ts');const r=await supabase.auth.getUser();return r.data.user?.id;}")
    assert identity==actor['id'],f'{role}: identity mismatch'
    print('PASS',role,'actual app identity',flush=True);checks.append(role+' identity')
    for i,student in enumerate(F['students']):
     result=await page.evaluate("async(student)=>{const {getWafeqStudentConnections}=await import('/src/lib/wafeq-phase2.functions.ts');return await getWafeqStudentConnections({data:{studentId:student}});}",student)
     expected=role=='owner' or role=='accountant' and i<2 or role in ['guardian','student'] and i==0
     assert (len(result)==1 and result[0]['id']==F['connection']) if expected else result==[],f'{role} student {i+1}: wrong scope'
     if expected and role in ['guardian','student']:
      assert result[0]['family'] and not result[0]['canPreview'] and not result[0]['canReference'] and not result[0]['canDiscount']
     print('PASS',role,'student',i+1,'allowed' if expected else 'hidden',flush=True);checks.append(f'{role} student {i+1}')
     outcome=await page.evaluate("async(data)=>{const m=await import('/src/lib/wafeq-phase2.functions.ts');try{await m.readWafeqStudentDocuments({data});return 'unexpected_payload';}catch(e){return e.message;}}",{'orgId':F['org'],'connectionId':F['connection'],'studentId':student})
     assert outcome==('يلزم ربط طالب متحقق قبل قراءة مستنداته' if expected else 'تعذر الإجراء؛ تحقق من الصلاحية والمرجع والمنشأة'),f'{role} document scope: {outcome}'
     print('PASS',role,'direct document authorization',i+1,flush=True);checks.append(f'{role} documents {i+1}')
     if not expected:
      outcome=await page.evaluate("async(data)=>{const m=await import('/src/lib/wafeq-phase2.functions.ts');try{await m.downloadWafeqStudentInvoice({data});return 'unexpected_bytes';}catch(e){return e.message;}}",{'orgId':F['org'],'connectionId':F['connection'],'studentId':student,'invoiceId':'synthetic_never_download'})
      assert outcome=='تعذر الإجراء؛ تحقق من الصلاحية والمرجع والمنشأة',f'{role} download scope: {outcome}'
      print('PASS',role,'direct download denied',i+1,flush=True);checks.append(f'{role} download {i+1}')
    assert not external,external
    assert not errors,errors
    await page.screenshot(path=str(D/(role+'.png')))
   except Exception:
    print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(D/'failure.png'));raise
   finally:await context.close()
  await browser.close();(D/'browser-results.json').write_text(json.dumps({'passed':len(checks),'checks':checks,'scope':'real test Auth, real app and installed read-only server function; no provider documents'},indent=2));print('ROLE_BROWSER',len(checks),'passed',flush=True)
asyncio.run(main())
