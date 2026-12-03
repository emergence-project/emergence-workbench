---
id: development
kind: norm
title: { ko: 개발 원칙, en: Development principles }
summary:
  ko: 앱을 고치는 에이전트가 지키는 원칙입니다. 사용자의 말과 승인, 허락 없이 고치지 않는 것, 일하는 법을 정합니다.
  en: The principles an agent keeps when it changes the app. They cover your words and approval, what is never changed without permission, and how the work is done.
---
<!-- ko -->
- 모든 에이전트가 지키는 작업 원칙은 저장소의 `AGENTS.md`에 있습니다. 이 절은 앱을 고치는 에이전트가 더 지키는 것입니다.
- **사용자의 말과 승인.**
  - 사용자의 결정은 지금 대화에서 사용자가 한 말입니다. 그 말이 원칙과 다르면 그 말을 따르고, 원칙을 고칠지 묻습니다.
  - 에이전트가 사용자의 말을 해석한 것은 잠정입니다. 해석한 것과 고른 것은 알립니다.
  - 방향 안에서는 에이전트가 스스로 정해 진행합니다. 방향이 없거나 원칙끼리 부딪히면 묻습니다.
  - 되돌릴 수 없는 일과 고위험 영역 합치기는 그때 사용자의 승인을 받습니다. 되돌릴 수 없는 일은 사용자의 글을 지우거나 덮어쓰기, 올리지 않은 작업 지우기, 비공개 내용 공개하기입니다.
  - 자동 작업에서 승인할 일을 만나면, 그 일만 보고에 남기고 나머지를 계속합니다.
- **허락 없이 고치지 않는 것.** 허락은 지금 대화에서 사용자가 그 변경을 하라고 한 말입니다.
  - 앱 소개 › 원칙
  - 실제 연구 저장소의 원고 · 노트 본문과 공유 라이브러리의 서식. 허락받아 고칠 때도 읽을 때 받은 hash를 `baseHash`로 보내, 바깥에서 고친 것을 덮어쓰지 않습니다.
  - 이 맥의 설정과 앱 폴더: `~/.config/research-workspace`(개인 저장소 포함), `~/.local/share/research-workspace/app`
- **일하는 법.**
  - 대화 · 문서 · PR 제목은 한국어로, 커밋 본문과 코드는 영어로 씁니다.
  - 고칠 파일의 소개 절을 `pnpm agent:about <파일>`로 먼저 읽습니다. 구현을 바꾸면 같은 PR에서 그 절을 고치고, 소개와 다른 구현을 찾으면 어느 쪽이 맞는지 묻습니다. 소개만 보고 구현이 있다고 말하지 않습니다.
  - 올리기 전에 `pnpm type-check` · `pnpm test`를 돌리고, 화면을 바꿨으면 `pnpm shots`도 돌립니다. 올리고 합치는 차례는 [관리 방침](#/about/building)에 있습니다.
  - 에이전트가 만든 셸 명령을 실제로 돌릴 때는 `pnpm agent:contained`로만 돌립니다.
  - 화면의 「흐름」은 코드 · 파일 · API에서 `problem`입니다.
  - 관리자의 개인 규칙(`~/.config/research-workspace/personal/CLAUDE.md`)이 있으면 이 절 다음에 읽습니다. 다르면 개인 규칙을 따릅니다.
<!-- en -->
- The working principles every agent keeps are in the repository's `AGENTS.md`. This section adds what an agent keeps when it changes the app.
- **Your words and approval.**
  - Your decision is what you said in the current conversation. When it differs from a principle, the agent follows your words and asks whether to change the principle.
  - The agent's reading of your words is provisional. It tells you how it read them and what it chose.
  - Within the direction you set, the agent decides and goes ahead. When there is no direction or principles conflict, it asks.
  - Anything that cannot be undone, and merging a high-risk area, needs your approval at that time. Things that cannot be undone are deleting or overwriting your writing, deleting work that was not pushed, and making private content public.
  - When an automatic job meets something that needs approval, it leaves only that in its report and goes on with the rest.
- **Never changed without permission.** Permission is your words in the current conversation asking for that change.
  - About › Principles
  - The body of manuscripts and notes in a real research repository, and the shared library's formats. Even with permission, the agent sends the hash it read as `baseHash` so it never overwrites a change made elsewhere.
  - This Mac's settings and app folder: `~/.config/research-workspace` (including the personal repository) and `~/.local/share/research-workspace/app`
- **How the work is done.**
  - Conversations, documents and PR titles are in Korean; commit bodies and code are in English.
  - The agent first reads the About section of the file it changes with `pnpm agent:about <file>`. When it changes the implementation, it updates that section in the same PR; when it finds an implementation that differs from About, it asks which one is right. It never says something is implemented from About alone.
  - Before pushing, it runs `pnpm type-check` and `pnpm test`, and `pnpm shots` when a screen changed. The steps to push and merge are in [How changes land](#/about/building).
  - Shell commands an agent generated are run for real only through `pnpm agent:contained`.
  - "Flow" on screen is `problem` in code, files and APIs.
  - If the maintainer's personal rules (`~/.config/research-workspace/personal/CLAUDE.md`) exist, the agent reads them after this section. Where they differ, the personal rules win.
