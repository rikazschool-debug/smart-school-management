# Sanad continuation — 21 December 2026

> Historical December 21 evidence. The December 22 academic-write continuation and current remaining limits are recorded in [sanad-academic-writes-2026-12-22.md](sanad-academic-writes-2026-12-22.md). The “Not complete” list below is the December 21 state, not a claim that the newly evidenced operations remain absent.

## Scope and preserved behavior
Test database only; no publication, production changes, WhatsApp sign-in changes, Wafeq financial sending, or new finance/HR/transport writing scope. Existing collection preparation, payer field, confirmation, sf_collect/sf_transfer_submit and retry identity remain unchanged.

The inspected commit used GPT-6 Astra for the executive chat, despite the attachment's instruction to keep Gemini. The chat now uses the workspace-available, non-deprecated `google/gemini-3-flash-preview` through the installed Gateway SDK Chat Completions stream. The same UI, read tools and collection card remain; automation's separate Gemini draft path is untouched.

## Delivered
- Caller-bound selected organization, active school and explicitly selected academic year validation. Role descriptions are derived from live memberships instead of client labels. Unavailable/revoked years and school/year overrides are refused rather than silently selecting another scope. Attendance dates use the selected year's actual boundaries; student homework is filtered through active targets, not all school homework.
- Added school sections, student placement and published active timetable reading. Guidance statistics reuse the existing restricted `edu_guidance_stats` RPC and never read private cases; suppressed `-1` cells remain suppressed.
- Added persisted same-school placement/change-of-section previews and an independent confirmation card. Only synthetic students inside registered active synthetic test organizations are executable.
- Confirmation locks the action and student, rechecks the original placement permission and year, refuses changed enrollment/expired previews, calls canonical `student_place`, and reads the resulting enrollment. Capacity failures roll back the canonical placement subtransaction; the former enrollment remains active. Completed action retries return the original enrollment, not another operation. Outcomes are audited.
- No direct academic enrollment writes, broad administrative command, batch action, role-default change or real-school test student is introduced by Sanad.

## Evidence
- Isolated test-database journey: **49/49**. Covers real 100.00 collection and frozen payer/internal receipt, confirmed placement/readback, duplicate prevention, stale preview, full capacity rollback, expiry, another actor, permission revocation and 8 role identities (owner, principal, vice principal, teacher, counselor, guardian, student, accountant). Expanded evidence includes two real isolated branches, a linked guardian account read and refusal of a different family’s child, and year-availability revocation at confirmation.
- First run: **42/43** because its expectation incorrectly denied the vice principal's already-approved placement capability. The user expressly retained that capability; no policy was changed. The corrected expectation passes. This was a test error, not a new runtime grant.
- Focused unit/regression checks: **32/32**, including 2027/2028 actual date boundaries, no school/year fallback, revoked/inactive scope, targeted homework, collection allocation and Wafeq isolation.
- Attendance/homework/timetable RPC/query paths completed on the synthetic fixture, which has no populated attendance/homework/timetable records. This proves query compatibility, not populated academic-result acceptance.

- Real Gemini browser journey: **8/8** on the first isolated fixture: exact school/year, real search, durable placement preview, no write before confirmation, mobile bounds, confirmed canonical placement and active enrollment readback, no duplicate button, new chat and no page/console errors. The final two-branch fixture rerun also passed 8/8 after the last runtime changes.
- Migration checks introduced no new automated security flags. The **1725** older database flags remain outside this task; this is not a full security clearance.

## Not complete
- Adding a student cannot bypass the existing guardian-confirmed StudentIntakeWizard/WhatsApp challenge. It has no Sanad execution tool yet.
- Student field editing; inter-school transfers; promotion; attendance marking/corrections; homework/tests/grading writes; timetable/substitution/duty writes; counseling procedures; academic report export: not implemented in Sanad and not claimed supported.
- Guidance’s populated small-cell confidentiality, teacher course relationships and the complete historical-year acceptance matrix are not certified. Family and two-branch isolation are verified for the account/placement paths tested, not every platform module.
- Comprehensive transport/HR reading and all their writing remain outside this delivery; new finance/HR/transport writes need the separate scope approval requested in the attachment.
- Real-student execution and production activation remain closed. The cancelled Intelligence Engine is not recreated.

## Cleanup and quality
Final scoped ESLint: 0 errors, 0 warnings in the changed Sanad sources/tests. Latest platform build OK. Test organization retired rather than deleting immutable finance history; readback confirms retired=true, memberships=0, placement previews=0, Sanad audit rows=0 and Wafeq operations=0. Test users released via authorized Auth administration. Nothing published.

The positive family test uses fictional records in the isolated test organization without the is_synthetic display flag, because the existing synthetic_isolation policy intentionally hides flagged synthetic students from guardians. This protection was not widened. A first expanded family assertion on a flagged student failed correctly; the fixture was corrected, not the policy. An initial availability test using the service identity was also refused by the owner-only academic-design guard; the final test uses the authorized organization owner.
