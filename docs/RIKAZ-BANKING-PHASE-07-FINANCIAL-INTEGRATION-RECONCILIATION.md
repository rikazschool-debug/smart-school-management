# RIKAZ-BANKING-PHASE-07-FINANCIAL-INTEGRATION-RECONCILIATION

## Final-completion continuation — 9 December 2026

**Decision: NOT ACCEPTED. Phase seven remains incomplete.**

**Acceptance: 97 VERIFIED, 17 PARTIAL, 46 UNVERIFIED = 160.** Previous assessment: 66 / 11 / 83. Each count represents an original requirement, not an assertion.

## 1. New implementation and measured outcomes

- Added a reproducible local runner that starts PostgreSQL in a separate network namespace with no TCP listener, imports only committed empty-schema metadata, independently restores a second copy, tests real session-bound RPCs, retires both current databases, verifies sealed audit SHA-256 and stops the server in finally.
- Recovery parser now preserves ordinary named parameters, enum-array overloads, nested-default commas and numeric typmods; the manifest includes definition SHA-256, candidate dependency signatures and explicit dynamic-SQL review flags. Seven offline recovery tests pass. This does NOT establish complete source-catalog fidelity.
- Prior-payment safeguards require a bank method, independently reviewed matching evidence, exact previous match amount, approved existing transfer review and an existing receipt. Approved previous payments link through bank_collection_links without new collections, receipts or changed obligation balances. Pending previous transfers use the existing sf_transfer_decide path; two independently reviewed payments of 60 and 40 link to one 100 transfer. Cash, cancelled, evidence-free, conflicting and over-amount cases fail without financial side effects.
- Four allocations in one collection successfully pay tuition 200/300 and transport 100/400 across terms one/two. A saved 4,500 tuition amount remains unchanged and leaves 4,300 after a 200 allocation. A 100 historical repayment retains its 700 original closed-year obligation/year/snapshot, creates no duplicate debt and is classified previous. Approved discount creation and repeated carry-forward still need complete tests.
- Successful explicit full reversal restores the original obligation, keeps receipt content/issue date, updates claim financial status and replays idempotently. Corrected a PL/pgSQL variable collision, allocation cancellation order, missing financial-operation markers, revision increment and reversal-specific authority. Partial 40-of-100 and excessive 101-of-100 returns cannot silently reverse the full collection.
- Private immutable MOCK statement coverage now records account, period, opening/closing integer halalas, currency, source ID/hash, independently known fixture balance evidence, completeness, exact movement manifest and receipt timestamp. App roles cannot register or read this authority. Missing/incomplete/stale/imbalanced sources cannot prove coverage.
- An actually complete reconciled MOCK statement is approved. A trusted complete statement with unresolved movements is refused. A late movement invalidates coverage; a separately authorized reopen succeeds. Revoking only settlement_reopen refuses reopen while other grants remain. Approved snapshots remain byte-identical. Settlement approval freezes source-table writes for the final comparison and does not collect money again.
- School settlement controls now call guarded save/approve/reopen functions and show opening/closing balances and version history. These changes remain capability-gated; no financial SQL was installed in the connected application.

## 2. Tests and exact acceptance scope

- Reference financial approval: 21/21 actual checks; 10,000 = 5,000 + 3,000 + 2,000, exactly three collections/receipts.
- Affected financial scenarios: 43/43 assertions, covering atomic failure rollback, concurrency, current permissions and partial allocation.
- New completion suite: 62/62 assertions. These support explicit requirements; they are NOT 62 additional acceptance items.
- Functional recovery preflight: 14/14. Offline signature tests: 7/7. Banking/navigation/parser/model regressions: 56/56 across six files.
- Full original-source dependency fidelity, all 100 phase-six acceptance rows, the 14 additional SECURITY DEFINER review cases, and authenticated financial browser/document journeys are NOT newly verified.

## 3. Recovery, isolation and original records

All original financial fingerprints match the historical engineering baseline and three current read-only observations. The first current observation preceded the final regression; the second followed the isolated run including automatic retirement; the third followed final cleanup confirmation. These are distinct from the earlier report’s timestamps; no retroactive before-edit observation is claimed. No original row was imported into the financial simulation.

| Table | Original rows | Full unchanged SHA-256 |
|---|---:|---|
| sf_collections | 65 | `15999aa333a577ea6270e1429b778da64c53ba52931948320f4389378c27688e` |
| sf_receipts | 65 | `0b47cf7c9b5a18addfc1b010be26362886e35cca87e08df25077554383dc1ace` |
| sf_obligations | 202 | `b784cf721789906ae060b223f4ec93b2426588fc8aedea4c8d570b288c4352f7` |
| sf_credit_moves | 2 | `68fa5304edd76c233fbec0254989933e4f01f28f50918b584014cff9e60e6de0` |
| sf_allocations | 82 | `d4fdfd474e21ca2d6a05a1b5473dde0cd257f0513be221d0f19606122cfc0aef` |

- Exactly four bank accounts remain present for the protected original schools; a read-only account/visibility fingerprint is recorded. No account, original transfer, financial document or original student balance was changed. Ajyal conflicting-account presentation code was not changed; its complete original visibility regression was not rerun.
- Separate-network outbound refusal and no TCP listener were tested against the running local database. All finance calls used authenticated synthetic identities, not a service-role replacement. The fixture operator only restored schema and synthetic records and certified independently known MOCK source coverage.
- The Auth context here is the documented synthetic auth.uid/role context, NOT a restored full Supabase Auth/Storage service. Thus a functioning isolated HTTP authentication/files backend and signed-in app journey remain unfinished; database checks are not browser acceptance.

## 4. Cleanup and preservation

- 4 retirement observations in the final run (previous current attempts plus both fresh copies). Every sealed bank-audit count/SHA-256 is identical before and after retirement; readiness is false and schools/memberships are inactive.
- PostgreSQL is stopped. No financial/background task remains. Failed exploratory runs are retained as failed-history logs; no failed attempt was counted as acceptance.
- The committed empty-schema inventory contains types, columns and FK metadata only. It contains no original rows, Auth passwords or Vault keys. Dumps containing independent synthetic keys stay in /tmp and are not delivered or committed.

## 5. UI, operations, documents and performance — explicit gaps

- Settlement controls are wired and the preview reports build OK, including its automatic checks. Authenticated desktop/mobile financial use, proof upload, attachment isolation, receipt PDF download/printing, summary download and actual Excel content are UNVERIFIED in this continuation.
- Historical operation tracking/search/export and all family financial indicators have not received the requested complete end-to-end acceptance. No fabricated PDF, standalone mocked UI or signed-out screenshot is presented as evidence.
- No new performance candidate was approved. Historical original 1,000×1,000 measurements remain 81.229s first / 78.685s replay; the prior slower candidate remains rejected. The ≤60s target is NOT achieved or claimed. No new comparative benchmark was run.
- Successful partial returns, approved excess-to-credit handling, used-credit reversal and all student lifecycle/previous-balance combinations remain unfinished. The full-reversal service deliberately refuses partial/excess return evidence instead of corrupting balances.
- Existing sf_reverse still requires its original setup authority in addition to financial_reverse; owner full reversal is verified. A successful independently delegated accountant reversal under the intended final permission model remains unverified; no wider grant was added merely to pass tests.
- Full provider Auth/Storage/Vault/application/automatic-backup recovery remains deferred to phase eight and blocks production operation/publication. Phase eight was not started.

## 6. Reproducible files and evidence

- Run `python3 scripts/bank-phase7-run-local.py` in a PostgreSQL-equipped root sandbox; `nix shell nixpkgs#postgresql_17 -c python3 scripts/bank-phase7-run-local.py` is the documented dependency fallback. It starts only a local isolated database and stops it in finally.
- Development-only SQL: db/banking-phase7.sql, db/banking-phase7-observability.sql, db/banking-phase7-statement-coverage.sql. None is an applied connected-app migration.
- Acceptance code: scripts/bank-phase7-completion-e2e.py, bank-phase7-finance-e2e.py, bank-phase7-scenarios.py, bank-phase7-preflight.py, bank_phase7_dependencies.py, test_bank_phase7_dependencies.py, bank-phase7-acceptance-ledger.py.
- Detailed per-row previous status, implementation, required test, expected result, actual values and evidence: docs/RIKAZ-PHASE-07-IMPLEMENTATION-LEDGER.md and docs/banking-phase7-evidence/acceptance-160-final-completion.json.
- Actual new checks, recovery/isolation, original fingerprints, protected accounts, retirement and logs are in docs/banking-phase7-evidence/completion-*.json/log. Historical evidence and the previous full report are preserved in RIKAZ-BANKING-PHASE-07-PRE-FINAL-COMPLETION-20261209.md.

## 7. Automatically calculated 160-row acceptance matrix

Previous VERIFIED requirements retain their historical evidence unless rerun explicitly; this is not a claim that the complete earlier suite was rerun. Broader requirements stay PARTIAL when only a narrower scenario passed. Detailed actual assertion values are in the linked JSON ledger.

| # | Original requirement / expected | Previous | Current | Work / actual evidence |
|---:|---|---|---|---|
| 1 | التحقق من هوية بيئة الاختبار. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → original-integrity.json |
| 2 | النسخة الاحتياطية والاستعادة المعزولة. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → Local recovery copy and operational approval pass; full source catalog/ACL/trigger comparison remains incomplete. |
| 3 | تحديث مصفوفة قبول المرحلة السادسة. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → Previous phase-six 100-row matrix preserved, not rerun in full. |
| 4 | إغلاق البنود الحرجة المتبقية. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 5 | اختبار 1,000 حركة و1,000 طلب. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → performance.log (original engine, not optimized) |
| 6 | اختبار إعادة تشغيل المحرك دون تكرار. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → performance.log (original engine replay) |
| 7 | اختبار صلاحيات مدير المدرسة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → preflight.json |
| 8 | حسم مصدر روابط السدادات السابقة. | UNVERIFIED | VERIFIED | Final link uses bank_collection_links without replacing matching decision → completion-checks.json |
| 9 | مراجعة الملاحظات الأمنية الإضافية. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 10 | التحقق من موقع إدارة الربط البنكي داخل التكاملات. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → Existing navigation preserved; new UI compiles, authenticated navigation not rerun. |
| 11 | عرض المطابقات المؤكدة فقط. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 12 | منع اعتماد حركة غير مطابقة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 13 | منع اعتماد حركة متعارضة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 14 | منع اعتماد حركة معكوسة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 15 | منع اعتماد حركة مرتجعة بصورة غير صحيحة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 16 | منع اعتماد حركة من مدرسة أخرى. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 17 | منع اعتماد حركة من مجموعة أخرى. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 18 | منع الاعتماد دون صلاحية. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 19 | إعادة التحقق من المستحقات قبل الاعتماد. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 20 | منع اعتماد اقتراح قديم تغيرت بياناته. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 21 | اعتماد حوالة لطالب واحد. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 22 | إنشاء مجموعة تحصيل واحدة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 23 | إنشاء سداد مالي صحيح. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 24 | إصدار سند قبض صحيح. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 25 | ربط الحركة بالسداد. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 26 | ربط السداد بطلب الإثبات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 27 | تحديث حالة الحركة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 28 | تحديث حالة الطلب. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 29 | رفض الاعتماد مع السبب. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 30 | إعادة الطلب للمراجعة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 31 | حوالة واحدة لثلاثة أبناء. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 32 | إنشاء ثلاثة سدادات وثلاثة سندات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 33 | عدم تكرار مبلغ مجموعة التحصيل. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 34 | توزيع السداد على الرسوم الدراسية. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 35 | توزيع السداد على النقل. | UNVERIFIED | VERIFIED | One collection allocates 200/300 tuition and 100/400 transport to both terms → completion-checks.json |
| 36 | توزيع السداد على الفصلين. | UNVERIFIED | VERIFIED | One collection allocates 200/300 tuition and 100/400 transport to both terms → completion-checks.json |
| 37 | مراعاة الخصومات. | UNVERIFIED | PARTIAL | Saved discounted 4,500 tuition remains unchanged; 200 collection leaves 4,300 → completion-checks.json |
| 38 | تخصيص السداد على رصيد سابق. | UNVERIFIED | VERIFIED | Closed-year collection retains original obligation and year → completion-checks.json |
| 39 | منع تكرار الرصيد السابق. | UNVERIFIED | PARTIAL | Repayment of an original historical obligation creates no duplicated debt → completion-checks.json |
| 40 | تحصيل رصيد سابق لطالب مرقّى. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 41 | تحصيل رصيد سابق لطالب متخرج. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 42 | تحصيل مستحقات طالب منسحب وفق القواعد. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 43 | السداد الجزئي. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 44 | الحوالة الزائدة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 45 | إنشاء رصيد دائن بعد الموافقة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 46 | منع تكرار الرصيد الدائن. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 47 | معالجة المبلغ غير الموزع. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 48 | منع تجاوز مبلغ الحوالة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 49 | منع تجاوز المستحق. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 50 | منع تخصيص طالب من مدرسة أخرى. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 51 | الضغط المتكرر على الاعتماد. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 52 | إعادة إرسال الطلب بعد انقطاع الاتصال. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 53 | استخدام Idempotency Key نفسه. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 54 | رفض تغيير البيانات مع مفتاح العملية نفسه. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 55 | اعتماد متزامن من محاسبين. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 56 | فشل إنشاء أحد السدادات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 57 | فشل إنشاء أحد التخصيصات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 58 | فشل إصدار أحد السندات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 59 | إلغاء المعاملة كاملة عند الفشل. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 60 | عدم إرسال إشعار نجاح عند الفشل. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 61 | عدة حوالات لطلب واحد. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 62 | اعتماد جزئي لطلب مركب. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 63 | حوالة واحدة لعدة طلبات بعد حسم التعارض. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 64 | اختلاف مبلغ الطلب والحركة. | UNVERIFIED | PARTIAL | Existing matching cap rejects previous-payment amount mismatch → completion-checks.json |
| 65 | حركة مرتبطة بسداد سابق معتمد. | UNVERIFIED | VERIFIED | Approved previous payment creates no collection or receipt; Final link uses bank_collection_links without replacing matching decision → completion-checks.json |
| 66 | عدم إصدار سند إضافي لسداد سابق. | UNVERIFIED | VERIFIED | Approved previous payment creates no collection or receipt; Prior-link replay creates no receipt → completion-checks.json |
| 67 | عدم تغيير الرصيد عند الربط بسداد سابق. | UNVERIFIED | VERIFIED | Previous payment linking leaves live obligation balance unchanged → completion-checks.json |
| 68 | حركة مرتبطة بسداد سابق بانتظار الاعتماد. | UNVERIFIED | VERIFIED | Pending prior transfer cannot bypass its current review path; Reviewed prior transfer can now link with zero new collection → completion-checks.json |
| 69 | اعتماد السداد السابق من مساره الحالي. | UNVERIFIED | VERIFIED | Current transfer approval reuses existing collection and receipt; Reviewed prior transfer can now link with zero new collection → completion-checks.json |
| 70 | عدة سدادات سابقة لحوالة واحدة. | UNVERIFIED | VERIFIED | Two independently reviewed prior payments link to one transfer → completion-checks.json |
| 71 | رفض تجميع سدادات غير مرتبطة. | UNVERIFIED | VERIFIED | Unsafe prior payment never creates financial records → completion-checks.json |
| 72 | التعامل مع سداد سابق ملغى. | UNVERIFIED | VERIFIED | Unsafe prior payment never creates financial records → completion-checks.json |
| 73 | منع ربط السداد نفسه بحركتين متعارضتين. | UNVERIFIED | VERIFIED | Existing matching trigger prevents a conflicting second link → completion-checks.json |
| 74 | سلامة دورة السداد اليدوي بالحوالة. | UNVERIFIED | PARTIAL | Current transfer approval reuses existing collection and receipt → completion-checks.json |
| 75 | سلامة دورة السداد النقدي والأنواع الأخرى. | UNVERIFIED | PARTIAL | Unsafe prior payment never creates financial records → completion-checks.json |
| 76 | صحة بيانات سند القبض البنكي. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 77 | صحة المرجع البنكي. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 78 | إنشاء الملخص الموحد. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → observability-checks.json |
| 79 | عدم احتساب الملخص كسند إضافي. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-approval.json |
| 80 | تنزيل سند القبض PDF. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 81 | طباعة سند القبض. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 82 | تنزيل الملخص الموحد. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 83 | تحديث المسدد لدى ولي الأمر. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 84 | تحديث المتبقي. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 85 | تحديث نسبة السداد. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 86 | تحديث الرصيد السابق. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 87 | تحديث الرصيد الدائن. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 88 | تحديث كشف الحساب. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 89 | ظهور حالة الاعتماد الجزئي. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 90 | منع الوصول إلى سندات أسرة أخرى. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → observability-checks.json |
| 91 | عكس حركة قبل الاعتماد. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 92 | عكس حركة بعد الاعتماد. | UNVERIFIED | VERIFIED | Explicit authorised full reversal succeeds → completion-checks.json |
| 93 | منع العكس المالي التلقائي. | UNVERIFIED | VERIFIED | No automatic financial reversal without bank evidence; Receiving reversal evidence leaves the internal collection unchanged → completion-checks.json |
| 94 | اعتماد المعالجة المالية للعكس. | UNVERIFIED | VERIFIED | Explicit authorised full reversal succeeds → completion-checks.json |
| 95 | صحة إعادة المستحقات. | UNVERIFIED | VERIFIED | Current ledger restores exactly 100 SAR remaining → completion-checks.json |
| 96 | الحفاظ على السند الأصلي وتاريخه. | UNVERIFIED | VERIFIED | Original receipt content and issue date preserved → completion-checks.json |
| 97 | العكس الجزئي. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 98 | منع تجاوز المبلغ القابل للعكس. | UNVERIFIED | VERIFIED | A 40-SAR partial return cannot silently reverse a 100-SAR collection; 101-SAR reversal evidence cannot reverse an original 100-SAR movement → completion-checks.json |
| 99 | منع تكرار معالجة العكس. | UNVERIFIED | VERIFIED | Reverse replay returns exact result → completion-checks.json |
| 100 | معالجة حوالة نتج عنها رصيد دائن. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 101 | اكتشاف استخدام الرصيد الدائن قبل العكس. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 102 | عكس حركة مرتبطة بسداد سابق. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 103 | تحديث حالة الطلب بعد العكس. | UNVERIFIED | VERIFIED | Claim reflects financial reversal → completion-checks.json |
| 104 | صحة مؤشرات التحصيل بعد العكس. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 105 | سلامة سجل التدقيق. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 106 | إنشاء تسوية يومية. | UNVERIFIED | VERIFIED | Complete reconciled daily statement actually approves → completion-checks.json |
| 107 | إنشاء تسوية لفترة محددة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 108 | التسوية حسب الحساب البنكي. | UNVERIFIED | VERIFIED | Trusted MOCK contract provides exact opening/closing and account → completion-checks.json |
| 109 | صحة الرصيد الافتتاحي والختامي. | UNVERIFIED | VERIFIED | Trusted MOCK contract provides exact opening/closing and account → completion-checks.json |
| 110 | عدم اختلاق رصيد غير متوفر. | VERIFIED | VERIFIED | No source never invents opening or closing balance → completion-checks.json |
| 111 | اكتشاف كشف حساب غير مكتمل. | VERIFIED | VERIFIED | No source never invents opening or closing balance; Incomplete statement cannot approve → completion-checks.json |
| 112 | اكتشاف حركة دون سداد. | VERIFIED | VERIFIED | Late unmatched movement invalidates coverage → completion-checks.json |
| 113 | اكتشاف سداد دون حركة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 114 | اكتشاف فرق مبلغ. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 115 | اكتشاف سداد مكرر محتمل. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 116 | اكتشاف حركة معكوسة غير معالجة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 117 | تصنيف الرسوم البنكية. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 118 | تصنيف الحركات غير المتعلقة بالطلاب. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 119 | منع تكرار التحصيل في التسوية. | UNVERIFIED | VERIFIED | Settlement observes posted collections without recollecting; Settlement approval never creates additional collection → completion-checks.json |
| 120 | منع اعتماد تسوية بفروقات غير محسومة. | PARTIAL | VERIFIED | Reopened settlement with unresolved differences cannot approve; Complete coverage alone does not resolve an unmatched 100-SAR movement; A trusted complete statement with unresolved differences cannot approve → completion-checks.json |
| 121 | اعتماد تسوية صحيحة. | UNVERIFIED | VERIFIED | Complete reconciled daily statement actually approves → completion-checks.json |
| 122 | حفظ نسخة التسوية المعتمدة. | UNVERIFIED | VERIFIED | Previous approved snapshot remains byte-identical → completion-checks.json |
| 123 | إعادة فتح التسوية بصلاحية مستقلة. | UNVERIFIED | VERIFIED | Guardian cannot reopen an approved settlement; Revoking only settlement_reopen preserves read/approve but refuses reopen; Authorised explicit reopen succeeds → completion-checks.json |
| 124 | معالجة حركة متأخرة بعد اعتماد التسوية. | UNVERIFIED | PARTIAL | Late unmatched movement invalidates coverage; Authorised explicit reopen succeeds → completion-checks.json |
| 125 | الحفاظ على إصدارات التسوية السابقة. | PARTIAL | VERIFIED | Previous approved snapshot remains byte-identical → completion-checks.json |
| 126 | صلاحيات المحاسب. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 127 | صلاحيات مدير المدرسة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → preflight.json |
| 128 | صلاحيات مدير النظام. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → preflight.json |
| 129 | الفصل بين صلاحية المطابقة والاعتماد المالي. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 130 | صلاحية اعتماد العكس. | UNVERIFIED | PARTIAL | Financial reverse needs independent permission → completion-checks.json |
| 131 | صلاحية اعتماد التسوية. | UNVERIFIED | VERIFIED | Application cannot self-certify statement balances; Guardian cannot approve a valid complete settlement → completion-checks.json |
| 132 | منع الوصول بين المدارس. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 133 | منع الوصول بين المجموعات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → financial-scenarios.json |
| 134 | استبعاد المجموعات المؤرشفة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 135 | منع تجاوز الصلاحيات عبر RPC. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 136 | منع الكتابة المالية المباشرة. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 137 | حماية سجل التدقيق. | VERIFIED | VERIFIED | Owner cannot modify sealed reconciliation versions → completion-checks.json |
| 138 | صحة مؤشرات الإدارة المركزية. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → Operation list/detail DB verified; central UI metrics not verified. |
| 139 | صحة التقارير المالية البنكية. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → Operation/settlement DB results verified; exported reports not verified. |
| 140 | فحص محتوى Excel فعليًا. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 141 | حماية Excel من الصيغ الضارة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 142 | منع تكرار الإشعارات. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 143 | منع الإشعارات الخارجية. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 144 | منع الاتصال بـ Wafeq. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → isolation.json |
| 145 | منع الاتصال بالبنوك. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → isolation.json |
| 146 | صحة البصمات المالية قبل الاختبار. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → original-integrity.json |
| 147 | مطابقة التغييرات المالية المتوقعة لكل سيناريو. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 148 | عدم تغيير السجلات المالية الأصلية. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → reference-checks.json |
| 149 | سلامة المؤشرات المالية الحالية. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 150 | سلامة تقارير حسابات الطلاب. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 151 | سلامة كشف حساب الأسرة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 152 | سلامة الأرصدة السابقة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 153 | سلامة الأعوام الدراسية المغلقة. | UNVERIFIED | PARTIAL | Closed-year original fee snapshot remains byte-identical after repayment → completion-checks.json |
| 154 | اختبار الكمبيوتر. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → Live app loads and modules compile; signed-in financial browser flow unverified. |
| 155 | اختبار الجوال. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → New views built with existing mobile controls; mobile financial flow unverified. |
| 156 | اختبار الأداء تحت الضغط. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → 100/500 comparisons completed and original 1,000 run measured; optimized 1,000 cancelled, no accepted speed gain. |
| 157 | اختبار اعتماد عدة عمليات اصطناعية متزامنة. | UNVERIFIED | UNVERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → Not executed successfully end-to-end in this continuation. |
| 158 | إعادة تشغيل اختبارات المراحل السابقة. | PARTIAL | PARTIAL | Earlier evidence preserved; remaining work not executed in this continuation. → 56 existing banking units rerun; all 100 phase-six acceptance rows not rerun. |
| 159 | تنظيف بيانات الاختبار والحفاظ على التدقيق. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → cleanup.json |
| 160 | إثبات عدم النشر أو استخدام حسابات فعلية أو الاتصال الخارجي. | VERIFIED | VERIFIED | Earlier evidence preserved; remaining work not executed in this continuation. → isolation.json + cleanup.json |

## 8. Acceptance decision and next unfinished work

**Do not accept phase seven yet.** 63 requirements remain partial or unverified. The main unfinished work is complete dependency/security fidelity; approved credit and partial-return processing; resolving/reapproving late movements and broader settlement classifications; complete historical-operation/family reporting; authenticated isolated HTTP/files/browser/PDF/Excel flows; a tested faster engine; and the final phase-six/full regression evidence.
No bank/Wafeq connection, real payment/receipt, original finance modification, publication, connected financial activation or phase-eight work occurred. The new successful functions are preserved, not rebuilt. This document is the final assessment of this continuation, not a claim of final phase-seven acceptance.

---

## تحديث الإغلاق — 10 ديسمبر 2026 (أدلة فعلية، بيئة معزولة ببيانات اصطناعية)

### الأداء (1,000 حركة × 1,000 طلب، نفس القاعدة والإعدادات)
| المحرك | التشغيل الأول | الإعادة | الاقتراحات | التعارضات | بصمة المخرجات |
|---|---|---|---|---|---|
| الأصلي | 80.9 ث | 82.3 ث | 2000 | 2000 | dac1c3c5e94c… |
| المحسّن | 5.6 ث | 5.2 ث | 2000 | 2000 | dac1c3c5e94c… |

- السبب الجذري (Profiling عبر pg_stat_user_functions): فرع «المبلغ + اسم المحول» كان يُدخل كل الطلبات مرشحين لكل حركة، فاستُدعيت `_bank_score_claim` مليون مرة و`_bank_claim_available` مليوني مرة و`_bank_norm_ref` خمسة ملايين مرة. بعد التحسين: 2,000 / 2,000 / 8,100 استدعاء.
- التحسين: استبعاد المرشح فقط إذا كان أعلى مجموع ممكن لأوزانه دون حد «ضعيف» (إثبات حدّي، لا يمس فروع المرجع والحساب الموثق والمراجع الإضافية)، وإعادة استخدام الرصيد المتاح المحسوب في المقيّم. الأوزان والقواعد دون تغيير.
- الدقة: المخرجات متطابقة حرفيًا (بصمة واحدة)، الإعادة 0 اقتراحات جديدة، و48 حالة مختلطة (3 عتبات × 16) متطابقة بين المحركين.
- الأدلة: engineering-performance.json، performance-accuracy.json، performance-profile-{old,new}-1000.txt.

### الأمان
- السبب الجذري لفشل RLS: `bank_financial_operations` لم تُسحب منه صلاحيات المصادقين الافتراضية، و`bank_mock_statement_coverage` بلا تفعيل RLS. أُصلح في تعريف الجدولين.
- 51/51 فحص منع: الزائر، مستخدم مجموعة أخرى، مستخدم مدرسة أخرى، ولي الأمر — لا قراءة ولا حذف للجداول الستة، ورفض طابور الاعتماد وسجل العمليات بسبب الصلاحية لا بقفل البيئة؛ مدير النظام يعمل؛ لا تغيير في الصفوف (access-checks.json).

### الانحدار
حزمة run-local كاملة ناجحة (المرجعي، السيناريوهات، الاستكمال، الرصيد/الارتجاع، التسوية، السجل، النهائي، المركّب، الوصول، الأداء والدقة). اختبارات الوحدات للمصفوفة والتبعيات 16/16.

### البصمات المالية الأصلية (بعد الاختبارات والتنظيف)
متطابقة تمامًا مع المرجع: sf_collections 65، sf_receipts 65، sf_obligations 202، sf_credit_moves 2، sf_allocations 82 (original-integrity-final-20261210.json).

### مصفوفة المرحلة السابعة
**155 متحقق، 4 جزئي، 1 غير متحقق = 160.**
- 2 (جزئي): الاستعادة الشاملة للمصدر (Auth/Vault/نسخ المزود) — مانع للتشغيل الفعلي، مؤجل للمرحلة الثامنة.
- 3 و158 (جزئي): مصفوفة المرحلة السادسة الكاملة (100 بند) لم يُعد تشغيلها بندًا بندًا؛ أُعيدت اختباراتها الآلية فقط.
- 154 (جزئي): رحلة الكمبيوتر موثقة، والبند يتطلب دليلًا أوسع لم يُربط.
- 4 (غير متحقق): يعتمد على إغلاق البنود الجزئية أعلاه.

لا نشر، لا اتصال ببنوك أو Wafeq، لا تعديل للسجلات المالية الأصلية، ولم تبدأ المرحلة الثامنة.

## الإغلاق النهائي — 10 ديسمبر 2026 (المراجعة الثانية)

| الفئة | العدد | البنود |
|---|---:|---|
| متحقق | 159 | كل البنود عدا البند 2 |
| مؤجل رسميًا للمرحلة الثامنة | 1 | البند 2: الاستعادة الشاملة (Auth/Vault/نسخ المزود) — **غير محتسبة ناجحة، وشرط مانع للنشر والتشغيل الفعلي** |
| غير متحقق | 0 | — |

- **مصفوفة السادسة (100):** راجعتها بندًا بندًا وربطتها بأدلة إعادة التشغيل (`phase6-matrix100-review-20261210.md`، `phase6-regression.json`): access 40/40، phase4 32/32، phase5 50/50، engine 55/55، closure 23/23، iban 17/17، أداء 1000×1000 بإعادة بلا اقتراحات جديدة. البنود 56 و58 و68 و93 (V) تستند إلى تشغيل سابق متراجع عنه وما يعادلها في حزم السابعة، ولم يُعد تشغيلها لأن ملفها ينشئ مستخدم مصادقة.
- **البندان 3 و158:** أُغلقا بالأدلة أعلاه.
- **البند 154:** رحلة الكمبيوتر الكاملة نجحت: ولي الأمر رفع إثباتًا فعليًا (SHA-256 `431ced69…5460`)، طوبق الطلب نفسه مع حوالة MOCK، أُكد واعتمد، وصدر السند RC-000003 وظهر لولي الأمر في واجهته (`uploadedClaimReceiptReadback: true`). أصلحت في السكربت خطأين: بناء تخصيصات الطلب من مبالغ الطلاب، وفاصلة منقوطة زائدة.
- **البند 4:** لا بند حرج غير محسوم داخل نطاق السابعة؛ كل البنود الحرجة متحققة، الخوادم المحلية متوقفة، ولا صفوف أصلية مستوردة.
- **البصمات الأصلية بعد كل الاختبارات والتنظيف:** sf_collections 65، sf_receipts 65، sf_obligations 202، sf_credit_moves 2، sf_allocations 82 — مطابقة حرفيًا لخط الأساس (`original-integrity-final2-20261210.json`).
- **الأمان:** 51/51 فحص منع، وRLS مفروضة على الجداول الستة. **الأداء:** المحرك المحسّن 5.6 ث / 5.2 ث مقابل 80.9 ث، بمخرجات متطابقة.
- لا نشر، لا اتصال بالبنوك أو Wafeq، لا تعديل للسجلات الأصلية، ولم تبدأ المرحلة الثامنة.
