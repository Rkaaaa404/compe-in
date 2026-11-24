# Project skills

One shared skill set for **omp**, **agy** (Antigravity) and **Claude Code**.

- omp and agy read `.agents/skills/` and `.agents/rules/` directly.
- Claude Code reads `.claude/skills/`, which is a local directory junction to this folder. `.claude/` is gitignored, so recreate the junction on a new clone: `cmd /c mklink /J .claude\skills .agents\skills`.
- omp also scans `.claude/skills/`. It deduplicates by name, so the junction doesn't load skills twice.

[`rules/engineering-discipline.md`](../rules/engineering-discipline.md) applies to all work. Most pstack skills set `disable-model-invocation: true`, so they load only when you call them, such as `/poteto-mode` or `/unslop`.

## Project skills (this repo)

| Skill | Use for |
|---|---|
| `nextjs-supabase` | Any Next.js 16, RSC or Supabase change |
| `tailwind-ui-design` | Styling and UI; the authority on project tokens |
| `ai-sdk-gemini` | Chat, extraction and refine-description AI code |
| `git-atomic-workflow` | Staging, commits and PRs (the only git skill) |

## Added skills

| Skill | Source | Use for |
|---|---|---|
| `ponytail` | ponytail | Scope control on every coding task: YAGNI, reuse, no new dependencies |
| `impeccable` | pbakaus/impeccable | Design critique, polish, audit and new UI surfaces. Runs `scripts/impeccable`, which downloads its binary on first use |
| `fast-anything` | EL4CTEO/fast-anything | Porting CPU-hot pure functions to Rust. Needs the CLI and rustup, which aren't installed |
| `poteto-mode`, `poteto-help`, `setup-pstack` | pstack (backnotprop mirror) | pstack's working style and playbooks, help, and model setup |
| `principle-*` (24) | pstack | Principles that `poteto-mode` cites |
| `architect`, `arena`, `swarm`, `interrogate`, `blast-radius` | pstack | Design-first coding, parallel attempts, adversarial review, change impact |
| `how`, `why`, `teach`, `bro`, `in-your-own-words`, `ketchup`, `sharpen` | pstack | Explanations and catch-ups |
| `tdd`, `typescript-best-practices`, `no-comments`, `correct`, `benchmark-checklist` | pstack | Code quality and verification |
| `unslop`, `technical-writing` | pstack | Prose, docs, PR and commit text |
| `figure-it-out`, `show-me-your-work`, `reflect` | pstack | Large or unattended runs, decision logs, lessons learned |
| `diagnosing-bugs` | mattpocock/skills | Hard bugs and performance regressions |
| `codebase-design`, `domain-modeling` | mattpocock/skills | Module interfaces, glossary and ADRs |
| `grilling`, `grill-with-docs` | mattpocock/skills | Stress-testing a plan |
| `research`, `handoff`, `writing-for-agents` | mattpocock/skills | Source research, agent handoffs, editing skills and AGENTS.md |

## Curation decisions

- **Duplicates.** `tdd` and `teach` existed in both packs; the pstack versions are kept. `grill-me` is dropped in favour of `grilling`. `wait-what` is dropped in favour of `bro`. `prototype`, `pr` and `retro` are dropped because poteto-mode's playbooks and `technical-writing`/`reflect` cover them. `code-review` is dropped because it clashes with Claude Code's built-in `/code-review`.
- **Single-harness or unused tooling.** Dropped:
  - Matt Pocock's issue-tracker flow (`setup-matt-pocock-skills`, `to-spec`, `to-tickets`, `triage`, `wayfinder`, `implement*`, `ask-matt`).
  - The Claude-only hook installer (`git-guardrails-claude-code`), and `setup-pre-commit`, `wizard` and the course or in-progress skills.
  - From pstack: `make-bot-ui`, `ketchup-video`, `statechart` (TLA+), the verification-skill generators, `automate-me`, `recall` and the benny automations.
  - Codex-only `agents/openai.yaml` and `.toml` subagent files.
- **Precedence.** `engineering-discipline` beats `ponytail` on readability and safety, and `ponytail` decides scope. Project tokens in `tailwind-ui-design` beat impeccable's generic visual advice. Under `/poteto-mode`, its reply rules apply.
- Licenses for third-party skills are in [`../licenses/`](../licenses/).
