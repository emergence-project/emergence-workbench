---
id: export
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 컴파일과 내보내기, en: Compile and export }
goal:
  ko: 사용자는 노트 파일에 본문만 두고, 앱이 프로젝트의 LaTeX 서식으로 만든 PDF를 받는다.
  en: The user keeps only the body in a note file, and gets a PDF that the app makes with the LaTeX template of the project.
summary:
  ko: 컴파일과 내보내기 때 앱이 프로젝트의 LaTeX 서식 · 저자 · 기호를 붙여 PDF를 만듭니다. 노트 파일은 바뀌지 않습니다.
  en: At compile and export, the app adds the LaTeX template, authors and symbols of the project and makes the PDF. The note file does not change.
code:
  - apps/web/src/NoteExport.tsx
  - apps/server/src/noteExport.ts
  - apps/server/src/latex.ts
  - apps/web/src/api/noteExport.ts
  - apps/server/src/zip.ts
  - apps/web/src/dialogs.tsx
  - apps/server/src/latexFiles.ts
  - apps/server/src/latexPreview.ts
  - apps/server/src/routes/latexChoice.ts
  - apps/server/src/routes/latexSetup.ts
  - apps/web/src/api/latex.ts
  - packages/core/src/latex-setup.ts
was: [notes/export]
---
<!-- ko -->
- 앱은 컴파일과 내보내기 때 프로젝트의 LaTeX 서식으로 PDF를 만듭니다. 노트 파일은 바뀌지 않습니다.
- 사용자는 LaTeX 노트 파일에 본문만 둡니다. 앱이 `\documentclass` · 패키지 · 제목 · 저자를 붙입니다. 서식은 설정 › 문서의 서식에서 오고, 저자 순서는 네트워킹에서 옵니다.
- 사용자는 프로젝트 전용 기호를 `workbench/macros.tex` 하나에 둡니다.
- 머리말이 이미 붙은 노트는 「모두 본문만 남기기」가 머리말을 뗍니다.
- PDF의 참고문헌 목록은 노트 폴더의 .bib에서 옵니다. 노트 폴더에 .bib가 없으면 프로젝트의 bib에서 옵니다.
### 목적
- 노트마다 머리말과 서식을 따로 두면, 서식을 바꿀 때 모든 노트를 고쳐야 합니다.
### 의도
- 노트에는 본문만 두고, 서식 · 저자 · 기호는 프로젝트와 설정 한 곳에서 붙입니다.
### 종결 조건
- 사용자는 노트의 PDF를 실제 연구에 쓴다.
- 사용자는 서식을 한 곳에서 바꾸고, 노트 파일은 고치지 않는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 노트의 PDF를 앱 밖에서 만드는 편이 낫다고 판단할 때.
### 지킬 것
- 컴파일과 내보내기는 노트 파일을 바꾸지 않습니다.
- 프로젝트 전용 기호는 `workbench/macros.tex` 한 곳에 있습니다.
### 결정
- **앱의 서식에서 물리 전용 기호 머리말을 빼고, 기호는 프로젝트가 둔다.** (2026-10-10)
  - 출처: #30

<!-- en -->
- At compile and export, the app makes the PDF with the LaTeX template of the project. The note file does not change.
- A LaTeX note file holds only the body. The app adds `\documentclass`, packages, title and authors. The template comes from the templates in Settings › Documents, and the author order comes from Networking.
- Project-specific symbols are in one file, `workbench/macros.tex`.
- For notes that already have a preamble, "Keep only the body in all" removes the preamble.
- The reference list of the PDF comes from the .bib in the note folder. If the note folder has no .bib, it comes from the project bib.
### Purpose
- If each note keeps its own preamble and template, the user must change every note when the user changes the template.
### Intent
- A note holds only the body. The template, authors and symbols come from one place in the project and the settings.
### Done when
- The user actually uses the PDFs of the user's notes in the user's research.
- The user changes the template in one place and does not edit the note files.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to make the PDFs of notes outside the app.
### Keep
- Compile and export do not change the note file.
- Project-specific symbols are in one place, `workbench/macros.tex`.
### Decisions
- **Remove the physics-only symbol preamble from the app's template. The project keeps its symbols.** (2026-10-10)
  - Source: #30
