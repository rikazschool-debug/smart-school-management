"""Focused A001/A005/A054 acceptance on the registered bank-ui-fixture only."""
import asyncio, json, os, uuid, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/tmp/p89-resume')
SHOTS = Path('/tmp/browser/bank89-resume/screenshots')
SHOTS.mkdir(parents=True, exist_ok=True)
F = json.loads(Path('/tmp/browser/bank/fixture.json').read_text())
env = {k: v.strip('"') for k, v in (line.split('=', 1) for line in Path('/dev-server/.env').read_text().splitlines() if '=' in line)}
assert env['VITE_SUPABASE_PROJECT_ID'] == 'czoaudsfbinpkwqsmhrd'

def session():
    req = urllib.request.Request(env['VITE_SUPABASE_URL'] + '/auth/v1/token?grant_type=password',
        data=json.dumps({'email': F['users']['owner']['email'], 'password': F['pw']}).encode(),
        headers={'apikey': env['VITE_SUPABASE_PUBLISHABLE_KEY'], 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req) as response:
        return json.load(response)

SCAN = """async secret => {
 const has = value => JSON.stringify(value).includes(secret);
 if (has(Object.entries(localStorage)) || has(Object.entries(sessionStorage))) return false;
 for (const info of await indexedDB.databases()) {
   if (!info.name) continue;
   const db = await new Promise((resolve,reject)=>{const r=indexedDB.open(info.name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   try { for(const name of db.objectStoreNames) {
     const rows=await new Promise((resolve,reject)=>{const r=db.transaction(name).objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     if(has(rows)) return false;
   }} finally { db.close(); }
 }
 for (const name of await caches.keys()) {
   const cache=await caches.open(name);
   for(const request of await cache.keys()) {
     if(request.url.includes(secret)) return false;
     const response=await cache.match(request);
     if(response && (await response.text()).includes(secret)) return false;
   }
 }
 return true;
}"""

async def main():
    expect.set_options(timeout=30000)
    results = []
    secret = 'synthetic-' + str(uuid.uuid4())
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context()
        page = await context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        await page.goto('http://localhost:8080', wait_until='domcontentloaded')
        await page.evaluate('value=>localStorage.setItem("sb-czoaudsfbinpkwqsmhrd-auth-token",value)', json.dumps(session()))
        await page.goto('http://localhost:8080/app/banking?tab=connections', wait_until='networkidle')
        await page.get_by_role('button', name='إضافة اتصال', exact=True).click()
        dialog = page.get_by_role('dialog')
        await expect(dialog.locator('#cn-bank option').filter(has_text='المحاكاة')).to_have_count(1)
        options = await dialog.locator('#cn-bank option').evaluate_all('items=>items.map(x=>({value:x.value,text:x.textContent}))')
        mock = next(x for x in options if x['value'] and ('محاكاة' in x['text'] or 'MOCK' in x['text']))
        await dialog.locator('#cn-bank').select_option(mock['value'])
        await dialog.locator('#cn-name').fill('قبول 8.9 — اتصال MOCK من الواجهة')
        await dialog.locator('#cn-kind').select_option('mock')
        await expect(dialog.locator('#cn-token')).to_be_visible()
        await dialog.locator('#cn-auth').select_option('api_key')
        await expect(dialog.locator('#cn-token')).to_have_count(0)
        await expect(dialog.locator('#cn-scopes')).to_have_count(0)
        await dialog.locator('#cn-kind').select_option('sftp')
        await expect(dialog.locator('#cn-sftp-host')).to_be_visible()
        await expect(dialog.locator('#cn-api')).to_have_count(0)
        await dialog.locator('#cn-kind').select_option('mock')
        await dialog.locator('#cn-auth').select_option('api_key')
        await dialog.locator('#cn-api').fill('https://mock.invalid/api')
        results.append({'id':'A005', 'pass':True, 'scope':'OAuth/API key/SFTP conditional fields'})
        await dialog.get_by_role('button', name='حفظ', exact=True).click()
        card = page.get_by_test_id('bank-connection').filter(has_text='قبول 8.9 — اتصال MOCK من الواجهة')
        await expect(card).to_be_visible()
        await card.get_by_role('button', name='الأسرار والشهادات', exact=True).click()
        dialog = page.get_by_role('dialog')
        await dialog.locator('#sec-api_key').fill(secret)
        await dialog.get_by_test_id('bank-secret-api_key').get_by_role('button', name='حفظ', exact=True).click()
        await expect(dialog.locator('#sec-api_key')).to_have_value('')
        await expect(dialog.get_by_test_id('bank-secret-api_key')).to_contain_text('مُعد — إصدار 1')
        assert await page.evaluate(SCAN, secret)
        assert secret not in json.dumps(await context.cookies())
        await dialog.get_by_role('button', name='إغلاق', exact=True).click()
        await card.get_by_role('button', name='اختبار الاتصال', exact=True).click()
        await expect(card).to_contain_text('متحقق')
        await page.screenshot(path=str(SHOTS/'created-tested.png'))
        await page.reload(wait_until='networkidle')
        await expect(card).to_be_visible()
        await expect(card).to_contain_text('متحقق')
        assert await page.evaluate(SCAN, secret)
        assert secret not in json.dumps(await context.cookies())
        assert secret not in await page.locator('body').inner_text()
        results.extend([{'id':'A001','pass':True,'scope':'created, secret saved, MOCK test passed, reloaded from server'},
                        {'id':'A054','pass':True,'scope':'synthetic API key: local/session storage, IndexedDB, Cache API, cookies, reload'}])
        await page.set_viewport_size({'width':390,'height':844})
        await page.screenshot(path=str(SHOTS/'mobile.png'))
        assert not errors
        await browser.close()
    data={'environment':'approved test project / synthetic registered fixture','passed':len(results),'failed':0,'results':results,'page_errors':[]}
    (OUT/'connection-browser.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(data,ensure_ascii=False))

asyncio.run(main())