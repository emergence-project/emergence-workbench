---
id: flow-past-work
card: feature
tier: default
status: stopped
definition: ext/flow
title: { ko: 흐름의 한 일, en: Past work in a flow }
goal:
  ko: 사용자는 흐름을 열기 전에 한 일을 근거로 적고, 에이전트가 적은 지난 일은 직접 확인해 성립 · 폐기를 정한다.
  en: The user records work done before the flow was opened as grounds, and personally checks the past work an agent recorded, as holds or dropped.
summary:
  ko: 흐름을 열기 전에 한 일도 주장의 근거로 둡니다. 에이전트가 적은 지난 일은 사용자가 확인하기 전까지 주장의 상태에 들지 않습니다.
  en: Work done before a flow was opened can ground a claim too. Past work an agent recorded does not count toward a claim's state until the user checks it.
code:
  - apps/web/src/Problem*.tsx
  - apps/server/src/problems.ts
  - packages/core/src/problems.ts
was: [project/flow-past-work]
---
<!-- ko -->
- 흐름은 읽기만 하므로 지난 일을 새로 적거나 확인하지 않습니다(12/23, [흐름](#/about/ext-features/flow)). 아래는 쓰던 때의 규칙입니다.
- 흐름을 열기 전에 한 일도 근거로 둡니다(11/14). 겨눈 곳 · 한 일 · 한 날 · 결과 · 판정(성립 · 폐기)을 적고, 필요하면 새 주장 한 문장을 적습니다.
- 지난 일은 시도 한도와 폐기 연속에 세지 않습니다.
- 사용자가 적은 것은 곧바로 근거가 되고, 에이전트가 적은 것은 확인 대기로 남아 사용자만 성립 · 폐기로 확인합니다(교차 검증은 묻지 않음).
- 확인 전의 지난 일은 주장의 상태에 들지 않습니다. 그것뿐인 주장은 차트에 「옛 기록 · 확인 전」으로 보입니다.
- 근거를 줄마다 하나 적을 수 있고, 한 날을 비우면 그 근거가 처음 커밋된 날이 들어갑니다(고칠 수 있음). 가리킴만인 근거로는 성립으로 적지 못합니다(11/20).
### 목적
- 흐름을 열기 전에 이미 한 일을 버리지 않고 주장의 근거로 잇습니다.
### 의도
- 에이전트가 기억으로 적은 지난 일은 사용자가 확인한 뒤에만 근거가 됩니다.
### 종결 조건
- 사용자는 흐름을 열 때 지난 일을 실제로 근거로 쓴다.
- 사용자는 에이전트가 적은 지난 일을 확인해 성립 · 폐기로 정한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 흐름이 실제 연구에서 쓰이지 않아 보류했습니다(11/27). 흐름과 함께 멈춰 둡니다.
### 지킬 것
- 에이전트가 적은 지난 일은 사용자만 확인합니다.
- 확인 전의 지난 일은 주장의 상태에 넣지 않습니다.
- 가리킴만인 근거로는 성립으로 적지 않습니다.
### 결정
- **흐름을 열기 전에 한 일을 근거로 두고, 에이전트가 적은 것은 사용자가 확인한다.** (2026-11-14)
  - 출처: #440
- **한 날을 비우면 근거가 처음 커밋된 날을 넣는다.** (2026-11-20)
  - 출처: #524
- **레일과 사이드바의 흐름 수를 한 계산으로 센다.** (2026-12-02)
  - 까닭: 레일만 결정을 기다리는 흐름을 세어 사이드바 합과 달랐다.
  - 출처: #968

<!-- en -->
- Flows are read-only, so past work is no longer added or confirmed (12/23, [Flow](#/about/ext-features/flow)). What follows are the rules from when flows were written.
- Work done before the flow was opened can be a ground too (11/14). The user writes where it aims, what was done, the day it was done, the result and the verdict (holds or dropped), and optionally one new claim.
- Past work does not count toward the attempt limit or the dropped-in-a-row stop.
- What the user writes is a ground at once; what an agent writes waits for the user's check, and only the user confirms it as holds or dropped (no cross-check asked).
- Past work not checked yet does not count toward a claim's state. A claim with only such records shows "Past record · unchecked" on the chart.
- Evidence can be written one per line; leave the day empty and it gets the day that evidence was first committed (the user can change it). Pointer-only evidence cannot be recorded as holds (11/20).
### Purpose
- Keep work already done before a flow was opened, and tie it to claims as grounds.
### Intent
- Past work an agent wrote from memory becomes a ground only after the user checks it.
### Done when
- The user actually uses past work as grounds when the user opens a flow.
- The user checks past work an agent recorded and settles it as holds or dropped.
### Out of scope
- Nothing decided yet (not found in the records when converted on 12/7).
### Stop when
- Flow was put on hold because it was not used in real research (11/27). This stays paused along with it.
### Keep
- Only the user checks past work an agent recorded.
- Past work not checked yet does not count toward a claim's state.
- Pointer-only evidence is not recorded as holds.
### Decisions
- **Work done before a flow was opened can be a ground, and the user checks what agents record.** (2026-11-14)
  - Source: #440
- **An empty day gets the day the evidence was first committed.** (2026-11-20)
  - Source: #524
- **The rail and the sidebar count flows with one calculation.** (2026-12-02)
  - Why: the rail counted only flows waiting for a decision and differed from the sidebar total.
  - Source: #968
