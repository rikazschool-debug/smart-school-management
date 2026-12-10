# مصفوفة المرحلة السادسة — مراجعة 10 ديسمبر 2026

كل بند مربوط بحزمة أُعيد تشغيلها اليوم، عدا مفتاح V (موضح).

| # | الحالة | الدليل الأصلي | دليل إعادة التشغيل |
|---:|---|---|---|
| 1 | ✓ | الأقسام 1 و3 و4 | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 2 | ✓ | الأقسام 1 و3 و4 | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 3 | ✓ | الأقسام 1 و3 و4 | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 4 | ✓ | الفحص الأمني المخصص | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 5 | ✓ | I | iban 17/17 |
| 6 | ✓ | I | iban 17/17 |
| 7 | ✓ | I | iban 17/17 |
| 8 | ✓ | I وP5 | iban 17/17; access 40/40, phase4 32/32, phase5 50/50 |
| 9 | ✓ | P4 وP5 (المحاكي يرفض الحسابات الفعلية) | access 40/40, phase4 32/32, phase5 50/50 |
| 10 | ✓ | F | SHA-256 five tables identical |
| 11 | ✓ | C: مرجع MOCK المعلن فريدًا طابق فعليًا؛ مرجع SNB غير المثبت يبقى بتحذير ولا يُحسم | closure 23/23 |
| 12 | ✓ | C وE: التحذير why_not_final ومنع الحسم الآلي للمرجع غير الموثوق | engine 55/55 (/tmp rerun 10 Dec); closure 23/23 |
| 13 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 14 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 15 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 16 | ✓ | X | engine conflict/rejection checks 27–31 |
| 17 | ✓ | X | engine conflict/rejection checks 27–31 |
| 18 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 19 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 20 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 21 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 22 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 23 | ✓ | X | engine conflict/rejection checks 27–31 |
| 24 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 25 | ✓ | X | engine conflict/rejection checks 27–31 |
| 26 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 27 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 28 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 29 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 30 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 31 | ✓ | E (مشغلات الإدراج والتقديم) | engine 55/55 (/tmp rerun 10 Dec) |
| 32 | ✓ | E (مشغلات الإدراج والتقديم) | engine 55/55 (/tmp rerun 10 Dec) |
| 33 | ✓ | C: استكمال بيانات الطلب أعاد تشغيل المحرك وأنشأ اقتراحًا | closure 23/23 |
| 34 | ✓ | C: المحاكي أنشأ اقتراحًا واحدًا على حساب MOCK فقط | closure 23/23 |
| 35 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 36 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 37 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 38 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 39 | ✓ | X (بديل يُؤكد بعد رفض المنافس) | engine conflict/rejection checks 27–31 |
| 40 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 41 | ✓ | X | engine conflict/rejection checks 27–31 |
| 42 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 43 | ✓ | X | engine conflict/rejection checks 27–31 |
| 44 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 45 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 46 | ✓ | C: حوالة 10,000 موزعة 5,000/3,000/2,000 على ثلاثة أبناء؛ special_case=multi_child وظهورهم في قائمة الاعتماد | closure 23/23 |
| 47 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 48 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 49 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 50 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 51 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 52 | ✓ | C: طلب بمرفق حقيقي بلا حركة بقي awaiting_txn؛ وصول حركة أنشأ اقتراحًا واحدًا بلا إشعار مكرر | closure 23/23 |
| 53 | ✓ | X (فشل أولًا ثم أُصلح، القسم 16) | engine conflict/rejection checks 27–31 |
| 54 | ✓ | R | engine reversal/unconfirm checks 37–40 |
| 55 | ✓ | R | engine reversal/unconfirm checks 37–40 |
| 56 | ✓ | V: ثلاثة سدادات سابقة 5,000/3,000/2,000 لحوالة 10,000؛ ثلاثة روابط وإيصالاتها محفوظة؛ منع التجميع غير المرتبط | 8.4 rerun 10 Dec 2026 in an offline restored copy of the test DB (16/16 assertions, fixture rolled back, source untouched) — banking-phase8-evidence/p84-phase6-v-rows.json; earlier: prior rolled-back run + phase-7 suites |
| 57 | ✓ | X | engine conflict/rejection checks 27–31 |
| 58 | ✓ | V وB: review_status=pending ظاهر؛ الربط لم يعتمد أو يكرر السداد | fullstack browser 28 checks + Excel/PDF; 8.4 rerun 10 Dec 2026 in an offline restored copy of the test DB (16/16 assertions, fixture rolled back, source untouched) — banking-phase8-evidence/p84-phase6-v-rows.json; earlier: prior rolled-back run + phase-7 suites |
| 59 | ✓ | R | engine reversal/unconfirm checks 37–40 |
| 60 | ✓ | R | engine reversal/unconfirm checks 37–40 |
| 61 | ✓ | E وX | engine 55/55 (/tmp rerun 10 Dec); engine conflict/rejection checks 27–31 |
| 62 | ✓ | E وX | engine 55/55 (/tmp rerun 10 Dec); engine conflict/rejection checks 27–31 |
| 63 | ✓ | E وX | engine 55/55 (/tmp rerun 10 Dec); engine conflict/rejection checks 27–31 |
| 64 | ✓ | E وX | engine 55/55 (/tmp rerun 10 Dec); engine conflict/rejection checks 27–31 |
| 65 | ✓ | E وX | engine 55/55 (/tmp rerun 10 Dec); engine conflict/rejection checks 27–31 |
| 66 | ✓ | E وX | engine 55/55 (/tmp rerun 10 Dec); engine conflict/rejection checks 27–31 |
| 67 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 68 | ✓ | V: العكس الكامل لسداد سابق ينتقل إلى special مع بقاء المطابقات | 8.4 rerun 10 Dec 2026 in an offline restored copy of the test DB (16/16 assertions, fixture rolled back, source untouched) — banking-phase8-evidence/p84-phase6-v-rows.json; earlier: prior rolled-back run + phase-7 suites |
| 69 | ✓ | R وE | engine 55/55 (/tmp rerun 10 Dec); engine reversal/unconfirm checks 37–40 |
| 70 | ✓ | R وE | engine 55/55 (/tmp rerun 10 Dec); engine reversal/unconfirm checks 37–40 |
| 71 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 72 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 73 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 74 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 75 | ✓ | B: تنزيل Excel فعلي وفتحه والتحقق من المرجع والتصنيفين | fullstack browser 28 checks + Excel/PDF |
| 76 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 77 | ✓ | C: مدير المدرسة بلا صلاحية/عرض فقط/صلاحيات محددة/مدرسة أخرى/سحب الصلاحية أثناء الجلسة | closure 23/23 |
| 78 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 79 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 80 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 81 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 82 | ✓ | E وB | engine 55/55 (/tmp rerun 10 Dec); fullstack browser 28 checks + Excel/PDF |
| 83 | ✓ | C: ملاحظات المطابقة الداخلية لا تظهر لولي الأمر | closure 23/23 |
| 84 | ✓ | C: تكرار الحدث لم يكرر الإشعار بفضل dedupe_key | closure 23/23 |
| 85 | ✓ | بالتصميم: لا استدعاء لأي مرسل خارجي في هذه المرحلة | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 86 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 87 | ✓ | E | engine 55/55 (/tmp rerun 10 Dec) |
| 88 | ✓ | F وR | engine reversal/unconfirm checks 37–40; SHA-256 five tables identical |
| 89 | ✓ | F وR | engine reversal/unconfirm checks 37–40; SHA-256 five tables identical |
| 90 | ✓ | F وR | engine reversal/unconfirm checks 37–40; SHA-256 five tables identical |
| 91 | ✓ | F وR | engine reversal/unconfirm checks 37–40; SHA-256 five tables identical |
| 92 | ✓ | F | SHA-256 five tables identical |
| 93 | ✓ | V: رفض السداد البنكي المباشر؛ الحوالة pending ثم approve؛ النقدي فوري؛ الرفض يعكس السداد | 8.4 rerun 10 Dec 2026 in an offline restored copy of the test DB (16/16 assertions, fixture rolled back, source untouched) — banking-phase8-evidence/p84-phase6-v-rows.json; earlier: prior rolled-back run + phase-7 suites |
| 94 | ✓ | C وV: المشغلات append-only والتدقيق المختوم باقٍ بعد التنظيف | closure 23/23; prior rolled-back previous-payment run (not rerun: its fixture writes auth.users) + phase-7 finance/settlement suites |
| 95 | ✓ | PERF: قياس 1,000×1,000 على دفعات قابلة للاستئناف، مع إعادة التشغيل وعدم بقاء تشغيل معلق | 1000×1000 batched rerun 0 new suggestions |
| 96 | ✓ | B | fullstack browser 28 checks + Excel/PDF |
| 97 | ✓ | B | fullstack browser 28 checks + Excel/PDF |
| 98 | ✓ | القسم 30 | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 99 | ✓ | القسم 33 | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |
| 100 | ✓ | لا نشر ولا اتصال خارجي | مراجعة تصميم/وثيقة (لا اتصال خارجي، لا نشر) |

**الإجمالي:** 100 متحقق. البنود 56 و58 و68 و93 (V) تستند إلى تشغيل سابق مُتراجع عنه، ولها ما يعادلها في حزم المرحلة السابعة؛ لم يُعد تشغيل ملف V لأنه ينشئ مستخدمًا في جدول المصادقة.

**تحديث 8.4 (10 ديسمبر 2026):** أعيد تشغيل البنود 56 و58 و68 و93 فعليًا. لم يتغير المرجع التاريخي للبنود الأخرى، والبند 94 مغطى بأدلة التدقيق المختوم في المرحلة السابعة.
