# ركاز — المهمة 8.9: توحيد المالية مع rikaz2027 — تقرير تقدم غير نهائي

**10 ديسمبر 2026. أُنجز التطبيق السحابي الأساسي، لكن استكمال قبول المهمة السحابي غير مكتمل؛ لا نشر ولا بدء للمرحلة التاسعة.**

## ما تحقق فعليًا

- قاعدة الاختبار المعتمدة `rikaz2027`، المرجع `czoaudsfbinpkwqsmhrd`؛ ثُبتت الهوية قبل النسخ. أُخذ pg_dump كامل قراءة فقط وفُحص pg_restore --list بنجاح. الأرشيف لا يحتوي كلمات مرور أدوار PostgreSQL، ولا يمثل نسخة Storage binaries أو أصل مفتاح Vault.
- روجعت ملفات المالية السبعة، ونُفذت ثمانية ترحيلات رسمية أمامية مدرجة ببصماتها في `db/banking-cloud-finance/manifest.json`. لم تُنقل بيانات التجارب المحلية. الترحيلات الرسمية هي ملفات `supabase/migrations` المدرجة، لا ملفات local-only-finance القديمة.
- أضيف نطاق خاص دقيق للمدرسة والحساب، مغلق افتراضيًا؛ لا يستطيع المستخدم أو service_role تعديل قائمة التفعيل. لا تعمل المالية الجديدة إلا على حساب MOCK اصطناعي مسجل محدد. لم يُعلّم أي حساب أصلي بوصفه اصطناعيًا.
- حُفظت الأرصدة والعكس السابقة للبيانات خارج النطاق، ولم تُستبدل صلاحيات المالية العامة أو شاشة المالية أو حركة الرصيد اليدوية. مصفوفة الأرصدة تفصل المعرّفات المختلطة صفًا بصف؛ لا ينتقل الأصل إلى منطق الاختبار.
- عُولج نقص سحابي حقيقي: كتالوج الصلاحيات يعرض التفويض المالي لكن _perm_valid يرفضه؛ أصبح التفويض للأفعال السبعة المحددة فقط، وعلى branch/org، وبقيت كتابة التفويض لمدير النظام.
- عُولج نقص حالة الاستقبال: أُضيف تأكيد بشري محكوم `bank_finance_verify` للحركة المستقبلة قبل الاعتماد، بلا دفع أو سند. يرفض الحساب خارج النطاق والمراجعة المعلقة وغياب مرجع الحركة. **لم تُربط هذه الخطوة الجديدة بأزرار الواجهة في هذه الجولة؛ لذلك تطابق الرحلة المرئية غير مكتمل.**
- استُخدمت أربع جلسات Auth فعلية جديدة ومؤسسة اختبار مستقلة. نجح **29 فحصًا فريدًا من 29**؛ المحاولات السابقة المتكررة ليست محسوبة. الحوالة بلا إثبات: 100 موزعة 50/50، تحصيلان وسندان. إعادة الاعتماد لا تضيف صفوفًا. الإثبات اللاحق: PNG حقيقي في Storage، finish بحساب ولي الأمر، ربط بلا تحصيل أو سند جديد، وإعادة الربط تعيد النتيجة نفسها. الحوالة بإثبات آخر: تحصيلان وسندان إضافيان عبر المطابقة والاعتماد الحاليين.
- ثبتت قراءة رصيد الطالب: المسجل 100 والمتبقي 4900. ثبت رفض ولي الأمر للتأكيد/الاعتماد، والطالب والمدرسة خارج الصلاحية، والجداول المباشرة، وقراءة أسرة أخرى؛ وثبتت خصوصية ملف الإثبات وقراءة bytes مطابقة.
- التسوية بلا تغطية لا تعتمد. كشف MOCK مستقل معلوم للحركتين 100+100 جعلها قابلة للاعتماد؛ نجح الاعتماد وإعادة الفتح وحفظ ثلاث نسخ. لا يمثل ذلك كشف بنك حقيقي.
- **ORIGINAL_FP_SAME** قبل/بعد/تنظيف للجداول الخمسة: **73/73/222/4/94**. الاستبعاد الوحيد الجديد هو مؤسسة هذه الجولة الاصطناعية؛ لا حذف لأي قيد. نُظفت صورتا الإثبات وأُعيدت حسابات الاختبار للمخزن، واعتُزلت المؤسسة مع حفظ السجلات. أُغلق التفعيل بعدها.
- اختبارات الأثر للوحدات **13/13**، تجميع حزمة VPS مستقل ناجح، وفحص أنواعها exit0؛ التطبيق أظهر build OK تلقائيًا. لم يُشغل Build التطبيق يدويًا.

## ما لم يكتمل — لا يحتسب ناجحًا سحابيًا

1. الرحلة المرئية الجديدة على الكمبيوتر والجوال وربط تأكيد الحركة، وصادرات PDF/Excel من جلسات السحابة: لم تُنفذ. نجاحها المحلي السابق لا يعوضها.
2. جميع حالات الرصيد الدائن والارتجاع الجزئي/الكامل والمطابقة مع التحصيل السابق بعد تغييرات النطاق: لم تُعد على السحابة. لذلك لا نعلن قبول A072/A073 سحابيًا جديدًا.
3. استعادة مستقلة جديدة بعد هذه الترحيلات، ومقارنة كتالوج الوظائف والقيود والمنح على النسخة المستعادة: لم تُنفذ. النسخة القبلية قابلة للقراءة فقط؛ **ليست إثبات استعادة جديدًا**.
4. Full Regression جديد وفحص أنواع التطبيق المستقل: لم يُنفذا؛ 1235/0/8 السابق محفوظ تاريخيًا لا يعاد احتسابه لهذه التغييرات.
5. اختبارات مراجع Vault الجديدة على السحابة وتحقق سلطة الوظائف الجديدة الشامل: الترحيلات مثبتة، لكن لا يعوض ذلك اختبارات جديدة. الدليل السابق 6/6 محفوظ.

## المصفوفة وموانع النشر

المصفوفة الكاملة A001–A100 في `p89-cloud/acceptance-A001-A100.json` تحفظ حكم **94/2/4 المحلي المعتمد** وتضيف عمود تحقق سحابي مستقل؛ **لا يقال إن 94 بندًا نجحت سحابيًا**. التحفظات A091/A092/A093/A095 باقية، وA057/A094 جزئيتان كما سبق. الاستعادة السحابية/PITR وVPS الحقيقي وUAT البنك غير مثبتة؛ لا موارد مدفوعة ولا اتصالات بنوك أو Wafeq.

ملاحظات المدقق للوظائف SECURITY DEFINER الممنوحة للمستخدمين مقصودة لواجهات RPC مع التحقق من الهوية والصلاحية والنطاق؛ اختبارات الرفض المذكورة مثبتة، لكن المراجعة الشاملة الجديدة غير مكتملة. عولجت المنح الواسعة وغياب سياسات الرفض والفهارس للكيانات الجديدة. ملاحظات المنظومة القديمة لم تُعالج في هذه الجولة وفق النطاق المعتمد.

## دليل التشغيل والتوقف

الحزمة ودليل Codex يحددان الترحيلات الرسمية دون بيانات، ويتطلبان النسخ والفحص وإذن الهدف. دور VPS المحدود وثماني وظائفه وTLS وتراجع الكود فقط لم تتغير. لا يستخدم Codex ملفات المالية المحلية القديمة ولا يعيد تشغيل ترحيل موجود. لم نُصدر إذن نقل إنتاجي؛ **هذا تقرير تقدم جزئي، وليس إغلاقًا نهائيًا لتوحيد السحابة**.

## تقرير القبول المحلي السابق — محفوظ تاريخيًا، لا يمثل قبول السحابة الحالي

# ركاز — القبول النهائي لمنظومة الربط البنكي العامة: المهمة 8.9

**10 ديسمبر 2026 — استكمال التنفيذ على PostgreSQL محلي معزول فقط؛ دون نشر أو بنك أو Wafeq أو مورد مدفوع أو بدء المرحلة التاسعة.**

## الحكم التنفيذي المحلي السابق

**94 معيارًا ناجحًا ضمن الاختبار، 2 جزئية، و4 محجوبة. ليست المنظومة جاهزة للنشر الإنتاجي.** نسخة حكم 83/13/4 محفوظة في `p89-final/prior-readiness-report.md`، وملفات p89 وp89-resume وأدلة 8.2/8.3 لم تُستبدل.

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
| فحوص المحرك والاستعادة والمحاسب | 9/9 تجميع تحقق، مع مجموعات مالية مسماة لا عد معايير مضاعف | local/checks.json |
| الرصيد السابق والارتجاع الكامل | 32 تحقق ناجح | local/previous-full-return.json |
| الرصيد الدائن والارتجاع الجزئي | 37/37 | local/credit-return-checks.json |
| التسوية وتغطية الكشف والحركة المتأخرة | 16/16 | local/settlement-checks.json |
| صلاحيات محلية للمالية والتقارير | 51/51 | local/access-checks.json |
| الحوالة دون إثبات وربطه اللاحق والمراجع والاستعادة الجديدة | 23/23 | delta/checks.json |
| شاشات فعلية مع جسر إلى دور SQL المصادق | 10/10؛ Auth جديد غير مدّعى | finance-browser.json |
| حزمة Bun المجمّعة، RSS، حد الحجم والتراجع | 7/7 | package-delta.json |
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

| المعيار | المتطلب | الحالة | الدليل | النطاق والتحفظ |
|---|---|---|---|---|
| A001 | إضافة اتصال MOCK جديد باستخدام الواجهة الحالية. | ناجح | docs/banking-phase8-evidence/p89-resume/connection-browser.json#A001؛ scripts/bank-phase89-connection-journey.py | قاعدة الاختبار / مؤسسة اصطناعية مسجلة؛ رحلة فعلية: إنشاء MOCK وحفظ سر اصطناعي واختبار وقراءة بعد إعادة التحميل؛ A054 يغطي سر API الاختباري فقط، لا كل الأسرار مستقبلًا. |
| A002 | تعديل الاتصال مع حفظ البيانات التاريخية. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A003 | تسجيل محول جديد دون تعديل محرك المالية. | ناجح | src/lib/banking/adapters.ts؛ src/test/bank-connections.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ عقد المحولات العام واختبارات MOCK/PendingSpec؛ لا محول بنك حقيقي. |
| A004 | رفض نوع اتصال لا يدعمه المحول. | ناجح | src/test/bank-connections.test.ts؛ src/test/bank-sync.test.ts؛ docs/banking-phase8-evidence/p89-resume/affected-unit.log | اختبار اصطناعي / دليل سابق محفوظ؛ أصلح رفض أنواع API/SFTP/file غير المدعومة بواسطة MOCK؛ اختبار الاتصال والعامل يرفضان دون حفظ أو إعادة محاولة. المحولات الحقيقية تبقى محجوبة. |
| A005 | إظهار الحقول المشروطة حسب طريقة المصادقة. | ناجح | docs/banking-phase8-evidence/p89-resume/connection-browser.json#A005؛ scripts/bank-phase89-connection-journey.py | قاعدة الاختبار / مؤسسة اصطناعية مسجلة؛ رحلة فعلية: إنشاء MOCK وحفظ سر اصطناعي واختبار وقراءة بعد إعادة التحميل؛ A054 يغطي سر API الاختباري فقط، لا كل الأسرار مستقبلًا. |
| A006 | رفض ربط حساب من بنك آخر. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A007 | رفض ربط حساب من مؤسسة أخرى. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A008 | إنشاء أو ربط مرجع سر فعلي اصطناعي. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A009 | رفض مرجع سر غير موجود. | ناجح | docs/banking-phase8-evidence/p89-final/delta/checks.json؛ docs/banking-phase8-evidence/p89-final/delta/migrations.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ UUID مفقود يرفضه helper SQL الفعلي؛ مرجع صحيح ينجح. اختبار مراجع محلي، لا إعادة اختبار تشفير Vault التاريخي. |
| A010 | رفض مرجع سر تابع لبيئة أو مؤسسة أخرى. | ناجح | docs/banking-phase8-evidence/p89-final/delta/checks.json؛ docs/banking-phase8-evidence/p89-final/delta/migrations.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ ربط الاسم المولد بهوية الاتصال الثابتة يرفض المرجع الأجنبي قبل runtime/clear؛ البيئة والمؤسسة ثابتتان بالاتصال. لا سر خام في الدليل. |
| A011 | تدوير مرجع السر دون إظهار قيمته. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A012 | فحص تطابق مفتاح وشهادة اصطناعية. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#CERT؛ src/test/bank-inbound.test.ts؛ scripts/bank-connections-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ شهادة ومفتاح اصطناعيان؛ لا شهادة بنك حقيقية. |
| A013 | رفض شهادة منتهية أو مفتاح غير مطابق. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#CERT؛ src/test/bank-inbound.test.ts؛ scripts/bank-connections-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ شهادة ومفتاح اصطناعيان؛ لا شهادة بنك حقيقية. |
| A014 | رفض انتقال حالة غير مشروع إلى مختبر أو مفعّل. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A015 | منع تفعيل الإنتاج أو استخدام MOCK مع حساب إنتاجي. | ناجح | docs/RIKAZ-BANKING-PHASE-08-5-CONNECTION-INFRASTRUCTURE.md؛ scripts/bank-connections-e2e.ts؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A016 | توفير مسار استقبال اختبار فعلي مرتبط باتصال محدد. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A016؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A017 | قبول إشعار MOCK مصادق عليه. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A017؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A018 | رفض توقيع غير صحيح. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A018؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A019 | رفض إشعار بلا مصادقة مطلوبة. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A019؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A020 | رفض اتصال غير معروف أو غير مصرح به. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A020؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A021 | رفض حساب تابع لمؤسسة أخرى. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A021؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A022 | رفض جسم طلب غير صالح أو يتجاوز الحد. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A022؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A023 | منع مخاطر XML الخارجية إذا كان XML مدعومًا. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A023؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A024 | التعامل مع إعادة التسليم الصحيحة دون حركة مكررة. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A024؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A025 | منع التكرار عند الاستقبال المتزامن. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A025؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A026 | ربط إشعار وكشف مؤكدين بالحركة نفسها. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A026؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A027 | عزل تطابق غير مؤكد بالمبلغ أو التاريخ. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A027؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A028 | التعامل مع إشعار متأخر وفق عقد المحول. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A028؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A029 | تسجيل الحركة العكسية دون تحصيل أو ارتجاع آلي. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A029؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A030 | عدم تأكيد النجاح قبل الحفظ الموثوق. | ناجح | docs/banking-phase8-evidence/p86-acceptance.json#A030؛ src/test/bank-vps.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ الاختبار السابق الحقيقي لمسار HTTP محفوظ؛ حد stream أعيد في Full Regression، لا إعادة حزمة غير متأثرة. |
| A031 | نجاح اختبار اتصال MOCK فعلي عبر الخدمة. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A031 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A032 | رفض اختبار محول غير منفذ دون نجاح وهمي. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A032 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A033 | جلب يدوي للقراءة فقط. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A033 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A034 | تشغيل جدولة اختبارية فعلية. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A034 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A035 | منع تداخل عمليتي مزامنة على الحساب نفسه. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A035 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A036 | منع تكرار الحركة من السحب والإشعار والكشف. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A036 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A037 | استمرار المؤشر بعد حفظ دفعة ناجحة فقط. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A037 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A038 | استئناف عملية منقطعة دون فقد. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A038 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A039 | إعادة محاولة خطأ مؤقت ضمن حدود معتمدة. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A039 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A040 | إيقاف إعادة المحاولة لخطأ دائم. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A040 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A041 | تسجيل نتائج المزامنة وأعداد الحركات والأخطاء. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A041 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A042 | إنشاء تنبيه محلي عند فشل المزامنة. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A042 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A043 | إنشاء تنبيه محلي لقرب انتهاء الشهادة. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A043 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A044 | منع عمل جديد بعد الإيقاف الفردي أو المركزي مع معالجة الأعمال الجارية. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A044 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A045 | استئناف مصرح ومدقق دون تجاوز أعلام الإيقاف. | ناجح | docs/banking-phase8-evidence/p89/sync-acceptance.json#A045 | قاعدة الاختبار المعتمدة 8.9؛ فحص A031–A045 الحالي 20/20؛ هوية العامل المحدودة اختبرت إضافيًا. |
| A046 | رفض الزائر غير المسجل قراءة البيانات البنكية. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A047 | رفض كتابة مباشرة غير مصرح بها للجداول البنكية. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A048 | رفض تنفيذ RPC داخلي من هوية غير مصرح بها. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A049 | عزل قراءة بيانات البنوك بين المؤسسات. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A050 | عزل تعديل إعدادات الاتصال بين المؤسسات. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A051 | عزل صلاحيات مدير المدرسة والمحاسب. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A052 | منع الوصول غير المصرح لملفات الإثبات والكشوف. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A053 | عدم ظهور قيم الأسرار في ردود API. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A054 | عدم ظهور القيم في مخازن حالة المتصفح الدائمة. | ناجح | docs/banking-phase8-evidence/p89-resume/connection-browser.json#A054؛ scripts/bank-phase89-connection-journey.py | قاعدة الاختبار / مؤسسة اصطناعية مسجلة؛ رحلة فعلية: إنشاء MOCK وحفظ سر اصطناعي واختبار وقراءة بعد إعادة التحميل؛ A054 يغطي سر API الاختباري فقط، لا كل الأسرار مستقبلًا. |
| A055 | عدم ظهور القيم في السجلات ورسائل الخطأ. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A056 | منع وجهة اتصال غير مصرح بها أو SSRF. | ناجح | docs/banking-phase8-evidence/p89/identity.json؛ src/test/bank-vps-identity.test.ts | اختبار اصطناعي / دليل سابق محفوظ؛ وجهة VPS/قاعدة الاختبار وTLS ممنوعة خارج القائمة؛ بنك فعلي غير مفعّل. |
| A057 | عزل هوية الخدمة وقصر صلاحياتها على الوظائف اللازمة. | جزئي | docs/banking-phase8-evidence/p89/security-role.log؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/identity.json؛ docs/banking-phase8-evidence/p89-resume/membership.json؛ docs/banking-phase8-evidence/p89-resume/affected-unit.log | اختبار اصطناعي / دليل سابق محفوظ؛ الدور له ثماني وظائف فقط وبلا جداول أو BYPASSRLS، ورفض مفتاح الإدارة؛ لا LOGIN مستقل أو VPS فعلي. service_role العام ما زال لازمًا لوظائف التطبيق ولا ندعي تقليصه عالميًا. استئناف 8.9 أصلح عضويات SET ROLE المباشرة وغير المباشرة حتى مع NOINHERIT؛ 4/4 PostgreSQL محلي؛ غياب LOGIN/VPS الفعلي يبقي البند جزئيًا. |
| A058 | منع تعديل أو حذف سجل التدقيق دون صلاحية معتمدة وفق قواعده. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A059 | تدقيق تغييرات الإعداد والمراجع دون تسجيل القيم السرية. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A060 | رفض استخدام بيانات اعتماد اختبار في إنتاج أو العكس. | ناجح | docs/banking-phase8-evidence/p83/access-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-3-SECURITY-AUDIT.md؛ docs/banking-phase8-evidence/p86-acceptance.json#SEC؛ docs/banking-phase8-evidence/p89/security-role.log | اختبار اصطناعي / دليل سابق محفوظ؛  |
| A061 | استمرار إضافة بنك وحساب بالطريقة الحالية. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A062 | استمرار الاستيراد اليدوي XLSX/CSV. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A063 | استمرار ربط المصدر الجديد بالحركة المكررة. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A064 | عدم المطابقة بالمبلغ وحده. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A065 | استمرار إثبات الحوالة من ولي الأمر. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A066 | استمرار المراجعة وطلب الاستكمال. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A067 | استمرار منع تعارض المطابقة. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A068 | تأكيد المطابقة دون تحصيل مباشر. | ناجح | docs/banking-phase7-evidence/acceptance-160-final-completion.json؛ docs/banking-phase7-evidence/fullstack-checks.json؛ docs/RIKAZ-BANKING-PHASE-08-4-CLOSURE-OPERATIONAL-TESTS.md؛ scripts/bank-access-e2e.ts؛ scripts/bank-phase4-e2e.ts؛ scripts/bank-phase5-e2e.ts؛ scripts/bank-phase6-engine-e2e.ts | اختبار اصطناعي / دليل سابق محفوظ؛ دليل الاختبار المعتمد السابق محفوظ؛ Full Regression الحالي لا يعيد تلقائيًا scripts DB. |
| A069 | اعتماد المحاسب عبر sf_collect فقط. | ناجح | docs/banking-phase8-evidence/p89-final/local/checks.json؛ docs/banking-phase8-evidence/p89-final/delta/checks.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ اعتماد المحاسب للمطابقة وللحوالة دون طلب إثبات عبر sf_transfer_submit→sf_collect الحالي؛ لا محرك تحصيل جديد. |
| A070 | إصدار سند واحد للعملية المعتمدة. | ناجح | docs/banking-phase8-evidence/p89-final/local/checks.json؛ docs/banking-phase8-evidence/p89-final/delta/checks.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ 10000 موزعة 5000/3000/2000: ثلاث collections وثلاث receipts، ومجموعة رئيسية واحدة؛ سند واحد لكل تحصيل طالب، لا ادعاء سند واحد لجميع الأبناء. |
| A071 | منع تكرار التحصيل عند إعادة الطلب. | ناجح | docs/banking-phase8-evidence/p89-final/delta/checks.json؛ docs/banking-phase8-evidence/p89-final/local/previous-full-return.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ إعادة الاعتماد والإثبات اللاحق تعيد النتيجة نفسها بلا سداد أو سند جديد؛ التعارض وغياب الصلاحية يرفضان. |
| A072 | استمرار معالجة الرصيد السابق. | ناجح | docs/banking-phase8-evidence/p89-final/local/previous-full-return.json؛ docs/banking-phase8-evidence/p89-final/local/credit-return-checks.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ ربط التحصيل السابق المعتمد لا يغير الرصيد ولا ينشئ تحصيلًا؛ المعلق يظل في مسار اعتماده الأصلي. |
| A073 | استمرار الرصيد الدائن والارتجاع الجزئي والكامل وفق القواعد. | ناجح | docs/banking-phase8-evidence/p89-final/local/credit-return-checks.json؛ docs/banking-phase8-evidence/p89-final/local/previous-full-return.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ 37 فحصًا للرصيد الممول واستخدامه والارتجاع الجزئي/الكامل وفك الاستخدام، مع حفظ السند الأصلي. |
| A074 | استمرار التسوية بشرط تغطية كشف موثوقة. | ناجح | docs/banking-phase8-evidence/p89-final/local/settlement-checks.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ 16 فحصًا: تغطية MOCK مستقلة، منع اعتماد غير المكتمل، تصنيف الفروقات، حركة متأخرة وإعادة اعتماد مع حفظ النسخة الأصلية. |
| A075 | سلامة البصمات المالية الأصلية والأعداد بعد الاختبارات. | ناجح | docs/banking-phase8-evidence/p89-final/fp-before.json؛ docs/banking-phase8-evidence/p89-final/fp-after.json؛ docs/banking-phase8-evidence/p89-final/fp-cleanup.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ خمس بصمات خام متطابقة 73/73/222/4/94 قبل/بعد/تنظيف، بلا استبعاد جديد أو حذف قيد. |
| A076 | قياس 1000 حركة على نطاق مرجعي موثق. | ناجح | docs/banking-phase8-evidence/p89/performance-paged.json؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/sync-acceptance.json؛ docs/banking-phase8-evidence/concurrency-checks.json | قاعدة الاختبار وحسابات اصطناعية؛  |
| A077 | قياس 5000 حركة. | ناجح | docs/banking-phase8-evidence/p89/performance-paged.json؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/sync-acceptance.json؛ docs/banking-phase8-evidence/concurrency-checks.json | قاعدة الاختبار وحسابات اصطناعية؛  |
| A078 | قياس 10000 حركة. | ناجح | docs/banking-phase8-evidence/p89/performance-paged.json؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/sync-acceptance.json؛ docs/banking-phase8-evidence/concurrency-checks.json | قاعدة الاختبار وحسابات اصطناعية؛  |
| A079 | توثيق المقارنة مع خط أساس 8.1 دون مقارنة غير متكافئة. | ناجح | docs/banking-phase8-evidence/p89-final/comparison.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ توثيق مقارنة 1000×1000 التاريخية المتكافئة ببصمة مخرجات واحدة، مع فصل ingestion 8.9 وعدم ادعاء نسبة تحسن بين عبئين مختلفين؛ لا إعادة قياس غير متأثر. |
| A080 | اختبار تشغيل متزامن لحسابات مستقلة. | ناجح | docs/banking-phase8-evidence/p89/performance-paged.json؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/sync-acceptance.json؛ docs/banking-phase8-evidence/concurrency-checks.json | قاعدة الاختبار وحسابات اصطناعية؛  |
| A081 | اختبار منع التكرار تحت حمل متزامن. | ناجح | docs/banking-phase8-evidence/p89/performance-paged.json؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/sync-acceptance.json؛ docs/banking-phase8-evidence/concurrency-checks.json | قاعدة الاختبار وحسابات اصطناعية؛  |
| A082 | اختبار استئناف بعد فشل في منتصف دفعة. | ناجح | docs/banking-phase8-evidence/p89/performance-paged.json؛ docs/banking-phase8-evidence/p89/sync-extra.json؛ docs/banking-phase8-evidence/p89/sync-acceptance.json؛ docs/banking-phase8-evidence/concurrency-checks.json | قاعدة الاختبار وحسابات اصطناعية؛  |
| A083 | اختبار حدود حجم المدخلات واستهلاك الموارد. | ناجح | docs/banking-phase8-evidence/p89-final/package-delta.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ المدخل المجمّع يرفض chunked 262145 بايت، وRSS فعلي لبوابة وعامل محليين أقل من حد 256MiB؛ لا ادعاء قياس VPS الحقيقي. |
| A084 | نجاح Build بالإصدار المختبر. | ناجح | docs/banking-phase8-evidence/p89-final/package-build.log؛ docs/banking-phase8-evidence/p89-final/app-build.log | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ تجميع الحزمة مستقل: 113 وحدة. التطبيق تحقق تلقائيًا: build OK؛ لا build تطبيق يدوي أو نشر. |
| A085 | نجاح Type Checking وتوثيق Full Regression ونتائجها. | ناجح | docs/banking-phase8-evidence/p89-final/package-types.log؛ docs/banking-phase8-evidence/p89-final/affected-unit.log | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ فحص أنواع حزمة VPS exit0، وتحقق التطبيق التلقائي؛ 13/13 متأثرة. Full Regression السابق 1235/0/8 محفوظ ولم يعد كاملًا. |
| A086 | خطة نشر وترحيلات متوافقة مع البيانات القائمة. | ناجح | docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md؛ docs/banking-phase8-evidence/p88-package-acceptance.json | اختبار اصطناعي / دليل سابق محفوظ؛ تجهيز/تراجع معزول سابق محفوظ؛ التراجع لا يجوز أن يعيد مسار service_role الواسع بعد تعديل 8.9. |
| A087 | أعلام الإنتاج مغلقة افتراضيًا. | ناجح | docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md؛ docs/banking-phase8-evidence/p88-package-acceptance.json | اختبار اصطناعي / دليل سابق محفوظ؛ تجهيز/تراجع معزول سابق محفوظ؛ التراجع لا يجوز أن يعيد مسار service_role الواسع بعد تعديل 8.9. |
| A088 | خطة تراجع لا تمحو حركات أو سندات. | ناجح | docs/banking-phase8-evidence/p89-final/package-delta.json؛ docs/banking-phase8-evidence/p89-final/affected-unit.log | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ التراجع بالكود فقط إلى ملفات محددة بالبصمات يعيد البوابة موقوفة؛ لا SQL تراجع أو استبدال سجلات مالية. |
| A089 | اختبار تراجع برمجي معزول. | ناجح | docs/banking-phase8-evidence/p89-final/package-delta.json؛ docs/banking-phase8-evidence/p89-final/affected-unit.log | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ يرفض التراجع marker 8.8 القديم أو الملفات المعدلة، ويقبل حزمة الهوية المحدودة المفحوصة فقط. |
| A090 | إثبات استعادة DB وAuth وStorage وVault في بيئة معزولة. | ناجح | docs/banking-phase8-evidence/p89-final/delta/restore.json؛ docs/banking-phase8-evidence/p89-final/delta/checks.json؛ docs/banking-phase8-evidence/p89-final/local/recovery.json | اختبار محلي معزول؛ لا تفعيل على المصدر المشترك؛ استعادة محلية جديدة بعد الترحيلات تشمل صفوف المالية وروابط الإثبات وقراءة سند الأسرة؛ أدلة DB/Auth/Storage/Vault التاريخية 8.2 محفوظة. لا Restore to new project أو PITR. |
| A091 | إثبات الاستعادة السحابية أو البديل المعتمد وإغلاق المانع. | محجوب | docs/RIKAZ-BANKING-PHASE-08-8-DEPLOYMENT-ROLLBACK.md؛ docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md | اختبار اصطناعي / دليل سابق محفوظ؛ الاستعادة السحابية غير مثبتة ولا إذن مورد جديد. |
| A092 | إثبات PITR أو البديل المعتمد مع RPO/RTO مقاسين. | محجوب | docs/RIKAZ-BANKING-PHASE-08-8-DEPLOYMENT-ROLLBACK.md؛ docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md | اختبار اصطناعي / دليل سابق محفوظ؛ PITR وسلسلة WAL وRPO/RTO الفعليان غير مثبتة. |
| A093 | إثبات تجهيز VPS الفعلي (HTTPS/IP/أسرار/عامل) بعد إذن منفصل. | محجوب | docs/RIKAZ-BANKING-PHASE-08-8-DEPLOYMENT-ROLLBACK.md؛ docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md | اختبار اصطناعي / دليل سابق محفوظ؛ ممنوع تعديل VPS الحقيقي؛ المحاكي المحلي ليس إثباته. |
| A094 | اكتمال قائمة مستندات ومتطلبات UAT لكل بنك مستهدف. | جزئي | ops/banking-vps/UAT.csv | اختبار اصطناعي / دليل سابق محفوظ؛ قائمة جمع متطلبات متكاملة؛ مستندات البنك والحسابات والشهادات الحقيقية غير متاحة. |
| A095 | إثبات قبول البنك الحقيقي قبل أي اعتماد إنتاجي (محجوب حتى المراحل اللاحقة). | محجوب | docs/RIKAZ-BANKING-PHASE-08-8-DEPLOYMENT-ROLLBACK.md؛ docs/RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md | اختبار اصطناعي / دليل سابق محفوظ؛ لا محول أو قبول بنك حقيقي؛ الاتصال ممنوع. |
| A096 | رحلة مدير النظام لإعداد الاتصال على الكمبيوتر. | ناجح | docs/banking-phase8-evidence/p89/browser.json؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛ رحلة مدير النظام الحالية: مزامنة جديدة وسجل مقروء، 390px دون تجاوز. إعداد الاتصال موثق سابقًا. |
| A097 | رحلة مدير النظام على الجوال دون خلل في التخطيط. | ناجح | docs/banking-phase8-evidence/p89/browser.json؛ docs/banking-phase8-evidence/p85-logs/connections-journey.txt | اختبار اصطناعي / دليل سابق محفوظ؛ رحلة مدير النظام الحالية: مزامنة جديدة وسجل مقروء، 390px دون تجاوز. إعداد الاتصال موثق سابقًا. |
| A098 | استمرار رحلة المحاسب للاستيراد والمطابقة والاعتماد. | ناجح | docs/banking-phase7-evidence/fullstack-checks.json؛ docs/banking-phase7-evidence/fullstack-downloads/receipt.pdf؛ docs/banking-phase7-evidence/fullstack-downloads/bank-operations.xlsx | اختبار اصطناعي / دليل سابق محفوظ؛ رحلات المحاسب وولي الأمر وPDF/Excel السابقة فعليًا مع Auth/Storage محفوظة؛ لا تغيير UI أو مالية في 8.9. |
| A099 | استمرار رحلة ولي الأمر للإثبات والسندات. | ناجح | docs/banking-phase7-evidence/fullstack-checks.json؛ docs/banking-phase7-evidence/fullstack-downloads/receipt.pdf؛ docs/banking-phase7-evidence/fullstack-downloads/bank-operations.xlsx | اختبار اصطناعي / دليل سابق محفوظ؛ رحلات المحاسب وولي الأمر وPDF/Excel السابقة فعليًا مع Auth/Storage محفوظة؛ لا تغيير UI أو مالية في 8.9. |
| A100 | سلامة تصدير PDF وExcel والتقارير وإخفاء البيانات الحساسة. | ناجح | docs/banking-phase8-evidence/p89-final/finance-browser.json؛ docs/banking-phase8-evidence/p89-final/delta/checks.json؛ docs/banking-phase8-evidence/p89-final/affected-unit.log | شاشات البنك الفعلية مع جسر SQL محلي؛ Auth الفعلي دليل سابق؛ اختبار الصادرات المالية البنكية وعزل الأسرة والمدرسة والرد المتأخر وفشل التحديث؛ ليس ادعاء اختبار جميع تقارير أقسام ركاز الأخرى أو Auth جديد. |

## سجل التقرير السابق المحفوظ — لا يمثل الحكم الحالي

الجزئي والنطاق في الأقسام التالية تاريخ الاستئناف السابق، وقد استبدل حكمه للمحاكاة بالمصفوفة أعلاه؛ لا إنكار لبدء أو تنفيذ المراحل 8.4–8.9 تاريخيًا.

## نتيجة الاستئناف — 10 ديسمبر 2026، بعد اعتماد تصحيح 8.2/8.3

هذه الجولة **تنفيذ وإصلاح واختبار**، لا تحديث توثيقي فقط. لم تُكرر استعادة 8.2 أو حماية الكلمات المسرّبة أو قياسات الأداء أو Full Regression غير المتأثر. بقيت الأدلة السابقة كما هي؛ نسخة الحكم السابق 79/17/4 محفوظة في `p89-resume/prior-readiness-report.md`، وملفات `p89` الأصلية لم تُستبدل.

### الإصلاحان الفعليان

1. **هوية VPS:** كان التحقق يقبل حسابًا بلا صفات إدارية مباشرة لكنه قد يكون عضوًا في دور إضافي عبر `SET ROLE`، حتى مع `NOINHERIT` أو عبر دور وسيط. أُضيف رفض أي عضوية مباشرة أو غير مباشرة غير `rikaz_bank_worker`، قبل تبديل الدور أو استدعاء الوظيفة، ورفض غياب نتيجة التحقق. اختبار PostgreSQL المحلي 4/4: العضوية الوحيدة مقبولة، المباشرة وغير المباشرة مرفوضتان، وسحب العضوية يعيد القبول. اختبارات الدالة تؤكد أن الرفض يسبق أي RPC. لم تتغير أدوار القاعدة أو الصلاحيات؛ لم يُنشأ LOGIN فعلي.
2. **A004 — نوع الاتصال:** كان MOCK يمكن أن ينجح في اختبار الاتصال دون فحص نوعه. أصبح نوع `mock` فقط مقبولًا؛ API وSFTP وfile مرفوضة بكود `unsupported`. العامل يرفضها قبل الجلب أو الحفظ، بخطأ دائم دون إعادة محاولة. لا محول مالي جديد، ولا مواصفات بنك مختلقة، ولا شبكة خارجية في هذا المحاكي.

### الأدلة الجديدة والقبول

| الفحص | النتيجة الفعلية | الدليل |
|---|---|---|
| اختبارات الوحدات المتأثرة، أربع حزم | **33/33** | `p89-resume/affected-unit.log` |
| دلالات العضويات PostgreSQL محلي معزول | **4/4** | `p89-resume/membership.json` |
| رحلة واجهة فعلية A001/A005/A054 | **3/3** | `p89-resume/connection-browser.json` |
| المزامنة المتأثرة A031–A045 والعزل والطوارئ | **20/20** | `p89-resume/sync-acceptance.json` |
| تجميع حزمة VPS مستقل | **ناجح، 113 وحدة، gateway 208.51 KB، worker 0.66 MB** | `p89-resume/package-build.log` |
| Type Checking مستقل للحزمة | **exit 0** | `p89-resume/package-types.log` |
| تحقق التطبيق التلقائي بعد تصحيح أنواع الاختبار | **build OK** | `p89-resume/app-build.log` |
| قراءة كتالوج الاختبار دون كتابة | **8 وظائف، صفر عضويات إضافية للدور، ثلاث ترحيلات موجودة** | `p89-resume/catalog-readonly.json` |
| البصمات المالية الخام قبل/بعد/تنظيف | **FP_SAME ومع الإغلاق السابق** | `p89-resume/fp-before.json`، `fp-after.json`، `fp-cleanup.json` |

الرحلة أنشأت اتصال MOCK جديدًا من الواجهة، حفظت سر API اصطناعيًا بالفعل، اختبرت الاتصال ثم قرأت حالة «متحقق» بعد إعادة تحميل الصفحة. A005 فحص تبديل OAuth/API key/SFTP وحقولها المشروطة. A054 فحص القيمة الاصطناعية نفسها في localStorage وsessionStorage وIndexedDB وCache API والكوكيز بعد الحفظ وإعادة التحميل؛ لا ادعاء اختبار كل سر أو كل مسار مستقبلي. الحقول مُسحت بعد الحفظ، ولا خطأ صفحة. أُخذت لقطات مؤقتة، لكن لم تتوفر أداة فحص بصري مستقلة؛ لا نعد تلك اللقطات دليلًا جديدًا على جميع تفاصيل التخطيط. A097 يعتمد على رحلته السابقة غير المتأثرة.

### التحفظات الفنية في الجولة

- فحص الكتالوج عبر عميل PostgreSQL مع تحقق TLS صارم رفض سلسلة الشهادة في المختبر (`SELF_SIGNED_CERT_IN_CHAIN`). **لم يُعطّل تحقق الشهادة أو تُعدل الحماية.** قُرئ الكتالوج عبر أداة psql السابقة بإعداد اتصالها الموجود داخل معاملة قراءة فقط؛ هذا لا يثبت تسجيل دخول VPS أو صحة سلسلة TLS الإنتاجية. يبقى A057 جزئيًا حتى LOGIN محدود وتدقيق منح مباشرة وCA موثوقة وتشغيل VPS بإذن منفصل.
- ظهر خطأ نوعين في اختبار جديد (`fn/args` غير معرفي النوع)، وصُحح ثم نجحت الوحدات والتحقق التلقائي. محاولات رحلة الواجهة قبل انتظار تحميل خيارات البنك لم تُحتسب نجاحًا؛ صحح الاختبار انتظار القائمة الفعلية. التوليد الأول للمصفوفة رفض سجلًا ملونًا؛ أزيلت رموز اللون عند قراءة النتيجة دون تعديل دليل الاختبار.
- لا ترحيل بنكي مستقل جديد مطلوب لهذا الإصلاح؛ سجل الاختبار يؤكد وجود `20261210142347/20261210142533/20261210142706`. لم يُشغَّل DDL أو تعديل أدوار أو ترحيل على المصدر في هذه الجولة. SQL الدلالات الجديد منفذ في PGlite المحلي فقط، وفحص الكتالوج SELECT داخل معاملة قراءة فقط. المالية المتقدمة المحلية لا تُفعَّل على المصدر المشترك تلقائيًا؛ A069–A074 تبقى جزئية، لا ننسب إليها إثباتًا على بيئة لم تفعل فيها.
- الانحدار الكامل السابق **1235 ناجحًا، 0 فاشلًا، 8 متخطاة** محفوظ. أُعيدت الحزم المتأثرة فقط بسبب الإصلاحين؛ لا نعرض 33/33 على أنها Full Regression جديد، ولا نضيف نتائج متداخلة إلى عدد المعايير.

### اعتماد 8.2/8.3 وحدود الاستعادة والتقارير

- **A090 ناجح ضمن معيار الاستعادة المعزولة التاريخي فقط:** 30/30 قاعدة مستقلة محلية، 1031 حسابًا وبصماته و1033 هوية، 395/395 ملفًا في 8 حاويات، وستة أسرار Vault **6/6 VERIFIED** مع `missing_owner_inputs=[]` و`cleanup=true`. هذا ليس إثبات إعادة استعادة مخطط ترقيات 8.9 أو الاستعادة إلى مشروع سحابي لدى المزود.
- حماية الكلمات المسرّبة مثبتة سابقًا **HTTP 422 / weak_password / pwned** مع حذف الحساب الاصطناعي؛ لا يلزم إعادة إدخال الأسرار الأربعة أو إعادة تفعيل الحماية. لم يُعد الاختبار ولم تُمس الأسرار.
- ثماني نسخ يومية 3–10 ديسمبر هي **تأكيد مالك**، لا تحقق مستقل من لوحة المزود. `Restore to new project` لم يُنفذ؛ PITR مؤجل وRTO سحابي غير مقاس. يبقى إذن تكلفة مشروع استعادة سحابي منفصل والتحقق من لوحة المزود مطلوبين؛ لم ينشأ مورد مدفوع.
- **A100 صُحح إلى جزئي:** يوجد PDF/Excel ورحلات محددة محفوظة، لكن لا دليل مباشر شامل لاختبار واجهات جميع التقارير وعزلها وإخفاء البيانات الحساسة في كل تقرير. رفض الوصول لغير المخولين أو استبعاد المؤسسات الاصطناعية من مقارنة البصمات لا يثبت جميع واجهات التقارير.
- بصمات الجداول المالية الخمسة في هذه الجولة خام بلا استبعاد جديد: **73/73/222/4/94**، مطابقة قبل/بعد/تنظيف ومع إغلاق 8.9 السابق. في أدلة 8.2/8.3 التاريخية كان الاستبعاد **لمؤسسات اصطناعية فقط من المقارنة**؛ لم يُحذف قيد مالي أو سجل تدقيق لتحقيق التطابق. أغلقت التجهيزات الجديدة بالطريقة المعتمدة، وبقي التاريخ المحمي.

### البنود التي لا يغلقها هذا الاستئناف

الجزئي: A009/A010 (لا دليل قبول مستقل كامل لجميع حالات مراجع الأسرار)، A057 (LOGIN/TLS/VPS فعلي وتدقيق المنح)، A069–A074 (المالية المتقدمة محلية لا مفعلة على المصدر المشترك)، A079 (لا مقارنة أداء متكافئة جديدة)، A083 (لا قياس موارد VPS فعلي)، A094 (مستندات UAT البنكية غير متاحة)، A100 (لا اختبار شامل لكل واجهات التقارير). المحجوب: **A091 الاستعادة السحابية، A092 PITR، A093 تجهيز VPS فعلي، A095 قبول البنك الحقيقي**. لا تُحسب الجزئية أو المحجوبة ناجحة، ولا يُتجاوز حظر البنك أو الإنتاج لإغلاقها.

**القرار:** قبول البنية بالمحاكي مع النواقص الظاهرة، وليس جاهزية إنتاج. دليل Codex محدث بفحص العضويات وحدود TLS والاستعادة. توقفت بعد هذا التقرير، دون المرحلة التاسعة.

## أدلة الإغلاق السابق المحفوظة (لا تعني إعادة تنفيذها في الاستئناف)

- تم تطبيق ترحيل الاستدراك المؤجل فعليًا على قاعدة الاختبار بعد نسخة pg_dump جديدة بالقراءة فقط وفحص قائمة الأرشيف وفك كامل محتواه إلى مخرج مهمل: 16,008,806 بايت، نحو 74.41 ثانية. SHA256 في `p89/backup.json`. الأرشيف يحفظ DB بما فيه Auth وMetadata، لا Storage binaries أو مفاتيح الجذر الخارجية؛ ليس إثبات استعادة كاملة جديدة.
- تحققت روابط الحسابات: **صفر روابط بنك/مؤسسة غير صحيحة**، وأعلام الإنتاج غير مفعلة. الترحيلات الثلاثة موثقة في سجل القاعدة: 20261210142347، 20261210142533، 20261210142706.
- **المزامنة الحالية 20/20** لمعايير A031–A045 وما يلحقها، بعد تطبيق الاستدراك، مع حفظ وتنظيف تجهيزة مستقلة.
- **الدور المحدود: 3/3 فحوص تشغيل** منها حسابان مستقلان بالتزامن، 50 حركة لكل حساب، وحفظ ذري حقيقي تحت الدور؛ تكرار طلب completed لا يعيد الحفظ. **7/7** فحوص رفض جهات وهوية الإدارة ووظيفة التحصيل والمعاملات الإضافية.
- اختبار SQL ملغى أثبت الدور بلا LOGIN/BYPASSRLS/CREATEROLE/CREATEDB/وراثة، وثماني وظائف definer فقط، وصفر امتيازات جداول؛ رفض Auth وVault والتحصيل والإيقاف الإداري وTRUNCATE.
- الأداء بالحفظ المرحلي الفعلي: 1000 و5000 و10000 حركة، ثم إعادة كل حجم: **صفر حركات جديدة في الإعادة**. لم تُنشأ سدادات أو سندات في هذه السيناريوهات.
- رحلة مدير النظام الحالية: طلب مزامنة جديد وظهور صف جديد مكتمل وسجل التشغيل؛ كمبيوتر وجوال 390px، بلا خطأ صفحة. رحلات المحاسب وولي الأمر وPDF/Excel السابقة محفوظة، ولم يُعد بناء المالية أو تغيير الواجهات.
- البصمات المالية الخام **متطابقة قبل التنفيذ وبعده وبعد التنظيف**، ومطابقة إغلاق 8.8: 73 تحصيلًا، 73 سندًا، 222 التزامًا، 4 حركات دائنة، 94 تخصيصًا. نطاق خام ثابت يشمل التاريخ الاصطناعي المغلق، دون استبعاد جديد لإخفاء اختلاف.

## 1. صلاحيات هوية الخدمة: ما عولج وما بقي

حزمة VPS في 8.8 كانت تقبل مفتاح Supabase service_role واسع القدرة، مع قائمة أسماء وظائف في التطبيق. **هذه القائمة لا تحد قدرة المفتاح إذا تسرب**. تمت معالجة مسار VPS نفسه، لا منح صلاحيات لجميع المستخدمين:

1. إنشاء دور `rikaz_bank_worker` مستقل بلا تسجيل دخول أو تجاوز RLS أو إنشاء أدوار/قواعد أو وراثة. وظيفته تنفيذ ثماني RPC داخلية للبنك فقط، لا قراءة جداول أو مفاتيح Vault مباشرة أو sf_collect.
2. تعديل الحزمة لتستخدم PostgreSQL عبر TLS والتحقق من شهادة الخادم، مع هوية LOGIN محدودة مستقبلية وSET LOCAL ROLE لكل معاملة. أسماء الدوال والمعاملات محددة مسبقًا، JSONB مرمز مرة واحدة، ولا نص SQL من المتصفح.
3. رفض استخدام حساب postgres أو هوية BYPASSRLS/CREATEROLE/CREATEDB قبل RPC، حتى لو كان SET ROLE يخفي اتساع حساب الدخول.
4. وحدات systemd تستقبل credential مشفرًا `bank-database` بدل `supabase-key`. الدور الممنوح للـpostgres الحالي يستخدم فقط لاختبارات التقمص داخل معاملات؛ **لم ينشأ LOGIN مستقل أو كلمة مرور أو إعداد VPS**.

**المتبقي:** الخدمة العامة في تطبيق ركاز ما زالت تستخدم generated admin client حيث تحتاج العملية المميزة تفويضًا؛ لم نقلص service_role عالميًا لأن ذلك يكسر خدمات أخرى. الدور المحدود يمكنه runtime للاتصالات البنكية التي تخدمها البوابة، فيظل سرًا تشغيليًا حساسًا لا يصل للمتصفح. حساب LOGIN الحقيقي، قيود عضويته، تشغيل systemd credentials والشبكة الفعلية تحتاج إذن مشغل VPS/القاعدة، لذلك A057 جزئي لا ادعاء اكتمال هوية إنتاجية.

المراجعة الآلية أظهرت **1612 ملاحظة سابقة غير ناشئة من الترحيلات الحالية** (318 معلومات RLS بلا سياسة، تحذير extension، وتحذيرات دوال definer). لم نعالجها جماعيًا أو نضعف الحماية. فحص الكتالوج المباشر وجد صفر definer عامة التنفيذ في public على اتصال الاختبار المستخدم؛ اختلاف نطاق/مصدر نتائج المراجع لا يبرر إسقاط الملاحظات القديمة، وتبقى لمراجعة مستقلة. لا تُحسب نتائج linter القديمة نجاحًا أو ثغرات جديدة تلقائيًا.

## 2. الترحيلات والأخطاء المكتشفة

- ترحيل 8.8 catchup طبق بالنص الأصلي على الاختبار بعد النسخ؛ لا إعادة أو ترويج للمرحلة المالية المحلية على المصدر المشترك.
- أول محاولة grants للدور توقفت لأن تعريف IP هو inet لا text؛ تأكدنا من عدم وجود الدور ثم أعيد الترحيل بالتصحيح؛ اختبارات الرفض لاحقًا نجحت.
- اتصال PostgreSQL الجديد كان يرمز JSONB مرتين؛ اختبارات الحسابين رفضت الحركة، فتم استخدام مُرمز postgres JSON مرة واحدة، ثم نجح حفظ الحسابين. أضيف اختبار دائم لمنع الانحدار.
- اختبار الأداء الأول وضع 10000 حركة وإعادتها في معاملة واحدة؛ وصل حد shared memory/max_locks. لم تغير إعدادات الخادم أو تتجاوز الحماية. استُخدم نمط العامل الحقيقي: **500 حركة ملتزمة لكل صفحة**؛ نجحت الأحجام الثلاثة وإعادتها. أول محاولة 10000 تداخلت مع طلب المتصفح إلى الحساب نفسه، ورفضها قفل الحساب كما يجب؛ لا نحسبها نجاحًا.
- لا يوجد down-migration مالي أو حذف protected history أو بديل sf_collect جديد. الأساس المالي المرحلي المتقدم ما زال متحققًا محليًا، وليس مثبتًا كإنتاج على المصدر المشترك؛ A069–A074 جزئية لهذا السبب.

## 3. الأداء الحالي والمقارنة

| الحركة | تشغيل أول، ثانية | إعادة، ثانية | جديد أولًا | جديد بالإعادة | صفحات |
|---|---:|---:|---:|---:|---:|
| 1000 | 4.496 | 0.583 | 1000 | 0 | 2 |
| 5000 | 22.416 | 2.327 | 5000 | 0 | 10 |
| 10000 | 48.394 | 4.958 | 10000 | 0 | 20 |

القياس يشمل RPC وround trips والحفظ والمصادر والتدقيق على حساب اصطناعي، 500 حركة لكل صفحة. لا استدعاء بنك، ولا إنشاء سداد. المصدر `p89/performance-paged.json`. لا مقارنة سرعة مباشرة مع 8.1 التي تقيس المطابقة المحلية 1000×1000 وغيرها؛ نطاق مختلف. A079 جزئي، وأداء المطابقة التاريخي محفوظ، لا تعاد حزم قديمة لمجرد زيادة العد. الموارد: حد 256KB/500 حركة وlease/مؤشرات وحماية VPS موثقة؛ قياس RSS/boot الحقيقي غير مثبت، A083 جزئي.

## 4. الانحدار والبناء والأنواع

الانحدار الكامل من الإغلاق السابق، لم يعد كاملًا في الاستئناف: **1235 ناجحًا، 0 فاشلًا، 8 متخطاة**؛ النتائج محفوظة في `p89/regression-summary.json`؛ جميع اختبارات المشروع القياسية شُغلت بحد عاملين، مع فصل المتخطى. أُضيفت خمسة اختبارات للهوية؛ الفحص المتخصص **11/11** مع الستة الحالية للبوابة. الحزم DB غير المتأثرة وإثبات الاستعادة السابق لم يعادا؛ المزامنة المتأثرة أعيدت فعليًا.

**Build مستقل للحزمة:** Bun target=bun، 113 وحدة، gateway نحو 208.11 KB وworker نحو 0.66 MB، ناجح. **Type Checking مستقل للحزمة:** tsgo على `ops/banking-vps/tsconfig.json` ناجح. فحص التطبيق الكامل يتم تلقائيًا من منظومة المعاينة، وآخره build OK؛ لا ننسب إليه build/typecheck يدويين لم نشغلهما. ملف التصريح .d.mts يعزل اختبار VPS عن imports التطبيق. شرط الاستقلال مثبت لحزمة التشغيل؛ لا إصدار حكم كاذب بأمرين يدويين كاملين للتطبيق خلاف طريقة التحقق المعتمدة.

**الاختبارات الثمانية المتخطاة:** خمس قبول مزود خارجي (رسالة حساب، إشعار حدث، OTP، meeting token، Sanad) وثلاث callback delivery (acct/evt/worker). تشترط أعلام opt-in وQA معزولة خاصة وfixture وصلاحيات/متلقٍ وبيانات مزود غير متاحة وغير مسموح تفعيلها هنا. لا تختص بمحولات البنوك ولا تحسب ناجحة. تفاصيل الأسماء والسبب بملف regression-summary.

## 5. الأدلة التاريخية والراهنة

المصفوفة لا تعتبر مجرد قراءة الكود إثبات واجهة أو بنك. كل صف يسرد المتطلب والحالة والبيئة والإصدار وملفات الدليل والتحفظ. البنود المعاد تنفيذها في 8.9 تشير إلى p89؛ غير المتأثرة تشير إلى نتائج 8.5/8.6/8.7/8.8 أو المرحلة المالية المحلية و28 خطوة Auth/Storage/UI/exports السابقة. بعض صياغات A001/A004/A005/A009/A010 لا تملك فحصًا مستقلًا كاملًا محفوظًا، فاحتفظنا بها جزئية رغم وجود وظائفها، بدل اختلاق قبول جديد.

## 6. التشغيل المحدث وموانع النشر

الدليل المستقل `RIKAZ-BANKING-VPS-CODEX-RUNBOOK.md` حُدّث في ملحق 8.9: لا مفتاح service-role في VPS؛ account LOGIN محدود مستقبليًا، TLS للقاعدة، bank-database credentials، ثلاثة ترحيلات applied-test، مخاطر متبقية وحماية التراجع. نسخة 8.8 أرشيف تاريخي؛ ملفات ops الحالية المرجع الجديد. لا عودة إلى إصدار يفتح service_role كحل لتوقف العامل.

الإيقاف من المالك/المنصة يبقى RPC مخولًا، وتوقف العامل أو نتيجة lease قديمة لا يتجاوز الوقف. القالب الإنتاجي مغلق، المحول غير المعروف يرفض، والمزامنة لا تسدد تلقائيًا.

**موانع ثابتة:** الاستعادة السحابية، PITR مع RPO/RTO مثبتين، VPS حقيقي وصلاحية LOGIN/شبكته، مستندات ومحول وUAT وقبول البنك، وتحديث إثبات الاستعادة المتكاملة بعد الترقيات. نسخة archive سليمة لا تغلق الاستعادة. لا نشتري موردًا أو نفعّل خدمة مدفوعة دون إذن.

**الجاهزية اليدوية:** الوظائف الحالية المعتمدة محفوظة، والمالية المتقدمة مثبتة محليًا لا إنتاجيًا. **جاهزية المحاكي:** متحققة مع البنود الجزئية المذكورة. **الجاهزية الفعلية للإنتاج:** غير متحققة وممنوع النشر.



## التوقف

أُصدر التقرير وحزمة VPS ودليل Codex المحدثان. لا نشر، ولا تعديل VPS إنتاجي أو بيانات أصلية، ولا بنك/Wafeq أو مورد مدفوع. لم تبدأ المرحلة التاسعة؛ يلزم إذن مستقل قبلها أو قبل أي تفعيل على البيئة المشتركة/الإنتاج.
