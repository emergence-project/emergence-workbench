---
id: picking-up
card: feature
tier: core
status: active
definition: layout/agents
component: 앱 밖의 연결
title: { ko: 에이전트가 이어받기, en: Agents picking up the work }
goal:
  ko: 앱 밖의 에이전트도 STATUS.md와 앱 소개를 먼저 읽고 지금 상황과 규칙을 알고 일을 이어받는다.
  en: Agents outside the app read STATUS.md and the About first, and pick up the work knowing the current state and the rules.
summary:
  ko: 앱은 각 프로젝트의 workbench/STATUS.md에 요약을 쓰고, 에이전트는 이것을 먼저 읽습니다. 맡긴 일의 규칙은 한 파일에 있고, 앱 소개는 MCP about 도구와 pnpm agent:about으로 건넵니다. 폰 · iPad에서는 같은 웹 화면을 엽니다.
  en: The app writes a summary to each project's workbench/STATUS.md, and agents read it first. The rules for delegated work live in one file, and the About is handed over through the MCP about tool and pnpm agent:about. On a phone or iPad the user opens the same web screen.
code:
  - apps/server/src/aboutGuide.ts
  - packages/core/src/about-guide.ts
---
<!-- ko -->
- **STATUS.md**: 앱이 각 프로젝트의 `workbench/STATUS.md`에 요약(정본 위치, 작업 목록, 원고와 마지막 컴파일, 최근 7일)을 씁니다. 에이전트는 이것을 먼저 읽습니다. 정본은 아닙니다.
- **맡긴 일의 규칙**: 종결 조건이 있는 지시의 규칙은 `docs/agent-delegated-work.md` 하나이고, 각 `STATUS.md` 머리의 안내 줄 하나가 그것을 가리킵니다. 결과를 만든 에이전트는 자기 결과를 승인하지 않습니다.
- 앱 없이도 `pnpm agent:status <연구 저장소 폴더>`로 같은 요약(할 일 · 질문 · 지시 · 검토 대기 · 최근 기록)을 봅니다.
- **앱 소개 건네기**(11/27): 이 소개가 앱의 정본이라 에이전트가 기능을 고치거나 쓰기 전에 그 절을 읽게 합니다. 12/9부터 소개는 고정이라, 건넨 절은 읽기만 하고 고치지 않습니다. 동작이 절과 달라지면 보고에 적습니다(앱 고치기 프롬프트 · `app_submit` · 소개 훅이 그렇게 말합니다).
  - 앱 밖 에이전트는 MCP `about` 도구로, 저장소에서는 `pnpm agent:about <파일 · 절>`로 고칠 파일을 구현으로 적은 절(요약 · 지금 동작 · 지킬 것 · 결정 · 구현 파일)을 받습니다.
  - 앱 고치기 대화는 에이전트가 파일을 읽거나 고치면 앱이 그 파일의 절 요약과 지킬 것을 한 번씩 덧붙여 건넵니다.
  - 아직 `.md`로 바꾼 절만 건네고, 쓸모는 실험으로 지켜봅니다.
- **폰 · iPad**: 따로 된 앱 없이 이 웹 화면을 엽니다. 설정 › 고급 › 폰에서 보기의 주소(QR)로 연 화면을 홈 화면에 더하면 앱처럼 열리고(`apps/web/public/manifest.webmanifest`), 기록도 앱 서버의 API로 읽고 씁니다.
### 목적
- 어느 에이전트가 이어받아도 지금 상황, 맡긴 일의 규칙, 기능의 설명을 같은 곳에서 먼저 읽게 합니다.
### 의도
- STATUS.md는 요약이고 정본이 아닙니다. 규칙은 한 파일에 두고 STATUS.md는 그것을 가리키기만 합니다. 앱 소개는 고칠 파일에 맞는 절만 건네 짧게 둡니다.
### 종결 조건
- 사용자는 앱 밖 에이전트에게 일을 맡길 때 STATUS.md와 앱 소개를 실제로 쓴다.
- 에이전트는 기능을 고치기 전에 그 파일의 소개 절을 받아 읽는다.
- 사용자는 폰 · iPad에서 같은 웹 화면으로 기록을 읽고 쓴다.
### 범위 밖
- 폰 · iPad용 따로 된 앱. 같은 웹 화면을 홈 화면에 더해 씁니다.
### 중단 조건
- 앱 소개 건네기가 실험에서 쓸모가 없다고 판단되면 그 부분을 풉니다.
### 지킬 것
- STATUS.md는 요약입니다. 정본으로 쓰지 않습니다.
- 맡긴 일의 규칙은 `docs/agent-delegated-work.md` 한 곳에만 둡니다.
- 결과를 만든 에이전트는 자기 결과를 승인하지 않습니다.
- 앱 소개는 `.md`로 바꾼 절만 건넵니다.
### 결정
- **STATUS.md에 노트 상태와 편집 규칙을 보이고 에이전트가 먼저 읽게 한다.** (2026-10-10)
  - 출처: #49
- **공통 연구 규칙을 STATUS.md와 MCP rules 도구에 보인다.** (2026-10-15)
  - 출처: #97
- **폰은 따로 된 앱 없이 같은 웹 화면을 홈 화면에 더해 쓴다.** (2026-10-31)
  - 출처: #342
- **에이전트가 앱 소개를 읽게 pnpm agent:about · MCP about 도구 · 앱 고치기 대화에 관련 절 건네기를 둔다.** (2026-11-27)
  - 까닭: 소개가 앱의 정본이라 고치기 전에 읽어야 합니다.
  - 출처: #772

<!-- en -->
- **STATUS.md**: the app writes a summary (where the sources of truth are, task list, manuscript and last compile, last 7 days) to each project's `workbench/STATUS.md`. Agents read this first. It is not a source of truth.
- **Rules for delegated work**: the rules for instructions with completion criteria are in one file, `docs/agent-delegated-work.md`, and one note line at the head of each `STATUS.md` points to it. The agent that produced a result does not approve its own result.
- Without the app, `pnpm agent:status <research repository folder>` shows the same summary (to-dos · questions · instructions · awaiting review · recent records).
- **Handing agents the About** (11/27): the About is the app's source of truth, so agents read a feature's section before changing or using it. From 12/9 the About is frozen, so a handed section is read but not edited; when behavior departs from it, the agent says so in its report (as the Fix-the-app prompt, `app_submit` and the About hook say).
  - Agents outside the app get it from the MCP `about` tool, and in the repository from `pnpm agent:about <file · section>`: the sections whose implementation covers that file (summary · how it works · keep · decisions · files).
  - In a Fix-the-app conversation, when the agent reads or edits a file, the app adds that file's section summary and keep list once.
  - Only sections already converted to `.md` are handed over, and whether it helps is watched as an experiment.
- **Phone · iPad**: there is no separate app; the user opens this web screen. Open the address (QR) from Settings › Advanced › On your phone and add it to the home screen to open it like an app (`apps/web/public/manifest.webmanifest`), and records are read and written through the app server's API.
### Purpose
- Whichever agent picks up the work reads the current state, the rules for delegated work and the feature's description in the same places first.
### Intent
- STATUS.md is a summary, not a source of truth. The rules live in one file and STATUS.md only points to it. The About hands over only the sections that fit the file being changed, so it stays short.
### Done when
- The user actually uses STATUS.md and the About when they hand work to agents outside the app.
- Agents receive and read the About section of a file before changing it.
- The user reads and writes records from a phone or iPad on the same web screen.
### Out of scope
- A separate phone or iPad app. The user adds the same web screen to the home screen.
### Stop when
- If handing over the About proves useless in the experiment, that part is removed.
### Keep
- STATUS.md is a summary. It is not used as a source of truth.
- The rules for delegated work live only in `docs/agent-delegated-work.md`.
- The agent that produced a result does not approve its own result.
- Only sections converted to `.md` are handed over.
### Decisions
- **STATUS.md shows note states and editing rules, and agents read it first.** (2026-10-10)
  - Source: #49
- **The common research rules show in STATUS.md and the MCP rules tool.** (2026-10-15)
  - Source: #97
- **The phone has no separate app; the user adds the same web screen to the home screen.** (2026-10-31)
  - Source: #342
- **pnpm agent:about, the MCP about tool and handing related sections to Fix-the-app conversations let agents read the About.** (2026-11-27)
  - Why: the About is the app's source of truth, so it must be read before changing anything.
  - Source: #772
