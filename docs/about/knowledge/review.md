---
id: review
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 개념노트 확인과 잠금, en: Reviewing and locking concept notes }
goal:
  ko: 사용자는 확인한 개념노트와 확인할 개념노트를 구별하고, 다 된 노트를 잠가 아무도 고치지 않게 한다.
  en: The user tells reviewed concept notes from the ones to review, and locks a finished note so that nobody edits it.
summary:
  ko: 앱이 빈 절 · TODO · 틀뿐인 노트에 「미완성」을 붙이고, 사람은 「확인함」 하나만 누릅니다. 확인한 뒤 본문이 바뀌면 다시 확인하라고 표시합니다. 잠긴 노트는 앱도 에이전트도 고치지 않습니다.
  en: The app marks empty sections, TODO marks and skeleton notes as "Unfinished", and a person presses only "Reviewed". If the body changes after review, the note is marked for review again. Neither the app nor agents edit a locked note.
code:
  - apps/server/src/conceptIndex.ts
  - apps/web/src/noteInfoParts.tsx
  - apps/server/src/conceptNotes.ts
  - apps/web/src/ConceptNoteSide.tsx
---
<!-- ko -->
- 「미완성」은 앱이 붙입니다: 빈 절, TODO · 「작성 중」 표시, 제목 · 틀뿐인 노트. 사람이 누르는 것은 「확인함」 하나이고, 확인한 뒤 본문이 바뀌면 다시 확인하라고 표시합니다.
- 노트마다 「수정 잠금」이 있습니다. 잠긴 노트는 앱도 에이전트도 고치지 않습니다.
- 정보의 상태 줄은 확인함과 날짜 또는 확인 전 · 확인 뒤 고침을 보입니다. 앱이 붙인 「미완성」은 그 까닭과 함께, 잠긴 노트는 「잠김」을 함께 보입니다.
- 사용자는 정보 머리줄의 연필을 켜고 확인 전 · 확인함을 고르고 잠급니다.
- 프로젝트의 Markdown 노트도 같은 확인 상태와 잠금을 같은 칸으로 씁니다(12/13). 머리줄에도 확인함 · 확인 전이 보입니다.
### 목적
- 에이전트와 사람이 함께 쓰는 개념노트에서 무엇을 사람이 확인했는지 보이지 않으면, 확인하지 않은 정의가 연구에 쓰입니다.
### 의도
- 앱이 판단할 수 있는 것(미완성)은 앱이 붙이고, 사람은 확인만 합니다. 확인한 뒤 바뀐 것은 다시 확인을 받습니다.
### 종결 조건
- 사용자는 개념노트의 확인 상태를 실제 연구에 쓴다.
- 사용자는 확인한 뒤 바뀐 개념노트를 다시 확인할 것으로 본다.
- 사용자는 잠근 개념노트가 에이전트의 고침 없이 그대로인 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트마다 확인을 표시할 필요가 없다고 판단할 때.
### 지킬 것
- 사람이 누르는 상태는 「확인함」 하나입니다. 「미완성」은 앱만 붙입니다.
- 확인한 뒤 본문이 바뀌면 확인은 다시 확인 전이 됩니다.
- 잠긴 노트는 앱도 에이전트도 고치지 않습니다.
### 결정
- **확인 상태와 잠그기를 정보 머리줄의 연필 뒤에 둔다.** (2026-11-30)
  - 출처: #836

<!-- en -->
- The app adds "Unfinished": empty sections, TODO or "작성 중" (in progress) marks, and notes that are only a title or a skeleton. The one thing a person presses is "Reviewed", and if the body changes after review, the note is marked for review again.
- Each note has an "Edit lock". Neither the app nor agents edit a locked note.
- The status line in Info shows Reviewed with its date, or Not reviewed or Edited after review. It also shows "Unfinished" with its reasons when the app finds them, and "Locked" when the note is locked.
- Turn on the pencil in the Info header row to choose Not reviewed or Reviewed and to lock the note.
- Markdown notes in a project use the same review status and lock, in the same fields (12/13). The header row also shows Reviewed or Not reviewed.
### Purpose
- When agents and people write concept notes together and the user cannot see what a person reviewed, definitions that nobody reviewed go into research.
### Intent
- The app adds what it can judge (Unfinished), and a person only reviews. What changes after review needs review again.
### Done when
- The user actually uses the review status of concept notes in the user's research.
- The user sees a concept note that changed after review as one to review again.
- The user sees that a locked concept note stays as it is, with no agent edits.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that concept notes do not need a review mark.
### Keep
- The only status a person sets is "Reviewed". Only the app adds "Unfinished".
- When the body changes after review, the note goes back to not reviewed.
- Neither the app nor agents edit a locked note.
### Decisions
- **The review status and the lock sit behind the pencil in the Info header row.** (2026-11-30)
  - Source: #836
