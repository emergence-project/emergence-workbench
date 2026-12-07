---
id: development
kind: norm
title: { ko: 개발 원칙, en: Development principles }
summary:
  ko: 앱을 고치는 에이전트가 지키는 원칙입니다. 사용자의 말과 승인, 허락 없이 고치지 않는 것, 일하는 법을 정합니다.
  en: The principles an agent keeps when it changes the app. They cover the user's words and approval, what is never changed without permission, and how the work is done.
source: .agents/rules/development.md
---
<!-- ko -->
<!-- en -->
- This app (Emergence Workbench) is a workbench where researchers and AI agents do research together in the same repositories, keeping only knowledge and grounds that a person has verified, and building them into new findings. This section is what an agent keeps when it changes the app.
- **The user's words and approval.**
  - The user's decision is what the user said in the current conversation. When it differs from a principle, the agent follows those words and asks whether to change the principle.
  - The agent's reading of the user's words is provisional. It tells the user how it read them and what it chose.
  - Within the direction the user set, the agent decides and goes ahead. When there is no direction or principles conflict, it asks.
  - When to ask, and what git cannot undo, follow the [working principles](#/about/principles).
- **Never changed without permission.** Permission is the user's words in the current conversation asking for that change. A PR that changes these paths quotes them on a `허락:` line in its description.
  - The guidance source (principles, skills, this list) and About › Principles: `.agents/`, `apps/web/src/about/principles/`
  - The top goals of the work and the guide files: `goals/`, `AGENTS.md`, `CLAUDE.md`
  - CI and check scripts, the ask rules and the skills link: `.github/`, `scripts/ci/`, `.claude/`
  - This Mac's settings (personal repository, the user's principles) and app folder: `~/.config/research-workspace/`, `~/.local/share/research-workspace/app/`
  - The body of manuscripts and notes in a real research repository, and the shared library's formats. Even with permission, the agent sends the hash it read as `baseHash` so it never overwrites a change made elsewhere.
- **How the work is done.**
  - Before starting, the agent reads `STATUS.md` (the current state and to-dos) at the top of the repository.
  - Conversations, documents and PR titles are in Korean; commit bodies and code are in English.
  - The agent first reads the About section of the file it changes with `pnpm agent:about <file>`. When it changes the implementation, it updates that section in the same PR; when it finds an implementation that differs from About, it asks which one is right. The About is the source of truth; `docs/` holds the details. It never says something is implemented from About alone.
  - Before pushing, it runs `pnpm type-check` and `pnpm test`, and `pnpm shots` when a screen changed. The steps to push and merge are in [Pull requests and merging](#/about/building/pull-requests).
  - Checks that really run shell commands generated or combined at random (fuzzers, reviews of command checks) go only through `pnpm agent:contained` ([Running generated commands](#/about/building/generated-commands)). Ordinary commands the agent types while working (`git`, `cat`, and so on) run as usual.
  - "Flow" on screen is `problem` in code, files and APIs.
