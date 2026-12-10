"""Real components + session-bound local SQL. Explicitly not a new Supabase Auth test.

The browser's RPC transport is bridged to socket-only PostgreSQL; no remote egress.
The previous real Auth/Storage journeys remain separate historical evidence.
"""
import asyncio
import json
import re
import subprocess
import sys
import time
import uuid
from pathlib import Path
import requests
from playwright.async_api import async_playwright
sys.path.insert(0, str(Path(__file__).resolve().parent))
from importlib.util import spec_from_file_location, module_from_spec

ROOT=Path(__file__).resolve().parents[1]
OUT=Path('/tmp/browser/p89-final-finance'); OUT.mkdir(parents=True,exist_ok=True)
def load(name,file):
    spec=spec_from_file_location(name,ROOT/'scripts'/file)
    if spec is None or spec.loader is None: raise RuntimeError('Missing local module')
    m=module_from_spec(spec); spec.loader.exec_module(m); return m
f=load('f','bank-phase7-finance-e2e.py'); runner=load('runner','bank-phase7-run-local.py'); r=runner.r
checks=[]; active_user=f.ACCOUNTANT; delayed=False; failed_preview=False
allowed={'bank_finance_queue','bank_finance_detail','bank_finance_unmatched','bank_finance_candidates','bank_finance_prepare','bank_finance_approve','bank_finance_late_claims','bank_claim_attach','bank_operation_list','bank_operation_detail','bank_settlement_accounts','bank_settlement_preview','bank_family_collection_summary'}

def check(id,rule,passed):
    checks.append({'id':id,'rule':rule,'passed':bool(passed)}); print('PASS' if passed else 'FAIL',id,rule,flush=True)
    if not passed: raise AssertionError(rule)

def literal(key,value):
    if value is None: return 'NULL'
    if key=='_students': return 'ARRAY['+','.join(f.lit(v) for v in value)+']::uuid[]'
    if isinstance(value,(dict,list)): return f.lit(json.dumps(value))+'::jsonb'
    if isinstance(value,bool): return 'true' if value else 'false'
    if isinstance(value,(int,float)): return str(value)
    return f.lit(value)

async def browser(tx,claim):
    global active_user,delayed,failed_preview
    component=requests.get('http://localhost:8080/src/components/banking/financial-workspace.tsx').text
    react=re.search(r'from "([^"]*react__oj_named[^\"]+)"',component)
    query=re.search(r'from "([^"]*tanstack_react-query[^\"]+)"',component)
    if react is None or query is None: raise RuntimeError('Served dependency URLs unavailable')
    # The served client module resolves to the same prebundled React dependency.
    dom_url='/@oj-deps/react-dom_client.mjs'+('?'+react[1].split('?',1)[1] if '?' in react[1] else '')
    dom=requests.get('http://localhost:8080'+dom_url)
    if dom.status_code!=200 or 'require_client' not in dom.text: raise RuntimeError('Served React DOM client unavailable')
    html='''<!doctype html><html dir="rtl"><head><meta charset="utf-8"><link rel="stylesheet" href="/src/styles.css"></head><body><div id="root"></div><script>
globalThis.process=globalThis.process||{env:{NODE_ENV:'development',TSS_SERVER_FN_BASE:'/_serverFn/'}};globalThis.global=globalThis.global||globalThis;
</script><script type="module">
import * as RefreshRuntime from "/@oj/refresh-runtime.js";
RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type;
</script><script type="module">
import * as React from "REACT"; import ReactDOM from "DOM";
import { QueryClient, QueryClientProvider } from "QUERY";
import { FinancialApproval, OperationTracker, BankSettlement, FamilyCollectionSummary } from "/src/components/banking/financial-workspace.tsx";
import { ConfirmHost } from "/src/components/confirm.tsx";
import { setExportBrand } from "/src/lib/export-brand.ts";
const root=ReactDOM.createRoot(document.getElementById('root'));
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
await setExportBrand('مدرسة اختبار قبول 8.9',null);
window.renderFinance=(mode,school='SCHOOL')=>{ const C=({approval:FinancialApproval,tracker:OperationTracker,settlement:BankSettlement,family:FamilyCollectionSummary})[mode];root.render(React.createElement(QueryClientProvider,{client},React.createElement(React.Fragment,null,React.createElement(C,{schoolId:school,orgId:'ORG',claimId:'CLAIM'}),React.createElement(ConfirmHost))));};
window.renderFinance('approval');
</script></body></html>'''.replace('"REACT"',json.dumps(react[1])).replace('"DOM"',json.dumps(dom_url)).replace('"QUERY"',json.dumps(query[1])).replace('SCHOOL',f.SCHOOL).replace('ORG',f.ORG).replace('CLAIM',claim)
    async with async_playwright() as p:
        b=await p.chromium.launch(headless=True); context=await b.new_context(accept_downloads=True)
        await context.add_init_script('window.print=()=>{}')
        page=await context.new_page(); errors=[]; page.on('pageerror',lambda e: (errors.append(str(e)), print('PAGE_ERROR',str(e)[:500],flush=True)))
        async def route(req):
            global delayed,failed_preview
            url=req.request.url
            if url=='http://localhost:8080/p89-acceptance': await req.fulfill(status=200,content_type='text/html',body=html); return
            match=re.search(r'/rest/v1/rpc/(\w+)',url)
            if match:
                fn=match[1]
                if fn not in allowed: await req.fulfill(status=403,json={'message':'function refused'}); return
                args=json.loads(req.request.post_data or '{}')
                if fn=='bank_settlement_preview' and delayed: await asyncio.sleep(0.8)
                if fn=='bank_settlement_preview' and failed_preview: await req.fulfill(status=403,json={'message':'permission required'}); return
                if any(not re.fullmatch(r'_\w+',key) for key in args): raise RuntimeError('Unexpected RPC argument')
                sql='SELECT to_jsonb('+fn+'('+','.join(key+' => '+literal(key,value) for key,value in args.items())+'));'
                try: data=json.loads(await asyncio.to_thread(f.run,sql,user=active_user)); await req.fulfill(status=200,json=data)
                except Exception: await req.fulfill(status=403,json={'message':'permission or financial validation refused'})
                return
            if url.startswith('http://localhost:8080/') or url.startswith('data:') or url.startswith('blob:'): await req.continue_()
            else: await req.abort()
        await context.route('**/*',route)
        await page.goto('http://localhost:8080/p89-acceptance',wait_until='domcontentloaded')
        await page.wait_for_timeout(1500)
        await page.screenshot(path=str(OUT/'0-initial.png'))
        print('INITIAL_BODY', (await page.locator('body').inner_text())[:700], flush=True)
        await page.get_by_role('button',name='حوالة دون طلب إثبات',exact=True).click()
        await page.get_by_label('حوالة دون إثبات').select_option(tx)
        for name in ('طالب اصطناعي 1','طالب اصطناعي 2'): await page.get_by_role('checkbox',name='اختيار '+name,exact=True).check()
        await page.screenshot(path=str(OUT/'1-selected.png'))
        await page.get_by_role('button',name='مراجعة توزيع السداد',exact=True).click()
        await page.get_by_label('سبب تحديد الطلاب لهذه الحوالة').fill('مراجعة حوالة اختبار دون طلب ولي أمر')
        await page.get_by_role('button',name='تأكيد',exact=True).click()
        dialog=page.get_by_role('dialog',include_hidden=True); await dialog.get_by_text('مراجعة الاعتماد المالي',exact=True).wait_for()
        for name in ('طالب اصطناعي 1','طالب اصطناعي 2'): await dialog.get_by_label('تخصيص '+name+' tuition',exact=True).last.fill('50')
        before=f.counts(); await dialog.get_by_role('button',name='اعتماد وإصدار السندات',exact=True).click()
        await page.get_by_role('button',name='تأكيد',exact=True).click(); await dialog.wait_for(state='hidden')
        after=f.counts(); print('APPROVAL_COUNTS',json.dumps({'before':before,'after':after}),flush=True); check('UI_NO_PROOF','Actual student selection and accountant approval produce exactly two collections and receipts',after['collections']-before['collections']==2 and after['receipts']-before['receipts']==2)
        await page.screenshot(path=str(OUT/'2-approved.png'))
        await page.evaluate("window.renderFinance('tracker')")
        await page.get_by_label('بحث بالمرجع أو سند القبض').fill('UI-NO-PROOF')
        await page.get_by_role('button',name='ملف الحوالة',exact=True).first.click()
        await page.get_by_label('إثبات لاحق للحوالة').select_option(claim)
        before=f.counts(); await page.get_by_role('button',name='ربط الإثبات بالسداد',exact=True).click(); await page.get_by_role('button',name='تأكيد',exact=True).click()
        await page.get_by_label('إثبات لاحق للحوالة').wait_for(state='hidden')
        check('UI_LATE_PROOF','Actual late-proof control creates zero financial rows',before==f.counts())
        await page.screenshot(path=str(OUT/'3-late-proof.png'))
        await page.evaluate("window.renderFinance('settlement')")
        await page.get_by_label('حساب التسوية').select_option(f.ACCOUNT)
        await page.get_by_label('بداية التسوية').fill('2026-12-10'); await page.get_by_label('نهاية التسوية').fill('2026-12-10')
        await page.get_by_role('button',name='عرض التسوية',exact=True).click(); await page.get_by_role('button',name='Excel',exact=True).wait_for()
        async with page.expect_download() as d: await page.get_by_role('button',name='Excel',exact=True).click()
        await (await d.value).save_as(str(OUT/'settlement.xlsx'))
        import openpyxl
        book=openpyxl.load_workbook(OUT/'settlement.xlsx'); values=[cell.value for sheet in book for row in sheet for cell in row]
        check('A100_EXCEL','Actual workbook contains school branding and no private note or formula cells','مدرسة اختبار قبول 8.9' in values and not any('PRIVATE-NOTE' in str(v) for v in values) and not any(cell.data_type=='f' for sheet in book for row in sheet for cell in row))
        async with page.expect_popup() as popup: await page.get_by_role('button',name='طباعة',exact=True).click()
        printed=await popup.value; await printed.wait_for_load_state('domcontentloaded'); await printed.pdf(path=str(OUT/'settlement.pdf'))
        check('A100_PDF','Actual print report excludes private review text','PRIVATE-NOTE' not in await printed.locator('body').inner_text())
        await printed.screenshot(path=str(OUT/'4-print.png')); await printed.close()
        failed_preview=True; await page.get_by_role('button',name='عرض التسوية',exact=True).click(); await page.get_by_role('alert').wait_for()
        check('A100_FAILED_REFRESH','A failed refresh cannot export the prior report',await page.get_by_role('button',name='Excel',exact=True).count()==0)
        failed_preview=False; delayed=True
        await page.get_by_role('button',name='عرض التسوية',exact=True).click(); await page.get_by_label('نهاية التسوية').fill('2026-12-11'); await page.wait_for_timeout(1200)
        check('A100_STALE','Late response for old dates cannot revive exports',await page.get_by_role('button',name='Excel',exact=True).count()==0)
        delayed=False; await page.evaluate("window.renderFinance('settlement','73000000-0000-0000-0000-000000000002')")
        check('A100_SCOPE_SWITCH','School switch clears selected account and all exports',await page.get_by_label('حساب التسوية').input_value()=='' and await page.get_by_role('button',name='Excel',exact=True).count()==0)
        active_user=f.GUARDIAN; await page.evaluate("window.renderFinance('family')")
        await page.get_by_role('button',name='تنزيل الملخص الموحد',exact=True).wait_for()
        async with page.expect_download() as d: await page.get_by_role('button',name='تنزيل الملخص الموحد',exact=True).click()
        await (await d.value).save_as(str(OUT/'family-summary.pdf')); await page.screenshot(path=str(OUT/'5-family.png'))
        check('A100_FAMILY_PDF','Guardian reads the newly attached receipt and downloads its actual PDF',(OUT/'family-summary.pdf').stat().st_size>1000)
        await page.set_viewport_size({'width':390,'height':844}); await page.screenshot(path=str(OUT/'6-mobile.png'))
        check('UI_MOBILE','Family summary has no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'))
        check('UI_RUNTIME','No runtime page errors',not errors)
        await b.close()

def main():
    pg=runner.find_pg_ctl(); retired=[]
    try:
        runner.start(pg); stamp=str(time.time_ns())
        for name in ('p7_synthetic','p7_recovered'):
            if r.execute(f"SELECT count(*) FROM pg_database WHERE datname='{name}';",'postgres').stdout.strip()=='1': retired.append(runner.retire(name)); r.execute(f'ALTER DATABASE {name} RENAME TO {name}_history_{stamp};','postgres')
        r.execute('CREATE DATABASE p7_synthetic;','postgres')
        runner.command(['pg_restore','-h',r.SOCKET,'-p',r.PORT,'-U','nobody','-d','p7_synthetic','--exit-on-error','/tmp/p89-final/delta/post-migration.dump'])
        tx=str(uuid.uuid4()); claim=str(uuid.uuid4())
        r.execute(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) VALUES('{tx}','{f.ACCOUNT}','in','mock','SAR','UI-{tx}','UI-NO-PROOF',100,'2026-12-10','confirmed');")
        for student in (1,2):
            sid=f'75000000-0000-0000-0000-{student:012}'
            r.execute(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO sf_obligations(id,student_id,school_id,year_id,term,kind,price_snapshot,original,amount) VALUES(gen_random_uuid(),'{sid}','{f.SCHOOL}','{f.YEAR}',2,'tuition','{{}}',5000,5000);")
        r.execute(f"SET request.jwt.claim.sub='{f.OWNER}'; SET rikaz.bank_action='claim_submit'; INSERT INTO bank_transfer_claims(id,guardian_id,school_id,account_id,amount,transfer_date,request_key,status,claim_no) VALUES('{claim}','{f.PARENT}','{f.SCHOOL}','{f.ACCOUNT}',100,'2026-12-10',gen_random_uuid(),'pending_financial','UI-LATE-PROOF'); INSERT INTO bank_transfer_claim_students(claim_id,student_id,amount) SELECT '{claim}',('75000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,50 FROM generate_series(1,2) n; INSERT INTO bank_transfer_claim_attachments(claim_id,org_id,school_id,version,storage_path,file_name,mime,size,sha256) VALUES('{claim}','{f.ORG}','{f.SCHOOL}',1,'synthetic/{claim}/proof.png','proof.png','image/png',1,repeat('b',64));")
        # A synthetic reviewed note is deliberately private and must not enter exports.
        special=str(uuid.uuid4())
        r.execute(f"SET request.jwt.claim.sub='{f.OWNER}'; INSERT INTO bank_transactions(id,account_id,direction,source,currency,bank_txn_id,bank_ref,amount,value_date,status) VALUES('{special}','{f.ACCOUNT}','out','mock','SAR','UI-FEE-{special}','=1+1',1,'2026-12-10','confirmed'); SELECT bank_txn_classify('{special}','special','PRIVATE-NOTE-RAW-ACCOUNT-ONLY-INTERNAL');")
        asyncio.run(browser(tx,claim))
    finally:
        (OUT/'checks.json').write_text(json.dumps({'environment':'actual React components bridged to authenticated local PostgreSQL roles','realAuth':False,'realSQL':True,'remoteEgress':False,'results':checks},ensure_ascii=False,indent=2))
        if (runner.DATA/'postmaster.pid').exists():
            retired.append(runner.retire('p7_synthetic')); runner.command(['runuser','-u','nobody','--',str(pg),'-D',str(runner.DATA),'stop','-m','fast'])
        (OUT/'cleanup.json').write_text(json.dumps({'retired':retired,'serverStopped':not (runner.DATA/'postmaster.pid').exists()},indent=2))

if __name__=='__main__': main()