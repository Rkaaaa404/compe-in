---
name: git-atomic-workflow
description: "Git discipline, Conventional Commits specification, and atomic staged commit workflows. Enforces incremental, thematic commits for large changesets rather than hasty, monolithic commits."
---

# Git Atomic Workflow & Staged Commit Discipline

Engineering protocol and version control standards for developers and AI agents.

---

## 1. Core Rule: Incremental, Atomic Staging

> **"Commits must be staged and committed incrementally for large updates, not uploaded or committed all at once."**

Monolithic commits ("mega-commits" that bundle schema changes, API routes, UI components, configs, and docs into a single diff) are strictly forbidden. Large updates must be decomposed into logically isolated, thematic commits.

### Chunking Strategy for Large Updates:
When facing multiple modified or untracked files across the repository:
1. **Stage 1: Database & Schemas** (`schema.sql`, database migrations, type declarations, DB clients).
2. **Stage 2: Backend Logic & Services** (API route handlers, query helpers, external SDK integrations).
3. **Stage 3: UI Components & Views** (React components, App Router pages, Tailwind styling).
4. **Stage 4: Scripts & Verification Tooling** (seed scripts, scrapers, automated test scripts).
5. **Stage 5: Documentation & Configuration** (`README.md`, profile dossiers, `.env.example`, rules).

---

## 2. Conventional Commits Specification

Every commit message must strictly comply with the [Conventional Commits v1.0.0](https://www.conventionalcommits.org/) format:

```text
<type>(<optional-scope>): <imperative short description in lowercase>

[optional body: why the change was made and key technical details]

[optional footer: breaking changes or reference issue numbers]
```

### Commit Types:
- **`feat`**: Introduces a new feature or user-facing capability.
- **`fix`**: Patches a bug or resolves an unexpected runtime failure.
- **`refactor`**: Code restructuring without altering external functionality or API contracts.
- **`docs`**: Documentation-only updates, README, markdown dossiers, or user guides.
- **`style`**: Formatting, whitespace, or punctuation changes that do not affect code semantics.
- **`perf`**: Performance optimizations, latency reduction, or memory footprint minimization.
- **`test`**: Adding missing tests, integration scripts, or verification suites.
- **`chore`**: Maintenance of non-code artifacts (dependencies, `.gitignore`, license, build configs).

---

## 3. Operational Workflow

### Step 1: Review Working Tree Diff
```bash
git status -s
git diff --stat
```

### Step 2: Selective Staging by Domain
```bash
# Example Stage 1: Data & DB
git add src/lib/schema.sql src/lib/db.ts
git commit -m "feat(db): update database schema and query helpers"

# Example Stage 2: API & Services
git add src/app/api/
git commit -m "feat(api): implement scholarship search and chat endpoints"

# Example Stage 3: UI & Pages
git add src/components/ src/app/beasiswa/
git commit -m "feat(ui): add filter bar and scholarship cards"
```

### Step 3: Verification Checkpoints
Between every atomic commit:
- Verify that the build remains healthy (`npm run build` or `tsc --noEmit`).
- Ensure each commit is self-contained and leaves the repository in a deployable, runnable state.
