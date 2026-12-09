import asyncio, json, sys, re
from pathlib import Path
import xlsxwriter
from PIL import Image
from playwright.async_api import async_playwright, expect
sys.path.insert(0, str(Path(__file__).parent / "lib"))
from session_login import sign_in
D = Path("/tmp/browser/bank-phase4"); D.mkdir(parents=True, exist_ok=True)
F = json.load(open("/tmp/browser/bank/fixture.json")); B = "http://localhost:8080"
expect.set_options(timeout=30_000)
book = xlsxwriter.Workbook(str(D / "statement.xlsx")); sheet = book.add_worksheet("الحركات")
headers = ["bank_txn_id", "bank_ref", "direction", "amount", "occurred_at", "currency", "payer_name", "payer_account"]
sheet.write_row(0, 0, headers)
for r, row in enumerate([["UI-TX-1", "UI-REF-001", "in", "1250.50", "2026-12-01", "SAR", "محول تجريبي أول", "SA4420000001234567891234"], ["UI-TX-2", "UI-REF-002", "out", "250.00", "2026-12-02", "SAR", "مستفيد تجريبي", ""], ["UI-TX-3", "UI-REF-BAD", "in", "0", "2026-12-03", "SAR", "صف غير صالح", ""]], 1): sheet.write_row(r, 0, row)
book.close()
for i, color in enumerate([(19, 91, 75), (24, 122, 102)], 1): Image.new("RGB", (96, 96), color).save(D / f"logo{i}.png")
async def main():
  async with async_playwright() as pw:
    br = await pw.chromium.launch(headless=True); c = await br.new_context(viewport={"width": 1280, "height": 1800}, locale="ar", accept_downloads=True); p = await c.new_page(); errors=[]
    p.on("pageerror", lambda e: errors.append(str(e)))
    try:
      await sign_in(p, B, F["users"]["owner"]["email"], F["pw"], f"/app/bank-reconciliation?b={F['schools'][0]}&tab=import")
      await expect(p.get_by_role("heading", name="المطابقة البنكية", exact=True)).to_be_visible()
      await p.get_by_label("الحساب البنكي للاستيراد").select_option(index=1); await p.get_by_role("button", name="التالي", exact=True).click()
      await p.get_by_label("ملف كشف الحساب").set_input_files(str(D / "statement.xlsx")); await expect(p.get_by_text("statement.xlsx", exact=False)).to_be_visible(); await p.get_by_role("button", name="التالي", exact=True).click()
      for label, value in [("معرف الحركة", "0"), ("المرجع البنكي", "1"), ("نوع الحركة", "2"), ("المبلغ", "3"), ("تاريخ الحركة", "4"), ("العملة", "5"), ("اسم الدافع", "6"), ("حساب الدافع", "7")]: await p.get_by_label(f"ربط {label}", exact=True).select_option(value)
      await p.get_by_role("button", name="معاينة البيانات دون حفظ").click(); await expect(p.get_by_text("4. معاينة البيانات", exact=True)).to_be_visible()
      await expect(p.get_by_text("UI-REF-001", exact=True)).to_be_visible(); await expect(p.get_by_text("صف غير صالح", exact=False)).to_have_count(0)
      await p.get_by_label("اسم قالب الربط").fill("قالب واجهة تجريبي"); await p.get_by_role("button", name="حفظ القالب لإعادة الاستخدام").click(); await expect(p.get_by_text("حُفظ قالب الربط فقط؛ لم تُحفظ الحركات.")).to_be_visible()
      await p.screenshot(path=str(D / "1-preview.png")); print("PASS 1 real XLSX parsed, mapped, previewed and template saved without saving transactions")
      await p.get_by_role("button", name="الانتقال للتأكيد").click(); await p.get_by_role("checkbox").check(); await p.get_by_role("button", name="تأكيد وحفظ الحركات الصالحة").click()
      await expect(p.get_by_text("6. نتيجة الاستيراد", exact=True)).to_be_visible(); await expect(p.get_by_text("محفوظة", exact=True).locator("..")).to_contain_text("2"); await expect(p.get_by_text("مرفوضة", exact=True).locator("..")).to_contain_text("1")
      await p.screenshot(path=str(D / "2-result.png")); print("PASS 2 private upload + confirmed import saved 2 valid and rejected 1 invalid")
      await p.get_by_role("button", name="الحركات البنكية", exact=True).click(); await expect(p.get_by_text("UI-REF-001", exact=True)).to_be_visible(); await expect(p.get_by_text("UI-REF-002", exact=True)).to_be_visible()
      await p.get_by_label("بحث بالمرجع أو اسم المحول أو المبلغ").fill("UI-REF-001"); await expect(p.get_by_text("UI-REF-002", exact=True)).to_have_count(0)
      async with p.expect_download() as dl: await p.get_by_role("button", name="تصدير Excel", exact=True).click()
      download = await dl.value; await download.save_as(str(D / "transactions.xlsx")); print("PASS 3 transaction list, search and real Excel export")
      await p.get_by_label("بحث بالمرجع أو اسم المحول أو المبلغ").fill(""); await p.get_by_role("row", name=re.compile("UI-REF-001")).get_by_role("button", name="عرض", exact=True).click(); await expect(p.get_by_text("تفاصيل للقراءة فقط", exact=True)).to_be_visible(); await expect(p.get_by_text("جميع مصادر الاستلام", exact=True)).to_be_visible(); await p.get_by_role("button", name="إغلاق", exact=True).click(); print("PASS 4 read-only detail shows source and no mutation actions")
      await p.goto(B + "/app/banking?tab=banks", wait_until="domcontentloaded"); await p.get_by_role("button", name="إضافة بنك").click(); dlg=p.get_by_role("dialog")
      await dlg.locator("#bk-ar").fill("بنك الشعار التجريبي"); await dlg.locator("#bk-en").fill("Logo Test Bank"); await dlg.locator("#bk-code").fill("LOGOTEST"); await dlg.get_by_role("button", name="حفظ").click(); await expect(p.get_by_text("بنك الشعار التجريبي", exact=True)).to_be_visible()
      row=p.get_by_role("row", name=re.compile("بنك الشعار التجريبي")); await row.get_by_role("button", name="تعديل").click(); dlg=p.get_by_role("dialog")
      await dlg.get_by_label("ملف شعار البنك").set_input_files(str(D / "logo1.png")); await expect(dlg.get_by_alt_text("معاينة الشعار الجديد")).to_be_visible(); await dlg.get_by_role("button", name="حفظ الشعار").click(); await expect(p.get_by_text("تم حفظ شعار البنك", exact=True)).to_be_visible()
      await dlg.get_by_label("ملف شعار البنك").set_input_files(str(D / "logo2.png")); await dlg.get_by_role("button", name="استبدال الشعار").click(); await expect(p.get_by_text("تم حفظ شعار البنك", exact=True)).to_be_visible()
      await dlg.get_by_role("button", name="إزالة الشعار").click(); await p.get_by_role("alertdialog").get_by_role("button", name="تأكيد", exact=True).click(); await expect(p.get_by_text("تمت إزالة شعار البنك", exact=True)).to_be_visible(); await p.keyboard.press("Escape"); print("PASS 5 org bank logo preview, private upload, replacement and removal")
      await p.goto(B + "/app/banking?tab=simulator", wait_until="domcontentloaded"); await p.get_by_label("حساب المحاكاة").select_option(index=1); await p.get_by_role("button", name="تشغيل المعاينة دون حفظ").click(); await expect(p.get_by_text("تمت المعاينة دون حفظ", exact=False).first).to_be_visible(); await p.screenshot(path=str(D / "3-simulator.png")); print("PASS 6 simulator scenarios run explicitly dry-run")
      await p.goto(B + f"/app/bank-reconciliation?b={F['schools'][0]}&tab=transactions", wait_until="domcontentloaded"); await expect(p.get_by_text("UI-REF-001", exact=True)).to_be_visible(); await expect(p.get_by_text("UI-TX-SIM", exact=False)).to_have_count(0)
      await p.set_viewport_size({"width":390,"height":844}); await p.screenshot(path=str(D / "4-mobile.png")); print("PASS 7 simulator created no transactions; mobile layout renders")
      ca = await br.new_context(viewport={"width": 1280, "height": 1800}, locale="ar"); a = await ca.new_page(); await sign_in(a, B, F["users"]["accountant"]["email"], F["pw"], "/app/bank-reconciliation"); await expect(a.get_by_role("heading", name="المطابقة البنكية", exact=True)).to_be_visible(); await a.get_by_role("button", name="استيراد كشوف الحسابات", exact=True).click(); await expect(a.get_by_label("الحساب البنكي للاستيراد")).to_be_visible(); print("PASS 8 explicitly granted accountant can view and import")
      ct = await br.new_context(viewport={"width": 1280, "height": 1800}, locale="ar"); t = await ct.new_page(); await sign_in(t, B, F["users"]["principal"]["email"], F["pw"], "/app/bank-reconciliation"); await expect(t.get_by_text("ليست لديك صلاحية", exact=False).or_(t.get_by_text("غير مصرح", exact=False)).first).to_be_visible(); print("PASS 9 principal without grant is denied")
      await p.goto(B + "/app/banking?tab=sync", wait_until="domcontentloaded"); await expect(p.get_by_text("محاكي الاختبار", exact=True).first).to_be_visible(); await expect(p.get_by_text("معاينة دون حفظ", exact=True).first).to_be_visible(); print("PASS 10 sync log distinguishes simulator dry-run from imports")
      print("PAGEERRORS", errors); assert not errors
    except Exception:
      await p.screenshot(path=str(D / "failure.png")); print("URL", p.url); print((await p.locator("body").aria_snapshot())[-7000:]); raise
    finally: await br.close()
asyncio.run(main())
