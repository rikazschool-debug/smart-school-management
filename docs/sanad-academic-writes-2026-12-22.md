# Sanad academic writes — 22 December 2026

## Status
This stage is **not fully complete**. Work starts from 3f795665a and remains on the authorized test backend. No publication, production changes, WhatsApp-login change, Wafeq integration modification or external financial document sending.

## Canonical operations
- Homework draft creation/edit and publication; published amendments use revise_homework with an explicit reason and preserve submission/rubric restrictions.
- Test draft creation/edit through exam_draft_save, publication, initial grading, review, approval and result publication through the existing exam procedures. No term-gradebook write path.
- Daily attendance open/save/approve and reasoned correction through la_*; the existing first-period teacher/substitute/manager and Riyadh server-clock rules are retained.
- One student's local promotion to an explicitly selected offered next grade/year/section through promo_apply. No broad administrative batch command and no automatic school-year approval.
- Internal transfer request and receiving-school acceptance through ad_transfer_create/ad_transfer_act. Pending requests do not move the student; original identity and historic records are retained by the native transfer.

## Safety
sanad_academic_actions persists the actor, school/year, exact payload, scoped record snapshot and 15-minute expiry. Preparation executes the canonical database procedure in a subtransaction that is always rolled back, then persists the preview only. Confirmation locks the action and target records, rechecks original permissions/scope/synthetic sandbox and record snapshot, and calls the original procedure. A successful retry returns the original result; an expired/stale/denied failure never becomes a new operation. Sensitive previews show names, target, reason, grades/marks and exam questions instead of bare internal IDs. The model has preview tools, not execution tools; confirmation is a separate UI action. Outcomes are audited.

All new academic writing refuses any organization with a Wafeq connection. No privileged browser/service-role business-write path exists. The private dispatcher and state readers have no direct authenticated execute grant. Test scripts use administrative access only to prepare explicitly registered isolated synthetic fixtures and verify results.

## Evidence to finalize
- Previous Sanad regression journey: 49/49, including collection/payer/internal receipt, placement/replay, role and two-branch/family isolation, and real Gemini search.
- Focused input/scope/regression suite: 41/41 in 6 files, including explicit model-required exam count/question fields and partial published-revision reason.
- Real Gemini browser: **9/9**, repeated successfully on the final expanded fixture and current per-operation tools: real signed-in teacher, explicit year, separate visible preview, confirmed real homework creation/readback, mobile bounds, no duplicate button, new chat reset and no page errors. Desktop preview and mobile success screenshots inspected.
- Native academic journey exercised every exposed operation. Initial failed final expectation assumed no tuition: actual read showed exactly one 500.00 original-year tuition obligation from the existing enrollment trigger and the fixture's already-approved price. The test now compares the original obligation IDs and values before/after promotion and retry, rather than deleting, suppressing or changing the native financial rule.
- Final real-Gemini academic journey: **109/109**. All 13 operation types and published revision were actually prepared/confirmed and read back. Covers draft create/edit/publish, immediate homework grade/history, preliminary → review → approval → published exam result, approved daily absence/reasoned correction, promotion to 2027/2028 preserving source enrollment and tuition IDs/amounts, and real same-ID internal transfer/acceptance/replay. Role matrix includes teacher/other-course teacher, principal, vice, counselor, guardian, student and security. Together with previous-path accountant/owner acceptance, 9 distinct roles and 2 isolated branches are covered.
- Expanded native boundary journey: **20/20**. Actual assigned substitute supersedes the original teacher; cancelling the substitute revokes prepared execution and sheet reading. Principal/vice approved-sheet correction follows existing authority. Concurrent confirmations make one homework. Revoked year availability and newly full destination section refuse confirmation without losing the former enrollment. Unflagged test student, wrong selected roster, ignored-ID name leak, private dispatcher and arbitrary financial procedure are refused; outcomes are audited and Wafeq operation count stays zero.
- Initial Gemini attempt stopped at **24 passed / 2 failed** because a generic payload tool let the model omit required exam `count`. Replaced the model-facing generic tool with separate per-operation schemas generated from the same Zod validators, plus a dedicated partial published-revision tool. The model remains Gemini; no canonical procedure or permission was relaxed. The final 109/109 run validates exact stored model payloads as well as real execution.
- Final scoped ESLint: **0 errors / 0 warnings** in the Sanad sources, card and new tests. Platform build entry is **build OK**; no full unrelated platform lint/test rerun claimed.
- Database linter reported no new findings; 1725 older flags remain outside this request and are not a security clearance.

## Proven blockers and remaining acceptance
- New student creation: student_intake_save is bound to the exact guardian-confirmed WhatsApp challenge. No valid confirmed challenge for an isolated consenting guardian was supplied. Sanad does not bypass it or manufacture verification.
- General student edit: the existing StudentEditDialog uses a sequence of RLS table updates plus identity/account safeguards, not an atomic reusable execution service. The user's restriction forbids a direct assistant table-write replacement; no such tool is added.
- Cross-school promotion is not the same as local promotion or internal transfer. Its deferred native source-year approval and receiving options are not exposed as a new automatic/bulk action.
- Publishing/real-student execution, HR, operational transport, extra financial writing and phase four remain closed.

## Cleanup
Final registered synthetic group retired; readback: memberships=0, academic previews=0, Sanad audit rows=0, Wafeq operations=0. The 20 shared test identities were parked with no active pool run, not physically deleted; active fixture accounts=0. Immutable existing financial history is preserved.

## Preview
https://id-preview--45bfe8fb-92a3-482f-bb8a-47942fa599de.lovable.app
