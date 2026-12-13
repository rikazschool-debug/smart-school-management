# ركاز × وافق — المرحلة 01: الدراسة والتحليل واعتماد المواصفات

**تاريخ الدراسة:** 13 ديسمبر 2026  
**النطاق:** دراسة وتحليل فقط؛ لا تنفيذ برمجي ولا اتصال بحساب وافق فعلي.  
**حالة الاعتماد:** التصميم الفني قابل للاعتماد المشروط بالقرارات الإدارية والمحاسبية في القسم 9، ولا يمثل هذا التقرير اعتمادًا ضريبيًا أو تشغيليًا أو إذنًا ببدء المرحلة 02.

## 1. الملخص التنفيذي

الربط المقترح ممكن عبر **Wafeq Accounting API** على العنوان `https://api.wafeq.com/v1`، من خادم ركاز مباشرة، دون وسيط ودون اشتراط إصدار مفتاح API خارجي لركاز. يدعم وافق مسارين رسميين: مفتاح خاص بمنشأة واحدة، وOAuth 2.0 لتطبيق يتصل بمنشآت عملاء متعددة. كلاهما يستخدم موارد المحاسبة نفسها. [مصدر الاختيار والمصادقة](https://docs.wafeq.com/accounting/authenticate-and-make-your-first-request)

التوصية هي إضافة وافق كخدمة جاهزة داخل المسار القائم:

> التكاملات وواجهات API ← الخدمات المتصلة ← إضافة ربط جديد ← خدمة جاهزة ← وافق Wafeq

مع إبقاء **ركاز مرجعًا تشغيليًا** للرسوم والمستحقات والتحصيل الداخلي، و**وافق مرجعًا محاسبيًا** للفواتير والمدفوعات والقيود والتقارير الرسمية. لا يُنشأ دفتر محاسبي موازٍ، ولا تُحسب أرصدة الطلاب من Webhooks وافق.

أهم نتائج الدراسة:

1. يمكن إعادة استخدام مركز التكاملات، أنماط البطاقات والسجلات والمفاتيح، الصلاحيات، المدارس والأعوام، محرك `sf_*`، ومراجعة الحوالات الحالية؛ لا حاجة إلى مركز تكاملات جديد.
2. توجد بالفعل حقول `wafeq_id` و`accounting_confirmed` في المستحقات والتحصيلات، و`sf_outbox` محجوز ومبدئيًا `blocked`، ووضع الربط الافتراضي `disabled`؛ لكن لا يوجد حاليًا موصل وافق أو عامل إرسال فعلي. [الترحيل المرجعي](supabase/migrations/20261124110235_c4cb0a72-e6d2-4d12-b1b0-b68b05716147.sql#L24-L100)
3. مفتاح منع التكرار الرسمي في وافق صالح لمدة ساعة فقط؛ لذلك لا يكفي وحده لمنع التكرار الدائم. يلزم قيد فريد داخلي دائم وربط `external_id` ومعرف وافق وقراءة النتيجة قبل إعادة الإرسال. [مصدر Idempotency](https://docs.wafeq.com/accounting/reference/idempotency) و[مصدر التصميم الموثوق](https://docs.wafeq.com/accounting/design-a-reliable-integration)
4. حد الطلبات العام **60 طلبًا في نافذة متجددة مدتها 60 ثانية لكل منشأة ولكل فئة مورد**، مع `429` و`Retry-After`. [مصدر Rate Limits](https://docs.wafeq.com/accounting/reference/rate-limits)
5. تدعم تنبيهات وافق 32 موردًا و96 حدثًا، مع توقيع Standard Webhooks، وإعادة المحاولة حتى 10 مرات بعد المحاولة الأولى؛ وتبقى المزامنة التزايدية ضرورية كشبكة أمان. [مصدر Webhooks](https://docs.wafeq.com/accounting/webhooks) و[مصدر الأحداث](https://docs.wafeq.com/accounting/webhook-events)
6. يوفر وافق منشأة تجريبية Demo من تبويب Testing لتطبيق OAuth؛ لم يظهر في الوثائق المحاسبية عنوان API عام منفصل للـSandbox. لذلك يجب فصل المنشآت والمفاتيح والبيئات، وعدم افتراض وجود خادم اختبار مستقل. [مصدر البيئة التجريبية](https://docs.wafeq.com/accounting/authenticate-and-make-your-first-request)
7. لا تُستخدم واجهة ZATCA المستقلة لإنشاء فاتورة محاسبية ثانية. عندما يكون وافق هو النظام المحاسبي، تُنشأ الفاتورة في Accounting API ثم تُرسل للجهة الضريبية من إجراء الفاتورة نفسها. [مصدر Accounting مقابل ZATCA](https://docs.wafeq.com/accounting/wafeq-public-api-vs-zatca-api)

## 2. منهجية الدراسة ونتائج مراجعة البنية الحالية

### 2.1 المنهج والأدلة

- تمت مراجعة الفهرس الرسمي `llms.txt` وصفحات Markdown العامة لوثائق المحاسبة والمواصفات المضمنة بصيغة OpenAPI 3.1.1، بما فيها الحقول الإلزامية والاختيارية والاستجابات والترويسات والأخطاء.
- تمت مراجعة كود التكاملات والمالية والمشتريات والبنوك، والترحيلات الفعلية، وبنية الجداول والدوال والقيود في قاعدة الاختبار بقراءات وصفية فقط.
- لم تُنفذ أي كتابة أو migration أو اختبار مالي أو استدعاء إلى `api.wafeq.com` أو تسجيل دخول إلى وافق.
- روابط `file:line` أدناه أدلة داخل المستودع، وروابط `https://docs.wafeq.com` أدلة خارجية رسمية.

### 2.2 مصفوفة إعادة استخدام المكونات

| المكون الحالي | وظيفته | إعادة الاستخدام لوافق | التعديل المطلوب | التطوير الجديد | الدليل |
|---|---|---|---|---|---|
| صفحة التكاملات | تجميع النظرة العامة والخدمات والمفاتيح والموارد والسجلات والتنبيهات والوارد والمستكشف والمستندات والبنوك | كما هو | عدم إضافة مركز موازٍ؛ فتح وافق داخل الخدمات | لا شيء في الهيكل العام | `src/components/integrations/page.tsx:1-24` |
| تبويبات التكاملات | التنقل الموحد بين الأقسام | كما هو | إبقاء وافق تحت `services` لا تبويبًا رئيسيًا منفصلًا | تبويبات داخلية لتفاصيل وافق فقط | `src/components/integrations/sections.tsx:5-28` |
| «إضافة ربط جديد» | خدمة جاهزة/ربط مخصص/بوابة دفع | نمط الواجهة والمسار | إضافة وافق إلى قائمة الخدمات الجاهزة | نموذج API Key/OAuth وربط المنشأة | `src/components/integrations/new-connection.tsx:26-64` |
| بطاقات الخدمات المتصلة | حالات غير مهيأ/مهيأ/متحقق/فشل وإدارة الخدمة | نمط الحالة والعرض | تعريف `wafeq` وحالته دون كشف الأسرار | بطاقة وتفاصيل وافق | `src/components/integrations/services.tsx:40-75` و`src/lib/integration-services.ts:5-32` |
| سجل حالة الخدمة | لا يصبح «متحقق» إلا باختبار ناجح بعد آخر إعداد | القاعدة نفسها | اختبار قراءة المنشأة والتحقق من الهوية والصلاحيات | لا شيء مفاهيمي | `src/lib/integration-services.ts:5-13` |
| الأخطاء الآمنة | حذف الرموز والأسرار وتقليص الرسالة | كما هو | توسيع أنماط `Api-Key` و`whsec_` وOAuth | لا شيء مفاهيمي | `src/lib/integration-services.ts:16-23` |
| مفاتيح وأنظمة ركاز | مفاتيح `rk_*` لدخول الأنظمة الخارجية إلى ركاز | واجهات الإدارة والتدوير والسجل فقط | **عدم تخزين سر وافق هنا**؛ هذه مفاتيح لركاز وليست لموصل خارجي | مخزن أسرار خادم خاص باتصال وافق | `src/components/integrations/keys.tsx:20-39` و`src/components/integrations/AGENTS.md:4-6` |
| دليل الموارد وOpenAPI/Postman | مصدر واحد للموارد والحقول والنطاق وتوليد الوثائق | مرجع لتوحيد العقود | لا حاجة لإدخال موارد وافق الداخلية في API ركاز العام | عقود داخلية خاصة بالموصل | `src/lib/api-spec.ts:1-59` |
| سجلات العمليات | طلبات ونتائج وحالات وتصفية | نمط العرض والتصفية | ربطها بسجل موصل لا يحتوي الأسرار | أحداث إرسال واستقبال ومزامنة ومطابقة | `src/components/integrations/panels.tsx:96-130` |
| Webhooks ركاز الصادرة | HMAC وتسليم يدوي مع سجل محاولات | أنماط التوقيع والسجل والتكرار | عدم استخدامها لاستقبال وافق | مستقبل مستقل يتحقق من Standard Webhooks ويخزن الحدث أولًا | `src/lib/integrations.functions.ts:10-47` |
| سجل تسليم التنبيهات | pending/sending/delivered/failed/dead وعدد المحاولات | نموذج الحالات والعرض | أخطاء وافق و`Retry-After` وحالة `unknown` | لا شيء مفاهيمي | `src/components/integrations/panels.tsx:181-193` |
| الطلبات الواردة والاعتماد | مراجعة قبل تنفيذ العمليات الحساسة | نمط الفصل بين الاستلام والتنفيذ | لا تمرير أحداث وافق إلى موافقات ركاز العامة | مراجعة فروقات المطابقة فقط | `src/components/integrations/panels.tsx:217-246` |
| إدارة المدارس | المجموعة والمدارس والفروع وحالة النشاط | مصدر نطاق الربط | جدول ربط مدرسة ↔ منشأة/فرع/مركز تكلفة | لا تغيير في مرجع المدارس | `src/components/integrations/keys.tsx:255-284` |
| إدارة الأعوام الدراسية | أعوام مجموعة وحالة لكل مدرسة وتهيئة مالية | مصدر الفترة والإغلاق | ربط بالسنة المالية لا افتراض تطابقها مع الدراسية | سياسة فترة محاسبية مستقلة | `src/components/student-finance/fee-setup.tsx:25-55` |
| إعداد الرسوم والنقل والخصومات | أسعار وإصدارات وموافقات ولقطات تاريخية | مصدر بنود الفاتورة | تعيين خدمة/حساب/ضريبة لكل نوع | لا إعادة بناء للأسعار | `src/components/student-finance/fee-setup.tsx:110-165` و`:205-228` |
| المستحقات `sf_obligations` | مستحق فريد لكل طالب/سنة/فصل/نوع، بلقطة سعر ومعرف وافق اختياري | المصدر الأساسي للفاتورة | سياسة إصدار وتعديل وربط مرجعي | لا دفتر مستحقات جديد | `supabase/migrations/20261124110235_c4cb0a72-e6d2-4d12-b1b0-b68b05716147.sql:24-34` |
| التحصيل `sf_collect` | عملية ذرية بمفتاح طلب فريد وتوزيع على مستحقات | الحدث المصدر للدفعة المحاسبية | إرسال الحدث بعد الالتزام وبحسب طريقة السداد | لا إعادة تنفيذ التحصيل | `src/components/student-finance/student-finance.tsx:173-194` |
| سندات القبض | سند داخلي واحد لكل تحصيل ولقطة غير قابلة للتغيير | مرجع داخلي ومرفق محتمل | لا اعتباره فاتورة ضريبية ولا إنشاء دفعة ثانية به | لا شيء في منطق الإصدار | `supabase/migrations/20261124110235_c4cb0a72-e6d2-4d12-b1b0-b68b05716147.sql:51-75` |
| `sf_outbox` | صف واحد لكل حدث مالي، يبدأ `blocked` | نقطة انطلاق للأحداث | حالات الإرسال والتخويل والتوقف والطلب المتكرر | عامل موصل موثوق وتخزين مفتاح idempotency | `supabase/migrations/20261124110235_c4cb0a72-e6d2-4d12-b1b0-b68b05716147.sql:72-100` |
| `sf_settings` | `mode=disabled` وMappings دون أسرار | نقطة سياسة التعطيل والتعيينات غير الحساسة | عدم تفعيل الإرسال قبل اكتمال المرحلتين 02 و03 | اتصالات وأسرار في بنية خادم مستقلة | `supabase/migrations/20261124110235_c4cb0a72-e6d2-4d12-b1b0-b68b05716147.sql:79-84` |
| `fin_*` | صور محاسبية/مدفوعات محجوزة RPC-only وروابط دفع الفروع | عرض الصور الرسمية المؤكدة عند الحاجة | لا تغذية `_sf_balance` منها ولا السماح بكتابة مباشرة | إكمال مخطط الصور والمعرفات المرجعية | `supabase/migrations/20261107075323_dfae53bc-66bb-431e-bf5e-4ed1c3431c05.sql:16-59` |
| مراجعة الحوالة | تسجيل التحصيل ثم قرار `approve`؛ الرفض يعكس التحصيل | نقطة اعتماد الترحيل البنكي | إنشاء دفعة وافق عند القبول لا عند الإدخال، مع حسم من يملك `approve` | لا تغيير في سلطة المراجعة | `supabase/migrations/20261202135920_67707983-f311-43c2-80b3-1e0c5dc835a4.sql:53-122` |
| الربط والمطابقة البنكية | الحركة البنكية ليست دفعة؛ `sf_collect` بعد الاعتماد وربط واحد لكل دفعة/حركة | مصدر الحوالة المعتمدة والمرجع البنكي | تمرير مرجع الربط دون إعادة المطابقة في وافق | لا موصل بنكي جديد | `src/lib/banking/AGENTS.md:4-10` |
| الأرصدة المرحلة | `sf_carries` مؤشر فريد إلى المستحق الأصلي لا دين جديد | منع تكرار الفاتورة عند الترقية | عدم إصدار فاتورة جديدة للمرحل | لا شيء في منطق الترحيل | `src/components/student-finance/carry.tsx:20-22` و`src/lib/student-finance/phase6.sql:76-98` |
| الأرصدة الدائنة | حركات apply/refund فريدة وغير قابلة للتعديل | مصدر إشعار/تخصيص/استرداد | اختيار الإشعار الدائن/التخصيص/الدفعة حسب الحالة | لا رصيد محاسبي موازٍ | `src/lib/student-finance/phase6.sql:102-124` |
| المشتريات والمصروفات | موردون وبنود وضريبة ومراجعة ومرفقات وحالات | مصدر Bill/Expense حسب التوقيت والحالة | تحديد نقطة الترحيل ونوع المستند | لا نظام مشتريات جديد | `src/components/procurement/expense.tsx:94-160` |
| العهد والصرف | أرصدة من حركات `pc_moves` وفصل صلاحيات المحاسب وحامل العهدة | مصدر حركة تقدم/تسوية لا مصروف تلقائي | قرار محاسبي لحساب العهدة والتسوية | لا احتساب رصيد ثانٍ | `src/components/procurement/AGENTS.md:10-12` |
| الصلاحيات | owner للتهيئة وقدرات مدرسية مستقلة للتحصيل والاعتماد | حدود واجهة وخادم وافق | قدرات عرض/مزامنة/مطابقة مستقلة | لا توسيع تلقائي للمحاسب أو المدير | `supabase/migrations/20261124110235_c4cb0a72-e6d2-4d12-b1b0-b68b05716147.sql:86-93` |

### 2.3 ما هو موجود وما هو غير موجود فعلًا

- الموجود: حقول ربط أولية، أحداث مالية غير قابلة للتعديل، Outbox محجوز، تعطيل افتراضي، منع العكس بعد التأكيد المحاسبي، وقيود فريدة لطلبات التحصيل والترحيل والرصيد الدائن.
- غير الموجود: اتصال وافق، تخزين رموزه، عميل HTTP له، جدول منشآت وربط مدارس، خرائط حسابات وضرائب وخدمات، مستقبل Webhook وافق، Checkpoint للمزامنة، أو عامل يرسل `sf_outbox`.
- قراءة `sf_settings` وقت الدراسة لم تُظهر صفوفًا مفعّلة؛ والوضع الافتراضي في المخطط `disabled`، وحالة Outbox الافتراضية `blocked`.
- الحوالة الحالية قد تنشئ التحصيل والسند عند الإدخال قبل مراجعة المحاسب؛ لذلك **حدث ترحيلها إلى وافق يجب أن يكون قبول المراجعة**، وليس مجرد إنشاء التحصيل. هذا لا يغير قاعدة ركاز الحالية، بل يحدد توقيت الإرسال الخارجي فقط.

### 2.4 فجوات رقابية ظاهرة في الكود الحالي

هذه نتائج مراجعة لا إصلاحات منفذة، ولا تُحل تلقائيًا بإضافة وافق:

1. **تفويض اعتماد الحوالة:** `sf_transfer_decide` يطلب `_sf_guard(...,'approve')`، بينما قائمة أفعال الموظفين في `_sf_ok` هي `view, collect, discount, transport, export` ولا تتضمن `approve`. لذلك لا يجوز وصف كل حساب محاسب بأنه يستطيع الاعتماد فعليًا؛ المالك هو المسار المسموح صراحةً. يلزم قرار وتفويض مستقل واختبار بحساب غير مالك قبل الاعتماد التشغيلي. الأدلة: `supabase/migrations/20261202135920_67707983-f311-43c2-80b3-1e0c5dc835a4.sql:92` و`src/lib/student-finance/schema.sql:87-92`.
2. **التعميد قبل دفع طلب الصرف:** التسلسل يتضمن `pc_disb_finalize` ثم `pc_disb_commission` ثم `pc_disb_pay`، لكن تعريف `pc_disb_pay` يفحص الحالة و`paid_at` والصلاحية ولا يفحص `commissioned_at`. إذا كان التعميد شرطًا إلزاميًا فيجب فرضه خادميًا قبل الربط، لا الاكتفاء بترتيب الأزرار. الأدلة: `supabase/migrations/20261202112501_3f7afac2-4351-4554-aa12-2ca770506b94.sql:461-473` و`supabase/migrations/20261205095326_567ae071-2dbf-41fe-9a22-f202e7bbca25.sql:118-121`.
3. **منع تكرار الواقع لا الطلب فقط:** `sf_collect` يمنع تكرار `(org_id,request_key)` ويطابق الحمولة، لكنه لا يثبت منع تسجيل الواقعة نفسها بمفتاحين مختلفين؛ والمنع البنكي الأقوى يأتي من `bank_collection_links`. لذلك يلزم مفتاح خارجي ثابت وربط دائم، لا الاعتماد على مرجع نصي. الأدلة: `src/lib/student-finance/schema.sql:51-55,304-320` و`supabase/migrations/20261210153333_876e7fa9-ea03-411b-b4df-a51b3fdd7ada.sql:10-27`.
4. **سجل API ليس أرشيف منع تكرار محاسبي دائم:** الموجود يفرق بين `api_requests`, `api_key_changes`, `api_resource_events`, `sf_events`, `access_audit`، وينظف طلبات API الأقدم من 180 يومًا ونتائج idempotency الأقدم من 7 أيام. يعاد استخدام العرض، لكن إثبات الترحيل ومنعه الدائم يحتاج سجل عمليات خاصًا لا يُحذف بهذه السياسة. الدليل: `supabase/migrations/20261125092606_c3b8bd9d-4018-42b4-8359-aa483feaa32f.sql:66-81`.
5. **عدم اتساق مسار إجراءات API العامة:** مولد OpenAPI ينتج `/{resource}/{id}/{action}` بينما `apiPath` يقبل جزأين فقط. هذا لا يمنع موصل وافق الداخلي، لكنه يمنع اعتبار إجراءات API العامة جاهزة دون توحيد واختبار HTTP. الأدلة: `src/lib/api-spec.ts:46,75` و`src/lib/api-gateway.ts:42-46` و`src/routes/api/public/v1/$.ts:14-15`.

## 3. المواصفات الرسمية التفصيلية لواجهات وافق

### 3.1 المصادقة والتوجيه والصلاحيات

| البند | المواصفة الرسمية | قرار التصميم لركاز |
|---|---|---|
| API Key | `Authorization: Api-Key <API_KEY>`؛ منشأة واحدة لكل مفتاح، Full أو Restricted | للاتصال الخاص بمنشأة واحدة؛ مفتاح مستقل لكل منشأة وبيئة |
| OAuth 2.0 | `GET https://app.wafeq.com/oauth/authorize/`، `POST /oauth/token/`، `POST /oauth/token/revoke/`؛ `Authorization: Bearer` | للتطبيق متعدد العملاء والمنشآت؛ Authorization Code + `state` وPKCE |
| رموز OAuth | Access لمدة 30 يومًا في المرجع، وRefresh لمدة 6 أشهر؛ الدليل الحديث يوثق تدوير Refresh | حفظ التاريخ والنطاق والمنشأة، واستبدال الرمزين ذريًا عند التجديد |
| تعدد المنشآت | `GET /v1/organizations/` و`X-Wafeq-Organization` عند تعدد الوصول؛ مفتاح المنشأة يجب أن يطابق منشأته | إرسال المعرف صراحة دائمًا والتحقق به من `GET /v1/organization/` |
| نطاقات أساسية | `basic`, `contacts.*`, `chart_of_accounts.*`, `bank_accounts.*`, `tax_rates.*`, `invoices.*`, `payments.*`, `expenses.*`, `bills.*`, `journals.*`, `reports`, `payment_requests.*` | طلب أقل الصلاحيات؛ لا Payroll/Inventory/Users/Bulk دون حاجة |
| صلاحيات ضمنية | `.write` يشمل `.read`، ونطاقات المستندات تمنح قراءة الحسابات وجهات الاتصال والموظفين والضرائب، وكل نطاق يمنح `basic` | تقليل القائمة الفعلية مع اختبار الاستدعاءات |
| موارد بلا نطاق خاص | Items/Projects/Cost centers/Branches/Units تحتاج `basic`؛ مفتاح Read-only لا يعدلها، والتعديل يحتاج Read&write على مورد واحد على الأقل | منح كتابة مورد مطلوب فقط، لا Full Access لمجرد إدارة الفروع |
| Webhook API بمفتاح خاص | إنشاء/كشف/تدوير نقاط التنبيه يتطلب مفتاح Full Access؛ Restricted يتلقى 403 | إعدادها من واجهة وافق لمدير المنشأة أو استخدام OAuth App؛ لا رفع المفتاح إلى Full لهذا الغرض |

المصادر: [Authentication](https://docs.wafeq.com/accounting/reference/authentication)، [Authorization](https://docs.wafeq.com/accounting/reference/authorization)، [الدليل الحديث للمصادقة](https://docs.wafeq.com/accounting/authenticate-and-make-your-first-request)، [Webhooks](https://docs.wafeq.com/accounting/webhooks).

**ملاحظة توثيقية:** صفحة Authorization الأقدم تعرض استجابة Refresh لا تتضمن `refresh_token` جديدًا، بينما دليل 11 ديسمبر 2026 يوثق تدويره وإعادته. يُتبع السلوك الأحدث توثيقًا مع اختباره في Demo؛ لا يُبنى التنفيذ على مثال الاستجابة القديم وحده.

### 3.2 جدول الموارد والواجهات

جميع المسارات التالية تحت `https://api.wafeq.com/v1`. اختصار CRUD في الجدول يعني `GET/POST /collection/` و`GET/PATCH/PUT/DELETE /collection/{id}/` حيثما وثقها المرجع. الحقول المذكورة «إلزامية» مستخرجة من Request Schema بعد استبعاد الحقول `readOnly`، لا من مخطط الاستجابة.

| المورد | Method وEndpoint | الصلاحيات | إلزامي عند الإنشاء | أهم الاختياري/الاستجابة | المصدر ودعم ركاز |
|---|---|---|---|---|---|
| المنشأة الحالية | `GET /organization/` | `basic` | — | `id, legacy_id, name, branches, users, financial_settings, warehouses` | [مصدر](https://docs.wafeq.com/accounting/reference/organization_retrieve) — إلزامي للتحقق من الهوية |
| المنشآت المتاحة | `GET /organizations/` | بحسب المفتاح/Rمز | — | `count,next,previous,results` | [مصدر](https://docs.wafeq.com/accounting/reference/organizations_list) — لاختيار الربط لا التخمين |
| الفروع | CRUD `/branches/` و`/branches/{id}/` | `basic` + قدرة كتابة للمفتاح المقيد | `name,address,city,district,building_number,postal_code,phone` | `is_active`؛ الاستجابة تضيف `id,state` | [مصدر](https://docs.wafeq.com/accounting/reference/branches_create) — مدعوم للربط بالمدرسة |
| مراكز التكلفة | CRUD `/cost-centers/` و`/cost-centers/{id}/` | `basic` + قدرة كتابة | `name_ar,name_en,is_active` | الاستجابة `id,created_ts,modified_ts` | [مصدر](https://docs.wafeq.com/accounting/reference/cost_centers_create) — مدعوم |
| دليل الحسابات | CRUD `/accounts/` و`/accounts/{id}/` | `chart_of_accounts.read/write` | `account_code,classification,sub_classification,name_en,is_payment_enabled` | `account_type,is_posting,parent,name_ar,external_id`؛ الاستجابة `id,is_system,is_locked` | [مصدر](https://docs.wafeq.com/accounting/reference/accounts_create) — مدعوم |
| الحسابات البنكية | CRUD `/bank-accounts/` و`/bank-accounts/{id}/` | `bank_accounts.read/write` | `name,currency,sub_classification` = BANK/PETTY_CASH/CREDIT_CARD | الاستجابة `account,classification,id` | [مصدر](https://docs.wafeq.com/accounting/reference/bank_accounts_create) — مدعوم |
| العملاء والموردون | CRUD `/contacts/` و`/contacts/{id}/` | `contacts.read/write` | `name` | `is_customer,is_supplier,party_type,email,phone,country,address,external_id,company_identification,tax_registration_number`؛ الاستجابة `id,persons,beneficiaries` | [مصدر](https://docs.wafeq.com/accounting/reference/contacts_create) — مدعوم مع قرار هوية العميل |
| المنتجات والخدمات | CRUD `/items/` و`/items/{id}/` | `basic` + قدرة كتابة | `name` | `description,sku,unit_price,unit_cost,revenue_account,expense_account,revenue_tax_rate,purchase_tax_rate,external_id,is_tracked_inventory` | [مصدر](https://docs.wafeq.com/accounting/reference/items_create) — مدعوم للخدمات |
| الضرائب | `GET /tax-rates/` | `tax_rates.read` أو ضمنيًا عبر نطاق مستند | — | قائمة مرقمة؛ لا Create في المرجع الحالي | [مصدر](https://docs.wafeq.com/accounting/reference/tax_rates_list) — قراءة وتعيين فقط |
| فاتورة عادية | CRUD `/invoices/` و`/invoices/{id}/` | `invoices.read/write` | `contact,currency,invoice_date,invoice_due_date,invoice_number,line_items` | `branch,project,status,reference,external_id,tax_amount_type,discount_*,prepayments,credit_notes,attachments`؛ الاستجابة `id,amount,tax_amount,balance,journal,status` | [مصدر](https://docs.wafeq.com/accounting/reference/invoices_create) — مدعوم |
| بند فاتورة | `/invoices/{invoice_id}/line-items/` و`/{id}/` | `invoices.write` | `description,quantity,unit_amount` | `item,account,tax_rate,discount,cost_center,custom_fields,tax_exemption_reason` | [مصدر](https://docs.wafeq.com/accounting/reference/invoices_line_items_create) — مدعوم |
| فاتورة مبسطة B2C | CRUD `/simplified-invoices/` و`/simplified-invoices/{id}/` | `invoices.read/write` | `currency,invoice_date,line_items,paid_through_account` | `contact,invoice_number,branch,reference,external_id,status,tax_amount_type` | [مصدر](https://docs.wafeq.com/accounting/reference/simplified_invoices_create) — مدعوم بعد قرار B2B/B2C |
| دفعة | CRUD `/payments/` و`/payments/{id}/` | `payments.read/write` | `amount,currency,date,paid_through_account` | `contact,reference,external_id,invoice_payments,bill_payments,credit_note_payments,debit_note_payments,payment_fees,cost_center`؛ الاستجابة `id,payment_type,journal` | [مصدر](https://docs.wafeq.com/accounting/reference/payments_create) — مدعوم |
| تخصيص لفاتورة/فاتورة مورد | ضمن `invoice_payments` أو `bill_payments` | `payments.write` | `invoice|bill,amount,amount_to_pcy` | قواعد العملة وسعر الصرف؛ المبلغ موجب | [مصدر](https://docs.wafeq.com/accounting/reference/payments_create) — يدعم الجزئي وعدة مستندات |
| إشعار دائن | CRUD `/credit-notes/` و`/credit-notes/{id}/` | `invoices.read/write` | `contact,currency,credit_note_date,credit_note_number,line_items` | `status,branch,reference,external_id,tax_amount_type,attachments`؛ الاستجابة `amount,balance,invoices,journal` | [مصدر](https://docs.wafeq.com/accounting/reference/credit_notes_create) — مدعوم |
| تخصيص إشعار دائن | `POST/GET/PATCH/DELETE /invoice-credit-notes/` و`/{id}/` | `invoices.write` | `credit_note,invoice,amount` | `date`؛ يشترط نفس العميل والعملة وأن يكون المستندان posted وفترة مفتوحة | [مصدر](https://docs.wafeq.com/accounting/reference/invoice_credit_notes_create) — مدعوم |
| إشعار مدين مورد | CRUD `/debit-notes/` و`/debit-notes/{id}/` | `bills.read/write` | `contact,currency,debit_note_date,debit_note_number,line_items` | `status,reference,external_id,order_number,tax_amount_type` | [مصدر](https://docs.wafeq.com/accounting/reference/debit_notes_create) — مدعوم |
| تخصيص إشعار مدين | `POST/GET/PATCH/DELETE /bill-debit-notes/` و`/{id}/` | `bills.write` | `debit_note,bill,amount` | `date`؛ نفس المورد والعملة وفترة مفتوحة | [مصدر](https://docs.wafeq.com/accounting/reference/bill_debit_notes_create) — مدعوم |
| مصروف مدفوع | CRUD `/expenses/` و`/expenses/{id}/` | `expenses.read/write` | `account,paid_through_account,amount,currency,date,description` | `contact,reference,external_id,tax_rate,tax_amount_type,branch,cost_center,attachments`؛ `status=DRAFT|POSTED` | [مصدر](https://docs.wafeq.com/accounting/reference/expenses_create) — مدعوم |
| ترحيل/إرجاع مصروف لمسودة | `POST /expenses/{id}/mark-as-posted/` و`/mark-as-draft/` | `expenses.write` | — | الانتقال يولّد/يزيل القيد حسب الحالة | [مصدر](https://docs.wafeq.com/accounting/reference/expenses_mark_as_posted_create) — مشروط بسياسة المراجعة |
| أمر شراء | CRUD `/purchase-orders/` و`/purchase-orders/{id}/` | `bills.read/write` | `currency,line_items` | `contact,purchase_order_date,purchase_order_number,reference,external_id,status,branch,tax_amount_type` | [مصدر](https://docs.wafeq.com/accounting/reference/purchase_orders_create) — مدعوم |
| تحويل أمر شراء لفاتورة مورد | `POST /purchase-orders/{id}/bill/` | `bills.write` | — | ينتج Bill مسودة ويحتفظ بأمر الشراء | [مصدر](https://docs.wafeq.com/accounting/reference/purchase_orders_bill_create) — مدعوم |
| فاتورة مورد | CRUD `/bills/` و`/bills/{id}/` | `bills.read/write` | `contact,currency,bill_date,bill_due_date,bill_number,line_items` | `status,order_number,reference,external_id,branch,debit_notes,attachments`؛ الاستجابة `amount,balance,journal` | [مصدر](https://docs.wafeq.com/accounting/reference/bills_create) — مدعوم |
| قيد يدوي | CRUD `/manual-journals/` و`/manual-journals/{id}/` | `journals.read/write` | `date`؛ عمليًا يلزم قيد متوازن ببنود | `reference,external_id,notes,tax_amount_type,line_items` | [مصدر](https://docs.wafeq.com/accounting/reference/manual_journals_create) — للتسويات الموجهة فقط |
| بند قيد يدوي | ضمن `line_items` وواجهات البنود | `journals.write` | `account,amount,amount_to_bcy,currency,description` | `contact,branch,cost_center,project,tax_rate,tax_amount` | [مصدر](https://docs.wafeq.com/accounting/reference/manual_journals_create) — مجموع العملة الأساسية يجب أن يتزن |
| حركة كشف بنكي | CRUD `/bank-accounts/{bank_account_id}/statement-transactions/` و`/{id}/` | `bank_accounts.read/write` | حسب المخطط: التاريخ والمبلغ والوصف/المراجع | `statement_balance,bank_reference,reference`؛ استيراد دفعة 1–500 متاح | [مصدر](https://docs.wafeq.com/accounting/import-and-account-for-bank-transactions) — لا يساوي دفعة |
| حركة دفتر بنكي | CRUD `/bank-accounts/{bank_account_id}/ledger-transactions/` و`/{id}/` | `bank_accounts.read/write` | `date,amount,account,description` بحسب دليل المثال | `reference,contact,tax_rate,project` | [المصدر نفسه](https://docs.wafeq.com/accounting/import-and-account-for-bank-transactions) — لا ينشأ تلقائيًا من تكرار الكشف |
| مطابقة كشف | `POST /bank-accounts/{bank_account_id}/statement-transactions/{id}/reconcile/` | `bank_accounts.write` | روابط قيد موجودة بمجموع يساوي الحركة | إعادة نفس المطابقة لا تنشئ أثرًا جديدًا | [مصدر](https://docs.wafeq.com/accounting/reference/bank_accounts_statement_transactions_reconcile_create) — يحتاج اختبار توافق قبل الاستخدام |
| ميزان المراجعة | `GET /reports/trial-balance/` | `reports` | لا شيء إلزامي في OpenAPI | `from_date,to_date,with_pnl_openings,include_zero_balances` ومرشحات الأبعاد | [مصدر](https://docs.wafeq.com/accounting/reference/reports_trial_balance_list) — قراءة فقط |
| الأرباح والخسائر | `GET /reports/profit-and-loss/` | `reports` | `date_after,date_before` | `currency,group_by,branch__in,contact__in,cost_center__in,project__in` | [مصدر](https://docs.wafeq.com/accounting/reference/reports_profit_and_loss_list) — قراءة فقط |
| الميزانية | `GET /reports/balance-sheet/` | `reports` | `date,period_count` | `currency,group_by,branch__in,contact__in,project__in` | [مصدر](https://docs.wafeq.com/accounting/reference/reports_balance_sheet_list) — قراءة فقط |
| التدفق النقدي | `GET /reports/cash-flow/` | `reports` | `date_after,date_before` | `currency,group_by,branch__in,contact__in,project__in` | [مصدر](https://docs.wafeq.com/accounting/reference/reports_cash_flow_list) — قراءة فقط |
| الملفات والمرفقات | `/files/`، `/files/{id}/`، `/files/{id}/download/` | `expenses.read` بحسب جدول الأحداث والمرجع | ملف multipart أو raw | حد 25MB؛ رابط موقع خمس دقائق؛ يمكن ربط IDs بالمستندات | [مصدر](https://docs.wafeq.com/accounting/work-with-files-and-attachments) — مدعوم بعد ضوابط الخصوصية |
| نقاط Webhook | `/webhook-endpoints/`، `/topics/`，`/{id}/deliveries/`، `/test/`，`/reveal-secret/`，`/rotate-secret/` | Full Access للمفتاح الخاص؛ أو OAuth App | `url,topics` | `is_enabled,signing_secret` يظهر كاملًا عند الإنشاء/الكشف فقط | [مصدر](https://docs.wafeq.com/accounting/reference/webhook_endpoints_create) — مدعوم |
| إرسال فاتورة للضريبة | `POST /invoices/{id}/tax-authority/report/` | `invoices.write` | لا Body إلزامي | `PENDING` يعني قبول الإرسال لا النتيجة النهائية؛ `409 report_in_progress` | [مصدر](https://docs.wafeq.com/accounting/reference/invoices_tax_authority_report_create) — مدعوم حسب المنشأة والتفعيل |
| إرسال مبسطة/إشعار دائن | `POST /simplified-invoices/{id}/tax-authority/report/` و`/credit-notes/{id}/tax-authority/report/` | `invoices.write` | لا Body إلزامي | إعادة القراءة لمعرفة النتيجة؛ لا إعادة عمياء عند 409 | [مبسطة](https://docs.wafeq.com/accounting/reference/simplified_invoices_tax_authority_report_create)، [دائن](https://docs.wafeq.com/accounting/reference/credit_notes_tax_authority_report_create) — مدعوم |

### 3.3 نماذج طلب واستجابة موثقة الشكل

الأمثلة التالية توضيحية بمعرفات نائبة، وليست بيانات حقيقية أو طلبات أُرسلت.

**فاتورة طالب — طلب مختصر:**

```json
{
  "contact": "<CUSTOMER_CONTACT_ID>",
  "currency": "SAR",
  "invoice_date": "2026-12-13",
  "invoice_due_date": "2027-01-12",
  "invoice_number": "<ASSIGNED_NUMBER>",
  "reference": "<RIKAZ_OBLIGATION_ID>",
  "external_id": "sf_obligation:<uuid>",
  "status": "FINALIZED",
  "tax_amount_type": "TAX_EXCLUSIVE",
  "branch": "<MAPPED_BRANCH_ID>",
  "line_items": [{
    "description": "رسوم دراسية — الفصل الأول",
    "item": "<TUITION_ITEM_ID>",
    "account": "<REVENUE_ACCOUNT_ID>",
    "quantity": 1,
    "unit_amount": 10000,
    "tax_rate": "<APPROVED_TAX_RATE_ID>",
    "cost_center": "<COST_CENTER_ID>"
  }]
}
```

**استجابة منطقية:** يعيد وافق `id` و`amount` و`tax_amount` و`balance` و`status` و`journal` والبنود. تُحفظ هذه القيم كما هي؛ لا يعيد ركاز حساب الضريبة أو الرصيد الرسمي بنفسه. [دورة الفاتورة](https://docs.wafeq.com/accounting/manage-the-invoice-lifecycle)

**تمييز مهم للمعرفات:** `paid_through_account` هو معرف حساب دفع محاسبي قابل للدفع، ولا يُفترض أنه معرف سجل `/bank-accounts/`. يمكن استكشاف الحسابات المناسبة عبر `GET /accounts/?is_payment_enabled=true` ثم اعتماد التعيين. [المصدر](https://docs.wafeq.com/accounting/authenticate-and-make-your-first-request)

**دفعة واحدة موزعة على فاتورتين:**

```json
{
  "amount": 400,
  "currency": "SAR",
  "date": "2026-12-13",
  "paid_through_account": "<CASH_OR_BANK_ACCOUNT_ID>",
  "contact": "<CUSTOMER_CONTACT_ID>",
  "external_id": "sf_collection:<uuid>",
  "reference": "<RIKAZ_RECEIPT_NUMBER>",
  "invoice_payments": [
    { "invoice": "<INVOICE_A>", "amount": 250, "amount_to_pcy": 250 },
    { "invoice": "<INVOICE_B>", "amount": 150, "amount_to_pcy": 150 }
  ]
}
```

**إشعار دائن ثم تخصيصه:** `POST /credit-notes/` بنفس بنية مستند البيع، ثم `POST /invoice-credit-notes/` بجسم `{ "credit_note": "...", "invoice": "...", "amount": 100, "date": "2026-12-13" }`. الاستجابة تعيد معرف التخصيص و`journal`. [المصدر](https://docs.wafeq.com/accounting/reference/invoice_credit_notes_create)

**مصروف مدفوع:** الحقول الأساسية `account,paid_through_account,amount,currency,date,description` مع `external_id` و`reference` و`attachments` اختياريًا. تعيد الواجهة `status=DRAFT|POSTED` و`journal`. [المصدر](https://docs.wafeq.com/accounting/record-expenses-and-receipts)

**قيد افتتاحي/تسوية:** `POST /manual-journals/` مع `date,external_id,reference,line_items[]`؛ كل بند `account,amount,amount_to_bcy,currency,description`، ومجموع `amount_to_bcy` يجب أن يتزن. يُستخدم فقط بتوجيه محاسبي، لا بديلًا تلقائيًا عن فاتورة أو دفعة. [المصدر](https://docs.wafeq.com/accounting/post-journals-and-read-financial-reports)

**Webhook:** الطلب الوارد يتضمن `id,api_version,event_type,created_at,organization_id,payload,previous_attributes?` وقد يتضمن `truncated=true`. يعاد `2xx` خلال 30 ثانية بعد التحقق والتخزين، ثم تتم المعالجة لاحقًا. [المصدر](https://docs.wafeq.com/accounting/webhooks)

### 3.4 الأخطاء والقيود وإعادة المحاولة

| الحالة | المعنى الموثق | المعالجة المطلوبة |
|---|---|---|
| 400 | تحقق من الحقل/العلاقة/الضريبة أو UUID غير صالح | لا إعادة تلقائية؛ تصحيح التعيين أو الحمولة |
| 401 | مفتاح/رمز مفقود أو غير صالح | إيقاف المسار وإصلاح الاعتماد؛ لا حلقة محاولات |
| 403 | نطاق أو صلاحية أو خاصية غير متاحة | فرق بين نقص Scope وصلاحية المنشأة؛ إعادة consent إن لزم |
| 404 | السجل غير موجود في هذه المنشأة | فحص الربط والمنشأة؛ لا إنشاء بديل تلقائي |
| 409 `payment_changed` | دفعة تغيرت أثناء التعديل المتزامن | إعادة قراءة الدفعة ثم اتخاذ قرار |
| 409 `report_in_progress` | إرسال ضريبي متزامن/قيد التنفيذ | إعادة قراءة المستند؛ لا تكرار مباشر |
| 429 | تجاوز الحد | الانتظار وفق `Retry-After` مع نفس مفتاح العملية |
| 5xx/Timeout | فشل مؤقت أو نتيجة غير مؤكدة | قراءة النتيجة بـ`external_id` أولًا ثم إعادة آمنة بنفس المفتاح |
| ضريبة | `sales_line_tax_rate_type`, `vat_trn_required` | لا استنتاج معدل عام؛ ربط Tax Rate ID معتمد لكل منشأة |
| تزامن تحديث المستند | بعض الحقول القائمة تستبدل المجموعة كاملة، مثل `credit_notes` و`prepayments` | لا إرسال الحقل إلا بنية استبدال كاملة؛ استخدام واجهة التخصيص المفردة عند الحاجة |

### 3.5 البيئة التجريبية والفوترة الإلكترونية السعودية

- يوفر Developer Portal لتطبيق OAuth تبويب **Testing** لإنشاء منشأة Demo ببيانات تمثيلية ورموز وصول وتحديث تظهر مرة واحدة. هذه هي البيئة الموثقة للاختبار قبل ربط عميل حقيقي.
- لا يوجد في صفحات Accounting الم reviewed مسار `sandbox.api...` موثق؛ لا يجوز اختراعه. الاختبار يكون بمنشأة Demo/اختبار منفصلة ومفاتيح منفصلة.
- فاتورة `POST /v1/invoices/` أو `/simplified-invoices/` تنشئ سجلًا محاسبيًا. مسار `/v1/zatca/...` المستقل لا ينشئ فاتورة داخل تطبيق وافق ولا قيدًا محاسبيًا؛ لذلك لا يستخدم مع المعمارية المعتمدة هنا إلا إذا تغير المرجع المحاسبي مستقبلًا بقرار مستقل.
- `PENDING` بعد طلب الإرسال الضريبي يعني أن الحكم النهائي لم يصل، والفاتورة الصادرة تصبح غير قابلة للتعديل. تُقرأ النتيجة النهائية من المستند، ولا تُستنتج من HTTP 200 وحده.

## 4. التصميم المعماري المقترح

### 4.1 حدود المسؤولية

```text
واجهة ركاز الحالية
  └─ التكاملات ← الخدمات المتصلة ← وافق
       ├─ إعداد الاتصال والمنشأة (مدير النظام)
       ├─ التعيينات المحاسبية (مدير النظام/تفويض محدد)
       └─ المزامنة والمطابقة والسجل (المحاسب المفوض)

مصادر أحداث ركاز الحالية: sf_* / pc_* / bank approval
       └─ Transactional Outbox داخلي + هوية مصدر + Revision + Request hash
            └─ Wafeq Connector (خادم فقط)
                 ├─ API Key أو OAuth
                 ├─ منع التكرار والتحقق بعد انقطاع الاتصال
                 ├─ Rate limiting وRetry
                 └─ حفظ Wafeq ID + الحالة الرسمية

Wafeq Webhooks + incremental pull
       └─ تحقق وتخزين وإلغاء تكرار
            └─ صور مرجعية/فروقات مطابقة فقط
                 └─ لا تعديل لأرصدة الطلاب ولا تنفيذ sf_collect/sf_reverse
```

### 4.2 تعدد المجموعات والمدارس والمنشآت

- كل اتصال يحمل `rikaz_org_id` و`wafeq_organization_id` وطريقة المصادقة والبيئة والحالة والنطاقات، ولا يحمل سرًا في الرد للمتصفح.
- لا يجوز ربط منشأة وافق واحدة بأكثر من مجموعة ركاز؛ هذا يمنع خلط البيانات حتى لو أعيد استخدام نفس الرمز خطأً.
- يسمح بعدة منشآت وافق داخل مجموعة ركاز عند اختلاف الأشخاص الاعتباريين، لكن **لكل مدرسة منشأة محاسبية فعالة واحدة في الفترة نفسها** كوضع افتراضي آمن.
- لكل مدرسة تعيين `branch` اختياري و`cost_center` اختياري ودليل حسابات وخدمات وضرائب وطرق دفع، مع تاريخ سريان وإصدار.
- لا تُستخدم أسماء المدارس أو المنشآت للمطابقة؛ تُخزن معرفات وافق المعادة وتُتحقق من انتمائها للمنشأة.
- لا تُرحل عملية إذا كانت المدرسة أو السنة أو العملة أو التعيينات خارج نطاق الاتصال الفعال؛ تتوقف «محجوبة» مع سبب قابل للمراجعة.

### 4.3 كيانات الموصل الجديدة — تصميم فقط

هذه ليست جداول أُنشئت، وهي ليست دفترًا ماليًا:

1. **Connections:** هوية المنشأة، البيئة، النوع، الحالة، النطاقات، آخر تحقق/تجديد، إصدار الإعداد.
2. **Credential references:** مرجع سر في مخزن الأسرار فقط؛ لا API key أو token في الجداول العامة أو السجلات.
3. **Entity mappings:** `source_type/source_id ↔ wafeq_resource/wafeq_id` ضمن المنشأة، مع `external_id`.
4. **School/account mappings:** المدرسة والفرع ومركز التكلفة والحسابات والخدمات والضرائب وطرق الدفع والسريان.
5. **Outbound operations:** نوع المصدر ومعرفه ونسخته وعمليته وRequest hash وIdempotency key والحالة والمحاولات و`next_retry_at` والنتيجة.
6. **Inbound events:** Event ID والمنشأة والنوع والتوقيت وRaw hash وحالة المعالجة؛ لا حاجة لاحتفاظ دائم بالحمولة الحساسة كاملة.
7. **Sync checkpoints:** لكل منشأة ومورد High-water mark وسياسة overlap وحالة الصفحات.
8. **Reconciliation findings:** فرق مفقود/مبلغ/حالة/عملة/رابط؛ لا يغير السجل الأصلي.
9. **Audit:** من غيّر إعدادًا أو أعاد عملية أو عالج فرقًا، مع السبب وقبل/بعد غير السريين.

تبقى `fin_student_accounts` و`fin_student_payments` أماكن صور وافق المؤكدة المرتبطة بالطلاب عند استخدامها، لكنها لا تدخل في `_sf_balance`. أما حالة الموصل والطابور فليست أرصدة ولا مستندات محاسبية.

### 4.4 دورة العملية الصادرة

1. تكمل RPC ركاز الحالية معاملتها أولًا وتكتب الحدث وOutbox في المعاملة نفسها؛ لا يتصل مسار المستخدم بوافق.
2. ينشئ الموصل عملية فريدة على `(connection, source_type, source_id, source_revision, operation)` ويحفظ Canonical request hash.
3. يتحقق من المنشأة والمدرسة والسنة والتعيينات والعملة والحالة قبل أي طلب خارجي.
4. يحفظ UUID لـ`X-Wafeq-Idempotency-Key` قبل الإرسال ويعيد استخدامه للعملية نفسها فقط.
5. يرسل الطلب من الخادم مع `X-Wafeq-Organization` و`external_id` المستقر.
6. عند النجاح يحفظ `wafeq_id` والاستجابة غير الحساسة ويحدّث الصورة المرجعية، ثم يعيد قراءة المستند عند الحاجة.
7. عند Timeout/5xx تكون النتيجة `unknown` أولًا: بحث `GET ...?external_id=...` داخل المنشأة نفسها؛ إن وجد السجل يُربط ولا يُعاد إنشاؤه.
8. إن لم توجد نتيجة مؤكدة، يعاد الطلب بنفس المفتاح ضمن حدود المحاولة. بعد ساعة لا يُعامل مفتاح وافق كضمان دائم؛ يستمر القيد الداخلي والبحث والمراجعة.
9. 400/401/403/404 تنتقل إلى فشل يحتاج تدخلًا؛ 429 ينتظر `Retry-After`؛ 5xx يستخدم backoff وجitter وسقف محاولات.
10. لا يؤدي توقف وافق إلى إيقاف التحصيل أو التشغيل المحلي المصرح به؛ تتراكم العمليات مع إظهار «غير مرحّل» بدل ادعاء التأكيد المحاسبي.

### 4.5 دورة الأحداث الواردة والمزامنة

- نقطة استقبال عامة HTTPS تتحقق من `webhook-id`, `webhook-timestamp`, `webhook-signature` على **Raw body**، بمهلة خمس دقائق ومقارنة ثابتة الزمن.
- تُرفض المنشأة غير المربوطة والتوقيع القديم والحدث المكرر. يُحفظ Event ID أولًا ثم يُعاد `204` سريعًا.
- لا يُفترض ترتيب الوصول؛ يقارن `created_at` أو يعاد جلب المورد. إذا `truncated=true` يُجلب السجل بمعرفه.
- تحديثات البنود والتخصيصات تصل كحدث للمستند الأب، لا كأحداث مستقلة.
- لا تغير أحداث وافق المستحقات أو التحصيلات أو الأرصدة التشغيلية. دورها تحديث الصورة الرسمية وكشف الفروقات وطلب مراجعة بشرية.
- مزامنة `modified_ts_after/before` دورية لكل مورد مع `next` حتى `null`، وOverlap صغير وDedupe بمعرف وافق؛ لا يتقدم Checkpoint إلا بعد نجاح كل الصفحات.

## 5. خريطة العمليات المالية

### 5.1 قواعد عامة ملزمة

- `sf_obligations` هو مصدر المستحق التشغيلي؛ مستند وافق هو مصدر الأثر المحاسبي.
- `sf_collection` هو مصدر عملية التحصيل؛ `sf_receipt` سند داخلي مرتبط بها وليس عملية تحصيل ثانية ولا فاتورة ضريبية تلقائية.
- كل انتقال إلى وافق ناتج عن حدث مصدر واحد فقط، ولا يُنشأ حدث مستقل للسند لنفس الدفعة.
- الترحيل بين الأعوام لا يغير `external_id` للفاتورة الأصلية ولا ينشئ دينًا جديدًا.
- الوثائق الصادرة لا تُحذف لتصحيح التاريخ؛ تُستخدم الإشعارات والتخصيصات والاستردادات ودورة الاعتماد الرسمية.

### 5.2 الخريطة التفصيلية

| عملية ركاز | نقطة الحدث/المصدر | مقابلها في وافق | قواعد منع الخطأ والتكرار |
|---|---|---|---|
| إنشاء/ربط ولي أمر | Guardian موثق + قرار هوية العميل | Contact `is_customer=true` | Mapping دائم لكل هوية موثقة؛ لا مطابقة بالاسم/الجوال وحدهما |
| إنشاء طالب كطرف محاسبي | قرار الإدارة إذا كان الطالب هو العميل | Contact آخر أو Custom field داخل فاتورة ولي الأمر | لا إنشاء Contact مزدوج تلقائي للطالب وولي أمره دون قرار |
| رسوم دراسية | `sf_obligations kind=tuition` + لقطة السعر والخصومات | Invoice ببند Tuition Item وحساب إيراد وضريبة معتمدة | `external_id=sf_obligation:{id}`؛ لا إعادة تسعير للمستندات التاريخية |
| نقل مدرسي | `sf_obligations kind=transport` | Invoice ببند Transport Item | فاتورة مستقلة للمستحق تسمح بضريبة وحساب مختلفين |
| خصم إخوة/خاص | `sf_applied` واللقطة داخل المستحق | `discount_amount` وحساب/ضريبة خصم عند توافق المعالجة؛ وإلا سياسة بنود يعتمدها المحاسب | المجموع الأصلي−الصافي يطابق لقطة الخصومات؛ لا نسبة خصم عامة |
| إعفاء | مبلغ صافي صفري وحالة exempt | قرار: مستند صفري/عدم إصدار/إشعار حسب السياسة الضريبية | «صفر معتمد» لا يساوي غياب الإعداد؛ لا فاتورة تلقائية دون قرار |
| فاتورة | المستحق المؤهل بعد اكتمال التعيينات | Invoice عادي أو Simplified حسب B2B/B2C | مسودة أولًا في الاختبار؛ FINALIZED لا يعني قبول ZATCA |
| سداد نقدي | `sf_collect method=cash` مكتمل | Payment مع `paid_through_account` نقدي و`invoice_payments` | Payment واحد لكل `sf_collection`، لا Payment للسند |
| سداد شبكة | `sf_collect method=pos` بعد اكتماله | Payment على حساب الشبكة/المقاصة المعين | المرجع البنكي/الشبكة مجمد؛ لا اعتماد على مجرد اختيار الطريقة |
| سداد إلكتروني | تأكيد الخادم لبوابة الدفع ثم `sf_collect` | Payment بعد التأكيد الفعلي | فتح رابط الدفع أو العودة منه لا يولد حدثًا |
| حوالة بنكية | `sf_transfer_decide approved` أو مسار اعتماد المطابقة | Payment بعد الاعتماد فقط | لا ترحيل عند `sf_transfer_submit` أو مجرد كشف الحساب |
| جزئي/كامل | `sf_allocations` | `invoice_payments[]` بنفس المبالغ | مجموع التخصيصات = amount؛ إعادة قراءة balance من وافق |
| عدة مستحقات | تحصيل واحد لعدة `sf_obligations` | Payment واحد بعدة تخصيصات | نفس العميل والعملة والمنشأة؛ رفض خلط المدارس كما يفعل ركاز |
| عدة طلاب | تحصيل مستقل لكل طالب، أو مجموعة بنكية تنتج تحصيلات منفصلة | Payments منفصلة مرتبطة بالتحصيلات | لا اختراع Payment مجمع لا يطابق السجلات الأصلية |
| سند قبض | `sf_receipts` | Reference/PDF مرفق عند الحاجة | لا فاتورة ولا دفعة ثانية؛ السند الداخلي `official=false` |
| إلغاء سداد غير مؤكد محاسبيًا | `sf_reverse`/رفع نتيجة مؤكدة | إجراء يناسب حالة المستند بعد قراءة وافق | لا Delete تلقائي؛ لا عكس مرتين |
| إلغاء سداد مؤكد | طلب تسوية معتمد | إشعار دائن/استرداد/عكس وفق الحالة ثم تحديث ركاز بعد التحقق | واجهة `sf_reverse` الحالية تمنع العكس بعد `accounting_confirmed` وتبقى كذلك حتى دورة معتمدة |
| استرداد رصيد دائن | `sf_credit_refund` | Payment مرتبط بـ`credit_note_payments` عندما يوجد إشعار دائن | مبلغ موجب ونفس العملة؛ لا Payment سالب |
| استخدام رصيد دائن | `sf_credit_use` | Apply credit note عبر `/invoice-credit-notes/` | لا يحسب نقدًا جديدًا ولا Payment جديدًا |
| دفعة مقدمة | قرار محاسبي وتوفر الخاصية | Invoice `type=PREPAYMENT` ثم Payment ثم `prepayments` في النهائية | يجب تفعيل الخاصية والسداد الكامل والإبلاغ الضريبي عند الاقتضاء |
| رصيد سابق/افتتاحي | Migration batch معتمد أو `sf_carries` | ربط مستند أصلي قائم، أو إدخال افتتاحي محاسبي موجه مرة واحدة | Preview + إجمالي قبل/بعد + Unique batch؛ لا Carry كدين جديد |
| انسحاب طالب | `student_withdraw` لا يمحو المستحقات | لا حذف؛ Credit/Settlement عند وجود قرار مالي | الانسحاب الأكاديمي ليس إشعارًا دائنًا تلقائيًا |
| ترقية بين الأعوام | Promotion و`sf_carries` | إبقاء الفاتورة الأصلية وربطها بالسنة المصدر | منع Unique `(obligation_id,to_key)` من تكرار الترحيل محليًا وخارجيًا |
| مورد | `pc_suppliers` | Contact `is_supplier=true` | Mapping بالهوية الضريبية/المعرف لا بالاسم وحده |
| طلب شراء معتمد | طلب شراء/احتياج معتمد وليس مجرد مسودة | Purchase order اختياري ثم Bill عند قبول فاتورة المورد | لا Bill لمجرد طلب احتياج؛ لا Expense وBill للعملية نفسها |
| فاتورة مورد آجلة | `pc_expenses` بعد الحالة النهائية المناسبة | Bill + بنود وحساب وضريبة | الاعتماد ليس دفعًا؛ Balance من وافق |
| مصروف فوري من عهدة/مال خاص | مصروف معتمد مدفوع فعلًا | Expense مع حساب المصروف وحساب الدفع | لا Expense قبل الاعتماد ولا تكرار عند تسوية العهدة |
| أمر صرف مورد | `pc_disb_pay` بعد الاعتماد والتعميد وتنفيذ الدفع | Payment مرتبط بـ`bill_payments` | `pc_disb_finalize/commission` ليسا دفعًا بذاتهما؛ يلزم أولًا فرض شرط التعميد الموضح في الفجوات |
| صرف عهدة/تغذيتها | `pc_disburse/pc_topup_disburse` | حركة بنك/قيد تقدم عهدة حسب قرار المحاسب | ليست مصروفًا؛ لا VAT تلقائي |
| إرجاع عهدة/استرداد شراء | `pc_return_cash/pc_refund_decide` | حركة عكسية أو Debit note/payment بحسب الأصل | لا تعديل مستند الشراء الأصلي ولا ازدواج استرداد وتسوية |
| تقارير محاسبية | قراءة فقط بعد المزامنة | Trial balance/P&L/Balance sheet/Cash flow | حفظ مرشحات التقرير والعملة والفترة؛ لا إعادة حساب النتائج في ركاز |

## 6. تصميم واجهة إدارة وافق

تفتح البطاقة من **الخدمات المتصلة** وتستخدم `Card`, `Badge`, `Table`, `Dialog`, `EmptyState`, `ErrorState`, `LoadingState`, و`PageSections` الحالية. لا تُضاف صفحة رئيسية مكررة ولا قوائم مالية جديدة.

| القسم الداخلي | المحتوى والإجراءات | إعادة الاستخدام |
|---|---|---|
| نظرة عامة | المنشأة والبيئة وحالة الاتصال وآخر تحقق ونجاح/معلق/فشل/غير معروف وآخر Checkpoint | نمط `OverviewTab` والبطاقات والحالات |
| إعدادات الاتصال | API Key أو OAuth، المنشأة، النطاقات، اختبار القراءة، إعادة الربط/التدوير/التعطيل | `ServiceCard`, `SecretDialog` مع إدخال خادم لا إعادة عرض السر |
| ربط المنشآت والمدارس | مجموعة ركاز ↔ منشأة وافق، مدرسة ↔ Branch، السريان والتعارض | اختيارات نطاق المدارس الحالية |
| الحسابات ومراكز التكلفة | قراءة الحسابات، تعيين الإيراد/المصروف/النقدية/البنك/التقدم/الخصم، مركز التكلفة | جداول وسجلات الموارد |
| العملاء والخدمات والرسوم | Guardian/Student ↔ Contact؛ Tuition/Transport ↔ Item؛ حالة الربط والمفقود | `ResourceTree` كنمط اختيار لا كمصدر بيانات وافق |
| طرق السداد والضرائب | cash/pos/electronic/bank ↔ `paid_through_account`، Tax Rate IDs وسياسة inclusive/exclusive | مكونات النماذج الحالية؛ لا معدل ثابت |
| قواعد الترحيل | Auto/Manual، Draft/Finalized، توقيت كل حدث، الإرسال الضريبي، حدود الدفعات | إعدادات واضحة بإصدار وتاريخ سريان |
| المزامنة والمطابقة | تشغيل Pull، checkpoints، فروقات الأرصدة والمستندات، ربط يدوي بعد إثبات | نمط مراجعة المطابقة البنكية دون مشاركة سلطتها |
| العمليات | ناجح/معلق/فشل/مجهول/محجوب، السبب، عدد المحاولات، `Retry-After`، إعادة آمنة | `LogsTab` وسجل التسليمات |
| سجل التدقيق | إعداد/تعيين/إعادة/ربط/حل فرق؛ قبل/بعد والمستخدم والسبب | `access_audit`/سجلات المفاتيح والمالية كنمط |

قواعد العرض: لا تظهر الأسرار ولا كامل access/refresh tokens ولا Webhook secret؛ تظهر بصمة/آخر أحرف فقط. لا يظهر زر «إرسال ضريبي» إلا إذا كانت المنشأة والمستند والحالة تدعمه، ويكون الإجراء بتأكيد صريح وسجل مستقل.

## 7. الأمان والموثوقية

### 7.1 الأسرار والعزل والصلاحيات

- حفظ API Key وOAuth client secret وaccess/refresh tokens وWebhook secrets في Secret manager خادم مشفر، بمراجع فقط في بيانات الاتصال.
- منع القيم من المتصفح وmobile وPostman/OpenAPI وanalytics وsupport وconsole وerror tracking. تسجل فقط المنشأة والمعرف المصدر وHTTP status والمدة ومعرف الطلب وIdempotency key.
- RLS وSecurity Definer RPCs: المتصفح لا يقرأ أسرارًا ولا يكتب Outbox مباشرة. عامل الموصل service-only ومقيد بالبيئة والمنشأة.
- مدير النظام: الاتصال والتعيينات والتفعيل والتعطيل والتدوير. المحاسب المفوض: العرض والمزامنة والمطابقة وإعادة المحاولة المسموحة فقط؛ لا يكتسب إعداد الضرائب أو الحسابات تلقائيًا.
- كل إعادة محاولة يدوية تعيد فحص الصلاحية الحالية وإصدار الإعداد، ولا تكفي صلاحية قديمة محفوظة في الطابور.
- فصل Demo/Test/Live في القاعدة والمفاتيح والمنشآت والعامل؛ لا تشغيل Live افتراضيًا.

### 7.2 البيانات الشخصية والمرفقات

- الحد الأدنى: الاسم ومعرف الاتصال وبيانات الفاتورة اللازمة قانونيًا. لا تُرسل السجل الأكاديمي أو الحضور أو ملاحظات داخلية أو أرقام وثائق غير مطلوبة.
- لا تعتمد الهوية على اسم متشابه أو هاتف وحده؛ الروابط الأسرية الموثقة هي المصدر.
- رفع المرفقات اختياري حسب الحاجة والسياسة. ملفات ركاز الخاصة لا تصبح عامة؛ تُرسل نسخة مقصودة إلى Files وافق عبر الخادم، بحد 25MB ونوع ومحتوى متحقق منهما، ويحتفظ ركاز بمصدره الأصلي.
- لا تُرسل مرفقات إثبات التحويل تلقائيًا إذا تضمنت بيانات زائدة؛ تحتاج سياسة موافقة وغرضًا واضحًا.

### 7.3 منع التكرار الدائم والتزامن

- قيد داخلي دائم على هوية المصدر والنسخة والعملية والمنشأة؛ وقيد Mapping فريد على `(connection,source_type,source_id,wafeq_resource)` وعلى `wafeq_id` داخل المنشأة والمورد.
- `external_id` مستقر وطوله ≤255 حيثما يدعمه المورد، لكنه **لا يُفترض قيد uniqueness عامًا** في وافق لكل الموارد؛ القيد الداخلي هو الضمان الدائم، و`external_id` للبحث والمطابقة.
- نفس مفتاح idempotency + نفس Body فقط؛ تغيّر Body مع نفس المفتاح يُرفض داخليًا ويحتاج نسخة/عملية جديدة.
- Claim بقفل/Lease وفencing token يمنع عاملين من إرسال العملية نفسها. إعادة القراءة والتحقق من Revision قبل Commit.
- انقطاع الاتصال = `unknown` لا «فشل مؤكد». بحث `external_id` ثم GET بالمعرف قبل أي POST جديد.
- لا يُنشأ مستند تعويضي تلقائيًا لمجرد اختلاف؛ يظهر فرق مطابقة للمراجعة.

### 7.4 النسخ الاحتياطي والاستعادة والأداء

- قبل أي Migration لاحقة: نسخة قابلة للاستعادة تشمل Connections غير السرية والتعيينات والعمليات والأحداث والـCheckpoints، مع أسرارها في النظام المخصص وسياسة استعادتها.
- اختبار الاستعادة يثبت عدم تكرار عملية قديمة: تعود الحالة والمفتاح وWafeq ID وRequest hash معًا.
- لا يتصل Webhook أو عامل الإرسال بمعاملة المستخدم الحالية. دفعات صغيرة، احترام 60/دقيقة، وقراءات مرقمة، ولا scans غير محدودة على الجداول المالية.
- قياس أثر على `sf_collect`, `sf_get`, المصروفات والمطابقة قبل التفعيل؛ التوقف عند تدهور ملموس. عند توقف وافق تتوقف المعالجة الخارجية فقط ويستمر ركاز.

## 8. قرارات مالك النظام والإدارة المالية المطلوبة

هذه قرارات لا يجوز للتنفيذ افتراضها:

| # | القرار المطلوب | التوصية الفنية غير الملزمة |
|---|---|---|
| D01 | المنشأة القانونية لكل مجموعة/مدرسة وعدد منشآت وافق | منشأة وافق لكل شخص اعتباري، ومدرسة ↔ Branch/مركز تكلفة |
| D02 | هل العميل المحاسبي ولي الأمر أم الطالب؟ | ولي الأمر كعميل، والطالب معرفًا إلزاميًا في مرجع/حقل مخصص |
| D03 | هل المبيعات B2B أم B2C أم كلاهما؟ ومن يتحمل إصدار الفاتورة؟ | Invoice عادي للمنشآت، Simplified للأفراد عند انطباق الشروط |
| D04 | الحسابات: إيراد دراسة/نقل، ذمة، نقدية، شبكة، بنك، خصومات، عهد، مصروفات | ربط صريح لكل منشأة دون أكواد ثابتة |
| D05 | معدل ونوع الضريبة لكل خدمة/خصم وشمول السعر بالضريبة | Tax Rate IDs من المنشأة، لا 15% افتراضيًا |
| D06 | متى تكون الفاتورة Draft/FINALIZED ومتى تُرسل للضريبة؟ | Draft في الاختبار؛ اعتماد بشري للإرسال الضريبي أولًا |
| D07 | معالجة الإعفاء والمبلغ الصفري | سياسة موثقة لكل نوع؛ لا فاتورة تلقائية |
| D08 | معالجة الخصومات المتعددة والضرائب المختلفة | فاتورة لكل مستحق/معالجة ضريبية متجانسة؛ لا ضغط خصومات مختلفة بلا مراجعة |
| D09 | الأرصدة الافتتاحية الموجودة مسبقًا في وافق | ربط القائم أولًا؛ Migration للمفتوح فقط لا إعادة إدخال التاريخ كاملًا |
| D10 | سياسة الدفعات المقدمة والأرصدة الدائنة | Credit note/Prepayment بحسب أصل الرصيد والتفعيل الرسمي |
| D11 | دورة إلغاء السداد والاسترداد والمستندات الضريبية الصادرة | تسويات مستندية لا حذف، وموافقة محاسب قبل الأثر المحلي |
| D12 | حساب العهدة: Employee advance/Cash clearing/غيره | حساب واضح لكل نوع عهدة؛ الصرف ليس مصروفًا |
| D13 | أي مشتريات تكون Bill وما يكون Expense وما يبدأ Purchase order | حسب التوقيت والمستند وحالة الدفع، لا ازدواج |
| D14 | هل يرسل وافق الفاتورة بالبريد أم يكتفي ركاز بالسند الداخلي؟ | تعطيل الإرسال التلقائي مبدئيًا؛ لا تكرار مراسلات |
| D15 | مستوى البيانات والمرفقات المسموح إرسالها | الحد الأدنى والموافقة الصريحة للمرفقات الحساسة |
| D16 | هل الترحيل تلقائي أم بمراجعة لكل دفعة/مورد؟ | تلقائي بعد الاعتماد المستقر؛ مراجعة للأخطاء والتسويات فقط |
| D17 | أسلوب ترقيم المستندات داخل وافق ومنع تعارض الأرقام | توقيع/ترقيم من وافق أو قواعد منشأة واضحة؛ لا أرقام مخترعة عند التكرار |
| D18 | الفترات المالية المغلقة وعلاقتها بالأعوام الدراسية المغلقة | لا كتابة في فترة مغلقة؛ السنة الدراسية ليست دليلًا على فتح المالية |
| D19 | من يملك `approve` لاعتماد الحوالة اليدوية فعليًا؟ | صلاحية مستقلة مختبرة لمحاسب مفوض، أو قصرها عمدًا على المالك |
| D20 | هل `pc_disb_commission` إلزامي قبل `pc_disb_pay`؟ | فرض الشرط خادميًا إذا كان التعميد إلزاميًا، ثم ترحيل الدفع فقط |
| D21 | متى يُعترف بالإيراد، وهل الانسحاب/بدء النقل يستلزمان تجزئة؟ | سياسة مكتوبة لكل خدمة؛ لا استنتاج تجزئة من تاريخ الاشتراك |
| D22 | كيف تعالج عمولات البنك والمبالغ غير الموزعة وفروق المطابقة؟ | حسابات مستقلة ومراجعة؛ لا توزيع قسري للفرق على الطالب |
| D23 | هل مشتريات الموظف `own_funds` التزام مستحق له أم مصروف مدفوع؟ | مستند/ذمة مناسبة حسب الواقع، لا افتراض خروجها من العهدة |

## 9. خطة التنفيذ المعتمدة — أربع مراحل فقط

> هذه خطة لاحقة، وليست إذنًا بالتنفيذ. لا تبدأ المرحلة 02 إلا بموافقة صريحة من مالك النظام على التقرير والقرارات اللازمة.

| المرحلة | المتطلبات | الاختبارات | معايير القبول | الأدلة |
|---|---|---|---|---|
| **01 — الدراسة والتحليل واعتماد المواصفات** | الوثائق الرسمية، الكود والبيانات الوصفية، خريطة العمليات، المعمارية والواجهة والأمان والقرارات | اتساق كل مطلب مع مصدر رسمي/كودي | تقرير واحد شامل، لا معلومة جوهرية مختلقة، القرارات المفتوحة ظاهرة | هذا التقرير وروابطه ومراجع `file:line` |
| **02 — تأسيس موصل وافق وإعدادات الربط** | Connections وأسرار الخادم، API Key/OAuth، Demo، المنشآت/المدارس، الحسابات/الخدمات/الضرائب، Webhooks، Outbox/idle worker | Demo فقط: API key + OAuth، نطاقات ناقصة، عزل منشأتين/مدرستين، تجديد/إلغاء OAuth، توقيع/إعادة/ترتيب Webhook، سحب الصلاحية | لا مستندات مالية فعلية؛ الاتصال والتعيينات والتنبيهات والتخزين الآمن تعمل؛ الإرسال المالي يبقى معطلًا | نتائج Demo، فحص عدم وجود أسرار في الردود والسجلات، Rollback، لقطات UI، fingerprints مالية قبل/بعد |
| **03 — التكامل المالي والمزامنة والمطابقة** | Contacts/Items/Invoices/Payments/Credit notes/Expenses/Bills/Journals حسب السياسات، Outbound worker، Pull checkpoints، Reconciliation UI | كامل سيناريوهات القسم 10 على بيانات اصطناعية: جزئي/كامل/عدة بنود وطلاب، Timeout بعد نجاح، 429/5xx/400/401/403/404/409، تزامن، انقطاع، ترقية، إلغاء، أرصدة، مشتريات | صفر مستند/دفعة مكررة؛ أرصدة ركاز لا تتغير من Webhooks؛ الحوالة بعد الاعتماد فقط؛ المطابقة تفسر الفروقات؛ استمرار ركاز عند توقف وافق | نتائج server/browser، أمثلة معرفات وطلبات منقحة، إثبات replay/concurrency، مقارنة التقارير والبصمات |
| **04 — الاختبارات الشاملة والتشغيل والاعتماد** | اختبار قبول نهائي، أداء وأمان واستعادة، مراقبة وتنبيهات، خطة تشغيل ورجوع، موافقة مستقلة لأي Live | حمل حدودي، انقطاع طويل واستعادة، نسخة احتياطية/استرجاع، أدوار وعزل، Desktop/Mobile، تصدير، dry-run ثم تجربة محدودة مصرح بها | كل معايير القبول ناجحة، لا فشل أمني/مالي مفتوح، موافقة مالك النظام والمالية على التشغيل الفعلي | حزمة قبول نهائية، نتائج الاستعادة والأداء، سجل الموافقات وخطة الرجوع؛ النشر قرار منفصل |

## 10. مصفوفة الاختبارات ومعايير القبول

| المجموعة | السيناريوهات الحرجة | النتيجة المطلوبة |
|---|---|---|
| المصادقة | API key خاص/مقيد، OAuth + PKCE + state، Refresh rotation، revoke، منشأة خاطئة | نجاح المسار المقصود فقط؛ لا تسريب رمز ولا خلط منشأة |
| الصلاحيات | مالك، محاسب مفوض، مستخدم آخر، سحب الصلاحية أثناء عملية | الخادم يرفض غير المصرح حتى مع رابط مباشر أو Replay |
| العزل | مجموعتان، منشأتان، مدرستان، معرف وافق مشابه | لا قراءة أو كتابة أو Webhook عبر الحدود |
| العملاء والخدمات | Contact/Item موجود/مفقود/من منشأة أخرى | Mapping صحيح أو توقف؛ لا إنشاء مزدوج |
| الفواتير | دراسة، نقل، خصم ثابت/نسبي/إخوة، إعفاء، ضريبة مختلفة | لقطة المبلغ والضريبة تطابق السياسة وWafeq response |
| التحصيل | نقدي/شبكة/إلكتروني/جزئي/كامل/متعدد الفواتير | Payment واحد لكل collection وتخصيص صحيح |
| الحوالة | إدخال، قبول، رفض، حركة مكررة، ربط سابق | لا ترحيل قبل القبول؛ لا Payment ثانٍ للسند أو المطابقة |
| التكرار | إعادة نفس الحدث، نفس مفتاح/body، نفس مفتاح/body مختلف، Restart بعد Commit | نتيجة واحدة؛ الاختلاف يُرفض؛ لا مستند ثانٍ |
| الاتصال غير المؤكد | Timeout قبل/بعد نجاح وافق، فقد الاستجابة، Retry بعد ساعة | البحث بـexternal_id ثم الربط أو إعادة آمنة؛ لا إنشاء أعمى |
| Rate limit | 429 مع Retry-After ودفعات كبيرة | احترام الانتظار وعدم تجاوز الحد وعدم فقدان العمليات |
| أخطاء وافق | 400/401/403/404/409/5xx | السياسة المحددة لكل حالة؛ لا حلقة تلقائية على الخطأ الدائم |
| Webhooks | توقيع صحيح/خاطئ/قديم، Duplicate، Out of order، truncated، حذف | 2xx بعد التخزين فقط؛ معالجة idempotent وقراءة عند الحاجة |
| Pull sync | صفحات متعددة، تعديل أثناء السحب، فشل صفحة، overlap | لا Checkpoint متقدم جزئيًا ولا سجل مفقود |
| الترقية والأرصدة | Carry مرتين، انسحاب، سنة مغلقة، Credit use/refund | لا دين/دفعة نقدية جديدة؛ الإشعار والتخصيص الصحيحان فقط |
| المشتريات والعهد | طلب/فاتورة/دفع/مصروف/عهدة/تغذية/إرجاع | لا Expense للعهدة ولا Bill+Expense للعملية نفسها ولا VAT مختلق |
| الإلغاء والاسترداد | قبل/بعد التأكيد المحاسبي والضريبي | لا Delete للتاريخ؛ مستند تسوية معتمد وترتيب أثر صحيح |
| استمرار ركاز | وافق متوقف/بطيء | العمليات المحلية المصرح بها مستمرة والحالة «غير مرحّل» صادقة |
| الواجهة | مالك/محاسب، سطح مكتب/جوال، Empty/Error/Retry، عدم عرض الأسرار | لا تسريب أو تجاوز أفقي أو أزرار تدّعي نجاحًا غير مثبت |
| الاستعادة | استعادة Connections/Operations/Mappings/Checkpoints | لا Replay قديم ولا فقدان مرجع أو مفتاح عملية |
| الأداء | تشغيل مالي أساسي قبل/أثناء/بعد المزامنة | لا تدهور يتجاوز الحد الذي تعتمده الإدارة؛ الطابور لا يحجب المستخدم |

## 11. المخاطر والفجوات والمعلومات غير المتحقق منها

| البند | الحالة | الأثر والتصرف |
|---|---|---|
| دلالات DELETE للمستندات posted/paid | وجود DELETE موثق، لكن صفحاته المختصرة لا تثبت سياسة عامة لكل حالة | لا يستخدم افتراضيًا؛ اختبار Demo وسياسة إلغاء رسمية قبل أي اعتماد |
| uniqueness العام لـ`external_id` | موثق كمعرف خارجي ومرشح بحث، وليس ضمانًا عامًا لكل الموارد | قيد ركاز الدائم + Mapping + البحث؛ لا الاعتماد عليه وحده |
| توفر إرسال ZATCA لكل خطة/منشأة | الواجهة موثقة، لكن التفعيل والميزات قد تختلف | فحص Demo والمنشأة و403؛ لا وعد بتفعيل ضريبي تلقائي |
| عنوان Sandbox منفصل للمحاسبة | غير موثق في الصفحات التي رُوجعت | استخدام Demo الرسمي وبيئات/منشآت منفصلة |
| استجابة OAuth Refresh بين مرجع قديم ودليل حديث | يوجد اختلاف في الأمثلة | اتباع التدوير الموثق حديثًا واختباره؛ قبول استجابة تتضمن الرمز الجديد وتحديثه ذريًا |
| إعادة استخدام `sf_outbox` كما هو | الجدول مناسب كبداية لكنه لا يحمل كل حقول الموصل المطلوبة | توسعة/كيان عمليات في المرحلة 02 بدل ادعاء أن العامل موجود |
| هوية العميل والضرائب والحسابات والإعفاءات | قرارات عمل وليست مواصفات تقنية | إيقاف التفعيل حتى القرارات D01–D23 ذات الصلة |
| توافق المطابقة البنكية بين ركاز ووافق | لكل نظام سجلاته وقواعده | لا استيراد مزدوج تلقائي؛ اختبار قبل استخدام reconcile endpoint |
| حماية الأداء والنسخ الاحتياطي التشغيلي | لا يمكن إثباتها من الوثائق | قبولها في المرحلتين 03 و04 بقياسات فعلية |
| صلاحية اعتماد الحوالة وشرط تعميد الصرف | فجوتان ظاهرتان في الكود الحالي، موضحتان في 2.4 | قرار وإصلاح واختبار قبل التفعيل؛ لم يغيرهما تقرير الدراسة |
| حماية النقل الخارجي | فحص `webhookUrlOk` الحالي صيغي وليس تحقق DNS كاملًا | لا إعادة استخدام عام لعناوين حرة؛ حصر مضيف وافق والتحقق الشبكي في الموصل |
| الوثائق متغيرة | الصفحات المستخدمة محدثة حتى 12 ديسمبر 2026 | تثبيت نسخة العقود وإعادة مراجعة التغييرات قبل Live |

**الحكم:** لا توجد فجوة وثائقية تمنع اعتماد **المعمارية العامة**. لكن لا يجوز اعتماد سياسة آلية للحذف أو الاسترداد الضريبي أو uniqueness الخارجي أو التشغيل الحي قبل إغلاق الفجوات المحددة والقرارات الإدارية واختبارات Demo. لذلك لا تُعد المرحلة 02 مصرحًا بها بمجرد إصدار هذا التقرير.

## 12. روابط المصادر الرسمية

- [فهرس وثائق Wafeq Accounting](https://docs.wafeq.com/accounting/llms.txt)
- [اختيار التكامل والمصادقة وDemo](https://docs.wafeq.com/accounting/authenticate-and-make-your-first-request)
- [Authentication](https://docs.wafeq.com/accounting/reference/authentication)
- [Authorization والنطاقات](https://docs.wafeq.com/accounting/reference/authorization)
- [Idempotency](https://docs.wafeq.com/accounting/reference/idempotency)
- [Rate Limits](https://docs.wafeq.com/accounting/reference/rate-limits)
- [التصميم الموثوق والمزامنة](https://docs.wafeq.com/accounting/design-a-reliable-integration)
- [دورة الفاتورة](https://docs.wafeq.com/accounting/manage-the-invoice-lifecycle)
- [الدفعات المقدمة](https://docs.wafeq.com/accounting/invoice-customer-prepayments)
- [من الشراء إلى الدفع](https://docs.wafeq.com/accounting/purchase-to-pay)
- [المصروفات والمرفقات](https://docs.wafeq.com/accounting/record-expenses-and-receipts)
- [القيود والتقارير](https://docs.wafeq.com/accounting/post-journals-and-read-financial-reports)
- [كشوف البنك والقيود البنكية](https://docs.wafeq.com/accounting/import-and-account-for-bank-transactions)
- [Webhooks](https://docs.wafeq.com/accounting/webhooks)
- [Webhook events](https://docs.wafeq.com/accounting/webhook-events)
- [Accounting API مقابل ZATCA API](https://docs.wafeq.com/accounting/wafeq-public-api-vs-zatca-api)
- روابط كل مورد وحقوله موجودة مباشرة في جدول القسم 3.2.

## 13. الإقرار النهائي ونطاق التوقف

أُعد هذا التقرير دراسةً وتحليلًا فقط. **لم يُعدل أي كود تشغيلي أو قاعدة بيانات أو صلاحية أو رصيد مالي، ولم تُنشأ Migration، ولم يُتصل بحساب وافق فعلي أو بمنشأة Demo، ولم تُرسل فاتورة أو دفعة أو رسالة، ولم يُنشر التطبيق.** التغيير الوحيد هو إنشاء تقرير الدراسة `docs/RIKAZ-WAFEQ-PHASE-01-STUDY.md`.

يتوقف العمل هنا، ولا تبدأ المرحلة 02 دون موافقة صريحة من مالك النظام واعتماد القرارات المالية والضريبية اللازمة.
