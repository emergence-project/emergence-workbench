---
id: new-concept
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 개념노트 만들기, en: Creating a concept note }
goal:
  ko: 사용자는 개념노트를 직접 쓰거나, 모르는 말 하나를 적어 에이전트에게 초안을 맡긴다.
  en: The user writes a concept note themselves, or writes down one unfamiliar term and delegates a draft to an agent.
summary:
  ko: 「＋ 개념노트 만들기」는 직접 쓰기와 에이전트에게 초안 맡기기 중에서 고릅니다. 맡긴 초안은 그 개념노트 기록에 확인할 할 일 하나와 메모 하나를 남기고, 다 쓰면 지식의 점검에 올라옵니다.
  en: "＋ New concept note" lets the user choose between writing it themselves and delegating a draft to an agent. A delegated draft leaves one to-do and one memo in that concept note's records, and appears in the Knowledge check when it is done.
code:
  - apps/web/src/KnowledgeHome.tsx
  - apps/server/src/learn.ts
  - apps/server/src/routes/learn.ts
  - apps/server/src/conceptNotes.ts
  - apps/server/src/conceptNames.ts
  - apps/web/src/api/learn.ts
---
<!-- ko -->
- 「＋ 개념노트 만들기」는 **직접 쓰기**와 **에이전트에게 초안 맡기기** 중에서 고릅니다.
- 초안을 맡기면 그 개념노트 기록에 확인할 할 일 하나와, 처음 막힌 곳 · 에이전트가 남긴 확인할 점을 담은 메모 하나가 남습니다.
- 같은 이름(제목이나 다른 이름)의 개념노트가 이미 있으면 새로 만들지 않습니다. 직접 쓰기는 그 노트를 열고, 초안은 그 노트에 잇습니다(12/26).
- 에이전트가 다 쓴 초안은 지식의 점검에 올라옵니다([라이브러리 점검](#/about/f-library/check)). 사용자가 읽고 맞으면 「확인함」을 누릅니다.
### 목적
- 모르는 말을 만났을 때 개념노트를 처음부터 쓰기는 부담이라, 정의가 쌓이지 않습니다.
### 의도
- 사용자는 모르는 말과 막힌 곳만 적고, 에이전트가 초안을 씁니다. 초안은 사람이 확인해야 쌓입니다.
### 종결 조건
- 사용자는 개념노트 만들기를 실제 연구에 쓴다.
- 사용자는 초안을 맡긴 개념노트의 기록에서 확인할 할 일과 메모를 본다.
- 사용자는 다 쓴 초안을 지식의 점검에서 찾아 확인한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트를 늘 직접 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 에이전트가 쓴 초안은 사용자가 확인하기 전까지 지식의 점검에 남습니다.
- 초안을 맡기면 확인할 할 일과 메모를 그 개념노트의 기록에 남깁니다.
### 결정
- **첫 판(0.1.0)부터 개념노트는 직접 쓰거나 에이전트에게 초안을 맡긴다.** (2026-10-08)

<!-- en -->
- "＋ New concept note" lets the user choose between **Write it yourself** and **Delegate a draft to an agent**.
- A delegated draft leaves, in that concept note's records, one to-do to check it and one memo with where the user got stuck and what the agent asks the user to check.
- When a concept note with the same name (title or alias) exists, the app does not make a new one. Writing it yourself opens that note, and a draft links to that note (12/26).
- A draft the agent finished appears in the Knowledge check ([Library check](#/about/f-library/check)). The user reads it and presses "Reviewed" when it is correct.
### Purpose
- Writing a concept note from the start is a burden when the user meets an unfamiliar term, so definitions do not pile up.
### Intent
- The user writes down only the term and where the user got stuck, and an agent writes the draft. A draft is kept only after a person reviews it.
### Done when
- The user actually uses creating concept notes in the user's research.
- The user sees the to-do and the memo in the records of a concept note whose draft the user delegated.
- The user finds a finished draft in the Knowledge check and reviews it.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to always write concept notes themselves.
### Keep
- A draft written by an agent stays in the Knowledge check until the user reviews it.
- A delegated draft leaves the to-do and the memo in that concept note's records.
### Decisions
- **From the first release (0.1.0), the user writes a concept note themselves or delegates a draft to an agent.** (2026-10-08)
