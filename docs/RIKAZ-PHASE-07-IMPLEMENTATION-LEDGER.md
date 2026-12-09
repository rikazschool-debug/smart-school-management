# Phase-seven final-completion implementation and evidence ledger

Each row is one original acceptance requirement, not one assertion. Previous VERIFIED rows retain historical evidence; this is not a claim that the complete prior-phase suite was rerun.

**97 verified, 17 partial, 46 unverified = 160.**

| # | Requirement / expected result | Previous | Current | Implementation | Test / actual evidence |
|---:|---|---|---|---|---|
| 1 | التحقق من هوية بيئة الاختبار. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — original-integrity.json |
| 2 | النسخة الاحتياطية والاستعادة المعزولة. | PARTIAL | PARTIAL | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — Local recovery copy and operational approval pass; full source catalog/ACL/trigger comparison remains incomplete. |
| 3 | تحديث مصفوفة قبول المرحلة السادسة. | PARTIAL | PARTIAL | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — Previous phase-six 100-row matrix preserved, not rerun in full. |
| 4 | إغلاق البنود الحرجة المتبقية. | UNVERIFIED | UNVERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — Not executed successfully end-to-end in this continuation. |
| 5 | اختبار 1,000 حركة و1,000 طلب. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — performance.log (original engine, not optimized) |
| 6 | اختبار إعادة تشغيل المحرك دون تكرار. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — performance.log (original engine replay) |
| 7 | اختبار صلاحيات مدير المدرسة. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — preflight.json |
| 8 | حسم مصدر روابط السدادات السابقة. | UNVERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — completion-checks.json |
| 9 | مراجعة الملاحظات الأمنية الإضافية. | UNVERIFIED | UNVERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — Not executed successfully end-to-end in this continuation. |
| 10 | التحقق من موقع إدارة الربط البنكي داخل التكاملات. | PARTIAL | PARTIAL | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — Existing navigation preserved; new UI compiles, authenticated navigation not rerun. |
| 11 | عرض المطابقات المؤكدة فقط. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 12 | منع اعتماد حركة غير مطابقة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 13 | منع اعتماد حركة متعارضة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 14 | منع اعتماد حركة معكوسة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 15 | منع اعتماد حركة مرتجعة بصورة غير صحيحة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 16 | منع اعتماد حركة من مدرسة أخرى. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 17 | منع اعتماد حركة من مجموعة أخرى. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 18 | منع الاعتماد دون صلاحية. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 19 | إعادة التحقق من المستحقات قبل الاعتماد. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 20 | منع اعتماد اقتراح قديم تغيرت بياناته. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 21 | اعتماد حوالة لطالب واحد. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 22 | إنشاء مجموعة تحصيل واحدة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 23 | إنشاء سداد مالي صحيح. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 24 | إصدار سند قبض صحيح. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 25 | ربط الحركة بالسداد. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 26 | ربط السداد بطلب الإثبات. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 27 | تحديث حالة الحركة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 28 | تحديث حالة الطلب. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 29 | رفض الاعتماد مع السبب. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 30 | إعادة الطلب للمراجعة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 31 | حوالة واحدة لثلاثة أبناء. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 32 | إنشاء ثلاثة سدادات وثلاثة سندات. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 33 | عدم تكرار مبلغ مجموعة التحصيل. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 34 | توزيع السداد على الرسوم الدراسية. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 35 | توزيع السداد على النقل. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 36 | توزيع السداد على الفصلين. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 37 | مراعاة الخصومات. | UNVERIFIED | PARTIAL | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 38 | تخصيص السداد على رصيد سابق. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 39 | منع تكرار الرصيد السابق. | UNVERIFIED | PARTIAL | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 40 | تحصيل رصيد سابق لطالب مرقّى. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 41 | تحصيل رصيد سابق لطالب متخرج. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 42 | تحصيل مستحقات طالب منسحب وفق القواعد. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 43 | السداد الجزئي. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 44 | الحوالة الزائدة. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 45 | إنشاء رصيد دائن بعد الموافقة. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 46 | منع تكرار الرصيد الدائن. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 47 | معالجة المبلغ غير الموزع. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 48 | منع تجاوز مبلغ الحوالة. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 49 | منع تجاوز المستحق. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 50 | منع تخصيص طالب من مدرسة أخرى. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 51 | الضغط المتكرر على الاعتماد. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 52 | إعادة إرسال الطلب بعد انقطاع الاتصال. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 53 | استخدام Idempotency Key نفسه. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 54 | رفض تغيير البيانات مع مفتاح العملية نفسه. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 55 | اعتماد متزامن من محاسبين. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 56 | فشل إنشاء أحد السدادات. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 57 | فشل إنشاء أحد التخصيصات. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 58 | فشل إصدار أحد السندات. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 59 | إلغاء المعاملة كاملة عند الفشل. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 60 | عدم إرسال إشعار نجاح عند الفشل. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 61 | عدة حوالات لطلب واحد. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 62 | اعتماد جزئي لطلب مركب. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 63 | حوالة واحدة لعدة طلبات بعد حسم التعارض. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 64 | اختلاف مبلغ الطلب والحركة. | UNVERIFIED | PARTIAL | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 65 | حركة مرتبطة بسداد سابق معتمد. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 66 | عدم إصدار سند إضافي لسداد سابق. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 67 | عدم تغيير الرصيد عند الربط بسداد سابق. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 68 | حركة مرتبطة بسداد سابق بانتظار الاعتماد. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 69 | اعتماد السداد السابق من مساره الحالي. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 70 | عدة سدادات سابقة لحوالة واحدة. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 71 | رفض تجميع سدادات غير مرتبطة. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 72 | التعامل مع سداد سابق ملغى. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 73 | منع ربط السداد نفسه بحركتين متعارضتين. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 74 | سلامة دورة السداد اليدوي بالحوالة. | UNVERIFIED | PARTIAL | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 75 | سلامة دورة السداد النقدي والأنواع الأخرى. | UNVERIFIED | PARTIAL | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 76 | صحة بيانات سند القبض البنكي. | VERIFIED | VERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — reference-checks.json |
| 77 | صحة المرجع البنكي. | VERIFIED | VERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — financial-scenarios.json |
| 78 | إنشاء الملخص الموحد. | VERIFIED | VERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — observability-checks.json |
| 79 | عدم احتساب الملخص كسند إضافي. | VERIFIED | VERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — reference-approval.json |
| 80 | تنزيل سند القبض PDF. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 81 | طباعة سند القبض. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 82 | تنزيل الملخص الموحد. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 83 | تحديث المسدد لدى ولي الأمر. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 84 | تحديث المتبقي. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 85 | تحديث نسبة السداد. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 86 | تحديث الرصيد السابق. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 87 | تحديث الرصيد الدائن. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 88 | تحديث كشف الحساب. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 89 | ظهور حالة الاعتماد الجزئي. | VERIFIED | VERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — financial-scenarios.json |
| 90 | منع الوصول إلى سندات أسرة أخرى. | VERIFIED | VERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — observability-checks.json |
| 91 | عكس حركة قبل الاعتماد. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 92 | عكس حركة بعد الاعتماد. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 93 | منع العكس المالي التلقائي. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 94 | اعتماد المعالجة المالية للعكس. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 95 | صحة إعادة المستحقات. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 96 | الحفاظ على السند الأصلي وتاريخه. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 97 | العكس الجزئي. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 98 | منع تجاوز المبلغ القابل للعكس. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 99 | منع تكرار معالجة العكس. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 100 | معالجة حوالة نتج عنها رصيد دائن. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 101 | اكتشاف استخدام الرصيد الدائن قبل العكس. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 102 | عكس حركة مرتبطة بسداد سابق. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 103 | تحديث حالة الطلب بعد العكس. | UNVERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 104 | صحة مؤشرات التحصيل بعد العكس. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 105 | سلامة سجل التدقيق. | VERIFIED | VERIFIED | db/banking-phase7.sql | scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 106 | إنشاء تسوية يومية. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 107 | إنشاء تسوية لفترة محددة. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 108 | التسوية حسب الحساب البنكي. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 109 | صحة الرصيد الافتتاحي والختامي. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 110 | عدم اختلاق رصيد غير متوفر. | VERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 111 | اكتشاف كشف حساب غير مكتمل. | VERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 112 | اكتشاف حركة دون سداد. | VERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 113 | اكتشاف سداد دون حركة. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 114 | اكتشاف فرق مبلغ. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 115 | اكتشاف سداد مكرر محتمل. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 116 | اكتشاف حركة معكوسة غير معالجة. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 117 | تصنيف الرسوم البنكية. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 118 | تصنيف الحركات غير المتعلقة بالطلاب. | UNVERIFIED | UNVERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 119 | منع تكرار التحصيل في التسوية. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 120 | منع اعتماد تسوية بفروقات غير محسومة. | PARTIAL | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 121 | اعتماد تسوية صحيحة. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 122 | حفظ نسخة التسوية المعتمدة. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 123 | إعادة فتح التسوية بصلاحية مستقلة. | UNVERIFIED | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 124 | معالجة حركة متأخرة بعد اعتماد التسوية. | UNVERIFIED | PARTIAL | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 125 | الحفاظ على إصدارات التسوية السابقة. | PARTIAL | VERIFIED | db/banking-phase7-statement-coverage.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 126 | صلاحيات المحاسب. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 127 | صلاحيات مدير المدرسة. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — preflight.json |
| 128 | صلاحيات مدير النظام. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — preflight.json |
| 129 | الفصل بين صلاحية المطابقة والاعتماد المالي. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 130 | صلاحية اعتماد العكس. | UNVERIFIED | PARTIAL | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 131 | صلاحية اعتماد التسوية. | UNVERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 132 | منع الوصول بين المدارس. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 133 | منع الوصول بين المجموعات. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — financial-scenarios.json |
| 134 | استبعاد المجموعات المؤرشفة. | UNVERIFIED | UNVERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — Not executed successfully end-to-end in this continuation. |
| 135 | منع تجاوز الصلاحيات عبر RPC. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 136 | منع الكتابة المالية المباشرة. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 137 | حماية سجل التدقيق. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — completion-checks.json |
| 138 | صحة مؤشرات الإدارة المركزية. | PARTIAL | PARTIAL | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Operation list/detail DB verified; central UI metrics not verified. |
| 139 | صحة التقارير المالية البنكية. | PARTIAL | PARTIAL | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Operation/settlement DB results verified; exported reports not verified. |
| 140 | فحص محتوى Excel فعليًا. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 141 | حماية Excel من الصيغ الضارة. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 142 | منع تكرار الإشعارات. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 143 | منع الإشعارات الخارجية. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — reference-checks.json |
| 144 | منع الاتصال بـ Wafeq. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — isolation.json |
| 145 | منع الاتصال بالبنوك. | VERIFIED | VERIFIED | db/banking-phase7.sql; db/banking-phase7-observability.sql | scripts/bank-phase7-preflight.py; scripts/bank-phase7-completion-e2e.py — isolation.json |
| 146 | صحة البصمات المالية قبل الاختبار. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — original-integrity.json |
| 147 | مطابقة التغييرات المالية المتوقعة لكل سيناريو. | UNVERIFIED | UNVERIFIED | scripts/bank-phase7-scenarios.py | Remaining financial/regression acceptance still required — Not executed successfully end-to-end in this continuation. |
| 148 | عدم تغيير السجلات المالية الأصلية. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — reference-checks.json |
| 149 | سلامة المؤشرات المالية الحالية. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 150 | سلامة تقارير حسابات الطلاب. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 151 | سلامة كشف حساب الأسرة. | UNVERIFIED | UNVERIFIED | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Not executed successfully end-to-end in this continuation. |
| 152 | سلامة الأرصدة السابقة. | UNVERIFIED | UNVERIFIED | scripts/bank-phase7-scenarios.py | Remaining financial/regression acceptance still required — Not executed successfully end-to-end in this continuation. |
| 153 | سلامة الأعوام الدراسية المغلقة. | UNVERIFIED | PARTIAL | scripts/bank-phase7-scenarios.py | Remaining financial/regression acceptance still required — completion-checks.json |
| 154 | اختبار الكمبيوتر. | PARTIAL | PARTIAL | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — Live app loads and modules compile; signed-in financial browser flow unverified. |
| 155 | اختبار الجوال. | PARTIAL | PARTIAL | src/components/banking/financial-workspace.tsx | Authenticated isolated browser/document journey still required — New views built with existing mobile controls; mobile financial flow unverified. |
| 156 | اختبار الأداء تحت الضغط. | PARTIAL | PARTIAL | scripts/bank-phase7-performance.py | New faster candidate and identical-output comparison still required — 100/500 comparisons completed and original 1,000 run measured; optimized 1,000 cancelled, no accepted speed gain. |
| 157 | اختبار اعتماد عدة عمليات اصطناعية متزامنة. | UNVERIFIED | UNVERIFIED | scripts/bank-phase7-scenarios.py | Remaining financial/regression acceptance still required — Not executed successfully end-to-end in this continuation. |
| 158 | إعادة تشغيل اختبارات المراحل السابقة. | PARTIAL | PARTIAL | scripts/bank-phase7-scenarios.py | Remaining financial/regression acceptance still required — 56 existing banking units rerun; all 100 phase-six acceptance rows not rerun. |
| 159 | تنظيف بيانات الاختبار والحفاظ على التدقيق. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — cleanup.json |
| 160 | إثبات عدم النشر أو استخدام حسابات فعلية أو الاتصال الخارجي. | VERIFIED | VERIFIED | scripts/bank-phase7-run-local.py | scripts/bank-phase7-preflight.py — isolation.json + cleanup.json |
