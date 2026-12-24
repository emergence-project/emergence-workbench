---
id: statements
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 진술, en: Statements }
goal:
  ko: 사용자는 정의와 정리를 번호 붙은 진술로 두고, 진술이 기대는 진술과 그 진술을 증명하는 노트를 잇는다.
  en: The user keeps definitions and theorems as numbered statements, and links the statements each one relies on and the notes that prove it.
summary:
  ko: 진술은 번호 붙은 정의 카드와 정리 카드입니다. `uses:`는 기대는 진술을, `proofs:`는 증명하는 노트를 적습니다.
  en: Statements are numbered definition cards and theorem cards. `uses:` lists the statements a statement relies on, and `proofs:` lists the notes that prove it.
code:
  - apps/web/src/StatementTab.tsx
  - apps/server/src/statements.ts
  - apps/web/src/notes.ts
  - apps/server/src/routes/statements.ts
was: [notes/statements]
---
<!-- ko -->
- 진술은 번호 붙은 정의 카드와 정리 카드입니다.
- 진술 파일의 `uses:`는 그 진술이 기대는 진술을 적습니다. `proofs:`는 그 진술을 증명하는 노트를 적습니다.
- 사용자가 진술의 `proofs:`에 노트 폴더 이름을 적으면, 지도와 진술 화면이 그 노트를 증명 작업으로 보입니다.
### 목적
- 정리와 그 증명이 여러 노트에 흩어지면, 무엇이 무엇에 기대는지 보기 어렵습니다.
### 의도
- 진술은 번호 붙은 카드로 두고, 증명은 노트가 맡아 둘을 이어 둡니다.
### 종결 조건
- 사용자는 진술을 실제 연구에 쓴다.
- 사용자는 한 진술에서 그 증명 노트와 기대는 진술로 간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 진술을 노트 본문 안에만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 진술은 증명을 직접 담지 않습니다. 증명은 `proofs:`에 적은 노트가 맡습니다.
### 결정
- **블록 노트를 없애며, 진술의 증명 작업은 `proofs:`에 적은 노트 폴더로 잇는다.** (2026-10-27)
  - 출처: #277

<!-- en -->
- Statements are numbered definition cards and theorem cards.
- `uses:` in a statement file lists the statements that the statement relies on. `proofs:` lists the notes that prove the statement.
- When the user writes note folder names in `proofs:` of a statement, the map and the statement screen show those notes as proof work.
### Purpose
- When theorems and their proofs are spread over many notes, it is hard to see what relies on what.
### Intent
- Statements are numbered cards, and notes carry the proofs. The two stay linked.
### Done when
- The user actually uses statements in the user's research.
- From a statement, the user goes to its proof notes and to the statements it relies on.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to keep statements only inside note bodies.
### Keep
- A statement does not hold its proof. The notes in `proofs:` carry the proof.
### Decisions
- **With the removal of block notes, the proof work of a statement links to the note folders in `proofs:`.** (2026-10-27)
  - Source: #277
