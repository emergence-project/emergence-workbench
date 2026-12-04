---
id: development
kind: norm
title: { ko: 개발 원칙, en: Development principles }
summary:
  ko: 앱을 고치는 에이전트가 지키는 원칙입니다. 사용자의 말과 승인, 허락 없이 고치지 않는 것, 일하는 법을 정합니다.
  en: The principles an agent keeps when it changes the app. They cover your words and approval, what is never changed without permission, and how the work is done.
---
<!-- ko -->
- 이 앱(Emergence Workbench)은 연구자와 AI 에이전트가 같은 저장소에서 함께 연구하며, 사람이 검증한 지식과 근거만 쌓아 새로운 발견으로 이어 가는 작업대입니다. 이 절은 앱을 고치는 에이전트가 지키는 것입니다.
- 사용자가 모든 에이전트에게 바라는 원칙은 사용자 원칙(설정 › 공통 규칙)에 있습니다. Claude Code · Codex는 사용자 파일(`~/.claude/CLAUDE.md` · `~/.codex/AGENTS.md`)로 받습니다.
- **사용자의 말과 승인.**
  - 사용자의 결정은 지금 대화에서 사용자가 한 말입니다. 그 말이 원칙과 다르면 그 말을 따르고, 원칙을 고칠지 묻습니다.
  - 에이전트가 사용자의 말을 해석한 것은 잠정입니다. 해석한 것과 고른 것은 알립니다.
  - 방향 안에서는 에이전트가 스스로 정해 진행합니다. 방향이 없거나 원칙끼리 부딪히면 묻습니다.
  - 묻는 때와 git으로 되돌릴 수 없는 일은 [작업 원칙](#/about/principles)을 따릅니다.
- **허락 없이 고치지 않는 것.** 허락은 지금 대화에서 사용자가 그 변경을 하라고 한 말입니다.
  - 앱 소개 › 원칙
  - 실제 연구 저장소의 원고 · 노트 본문과 공유 라이브러리의 서식. 허락받아 고칠 때도 읽을 때 받은 hash를 `baseHash`로 보내, 바깥에서 고친 것을 덮어쓰지 않습니다.
  - 이 맥의 설정과 앱 폴더: `~/.config/research-workspace`(개인 저장소 포함), `~/.local/share/research-workspace/app`
- **일하는 법.**
  - 일을 시작하기 전에 저장소 맨 위의 `STATUS.md`(지금 상황과 할 일)를 읽습니다.
  - 대화 · 문서 · PR 제목은 한국어로, 커밋 본문과 코드는 영어로 씁니다.
  - 고칠 파일의 소개 절을 `pnpm agent:about <파일>`로 먼저 읽습니다. 구현을 바꾸면 같은 PR에서 그 절을 고치고, 소개와 다른 구현을 찾으면 어느 쪽이 맞는지 묻습니다. 소개만 보고 구현이 있다고 말하지 않습니다.
  - 올리기 전에 `pnpm type-check` · `pnpm test`를 돌리고, 화면을 바꿨으면 `pnpm shots`도 돌립니다. 올리고 합치는 차례는 [PR과 합치기](#/about/building/pull-requests)에 있습니다.
  - 에이전트가 만든 셸 명령을 실제로 돌릴 때는 `pnpm agent:contained`로만 돌립니다([생성한 명령 돌리기](#/about/building/generated-commands)).
  - 화면의 「흐름」은 코드 · 파일 · API에서 `problem`입니다.
  - 관리자의 개인 규칙(`~/.config/research-workspace/personal/CLAUDE.md`)이 있으면 이 절 다음에 읽습니다. 다르면 개인 규칙을 따릅니다.
<!-- en -->
- This app (Emergence Workbench) is a workbench where researchers and AI agents do research together in the same repositories, keeping only knowledge and grounds that a person has verified, and building them into new findings. This section is what an agent keeps when it changes the app.
- The principles you want every agent to keep are your principles (Settings › Common rules). Claude Code and Codex receive them through their user files (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`).
- **Your words and approval.**
  - Your decision is what you said in the current conversation. When it differs from a principle, the agent follows your words and asks whether to change the principle.
  - The agent's reading of your words is provisional. It tells you how it read them and what it chose.
  - Within the direction you set, the agent decides and goes ahead. When there is no direction or principles conflict, it asks.
  - When to ask, and what git cannot undo, follow the [working principles](#/about/principles).
- **Never changed without permission.** Permission is your words in the current conversation asking for that change.
  - About › Principles
  - The body of manuscripts and notes in a real research repository, and the shared library's formats. Even with permission, the agent sends the hash it read as `baseHash` so it never overwrites a change made elsewhere.
  - This Mac's settings and app folder: `~/.config/research-workspace` (including the personal repository) and `~/.local/share/research-workspace/app`
- **How the work is done.**
  - Before starting, the agent reads `STATUS.md` (the current state and to-dos) at the top of the repository.
  - Conversations, documents and PR titles are in Korean; commit bodies and code are in English.
  - The agent first reads the About section of the file it changes with `pnpm agent:about <file>`. When it changes the implementation, it updates that section in the same PR; when it finds an implementation that differs from About, it asks which one is right. It never says something is implemented from About alone.
  - Before pushing, it runs `pnpm type-check` and `pnpm test`, and `pnpm shots` when a screen changed. The steps to push and merge are in [Pull requests and merging](#/about/building/pull-requests).
  - Shell commands an agent generated are run for real only through `pnpm agent:contained` ([Running generated commands](#/about/building/generated-commands)).
  - "Flow" on screen is `problem` in code, files and APIs.
  - If the maintainer's personal rules (`~/.config/research-workspace/personal/CLAUDE.md`) exist, the agent reads them after this section. Where they differ, the personal rules win.
