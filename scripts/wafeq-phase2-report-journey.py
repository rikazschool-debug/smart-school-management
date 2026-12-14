"""Real PostingReport + saved test-DB rows with stubbed read transport; not authenticated route acceptance. Downloads stay under /tmp, not deliverables."""
import asyncio,json,os,re,subprocess,zipfile
from pathlib import Path
from urllib.request import urlopen
from playwright.async_api import async_playwright,expect
OUT=Path('/tmp/browser/p2-report');OUT.mkdir(parents=True,exist_ok=True);expect.set_options(timeout=15000)
SCHOOL='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'
def query(sql):return json.loads(subprocess.check_output(['psql',os.environ['RIKAZ_TEST_DB_URL'],'-X','-At','-c',sql],text=True))
report=query(f"select sf_posting_report('{SCHOOL}','2026-12-01','2026-12-31','d3e704be-32b4-4cce-9b8b-7e459d143783')")
module=urlopen('http://localhost:8080/src/components/student-finance/posting-report.tsx').read().decode();react=re.search(r'from "([^"]*react__oj_named[^"]+)"',module)[1];qurl=re.search(r'from "([^"]*tanstack_react-query[^"]+)"',module)[1]
rmod=urlopen('http://localhost:8080/src/router.tsx').read().decode();rurl=re.search(r'from "([^"]*react-router[^"]+)"',rmod)[1];dom='/@oj-deps/react-dom_client.mjs?'+react.split('?',1)[1]
assert 'require_client' in urlopen('http://localhost:8080'+dom).read().decode()
html='''<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"></head><body><div id="root"></div><script>globalThis.process=globalThis.process||{env:{NODE_ENV:'development',TSS_SERVER_FN_BASE:'/_serverFn/'}};globalThis.global=globalThis;</script><script type="module">import * as R from '/@oj/refresh-runtime.js';R.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;</script><script type="module">
import * as React from "REACT";import ReactDOM from "DOM";import {QueryClient,QueryClientProvider} from "QUERY";import {createRouter,createRootRoute,createRoute,RouterProvider} from "ROUTER";import {PostingReport} from '/src/components/student-finance/posting-report.tsx';import {setExportBrand} from '/src/lib/export-brand.ts';
await setExportBrand('مدارس الضاحية الأهلية للبنات',null);const client=new QueryClient({defaultOptions:{queries:{retry:false}}});function App(){return React.createElement(QueryClientProvider,{client},React.createElement('main',{style:{padding:24}},React.createElement(PostingReport,{schoolId:SCHOOL})));}const root=createRootRoute();const route=createRoute({getParentRoute:()=>root,path:'/p2-report-check',component:App});const router=createRouter({routeTree:root.addChildren([route])});ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));</script></body></html>'''
for k,v in [('REACT',react),('DOM',dom),('QUERY',qurl),('ROUTER',rurl)]:html=html.replace('"'+k+'"',json.dumps(v))
html=html.replace('schoolId:SCHOOL','schoolId:'+json.dumps(SCHOOL))
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);context=await browser.new_context(viewport={'width':1280,'height':1800},accept_downloads=True);page=await context.new_page();errors=[];click_errors=[]
  page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',e)))
  page.on('console',lambda m:print('CONSOLE ERROR',m.text) if m.type=='error' else None)
  async def intercept(route):
   url=route.request.url
   if url=='http://localhost:8080/p2-report-check':await route.fulfill(status=200,content_type='text/html',body=html)
   elif '/_serverFn/' in url:await route.fulfill(status=200,json={'result':report,'context':{}})
   elif url.startswith('http://localhost:8080/') or url.startswith('https://fonts.googleapis.com/') or url.startswith('https://fonts.gstatic.com/'):await route.continue_()
   else:await route.abort()
  await context.route('**/*',intercept)
  try:
   await page.goto('http://localhost:8080/p2-report-check',wait_until='domcontentloaded');await expect(page.get_by_role('heading',name='عمليات الترحيل',exact=True)).to_be_visible()
   table=page.get_by_role('table');await expect(table.get_by_role('row')).to_have_count(5)
   assert len(report['rows'])==4 and all(not r['external_send'] for r in report['rows']);print('PASS: actual report shows all four saved blocked worker nodes')
   await page.get_by_label('المصدر',exact=True).select_option('sf_collections');await expect(table.get_by_role('row')).to_have_count(3)
   await page.get_by_label('الإرسال',exact=True).select_option('false');await expect(table.get_by_role('row')).to_have_count(3)
   async with page.expect_download() as d:await page.get_by_role('button',name='Excel',exact=True).click()
   download=await d.value;await download.save_as(OUT/'posting.xlsx');assert (OUT/'posting.xlsx').stat().st_size>1000
   with zipfile.ZipFile(OUT/'posting.xlsx') as z:
    data=''.join(z.read(n).decode() for n in z.namelist() if n.endswith('.xml'))
    assert 'مدارس الضاحية الأهلية للبنات' in data
    for r in report['rows']:
     if r['source_type']=='sf_collections':assert r['source_id'] in data
     else:assert r['source_id'] not in data
   print('PASS: actual Excel download contains only filtered collection operations and school branding')
   async with page.expect_download() as d:await page.get_by_role('button',name='PDF',exact=True).click()
   download=await d.value;await download.save_as(OUT/'posting.pdf');assert (OUT/'posting.pdf').read_bytes().startswith(b'%PDF-') and (OUT/'posting.pdf').stat().st_size>1000
   print('PASS: actual PDF download succeeded from the filtered report')
   await page.get_by_label('بحث بالمرجع أو الخطأ',exact=True).fill(report['rows'][0]['source_id']);
   target=next(r for r in report['rows'] if r['source_type']=='sf_collections');await page.get_by_label('بحث بالمرجع أو الخطأ',exact=True).fill(target['source_id']);await expect(table.get_by_role('row')).to_have_count(2)
   print('PASS: reference filter selects exactly one saved collection');await page.screenshot(path=str(OUT/'report.png'));assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally:await browser.close()
asyncio.run(main())
