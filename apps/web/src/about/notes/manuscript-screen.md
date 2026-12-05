---
title: { ko: 원고 화면, en: Manuscript screen }
summary:
  ko: 원고 화면은 원고 카드를 보이고 원고를 정합니다. 사용자는 여기서 여러 노트를 내보내고 지도와 진술을 엽니다.
  en: The manuscript screen shows the manuscript cards and sets the manuscripts. Here you export several notes and open the map and the statements.
code:
  - apps/web/src/NotesPage.tsx
  - apps/web/src/Topics.tsx
  - apps/web/src/NoteStatus.tsx
  - apps/server/src/mainNote.ts
  - packages/core/src/block-header.ts
---
<!-- ko -->
- **사용자는 왼쪽 사이드바의 「원고」로 원고 화면을 엽니다.** 원고 하나는 카드 하나입니다. 카드는 장의 수와 부록의 수를 보입니다. 사용자가 원고를 열면 목차가 장 목록을 보입니다.
- **원고 화면은 원고를 정합니다.**
  - 「＋ 원고 추가」는 원고를 하나 더 넣습니다.
  - 카드 ⋯ 메뉴의 「목록에서 제거」는 원고를 목록에서 뺍니다. 파일은 그대로 있습니다.
  - 카드 ⋯ 메뉴의 「복사해 노트 만들기」는 원고를 복사해 노트를 만듭니다.
- 원고 화면에서 사용자는 여러 노트를 골라 한 번에 내보냅니다. 「지도 보기」와 진술 목록도 원고 화면에 있습니다.
- **노트의 상태는 넷입니다.** 「진행」, 「멈춤」, 「폐기」, 「해결」입니다. 「멈춤」은 기다리는 중이고 곧 다시 하는 노트입니다. 「폐기」는 그만둔 노트입니다.
  - 사용자는 노트 머리줄 왼쪽의 상태를 눌러 메뉴에서 상태를 고릅니다.
  - 사용자는 다시 열 조건을 `note.yaml`의 `resume`에 적습니다. 앱은 정보 칸, 노트 카드, 상태의 툴팁에서 그 조건을 보입니다.
<!-- en -->
- **Click "Manuscript" in the left sidebar to open the manuscript screen.** Each manuscript is one card. The card shows the number of chapters and the number of appendices. When you open a manuscript, the outline shows the list of chapters.
- **The manuscript screen sets the manuscripts.**
  - "＋ Add manuscript" adds one more manuscript.
  - "Remove from the list" in the ⋯ menu of the card removes the manuscript from the list. The file stays.
  - "Copy into a note" in the ⋯ menu of the card copies the manuscript into a new note.
- On the manuscript screen, you select several notes and export them together. "View map" and the statement list are also on the manuscript screen.
- **A note has four statuses.** They are "In progress", "Blocked", "Dropped" and "Solved". "Blocked" is a note that waits and that you will continue soon. "Dropped" is a note that you stopped.
  - Click the status at the left of the note header row and select a status from the menu.
  - Write the condition to open the note again in `resume` of `note.yaml`. The app shows that condition in the Info column, on the note card and in the tooltip of the status.
