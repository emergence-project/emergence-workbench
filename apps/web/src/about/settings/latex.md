---
id: latex
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: LaTeX, en: LaTeX }
goal:
  ko: 사용자는 TeX 설치 · LaTeX 편집기 · 공용 명령어 · 내보내기 서식을 한 쪽에서 맞추고, 노트와 개념노트가 같은 명령어로 컴파일된다.
  en: The user sets up TeX, the LaTeX editor, the shared macros and the export templates on one page, and notes and concept notes compile with the same macros.
summary:
  ko: TeX(누락 패키지를 보이고 설치), 편집기(글꼴 · 크기 · 줄 간격과 미리보기), 명령어(개념노트와 노트 컴파일이 함께 쓰는 concepts/macros.tex, 한 연구의 workbench/macros.tex가 앞섬), 서식(기본 문서 · PRB · PRL · 발표 같은 서식을 모아 두고 골라 씀) 네 부분입니다.
  en: Four parts. TeX (shows missing packages and installs them), Editor (font, size, line spacing and a preview), Macros (concepts/macros.tex shared by concept notes and note compiling; a project's own workbench/macros.tex takes precedence) and Templates (keep templates such as a basic document, PRB, PRL and a talk, and choose one).
code: [apps/web/src/LatexSetupPage.tsx, apps/web/src/TexSection.tsx, apps/server/src/texTools.ts, apps/server/src/routes/tex.ts, apps/web/src/LatexMacros.tsx, apps/server/src/routes/latexSetup.ts, apps/server/src/latex.ts]
---
<!-- ko -->
- LaTeX 설정은 네 부분입니다.
- **TeX**: 맨 위에서 이 컴퓨터의 TeX(종류 · 연도)를 보이고, 노트 PDF · 서식마다 · tikz 미리 보기가 쓰는 패키지와 프로그램 가운데 누락된 것을 쓰는 곳마다 보입니다.
  - 사용자가 「누락 N개 설치」를 누르면 앱이 `tlmgr`로 설치하고 진행 막대와 마지막 로그를 보입니다. 15분이 넘으면 멈춥니다.
  - TeX가 없으면 「TinyTeX 설치」가 공식 스크립트로 사용자 폴더(맥은 `~/Library/TinyTeX`)에 설치합니다. 그 폴더가 이미 있으면 설치하지 않습니다.
  - MacTeX처럼 관리자 권한이 필요한 TeX는 설치하지 않고 `sudo tlmgr install …` 명령과 복사 단추를 보입니다.
  - 원고 · 라이브러리의 「.sty not found」 오류와 계정 › TeX 줄에는 이 절로 가는 링크가 있습니다.
- **편집기**: 글꼴 · 크기 · 줄 간격과 미리보기.
- **명령어**: 개념노트와 노트 컴파일이 함께 쓰는 `concepts/macros.tex`. 한 연구 전용은 그 저장소의 `workbench/macros.tex`가 앞섭니다.
- **서식**: 서식 여럿을 모아 두고 골라 씁니다(기본 문서(article), PRB · PRL(revtex), 발표(beamer)).
  - 서식마다 이름 · 종류 · 문서 종류 줄 · 패키지를 고칩니다.
  - 복사해 새로 만들기 · 삭제 · 내보내기 기본 정하기를 합니다.
### 목적
- 노트와 개념노트가 다른 명령어로 컴파일되면 같은 기호가 다르게 보이고, 내보낼 때마다 서식을 손으로 맞추기는 번거롭습니다.
### 의도
- 편집기 · 명령어 · 서식을 한 쪽에 모으고, 명령어는 라이브러리 하나를 모든 연구가 함께 쓰되 한 연구 전용이 앞서게 합니다.
### 종결 조건
- 사용자는 LaTeX 설정을 실제 연구에 쓴다.
- 사용자가 명령어를 고치면 노트와 개념노트가 같은 명령어로 컴파일된다.
- 사용자는 내보낼 때 고른 서식이 기본으로 쓰인다.
### 범위 밖
- 노트의 컴파일과 내보내기 자체는 [컴파일](#/about/notes/compile)과 [내보내기](#/about/notes/export)가 다룹니다.
### 중단 조건
- 사용자가 LaTeX 설정을 각 연구 저장소에만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 한 연구의 `workbench/macros.tex`가 공용 `concepts/macros.tex`보다 앞섭니다.
- 개념노트와 노트 컴파일은 같은 명령어 파일을 씁니다.
- 앱은 사용자가 단추를 누를 때만 TeX와 패키지를 설치하고, 관리자 권한(sudo)으로는 설치하지 않습니다.
### 결정
- 기록에서 찾은 결정이 아직 없습니다(12/7 바꿀 때).

<!-- en -->
- LaTeX settings have four parts.
- **TeX**: at the top, shows this computer's TeX (kind and year) and, for each place that uses it (note PDF, each template, tikz preview), the packages and programs that are missing.
  - When the user presses "Install N missing", the app installs them with `tlmgr` and shows a progress bar and the last log lines. It stops after 15 minutes.
  - Without TeX, "Install TinyTeX" runs the official script into the user's folder (`~/Library/TinyTeX` on a Mac). It does not install if that folder already exists.
  - TeX that needs admin rights, such as MacTeX, is not installed; the page shows the `sudo tlmgr install …` command and a copy button.
  - The ".sty not found" errors in manuscripts and the library, and the TeX row in Account, link to this section.
- **Editor**: font, size, line spacing and a preview.
- **Macros**: `concepts/macros.tex`, shared by concept notes and note compiling. A project's own `workbench/macros.tex` takes precedence.
- **Templates**: keep several templates and choose one (basic document (article), PRB and PRL (revtex), talk (beamer)).
  - For each template the user edits the name, kind, document class line and packages.
  - The user can copy one into a new one, delete it, or make it the export default.
### Purpose
- If notes and concept notes compile with different macros, the same symbol looks different, and fitting a template by hand for every export is a chore.
### Intent
- Gather the editor, macros and templates on one page; all projects share the library's macros, and a project's own macros come first.
### Done when
- The user actually uses the LaTeX settings in their research.
- When the user edits the macros, notes and concept notes compile with the same macros.
- The template the user picked is used by default when exporting.
### Out of scope
- Compiling and exporting notes belong to [Compile](#/about/notes/compile) and [Export](#/about/notes/export).
### Stop when
- The user decides it is better to keep LaTeX settings only in each research repository.
### Keep
- A project's `workbench/macros.tex` takes precedence over the shared `concepts/macros.tex`.
- Concept notes and note compiling use the same macros file.
- The app installs TeX and packages only when the user presses the button, and never with admin rights (sudo).
### Decisions
- No decision found in the records yet (when this was converted on 12/7).
