# Rikaz ↔ Wafeq — Phase 2 report (test environment) — updated Dec 14 2026 after the 21-item correction order

General financial posting: **disabled** (connection «اختبار» `financial_posting_enabled=false`). Nothing published. Phase 3 not started.
All acceptance runs below were inside rolled-back transactions or read-only, on synthetic rows.

Legend: 1 = complete with evidence · 2 = complete in code, not exercised · 3 = partial · 4 = blocked by external action · 5 = not done

| # | Item | Status | Evidence / what remains |
|---|---|---|---|
| 1 | Student-only customer model | 3 | Model fixed to student; switch removed; `wf_customer_model_set` refuses; phone/email bases refused. Existing approved policy rows D02=guardian on other connections left untouched (needs your approval to retire). Promotion/transfer reuse is by stable student ID (no new customer row) — not exercised against Wafeq. |
| 2 | Customer matching by student | 1 | List shows student, Rikaz ref, student ID, guardian name/ID, school, status, Wafeq customer, last sync, conflicts filter; suggestions only by Rikaz ref or student ID; read-only run: 258 students, 0 linked. Unlinked Wafeq contacts listed. |
| 3 | Guardian data on the actual Wafeq invoice | 5 | Not sent. Needs the posting engine path (#11) and verification of supported invoice fields. |
| 4 | Extra fees completion | 3 | Extra fee types now appear in the existing Wafeq mapping screen (service, revenue account, tax) per school/year. Tax-inclusive flag already existed. Extra-fee discounts, recurring completion, credit notes: not done. |
| 5 | Outlet/method controls | 3 | Server trigger already refuses unauthorized/disabled outlets and unsupported methods (12/12 earlier). Posting gate refuses collections without a valid outlet regardless of the enforce switch. Cross-branch collection rules not re-tested. |
| 6 | Accounting/tax mappings | 3 | Readiness panel lists missing outlet accounts (e.g. «تحول الراحجي»: commission-VAT account, settlement bank). 417/418 kept. 1112 not used. Other categories (customers, discounts, returns, opening balances) not yet in readiness. |
| 7 | POS commissions | 1 | Tariffs per device + method, %/fixed/both, min/max, VAT %, VAT-inclusive, validity dates, no overlap; snapshot frozen on each card payment; expected vs actual with reason and approval by another person; recoverable VAT requires explicit flag + document. Rolled-back: Mada 10,000 → 80 + 12 (net 9,908 preserved); Visa 2.5% + 1 capped 200 incl. VAT → 173.91 + 26.09; overlapping tariff refused. |
| 8 | Cash boxes | 1 | Real box-to-box transfers (source, destination, amount, sender, receiver, date, unique ref, status, receipt approval) affecting both balances; corrections of approved sessions as appended entries. Rolled-back: over-balance refused, duplicate ref refused, sender self-approval refused, A 1000→400, B 0→600 after receipt, 0 student payments created. Accounting entry for transfers: not posted (#11). |
| 9 | Bank matching | 1 | Many-to-one, one-to-many, partial; per-match amount; totals capped on both sides; student-payment-matched lines blocked; configurable window/tolerance. Rolled-back: 6,000 + 3,908 on 9,908; split 2,000 + 1,908; exhausted line refused. Difference write-off workflow and bank returns: not done. |
| 10 | Opening balances / prior documents | 3 | Final decision per prior document with reason and audit (rolled-back test). Integration start date, import of balances, matching to Rikaz, impact preview, reversal of wrong decisions: not done. |
| 11 | Posting engine (real) | 5 | Existing real transport/worker untouched and still hard-disabled. No Rikaz-path posting performed. |
| 12 | Posting controls | 3 | `sf_post_gate` (service-only) refuses missing/disabled outlet or incomplete outlet accounts. Other checks (customer, tax, transfer approval, scope, duplicates) not wired into a send path. |
| 13 | Isolated test-posting mode | 5 | Not built. |
| 14 | Wafeq API permissions screen | 1 | Shows connection, organization, granted vs required scopes with Arabic purpose and affected operations, last check, expiry, missing list. Names checked against the official authorization page; `journals.write` is listed officially and is currently missing; no separate credit-note scope is documented. |
| 15 | Effective finance permissions | 1 | Uses the real engine (`_perm_base`, `_perm_granted`, `_perm_denied`, `_perm_allows_user`) per branch and action, plus outlets. |
| 16 | Outlet report page | 2 | Moved to حسابات الطلاب ← التقارير المالية ← تقرير منافذ القبض; gated by student-finance view permission; filters, 12 cards, Arabic method names, historical rows under «عمليات تاريخية غير مرتبطة بمنفذ», reversed excluded unless filtered, search/sort, Excel/PDF/print. Read-only server check returned 15 collections for the test school. Not viewed in a browser. «Unsettled» card shows «غير متاح». |
| 17 | All statements and reports | 5 | Not done beyond #16. |
| 18 | Signed-in screen review | 4 | Needs test sign-in (see requests). |
| 19 | Remaining acceptance tests | 3 | Only the rolled-back SQL checks above. |
| 20 | Execution controls | 1 | Test only; no publish; posting disabled; no real data changed; connection kept; 417/418 kept; 1112 unused; no bank sync. |
| 21 | Final closure | 3 | Phase 2 is **not** complete. |

## Needs your action (one list)
1. Sign-in for screen review: test accounts for system manager, accountant, authorized collector and an unauthorized employee on the test backend (or allow agent sign-in).
2. Enable `journals.write` in the Wafeq developer app and re-authorize the same connection «اختبار» (needed for box transfers, deposits, POS settlements, commissions, shortage/surplus entries).
3. Choose accounts for «تحول الراحجي»: commission-VAT account and settlement bank account; and an operational payment account to replace 1112.
4. Approve retiring the older D02 = guardian policy rows so only the student model remains.
5. Approve building and running the isolated test-posting mode (connection «اختبار», org «الراء», الضاحية للبنات, synthetic students only, time-limited).

## تحديث 14 ديسمبر (دفعة الاستكمال)
- بطاقة «المبالغ غير المسواة» في تقرير منافذ القبض أصبحت رقمًا فعليًا: تحصيلات أجهزة نقاط البيع التي لا توجد لها تسوية يومية لنفس الجهاز واليوم (الحقل `unsettled` في `sf_outlet_report`).
- وضع الترحيل التجريبي المعزول `sf_post_test_run(_connection,_limit)` (مدير النظام فقط): يفحص كل تحصيل غير مرحّل عبر `sf_post_gate` وربط الطالب كعميل، ويجهّز الناجح كمعاينة `payment.create` محجوبة (`isolated_test_mode`) داخل محرك العمليات القائم `wf_operations` — لا إرسال خارجي، ويُسجل في `sf_channel_log`.
- الدليل (تجربة متراجعة): 15 تحصيلًا فُحصت، 0 جُهّز، 15 محجوبًا؛ الأسباب: «outlet_missing» (تحصيلات تاريخية بلا منفذ) و«student_customer_unlinked» (لا يوجد طالب مرتبط بعميل وافق). `external_send=false`.
- ما زال غير منفذ: الإرسال الفعلي، ظهور ولي الأمر وهويته في الفاتورة، خصومات الرسوم الإضافية والإشعارات الدائنة، اكتمال دورة الأرصدة الافتتاحية، المراجعة بعد تسجيل الدخول.

## تحديث 14 ديسمبر (دفعة 2)
- أُضيفت `journals.write` إلى طلب إعادة تفويض اتصال «اختبار» فقط، مع بقاء كل الصلاحيات السابقة. تُمنح فعليًا بعد إعادة التفويض.
- قسم «التقارير المالية» أصبح مجموعة مستقلة في القائمة الجانبية لحسابات الطلاب (التقارير + تقرير منافذ القبض).
- منع ربط المنافذ بحساب غير أصول: trigger `sf_outlet_account_guard` يرفض الحساب الإيرادي، و`sf_post_gate` يحجب أي منفذ مرتبط مسبقًا بحساب غير أصول (`payment_account_not_asset`). الدليل (متراجع): الحساب الإيرادي مرفوض، حساب الأصول مقبول. منفذ «تحول الراحجي» مرتبط حاليًا بحساب «إيرادات الرسوم الدراسية» (REVENUE) — لم يُغيَّر.
- لوحة «الترحيل التجريبي المعزول» في شاشة المنافذ (`sf_post_test_info` + `sf_post_test_run`) مع النتائج والأسباب وآخر التشغيلات.
- لوحة التعرفات تعرض كل الأجهزة وحالتها ووسائلها وعمولتها الافتراضية وعدد تعرفاتها.
- لم يُنفذ: الإرسال الفعلي (محجوب حتى الموافقة)، ولي الأمر في الفاتورة، خصومات الرسوم الإضافية والإشعارات الدائنة، دورة الأرصدة الافتتاحية، المراجعة بعد تسجيل الدخول.

## تحديث 14 ديسمبر (دفعة 3) — تحقق قبل الإرسال
- اتصال «اختبار»: `journals.write` مسجلة فعليًا ضمن الصلاحيات الممنوحة (16 صلاحية، الحالة connected).
- جهاز «جهاز نقاط بيع تجريبي – الراجحي»: 116 أصل متداول مفعّل للمدفوعات (صحيح كحساب وسيط للتحصيل)، 525 مصروف (صحيح للعمولة)، 218 ضريبة قيمة مضافة التزام (مقبول لضريبة المدخلات)، الحساب البنكي للتسوية مسجل.
- نقص: لا توجد تعرفة عمولة مسجلة لهذا الجهاز في جدول التعرفات، فستُحسب العمولة صفرًا. لم يُرسل شيء.
- لم يُنفذ بعد: المستخدمون المؤقتون، الطلاب الاصطناعيون، اختبارات الشاشات بعد الدخول.

## تحديث 14 ديسمبر (دفعة 4) — مراجعة الشاشات بعد تسجيل الدخول
- مجموعة اختبار معزولة مستقلة (لا بيانات حقيقية): 4 مستخدمين مؤقتين، طالبان اصطناعيان، ولي أمر واحد مرتبط بهما. لم يُربط أحد بوافق.
- 40 فتحًا للشاشات (4 أدوار × 5 شاشات × كمبيوتر 1280 وجوال 390): لا أخطاء صفحات ولا تجاوز أفقي.
  - مدير النظام: كل الشاشات بما فيها التهيئة ووافق.
  - المحاسب وموظف التحصيل: اللوحة والتحصيل وتقرير المنافذ؛ التهيئة تعيدهما للوحة، ووافق مرفوضة.
  - الموظف غير المصرح: كل الشاشات المالية مرفوضة.
- قيد: لا عام دراسي في المجموعة الاصطناعية، فلم تُختبر عمليات التحصيل نفسها في المتصفح.
- بعد الاختبار: حُظرت الحسابات الأربعة وعُطلت عضوياتها، ومحاولة الدخول بعدها رُفضت (400). كلمات المرور لم تُحفظ في المستودع. الأدلة: docs/evidence/phase2-signed-in/.

## تحديث 14 ديسمبر (دفعة 5)
- تعرفة الجهاز التجريبي مسجلة فعليًا: مدى، 0.8%، ضريبة 15% غير شاملة، بداية 2026-12-14 — العمولة لم تعد صفرًا (10,000 → عمولة 80 + ضريبة 12).
- لم يُنشأ بعد الطالبان وولي الأمر داخل الضاحية للبنات: عزلهم عن التقارير الحقيقية يتطلب علامة «بيانات تجريبية» تُستثنى في كل التقارير والكشوف والعدادات؛ لم تُبنَ بعد فلم تُضف أي بيانات للمدرسة الحقيقية.
- لم يُرسل شيء إلى وافق؛ الترحيل العام معطل؛ لا نشر.

## تحديث 14 ديسمبر (دفعة 6)
- علامة العزل `is_synthetic` على الطلاب وأولياء الأمور (افتراضيًا false للحقيقيين).
- أُنشئت داخل مدارس الضاحية الأهلية للبنات: «طالبة تجريبية 1/2 – اختبار وافق» و«ولي أمر تجريبي – اختبار وافق» مرتبط بهما، معلّمة تجريبية.
- متبقٍ: استثناء العلامة في كل التقارير والعدادات، ربط الطالبتين بعملاء وافق، إيقاف «ولي الأمر كعميل» لاتصال «اختبار»، اعتماد 116 للسداد، الترحيل الفعلي وباقي البنود.

## تحديث 14 ديسمبر (دفعة 7) — عزل البيانات التجريبية
- لوحة حسابات الطلاب `sf_dashboard`، وتقرير الطلاب والتحصيلات `sf_report`، وتقرير منافذ القبض `sf_outlet_report` تستثني الطلاب المعلّمين `is_synthetic`.
- اختبار فعلي متراجع (scripts/sf-synthetic-isolation-rollback.sql) في الضاحية للبنات: تعليم طالب حقيقي مؤقتًا كتجريبي → الصافي 951,475 → 936,225 وعدد الطلاب 63 → 62، ثم تراجع كامل (لا تغيير على البيانات الحقيقية).
- غير مستثنى بعد: باقي الدوال خارج المالية (حوالي 300 دالة تقرأ الطلاب، مثل الحضور والأكاديمي).

## تحديث 14 ديسمبر (دفعة 8) — عزل مركزي
- سياسة مقيدة واحدة `synthetic_isolation` على students وguardians: السجل التجريبي لا يراه إلا مدير النظام ومشرف المنصة؛ لا تعديل على الشاشات أو الدوال.
- اختبار متراجع (scripts/synthetic-rls-isolation-rollback.sql): مديرة المدرسة ترى 258 طالبة (0 تجريبي)، مدير النظام 260 (2 تجريبيتان).
- نموذج العميل: `wf_customer_settings` فارغ — لا توجد إعدادات «ولي الأمر كعميل» لأي اتصال، والنموذج مثبت على الطالب؛ لا شيء يُلغى.

## تحديث 14 ديسمبر (دفعة 9) — محرك بناء مستندات الترحيل
- `_sf_post_payload(collection, connection)` (service فقط): فاتورة للطالب كعميل مع «ولي الأمر: الاسم — هوية» في الملاحظات، بنود الإيراد حسب نوع الرسم من تعيينات «اختبار» المعتمدة، الضريبة (إعفاء المواطن عند التحقق)، السداد على حساب المنفذ، قيد العمولة وضريبتها.
- `sf_post_test_run` أصبح للطلاب التجريبيين فقط ويخزن المستند الكامل في المعاينة؛ لا إرسال.
- اختبار متراجع (scripts/sf-post-payload-rollback.sql): تحصيل 10,000 عبر الجهاز التجريبي → عمولة 80 + ضريبة 12 = صافي 9,908؛ إيراد على حساب الرسوم الدراسية؛ الحاجز الوحيد `student_customer_unlinked` (إنشاء عميل الطالب في وافق = إرسال خارجي ينتظر الموافقة).

## تحديث 14 ديسمبر (دفعة 10) — إنشاء عملاء تجريبيين (بموافقة المالك)
- أُرسل إلى وافق عبر «اختبار» فقط: إنشاء عميلين للطالبتين التجريبيتين (co_6An5hYk3qj8C7TEEfJzdQ2، co_LUQLd6yRZfNprVNVjDpfCy)، وربطهما في wf_customer_links (linked/create). السكربت: scripts/wf-synthetic-contacts.ts (لا يعيد الإنشاء عند وجود الربط).
- تصحيح: فحص الربط كان يبحث عن الحالة active بدل linked.
- إعادة الاختبار المتراجع: المستند جاهز `ok=true` بلا حواجز (فاتورة + سداد + عمولة). لم تُرسل فواتير أو مدفوعات أو قيود.

## تحديث 14 ديسمبر (دفعة 11)
- الحساب 116 «وسيط تحصيل أجهزة نقاط البيع - الراجحي» (acc_gsscEKbWX6kAjStPXz7rWM): أصل متداول، `is_payment_enabled=true`، قابل للترحيل، غير مقفل، ومدرج في حسابات الدفع المتزامنة من وافق (آخر مزامنة 18:34). مقبول للسداد، وهو المستخدم فعليًا في مستند السداد بدل 1112.
- الرسوم الإضافية: لا يوجد تعيين إيراد `revenue.extra` معتمد للاتصال «اختبار»؛ يحتاج اختيار حساب الإيراد والصنف والضريبة من المالك (لا نختار نيابة عنه). المحرك يحجب أي رسوم إضافية بـ`mapping_missing:revenue.extra`.

## تحديث 14 ديسمبر (دفعة 12) — البنود البرمجية الثلاثة الأخيرة
- **تصحيح الجلسات المعتمدة:** زر «تصحيح محاسبي» يضيف سجلًا مستقلًا مع سبب إلزامي، ولا يغيّر المتوقع أو المعدود أو الفرق الأصلي. لا يجوز للمغلق أو فاتح الجلسة تصحيحها، وتبقى صلاحية الاعتماد وتدقيق `sf_channel_log`. لكل تصحيح قيد يومية متوازن: العجز مدين حساب العجز/دائن الصندوق، والزيادة بالعكس. «تجهيز قيد التصحيح» يحفظ معاينة `journal.create` محجوبة في محرك `wf_operations` نفسه، على مدرسة الاختبار واتصال «اختبار» فقط، مع منع تكرار العملية. لا إرسال.
- **تقرير الترحيل المحاسبي:** موجود في حسابات الطلاب ← التقارير المالية. يعرض سجل العمليات الفعلي، المصدر، العملية، المبلغ، الحالة، المحاولات، الإرسال الخارجي، مرجع وافق والأخطاء؛ بفلاتر الفترة والحالة والمصدر والإرسال والبحث، وبطاقات ملخصة. Excel وPDF والطباعة تستخدم الصفوف المفلترة نفسها ومسار التصدير المشترك.
- **مسار الخادم:** وظائف القراءة والتجهيز الجديدة service-only؛ مسار الخادم يتحقق من الجلسة و`sf_can(view)` أو عضوية مدير النظام ثم يمرر هوية الجلسة، وتعيد قاعدة البيانات فحص الصلاحية. لا يمكن استدعاء الدوال الداخلية مباشرة من المستخدم.
- **الدليل:** `scripts/sf-phase2-settlement-rollback.sql` — 16/16 فحصًا ناجحًا: تحويل صندوقين 1000→600/400؛ إغلاق 600/590/−10 واعتماد مستقل؛ رفض غير المصرح؛ ثبات الأصل؛ قيد متوازن؛ تجهيز مرتين بعملية واحدة؛ صفر محاولات إرسال؛ عمولة فعلية 81 + ضريبة 12 وصافي 9,907 واعتماد فرق مستقل؛ منع تكرار التسوية والإيداع؛ مطابقة إيداع 590 وتسوية موزعة 6,000+3,907؛ منع تجاوز المطابقة؛ فك وإعادة دون ازدواج؛ ظهور العملية المحجوبة في التقرير؛ رفض تقرير غير المصرح.
- التراجع كامل: صفر مراجع/منافذ/حركات بنكية/عمليات تصحيح اصطناعية بعد الاختبار. اتصال «اختبار» ما زال `financial_posting_enabled=false`، ولم يُرسل مستند مالي ولم يُنشر شيء.
- **قيد التحقق:** فحص الشاشات بعد تسجيل الدخول وتنزيل الملفات من المتصفح غير متاح في هذه الجلسة لأن الخلفية المدارة من المستخدم لا تسمح بإنشاء جلسة للوكيل. صحة بيانات التقرير اختُبرت في قاعدة الاختبار، والتصدير يعيد استخدام المسار المشترك دون مسار جديد.

## تحديث 14 ديسمبر (دفعة 13) — حقلا الربط وضريبة عمولة نقاط البيع
- أصبح محرر التعيينات الحالي يعرض «الرسوم الإضافية — التعيين العام» (`revenue.extra`) لاختيار حساب 415 وضريبة المبيعات والخدمة، مع بقاء تعيين نوع «الزي المدرسي» المستقل. صُحح مفتاح النوع في محرك المستند إلى `revenue.extra.<type id>` ليطابق التعيين الذي اعتمده ChatGPT Work؛ لم يُحذف أو يُكرر التعيين القائم.
- أضيف نوع «ذمم الأرصدة الافتتاحية» (`receivable.opening`) إلى القسم نفسه. لا يقبل إلا حساب أصل من نوع الذمم المدينة، ويظهر حساب 112 للاختيار. المستند المرحّل يضع الرصيد المرحّل في `opening_settlement` على 112 بلا بند إيراد أو ضريبة جديدة. لم تُحفظ تعيينات 415 العام أو112 نهائيًا نيابة عن المالك؛ اختُبرت داخل معاملة متراجعة.
- ضريبة عمولة نقاط البيع: معاينة التحصيل المنفرد لا تطالب بضريبة مدخلات. `_sf_pos_settlement_payload` يستخدم التسوية اليومية والمبالغ الفعلية المعتمدة؛ بلا مستند مؤيد تُضاف الضريبة إلى المصروف ولا تُخصم. مع `fee_vat_recoverable` ورقم المستند وتعيين `expense.pos_commission` المعتمد (حساب مصروف 525 + ضريبة مشتريات 15% المطابقة للجهاز) ينتج قيد متوازن يدين 218 بضريبة المدخلات ويحمل مرجع ضريبة المشتريات. لا يُعد ذلك قبولًا خارجيًا لإقرار وافق لأن الإرسال ممنوع ولم يحدث.
- الدليل: `scripts/sf-phase2-mapping-pos-rollback.sql` — 18/18: ظهور الحقلين، 415 و15%، 112 بلا ضريبة، رفض 415 كذمة، سقوط التعيين الخاص إلى العام، صفر ضريبة مدخلات بلا دليل، رفض ضريبة مبيعات للعمولة، 12 على218 مع ضريبة مشتريات15%، توازن القيد، صفر عمليات إرسال، ثبات تعطيل الترحيل، وعدم بقاء تعيينات أو تسوية بعد التراجع. وحدات الواجهة 3/3.
- لم يُرسل مستند مالي، ولم يُفعّل الترحيل العام، ولم يُنشر على الإنتاج.

## تحديث 14 ديسمبر (دفعة 14) — فصل ضريبة النوع وإظهار الذمم
- السبب المثبت: اعتماد revenue.extra كان يمر بشرط الضريبة العامة في مدقق الإصدار 2؛ المحرك كان يرث ضريبة التعيين العام عند غياب تعيين النوع. استُثني الحساب العام من شرط الضريبة، وأصبح المحرر يخفي حقولها ويزيل القيم القديمة من طلب الحفظ. لم يُعدّل تعيين الزي المحفوظ.
- الضريبة تأتي من tax.extra.<type id> المعتمد أو من تعيين الإيراد الخاص بالنوع المعتمد الحالي؛ لا تأتي أبدًا من revenue.extra. الضريبة غير المعتمدة/المنتهية/غير المتاحة تحجب المعاينة وتظهر في قائمة النواقص. الرصيد الافتتاحي لا يسقط إلى حساب الرسوم الإضافية.
- نوع الذمم كان موجودًا في الحسابات فقط دون قسم العملاء والخدمات؛ أُتيح في الاثنين مع زر مباشر «تعيين ذمم الأرصدة الافتتاحية». الحقل يقبل 112 من المراجع الحالية، والحفظ يعيد استخدام المدقق وسجل التدقيق والصلاحيات نفسها.
- scripts/sf-extra-tax-separation-rollback.sql: 13/13 ناجحًا على اتصال اختبار ومدارس الضاحية للبنات مع تراجع كامل: اعتماد 415 بلا ضريبة عامة، حفظ وقراءة112، مصدر الذمم، إعادة استخدام ضريبة الزي الحالية، حجب الضريبة المفقودة وغير المعتمدة والمنتهية، رفض ضريبة المشتريات، دمج حساب عام مع ضريبة نوع معتمدة، فصل الرصيد الافتتاحي، عدم تجهيز إرسال وتعطيل الترحيل. وحدات الفصل والربط4/4.
- فحص مرئي معزول للمحرر الفعلي على localhost:8080: ثلاث رحلات ناجحة لظهور112 وطلب حفظه، حفظ415 بلا ضريبة عامة، وظهور ضريبة النوع المطلوبة. مصادر الاختبار مقروءة من القاعدة الحالية؛ نقل المصادر مستبدل في الفحص وطلب الحفظ يفحص داخل المحرر، أما الحفظ الحقيقي فاختُبر عبر RPC داخل المعاملة المتراجعة. هذا ليس قبولًا كاملًا لتسجيل الدخول أو مسار الخادم؛ جلسة الحساب الحقيقي غير متاحة للوكيل. ظهر تحذير WebSocket خاص بإعادة التحميل في صفحة الفحص؛ صفر أخطاء JavaScript. الصور تحت /tmp/browser/wf-tax-opening.
- بعد التراجع: الزي معتمد كما كان، صفر تعيينات الاختبار الجديدة، financial_posting_enabled=false. لا إرسال مالي ولا نشر ولا تغيير بيانات إنتاج. التعيين النهائي415 العام و112 يظل قرار المالك في المحرر؛ لم يُحفظ نيابة عنه.

## Unified closure review — Dec16 09:02–09:23 UTC

Retained258 verified student links; excluded two incomplete synthetic students without deletion. Preserved41 services, four branches and three historical invoices. No new student/item/service link/provider financial document.

- Items(3):68 workbook rows;64 active base SKUs verified. ACH=`itm_75NnnDCr8WSoLBFGv6jKJB` and APT=`itm_ehXGeMMfuYvfVmGgkPFdEf`, both account417/15% sales VAT. Two inactive FAR rows remain absent intentionally. Provider count67; blank-SKU «الزي المدرسي» is displayed outside the workbook map.
- Addresses:259 student references/zero stored addresses. Wafeq invoice creation has no general-address prerequisite; no address was invented or used to block readiness.
- Suppliers: durable link/review flow exists, but this group's actual supplier registry is empty; two procurement suppliers belong to another org and were not reused.
- Fixed `_wf_p2_read_check`: approved read-only payments/journals were rejected by the phase-two resource fence. They are now allowed; preview/reference and write/posting rules unchanged.
- Real linked-student statement: `matched`, closing0.00, zero movements/no missing scope. Real document read: zero invoices/credits/payments with `paymentError=null`. Provider payments remain zero, so nonzero real payment is not proven.
- Tests: affected Vitest20/20 and release prerequisites29/29 passed.
- GitHub: failing cloud-replay output is now retained in the release artifact; eight one-time Dec16 data-only migrations are classified for empty replay. No successful post-fix GitHub run yet; local Docker replay could not start, so the check is not claimed fixed.

### Eighteen acceptance cases

| # | Result | Evidence / remaining limit |
|---|---|---|
|1|Partial|Live automatic creation used C-Smart `0004696574`; exact requested `0000000158` was not created because this run forbids new students.|
|2|Verified|Repeat save returns existing customer; transport failure recovers by read without duplication.|
|3|Simulation|Legacy identity conflict stays in review without merge.|
|4|Simulation|Historical-year transfer/consent regressions pass; no new transfer performed.|
|5|Verified|Student-number/term definitions present; incomplete records excluded.|
|6|Simulation|Supplier create/link/readback tests pass; actual group registry empty.|
|7|Verified|64 base+2 course items; inactive FAR not created; links/branches unchanged.|
|8|Simulation|DRAFT identity/branch/term/duplicate prevention pass; no real DRAFT sent.|
|9|Simulation|Multi-line native discounts/taxes/totals pass.|
|10|Simulation|Credit-note identity/allocation/posting simulation passes.|
|11|Simulation|Receipt allocation/idempotency passes; real receipt read works, but no real receipt exists.|
|12|Simulation|Durable advance/reference/replay behavior passes.|
|13|Simulation|Sibling partial failure blocks B without POST, later dispatches B alone and recovers A by read.|
|14|Simulation|1000−20−3=977; mismatch raises `settlement_amount_mismatch`; no added student charge.|
|15|Partial|Three historical SENT invoices/PDFs previously read; payments now read without error, provider payment count0.|
|16|Verified empty + simulation|Real complete statement matched0.00; nonzero/mismatch/incomplete cases pass in tests.|
|17|Simulation|Historical document/audit mutation rejected; no historical document changed.|
|18|Verified|Owner/staff/guardian scope and cross-student/draft denial retain live evidence and regression coverage.|

**Decision:** phase two is not closed and is not ready for a new real financial send. A qualified current multi-line source with approved discounts and separate document approval is still required. Supplier live acceptance and a successful GitHub replay remain open; addresses need an authoritative source only if the business elects to populate them. No production publication, general posting, phase-three work or provider financial write occurred.

## Final-decision continuation — Dec16 09:41 UTC
**Phase two remains OPEN; no financial provider send is authorized.**

| Area | Evidence this turn | Remaining |
|---|---|---|
| Existing student/contact | وسن سعيد عبد الله سعيد القحطاني,5158,2027/2028; existing official contact retained and triple identifiers read back5158 | None for this contact's identity linkage |
| Existing setup | Target transport2400 round-trip/1575 one-way and sibling tuition5% read, not recreated | Due dates are actually null; selected student has no transport subscription/obligation and no applied discount |
| Pricing | Same existing D05 updated with year-scoped exclusive tuition/inclusive transport and extras; real preview confirms exclusive tuition | Tax identity is not documented/verified; no fabricated citizenship |
| Multi-line engineering | Mixed pricing now preserves source amounts and service discounts; provider-only exclusive normalization fails on cent loss | No qualified actual multi-line source to approve; simulated totals must not be presented as this student's approved invoice |
| Real documents/statement | Student invoices/credits/payments0, paymentError=null; official journal statement matched0.00,0 lines | Actual new invoice/receipt/advance/credit/settlement creation remains unverified and forbidden without exact approval |
| Billing address | Canonical optional source wf_student_refs.address;0/259 populated, not a linkage prerequisite | No geographic address invented; statutory invoice requirements remain independent |
| Supplier | Canonical pc_suppliers; this group's active registry0 | Need real supplier identity/records to exercise supplier acceptance |
| GitHub | Existing connector log confirms cloud replay stopped at20261215081021; corrected hash-pinned closed QA marker, ready=false; historical migrations untouched | Successful post-save run not yet observed; no green claim |
| Verification scope | Unit/integration financial checks and real GET reads; signed-in browser Auth unavailable | No authenticated UI-save or external financial creation claim |

No final eligible invoice preview exists: tuition source1000 has no date/applied discount; target transport setup2400 is not a subscription or an obligation for this student. D18 is approved only for2026-12-14, not the2027/2028 source period. Tax proof is absent. No source was invented to remove these blockers.

Final checks this turn:75/75 affected Vitest tests;2/2 isolated-marker guards;29/29 release prerequisite tests. Latest app build/typecheck log was checked before completion. Original41 service links remain; current approved total50 includes the nine previously added target-year tuition links. No service link was added or modified this turn.
