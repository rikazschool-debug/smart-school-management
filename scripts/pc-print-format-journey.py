import asyncio, json, sys, re
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts"); sys.argv = ["x"]
import importlib.util
spec = importlib.util.spec_from_file_location("sfr", "/dev-server/scripts/sf-review-journey.py")
m = importlib.util.module_from_spec(spec)
src = open("/dev-server/scripts/sf-review-journey.py").read().split("async def main")[0]
exec(src, m.__dict__)
from playwright.async_api import async_playwright, expect

B = "http://localhost:8080"
S = Path("/tmp/browser/printfmt"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/pc/fixture.json")); E = fx["emails"]
A, B2, C = fx["bulk"]

# the printed window must style a plain <table> itself: full page width, solid cell borders, filled header row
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
      await o.goto(B + "/app/procurement?tab=requests", wait_until="domcontentloaded")
      await expect(o.get_by_label(f"تحديد الطلب {A['ref']}", exact=True)).to_be_visible(timeout=30000)
      await o.get_by_label(f"تحديد الطلب {A['ref']}", exact=True).check()
      await o.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True).check()
      bulk = o.get_by_test_id("disb-bulk-actions")
      await expect(bulk).to_contain_text("تم تحديد 2 طلب")

      pp = await printed(c, o, bulk.get_by_role("button", name="طباعة المحدد", exact=True))
      txt = await pp.locator("body").inner_text()
      assert A["ref"] in txt and B2["ref"] in txt and C["ref"] not in txt, "printed selection mismatch"
      info = await pp.evaluate(STYLE_JS)
      assert_table(info, "selected-requests print")
      logo = await pp.locator("img").first.get_attribute("src")
      assert logo and logo.startswith("data:image/"), "group logo is not embedded"
      assert "مؤسسة عهد تجريبية" in txt
      assert re.search(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", txt), "printed dates are not direction-neutral"
      assert not re.search(r"[٠-٩]", txt), "printed page still carries Arabic-Indic digits"
      await pp.screenshot(path=str(S / "1_selected_print.png"))
      open(S / "1_selected_print.txt", "w").write(txt)
      await pp.close()
      print("check 1 ok: selected print is a bordered full-width table with the group logo")

      fp = await printed(c, o, o.get_by_role("button", name="طباعة", exact=True))
      ftxt = await fp.locator("body").inner_text()
      assert A["ref"] in ftxt and B2["ref"] in ftxt and C["ref"] in ftxt, "full-list print lost a request"
      assert_table(await fp.evaluate(STYLE_JS), "full-list print")
      await fp.screenshot(path=str(S / "2_full_list_print.png"))
      await fp.close()
      print("check 2 ok: full-list print keeps every request and the same table styling")

      await o.goto(B + f"/app/procurement?tab=requests&d={A['id']}", wait_until="domcontentloaded")
      dp = await printed(c, o, o.get_by_role("button", name="طباعة", exact=True))
      dtxt = await dp.locator("body").inner_text()
      assert "تاريخ الصرف المعتمد" in dtxt, "printed summary has no approved payment date"
      assert re.search(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", dtxt), "summary dates are not direction-neutral"
      assert not re.search(r"[٠-٩]", dtxt), "summary still carries Arabic-Indic digits"
      assert_table(await dp.evaluate(STYLE_JS), "request summary print")
      await expect(dp.locator("img").first).to_be_visible(timeout=15000)
      slogo = await dp.locator("img").first.get_attribute("src")
      assert slogo and slogo.startswith("data:image/") and slogo != logo, "branch summary did not use its school logo"
      await dp.screenshot(path=str(S / "3_summary_print.png"))
      open(S / "3_summary_print.txt", "w").write(dtxt)
      await dp.close()
      print("check 3 ok: request summary prints as a bordered table with its school logo")
    except Exception:
      await o.screenshot(path=str(S / "failure.png")); print(await o.locator("body").aria_snapshot()); raise
    await c.close()

    c2, p = await m.login(b, E["disburser"], fx["pw"])
    try:
      await p.goto(B + "/app/procurement?tab=requests", wait_until="domcontentloaded")
      await expect(p.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True)).to_be_visible(timeout=30000)
      await p.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True).check()
      bulk2 = p.get_by_test_id("disb-bulk-actions")
      sp = await printed(c2, p, bulk2.get_by_role("button", name="طباعة المحدد", exact=True))
      stxt = await sp.locator("body").inner_text()
      assert B2["ref"] in stxt and A["ref"] not in stxt and C["ref"] not in stxt, "school print showed another request"
      assert_table(await sp.evaluate(STYLE_JS), "school workspace print")
      await sp.screenshot(path=str(S / "4_school_print.png"))
      await sp.close()
      print("check 4 ok: school workspace print is styled and limited to its own request")

      await p.set_viewport_size({"width": 390, "height": 844})
      await expect(bulk2).to_be_visible()
      overflow = await p.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
      assert not overflow, "phone page overflows horizontally"
      await p.screenshot(path=str(S / "5_phone_list.png"))
      print("check 5 ok: the list still fits a phone screen")
    except Exception:
      await p.screenshot(path=str(S / "failure2.png")); print(await p.locator("body").aria_snapshot()); raise
    await c2.close(); await b.close()

asyncio.run(main())
