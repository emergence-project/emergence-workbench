---
id: figure-library
card: feature
tier: core
status: done
definition: layout/library
component: 작업물
title: { ko: 그림 라이브러리, en: Figure library }
goal:
  ko: 사용자는 노트에 넣는 그림을 공용과 프로젝트 전용으로 나누어 한 목록에서 찾고, 이름 · 설명 · 분류를 고친다.
  en: The user finds the figures that they put in notes in one list, split into shared and project figures, and edits their names, descriptions and subjects.
summary:
  ko: 레일 「그림」은 노트에 넣는 그림을 모읍니다. 그림은 공유 라이브러리나 프로젝트의 저장소에 있고, 이름과 설명은 `figures.yaml`에 있습니다.
  en: Figures on the rail collects the figures that the user puts in notes. A figure is in the shared library or in the repository of a project, and names and descriptions are in `figures.yaml`.
code:
  - apps/web/src/FiguresPage.tsx
  - apps/web/src/FigurePreview.tsx
  - apps/web/src/figureView.ts
  - apps/server/src/figures.ts
  - apps/web/src/PictureGallery.tsx
  - apps/web/src/figureEmbed.ts
  - apps/server/src/figureEmbeds.ts
  - apps/web/src/api/figures.ts
  - apps/server/src/routes/figures.ts
---
<!-- ko -->
- 그림 라이브러리는 노트에 넣는 그림의 목록입니다.
- 그림은 두 곳에 있습니다.
  - 공용 그림은 공유 라이브러리의 `figures/`에 있습니다.
  - 프로젝트 전용 그림은 그 저장소의 `workbench/figures/`에 있습니다.
- 노트는 그림을 `![[이름]]`이나 그림 문단 `![캡션](이름)`으로 넣습니다.
- 앱은 그림의 이름과 설명을 `figures.yaml`에 저장합니다.
- 찾기 입력란은 그림의 이름, 설명, 파일 이름으로 찾습니다. 첫 화면에서 찾으면 앱이 거른 목록을 엽니다. 앱은 찾던 글을 기억합니다.
- 사용자가 그림을 누르면 앱이 그림 화면을 엽니다. ←와 → 키는 앞 그림과 다음 그림으로 갑니다. Esc 키는 목록으로 갑니다.
- 정보 패널은 기본정보, 그림, 쓰는 노트를 보입니다. 앱은 값이 없는 줄을 숨깁니다.
  - 기본정보는 이름, 종류, 상태, 파일, 「고친 때」입니다. 종류는 tikz, svg, png, jpg, pdf입니다. 앱은 그림으로 바꾸지 못한 tikz에만 상태를 보입니다.
  - 「고친 때」는 그림 파일이나 `figures.yaml`의 그림 항목을 마지막으로 수정한 커밋의 날짜와 작성자입니다. 커밋하지 않은 변경사항이 있으면 앱이 「올리기 전 고침 있음」을 보입니다.
  - 파일 줄의 「복사」는 노트에 넣는 글 `![[이름]]`을 복사합니다. 「원본 수정」과 「Finder에서 보기」는 그림 파일을 엽니다.
  - 그림 절은 설명, 저장 위치, 분류입니다.
- 사용자는 연필을 켜고 이름, 설명, 분류를 고칩니다. 앱은 「저장」을 누르거나 연필을 끌 때 이름과 설명을 저장하고, 분류는 고르는 즉시 저장합니다. 사이드바를 닫아도 앱은 적던 글을 기억합니다.
### 목적
- 노트마다 그림 파일을 따로 두면 같은 그림을 여러 번 만들고, 어느 노트가 그 그림을 쓰는지 보이지 않습니다.
### 의도
- 여러 연구가 쓰는 그림은 라이브러리에, 한 연구의 그림은 그 저장소에 두고, 한 목록에서 찾아 노트에 넣습니다.
### 종결 조건
- 사용자는 그림 라이브러리를 실제 연구에 쓴다.
- 사용자는 그림을 찾아 「복사」한 글로 노트에 넣는다.
- 사용자는 그림의 정보에서 그 그림을 쓰는 노트를 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 그림을 노트 옆 파일로만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 프로젝트 그림이 같은 이름의 공용 그림보다 앞섭니다.
- 그림의 정보 패널은 논문과 같은 양식입니다.
### 결정
- 2026-11-29 그림의 찾기 입력란을 지식 · 논문처럼 본문 맨 위에 둔다(#804).
- 2026-11-30 그림의 정보 패널은 논문과 같은 양식을 쓴다(#834).

<!-- en -->
- The figure library is the list of figures that the user puts in notes.
- A figure is in one of two places.
  - Shared figures are in `figures/` in the shared library.
  - The figures of one project are in `workbench/figures/` in its repository.
- Notes put a figure in with `![[name]]` or a figure paragraph `![caption](name)`.
- The app saves the names and descriptions of figures in `figures.yaml`.
- The search box searches the name, the description and the file name. A search on the home screen opens the filtered list. The app remembers the search text.
- Click a figure to open the figure screen. The ← and → keys go to the previous and the next figure. The Esc key goes to the list.
- The Info panel shows Basic info, Figure and Used in. The app hides lines that have no value.
  - Basic info is the name, kind, status, file and last change. The kind is tikz, svg, png, jpg or pdf. The app shows the status only for a tikz file that it cannot render.
  - The last change is the date and author of the last commit that edited the figure file or its entry in `figures.yaml`. If there are changes that are not committed, the app shows "Changes not yet committed".
  - "Copy" in the file line copies the text `![[name]]`, which puts the figure in a note. "Edit source" and "Show in Finder" open the figure file.
  - The Figure section is the description, the storage location and the subject.
- Turn on the pencil to change the name, the description and the subject. The app saves the name and the description when the user clicks "Save" or turns off the pencil, and saves a subject immediately. If the user closes the sidebar, the app remembers the text that they typed.
### Purpose
- When each note keeps its own figure files, the user makes the same figure many times and cannot see which notes use a figure.
### Intent
- Keep figures that several projects use in the library and the figures of one project in its repository, find them in one list, and put them in notes.
### Done when
- The user actually uses the figure library in their research.
- The user finds a figure and puts it in a note with the text from "Copy".
- The user sees in the figure's Info the notes that use it.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to keep figures only as files next to notes.
### Keep
- A project figure wins over a shared figure of the same name.
- The Info panel of a figure uses the same form as a paper.
### Decisions
- 2026-11-29 The figure search box sits at the top of the body, as in Knowledge and Papers (#804).
- 2026-11-30 The Info panel of a figure uses the same form as a paper (#834).
