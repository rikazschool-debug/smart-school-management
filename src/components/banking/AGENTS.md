# Banking administration UI
- The financial MOCK-account creation action appears only in the configured test backend and uses the existing owner-checked `bank_account_save` RPC.
- Fix provider to MOCK, set `synthetic=true`, keep guardian visibility off, and never configure a bank connection or send external transactions from this path.
- Test-path edits use owner-checked account RPCs with persisted readback; explicit private owner authorization scopes only active MOCK accounts on the verified test database. Never change global readiness or posting flags from this control.
- Remount banking sections on organization changes and provide explicit filter reset/refetch; never carry a prior organization's filters or open account dialogs into the next scope.
- Owner-authorized MOCK execution has its own private default-off per-account flag; gate/capabilities require the current org owner and leave global readiness off. Linking alone never activates execution. Why: one approved test must not open legacy scopes or accountants by default.
