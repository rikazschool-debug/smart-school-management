import asyncio, json, sys
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts"); sys.argv = ["x"]
import importlib.util
spec = importlib.util.spec_from_file_location("sfr", "/dev-server/scripts/sf-review-journey.py")
m = importlib.util.module_from_spec(spec)
src = open("/dev-server/scripts/sf-review-journey.py").read().split("async def main")[0]
exec(src, m.__dict__)
from playwright.async_api import async_playwright, expect

B = "http://localhost:8080"
S = Path("/tmp/browser/pcprintsec"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/pc/fixture.json")); E = fx["emails"]
CUSTODY = fx["custody"]

STYLE_JS = """() => {
  const t = document.querySelector('table');
  if (!t) return { table: false };
  const td = t.querySelector('td'), th = t.querySelector('th');
  const cs = (el) => el ? getComputedStyle(el) : null;
  const ctd = cs(td), cth = cs(th);
  const thead = t.querySelector('thead');
  return {
    table: true,
    tableWidth: t.getBoundingClientRect().width,
    bodyWidth: document.body.clientWidth,
    tdBorder: ctd ? ctd.borderTopStyle + ' ' + ctd.borderTopWidth : '',
    tdPad: ctd ? ctd.paddingTop : '',
    thBg: cth ? cth.backgroundColor : '',
    thWeight: cth ? cth.fontWeight : '',
    collapse: cs(t).borderCollapse,
    headerGroup: thead ? getComputedStyle(thead).display : 'missing',
    rows: t.querySelectorAll('tbody tr').length,
  };
}"""

def assert_table(info, label):
    assert info.get("table"), f"{label}: printed page has no table"
    assert info["tableWidth"] >= info["bodyWidth"] * 0.9, f"{label}: table is only {info['tableWidth']:.0f}px of {info['bodyWidth']:.0f}px page"
    assert info["tdBorder"] == "solid 1px", f"{label}: cells are not bordered ({info['tdBorder']!r})"
    assert info["collapse"] == "collapse", f"{label}: borders are not collapsed ({info['collapse']!r})"
    assert info["thBg"] not in ("", "rgba(0, 0, 0, 0)", "transparent"), f"{label}: header row has no fill ({info['thBg']!r})"
    assert info["thWeight"] in ("700", "bold"), f"{label}: header text is not bold ({info['thWeight']!r})"
    assert info["headerGroup"] == "table-header-group", f"{label}: header does not repeat across pages ({info['headerGroup']!r})"
    assert info["tdPad"] not in ("", "0px"), f"{label}: cells have no padding ({info['tdPad']!r})"
    assert info["rows"] > 0, f"{label}: printed table has no data rows"

async def printed(context, page, button):
    async with context.expect_page() as pi:
        await button.click()
    pp = await pi.value
    await pp.wait_for_load_state("domcontentloaded")
    await pp.wait_for_timeout(900)
    return pp

async def main():
  async with async_playwright() as pw:
    b = await pw.chromium.launch(headless=True)
    c, o = await m.login(b, E["owner"], fx["pw"])
    try:
      # 1. custody list prints as a styled table with its own records
      await o.goto(B + "/app/procurement?tab=custodies", wait_until="domcontentloaded")
      btn = o.get_by_role("button", name="طباعة", exact=True).first
      await expect(btn).to_be_visible(timeout=30000)
      pp = await printed(c, o, btn)
      txt = await pp.locator("body").inner_text()
      assert_table(await pp.evaluate(STYLE_JS), "custody list print")
      assert "مشتريات الفصل" in txt, "printed custody list has no custody record"
      await pp.screenshot(path=str(S / "1_custodies_print.png"))
      open(S / "1_custodies_print.txt", "w").write(txt)
      await pp.close()
      print("check 1 ok: the custodies tab prints a bordered table with its records")

      # 2. a custody's movement statement prints too
      await o.goto(B + f"/app/procurement?tab=custodies&c={CUSTODY}", wait_until="domcontentloaded")
      btn2 = o.get_by_role("button", name="طباعة", exact=True).first
      await expect(btn2).to_be_visible(timeout=30000)
      pp2 = await printed(c, o, btn2)
      assert_table(await pp2.evaluate(STYLE_JS), "custody statement print")
      await pp2.screenshot(path=str(S / "2_custody_statement_print.png"))
      await pp2.close()
      print("check 2 ok: a custody statement prints as a bordered table")

      # 3. purchases register prints with its own rows
      await o.goto(B + "/app/procurement?tab=expenses", wait_until="domcontentloaded")
      btn3 = o.get_by_role("button", name="طباعة", exact=True).first
      await expect(btn3).to_be_visible(timeout=30000)
      pp3 = await printed(c, o, btn3)
      txt3 = await pp3.locator("body").inner_text()
      assert_table(await pp3.evaluate(STYLE_JS), "purchases print")
      assert "قرطاسية" in txt3, "printed purchases have no purchase row"
      await pp3.screenshot(path=str(S / "3_expenses_print.png"))
      await pp3.close()
      print("check 3 ok: the purchases tab prints a bordered table with its purchases")

      # 4. the reports panel prints the report it shows
      await o.goto(B + "/app/procurement?tab=reports", wait_until="domcontentloaded")
      btn4 = o.get_by_role("button", name="طباعة", exact=True).first
      await expect(btn4).to_be_visible(timeout=30000)
      pp4 = await printed(c, o, btn4)
      assert_table(await pp4.evaluate(STYLE_JS), "report print")
      await pp4.screenshot(path=str(S / "4_reports_print.png"))
      await pp4.close()
      print("check 4 ok: the reports panel prints a bordered table")

      # 5. the suppliers tab prints when it has records and says so when it has none
      await o.goto(B + "/app/procurement?tab=suppliers", wait_until="domcontentloaded")
      btn5 = o.get_by_role("button", name="طباعة", exact=True).first
      await expect(btn5).to_be_visible(timeout=30000)
      if await o.locator("table tbody tr").count():
        pp5 = await printed(c, o, btn5)
        info5 = await pp5.evaluate(STYLE_JS)
        assert_table(info5, "supplier print")
        assert info5["rows"] > 0, "supplier print has no data rows"
        await pp5.screenshot(path=str(S / "5_suppliers_print.png"))
        await pp5.close()
        print("check 5 ok: the suppliers tab prints a bordered table with its records")
      else:
        before = len(c.pages)
        await btn5.click()
        await o.wait_for_timeout(800)
        assert len(c.pages) == before, "print on an empty supplier list opened a window"
        assert await o.get_by_text("لا بيانات للتصدير").first.is_visible(), "empty supplier print gave no honest message"
        await o.screenshot(path=str(S / "5_suppliers_empty.png"))
        print("check 5 ok: an empty section reports it instead of printing a blank page")
    except Exception:
      await o.screenshot(path=str(S / "failure.png")); print(await o.locator("body").aria_snapshot()); raise
    finally:
      await b.close()

asyncio.run(main())
