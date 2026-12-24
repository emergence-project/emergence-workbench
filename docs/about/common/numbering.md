---
id: numbering
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 번호와 참조, en: Numbers and references }
goal:
  ko: 사용자는 노트에 LaTeX처럼 번호와 참조를 달고, 읽기 화면과 PDF에서 같은 번호를 본다.
  en: The user puts numbers and references in a note as in LaTeX, and sees the same numbers in the reading view and in the PDF.
summary:
  ko: 노트의 제목 · 식 · 그림에 `\label`을 두고 `\ref` · `\eqref`로 부릅니다. 읽기 화면과 PDF는 같은 번호를 보입니다.
  en: Put `\label` on a heading, an equation or a figure in a note, and refer to it with `\ref` or `\eqref`. The reading view and the PDF show the same number.
code:
  - apps/web/src/noteNumbers.ts
  - apps/web/src/noteRender.ts
  - apps/web/src/notePreview.ts
was: [notes/numbering]
---
<!-- ko -->
- 사용자는 번호와 참조를 LaTeX처럼 씁니다. 「글의 종류와 형식」의 표가 쓰는 법을 보입니다.
- 사용자는 제목 끝, `$$` 안의 식, 그림 캡션에 `\label{…}`을 둡니다. 사용자는 `\ref{…}`나 `\eqref{…}`로 그 번호를 부릅니다.
- 읽기 화면과 PDF는 같은 번호를 보입니다.
### 목적
- 노트의 식과 그림을 원고와 PDF로 옮길 때 번호와 참조를 다시 달지 않아야 합니다.
### 의도
- Markdown 노트에서도 LaTeX와 같은 표기를 써서, 읽기 화면과 PDF의 번호가 같습니다.
### 종결 조건
- 사용자는 번호와 참조를 실제 연구 노트에 쓴다.
- 사용자는 읽기 화면과 PDF에서 같은 번호를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 노트에서 번호와 참조를 쓰지 않는다고 판단할 때.
### 지킬 것
- 읽기 화면과 PDF는 같은 번호를 보입니다.
### 결정
- 날짜가 적힌 결정을 아직 찾지 못했습니다(12/7 바꿀 때 기록에서 찾지 못함).

<!-- en -->
- The user writes numbers and references as in LaTeX. The table in "Kinds of writing and their format" shows how.
- Put `\label{…}` at the end of a heading, in a `$$` equation or in a figure caption. Use `\ref{…}` or `\eqref{…}` to refer to that number.
- The reading view and the PDF show the same number.
### Purpose
- When equations and figures of a note move into a manuscript or a PDF, the user must not number and refer to them again.
### Intent
- Markdown notes use the same marks as LaTeX, so the reading view and the PDF have the same numbers.
### Done when
- The user actually uses numbers and references in the user's research notes.
- The user sees the same numbers in the reading view and in the PDF.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that the user does not use numbers and references in notes.
### Keep
- The reading view and the PDF show the same number.
### Decisions
- No dated decision is found yet (no record found when this was converted on 12/7).
