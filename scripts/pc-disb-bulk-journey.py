import asyncio, json, sys, re, zipfile
from pathlib import Path
sys.path.insert(0, "/dev-server/scripts"); sys.argv = ["x"]
import importlib.util
spec = importlib.util.spec_from_file_location("sfr", "/dev-server/scripts/sf-review-journey.py")
m = importlib.util.module_from_spec(spec)
src = open("/dev-server/scripts/sf-review-journey.py").read().split("async def main")[0]
exec(src, m.__dict__)
from playwright.async_api import async_playwright, expect

B = "http://localhost:8080"
S = Path("/tmp/browser/disbbulk"); S.mkdir(parents=True, exist_ok=True)
fx = json.load(open("/tmp/browser/pc/fixture.json")); E = fx["emails"]
A, B2, C = fx["bulk"]

async def snap(p):
    print(p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=str(S / "failure.png"))

async def printed(context, page, button):
    async with context.expect_page() as pi:
        await button.click()
    pp = await pi.value
    await pp.wait_for_load_state("domcontentloaded")
    return pp

async def main():
  async with async_playwright() as pw:
    b = await pw.chromium.launch(headless=True)
    c, o = await m.login(b, E["owner"], fx["pw"])
    try:
      await o.goto(B + "/app/procurement?tab=requests", wait_until="domcontentloaded")
      await expect(o.get_by_label(f"تحديد الطلب {A['ref']}", exact=True)).to_be_visible(timeout=30000)
      await expect(o.get_by_role("img", name="مؤسسة عهد تجريبية", exact=True)).to_be_visible()
      await o.get_by_label(f"تحديد الطلب {A['ref']}", exact=True).check()
      await o.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True).check()
      bulk = o.get_by_test_id("disb-bulk-actions")
      await expect(bulk).to_contain_text("تم تحديد 2 طلب")
      assert A["id"] not in o.url and B2["id"] not in o.url, "checkbox opened the request"
      await o.screenshot(path=str(S / "1_selected_two.png"))
      print("check 1 ok: exactly two requests selected without opening a row")

      all_box = o.get_by_test_id("disb-select-all")
      await all_box.check(); await expect(bulk).to_contain_text("تم تحديد 3 طلب")
      await all_box.uncheck(); await expect(o.get_by_test_id("disb-bulk-actions")).to_have_count(0)
      await o.get_by_label(f"تحديد الطلب {A['ref']}", exact=True).check()
      await o.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True).check()
      print("check 2 ok: select-all selects and clears all visible requests")

      async with o.expect_download(timeout=120000) as di:
        await bulk.get_by_role("button", name="Excel", exact=True).click()
      dl = await di.value; xlsx = S / "selected.xlsx"; await dl.save_as(str(xlsx))
      with zipfile.ZipFile(xlsx) as z:
        xml = " ".join(z.read(n).decode("utf-8", "ignore") for n in z.namelist() if n.endswith(".xml"))
      assert A["ref"] in xml and B2["ref"] in xml and C["ref"] not in xml, "Excel does not contain exactly the selected refs"
      print("check 3 ok: Excel contains the two selected refs and excludes the third")

      async with o.expect_download(timeout=120000) as di2:
        await bulk.get_by_role("button", name="PDF", exact=True).click()
      dl2 = await di2.value; pdf = S / "selected.pdf"; await dl2.save_as(str(pdf))
      assert pdf.stat().st_size > 1000, "empty PDF"
      print(f"check 4 ok: selected PDF downloaded ({pdf.stat().st_size} bytes)")

      pp = await printed(c, o, bulk.get_by_role("button", name="طباعة المحدد", exact=True))
      txt = await pp.locator("body").inner_text()
      assert A["ref"] in txt and B2["ref"] in txt and C["ref"] not in txt, "printed selection mismatch"
      await expect(pp.locator("img").first).to_be_visible(timeout=15000)
      group_logo = await pp.locator("img").first.get_attribute("src")
      assert group_logo and group_logo.startswith("data:image/"), "group logo is not embedded"
      assert "مؤسسة عهد تجريبية" in txt
      await pp.screenshot(path=str(S / "2_group_selected_print.png"))
      open(S / "group_print.txt", "w").write(txt)
      await pp.close()
      print("check 5 ok: group print contains only selected refs and the embedded group logo")

      await o.goto(B + f"/app/procurement?tab=requests&d={A['id']}", wait_until="domcontentloaded")
      detail_print = o.get_by_role("button", name="طباعة", exact=True)
      await expect(detail_print).to_be_visible(timeout=30000)
      dp = await printed(c, o, detail_print)
      dtxt = await dp.locator("body").inner_text()
      await expect(dp.locator("img").first).to_be_visible(timeout=15000)
      school_logo = await dp.locator("img").first.get_attribute("src")
      assert school_logo and school_logo.startswith("data:image/") and school_logo != group_logo, "branch detail did not switch to school logo"
      assert "الفرع الرئيسي" in dtxt
      await dp.screenshot(path=str(S / "3_branch_detail_school_logo.png"))
      await dp.close()
      print("check 6 ok: a branch request opened from group view uses its school logo")
    except Exception:
      await snap(o); raise
    await c.close()

    c, p = await m.login(b, E["disburser"], fx["pw"])
    try:
      await p.goto(B + "/app/procurement?tab=requests", wait_until="domcontentloaded")
      await expect(p.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True)).to_be_visible(timeout=30000)
      await p.get_by_label(f"تحديد الطلب {B2['ref']}", exact=True).check()
      bulk2 = p.get_by_test_id("disb-bulk-actions")
      sp = await printed(c, p, bulk2.get_by_role("button", name="طباعة المحدد", exact=True))
      stxt = await sp.locator("body").inner_text()
      await expect(sp.locator("img").first).to_be_visible(timeout=15000)
      workspace_logo = await sp.locator("img").first.get_attribute("src")
      assert workspace_logo == school_logo and workspace_logo != group_logo, "school workspace used the wrong logo"
      assert B2["ref"] in stxt and A["ref"] not in stxt and C["ref"] not in stxt
      await sp.screenshot(path=str(S / "4_school_selected_print.png"))
      await sp.close()
      print("check 7 ok: school workspace print uses the school logo and only its selected request")

      await p.set_viewport_size({"width": 390, "height": 844})
      await expect(bulk2).to_be_visible()
      await p.screenshot(path=str(S / "5_mobile_bulk.png"))
      overflow = await p.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
      assert not overflow, "phone page overflows horizontally"
      print("check 8 ok: selected actions remain available at 390px without page overflow")
    except Exception:
      await snap(p); raise
    await c.close(); await b.close()

asyncio.run(main())
