# Management policy

- **How changes land.** Make changes on a `claude/…` or `codex/…` branch and open a PR. A PR that is not high-risk gets auto-merge, so GitHub merges it once CI is green on the last commit. The detailed steps and the high-risk areas are in the skill `rw-pr` (`.agents/skills/rw-pr/SKILL.md`).
  - Check work in progress in the development example mode (`pnpm dev`).
- **Open PRs first.** Before starting, look at the open PRs. If an open PR changes the same files, say so first.
- **The public repository's boundary.** Do not put real research names, people's names, personal email addresses or local paths in PR, commit or issue text, or in public files (tests and doc examples included). Use general wording such as '실제 저장소' (a real repository).
- **Always doubt the rules.** Record agent rules and experimental features in the app About (소개)'s agent rules (`apps/web/src/about/rules/`) and experiments (`apps/web/src/about/research/`), with their evidence and a date to look again. If one has no effect, leave the reason and lift it.
