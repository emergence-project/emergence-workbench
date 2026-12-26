---
id: compile
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 컴파일과 내보내기, en: Compile and export }
goal:
  ko: 사용자는 노트와 원고를 프로젝트 서식으로 컴파일하고, 서식 · 저자 · 날짜를 골라 내보낸다.
  en: The user compiles notes and manuscripts with the project template, and exports them with the template, authors and date they choose.
summary:
  ko: 컴파일은 프로젝트 서식을 기본값으로 쓰고, 컴파일 설정과 내보내기 설정에서 서식 · 저자 · 날짜를 고릅니다. 노트마다, 또는 원고 화면에서 여러 노트를 한 번에 내보냅니다.
  en: Compiling uses the project template by default, and the compile and export settings choose the template, authors and date. Export each note, or several notes at once from the manuscript screen.
code:
  - apps/web/src/NoteExport.tsx
  - apps/web/src/texStatus.tsx
  - apps/server/src/noteExport.ts
  - apps/server/src/texBox.ts
  - apps/web/src/blockSession.ts
  - packages/core/src/block-id.ts
  - packages/core/src/latex-document.ts
  - packages/core/src/latex-log.ts
  - packages/core/src/synctex.ts
  - packages/core/src/md-latex.ts
---
<!-- ko -->
- 컴파일은 프로젝트 서식을 기본값으로 씁니다. 「컴파일 서식 고르기…」는 「컴파일 설정」 상자를 엽니다. 이 상자에서 사용자는 서식, 저자, 날짜를 바꾸거나 기본값으로 되돌립니다.
  - 이 브라우저는 고른 값을 프로젝트마다 기억하고, 원고와 노트의 값을 따로 기억합니다.
  - 머리에 서식이 있는 LaTeX 파일에는 서식 고르기가 없습니다.
  - 저자는 넣기와 넣지 않기를 고르고, 넣으면 순서를 고릅니다. 날짜는 없음, 오늘, 지정입니다.
- 노트의 블록(`> [!theorem] 제목`)은 PDF에서 theorem 같은 LaTeX 환경이 되고 번호가 붙습니다. 서식이 그 환경을 정의하지 않았을 때만 앱이 정의합니다. 하이라이트, 태그, 이름표는 PDF에 나오지 않습니다.
- 내보내기는 「내보내기 설정」 상자를 엽니다. 두 상자는 같은 서식, 저자, 날짜를 씁니다. 원고는 저자를 넣는 것이 기본값이고, 노트는 넣지 않는 것이 기본값입니다.
- 고른 서식에 필요한 TeX 패키지가 이 컴퓨터에 없으면, 두 상자의 서식 칸 아래에서 지금 설치할지 묻습니다. 설치하지 않아도 컴파일과 내보내기는 누를 수 있습니다. 컴파일이 패키지를 찾지 못하면 오류 목록 아래에서 「설치하고 다시 컴파일」을 묻습니다([LaTeX](#/about/settings/latex)의 「TeX」).
- 컴파일은 프로젝트와 라이브러리의 파일만 읽습니다. tikz 그림과 서식 미리보기도 같습니다. TeX와 사용자 TEXMF, 글꼴의 폴더는 그대로 읽습니다. 다른 폴더의 파일을 부르면 오류 목록이 그 까닭을 알립니다. 이 제한은 맥에만 있습니다.
  - 프로젝트 안에 있어도 다른 폴더를 가리키는 링크는 읽지 않습니다. 그 파일은 프로젝트 안에 복사해 씁니다.
  - Markdown 노트에 넣은 그림은 PDF와 내보내기 모두 프로젝트와 라이브러리 안의 파일만 씁니다. 이것은 맥이 아니어도 같습니다. 밖의 그림 자리에는 이름 상자를 두고, 컴파일의 오류 목록과 내보낸 `README.txt`가 그 이름을 알립니다.
  - 프로젝트나 라이브러리의 그림 폴더 전체를 밖의 폴더로 링크해 두었으면, 그 폴더의 그림은 PDF와 내보내기에서 빠집니다.
- 사용자는 노트마다 내보내거나, 원고 화면에서 여러 노트를 골라 한 번에 내보냅니다.
- 라이브러리 서식을 고르지 않고 만든 프로젝트의 공통 서식(`workbench/preamble.tex`)은 화면 말을 따릅니다. 한국어면 kotex와 한글 글꼴을 넣고, 영어면 넣지 않고 kotex를 더하는 한 줄만 주석으로 적습니다(kotex는 TeX에 따로 깔아야 해서 처음 컴파일이 멈추지 않게).
### 목적
- 노트와 원고를 같은 프로젝트 서식으로 PDF로 만들어 읽고 건네고 싶습니다.
### 의도
- 서식은 프로젝트가 정하고, 저자 · 날짜처럼 때마다 다른 것만 사용자가 고릅니다.
### 종결 조건
- 사용자는 컴파일과 내보내기를 실제 연구에 쓴다.
- 사용자는 원고 화면에서 여러 노트를 한 번에 내보낸다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 머리에 서식이 있는 LaTeX 파일의 서식은 바꾸지 않습니다.
- 컴파일 설정과 내보내기 설정은 같은 서식 · 저자 · 날짜를 씁니다.
### 결정
- 기록에서 찾은 결정이 아직 없습니다(12/7 바꿀 때).

<!-- en -->
- Compiling uses the project template as the default. "Choose compile template…" opens the "Compile settings" box. In this box the user changes the template, the authors and the date, or resets them to the defaults.
  - This browser remembers the user's choice for each project, separately for manuscripts and notes.
  - A LaTeX file with its own preamble has no template choice.
  - For the authors, select include or do not include, and if the user includes them, select the order. The date is none, today or a set date.
- A block in a note (`> [!theorem] title`) becomes a LaTeX environment such as theorem in the PDF and gets a number. The app defines the environment only when the template does not. Highlights, tags and labels are not in the PDF.
- Export opens the "Export settings" box. The two boxes use the same template, authors and date. The default for manuscripts is to include the authors, and the default for notes is not to include them.
- If the chosen template needs TeX packages this computer lacks, both boxes ask under the template field whether to install them now. Compile and export still work without installing. If a compile cannot find a package, the error list asks "Install and compile again" ("TeX" in [LaTeX](#/about/settings/latex)).
- A compile reads only the files of the project and the library. TikZ figures and template previews do the same. The folders of TeX, the user's TEXMF and fonts stay readable. If a document calls a file in another folder, the error list gives the reason. This limit is only on macOS.
  - A link inside the project that points to another folder is not read. Copy the file into the project.
  - Figures in a Markdown note use only files inside the project and the library, in both the PDF and the export. This is the same on every system. A figure outside them becomes a box with its name, and the compile error list and the exported `README.txt` name it.
  - If the whole figure folder of a project or the library is a link to a folder outside, its figures are left out of the PDF and the export.
- Export each note, or select several notes on the manuscript screen and export them together.
- The shared preamble of a project made without a library template (`workbench/preamble.tex`) follows the screen language. In Korean it loads kotex and Korean fonts; in English it leaves them out and only notes, as a comment, the line that adds kotex (kotex needs its own TeX install, so the first compile does not stop on it).
### Purpose
- The user wants to make notes and manuscripts into PDFs with the same project template, to read and to hand over.
### Intent
- The project decides the template, and the user chooses only what changes each time, such as authors and date.
### Done when
- The user actually uses compile and export in the user's research.
- The user exports several notes at once from the manuscript screen.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Do not change the template of a LaTeX file that has its own preamble.
- The compile settings and the export settings use the same template, authors and date.
### Decisions
- No decision found in the records yet (when this was converted on 12/7).
