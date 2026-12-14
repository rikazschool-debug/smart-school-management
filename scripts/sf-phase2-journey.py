# Signed-in phase-2 finance review for 4 temporary roles, desktop 1280 and phone 390. Needs sf-phase2-fixture.ts setup; run disable after.
import asyncio, json, requests
from pathlib import Path
from playwright.async_api import async_playwright
env = {k: v.strip('"') for k, v in (l.split("=", 1) for l in open("/dev-server/.env").read().splitlines() if "=" in l)}
URL, PK, REF = env["VITE_SUPABASE_URL"], env["VITE_SUPABASE_PUBLISHABLE_KEY"], env["VITE_SUPABASE_PROJECT_ID"]
S = Path("/tmp/browser/sfp2/shots"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/sfp2/fixture.json"))
VIEWS = ["dashboard", "collect", "outlet_report", "channels", "wafeq"]
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch()
    for tag, u in fx["users"].items():
      tok = requests.post(f"{URL}/auth/v1/token?grant_type=password", headers={"apikey": PK}, json={"email": u["email"], "password": fx["pw"]}).json()
      for w in (1280, 390):
        ctx = await b.new_context(viewport={"width": w, "height": 1800}, locale="ar"); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)[:120]))
        await pg.goto("http://localhost:8080/", wait_until="domcontentloaded")
        await pg.evaluate("([k,v]) => localStorage.setItem(k,v)", [f"sb-{REF}-auth-token", json.dumps(tok)])
        for v in VIEWS:
          await pg.goto(f"http://localhost:8080/app/finance?v={v}", wait_until="domcontentloaded")
          try: await pg.get_by_role("main").first.wait_for(timeout=20000)
          except Exception: pass
          await pg.wait_for_function("() => !document.body.innerText.includes('جارٍ التحميل')", timeout=20000) if True else None
          txt = (await pg.locator("main").first.inner_text())[:160].replace("\n", " | ") if await pg.locator("main").count() else (await pg.locator("body").inner_text())[:160]
          ovf = await pg.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 2")
          await pg.screenshot(path=str(S / f"{tag}_{w}_{v}.png"))
          print(f"{tag}\t{w}\t{v}\toverflow={ovf}\t{txt}")
        if errs: print("PAGEERRORS", tag, w, errs[:3])
        await ctx.close()
    await b.close()
asyncio.run(main())
