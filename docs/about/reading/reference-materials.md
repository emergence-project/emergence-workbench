---
id: reference-materials
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 참고 자료, en: Reference materials }
goal:
  ko: 사용자는 프로젝트 밖에서 온 PDF · 발표 자료 · 그림을 프로젝트 안에서 열고, 그 가운데 논문은 논문 라이브러리로 잇는다.
  en: The user opens the PDFs, slides and images that come from outside a project inside that project, and links the papers among them to the paper library.
summary:
  ko: 참고 자료는 프로젝트 밖에서 온 논문 PDF와 파일을 모읍니다. 논문 라이브러리에 있는 논문은 보이지 않고 라이브러리로 이어집니다.
  en: Reference materials collect the paper PDFs and files that come from outside the project. Papers that are in the paper library do not show; they lead to the library.
code:
  - apps/web/src/Materials.tsx
  - apps/server/src/materials.ts
  - apps/server/src/routes/materials.ts
---
<!-- ko -->
- 참고 자료는 프로젝트 밖에서 온 파일입니다. 앱은 `workbench/materials/` 폴더와 `sources.materials`에 적은 폴더에서 파일을 읽습니다.
- 앱은 PDF, 그림, HTML을 앱 안에서 엽니다. 앱은 다른 파일을 컴퓨터의 기본 앱으로 엽니다.
- 사용자가 파일을 목록에 끌어다 놓으면 앱이 파일을 추가합니다.
- 목록은 파일을 두 묶음으로 나눕니다.
  - 「논문」은 논문 라이브러리로 가는 줄과 프로젝트 bib에 있는 논문의 PDF를 보입니다.
  - 「원자료」는 다른 PDF, 발표 자료, 그림, 글 문서를 보입니다.
- 목록은 자료 폴더의 Markdown 파일과 텍스트 파일을 보이지 않습니다.
- HTML 문서의 스크립트는 앱의 자료를 읽지 못합니다.
- 참고 자료는 논문 라이브러리에 있는 논문의 PDF를 보이지 않습니다. 앱은 그 논문들을 「논문 N편」 한 줄로 논문 라이브러리에 잇습니다.
- 노트가 인용만 한 논문은 그 노트 화면의 「인용한 논문」에 있습니다.
- 사용자는 논문 PDF에서 「＋ 문헌노트」로 그 논문의 문헌노트를 만듭니다.
### 목적
- 프로젝트 밖에서 받은 자료(논문 PDF · 발표 자료 · 강의 자료)가 연구 글과 섞이면 무엇을 사용자가 썼는지 구별되지 않습니다.
### 의도
- 프로젝트 밖에서 온 것만 참고 자료에 두고, 논문은 논문 라이브러리 한 곳으로 잇습니다.
### 종결 조건
- 사용자는 참고 자료를 실제 연구에 쓴다.
- 사용자는 발표 자료 HTML을 앱 안에서 연다.
- 사용자는 참고 자료의 논문 PDF에서 문헌노트를 만든다.
### 범위 밖
- 사용자가 쓴 글(10/29). 사용자가 쓴 글은 노트로 둡니다.
### 중단 조건
- 사용자가 프로젝트 밖의 자료를 앱 밖에서 여는 편이 낫다고 판단할 때.
### 지킬 것
- 참고 자료에는 프로젝트 밖에서 온 것만 둡니다.
- HTML 문서의 스크립트는 앱의 자료를 읽지 못합니다.
- 라이브러리에 있는 논문은 참고 자료에 두 번 보이지 않습니다.
### 결정
- **참고 자료에는 PDF · 그림 · 글 문서만 두고 코드 파일은 뺀다.** (2026-10-28)
  - 출처: #294
- **참고 자료에는 프로젝트 밖에서 온 것만 둔다. 사용자가 쓴 글은 노트로 둔다.** (2026-10-29)
- **참고 자료를 두 묶음으로 나눈다.** (2026-10-30)
  - 출처: #316
- **참고 자료의 HTML 문서(발표 슬라이드 · 강의 자료)를 작업 화면에서 연다.** (2026-11-04)
  - 출처: #364

<!-- en -->
- Reference materials are files that come from outside the project. The app reads the files in the `workbench/materials/` folder and in the folders listed in `sources.materials`.
- The app opens PDFs, images and HTML inside the app. It opens other files in the default app of the computer.
- Drag a file onto the list to add it.
- The list has two groups.
  - "Papers" shows a row that opens the paper library, and the PDFs of papers in the project bib.
  - "Source files" shows other PDFs, slides, images and text documents.
- The list does not show Markdown files or text files from the materials folders.
- The scripts in an HTML document cannot read the app's data.
- Reference materials do not show the PDFs of papers that are in the paper library. The app links those papers to the paper library with one "N papers" row.
- A paper that a note only cites is in "Cited papers" on the screen of that note.
- On a paper PDF, "＋ Literature note" makes a literature note for that paper.
### Purpose
- When materials from outside a project (paper PDFs, slides, lecture materials) mix with research text, the user cannot tell what they wrote.
### Intent
- Keep only what comes from outside the project in reference materials, and link papers to one place, the paper library.
### Done when
- The user actually uses reference materials in their research.
- The user opens an HTML slide deck inside the app.
- The user makes a literature note from a paper PDF in reference materials.
### Out of scope
- Text that the user writes (10/29). Text that the user writes goes in notes.
### Stop when
- The user decides that it is better to open materials from outside the project outside the app.
### Keep
- Reference materials hold only what comes from outside the project.
- The scripts in an HTML document cannot read the app's data.
- A paper in the library does not show twice in reference materials.
### Decisions
- **Reference materials hold only PDFs, images and text documents; code files are left out.** (2026-10-28)
  - Source: #294
- **Reference materials hold only what comes from outside the project. Text that the user writes goes in notes.** (2026-10-29)
- **Reference materials are split into two groups.** (2026-10-30)
  - Source: #316
- **HTML documents in reference materials (slides, lecture materials) open on the work screen.** (2026-11-04)
  - Source: #364
