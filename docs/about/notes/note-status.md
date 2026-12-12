---
id: note-status
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 노트의 상태, en: Note status }
goal:
  ko: 사용자는 노트마다 진행 · 멈춤 · 폐기 · 해결을 고르고, 멈추거나 그만둔 노트의 다시 열 조건을 남긴다.
  en: The user sets each note to In progress, Blocked, Dropped or Solved, and leaves the condition to reopen a blocked or dropped note.
summary:
  ko: 노트의 상태는 진행 · 멈춤 · 폐기 · 해결 넷입니다. 멈춤과 폐기에는 다시 열 조건을 `note.yaml`의 `resume`에 적고, 앱이 정보 패널 · 카드 · 툴팁에서 보입니다.
  en: A note has four statuses: In progress, Blocked, Dropped and Solved. For Blocked and Dropped, the reopen condition goes in `resume` of `note.yaml`, and the app shows it in the Info panel, on the card and in a tooltip.
code:
  - apps/web/src/NoteStatus.tsx
---
<!-- ko -->
- 노트의 상태는 「진행」, 「멈춤」, 「폐기」, 「해결」 넷입니다. 「멈춤」은 기다리는 중이고 곧 다시 하는 노트입니다. 「폐기」는 그만둔 노트입니다.
- 사용자는 노트 머리줄의 상태를 눌러 메뉴에서 상태를 고릅니다.
- 사용자는 다시 열 조건을 `note.yaml`의 `resume`에 적습니다. 앱은 정보 패널, 노트 카드, 상태의 툴팁에서 그 조건을 보입니다.
- 멈춘 노트는 현황판의 확인 항목에 보이고, 「해결」 · 「폐기」 노트는 주제 화면의 접는 패널에 모입니다.
### 목적
- 노트마다 어디까지 했고, 멈춘 노트는 무엇을 기다리는지 나중에 다시 알 수 있어야 합니다.
### 의도
- 상태는 넷으로 두고, 멈추거나 그만둔 까닭은 다시 열 조건으로 노트에 남깁니다.
### 종결 조건
- 사용자는 노트의 상태를 실제 연구에 쓴다.
- 사용자는 멈춘 노트의 다시 열 조건을 카드에서 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 노트 · 종결 조건이 있는 지시 · 프로젝트는 상태에 같은 색을 씁니다(앱 구성 › 상태와 차례).
- 다시 열 조건은 노트 파일(`note.yaml` `resume`)에 둡니다.
### 결정
- 기록에서 찾은 결정이 아직 없습니다(12/7 바꿀 때).

<!-- en -->
- A note has four statuses: "In progress", "Blocked", "Dropped" and "Solved". "Blocked" is a note that waits and that the user will continue soon. "Dropped" is a note that the user stopped.
- Click the status in the note header row and select a status from the menu.
- Write the condition to open the note again in `resume` of `note.yaml`. The app shows that condition in the Info panel, on the note card and in the tooltip of the status.
- Blocked notes show in To check on the dashboard, and "Solved" and "Dropped" notes collect in the foldable panel of the topic screen.
### Purpose
- For each note the user must be able to know later how far it went, and what a blocked note waits for.
### Intent
- Keep four statuses, and leave why a note stopped or was dropped in the note as its reopen condition.
### Done when
- The user actually uses note statuses in the user's research.
- The user sees the reopen condition of a blocked note on its card.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Notes, instructions with completion criteria and projects use the same colors for status (App structure › Status and turns).
- The reopen condition stays in the note file (`note.yaml` `resume`).
### Decisions
- No decision found in the records yet (when this was converted on 12/7).
