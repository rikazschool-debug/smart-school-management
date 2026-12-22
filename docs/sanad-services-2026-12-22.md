# Sanad native substitutes and guidance — 22 December 2026

## Approved scope
Test database only. No publication, production changes, Gemini replacement, permission grants, WhatsApp sign-in changes, financial document/collection creation or Wafeq sending. Continue the existing assistant and confirmation engine; no parallel timetable or guidance system.

## Delivered implementation
- `substitute_needs`: read caller-authorized absences and affected periods, bound to the actual active published timetable for the selected school, year and date. Covered periods retain their original substitution identifier; uncovered count is explicit.
- `substitute_available`: the native `available_substitutes` procedure decides availability, including real-clock overlaps, active substitutions, teacher absences, unavailable periods and configured daily loads. Optional teacher-name filtering only narrows that result.
- `prepare_substitute_assign` / `prepare_substitute_cancel`: durable one-action previews validated through `assign_substitute` / `cancel_substitution` in a rolled-back subtransaction. The model cannot execute. The existing independent confirmation card executes the original procedure; no timetable slot, assignment or course owner is rewritten.
- `guidance_record`: native `edu_detail` + `edu_guidance_me`; exact school/year and counselor checks for cases. The model gets identity, revision, goals and session metadata, not assessment, statements, confidential plan, session notes or follow-up notes. Referral visibility remains the native limited teacher view.
- `prepare_guidance_referral_save`: creates or updates a draft/sent referral via `edu_save`. Preserve unedited native plan keys and counselor-owned fields; exact student identity/revision and native status restrictions remain in force.
- `prepare_guidance_session_save` / `prepare_guidance_session_record`: create an individual planned/completed session or record its outcome via the original procedures. A recorded session remains immutable. A single confirmation cannot cancel an entire group.
- `prepare_guidance_follow`: append a native goal/activity follow-up via `edu_case_follow`; exact revision and written progress evidence remain enforced. This does not rewrite previous follow-ups or infer progress from session attendance.

## Authority, freshness and confidentiality
- Same `sanad_academic_actions` engine: authenticated original actor, exact selected school/year, active registered synthetic sandbox, synthetic student/roster, no Wafeq connection, original expiration, row lock, native validation, snapshot equality and audit.
- Recheck native permissions during prepare and execute; role labels confer no access. Owner retains existing full guidance access. A vice principal may assign substitutes where `can_manage_school` already permits it; this does not permit changing the published base timetable or reading private guidance cases.
- Substitute snapshot includes the published timetable, original slot/absence, selected teacher, native available pool and same-day absences/substitutions. Guidance compares a fingerprint of the locked record/session/follow-up state, rather than retaining imported confidential plans in the preview table.
- Canonical procedures stay unchanged. Internal dispatch/display helpers are service-only and reachable only through the authenticated confirmation engine; no arbitrary procedure or administrative client is exposed to the model.
- Audit stores tool/actor/org/school/outcome/count only. Preview identity is rendered as actual student/teacher names, case number, subject, section, period and date. UI success requires readback of the exact substitution state, session identifiers or follow-up identifier, not merely existence of its parent case.

## Confirmed session-identity fault
The real Gemini run passed an appointment ID to `guidance_record`, which originally assumed every ID was an `edu_records` ID. The native `edu_detail` correctly refused the non-record ID; Gateway request `01a29cc4-71f1-7e93-8ec2-b86f6b930119` confirms the tool call and refusal (HTTP 200, unchanged Gemini). This is not a provider outage or missing session permission.

The reader now resolves appointment IDs through the original counselor-only `edu_guidance_agenda` in at-most-62-day windows of the explicit selected year, then calls native `edu_detail` for its parent case and rechecks exact school/year. It neither reads the session table with an administrative client nor returns agenda cases/notes outside the requested record. Non-counselors never enter this lookup. Returned case sessions are filtered to the same year. Two regression tests cover the authorized appointment identity and refusal without an agenda lookup.

## Acceptance (test backend, registered synthetic two-org fixture, fixture removed)
- scripts/sanad-services-e2e.ts: **55/55** on the final code. Populated active published timetable (2 slots, absence, busy teacher excluded, conflicting assignment refused); real Gemini prepared all six operations (assign, cancel, referral create and send, session save, session result, follow-up); each executed only through the independent confirmation and was read back; replay returned the original result with one row; base slot unchanged; teacher/foreign refused; vice keeps the existing can_manage_school substitute authority but cannot edit the base timetable or read the case; revoked vice/counselor fail at execution; stale revision and changed case refused; other branch refused; previews keep a fingerprint, not the plan; 0 sf_collections, 0 wf_operations.
- scripts/sanad-services-boundaries-e2e.ts: **9/9** (anonymous, another actor, other academic year, substitute becoming absent after preview => preview_stale, no active substitution, base slot unchanged).
- Browser on the local app with real Gemini: **11/11** (owner assigns a substitute from the card, counselor saves an appointment, no write before confirmation, no repeat button, 390px, no page errors); screenshots inspected.
- Unit 27/27 in 3 files; scoped ESLint clean; build OK.
- Earlier runs of the same script stopped at fixture setup three times (wrong org_school_save arguments, missing year structure allocation, wrong wf_operations column) and once on a wrong expectation that a vice principal cannot assign substitutes; the app rule was not changed. One run stopped at the session-result step (fault above).
- Not verified: the card wording change made after the browser run (Arabic status labels, duplicate field removal, HH:MM) was not re-run in the browser; group sessions; the owner's own account; real schools.

## Remaining final-stage scope
Base timetable editing for explicitly authorized users; existing student-data editing; reports and Excel/PDF export; comprehensive transport, HR and financial reading remain unimplemented in Sanad. Group session creation, guidance program writing and administrative duty scheduling are not added by these individual-session/substitution tools. Real-student execution and production activation remain closed.
