---
id: flow-exceptions
card: feature
tier: default
status: stopped
definition: ext/flow
title: { ko: 흐름의 예외, en: Flow exceptions }
goal:
  ko: 사용자는 흐름의 규칙대로 되지 않은 일을 한 줄씩 모아 보고, 그것을 근거로 흐름의 구조를 다시 정한다.
  en: The user sees, one line each, where the flow's rules did not fit, and decides the flow's structure again from them.
summary:
  ko: 흐름의 규칙대로 되지 않은 일을 한 줄씩 모읍니다. 앱이 규칙으로 거절한 요청은 앱이 적고, 에이전트와 사용자는 종류를 골라 무슨 일이 있었는지와 대처를 적습니다.
  en: Where the flow's rules did not fit is collected one line at a time. The app logs requests it refused under a rule, and agents and the user pick a kind and write what happened and what was done instead.
code:
  - apps/web/src/Problem*.tsx
  - apps/server/src/problems.ts
  - packages/core/src/problems.ts
mcp: [problem_exceptions]
was: [project/flow-exceptions]
---
<!-- ko -->
- 흐름은 읽기만 하므로 새 예외도 적지 않습니다(12/23, [흐름](#/about/ext-features/flow)). 아래는 쓰던 때의 규칙입니다.
- 흐름 목록과 흐름 하나에 「예외」가 있어, 이 규칙대로 되지 않은 일을 한 줄씩 모읍니다(11/11 시험판).
- 앱이 규칙으로 거절한 요청(자기 시도 판정, 주장 없는 성립, 시작 전 흐름에서 일하기 등)은 앱이 거절로 적습니다.
- 에이전트와 사용자는 진술 불가 · 판정 불가 · 결정 필요 · 우회 · 기타 가운데 종류를 골라 무슨 일이 있었는지와 대처를 적습니다.
- 보고 커밋에 `Attempt:` 꼬리말이 없으면 경고로 남습니다(11/20, 2주 동안 경고만).
### 목적
- 흐름의 구조를 써 본 뒤 평가할 자료를 남깁니다.
### 의도
- 규칙에 맞지 않은 일을 숨기지 않고 적어, 규칙을 고칠 근거로 씁니다.
### 종결 조건
- 사용자는 쌓인 예외를 실제로 흐름의 규칙을 다시 정하는 데 쓴다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 흐름이 실제 연구에서 쓰이지 않아 보류했습니다(11/27). 흐름과 함께 멈춰 둡니다.
### 지킬 것
- 앱이 거절한 요청은 앱이 적습니다.
### 결정
- **흐름 시험판 1에 예외 기록을 둔다.** (2026-11-12)
  - 까닭: 이 구조를 써 본 뒤 평가할 자료.
  - 출처: #430
- **꼬리말이 없는 보고 커밋은 2주 동안 경고로만 적고, 그 뒤 예외 기록을 보고 다시 정한다.** (2026-11-20)
  - 출처: #524

<!-- en -->
- Flows are read-only, so no new exceptions are added (12/23, [Flow](#/about/ext-features/flow)). What follows are the rules from when flows were written.
- The flow list and each flow have "Exceptions", which collect, one line each, where these rules did not fit (11/11 trial).
- Requests the app refused under a rule (judging the user's own attempt, holds without a claim, working under a flow that was not started and so on) are logged by the app as Refused.
- Agents and the user pick a kind from No claim · No verdict · Needs a decision · Workaround · Other and write what happened and what was done instead.
- A report commit without the `Attempt:` trailer is logged as a warning (11/20, warnings only for two weeks).
### Purpose
- Keep the material for evaluating the flow's structure after trying it.
### Intent
- Write down what did not fit the rules instead of hiding it, as grounds for changing the rules.
### Done when
- The user actually uses the exceptions that gathered to decide the flow's rules again.
### Out of scope
- Nothing decided yet (not found in the records when converted on 12/7).
### Stop when
- Flow was put on hold because it was not used in real research (11/27). This stays paused along with it.
### Keep
- The app logs the requests it refused.
### Decisions
- **Flow trial 1 gets an exceptions log.** (2026-11-12)
  - Why: material for evaluating the structure after trying it.
  - Source: #430
- **A report commit without the trailer is only a warning for two weeks, then decided again from the exceptions log.** (2026-11-20)
  - Source: #524
