---
id: management
kind: norm
title: { ko: 관리 방침, en: How changes land }
summary:
  ko: 브랜치 → PR → CI → 합치기. 시작하기 전에 열린 PR을 보고, 공개 저장소에는 개인 정보를 쓰지 않습니다.
  en: Branch, PR, CI, merge. Look at open PRs before starting, and keep anything personal out of the public repository.
source: app-guide/rules/management.md
---
<!-- ko -->
<!-- en -->
- **How a change lands.** Work on a `claude/…` or `codex/…` branch and open a PR. A PR outside the high-risk areas gets auto-merge, so GitHub merges it when CI is green on the last commit. The detailed steps and the high-risk areas are in the skill `rw-pr` (`.agents/skills/rw-pr/SKILL.md`).
  - Work in progress is checked in the development sample mode (`pnpm dev`).
- **Open PRs first.** Before starting, look at the open PRs. If one changes the same files, say so first.
- **The public boundary.** No real research names, people's names, personal emails or local paths in PRs, commits, issues or public files (tests and doc examples included); use general words such as "a real repository".
- **Rules are always in doubt.** Agent rules and experiments are listed with their reason and review date in the About pages Agent rules (`apps/web/src/about/rules/`) and Experiments (`apps/web/src/about/research/`), and are lifted with a recorded reason when they do not help.
