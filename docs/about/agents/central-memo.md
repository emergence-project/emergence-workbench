---
id: central-memo
card: feature
tier: core
status: active
definition: layout/agents
component: 중앙 대화
title: { ko: 중앙 메모, en: Central memo }
goal:
  ko: 사용자는 「앞으로 X는 Y로」 같은 오래 갈 규칙을 한 번 말하면, 중앙이 새 대화에서도 두 컴퓨터에서도 그 규칙을 따른다.
  en: The user states a lasting rule such as "from now on X is Y" once, and Central follows it in new conversations and on both computers.
summary:
  ko: 설정 › 에이전트 › 대화 기본 설정의 중앙 메모에 오래 갈 규칙을 적어 둡니다. 중앙은 새 대화를 열 때와 메모가 바뀐 뒤에 읽고, 사용자가 말한 규칙은 중앙이 직접 고쳐 적습니다. 개인 저장소가 있으면 두 컴퓨터가 같은 메모를 읽습니다.
  en: Keep lasting rules in the Central memo under Settings › Agents › Conversation defaults. Central reads it when a new conversation opens and after it changes, and writes rules the user states into it itself. With a personal repository, both computers read the same memo.
code:
  - apps/web/src/CentralMemoSettings.tsx
  - apps/server/src/agentCentral.ts
  - apps/server/src/centralBrief.ts
mcp: [memo_write]
---
<!-- ko -->
- **중앙 메모**(11/16): 설정 › 에이전트 › 대화 기본 설정의 중앙 메모에는 「앞으로 X는 Y로」 같은 오래 갈 규칙을 적어 둡니다. 사용자가 직접 고쳐도 됩니다.
- 중앙은 새 대화를 열 때와 메모가 바뀐 뒤에 메모를 읽습니다. 사용자가 대화에서 말한 규칙은 중앙이 직접 고쳐 적습니다(`memo_write`).
- 개인 저장소가 있으면 메모는 거기 있어, 두 컴퓨터가 같은 메모를 읽습니다.
- 중앙을 새로 시작할 때도 안내와 메모를 다시 붙입니다([이 대화 패널](#/about/agents/this-conversation)).
### 목적
- 대화가 바뀌거나 압축돼도 사용자가 정한 오래 갈 규칙을 중앙이 잊지 않게 합니다.
### 의도
- 규칙은 대화가 아니라 메모 한 곳에 두고, 중앙이 사용자의 말을 받아 적습니다. 메모는 맥마다가 아니라 개인 저장소에 하나입니다.
### 종결 조건
- 사용자는 중앙 메모를 실제 연구에 쓴다.
- 사용자는 대화에서 말한 규칙이 중앙 메모에 적힌 것을 본다.
- 사용자는 다른 컴퓨터의 중앙도 같은 규칙을 따르는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 오래 갈 규칙을 에이전트 지침 파일에만 두기로 할 때.
### 지킬 것
- 중앙은 새 대화를 열 때와 메모가 바뀐 뒤에 메모를 다시 읽습니다.
- 개인 저장소가 있으면 메모는 개인 저장소 하나에 둡니다.
### 결정
- **오래된 대화 정리와 함께 중앙 메모를 둔다.** (2026-11-16)
  - 출처: #448

<!-- en -->
- **Central memo** (11/16): in the Central memo under Settings › Agents › Conversation defaults, keep lasting rules such as "from now on X is Y". The user can edit it directly too.
- Central reads the memo when a new conversation opens and after the memo changes. Rules the user states in a conversation, Central writes into it itself (`memo_write`).
- With a personal repository the memo lives there, so both computers read the same memo.
- Starting Central fresh also attaches the brief and the memo again ([This conversation panel](#/about/agents/this-conversation)).
### Purpose
- Keep Central from forgetting the user's lasting rules when conversations change or get compacted.
### Intent
- Rules live in one memo, not in conversations, and Central writes down what the user says. There is one memo in the personal repository, not one per Mac.
### Done when
- The user actually uses the Central memo in their research.
- The user sees a rule they stated in a conversation written in the Central memo.
- The user sees Central on another computer follow the same rule.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to keep lasting rules only in the agent guide files.
### Keep
- Central reads the memo again when a new conversation opens and after the memo changes.
- With a personal repository, the memo lives there, in one place.
### Decisions
- **A Central memo comes with tidying old conversations.** (2026-11-16)
  - Source: #448
