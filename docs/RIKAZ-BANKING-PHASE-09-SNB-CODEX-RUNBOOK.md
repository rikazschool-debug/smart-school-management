# ركاز — دليل Codex لملحق SNB وفق ISD

**الإصدار 2 —10 ديسمبر 2026 ، معزول فقط؛ لا إذن نشر أو شبكة بنك أو حساب حقيقي.**

## ما تغيّر
وصل B2B_ISD_7269.pdf ، 252 صفحة، آخر تحديث 21.9.7 بتاريخ 05-07-2021. طبق المحول TransactionData2 و ACK وطلبات MT940/MT942 والأغلفة موثقة الحقول، رؤوس p251 و SignatureValue و SWIFT و decoder تفاصيل. سجل التشغيل الافتراضي لا يزال SNB مغلقًا.

## محتويات الحزمة
- `ops/banking-vps/gateway.mjs`, `worker.mjs`: المدخلان المجمعان الحاليان، الهوية المحدودة والبوابة المغلقة محفوظتان.
- `ops/banking-vps/snb-lab.mjs`: مكتبة مجمعة تضم createIsolatedIsdAdapter و decoders و request/sign/header/error helpers ، لا يبدأ daemon أوخادمًا.
- مصادر الحزمة/المحول/الاختبارات، التقرير ومصفوفة 35 ، سجلاتالتجميع/الأنواع/الاختبارات، الترحيلاتالرسميةالتسعة السابقة، SHA256SUMS. لا أسرار أو dump أو fixtures.
- لا ترحيل رفع حماية SNB ؛ لا تطبيق local-only-finance أوإعادةالمراحل 8.

## التحقق داخل نسخة المصدر المعتمدة
```sh
bunx vitest run src/test/bank-snb-isd.test.ts src/test/bank-snb-services.test.ts src/test/bank-snb-tls.test.ts src/test/bank-snb.test.ts src/test/bank-sync.test.ts src/test/bank-connections.test.ts --maxWorkers=2
bunx tsgo --project ops/banking-vps/tsconfig.json --noEmit
```
النتيجةالمثبتة 112/112 ؛ 176 وحدةمجمعة، أنواعالحزمة exit0 ، smoke5/5. تنشأشهاداتاصطناعيةفي/tmp وتُحذف؛ TLS محلي loopback فقط. الاختباراتتُشغّلمننسخةمصدرالمشروع، لا منملفاتالحزمةالجزئيةعلى VPS الإنتاجي. بناء/أنواعالتطبيق تتبعالمنصة، لا تعدفحصأنواعالحزمةفحصًاللتطبيق.

## العقد المعزول
createIsolatedIsdAdapter يتطلب mode=isolated ، sender/receiver/accounts و verify و identity ، schema الخدمة، corporateId/reference ، client headers ، account/iban/currency ، maxDays ، signingPart/sign ، post callback ، و probe. عدمتوفيرعقدصريحيفشل؛ لا endpoints أو default بنكي.

- signed bytes: compact الجزءالمختار root-value أو root-member نفسه يدخل SignatureValue envelope دونإعادةتنسيق. اختيارالجزء/padding تأكيدبنك؛ لا تجعلنموذجالاختبارقرارًاللإنتاج.
- MT942:اختيار isd-table أو isd-mt942-sample صريح؛ لا fallback aliases.
- MT940:FromDate/ToDate تواريخإنشاءالكشف، Identifier إلزامي؛ لا shift يومتلقائي.
- Notification:SequenceNumber+TransactionCode معالحساب مفاتيحإشعار، ackSequence أصلي؛ cross-source transaction identity قرارمستقلمنالبنك. غياب code يفشلمغلقًا.
- XML/raw:لا DTD/ENTITY ، لا حفظ NationalId/البطاقة، لا تسريب client headers أوحمولةفيالأخطاء.
- لا تعيينبيانات SNB الحقيقيةإلى MOCK ، لا ready=true أوتوسيع RLS أوتحويل Callback إلىمدخلعمومي.

## ما يجب الحصول عليه من البنك
نسخةمعتمدةحديثة، حسابات/خدمات/UAT ، مساراترسمية و CorporateID/Identifier ، شهادات/CA و IP وثقة، مفاتيحبوابةالمطور، متجهتوقيعمعالجزء/padding ، هويةإشعار/replay/ACK ، هويةعبرالمصادرومراجعالعكسية، schema/حدود/احتفاظ/أخطاء، تأكيدتفاصيلالحركة/Omnibus. لا تكتبمفاتيحفيالمحادثةأوالمصدر؛ أدخلهاعبرآليةالأسرارالمعتمدةفقط.

## تجهيز Codex عند الإذن المستقل
1. نسخةمعزولة أولًا، IP ثابت و Unixsocket محمي و nginx وشبكاتثقةالبنك.
2. هوية TLSPostgreSQL ليسلهاعضويةقابلةللوصولسوى rikaz_bank_worker ، ثمانيوظائفمحكومةفقط، بلاجداول/مالية؛ لاتستخدم service_role بديلًا.
3. اعتمادات systemd المشفرة و CSR والمفتاحالخاصفيالبيئةالآمنة؛ لاخفض TLS1.2 أوتعطيل CA/hostname.
4. تشغيلمراقبواختبار restart والإيقاف/الاستئناف/المراقبة/الشهاداتمعأدلةجديدةمن VPS. مختبر loopback لايغلقهذهالبنود.
5. بعدقبولالمواصفاتوالنسخ/الاستعادة، مراجعةترحيل UAT ضيقالنطاق منفصلقبلأيحسابحقيقي؛ هذهالحزمةلا توفرترحيلًالتجاوزالحماية.
6. UAT بموافقةالمالكوالبنك، مقارنةكشفوتغطيةورحلاتماليةمع Auth/Storage ، ثمقرارمستقلللإنتاج. اتصالالبنكغيرمسموحضمنهذهالمهمة.

## التراجع والاستجابة
إيقافالمحول/العاملأولًا، التحققمنسببالفشل دونطباعةأسرار؛ أخطاء 412/auth و 422/schema لاتُعادآليًا، 522/115 مبهملا retry ، لاادعاءتغطيةناجحةبعدفشل. الردالرسميوقتالفشل/الإيقافيلزمتأكيدالبنك، وليس JSON المختبرقبولًا.

rollback.sh يبقىبقيد COMPATIBLE-P89-LIMITED-IDENTITY وبصماتالمدخلين/database ، كودمتوافقفقط؛ لا down-migration أوحذفمالي. شروطالاستعادةالسحابية وقرار PITR في 8.9 تبقىموانعنشرمستقلة، لا تُعادفيهذهالجولة.
