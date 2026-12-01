# properties rules
- Properties (pr_*): RPC-only register; owner writes (pr_save/pr_archive, archive never deletes), readers = owner or maint_school view (_pr_can_read); every change appends pr_events. Why: one accountable writer with history.
