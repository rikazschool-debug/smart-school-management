# Banking gateway rules
- bank_*, banks, verified_payer_accounts are RPC-only: no browser table grants. Why: bank data and approval states must not be readable or writable from the UI.
- A bank transaction is never a payment; payments come only from the existing sf_collect flow after accountant approval. Why: one finance ledger, Wafeq stays the accounting authority.
- bank_collection_links is the single authority for one payment ↔ one bank transaction. Why: prevents double collection across allocation and manual-match paths.
- Transaction identity = bank id, then bank ref per account and direction; never amount/date/payer. Missing both = kept for review (needs_review). Why: two real transfers can share amount and date.
- Status changes go through _bank_step_ok transitions; original transaction data is immutable; deletes only under rikaz.bank_purge as postgres for test cleanup.
- Real SNB/Al Rajhi adapters are written only from official bank documents (phases 9–10). Tests: scripts/bank-foundation-db-test.sql (rolled back), scripts/bank-access-e2e.ts, src/test/banking-gateway.test.ts.
