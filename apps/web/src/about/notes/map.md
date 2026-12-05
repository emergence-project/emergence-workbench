---
title: { ko: 지도, en: Map }
summary:
  ko: 지도는 진술과 노트가 무엇에 기대고 어디까지 했는지 보입니다. 지도에는 초점 보기와 목록이 있습니다.
  en: The map shows what statements and notes rely on and how far the work is. The map has a focus view and a list.
code:
  - apps/web/src/MapPage.tsx
---
<!-- ko -->
- **사용자는 원고 화면의 「지도 보기」로 지도를 엽니다.** 지도에는 초점 보기와 목록이 있습니다.
- **초점 보기는 고른 진술이나 노트를 가운데에 둡니다.**
  - 진술을 고르면 왼쪽에 그 진술이 기대는 것이 있고, 오른쪽에 그 진술이 쓰이는 곳이 있습니다.
  - 노트를 고르면 왼쪽에 노트가 증명하는 진술이 있고, 오른쪽에 같은 진술을 증명하는 다른 노트가 있습니다. 진술이 없는 프로젝트에서는 오른쪽에 같은 주제의 노트가 있습니다.
- **목록은 진술과 노트를 순서대로 보이고 어디까지 했는지 보입니다.**
- 지도는 진술의 `proofs:`에 적힌 노트만 보입니다. 진술이 없는 프로젝트에서는 지도가 모든 노트를 보입니다.
### 결정
- **지도는 자유 배치 그래프를 쓰지 않는다.** 자유 배치 그래프는 증명 구조를 읽는 데 덜 도움이 된다.
<!-- en -->
- **Click "View map" on the manuscript screen to open the map.** The map has a focus view and a list.
- **The focus view puts the selected statement or note in the middle.**
  - For a statement, the left side shows what the statement relies on, and the right side shows where the statement is used.
  - For a note, the left side shows the statements that the note proves, and the right side shows other notes that prove the same statement. In a project without statements, the right side shows the notes of the same topic.
- **The list shows the statements and the notes in order and shows how far the work is.**
- The map shows only the notes in `proofs:` of a statement. In a project without statements, the map shows all notes.
### Decisions
- **The map does not use a free-layout graph.** A free-layout graph helps less to read the structure of a proof.
