---
title: { ko: 글의 종류와 쓰는 법, en: Kinds of writing and how to write them }
summary:
  ko: 원고는 LaTeX 파일이고, 노트는 Markdown과 KaTeX로 쓰는 폴더입니다. 사용자는 번호와 참조를 LaTeX처럼 씁니다.
  en: A manuscript is a LaTeX file. A note is a folder that you write in Markdown and KaTeX. You write numbers and references as in LaTeX.
code:
  - apps/web/src/MarkdownNote.tsx
  - apps/web/src/NoteMarkdown.tsx
  - apps/web/src/Editor.tsx
  - apps/web/src/NewNote.tsx
  - apps/server/src/noteBody.ts
  - apps/server/src/noteCopy.ts
  - apps/server/src/mainNote.ts
figure: NoteSyntaxTable
prs: [105, 143, 277, 316, 427]
---
<!-- ko -->
- **원고는 `research.yaml`의 `sources.manuscript`에 적은 LaTeX 파일입니다.** 원고는 개인 연구와 초고를 담습니다. 공동 집필과 투고는 Overleaf에서 합니다.
  - 원고가 파일 하나이면 앱은 `\section` 하나를 장 하나로 보입니다.
- **노트는 폴더 하나입니다.** 폴더에는 `note.md`와 `note.yaml`이 있습니다. 사용자는 계산 코드(.py, .ipynb)도 같은 폴더에 둡니다.
  - 노트 폴더는 주제 폴더 `workbench/topics/<주제>/` 아래에 있습니다. 주제가 없는 노트는 `workbench/notes/`에 있습니다. 옛 계산 노트는 `workbench/calc/`에 있습니다.
  - 주장 하나만 담는 글도 같은 노트입니다.
  - 개념노트와 문헌노트는 소개 › 앱의 구성 › 라이브러리에 있습니다.
- **사용자는 노트를 개념노트와 같은 Markdown과 KaTeX로 씁니다.** 원고만 LaTeX입니다.
  - 앱은 노트를 읽기 화면으로 엽니다. 사용자가 연필을 누르면 앱이 개념노트와 같은 편집기를 엽니다.
  - 편집기에서 「/」와 ⌘K는 명령을 엽니다. `[[`는 개념노트를 링크합니다. `[@`는 출처를 키, 저자, 제목, 연도의 낱말로 찾습니다.
  - Tab과 Shift-Tab은 목록 줄을 들여 쓰고 내어 씁니다. 목록 밖에서는 고른 줄을 두 칸씩 들여 쓰고 내어 씁니다.
  - 사용자는 `## 제목`으로 절을 나눕니다. 노트가 커지면 사용자는 하위 노트 대신 「이어지는 노트」를 따로 만들고 링크합니다.
- 사용자가 읽기 화면의 그림을 누르면 앱이 그림을 크게 보입니다. ←와 → 키는 그 글의 다른 그림으로 갑니다. 그림 라이브러리의 그림이면 「그림 화면에서 열기」가 그 그림을 그림 화면에서 엽니다.
- **사용자는 번호와 참조를 LaTeX처럼 씁니다.** 위 표가 쓰는 법을 보입니다.
  - 사용자는 제목 끝, `$$` 안의 식, 그림 캡션에 `\label{…}`을 둡니다. 사용자는 `\ref{…}`나 `\eqref{…}`로 그 번호를 부릅니다. 읽기 화면과 PDF는 같은 번호를 보입니다.
  - PDF의 참고문헌 목록은 노트 폴더의 .bib에서 옵니다. 노트 폴더에 .bib가 없으면 프로젝트의 bib에서 옵니다.
- 사용자는 여러 노트가 쓰고 연구와 관계없는 정의를 개념노트에 둡니다. 노트는 그 개념노트를 링크합니다.
- **앱은 컴파일과 내보내기 때 프로젝트의 LaTeX 서식으로 PDF를 만듭니다.** 노트 파일은 바뀌지 않습니다.
  - 사용자는 LaTeX 노트 파일에 본문만 둡니다. 앱이 `\documentclass`, 패키지, 제목, 저자를 붙입니다. 서식은 설정 › LaTeX 서식에서 오고, 저자 순서는 네트워킹에서 옵니다.
  - 사용자는 프로젝트 전용 기호를 `workbench/macros.tex` 하나에 둡니다.
  - 머리말이 이미 붙은 노트는 「모두 본문만 남기기」가 머리말을 뗍니다.
  - 옛 LaTeX 노트(`main.tex`)도 앱에서 열립니다.
- **「복사해 노트 만들기」는 원고를 노트로 복사합니다.** 이 명령은 원고 카드의 ⋯ 메뉴에 있습니다. 앱은 원고의 본문과 그 본문이 부르는 장, 그림, bib만 복사합니다. 원고는 바뀌지 않습니다.
- 사용자는 주제 화면이나 프로젝트 첫 화면의 「＋ 노트 만들기」로 빈 노트를 만듭니다.
### 결정
- 2026-10-27 **블록 노트를 없애고 주장 하나도 노트 하나로 쓴다.**
<!-- en -->
- **A manuscript is the LaTeX file in `sources.manuscript` of `research.yaml`.** A manuscript holds personal research and first drafts. Co-writing and submission happen in Overleaf.
  - If a manuscript is one file, the app shows one chapter for each `\section`.
- **A note is one folder.** The folder holds `note.md` and `note.yaml`. Calculation code (.py, .ipynb) is in the same folder.
  - Note folders are in the topic folder `workbench/topics/<topic>/`. A note without a topic is in `workbench/notes/`. Old calculation notes are in `workbench/calc/`.
  - Text with only one claim is also a note.
  - Concept notes and literature notes are in About › How the app is built › Library.
- **You write notes in Markdown and KaTeX, as in concept notes.** Only manuscripts are LaTeX.
  - The app opens a note in the reading view. When you click the pencil, the app opens the same editor as for concept notes.
  - In the editor, "/" and ⌘K open commands. `[[` links a concept note. `[@` finds a source by words of the key, author, title or year.
  - Tab and Shift-Tab indent and outdent a list line. Outside a list, they indent and outdent the selected lines by two spaces.
  - Use `## Title` to divide sections. When a note becomes long, make a separate "follow-up note" instead of a sub-note and link it.
- When you click a figure in the reading view, the app shows the figure large. The ← and → keys go to the other figures of that text. For a figure from the figure library, "Open in figure screen" opens it on the figure screen.
- **You write numbers and references as in LaTeX.** The table above shows how.
  - Put `\label{…}` at the end of a heading, in a `$$` equation or in a figure caption. Use `\ref{…}` or `\eqref{…}` to refer to that number. The reading view and the PDF show the same number.
  - The reference list of the PDF comes from the .bib in the note folder. If the note folder has no .bib, it comes from the project bib.
- Put definitions that several notes use and that are not specific to the research in concept notes. The notes link those concept notes.
- **At compile and export, the app makes the PDF with the LaTeX template of the project.** The note file does not change.
  - A LaTeX note file holds only the body. The app adds `\documentclass`, packages, title and authors. The template comes from Settings › LaTeX templates, and the author order comes from Networking.
  - Project-specific symbols are in one file, `workbench/macros.tex`.
  - For notes that already have a preamble, "Keep only the body in all" removes the preamble.
  - Old LaTeX notes (`main.tex`) also open in the app.
- **"Copy into a note" copies a manuscript into a note.** This command is in the ⋯ menu of the manuscript card. The app copies only the body of the manuscript and the chapters, figures and bib that the body uses. The manuscript does not change.
- Use "＋ New note" on the topic screen or the project home to make an empty note.
### Decisions
- 2026-10-27 **Remove block notes. A single claim is also one note.**
