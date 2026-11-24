# Engineering discipline

Apply this rule to all implementation and review work.

- Ground assumptions in repository evidence. State material uncertainty and tradeoffs; ask only when the user must decide something the code cannot answer.
- Complete the requested scope end to end. Simplicity removes needless machinery, never requested behavior, authorization, validation, accessibility, or data integrity.
- Trace callers and fix root causes at the shared boundary. Preserve user edits; make surgical changes and remove only code made obsolete by the change.
- Reuse existing helpers and conventions, then language/platform features and installed dependencies before adding abstractions or dependencies. Prefer readable, boring code over shortest-code tricks.
- [ponytail](../skills/ponytail/SKILL.md) governs scope (YAGNI, reuse, no new dependencies). This rule governs readability, security, validation and verification, and wins when the two disagree.
- Define observable acceptance criteria before editing. Check important boundaries, transactional rollback, access loss, and unauthorized paths. Use a small number of high-value behavior/security tests and one integrated runtime flow; do not repeat builds after each file or add exhaustive wiring tests.
- Report only observed verification. Keep production data separate from isolated test fixtures and name missing runtime prerequisites explicitly.
- For authorized staging and commits, follow [git-atomic-workflow](../skills/git-atomic-workflow/SKILL.md).
