"""Actual editor with read-only test catalogs and stubbed transport; not authenticated route acceptance. SQL saving is covered separately by sf-extra-tax-separation-rollback.sql."""
import asyncio,json,os,re,subprocess
from pathlib import Path
from urllib.request import urlopen
from playwright.async_api import async_playwright,expect
OUT=Path('/tmp/browser/wf-tax-opening'); OUT.mkdir(parents=True,exist_ok=True)
expect.set_options(timeout=15000)
CON='b95a27b8-6adc-4f04-b752-1b8e1d7850f5'; SCHOOL='aa99cfdf-4a4f-40a9-9eee-7f3d57e7e427'
def query(sql):
 return json.loads(subprocess.check_output(['psql',os.environ['RIKAZ_TEST_DB_URL'],'-X','-At','-c',sql],text=True))
config=query(f"select json_build_object('org',c.org_id,'actor',(select created_by from wf_mappings where connection_id=c.id and created_by is not null limit 1),'school',json_build_object('id',s.id,'name',s.name),'refs',(select json_agg(json_build_object('external_id',r.external_id,'payload',r.payload,'resource',r.resource)) from wf_reference r where r.connection_id=c.id and r.resource in ('accounts','tax_rates','items') and r.removed_at is null)) from wf_connections c join schools s on s.id='{SCHOOL}' where c.id='{CON}'")
catalog={k:query(f"select _wf_setup_sources('{config['actor']}','{config['org']}','{CON}','{k}','{SCHOOL}',null)") for k in ['revenue','receivable','tax']}
module=urlopen('http://localhost:8080/src/components/integrations/wafeq-setup.tsx').read().decode()
react=re.search(r'from "([^"]*react__oj_named[^"]+)"',module)[1]; queryurl=re.search(r'from "([^"]*tanstack_react-query[^"]+)"',module)[1]
router_module=urlopen('http://localhost:8080/src/router.tsx').read().decode(); routerurl=re.search(r'from "([^"]*react-router[^"]+)"',router_module)[1]
domurl='/@oj-deps/react-dom_client.mjs?'+react.split('?',1)[1]
assert 'require_client' in urlopen('http://localhost:8080'+domurl).read().decode()
html='''<!DOCTYPE html><html dir="rtl"><head><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"></head><body><div id="root"></div>
<script>globalThis.process=globalThis.process||{env:{NODE_ENV:'development',TSS_SERVER_FN_BASE:'/_serverFn/'}};globalThis.global=globalThis;</script>
<script type="module">import * as R from '/@oj/refresh-runtime.js';R.injectIntoGlobalHook(window);window.$RefreshReg$=()=>{};window.$RefreshSig$=()=>type=>type;</script>
<script type="module">
import * as React from "REACT";import ReactDOM from "DOM";import {QueryClient,QueryClientProvider} from "QUERY";import {createRouter,createRootRoute,createRoute,RouterProvider} from "ROUTER";
import {WafeqMappingManager} from '/src/components/integrations/wafeq-setup.tsx';
const F=CONFIG;const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
function App(){const [maps,setMaps]=React.useState([]);return React.createElement(QueryClientProvider,{client},React.createElement('main',{style:{padding:24}},React.createElement(WafeqMappingManager,{orgId:F.org,connectionId:CONNECTION,kinds:['revenue','receivable','tax'],mappings:maps,schools:[F.school],refs:resource=>F.refs.filter(r=>r.resource===({taxRates:'tax_rates',accounts:'accounts',items:'items'}[resource]||resource)),disabled:false,run:async fn=>await fn(),onSave:async p=>{window.saved=p;setMaps(old=>[...old,{...p,id:crypto.randomUUID()}]);}})));}
const root=createRootRoute();const route=createRoute({getParentRoute:()=>root,path:'/wf-mapping-check',component:App});const router=createRouter({routeTree:root.addChildren([route])});ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(RouterProvider,{router}));
</script></body></html>'''
for key,value in [('REACT',react),('DOM',domurl),('QUERY',queryurl),('ROUTER',routerurl),('CONFIG',config),('CONNECTION',CON)]: html=html.replace(('"'+key+'"') if key in ['REACT','DOM','QUERY','ROUTER'] else key,json.dumps(value))
async def main():
 async with async_playwright() as p:
  browser=await p.chromium.launch(headless=True);context=await browser.new_context(viewport={'width':1280,'height':1800});page=await context.new_page();errors=[]
  page.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',e)))
  page.on('console',lambda m:print('CONSOLE ERROR',m.text) if m.type=='error' else None)
  async def intercept(route):
   url=route.request.url
   if url=='http://localhost:8080/wf-mapping-check': await route.fulfill(status=200,content_type='text/html',body=html)
   elif '/_serverFn/' in url:
    kind=await page.get_by_role('combobox',name='نوع التعيين',exact=True).input_value()
    await route.fulfill(status=200,json={'result':catalog[kind],'context':{}})
   elif url.startswith('http://localhost:8080/') or url.startswith('data:'): await route.continue_()
   else: await route.abort()
  await context.route('**/*',intercept)
  async def choose(label,name):
   await page.get_by_role('button',name=label,exact=True).click()
   option=page.get_by_role('listbox',name=label,exact=True).get_by_role('option').filter(has_text=name)
   await expect(option).to_be_visible();await option.get_by_role('button').click()
  try:
   await page.goto('http://localhost:8080/wf-mapping-check',wait_until='domcontentloaded')
   await expect(page.get_by_role('button',name='تعيين ذمم الأرصدة الافتتاحية',exact=True)).to_be_visible()
   await page.get_by_role('button',name='تعيين ذمم الأرصدة الافتتاحية',exact=True).click()
   await expect(page.get_by_role('combobox',name='نوع التعيين',exact=True)).to_have_value('receivable')
   await choose('المصدر في ركاز','ذمم الأرصدة الافتتاحية')
   await page.get_by_role('button',name='حساب ذمم الأرصدة الافتتاحية',exact=True).click()
   await page.get_by_role('textbox',name='بحث في حساب ذمم الأرصدة الافتتاحية',exact=True).fill('112')
   option=page.get_by_role('option').filter(has_text='الرمز 112');await expect(option).to_be_visible();await option.get_by_role('button').click()
   await page.get_by_role('checkbox').check();await expect(page.get_by_role('button',name='حفظ التعيين',exact=True)).to_be_enabled()
   await page.get_by_role('button',name='حفظ التعيين',exact=True).click()
   row=page.get_by_role('row').filter(has_text='حساب ذمم الأرصدة الافتتاحية');await expect(row).to_be_visible()
   saved=await page.evaluate('window.saved');assert saved['category']=='receivable' and saved['key']=='receivable.opening' and 'tax_rate_id' not in saved['value']
   await row.screenshot(path=str(OUT/'opening-visible.png'));print('PASS: actual editor shows opening account 112 and emits correct save payload')
   await page.get_by_role('button',name='تعيين جديد',exact=True).click();await page.get_by_role('combobox',name='نوع التعيين',exact=True).select_option('revenue')
   await choose('المصدر في ركاز','الرسوم الإضافية — التعيين العام')
   await expect(page.get_by_role('button',name='الضريبة العامة للخدمة وغير السعوديين',exact=True)).to_have_count(0)
   await page.get_by_role('button',name='حساب الإيراد',exact=True).click();await page.get_by_role('textbox',name='بحث في حساب الإيراد',exact=True).fill('415')
   option=page.get_by_role('option').filter(has_text='الرمز 415');await expect(option).to_be_visible();await option.get_by_role('button').click()
   await page.get_by_role('checkbox').check();await expect(page.get_by_role('button',name='حفظ التعيين',exact=True)).to_be_enabled();await page.get_by_role('button',name='حفظ التعيين',exact=True).click()
   row=page.get_by_role('row').filter(has_text='الرسوم الإضافية — التعيين العام');await expect(row).to_be_visible()
   saved=await page.evaluate('window.saved');assert saved['key']=='revenue.extra' and 'tax_rate_id' not in saved['value']
   await page.screenshot(path=str(OUT/'general-account-only.png'));print('PASS: general 415 saves without generic tax in actual editor')
   await page.get_by_role('button',name='تعيين جديد',exact=True).click();await page.get_by_role('combobox',name='نوع التعيين',exact=True).select_option('tax');await choose('المصدر في ركاز','الزي المدرسي')
   await expect(page.get_by_role('button',name='الضريبة الرسمية',exact=True)).to_be_visible();await expect(page.get_by_role('button',name='حفظ التعيين',exact=True)).to_be_disabled()
   print('PASS: per-type tax selector remains separate and required');assert not errors,errors
  except Exception:
   print(await page.locator('body').aria_snapshot());await page.screenshot(path=str(OUT/'failure.png'));raise
  finally: await browser.close()
asyncio.run(main())
