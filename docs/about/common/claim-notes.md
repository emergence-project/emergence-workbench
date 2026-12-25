---
id: claim-notes
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 주장 하나의 노트, en: Single-claim notes }
goal:
  ko: 사용자는 보조정리 · 유도 · 계산 · 열린 문제 하나를 노트 하나로 쓰고, 멈춘 노트에는 다시 열 조건과 근거를 남긴다.
  en: The user writes one lemma, derivation, calculation or open problem as one note, and leaves the reopen condition and the grounds in a blocked note.
summary:
  ko: 사용자는 주장 하나도 노트 하나로 씁니다. 멈춘 노트의 다시 열 조건은 `note.yaml`의 `resume`에 적고, 편집기의 두 안내가 멈춘 근거와 계산 근거를 적게 돕습니다.
  en: The user writes a single claim as one note. The reopen condition of a blocked note goes in `resume` of `note.yaml`, and two prompts in the editor help the user write the grounds for blocking and for a calculation.
code:
  - apps/web/src/auxNoteCommands.ts
  - apps/server/src/noteMeta.ts
was: [notes/claim-notes]
---
<!-- ko -->
- 사용자는 주장 하나도 노트 하나로 씁니다. 주장은 보조정리 · 유도 · 계산 · 열린 문제입니다. 노트는 주제 폴더 안의 폴더 하나이고, 폴더에는 `note.md`나 `main.tex`와 `note.yaml`이 있습니다.
- 앱은 옛 블록 노트(`workbench/blocks/`)를 같은 이름의 노트 폴더로 옮겼습니다.
- 사용자는 연구 질문을 「열린 질문」 노트의 본문에 적습니다. 옆 메모에는 할 일만 둡니다.
- 사용자는 멈춘 노트의 다시 열 조건을 `note.yaml`의 `resume`에 적습니다.
- 노트 편집기의 「/」 메뉴는 선택인 안내 둘을 넣습니다. 「멈춤 기록 (선택)」은 목표와 가정 · 멈춘 근거(식 · 반례 · 문헌의 위치) · 다시 열 조건의 안내를 넣습니다. 「계산·결과 근거 (선택)」는 결과 파일 · 코드 커밋 · 주요 입력 · 확인한 범위의 안내를 넣습니다.
- 읽기 화면과 PDF는 빈 항목과 안내 글을 보이지 않습니다.
### 목적
- 작은 주장마다 다른 종류의 글을 두면, 그 주장을 다시 찾고 이어 쓰기 어렵습니다.
### 의도
- 주장 하나도 같은 노트로 쓰고, 멈추거나 계산한 근거는 그 노트 안에 남깁니다.
### 종결 조건
- 사용자는 주장 하나의 노트를 실제 연구에 쓴다.
- 사용자는 멈춘 노트를 다시 열 때 `resume`과 멈춘 근거를 읽고 이어 간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 주장마다 노트를 두는 것이 너무 잘다고 판단할 때.
### 지킬 것
- 두 안내는 선택입니다. 빈 항목과 안내 글은 읽기 화면과 PDF에 나오지 않습니다.
### 결정
- **블록 노트를 없애고 같은 이름의 노트 폴더로 옮긴다.** (2026-10-27)
  - 출처: #277

<!-- en -->
- The user also writes a single claim as one note. A claim is a lemma, a derivation, a calculation or an open problem. The note is one folder in a topic folder. The folder holds `note.md` or `main.tex`, and `note.yaml`.
- The app moved the old block notes (`workbench/blocks/`) into note folders with the same names.
- Write research questions in the body of an "open question" note. The side memo holds only to-dos.
- Write the reopen condition of a blocked note in `resume` of `note.yaml`.
- The "/" menu of the note editor inserts two optional prompts. "Blocked record (optional)" inserts prompts for the goal and assumptions, the grounds for blocking (equations, counterexamples, places in the literature) and the reopen condition. "Calculation and result grounds (optional)" inserts prompts for the result files, the code commit, the main inputs and the range that the user checked.
- The reading view and the PDF do not show empty items and prompt text.
### Purpose
- If each small claim is a different kind of text, it is hard to find the claim again and continue it.
### Intent
- A single claim is also a normal note, and the grounds for blocking or for a calculation stay in that note.
### Done when
- The user actually uses single-claim notes in the user's research.
- When the user reopens a blocked note, the user reads `resume` and the grounds for blocking and continues.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that one note for each claim is too small.
### Keep
- The two prompts are optional. Empty items and prompt text do not show in the reading view or the PDF.
### Decisions
- **Remove block notes and move them into note folders with the same names.** (2026-10-27)
  - Source: #277
