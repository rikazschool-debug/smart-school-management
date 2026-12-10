"""Publish no app: preserve prior evidence and issue the final local 8.9 acceptance report."""
import collections
import hashlib
import json
import shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
TMP=Path('/tmp/p89-final')
OUT=ROOT/'docs/banking-phase8-evidence/p89-final'
OUT.mkdir(parents=True,exist_ok=True)
report=ROOT/'docs/RIKAZ-BANKING-PHASE-08-PRODUCTION-READINESS.md'
if not (OUT/'prior-readiness-report.md').exists(): shutil.copy2(report,OUT/'prior-readiness-report.md')
for filename in ('fp-before.json','fp-after.json','fp-cleanup.json','comparison.json','affected-unit.log','package-build.log','package-types.log','package-delta.json','app-build.log'):
    shutil.copy2(TMP/filename,OUT/filename)
for folder in ('local','delta'):
    (OUT/folder).mkdir(exist_ok=True)
    for file in (TMP/folder).iterdir():
        if file.suffix in ('.json','.log'): shutil.copy2(file,OUT/folder/file.name)
browser=Path('/tmp/browser/p89-final-finance')
browser_result=json.loads((browser/'checks.json').read_text())
shutil.copy2(browser/'checks.json',OUT/'finance-browser.json')
shutil.copy2(browser/'cleanup.json',OUT/'finance-browser-cleanup.json')
shutil.copy2(TMP/'finance-browser.log',OUT/'finance-browser.log')
for file in browser.iterdir():
    if file.suffix in ('.png','.pdf','.xlsx'):
        (OUT/'finance-artifacts').mkdir(exist_ok=True);shutil.copy2(file,OUT/'finance-artifacts'/file.name)
fp=[json.loads((OUT/f'fp-{x}.json').read_text()) for x in ('before','after','cleanup')]
assert fp[0]==fp[1]==fp[2]
delta=json.loads((OUT/'delta/checks.json').read_text()); assert delta and all(x['passed'] for x in delta)
local=json.loads((OUT/'local/checks.json').read_text()); assert all(x['passed'] for x in local)
package=json.loads((OUT/'package-delta.json').read_text()); assert package['failed']==0
assert json.loads((OUT/'comparison.json').read_text())['passed']
assert '13 passed' in (OUT/'affected-unit.log').read_text()
assert 'build OK' in (OUT/'app-build.log').read_text()
rows=json.loads((ROOT/'docs/banking-phase8-evidence/p89-resume/acceptance-A001-A100.json').read_text())['rows']
prefix='docs/banking-phase8-evidence/p89-final/'
updates={
 'A009':(['delta/checks.json','delta/migrations.json'],'UUID مفقود يرفضه helper SQL الفعلي؛ مرجع صحيح ينجح. اختبار مراجع محلي، لا إعادة اختبار تشفير Vault التاريخي.'),
 'A010':(['delta/checks.json','delta/migrations.json'],'ربط الاسم المولد بهوية الاتصال الثابتة يرفض المرجع الأجنبي قبل runtime/clear؛ البيئة والمؤسسة ثابتتان بالاتصال. لا سر خام في الدليل.'),
 'A069':(['local/checks.json','delta/checks.json'],'اعتماد المحاسب للمطابقة وللحوالة دون طلب إثبات عبر sf_transfer_submit→sf_collect الحالي؛ لا محرك تحصيل جديد.'),
 'A070':(['local/checks.json','delta/checks.json'],'10000 موزعة 5000/3000/2000: ثلاث collections وثلاث receipts، ومجموعة رئيسية واحدة؛ سند واحد لكل تحصيل طالب، لا ادعاء سند واحد لجميع الأبناء.'),
 'A071':(['delta/checks.json','local/previous-full-return.json'],'إعادة الاعتماد والإثبات اللاحق تعيد النتيجة نفسها بلا سداد أو سند جديد؛ التعارض وغياب الصلاحية يرفضان.'),
 'A072':(['local/previous-full-return.json','local/credit-return-checks.json'],'ربط التحصيل السابق المعتمد لا يغير الرصيد ولا ينشئ تحصيلًا؛ المعلق يظل في مسار اعتماده الأصلي.'),
 'A073':(['local/credit-return-checks.json','local/previous-full-return.json'],'37 فحصًا للرصيد الممول واستخدامه والارتجاع الجزئي/الكامل وفك الاستخدام، مع حفظ السند الأصلي.'),
 'A074':(['local/settlement-checks.json'],'16 فحصًا: تغطية MOCK مستقلة، منع اعتماد غير المكتمل، تصنيف الفروقات، حركة متأخرة وإعادة اعتماد مع حفظ النسخة الأصلية.'),
 'A079':(['comparison.json'],'توثيق مقارنة 1000×1000 التاريخية المتكافئة ببصمة مخرجات واحدة، مع فصل ingestion 8.9 وعدم ادعاء نسبة تحسن بين عبئين مختلفين؛ لا إعادة قياس غير متأثر.'),
 'A083':(['package-delta.json'],'المدخل المجمّع يرفض chunked 262145 بايت، وRSS فعلي لبوابة وعامل محليين أقل من حد 256MiB؛ لا ادعاء قياس VPS الحقيقي.'),
 'A088':(['package-delta.json','affected-unit.log'],'التراجع بالكود فقط إلى ملفات محددة بالبصمات يعيد البوابة موقوفة؛ لا SQL تراجع أو استبدال سجلات مالية.'),
 'A089':(['package-delta.json','affected-unit.log'],'يرفض التراجع marker 8.8 القديم أو الملفات المعدلة، ويقبل حزمة الهوية المحدودة المفحوصة فقط.'),
 'A090':(['delta/restore.json','delta/checks.json','local/recovery.json'],'استعادة محلية جديدة بعد الترحيلات تشمل صفوف المالية وروابط الإثبات وقراءة سند الأسرة؛ أدلة DB/Auth/Storage/Vault التاريخية 8.2 محفوظة. لا Restore to new project أو PITR.'),
 'A075':(['fp-before.json','fp-after.json','fp-cleanup.json'],'خمس بصمات خام متطابقة 73/73/222/4/94 قبل/بعد/تنظيف، بلا استبعاد جديد أو حذف قيد.'),
 'A084':(['package-build.log','app-build.log'],'تجميع الحزمة مستقل: 113 وحدة. التطبيق تحقق تلقائيًا: build OK؛ لا build تطبيق يدوي أو نشر.'),
 'A085':(['package-types.log','affected-unit.log'],'فحص أنواع حزمة VPS exit0، وتحقق التطبيق التلقائي؛ 13/13 متأثرة. Full Regression السابق 1235/0/8 محفوظ ولم يعد كاملًا.'),
}
for row in rows:
    if row['id'] in updates:
        files,note=updates[row['id']];row.update(status='ناجح',environment='اختبار محلي معزول؛ لا تفعيل على المصدر المشترك',version='استكمال 8.9 النهائي',evidence=[prefix+f for f in files],note=note)
browser_pass=bool(browser_result['results']) and all(x['passed'] for x in browser_result['results'])
for row in rows:
    if row['id']=='A100':
        row.update(status='ناجح' if browser_pass else 'جزئي',environment='شاشات البنك الفعلية مع جسر SQL محلي؛ Auth الفعلي دليل سابق',version='استكمال 8.9 النهائي',evidence=[prefix+'finance-browser.json',prefix+'delta/checks.json',prefix+'affected-unit.log'],note='اختبار الصادرات المالية البنكية وعزل الأسرة والمدرسة والرد المتأخر وفشل التحديث؛ ليس ادعاء اختبار جميع تقارير أقسام ركاز الأخرى أو Auth جديد.' if browser_pass else 'اختبارات SQL لعزل الأسرة والتقارير ناجحة، والرحلة/الصادرات الجزئية محفوظة؛ لم تكتمل كل فحوص الواجهة فلا يحتسب البند ناجحًا.')
counts=dict(collections.Counter(row['status'] for row in rows)); assert len(rows)==100
assert [row['id'] for row in rows if row['status']=='محجوب']==['A091','A092','A093','A095']
matrix='| المعيار | المتطلب | الحالة | الدليل | النطاق والتحفظ |\n|---|---|---|---|---|\n'
for row in rows: matrix+=f"| {row['id']} | {row['requirement']} | {row['status']} | {'؛ '.join(row['evidence'])} | {row['environment']}؛ {row['note']} |\n"
(OUT/'acceptance-A001-A100.json').write_text(json.dumps({'counts':counts,'rows':rows},ensure_ascii=False,indent=2))
(OUT/'acceptance-A001-A100.md').write_text(matrix)
old=report.read_text();historical=old[old.index('## نتيجة الاستئناف'):old.index('## 7. مصفوفة القبول')]
sections=f'''# ركاز — القبول النهائي لمنظومة الربط البنكي العامة: المهمة 8.9

**10 ديسمبر 2026 — استكمال التنفيذ على PostgreSQL محلي معزول فقط؛ دون نشر أو بنك أو Wafeq أو مورد مدفوع أو بدء المرحلة التاسعة.**

## الحكم التنفيذي الحالي

**{counts.get('ناجح',0)} معيارًا ناجحًا ضمن الاختبار، {counts.get('جزئي',0)} جزئية، و4 محجوبة. ليست المنظومة جاهزة للنشر الإنتاجي.** نسخة حكم 83/13/4 محفوظة في `p89-final/prior-readiness-report.md`، وملفات p89 وp89-resume وأدلة 8.2/8.3 لم تُستبدل.

## ما نُفذ فعليًا في الاستكمال الحالي

1. أُخذت البصمات المالية الخام قراءةً فقط؛ بقيت خمس الجداول مطابقة قبل/بعد/تنظيف **73/73/222/4/94**، بلا استبعاد جديد وبلا حذف قيد.
2. أُخذ أرشيف محلي قبل الترحيلات، وطُبقت المالية غير المفعلة بالترتيب: `banking-phase7.sql` → credit-returns → observability → statement-coverage → hardening. نجح preflight، ثم استعادة ثانية لوظائف/قيود/سياسات/هويات ومفاتيح اصطناعية. هذه نسخة منطق مالي وبيانات اصطناعية، لا نسخة جديدة كاملة من المزود.
3. عولج نقص فعلي: الحوالة دون طلب إثبات لا تملك اختيار طلاب. أضيفت RPC اختيار صريح للمحاسب مع صلاحية مالية على مدرسة الحركة، سبب مسؤول، منع الطالب خارج النطاق، وعدم وجود مطابقة/تمويل سابق. بقي فحص أبناء ولي الأمر لمسار الطلب الأصلي كما هو. دخلت الطلاب المختارة في بصمة revision، واستُخدم المحرك المالي الحالي دون دفتر موازٍ.
4. أضيف ربط إثبات لاحق بالتحصيل المعتمد: association ثابت ومراجعة المبلغ والطالب وولي الأمر والحساب والمؤسسة، مفتاح إعادة طلب وسجل، **صفر كتابة sf_* وصفر سند جديد**. ملخص الأسرة يشتق فقط سنداتها وتخصيصها، لا إجمالي حوالة تضم غيرها.
5. عولجت مراجع الأسرار: UUID مفقود أو اسم سر تابع لاتصال آخر يرفض قبل runtime/clear. helper SQL يربط الاسم المولد بالاتصال الثابت؛ لا قيمة سر في التقرير. استُخدم stand-in محلي للأسرار لاختبار المرجع فقط؛ لا ادعاء إعادة تشفير Vault فعلي، وأدلة 6/6 السابقة محفوظة.
6. أُصلح بقاء تقرير المدرسة السابقة: نوافذ المالية/التتبع/التسوية تعاد تهيئتها حسب النطاق؛ مفتاح التفاصيل يحمله ويطابقه، والطلبات مؤمّنة بسياج يمنع الرد المتأخر أو فشل التحديث من إحياء تقرير قديم. أزيلت الملاحظات الداخلية من Excel/الطباعة، وأصبح Excel يستخدم التصدير المشترك والترويسة. أضيفت عناصر اختيار الطلاب وربط الإثبات للواجهات الحالية، دون تغيير تصميم المنظومة.
7. حُدّث دليل Codex بالكامل: `bank-database` فقط وTLS وعضوية العامل المحدودة؛ أزيل أمر إدخال مفتاح الخدمة القديم وافتراض 443 للقاعدة. التراجع يتطلب `COMPATIBLE-P89-LIMITED-IDENTITY` وبصمات الملفات، ويرفض إصدار 8.8 القديم أو الملفات المعدلة. أعيد تجميع حزمة VPS الحالية، لا نشرها.

## الأدلة والنتائج الحالية

| الفحص | النتيجة | الدليل داخل p89-final |
|---|---|---|
| فحوص المحرك والاستعادة والمحاسب | {len(local)}/{len(local)} تجميع تحقق، مع مجموعات مالية مسماة لا عد معايير مضاعف | local/checks.json |
| الرصيد السابق والارتجاع الكامل | {len(json.loads((OUT/'local/previous-full-return.json').read_text()))} تحقق ناجح | local/previous-full-return.json |
| الرصيد الدائن والارتجاع الجزئي | 37/37 | local/credit-return-checks.json |
| التسوية وتغطية الكشف والحركة المتأخرة | 16/16 | local/settlement-checks.json |
| صلاحيات محلية للمالية والتقارير | 51/51 | local/access-checks.json |
| الحوالة دون إثبات وربطه اللاحق والمراجع والاستعادة الجديدة | {len(delta)}/{len(delta)} | delta/checks.json |
| شاشات فعلية مع جسر إلى دور SQL المصادق | {sum(x['passed'] for x in browser_result['results'])}/{len(browser_result['results'])}؛ Auth جديد غير مدّعى | finance-browser.json |
| حزمة Bun المجمّعة، RSS، حد الحجم والتراجع | {package['passed']}/{package['passed']} | package-delta.json |
| وحدات التعديل المتأثرة فقط | 13/13 | affected-unit.log |
| Build حزمة مستقل، Type Checking حزمة مستقل | exit0، 113 وحدة؛ build OK للتطبيق تلقائيًا | package-build.log / package-types.log / app-build.log |
| المقارنة المتكافئة مع خط أساس المطابقة | ناجحة في توثيق نطاقها؛ ingestion منفصل بلا نسبة سرعة مختلقة | comparison.json |
| خمس بصمات مالية أصلية | FP_SAME قبل/بعد/تنظيف | fp-before / fp-after / fp-cleanup.json |

كل الترحيلات الجديدة في `db/banking-phase89-*` **development-only وتحظر أي قاعدة غير p7_synthetic**؛ لم تُفعّل المالية المتقدمة أو هذه التصحيحات على القاعدة المشتركة أو الإنتاج. واجهتها تُعرض فقط حين تسمح capabilities الصادرة من الخادم؛ لا يستطيع المتصفح تفعيلها. جسر اختبار الشاشات يستدعي الوظائف الحقيقية بدور SQL مصادق، لكنه ليس بديلًا عن Supabase Auth: رحلات Auth/Storage الفعلية القديمة منفصلة ومحفوظة. بيانات الإثبات الجديدة في الاختبار المحلي metadata اصطناعية؛ رفع bytes الفعلي دليله السابق، فلا ندعي رفعًا جديدًا منه.

## الاستعادة وموانع النشر

الاستعادة الجديدة بعد الترحيلات أعادت التحصيل وروابط الإثبات وقراءة سند الأسرة في قاعدة ثانية. أُغلقت المدارس الاصطناعية وعلامة الاختبار، وحُفظ audit ببصمته، وتوقف PostgreSQL. لا down-migration ولا إعادة نسخة قديمة فوق الأصل. أدلة 8.2 المعتمدة باقية: DB **30/30 محلية**، Auth **1031 حسابًا وبصماتها / 1033 هوية**، Storage **395/395 في 8 حاويات**، Vault **6/6 VERIFIED** و`missing_owner_inputs=[]` و`cleanup=true`. الحماية من الكلمات المسرّبة **HTTP422 weak_password pwned** مثبتة سابقًا مع حذف الحساب الاصطناعي؛ لا إعادة إدخال أسرار أو إعادة تفعيل حماية مثبتة.

**A091/A092/A093/A095 محجوبة كما هي:** Restore to new project لم ينفذ، PITR وسلسلة WAL وRTO سحابي غير مقاسة، VPS الحقيقي وLOGIN/CA/الشبكة غير مجهزة بإذن، ومواصفات ومحول وقبول بنك فعلي غير متاحة. النسخ اليومية الثماني 3–10 ديسمبر تأكيد مالك، لا تحقق مستقل من لوحة المزود. A057 يبقى جزئيًا حتى LOGIN وتدقيق المنح المباشرة وTLS/VPS فعلي؛ A094 يبقى جزئيًا حتى مستندات UAT البنكية. نجاح RSS المحلي لا يدّعي قياس VPS الحقيقي. لا موارد مدفوعة ولا اتصالات بنكية لإغلاق المحجوب.

**Full Regression السابق 1235 ناجحًا / 0 فاشل / 8 متخطاة محفوظ؛ لم يُعاد كاملًا في هذه الجولة.** لا تُحسب الاختبارات الخارجية المتخطاة ناجحة، ولا تُكرر الأعمال غير المتأثرة لمضاعفة الأرقام.

## مصفوفة A001–A100 الحالية

{matrix}
## سجل التقرير السابق المحفوظ — لا يمثل الحكم الحالي

الجزئي والنطاق في الأقسام التالية تاريخ الاستئناف السابق، وقد استبدل حكمه للمحاكاة بالمصفوفة أعلاه؛ لا إنكار لبدء أو تنفيذ المراحل 8.4–8.9 تاريخيًا.

{historical}

## التوقف

أُصدر التقرير وحزمة VPS ودليل Codex المحدثان. لا نشر، ولا تعديل VPS إنتاجي أو بيانات أصلية، ولا بنك/Wafeq أو مورد مدفوع. لم تبدأ المرحلة التاسعة؛ يلزم إذن مستقل قبلها أو قبل أي تفعيل على البيئة المشتركة/الإنتاج.
'''
report.write_text(sections)
index={'counts':counts,'historicalEvidencePreserved':True,'files':[{'path':str(file.relative_to(ROOT)),'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'bytes':file.stat().st_size} for file in sorted(OUT.rglob('*')) if file.is_file()]}
(OUT/'evidence-index.json').write_text(json.dumps(index,ensure_ascii=False,indent=2))
print(json.dumps(counts,ensure_ascii=False))