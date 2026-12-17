# Current work — Matching readiness correction (Dec17)
- [x] Read-confirmed261 linked/260 documented; Ahmad9246 already verified;259 data-ready and2 incomplete test records. No student/link/provider writes.
- [x] Separate live stored readiness/test-data/link-verification metrics in both Wafeq matching interfaces; update acceptance supplier and prepayment evidence.
- [x]11 affected tests and isolated desktop/mobile readiness component checks pass; build OK, zero operational writes.
- [ ] Actual signed-in owner/accountant/guardian acceptance and case15 remain open pending their authorized evidence.

# Current work — Wafeq interface redesign
- [x] Unified payment method/outlet dialog with readback, identical-method reuse, partial-save recovery and unknown-result retry refusal.
- [x] Independent collection permissions, read-only financial authority and compact method/outlet cards.
- [x] Both student matching paths, independent supplier actions, service/mapping/policy dialogs and collapsed Wafeq sections.
- [x] Isolated component tests and desktop/mobile synthetic browser check; no live writes or publishing.
- [ ] Authorized live interface acceptance waits for an actual signed-in owner session; sandbox session minting is unavailable for this external Supabase. Financial acceptance and role journeys remain separately open.

# Current work — Wafeq final acceptance (Dec16)
- [x] Owner-approved prepayment.step3 only: inv_9csopWYpX3GZmt3bW73UYo for10003 is PARTIALLY_PAID, gross230, exact40+6=46 deduction, balance184, remaining advance60+9=69; one provider POST, no new payment/Aryam change/general posting.
- [x] Saved prepayment.step4 evidence proves full115 deduction, balance115/available0 without another receipt; supplier registry/contact/link read-verified. Do not repeat either workflow.
- [ ] Direct-Wafeq pair15, authorized owner/accountant/guardian journeys and final functional closure await their actual evidence.

# Current work — Academic year 2027/2028 setup (Dec16)
- [x] Added nine second sections (18 sections/540 seats total) and explicitly fictional approved tuition for 2027/2028: SAR1000/term elementary and SAR1200/term middle. Existing51 placements and51 obligations totalingSAR397500 remain unchanged; the12-slot draft is unchanged.
- [x] Owner explicitly approved synthetic grade distribution and subject/teacher planning at08:50. Placed the remaining195 active original students evenly without moving existing51:246 active placements,18 sections within capacity,195 new fictional first-term obligations (135×SAR1000+60×SAR1200=SAR207000). Total246 obligations=SAR604500; the original51 obligations remainSAR397500.
- [x] Created the explicitly synthetic full plan:11 subjects,186 courses at35 weekly periods per section,27 new clearly named synthetic teachers plus the documented English teacher,186 approved assignments, and no assigned teacher above the30-hour cap (English teacher24). Two invalid attempts rolled back completely before successful validation.
- [x] Completed but did not publish draft c096e432-f345-4800-b185-ade5738df1c2. The sequential attempt rolled back; official generation run346ee485-83c7-4ad3-b32f-fad51a2042bc used the deterministic solver, independently verified618 added slots+12 kept with0 errors, then applied through tt_gen_apply. Final:630 slots,35 per section,0 section/teacher conflicts and0 daily/weekly overloads; run=applied and timetable=draft/inactive/unpublished.
- [x] Verified the existing years, then created group year 2027/2028 (girls-school ID 7c8b1afe-ed01-46a8-b9c5-ce1d1ac79c05) from 2027-08-01 through 2028-06-30, with two terms and status preparing; the existing current year is unchanged.
- [x] Inventory real students, existing year structures, sections, placements, timetables and fee sources before any write. Girls school: 258 non-synthetic students, 246 active; 195 active original students have no enrollment/grade source. Existing 1451/1452 has 25 real first-grade placements in one section with no courses/assignments and no fees.
- [x] Identify the failed AY2728 setup explicitly: 18 synthetic students, three synthetic KG sections, 21 synthetic courses/assignments, seven subjects, three rooms, three tuition price rows and one draft timetable with 105 slots were inserted into current 1449/1450, not a future year. Two older synthetic Wafeq students and the synthetic acceptance student also remain.
- [x] Deleted only the authorized AY2728 scope in one guarded transaction after two fully rolled-back attempts exposed price-version and owner-only section-delete requirements. Final reads: 0 AY2728 students/sections/subjects/rooms/prices/price versions/timetables/slots; 258 original students remain; the two unrelated synthetic Wafeq students remain; 259 organization Wafeq student links remain. No provider document was touched.
- [x] Prepared the target year from actual school data: nine offered grades with one capacity-30 section each, nine approved tuition prices copied from the prior approved setup (SAR 8000/term elementary, SAR 7500/term middle), and 51 evidence-backed promotions (30 second-elementary, 21 second-middle). Automatic first-term obligations: 51 pending rows totaling SAR 397500. Original students 258 and organization Wafeq links 259 unchanged; no provider document created.
- [x] The earlier authoritative-roster blocker was explicitly superseded at08:50 by owner approval for synthetic grade distribution; all195 were then placed through student_place without moving existing51.
- [x] Copied the complete evidence-backed academic subset into 2027/2028: two actual teacher loads (21 weekly/5 daily), three middle-school English courses at four weekly periods, three approved assignments for the documented teacher, and one inactive draft basic timetable with the same 12 source slots. Server validation passed for every copied course/slot; source year retained four courses/16 slots and target retained 51 placements/258 original students.
- [x] The earlier actual-records-only course/timetable blocker was explicitly superseded by the same synthetic-plan approval; the full186-course/630-slot draft is now complete and remains unpublished.

# Current work — Wafeq phase two (Dec16)
- [ ] Current09:41 qualified invoice: current target-year transport2400/1575 and sibling5% exist, but246 tuition due dates are null and selected5158 has no transport subscription/obligation or applied discount. Existing D05 updated/reread with year-scoped exclusive tuition/inclusive transport+extras. D18/date/tax-proof still block the real preview; no invented source or provider send.75 affected tests passed;2 QA-marker guards+29 prerequisite tests passed.
- [ ] GitHub: run49763480214 was cancelled; run49764960736 failed at20261215081021. Read authenticated GitHub logs through the existing workspace connection. Corrected the missing closed QA install marker only in hash-pinned/network-none replay (ready=false);2 guard tests pass. A post-save run of the changed code is still needed; do not report green before observing it.
- [x] Unified closure scope09:02: retained258 linked students/excluded two incomplete students without deletion; preserved41 services/four branches/historical invoices; used no new students; reconciled Items-3.xlsx (64 base+ACH/APT; inactive FAR absent; blank-SKU uniform shown outside map); reviewed addresses0/259 and empty group supplier registry; fixed read-only payments/journals fence; real statement matched0.00 and payments read without error; added settlement/sibling/statement tests and documented18 cases. Affected tests20/20, release prerequisites29/29; no financial document/general posting/publication/phase three.
- [ ] GitHub cloud replay: logging and eight Dec16 data-operation declarations added, but a successful post-fix GitHub run is still required; local container replay cannot start in this sandbox.
- [ ] Live closure blockers: qualified current multi-line source + approved discounts + separate document approval; actual supplier registry/live acceptance; authoritative address source only if the business elects to populate optional addresses.
- [x] Existing test connection independently checked; 258 verified active student links retain identical C-Smart code/external_id/custom field and national identity, with 0 conflicts and 0 unresolved attempts. Original 71 links retained; two incomplete synthetic students excluded.
- [x] Official existing-invoice reads/downloads accepted earlier: 3 SENT invoices and 3 official PDFs; current provider reads remain 3 invoices, 0 credits and 0 payments. No financial document created or modified.
- [x] Direct closure order 06:44 code work: durable new-student contact outbox uses the existing owner/test/fenced execution and GET-first recovery; later guardian completion can requeue review rows. Existing 258 students were not backfilled or reprocessed; live worker run claimed 0.
- [x] Official invoices_create schema has no invoice address field or general address prerequisite. Missing wf_student_refs.address no longer blocks contact or invoice previews; the optional stored address remains visible and is never invented.
- [x] Course items DHB-COURSE-ACH itm_75NnnDCr8WSoLBFGv6jKJB and DHB-COURSE-APT itm_ehXGeMMfuYvfVmGgkPFdEf are independently verified active with account 417 and 15% sales VAT. They appeared as existing records before the authorized POST; execution reused them by GET and dispatched no item write. Base 64 items and four branches unchanged; FAR transport remains inactive/untouched.
- [x] Extra-fee service-link path supports only an approved actual sf_extra_fees source and exact course item/account/tax proof. Existing 41 approved links (39 tuition + 2 transport) unchanged and independently reread. Bulk approval reuses verified existing rows instead of rewriting them.
- [x] Registered-supplier search/link now also supports explicitly confirmed actual creation with durable one-dispatch claims, exact registry identity, verified readback and unknown-outcome non-retry. Current registry is empty, so no supplier or attempt was created.
- [x] Verification: 88 targeted affected tests passed; latest preview typecheck/build OK. No actual new-student insertion, financial document creation, production publication or phase-three work.
- [ ] Course service links remain 0 because there is no actual approved «دورة القدرات» or «دورة التحصيلي» fee source in Rikaz. Do not invent one; items stay verified but unusable until such a source exists.
- [x] Actual automatic acceptance 07:06: added «طالب قبول وافق 1797404696574» through the real student screen; C-Smart 0004696574 created one Wafeq Customer co_Nue7DWRczxmomvz5GxCFbf with identical code/external_id/custom field and identity. Reloaded UI shows exact textual match; worker/manual replay kept provider contacts at262 and persisted one link. Temporary acceptance users/grants removed afterward.
- [ ] Student data: two synthetic students still lack student number, national identity/iqama and mobile. Suppliers remain 0 until real registry records exist. Financial draft/credit/payment creation still requires separate authorization and current source/policy blockers remain. Phase two stays OPEN.
- [x] Acceptance order 07:02 non-financial and isolated scope: real new-student UI→outbox→Wafeq→saved-link→reload/replay accepted; owner/delegated-staff/guardian/other-child/draft-preview denials exercised with real reads. Three existing SENT invoices (250/575/1000 SAR) reread and three official PDFs verified. Fixed Wafeq fractional VAT0.15 calculation;53 affected tests plus18 isolated acceptance checks pass. Final counts259 verified students/41 services/66 items/four unchanged branches/posting false.
- [x] Actual non-carried extra-fee preview 07:22: fixed generic extra fees to reuse their approved per-type account/tax/item mapping with exact live active-item GET proof; workbook courses still require their own service link. Real student screen showed «الزي المدرسي» with SAR250 gross,217.39 net,32.61 VAT and15%, zero blockers and disabled sending. Temporary platform-owner account was deleted;259 links/41 services/posting=false retained and zero financial documents were created.
- [x] Actual eligible-source isolated DRAFT persistence 07:29: the real student screen saved the existing non-carried uniform obligation as one isolated DRAFT simulation, restored it after a full page reload and replayed the same synthetic document ID without duplication. Independent reads retained one simulation row,259 verified student links,41 approved services,3 provider invoices/0 credits/0 payments and posting=false. Temporary owner removed; no provider financial write.
- [x] D18/source audit 07:38: proved D18 is approved only for2026-12-14 and the250-SAR uniform source qualifies with zero blockers. Fixed the proven defect that replaced a missing obligation due date with current_date; missing dates now remain null and block preview/simulation explicitly. Real-screen preview retained250 gross/217.39 net/32.61 VAT/15%;10% discount computes225 total but is blocked because no sales-discount account is approved. No second eligible actual source exists for the same student/year/term; unqualified simulations were refused without new rows.
- [ ] Actual financial-provider acceptance remains explicitly unverified: no real DRAFT/credit/payment was created. The previously selected tuition/transport pair is carried opening debt and cannot become new revenue; the other non-carried transport source lacks a due date and has D18/D05/tax-identity blockers. No second eligible actual source exists for one student/year/term. Native per-line percentage discounts need no document sales-discount account; saved Rikaz discounts still require their approved source mappings. Actual multi-source acceptance and family display of a real student DRAFT remain unobserved. Persistent isolated simulation still proves two lines (7500−375 tuition,1575+236.25 transport=8936.25 SAR), one recoverable DRAFT ID and one linked credit ID. Phase two stays OPEN pending separate financial authorization and eligible actual sources/policy readiness.
- [x] Direct order 07:39: current actual sources are27 non-carried250-SAR uniform obligations dated2026-12-14 plus one2400-SAR transport obligation with no due date, for another student/year; zero same-student/year/term groups have two dated eligible sources, and no active sf_applied discount exists on these non-carried sources. Official invoices_create proves native line.discount is a percentage and has no line discount_account field; removed the incorrect account blocker while retaining upstream saved-discount mapping checks.53 affected tests pass.
- [x] Actual-source isolated proof 07:44: uniform obligation f5cc6afa-e574-4a19-a739-6dbe998d45ac for student01d7c0fd-67c5-4fde-a32a-6e2677a17bbc produced a DRAFT-only preview with an explicitly unapproved10% test discount:250 gross−25=225 total,195.65 net+29.35 VAT. One saved synthetic document was read back and replayed with the same ID; a changed20% request was refused. Provider remains3 old invoices/0 credits/0 payments,259 verified contacts/41 services/posting=false; temporary owner deleted. This is not an approved discount or a qualified multi-line invoice.
- [ ] A real multi-line discounted invoice still needs an actual second eligible source for the same student/year/term and actual approved service-specific discounts. Do not invent either. Any provider financial creation still needs separate explicit approval of the exact qualified preview.
- [x] Direct order 07:47 audit: existing procedures cannot generate a legitimate second line from current data. In current1449/1450,30 active placements have25 dated uniform sources but0 tuition-ready and0 transport-ready students because approved tuition/transport prices and dues are absent; the only extra fee is uniform and current discounts are0. In closed1448/1449, all126 tuition obligations are carried opening debt; the only non-carried source is one transport obligation with no due date. Thus multi_line_ready=0. No write procedure was run, no code/setup change was necessary, no provider document was sent and the previous250-SAR invoice was not repeated.
- [ ] Qualified multi-line preview remains blocked by actual setup, not a proven code defect: the current year needs an approved second fee/transport source with its real due date (and any intended approved discounts), or another actual eligible same-student/year/term source. Creating those accounting inputs would be a new owner decision and is outside this no-invention order.

# Current work — Existing Wafeq payment repair (Dec16 09:55)
- [x] Read existing150/250 collections, current owner scope, terminal audit and complete provider payment enumeration (zero);250 invoice SENT/balance250,150 invoice dependency absent.
- [x] Generalized source-based payment preflight and safe precise errors, reused existing invoices, linked enabled-worker ordinary events to the source DAG, and installed/tested fenced verified receipt-ID persistence. No previous operation or setup changed.
- [x] Exercised current250/150 read-only previews with a provider write ban, source/snapshot comparison and current account116/invoice-journal GET; documented the exact250 preview and blockers. Browser confirmed finance remains protected; live signed-in button acceptance is unavailable on user-managed Auth and was not bypassed.
- [x] Owner approved existing250 at Dec16 10:15; one send succeeded and receipt/invoice/ordinary finance balance were reread. General posting remains disabled;150 was untouched. No signed-in browser/PDF acceptance was claimed; the legacy synthetic customer's unverified link still blocks the stricter official document/statement screen and was not changed under the no-relink instruction.

# Current work — Owner-approved existing250 payment (Dec16 10:15)
- [x] Fresh complete duplicate/invoice/account/source proof; recorded one-time narrow requalification with preserved history/identity and a database-enforced one-additional-attempt budget. Six new isolated acceptance tests passed.
- [x] The only POST returned201; receipt pay_DgB595ZWAUND7roCvKxSBB was reread, saved on the original collection and confirmed by payment.receipt.saved. Complete enumeration found exactly one receipt; invoice balance0, ordinary Rikaz finance balance remaining0, official receivables+250−250=0. No new payment/general activation/publication.
- Legacy verification metadata was subsequently repaired under the10:30 owner order; the existing receipt/official PDF/receivables statement now read correctly. The10:15 send approval remains consumed; no further POST is allowed.

# Current work — Current receipt display and ordinary collection (Dec16 10:30)
- [x] Verified/repaired only existing legacy metadata with immutable audit; preserved student/contact identity and all original economic records.
- [x] Actual scoped reads show receipt/PAID invoice and2 receivables movements closing0.00; official1-page PDF downloaded. Shared UI/detail/print callback and family/other-student/no-draft isolation tested. Full signed-in browser printing is unverified because user-managed Auth cannot provide a session; no new account was created.
- [x] Ordinary collection/bank-review handoff, per-collection graph processing, paged outbox, pre-approval bank refusal, original-key recovery and saved-ID/official-receipt preservation implemented/tested. Posting remains false; zero financial sends.
- [x]81 affected TypeScript tests and5 isolated replay tests passed; actual receipt/PDF/statement and existing150 candidate were read without sending. GitHub prior failure identified and exact-hash empty-replay handling fixed without historical/live changes.
- Full amended GitHub run awaits platform sync/check result; final automatic send needs a separately approved qualified payment. Existing150 has no matching/linked invoice and250 is already paid, so no new send was attempted or requested for an unqualified source. Activation is not signed off.

# Current work — Collection methods closure (Dec16 11:23)
- [x] Verified GitHub7054778 run49783528818: both schema replays passed, financial test failed on duplicate singleton. Fixed isolated initialization;4 guards pass. Final amended green result awaits platform sync.
- [x] Actual SAR200 cash event/outbox read: no payment.create, no outlet/account or source invoice, period/date blockers; not an advance. Existing250 receipt/PDF/statement verified GET-only,0.00 balance.
- [x] Added six-category configuration, dynamic custom-name UI and branch/method staff authority using existing owner facade; preserved current five methods and outlet, no economic/configuration data changes.
- [x] Ordinary collection fails closed on channel errors/empty configured scope/stale IDs; bank-only review preserved, uncollected methods refused; retry payload unchanged.
- [x]83 affected TypeScript tests+4 Python guards passed; actual component desktop/mobile isolated browser checked. Actual receipt/PDF/statement read passed. Signed-in normal financial send/physical print unverified, no new current records.
- [x] Recorded six-task evidence/permissions and activation blockers; no publication or general posting.

- [ ] Final new-revision GitHub result awaits platform sync; normal live financial acceptance waits for qualified existing source/cash account+invoice+period and explicit send approval.

# Current work — Independent collection acceptance (Dec16 11:48)
- [x] Read cash200 and mada150 from current test data and complete official invoice/payment reads; cash lacks outlet/account/invoice and approved date period, mada retains valid account116/outlet but lacks original invoice. No reclassification, economic write or provider send.
- [x] Fixed proven method-only grant spillover and branch/family mismatch in the existing outlet facade; installed only in test DB after isolated SQL tests. Existing five methods/outlet memberships/service links and posting flag remain unchanged.
- [x] Fixed positive original-key recovery to resume handoff/read receipt/refresh balances without another recording. Tested actual ordinary component with isolated cash/mada/bank and interruption, plus PGlite one collection/allocation/event/receipt/review identity.
- [x] Browser isolated actual ordinary screen: desktop cash/mobile mada each one stubbed collection; failed channel read zero collections; no provider request. Actual existing250 official PDF/statement GET-only confirmed. Signed-in browser/physical printing cannot be exercised because user-managed Auth session is unavailable.
- [ ] Final GitHub success remains required:48e5488a1 run49788305683 cloud replay passed, VPS replay still running at11:56; final revised candidate needs its own successful check after platform sync.
- [ ] Real financial acceptance waits on a qualified existing original invoice/cash outlet/account/approved period and specific send approval; no current qualified200/150 candidate. Do not mark phase two closed.

# Current work — Final phase-two closure order (Dec16 12:00)
- [x] Enumerated21 existing collections and official invoices/payments; refreshed200/150 source/account/outlet/date proof. No qualified unaccounted candidate or evidence-backed missing link exists; no financial data changed.
- [x] Extended only3 affected isolated cycles: preserved identity after database reopen, sf_get statement900/800/700, family write/other-child refusal, no duplicate; all3 pass. Existing unrelated successes not rerun.
- [x] Actual receipt/statement components printed six isolated rendered documents from the same cycle snapshots; verified six one-page PDFs. Existing250 receipt/official PDF/statement reread0.00, zero provider writes.
- [ ] GitHub49791237572 for87eeea72b still cloud-replay in_progress; no proven failure. Final candidate green waits on GitHub/platform sync.
- [ ] Cash200 waits on approved actual cash outlet/account, original source invoice and valid period/source dates; mada150 waits on its actual original invoice. No existing unaccounted collection qualifies for send approval yet.
- [ ] Authenticated real operation/physical print and exact qualified send approval remain unavailable/unconsumed; no general posting/publication/phase3. Phase two NOT CLOSED.

# Current work — GitHub test failure repair (Dec16 16:46)
- [x] Verified run49806754323 for41cf35c2c: all2293 tests pass, including the previously failing contact fixtures and Arabic enumeration. No contact guard or approved translation changed.
- [x] Fixed the two actual remaining TS7022 errors using explicit URL types in invoice field/finalization pagination; no runtime data or provider call.
- [x] Local verification:129 targeted tests and full suite2293 tests/277 files passed; latest platform build OK. Two files/eight tests remain intentionally skipped by the existing suite.
- [ ] Observe the final candidate's GitHub result after platform sync; do not claim remote success before observing it.

# Current work — Attached final phase-two order (Dec16 16:55)
- [x] Re-read all21 collections, complete3 official invoices/1 receipt, current outlets/methods and D04/D18. No unaccounted collection has an exact original-invoice source match; no financial data or link was modified.
- [x] Confirmed cash200 lacks approved cash outlet/account, original invoice and due date; D18 covers14Dec, not its16Dec date. Mada150 keeps its existing outlet/account116, independently GET-confirmed payment-enabled/posting; original obligation has no exact provider invoice match. Prior250 remains paid once; no unknown payment operation or new dispatch exists.
- [x] Added and passed only the newly requested isolated fallback: synthetic100 cash against a synthetic1000 invoice; shared source/contact/account/allocation preflight, one simulated commit with lost response, persisted PGlite restart and twice-read recovery retain one receipt and closing900. No app DB write/provider acceptance; no successful older acceptance test rerun.
- [x] Actual ReceiptButtons/StatementButton consumed the new fallback on desktop1280×1800/mobile390×844. Preview and4 print popups/PDFs passed, each1 page with correct synthetic student. Egress blocked. Live authenticated session explicitly unavailable on user-managed Auth; live collection-to-Wafeq/physical print not claimed.
- [ ] GitHub49851195253 for a5db9ff82: latest17:03 read shows cloud replay passed, VPS replay in_progress, following checks pending; no proven failure to fix/retry. Final remote success remains required.
- [ ] Real send needs a qualified exact original invoice and specific collection-ID approval. Shortest data path is the existing150 source invoice (not a guessed link/advance); any new real invoice needs separate authorization. Cash additionally needs approved cash setup and genuine period/date inputs, never historical-date edits. No publication/general posting/phase3.

# Current work — Comprehensive final phase-two sections09/10 order (Dec16 17:22)
- [x] Built the requirement register from prior valid evidence and classified only the new reload defect FAILED before fixing it; actual missing inputs/authority are BLOCKED and unexecuted live/provider journeys remain NOT TESTED. Unaffected PASS cases were not rerun.
- [x] Read GitHub58b197afb run49854202678: Rikaz guards/transactions/MCP/cloud replay PASS; VPS replay in_progress and later checks pending. No app failure proven; VPS/Docker/hosting untouched for Codex.
- [x] Audited six categories/five methods/outlet/grants/fail-closed collection. Fixed reload-loss of the original collection request key with scoped transient recovery; added electronic-cheque/COD/deferred server evidence cases.31 affected tests and typecheck pass; existing setup/economic rows unchanged.
- [x] Verified actual116/525/218 and local bank links; all bank feeds remain not_connected and cash setup is absent. New rolled-back actual sf_collect→sf_pos_settle cycle proves1000 paid/remaining0,20 fee/525,3 VAT/218,116−23,977 net, balanced/no duplicate/no provider write; rollback leaves0 fixtures.
- [x] Refreshed GET-only150/200/250. Prepared exact250 DRAFT preview for150 (150 partial/100 expected remainder) but BLOCKED by missing student number/identity/mobile and unverified contact evidence; no original invoice exists. Cash still lacks outlet/account/invoice/due date and valid16Dec period.250 remains PAID0 with one receipt/no resend.
- [x] Reviewed full/partial/allocation/advance/credit/discount/opening/reversal/refund/recovery evidence. Added only the missing UI-reload and three method evidence acceptance plus integrated977 cycle. External advanced-credit/refund and qualified partial/multi-line journeys remain BLOCKED/NOT TESTED, not promoted by simulations.
- [x] Preserved previous desktop/mobile PDF evidence. Fresh auth-session refusal confirms live signed-in UI/physical printing BLOCKED; no account/session fabricated.
- [x] Enumerated21 collections/current provider documents:0 qualified unaccounted real-send candidates. Shortest path requires completing150 student/reference verification, then separate exact250 invoice approval and later150 payment approval; no financial send occurred.
- [ ] Commit the substantive fix/tests/evidence once, then observe the new candidate GitHub result. Phase two remains OPEN pending final remote success, actual150/cash inputs and authorized live acceptance.

# Current work — Authorized Aryam100 collection (Dec16 18:31)
- [x] Record owner's clarification that the entire current Rikaz scope including Aryam10021 finance is test data; preserve existing student/invoice, old150/200 and250 receipt. No new database/student.
- [x] Issue existing inv_2c27vTz9eZHADuev6XhsJe once via PATCH after exact identity/source/no-payment proof; SENT with journal, no new invoice. Extend approved D18 end to16Dec via owner RPC retaining original source/due14Dec; collection date16Dec unchanged.
- [x] Use normal sf_collect through exact service-only owner delegation: one100 mada collection a5509d42-f735-4f0b-b4fa-f55da2518fbf, fixed request key/outlet116. Normal source journey and fenced scoped worker sent exactly1 POST201; pay_U4M3XzdTAiBLQtgD3nfPCe/official serial SYS-CUS-PAY-3 persisted on operation+collection with accounting_confirmed=true. Local receipt RC-000022 issued once.
- [x] Complete provider readback: selected invoice PARTIALLY_PAID/remaining150; Rikaz _sf_balance remaining150; official AR statement250−100=150 with2 movements. Same request replay gives same collection/count1; same operation replay returns saved receipt/no financial write.
- [x] Fix new PARTIALLY_PAID visibility in family document+issued-invoice checks, preserving same-student/branch/journal guards;1 new visibility and15 exact-approval tests pass. Official165850-byte PDF/page1 downloaded through app server reader and actual file electronically printed A4/page1.
- [ ] Full phase-two closure still needs signed-in app journey/physical-print verification if required and final remote CI; current user-managed Auth refuses session minting. Financial source/send/readback/replay acceptance is complete, no more sends authorized/needed. General posting false, no publication/VPS/Docker work.

# Current work — Wafeq final phase sections 11–15 (Dec16)
- [x] Document phase-two functional closure by owner decision without promoting unproven scenarios.
- [x] Complete the official student statement in student, accounts and authorized family views, with incomplete/read-failure states and historical-year integrity.
- [x] Complete read-only synchronization status/log evidence, pagination, stale-event protection and safe recovery without financial writes.
- [x] Verify school/branch/family privacy and document the official API support matrix without excluded resources.
- [x] Build and run only the missing/affected parts of the 18-case acceptance matrix; record PASS/FAILED/BLOCKED/NOT TESTED with evidence.
- [x] No new financial documents/payments, general posting, publication, CI/VPS/Docker work or phase four.
- [ ] Owner/live prerequisites: official PREPAYMENT cycle12 is BLOCKED; supplier live cycle06 is NOT TESTED until real supplier data/approval; signed-in full-app and physical-printer checks remain unavailable here.

# Current work — Literal Dec15 acceptance matrix correction
- [x] Replaced the final report's substituted cases with the exact original 01–18 requirements and expected/actual evidence columns.
- [x] Reused valid previous evidence without rerunning unaffected cases; corrected 07 branches/items/terms, 13 sibling partial failure/retry, 14 POS 1000/20/3/977 and 15 directly-created Wafeq invoice/payment reads.
- [x] Added only isolated checks for08 placement→one DRAFT,11 partial→completion,12's proven FINALIZED blocker and13's allocation sum;3 new tests plus focused13 pass. No Wafeq financial document/API write, GitHub/VPS/publication or old-advisory work.
- [x] Final matrix:16 PASS,12 BLOCKED,15 NOT TESTED; supplier06 passes isolated while its live cycle stays NOT TESTED; authorized-session UI remains unproven and no final closure/exception is claimed.

# Current work — Final Wafeq gap closure (Dec16 21:48)
- [x] Fixed only the proven PREPAYMENT/FINALIZED contract rejection; ordinary source journeys remain DRAFT-only and every external authority gate is unchanged.
- [x] Proved the official prepayment → full payment → final-invoice partial/full deductions cycle in an isolated provider, including available-bucket proof, balances184→115 and replay with one receipt/no new write.166 affected tests and typecheck pass.
- [x] GET-only audit found4 invoices/2 payments but no direct-Wafeq invoice+payment pair;0 suppliers and0 PREPAYMENT documents. Seven reads/zero writes; no new financial documents.
- [x] Rechecked independent supplier evidence and prepared exact registry/contact preview without student/guardian coupling or procurement expansion; live creation awaits separate approval.
- [x] Existing user-managed backend refused session issuance; recorded exact owner/accountant/guardian manual steps and kept UI verification unproven without a substitute identity.
- [x] Updated the literal18-case report to17 PASS (12 isolated) and15 NOT TESTED, with live12/06 and UI still unproven. No GitHub/VPS/Docker/publication/old-advisory work.
- [ ] Live closure awaits exact approval/execution of the saved prepayment cycle, a directly-created Wafeq invoice+payment pair for15, optional live supplier06, and the documented authorized UI checks. Final closure remains NOT READY.

# Current work — Historical receipts and A4 printing
- [x] Display authorized historical collections and original receipt years without changing financial rows.
- [x] Keep all-years receipt filtering independent of workspace-year remounts through URL state.
- [x] Prepare complete official A4 printing; affected tests and isolated actual-component browser checks passed, both receipts one A4 page.
- [ ] Authorized full-route live-session and physical-printer verification: blocked by refused user-managed backend session issuance; no credentials or substitute account created.

# Current work — Final Wafeq remaining-gap order (Dec16 22:00)
- [x] Refreshed the remaining live prerequisites GET-only:4 invoices/2 payments, no direct pair, no suppliers, no PREPAYMENT or available advances; account116/VAT15/revenue415 confirmed and organization profile403. Zero provider/operational-data writes.
- [x] Identified the saved prepayment preview's Aryam contact as incompatible with the new no-Aryam-balance-change instruction; preserved it unsent and documented existing10003 as an alternative only after explicit contact approval.
- [x] Confirmed supplier06 remains live NOT TESTED and separated its registry/contact approval; no supplier was created.
- [x] Prepared exact owner-executed direct-Wafeq invoice115/payment50/remainder65 steps for existing10000, plus readback/PDF acceptance; nothing created or recorded in Rikaz.
- [x] Rechecked authorized session issuance and retained UI journeys as NOT TESTED after refusal; no substitute identity, GitHub/VPS/Docker/publication or old-advisory work.
- [ ] Live closure waits on separate prepayment contact+operation approval, supplier creation approval, the owner-created direct pair, and authorized UI evidence. Matrix stays17 PASS/15 NOT TESTED; final closure NOT READY.

# Current work — Approved10003 prepayment preview and readiness (Dec16 22:09)
- [x] Moved only the unsent prepayment preview to existing10003 with fresh unused idempotency keys; Aryam invoice250/balance150/payment100 read back unchanged and all four financial writes remain individually unapproved.
- [x] Final9-GET readiness proved10003 contact/branch/identity, duplicate invoice/payment absence, available-prepayments200[0], account116/VAT15/revenue415. Initial reader schema fault corrected without writes; total17 GET. Enablement remains unproven at profile403.
- [x] Rechecked complete supplier registry/provider/link absence and prepared independent registry/contact/link approvals; no creation.
- [x] Updated evidence/report/roadmap without rerunning17 successful cases, general posting, publication or GitHub/VPS/Docker work.
- [x] At22:14 the owner approved prepayment.step1 only. Corrected its unused idempotency-key UUID shape before dispatch, created inv_Mzb6p2k3DjTmpvapHUboVs once (201), and proved100+15=115/balance115/journal/contact/branch by GET-only recovery. Provider status is SENT; fixed the readback comparison and two focused tests pass. Aryam and the two existing payments are unchanged.
- [x] At22:24 the owner approved prepayment.step2 only. Corrected its unused key shape before dispatch, verified zero existing/linked payments, then one POST201 created pay_jTUEC5t2iyCxnzVBoWCpDc for115 through account116 exclusively against inv_Mzb6p2k3DjTmpvapHUboVs. Readback verified its journal and one allocation; invoice=PAID/balance0, available prepayment115 deductible, payment count2→3 and invoice count5→5. Aryam unchanged.
- [ ] prepayment.step3–step4 and supplier.step1–step3 remain pending their own approvals. No final invoice, deduction, tax-authority request, general posting, publication or GitHub/VPS work; full live acceptance12 remains NOT TESTED.

# Current work — Internal interaction and integration navigation (Dec17)
- [x] Replace white section hover with teal feedback and improve shared collapsed headers.
- [x] Move integration destinations into lateral navigation, preserving overview default and banking route.
- [x] Review collection duplicates; separate unique settlement tools from channel editing.
- [x] 22 affected tests and isolated desktop/mobile visual checks pass; live route redirects to auth.
- [ ] Authorized full-page visual verification waits on a real signed-in session; no substitute identity used.

# Current work — Main sidebar integration placement correction
- [x] Move ten integration destinations under the existing main sidebar entry; remove second sidebar from content and banking.
- [x] Three navigation tests, isolated nested-menu browser check and build log pass. Full authorized app check still waits on a real session.

# Current work — Collection form and section refinement
- [x] Present POS commissions directly in the unified dialog; organize method, outlet and accounting input panels with persistent actions.
- [x] Improve collection section summaries and record/action presentation; preserve all existing saves and authority.
- [x]20 affected tests and isolated actual-component desktop/mobile form checks pass; full authenticated page remains unavailable.

# Current work — Single dated tariff editor (Dec17)
- [x] Read-only external register opens the same method/device dialog; default and dated commissions clearly separated.
- [x]19 affected tests pass; isolated desktop/mobile browser verifies read-only register and same device dialog, zero writes. Current build checked; full signed-in acceptance still waits on the owner session noted above.

# Current work — Carried-arrears receipt visibility
- [x] Removed snapshot-year client gates from both authorized receipt views; original years and server year_amount retained.
- [x]11 affected tests and desktop/mobile isolated browser regression pass, including denied old-year account and server-authorized carried receipt. Full signed-in acceptance waits on an existing owner/staff session.
