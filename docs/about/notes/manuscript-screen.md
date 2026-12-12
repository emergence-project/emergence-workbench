---
id: manuscript-screen
card: feature
tier: core
status: done
definition: layout/project
component: 원고
title: { ko: 원고 화면, en: Manuscript screen }
goal:
  ko: 사용자는 프로젝트의 원고를 한 화면에서 보고 더하거나 빼며, 여기서 여러 노트를 내보내고 지도와 진술을 연다.
  en: The user sees a project's manuscripts on one screen, adds or removes them, and from here exports several notes and opens the map and the statements.
summary:
  ko: 원고 화면은 원고를 카드로 보이고 원고 목록을 정합니다. 사용자는 여기서 여러 노트를 내보내고 지도와 진술을 엽니다.
  en: The manuscript screen shows the manuscripts as cards and sets the list of manuscripts. Here the user exports several notes and opens the map and the statements.
code:
  - apps/web/src/NotesPage.tsx
  - apps/web/src/Topics.tsx
  - apps/web/src/Manuscript.tsx
  - apps/server/src/mainNote.ts
  - packages/core/src/block-header.ts
  - apps/server/src/manuscript.ts
  - apps/server/src/manuscriptFreshness.ts
  - apps/server/src/routes/manuscript.ts
---
<!-- ko -->
- 원고 하나는 카드 하나이고, 카드는 장의 수와 부록의 수를 보입니다. 원고를 열면 목차가 장 목록을 보입니다.
- 「＋ 원고 추가」는 원고를 하나 더 넣습니다. 원고는 저장소 안 어디든 두고 `research.yaml` `sources`에 적습니다.
- 「목록에서 제거」는 원고를 목록에서 뺍니다. 파일은 그대로 있습니다.
- 「복사해 노트 만들기」는 원고를 복사해 노트를 만듭니다.
- 원고 화면에서 사용자는 여러 노트를 골라 한 번에 내보냅니다. 지도와 진술 목록도 원고 화면에서 엽니다.
### 목적
- 노트로 나누어 얻은 결과를 원고로 모으고, 원고와 그 재료를 한곳에서 다루고 싶습니다.
### 의도
- 원고는 저장소의 파일 그대로 두고, 앱은 목록에 적어 보이기만 합니다.
### 종결 조건
- 사용자는 원고 화면을 실제 연구에 쓴다.
- 사용자는 원고를 목록에서 빼도 파일이 남는 것을 본다.
### 범위 밖
- 공동 집필 · 투고는 Overleaf에 둡니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 목록에서 제거는 원고 파일을 지우지 않습니다.
### 결정
- 기록에서 찾은 결정이 아직 없습니다(12/7 바꿀 때).

<!-- en -->
- Each manuscript is one card, and the card shows the number of chapters and the number of appendices. When the user opens a manuscript, the outline shows the list of chapters.
- "＋ Add manuscript" adds one more manuscript. A manuscript can sit anywhere in the repository and is listed in `research.yaml` `sources`.
- "Remove from the list" removes the manuscript from the list. The file stays.
- "Copy into a note" copies the manuscript into a new note.
- On the manuscript screen the user selects several notes and exports them together. The map and the statement list also open from the manuscript screen.
### Purpose
- The user wants to gather the results the user got in notes into a manuscript, and handle the manuscript and its material in one place.
### Intent
- A manuscript stays a file in the repository as it is, and the app only lists and shows it.
### Done when
- The user actually uses the manuscript screen in the user's research.
- The user sees that the file stays when the user removes a manuscript from the list.
### Out of scope
- Co-writing and submission happen in Overleaf.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Removing from the list does not delete the manuscript file.
### Decisions
- No decision found in the records yet (when this was converted on 12/7).
