---
id: latex
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 문서 설정, en: Document settings }
goal:
  ko: 사용자는 TeX 설치 · LaTeX 편집기 · 공용 명령어 · 내보내기 서식을 한 쪽에서 맞추고, 노트와 개념노트가 같은 명령어로 컴파일된다.
  en: The user sets up TeX, the LaTeX editor, the shared macros and the export templates on one page, and notes and concept notes compile with the same macros.
summary:
  ko: TeX(설치된 패키지를 보임), 편집기(글꼴 · 크기 · 줄 간격과 미리보기), 명령어(개념노트와 노트 컴파일이 함께 쓰는 concepts/macros.tex, 한 연구의 workbench/macros.tex가 앞섬), 서식(기본 문서 · PRB · PRL · 발표 같은 서식을 모아 두고 골라 씀) 네 부분입니다.
  en: Four parts. TeX (shows the installed packages), Editor (font, size, line spacing and a preview), Macros (concepts/macros.tex shared by concept notes and note compiling; a project's own workbench/macros.tex takes precedence) and Templates (keep templates such as a basic document, PRB, PRL and a talk, and choose one).
code: [apps/web/src/LatexSetupPage.tsx, apps/web/src/TexSection.tsx, apps/web/src/texStatus.tsx, apps/server/src/texTools.ts, apps/server/src/routes/tex.ts, apps/web/src/LatexMacros.tsx, apps/server/src/routes/latexSetup.ts, apps/server/src/latex.ts]
---
<!-- ko -->
- 설정 › 문서(옛 이름 「LaTeX」, 명세 161)는 네 부분입니다.
- **TeX**: 맨 위에서 이 컴퓨터의 TeX(종류 · 연도)와 설치된 패키지를 보입니다. 패키지마다 그것을 쓰는 곳(노트 PDF · 서식 · tikz 미리 보기)을 붙이고, 찾기 칸과 「서식에 쓰는 것만」으로 좁힙니다.
  - 누락된 패키지는 이 절에서 한꺼번에 설치하지 않고, 쓰는 자리에서 묻습니다. 서식을 만들거나 고르면 서식 설정 맨 위(「설치」 · 「나중에」), 컴파일 설정 · 내보내기 설정의 서식 칸 아래에서, 컴파일이 패키지를 찾지 못하면 오류 목록 아래(「설치하고 다시 컴파일」)에서 묻습니다. 서식 카드에는 「누락 N」이 붙습니다.
  - tikz 미리 보기에 빠진 것(`standalone` · `dvisvgm` 등)은 작업물 화면에서 묻습니다. 못 그린 tikz가 있으면 목록 위(「설치」 · 「나중에」)와 그 그림 보기의 그림 위에서, tikz 원본 수정 창에서는 글 칸 위에서 묻습니다. 설치가 끝나면 tikz 그림을 다시 그립니다.
  - 사용자가 「설치」를 누르면 앱이 그 서식의 누락만 `tlmgr`로 설치하고, 진행 막대와 결과를 물은 자리에 보입니다. 15분이 넘으면 멈춥니다. 매번 묻고, 묻지 않고 설치하는 설정은 없습니다.
  - TeX가 없으면 「TinyTeX 설치」가 공식 스크립트로 사용자 폴더(맥은 `~/Library/TinyTeX`)에 설치합니다. 그 폴더가 이미 있으면 설치하지 않습니다. 서식에 필요한 패키지는 그 서식을 쓸 때 묻습니다.
  - 오류가 없다고 한 파일이 컴파일에 고른 서식이 쓰는 패키지면, 그 서식의 빠진 패키지를 모두 묻고 「모두 설치하고 다시 컴파일」로 한 번에 설치합니다. 원고가 직접 부른 패키지는 오류마다 하나씩 묻습니다.
  - MacTeX처럼 관리자 권한이 필요한 TeX는 설치하지 않고, 물은 자리에 `sudo tlmgr install …` 명령과 복사 단추를 보입니다.
- **편집기**: 글꼴 · 크기 · 줄 간격과 미리보기.
- **명령어**: 개념노트와 노트 컴파일이 함께 쓰는 `concepts/macros.tex`. 한 연구 전용은 그 저장소의 `workbench/macros.tex`가 앞섭니다.
- 라이브러리 경로에 공백이나 특수문자가 있으면 개념노트 · 문헌노트의 PDF를 만들 때 까닭을 알립니다. bibtex가 그런 경로를 읽지 못하기 때문입니다. 프로젝트 노트의 PDF는 라이브러리 경로에 공백이 있어도 만듭니다.
- **서식**: 서식 여럿을 모아 두고 골라 씁니다(기본 문서(article), PRB · PRL(revtex), 발표(beamer)).
  - 서식마다 이름 · 종류 · 문서 종류 줄 · 패키지를 고칩니다.
  - 복사해 새로 만들기 · 삭제 · 내보내기 기본 정하기를 합니다.
### 목적
- 노트와 개념노트가 다른 명령어로 컴파일되면 같은 기호가 다르게 보이고, 내보낼 때마다 서식을 손으로 맞추기는 번거롭습니다.
### 의도
- 편집기 · 명령어 · 서식을 한 쪽에 모으고, 명령어는 라이브러리 하나를 모든 연구가 함께 쓰되 한 연구 전용이 앞서게 합니다.
### 종결 조건
- 사용자는 문서 설정을 실제 연구에 쓴다.
- 사용자가 명령어를 고치면 노트와 개념노트가 같은 명령어로 컴파일된다.
- 사용자는 내보낼 때 고른 서식이 기본으로 쓰인다.
### 범위 밖
- 노트의 컴파일과 내보내기 자체는 [컴파일](#/about/notes/compile)과 [내보내기](#/about/common/export)가 다룹니다.
### 중단 조건
- 사용자가 문서 설정을 각 연구 저장소에만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 한 연구의 `workbench/macros.tex`가 공용 `concepts/macros.tex`보다 앞섭니다.
- 개념노트와 노트 컴파일은 같은 명령어 파일을 씁니다.
- 앱은 사용자가 단추를 누를 때만 TeX와 패키지를 설치하고, 관리자 권한(sudo)으로는 설치하지 않습니다. 누락은 쓰는 자리에서 매번 묻습니다.
### 결정
- 기록에서 찾은 결정이 아직 없습니다(12/7 바꿀 때).

<!-- en -->
- Settings › Documents (formerly LaTeX, spec 161) has four parts.
- **TeX**: at the top, shows this computer's TeX (kind and year) and its installed packages. Each package lists where it is used (note PDF, templates, tikz preview); a find box and "Used by templates only" narrow the list.
  - Missing packages are not installed here in one go; the app asks where they are needed. It asks at the top of a template's settings when the user makes or picks it ("Install" and "Later"), under the template field of the compile and export settings, and under the error list when a compile cannot find a package ("Install and compile again"). Template cards show "N missing".
  - What the tikz preview is missing (such as `standalone` and `dvisvgm`) is asked about on the Outputs screen. When a tikz figure could not be drawn, the app asks above the list ("Install" and "Later") and above that figure in the figure view; the tikz source edit window asks above the text area. After the install, the app draws the tikz figures again.
  - When the user presses "Install", the app installs only that template's missing packages with `tlmgr` and shows the progress bar and result where it asked. It stops after 15 minutes. It asks every time; there is no setting to install without asking.
  - Without TeX, "Install TinyTeX" runs the official script into the user's folder (`~/Library/TinyTeX` on a Mac). It does not install if that folder already exists. The packages a template needs are asked about when that template is used.
  - When the missing file is one that the template chosen for the compile uses, the app lists all the missing packages of that template and installs them at once with "Install all and compile again". A package that the manuscript loads directly is asked about one error at a time.
  - TeX that needs admin rights, such as MacTeX, is not installed; where the app asks, it shows the `sudo tlmgr install …` command and a copy button.
- **Editor**: font, size, line spacing and a preview.
- **Macros**: `concepts/macros.tex`, shared by concept notes and note compiling. A project's own `workbench/macros.tex` takes precedence.
- When the library path has spaces or special characters, making a concept or literature note's PDF shows the reason, because bibtex cannot read such a path. A project note's PDF is still made when the library path has spaces.
- **Templates**: keep several templates and choose one (basic document (article), PRB and PRL (revtex), talk (beamer)).
  - For each template the user edits the name, kind, document class line and packages.
  - The user can copy one into a new one, delete it, or make it the export default.
### Purpose
- If notes and concept notes compile with different macros, the same symbol looks different, and fitting a template by hand for every export is a chore.
### Intent
- Gather the editor, macros and templates on one page; all projects share the library's macros, and a project's own macros come first.
### Done when
- The user actually uses the document settings in their research.
- When the user edits the macros, notes and concept notes compile with the same macros.
- The template the user picked is used by default when exporting.
### Out of scope
- Compiling and exporting notes belong to [Compile](#/about/notes/compile) and [Export](#/about/common/export).
### Stop when
- The user decides it is better to keep document settings only in each research repository.
### Keep
- A project's `workbench/macros.tex` takes precedence over the shared `concepts/macros.tex`.
- Concept notes and note compiling use the same macros file.
- The app installs TeX and packages only when the user presses the button, and never with admin rights (sudo). It asks about missing packages where they are used, every time.
### Decisions
- No decision found in the records yet (when this was converted on 12/7).
