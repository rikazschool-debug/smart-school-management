# Banking administration UI
- The financial MOCK-account creation action appears only in the configured test backend and uses the existing owner-checked `bank_account_save` RPC.
- Fix provider to MOCK, set `synthetic=true`, keep guardian visibility off, and never configure a bank connection or send external transactions from this path.