---
title: { ko: 주장 하나의 노트와 진술, en: Single-claim notes and statements }
summary:
  ko: 사용자는 주장 하나도 노트 하나로 씁니다. 진술은 번호 붙은 정의와 정리이고, 노트는 진술을 증명합니다.
  en: You write a single claim as one note. A statement is a numbered definition or theorem, and a note proves a statement.
code:
  - apps/web/src/StatementTab.tsx
  - apps/web/src/auxNoteCommands.ts
  - apps/server/src/noteMeta.ts
prs: [277]
---
<!-- ko -->
- **사용자는 주장 하나도 노트 하나로 씁니다.** 주장은 보조정리, 유도, 계산, 열린 문제입니다. 노트는 주제 폴더 안의 폴더 하나입니다. 폴더에는 `note.md`나 `main.tex`와 `note.yaml`이 있습니다.
  - 앱은 옛 블록 노트(`workbench/blocks/`)를 같은 이름의 노트 폴더로 옮겼습니다.
- 사용자는 연구 질문을 「열린 질문」 노트의 본문에 적습니다. 옆 메모에는 할 일만 둡니다.
- 사용자는 멈춘 노트의 다시 열 조건을 `note.yaml`의 `resume`에 적습니다.
- **노트 편집기의 「/」 메뉴는 두 안내를 넣습니다.** 두 안내는 선택입니다.
  - 「멈춤 기록 (선택)」은 목표와 가정, 멈춘 근거, 다시 열 조건의 안내를 넣습니다. 멈춘 근거는 식, 반례, 문헌의 위치입니다.
  - 「계산·결과 근거 (선택)」는 결과 파일, 코드 커밋, 주요 입력, 확인한 범위의 안내를 넣습니다.
  - 읽기 화면과 PDF는 빈 항목과 안내 글을 보이지 않습니다.
- **진술은 번호 붙은 정의 카드와 정리 카드입니다.** 진술 파일의 `uses:`는 그 진술이 기대는 진술을 적습니다. `proofs:`는 그 진술을 증명하는 노트를 적습니다.
  - 사용자가 진술의 `proofs:`에 노트 폴더 이름을 적으면 지도와 진술 화면이 그 노트를 증명 작업으로 보입니다.
### 결정
- 2026-10-27 **블록 노트를 없애고 같은 이름의 노트 폴더로 옮긴다.**
<!-- en -->
- **You also write a single claim as one note.** A claim is a lemma, a derivation, a calculation or an open problem. The note is one folder in a topic folder. The folder holds `note.md` or `main.tex`, and `note.yaml`.
  - The old block notes (`workbench/blocks/`) moved into note folders with the same names.
- Write research questions in the body of an "open question" note. The side memo holds only to-dos.
- Write the reopen condition of a blocked note in `resume` of `note.yaml`.
- **The "/" menu of the note editor inserts two prompts.** Both prompts are optional.
  - "Blocked record (optional)" inserts prompts for the goal and assumptions, the grounds for blocking and the reopen condition. The grounds are equations, counterexamples and places in the literature.
  - "Calculation and result grounds (optional)" inserts prompts for the result files, the code commit, the main inputs and the range that you checked.
  - The reading view and the PDF do not show empty items and prompt text.
- **Statements are numbered definition cards and theorem cards.** `uses:` in a statement file lists the statements that the statement relies on. `proofs:` lists the notes that prove the statement.
  - When you write note folder names in `proofs:` of a statement, the map and the statement screen show those notes as proof work.
### Decisions
- 2026-10-27 **Remove block notes and move them into note folders with the same names.**
