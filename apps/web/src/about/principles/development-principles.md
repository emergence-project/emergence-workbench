---
id: development
kind: norm
title: { ko: 개발 원칙, en: Development principles }
summary:
  ko: 앱을 고치는 에이전트가 지키는 원칙입니다. 사용자의 말과 승인, 허락 없이 고치지 않는 것, 일하는 법을 정합니다.
  en: The principles an agent keeps when it changes the app. They cover the user's words and approval, what is never changed without permission, and how the work is done.
source: app-guide/rules/development.md
---
<!-- ko -->
<!-- en -->
- This is what an agent keeps when it changes the app.
- **The user's words and approval.**
  - The user's decision is what the user said in the current conversation. When it differs from a principle, the agent follows those words and asks whether to change the principle.
  - The agent's reading of the user's words is provisional. It tells the user how it read them and what it chose.
  - Within the direction the user set, the agent decides and goes ahead. When there is no direction or principles conflict, it asks.
  - When to ask, and what git cannot undo, follow the core principles (`.agents/rules/working.md`).
- **Never changed without permission.** Permission is the user's words in the current conversation asking for that change. A PR that changes these paths quotes them on a `허락:` line in its description.
  - The guidance source (principles, skills, this list), About › Principles and the frozen copy of in-app guidance: `.agents/`, `apps/web/src/about/principles/`, `app-guide/`
  - The top goals of the work and the guide files: `.agents/goals/`, `AGENTS.md`, `CLAUDE.md`
  - CI and check scripts, the ask rules and the skills link: `.github/`, `scripts/ci/`, `.claude/`
  - This Mac's settings (personal repository, the user's principles) and app folder: `~/.config/research-workspace/`, `~/.local/share/research-workspace/app/`
  - The body of manuscripts and notes in a real research repository, and the shared library's formats. Even with permission, the agent sends the hash it read as `baseHash` so it never overwrites a change made elsewhere.
- **How the work is done.**
  - Before starting, the agent reads the development status (the app tool `dev_status`, or `pnpm agent:dev-status` outside the app).
  - Conversations, documents and PR titles are in Korean; commit bodies and code are in English.
  - The agent first reads the About section of the file it changes with `pnpm agent:about <file>`. When it changes the implementation, it updates that section in the same PR; when it finds an implementation that differs from About, it asks which one is right. The About is the source of truth; `docs/` holds the details. It never says something is implemented from About alone.
  - When the About section it changes is still "not moved yet", the agent moves it to the new format in the same PR. The agent drafts the purpose and intent, and asks the user in that conversation when they are not clear.
  - Before pushing, it runs `pnpm type-check` and `pnpm test`, and `pnpm shots` when a screen changed. The steps to push and merge are in the skill `rw-pr` (`.agents/skills/rw-pr/SKILL.md`).
  - Checks that really run shell commands generated or combined at random (fuzzers, reviews of command checks) go only through `pnpm agent:contained` (the skill `rw-contained`). Ordinary commands the agent types while working (`git`, `cat`, and so on) run as usual.
  - "Flow" on screen is `problem` in code, files and APIs.
