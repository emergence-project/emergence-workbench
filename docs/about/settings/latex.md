---
id: latex
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: LaTeX, en: LaTeX }
goal:
  ko: 사용자는 LaTeX 편집기 · 공용 명령어 · 내보내기 서식을 한 쪽에서 맞추고, 노트와 개념노트가 같은 명령어로 컴파일된다.
  en: The user sets the LaTeX editor, the shared macros and the export templates on one page, and notes and concept notes compile with the same macros.
summary:
  ko: 편집기(글꼴 · 크기 · 줄 간격과 미리보기), 명령어(개념노트와 노트 컴파일이 함께 쓰는 concepts/macros.tex, 한 연구의 workbench/macros.tex가 앞섬), 서식(기본 문서 · PRB · PRL · 발표 같은 서식을 모아 두고 골라 씀) 세 부분입니다.
  en: Three parts. Editor (font, size, line spacing and a preview), Macros (concepts/macros.tex shared by concept notes and note compiling; a project's own workbench/macros.tex takes precedence) and Templates (keep templates such as a basic document, PRB, PRL and a talk, and choose one).
code: [apps/web/src/LatexSetupPage.tsx, apps/web/src/LatexMacros.tsx, apps/server/src/routes/latexSetup.ts, apps/server/src/latex.ts]
---
<!-- ko -->
- LaTeX 설정은 세 부분입니다.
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
### 결정
- 기록에서 찾은 결정이 아직 없습니다(12/7 바꿀 때).

<!-- en -->
- LaTeX settings have three parts.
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
### Decisions
- No decision found in the records yet (when this was converted on 12/7).
