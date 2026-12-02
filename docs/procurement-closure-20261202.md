# Procurement closure — Dec 2 2026 (test DB czoaudsfbinpkwqsmhrd only)
1. pc-e2e check 26 — passed after the fix. The expectation was out of date: the test was written Nov 3; since migration 20261110085714, _perm_owner treats platform_admins as org owner (approved rule: platform admins act as org owner). Platform admin reads custody like the system manager; students still have no capabilities. pc-e2e 32/32.
2. English for new screens (src/i18n/ws32.ts) — passed: LTR, English labels/log/status/print, user text kept as entered, switch back to RTL (pc3-closure-journey F1–F2).
3. Title — passed after the fix: display-only pcTitle(caps) — create→مسؤول المشتريات, approve→معتمد مالي, disburse→منفذ صرف, else محاسب; permissions unchanged (A1–A2, src/test/pc-title.test.ts).
4. Print/PDF of approved 350 request — passed: number, status, lines 100+250, total 350, approver+date, deleted 300 listed separately and in log, excluded from total (D1–D3).
5. Payment — passed after the fix: branch disbursers could pay but not open approved requests; added _pc_disb_payer read on approved requests. Refused before approval, refused for accountant/requester, double-click → one payment, repeat refused (E1–E4).
6. Custody form supplier VAT (B1) and purchase shown once in recorded invoices (C1) — passed.
Scripts: scripts/pc3-browser-fixture.ts, scripts/pc3-journey.py (13/13), scripts/pc3-closure-journey.py (13/13), scripts/pc3-e2e.ts (12/12).
