---
id: writing-kinds
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 글의 종류와 형식, en: Kinds of writing and their format }
goal:
  ko: 사용자는 원고는 LaTeX로, 노트는 Markdown과 KaTeX로 쓰고, 원고를 바꾸지 않고 노트로 옮겨 이어 쓴다.
  en: The user writes manuscripts in LaTeX and notes in Markdown and KaTeX, and copies a manuscript into a note to continue it without changing the manuscript.
summary:
  ko: 원고는 LaTeX 파일이고, 노트는 Markdown과 KaTeX로 쓰는 폴더입니다. 주장 하나만 담는 글도 노트 하나이고, 원고는 노트로 복사할 수 있습니다.
  en: A manuscript is a LaTeX file. A note is a folder that the user writes in Markdown and KaTeX. Text with only one claim is also one note, and the user can copy a manuscript into a note.
code:
  - apps/web/src/MarkdownNote.tsx
  - apps/web/src/NewNote.tsx
  - apps/server/src/noteBody.ts
  - apps/server/src/noteCopy.ts
  - apps/server/src/mainNote.ts
  - apps/web/src/noteKinds.ts
  - packages/core/src/note-blocks.ts
  - apps/web/src/BlockMenu.tsx
  - apps/web/src/noteBlocks.ts
  - apps/server/src/noteBlocks.ts
figure: NoteSyntaxTable
was: [notes/writing-kinds]
---
<!-- ko -->
- 원고는 `research.yaml`의 `sources.manuscript`에 적은 LaTeX 파일입니다. 원고는 개인 연구와 초고를 담습니다. 원고가 파일 하나이면 앱은 `\section` 하나를 장 하나로 보입니다.
- 노트는 폴더 하나이고, 폴더에는 `note.md`와 `note.yaml`이 있습니다. 사용자는 계산 코드(.py, .ipynb)도 같은 폴더에 둡니다.
- 노트 폴더는 주제 폴더 `workbench/topics/<주제>/` 아래에 있습니다. 주제가 없는 노트는 `workbench/notes/`에 있고, 옛 계산 노트는 `workbench/calc/`에 있습니다.
- 사용자는 노트를 개념노트와 같은 Markdown과 KaTeX로 씁니다. 원고만 LaTeX입니다. 옛 LaTeX 노트(`main.tex`)도 앱에서 열립니다.
- 정리와 정의는 블록으로 씁니다. 블록은 `> [!theorem] 제목`으로 시작하는 인용문이고, 종류는 Theorem, Lemma, Proposition, Corollary, Definition입니다. `> [!theorem|yellow]`처럼 적으면 제목 띠에 색이 붙습니다.
  - 블록의 마지막 줄에는 태그(`> #real-number`)를, 그 앞줄에는 이 블록이 쓰는 블록(`> Uses: [[#^k7m2q]]`)을 적습니다. 블록 바로 아래의 `<!-- rw-claim: k7m2q -->`는 그 블록의 이름표입니다. 읽기 화면과 PDF는 이 세 줄을 숨깁니다.
  - 읽기 화면에서 제목 띠의 ⋯ 메뉴로 종류, 태그, 참조, 하이라이트를 바꿉니다. 앱은 바꾼 것을 노트에 바로 저장합니다. 참조로 고른 블록에 이름표가 없으면 그때 붙입니다. 잠긴 노트와 폰에는 이 메뉴가 없습니다.
  - 같은 프로젝트의 다른 노트에 있는 블록은 한 줄에 `![[노트 이름#^k7m2q]]`만 적어 끼워 넣습니다. 편집기에서 "/"의 「블록 끼워 넣기」나 `![[`로 고릅니다. 문장 가운데에서 골라도 앱이 제 줄에 넣습니다(12/26). 글은 원래 블록과 늘 같고, PDF에도 그 글이 들어갑니다. 띠의 노트 이름을 누르면 원래 블록으로 갑니다. 고치는 일은 원래 블록에서만 합니다.
- 사용자는 여러 노트가 쓰고 연구와 관계없는 정의를 개념노트에 둡니다. 노트는 그 개념노트를 링크합니다. 개념노트와 문헌노트는 라이브러리 정의에 있습니다.
- 노트가 커지면 사용자는 하위 노트 대신 「이어지는 노트」를 따로 만들고 링크합니다.
- 「＋ 노트 만들기」는 빈 노트를 만듭니다.
- 「복사해 노트 만들기」는 원고의 본문과 그 본문이 부르는 장 · 그림 · bib만 노트로 복사합니다. 원고는 바뀌지 않습니다.
### 목적
- 연구의 글은 정리 전의 노트와 결과를 모으는 원고로 나뉘고, 둘은 쓰는 도구가 다릅니다.
### 의도
- 원고만 LaTeX로 두고, 노트와 개념노트는 같은 Markdown과 KaTeX로 써서 어디서 쓰든 형식이 같습니다.
### 종결 조건
- 사용자는 노트와 원고를 이 형식으로 실제 연구에 쓴다.
- 사용자는 원고를 노트로 복사해, 원고를 바꾸지 않고 노트에서 이어 쓴다.
### 범위 밖
- 공동 집필과 투고는 Overleaf에서 합니다.
### 중단 조건
- 사용자가 노트를 앱 밖의 형식으로 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 노트 하나는 폴더 하나입니다. 주장 하나만 담는 글도 같은 노트입니다.
- 「복사해 노트 만들기」는 원고를 바꾸지 않습니다.
### 결정
- **블록 노트를 없애고 주장 하나도 노트 하나로 쓴다.** (2026-10-27)
  - 출처: #277

<!-- en -->
- A manuscript is the LaTeX file in `sources.manuscript` of `research.yaml`. A manuscript holds personal research and first drafts. If a manuscript is one file, the app shows one chapter for each `\section`.
- A note is one folder. The folder holds `note.md` and `note.yaml`. The user also puts calculation code (.py, .ipynb) in the same folder.
- Note folders are in the topic folder `workbench/topics/<topic>/`. A note without a topic is in `workbench/notes/`, and old calculation notes are in `workbench/calc/`.
- The user writes notes in Markdown and KaTeX, as in concept notes. Only manuscripts are LaTeX. Old LaTeX notes (`main.tex`) also open in the app.
- Write theorems and definitions as blocks. A block is a quote that starts with `> [!theorem] title`. The kinds are Theorem, Lemma, Proposition, Corollary and Definition. `> [!theorem|yellow]` gives the title band a color.
  - The last line of a block holds tags (`> #real-number`), and the line before it holds the blocks that this block uses (`> Uses: [[#^k7m2q]]`). `<!-- rw-claim: k7m2q -->` directly below a block is its label. The reading view and the PDF hide these three lines.
  - In the reading view, the ⋯ menu on the title band changes the kind, tags, references and highlight. The app saves the change to the note at once. If a block chosen as a reference has no label, the app adds one. Locked notes and phones do not have this menu.
  - To embed a block from another note of the same project, write only `![[note name#^k7m2q]]` on a line. In the editor, choose it with "Embed block" in the "/" menu or by typing `![[`. When the user chooses it in the middle of a sentence, the app puts it on its own line (12/26). The text is always the same as in the original block, and the PDF also contains it. The note name on the band opens the original block. Edit the text only in the original block.
- Put definitions that several notes use and that are not specific to the research in concept notes. The notes link those concept notes. Concept notes and literature notes are in the Library definition.
- When a note becomes long, make a separate "follow-up note" instead of a sub-note, and link it.
- "＋ New note" makes an empty note.
- "Copy into a note" copies into a note only the body of the manuscript and the chapters, figures and bib that the body uses. The manuscript does not change.
### Purpose
- Research writing splits into notes before they are tidy and a manuscript that collects results. The two use different tools.
### Intent
- Only manuscripts are LaTeX. Notes and concept notes use the same Markdown and KaTeX, so the format is the same everywhere.
### Done when
- The user actually uses this format for notes and manuscripts in the user's research.
- The user copies a manuscript into a note and continues in the note without changing the manuscript.
### Out of scope
- Co-writing and submission happen in Overleaf.
### Stop when
- The user decides it is better to write notes in a format outside the app.
### Keep
- One note is one folder. Text with only one claim is also a note.
- "Copy into a note" does not change the manuscript.
### Decisions
- **Remove block notes. A single claim is also one note.** (2026-10-27)
  - Source: #277
