import asyncio, json, sys, re
sys.path.insert(0, "/dev-server/scripts"); sys.argv=["x"]
import importlib.util
spec = importlib.util.spec_from_file_location("sfr", "/dev-server/scripts/sf-review-journey.py"); m = importlib.util.module_from_spec(spec)
src = open("/dev-server/scripts/sf-review-journey.py").read().split("async def main")[0]; exec(src, m.__dict__)
from playwright.async_api import async_playwright, expect
B="http://localhost:8080"; S="/tmp/browser/disb2/"; fx=json.load(open("/tmp/browser/pc/fixture.json")); E=fx["emails"]
PAY_DATE="2026-12-20"; DUE="2026-12-31"; NOTE="TRX-777"
async def snap(p):
    print(p.url); print(await p.locator("body").aria_snapshot()); await p.screenshot(path=S+"failure.png")
async def main():
  async with async_playwright() as pw:
    b = await pw.chromium.launch(headless=True)
    c, o = await m.login(b, E["owner"], fx["pw"])
    try:
      await o.goto(B+"/app/procurement?tab=requests", wait_until="domcontentloaded")
      nav = o.locator("[data-workspace-nav]")
      await expect(nav.get_by_text("العهد والمشتريات", exact=True)).to_be_visible(timeout=30000)
      await expect(nav.get_by_text("حسابات الطلاب", exact=True)).to_be_visible()
      await expect(nav.get_by_text("الموارد والخدمات", exact=True)).to_have_count(0)
      await expect(nav.get_by_role("link", name="الأرشيف")).to_have_count(0)
      await expect(nav.get_by_role("link", name="طلبات الصرف", exact=True)).to_be_visible()
      print("check 1 ok: two main entries, no «الموارد والخدمات», no archive")
      await o.locator("aside").first.screenshot(path=S+"1_sidebar.png")
    except Exception: await snap(o); raise
    await c.close()
    c, f = await m.login(b, E["officer"], fx["pw"])
    try:
      await f.goto(B+"/app/procurement?tab=requests&disb=1", wait_until="domcontentloaded")
      await expect(f.get_by_label("نوع الطلب 1")).to_be_visible(timeout=30000)
      await expect(f.get_by_label("نوع الطلب", exact=True)).to_have_count(0)
      await f.get_by_label("الجهة", exact=True).select_option("owner")
      await f.get_by_label("نوع الطلب 1").select_option("invoice")
      await f.get_by_label("الوصف 1").fill("فاتورة كهرباء"); await f.get_by_label("المبلغ 1").fill("100")
      await f.get_by_label("رقم المفوتر 1").fill("300123"); await f.get_by_label("رقم الفاتورة 1").fill("F-9")
      await f.get_by_label("تاريخ الاستحقاق 1").fill(DUE)
      await f.get_by_role("button", name="إضافة بند آخر").click()
      await f.get_by_label("نوع الطلب 2").select_option("dues")
      await f.get_by_label("الوصف 2").fill("مستحقات مورد"); await f.get_by_label("المبلغ 2").fill("50")
      await f.get_by_label("البنك 2").fill("الراجحي"); await f.get_by_label("رقم الآيبان 2").fill("SA44")
      await f.screenshot(path=S+"2_form.png")
      await f.get_by_role("button", name="تقديم الطلب").click()
      await expect(f).to_have_url(re.compile(r"d="), timeout=20000)
      did = re.search(r"d=([0-9a-f-]+)", f.url).group(1)
      print("check 2 ok: request with two lines of different types submitted")
    except Exception: await snap(f); raise
    await c.close()
    c, o = await m.login(b, E["owner"], fx["pw"])
    try:
      await o.goto(B+f"/app/procurement?tab=requests&d={did}", wait_until="domcontentloaded")
      await expect(o.get_by_role("cell", name="مستحقات", exact=True)).to_be_visible(timeout=30000)
      await o.get_by_role("button", name="اعتماد البند 1", exact=True).click(); await expect(o.get_by_test_id("line-mark-1")).to_have_attribute("data-mark","approved")
      await o.get_by_role("button", name="اعتماد البند 2", exact=True).click(); await expect(o.get_by_test_id("line-mark-2")).to_have_attribute("data-mark","approved")
      fin = o.get_by_role("button", name="موافق", exact=True); await expect(fin).to_be_disabled()
      await o.get_by_label("تاريخ الصرف").fill(PAY_DATE); await expect(fin).to_be_enabled(); await fin.click()
      cf = o.get_by_role("alertdialog"); await expect(cf).to_contain_text(PAY_DATE); await cf.get_by_role("button").last.click()
      await expect(o.get_by_text("تمت الموافقة على الطلب")).to_be_visible()
      await expect(o.get_by_text(PAY_DATE).first).to_be_visible()
      await expect(o.get_by_role("button", name="تعميد وطباعة الملخص")).to_have_count(0)
      print("check 3 ok: system manager approves only with a payment date; cannot commission")
      await o.screenshot(path=S+"3_approved.png")
    except Exception: await snap(o); raise
    await c.close()
    c, a = await m.login(b, E["disburser"], fx["pw"])
    try:
      await a.goto(B+f"/app/procurement?tab=requests&d={did}", wait_until="domcontentloaded")
      cb = a.get_by_role("button", name="تعميد وطباعة الملخص"); await expect(cb).to_be_visible(timeout=30000)
      ref = re.search(r"DR-\d{4}-\d{4}", await a.locator("body").inner_text()).group(0)
      # the commissioning click must open the printed summary and download it
      async with c.expect_page() as pi, a.expect_download(timeout=120000) as di:
          await cb.click(); await a.get_by_role("alertdialog").get_by_role("button").last.click()
      pp = await pi.value; dl = await di.value
      await expect(a.get_by_text("عُمّد الطلب", exact=True)).to_be_visible(timeout=20000)
      await expect(cb).to_have_count(0, timeout=20000)
      await expect(a.get_by_text("تعميد المحاسب").first).to_be_visible()
      print("check 4 ok: accountant commissioned; button gone")
      await a.screenshot(path=S+"4_commissioned.png")
      await pp.wait_for_load_state("domcontentloaded")
      txt = await pp.locator("body").inner_text()
      open(S+"5_summary.txt","w").write(txt)
      need = [ref, "تاريخ الصرف المعتمد", PAY_DATE, "فاتورة كهرباء", "مستحقات مورد", "300123", "F-9", "الراجحي", "SA44", DUE,
              "نوع الطلب", "الجهة", "مقدّم الطلب", "تاريخ الطلب", "تاريخ الاعتماد", "المبلغ المطلوب", "المبلغ المعتمد",
              "تعميد المحاسب", "ملاحظة الدفع", "اعتمد البند", "سجل الحركات", "الإجمالي"]
      missing = [x for x in need if x not in txt]
      assert not missing, f"summary missing: {missing}"
      await pp.screenshot(path=S+"5_summary.png", full_page=False)
      print(f"check 5 ok: printed summary carries every request field incl. the approved payment date ({PAY_DATE}); pdf downloaded: {dl.suggested_filename}")
    except Exception: await snap(a); raise
    await c.close()
    # payment of an owner-target request belongs to the system manager (org-wide disburse), so check 6 runs as the owner
    c, o = await m.login(b, E["owner"], fx["pw"])
    try:
      await o.goto(B+f"/app/procurement?tab=requests&d={did}", wait_until="domcontentloaded")
      pb = o.get_by_role("button", name="تسجيل الدفع"); await expect(pb).to_be_visible(timeout=30000)
      await pb.click()
      d2 = o.get_by_role("alertdialog")
      await d2.get_by_label("ملاحظة الدفع (مرجع التحويل مثلًا)").fill(NOTE)
      await d2.get_by_role("button", name="تسجيل الدفع").click()
      await expect(o.get_by_text("سُجّل الدفع")).to_be_visible(timeout=20000)
      async with c.expect_page() as pi2:
          await o.get_by_role("button", name="طباعة", exact=True).click()
      pp2 = await pi2.value
      await pp2.wait_for_load_state("domcontentloaded")
      txt2 = await pp2.locator("body").inner_text()
      assert NOTE in txt2, "payment note missing from the summary"
      assert PAY_DATE in txt2 and ref in txt2, "payment date / ref missing after payment"
      await pp2.screenshot(path=S+"6_summary_paid.png", full_page=False)
      print("check 6 ok: after payment the summary carries the payment note too")
    except Exception: await snap(o); raise
    await c.close(); await b.close()
asyncio.run(main())
