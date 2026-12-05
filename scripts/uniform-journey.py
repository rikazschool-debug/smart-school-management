import asyncio, json, sys, re, time
from pathlib import Path
from PIL import Image, ImageDraw
sys.path.insert(0, "/dev-server/scripts")
from lib.session_login import sign_in
from playwright.async_api import async_playwright, expect

BASE = "http://localhost:8080"
ROOT = Path("/tmp/browser/uniform")
SHOTS = ROOT / "screenshots"
OUT = Path("/mnt/documents/uniform-2026-12-05")
SHOTS.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)
fx = json.load(open(ROOT / "fixture.json"))
users = {u["email"].split("-")[1]: u for u in fx["users"]}
name = f"زي المتصفح التجريبي {int(time.time())}"

for filename, color, label in [("uniform-front.png", "#0f766e", "FRONT"), ("uniform-back.png", "#155e75", "BACK")]:
    image = Image.new("RGB", (720, 720), color)
    draw = ImageDraw.Draw(image)
    draw.rectangle((190, 130, 530, 590), fill="#f8fafc", outline="#0f172a", width=8)
    draw.text((300, 360), label, fill="#0f172a")
    image.save(ROOT / filename)

async def main():
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        context = await browser.new_context()
        page = await context.new_page()
        await sign_in(page, BASE, users["pa"]["email"], users["pa"]["password"], "/app/uniform")
        await expect(page.get_by_role("heading", name="الزي المدرسي", exact=True).first).to_be_visible(timeout=30000)
        await expect(page.get_by_role("link", name="الزي المدرسي", exact=True)).to_be_visible()
        await page.screenshot(path=str(SHOTS / "1_menu_uniform.png"))
        print("PASS 1 principal menu: شؤون الطلاب ← الزي المدرسي")

        await page.get_by_role("button", name="إضافة زي", exact=True).first.click()
        dialog = page.get_by_role("dialog")
        await expect(dialog.get_by_label("اسم الزي *")).to_be_visible()
        await dialog.get_by_label("اسم الزي *").fill(name)
        await dialog.get_by_label("الوصف (اختياري)").fill("زي تجريبي بصورتين ومكان شراء معتمد")
        await dialog.get_by_label("المرحلة *").select_option(label="الابتدائية")
        await dialog.get_by_label("أول", exact=True).check()
        await dialog.get_by_label("ثاني", exact=True).check()
        await dialog.get_by_label("اسم المحل أو المورد").fill("مورد المتصفح")
        await dialog.get_by_label("العنوان النصي").fill("الرياض — شارع المدرسة")
        await dialog.get_by_label("رابط الموقع على الخريطة").fill(fx["map"])
        await dialog.get_by_label("صور الزي").set_input_files([str(ROOT / "uniform-front.png"), str(ROOT / "uniform-back.png")])
        await expect(dialog.get_by_text("uniform-back.png", exact=True)).to_be_visible()
        await dialog.get_by_role("button", name="جعل uniform-back.png رئيسية").click()
        await page.screenshot(path=str(SHOTS / "2_admin_form.png"))
        await dialog.get_by_role("button", name="حفظ كمسودة", exact=True).click()
        await expect(dialog).to_have_count(0, timeout=45000)
        card = page.locator("article").filter(has_text=name).first
        await expect(card).to_contain_text("مسودة", timeout=30000)
        print("PASS 2 principal saved a two-grade draft with two ordered images")

        await card.get_by_role("button", name="تعديل", exact=True).click()
        await expect(dialog.get_by_label("اسم الزي *")).to_have_value(name)
        await expect(dialog.get_by_title("uniform-front.png", exact=True)).to_be_visible()
        await expect(dialog.get_by_title("uniform-back.png", exact=True)).to_be_visible()
        await dialog.get_by_role("button", name="إلغاء", exact=True).click()
        await card.get_by_role("button", name="إتاحة", exact=True).click()
        await expect(card).to_contain_text("متاح لأولياء الأمور")
        print("PASS 3 draft reopened with images and published")

        guardian_context = await browser.new_context()
        guardian = await guardian_context.new_page()
        await sign_in(guardian, BASE, users["guardian"]["email"], users["guardian"]["password"], f"/app/family-uniform?c={fx['kid1']}")
        await expect(guardian.get_by_text(name, exact=True).first).to_be_visible(timeout=30000)
        await expect(guardian.get_by_text("مورد المتصفح", exact=True).first).to_be_visible()
        await expect(guardian.get_by_text("الرياض — شارع المدرسة", exact=True).first).to_be_visible()
        await guardian.get_by_role("button", name=f"تكبير صورة {name}", exact=True).click()
        await expect(guardian.get_by_role("dialog")).to_be_visible()
        await guardian.get_by_role("button", name="Close", exact=True).click()
        href = await guardian.get_by_role("link", name="فتح الموقع", exact=True).first.get_attribute("href")
        assert href == fx["map"], href
        print("PASS 4 guardian desktop sees matching uniform, images, supplier and map")

        await guardian.get_by_role("button", name=re.compile("ابن الصف غير المختار")).click()
        await expect(guardian.get_by_text("لم تُتح المدرسة زيًا لهذا الصف بعد", exact=True)).to_be_visible()
        await guardian.get_by_role("button", name=re.compile("ابنة المدرسة الثانية")).click()
        await expect(guardian.get_by_text("زي المدرسة ب", exact=True)).to_be_visible()
        await expect(guardian.get_by_text(name, exact=True)).to_have_count(0)
        print("PASS 5 unselected grade empty and second school gets its own uniform")

        await guardian.get_by_role("button", name=re.compile("ابن الصف المطابق")).click()
        await expect(guardian.get_by_text(name, exact=True).first).to_be_visible()
        await guardian.set_viewport_size({"width": 390, "height": 844})
        await guardian.screenshot(path=str(SHOTS / "3_guardian_mobile.png"))
        overflow = await guardian.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth")
        assert not overflow, "guardian phone page has horizontal overflow"
        print("PASS 6 guardian phone layout has no page overflow")

        await page.bring_to_front()
        card = page.locator("article").filter(has_text=name).first
        await card.get_by_role("button", name="إيقاف العرض", exact=True).click()
        confirm = page.get_by_role("alertdialog")
        await confirm.get_by_role("button", name="إيقاف العرض", exact=True).click()
        await expect(card).to_contain_text("متوقف العرض")
        await guardian.reload(wait_until="domcontentloaded")
        await expect(guardian.get_by_text(name, exact=True)).to_have_count(0)
        print("PASS 7 hidden uniform disappears from guardian")

        await guardian_context.close()
        await context.close()
        await browser.close()

asyncio.run(main())
