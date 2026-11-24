---
name: git-atomic-workflow
description: User-authorized selective staging and coherent Conventional Commits.
---

# Atomic Git workflow

Follow [engineering discipline](../../rules/engineering-discipline.md).

- Stage or commit only when the user authorizes it. Inspect intended changes and preserve unrelated user work; never stage whole directories blindly.
- Define an atomic commit by a coherent working behavior. A secure database/API/UI cutover can belong together; do not force schema, API, and UI into individually broken commits.
- Use Conventional Commits: type(scope): imperative description. Common types are feat, fix, refactor, docs, test, and chore.
- Never add Co-Authored-By, Signed-off-by, or any AI attribution or session trailers to commit messages or PR descriptions. Keep messages concise and technical.
- PR descriptions and commit bodies follow [technical-writing](../technical-writing/SKILL.md).
- Reuse relevant completed verification and record its evidence. Do not mandate a build after every commit; run integrated checks at meaningful behavior boundaries.
