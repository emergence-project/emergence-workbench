---
title: { ko: 참고 자료, en: Reference materials }
summary:
  ko: 왼쪽 사이드바 「참고 자료」는 프로젝트 밖에서 온 논문 PDF와 파일을 모읍니다.
  en: References in the left sidebar collects paper PDFs and files that come from outside the project.
code:
  - apps/web/src/Materials.tsx
  - apps/server/src/materials.ts
prs: [294, 316, 364]
---
<!-- ko -->
- **참고 자료는 프로젝트 밖에서 온 파일입니다.** 앱은 `workbench/materials/` 폴더와 `sources.materials`에 적은 폴더에서 파일을 읽습니다.
- 사용자는 왼쪽 사이드바의 「참고 자료」를 펼쳐 파일을 봅니다. 앱은 PDF, 그림, HTML을 앱 안에서 엽니다. 앱은 다른 파일을 컴퓨터의 기본 앱으로 엽니다.
- 사용자가 파일을 목록에 끌어다 놓으면 앱이 파일을 추가합니다.
- **목록은 파일을 두 묶음으로 나눕니다.**
  - 「논문」은 논문 라이브러리로 가는 줄과 프로젝트 bib에 있는 논문의 PDF를 보입니다.
  - 「원자료」는 다른 PDF, 발표 자료, 그림, 글 문서를 보입니다.
- 목록은 자료 폴더의 Markdown 파일과 텍스트 파일을 보이지 않습니다. 사용자는 이 파일을 왼쪽 사이드바 머리줄의 ⋯ › 「파일」에서 봅니다.
- HTML 문서의 스크립트는 앱의 자료를 읽지 못합니다.
- **참고 자료는 논문 라이브러리에 있는 논문의 PDF를 보이지 않습니다.** 사용자가 맨 위의 「논문 N편」을 누르면 앱이 논문 라이브러리를 엽니다.
- 노트가 인용만 한 논문은 그 노트 화면의 「인용한 논문」에 있습니다.
- 사용자가 논문 PDF 줄의 「＋ 문헌노트」를 누르면 앱이 그 논문의 문헌노트를 만듭니다.
### 결정
- 2026-10-29 **참고 자료에는 프로젝트 밖에서 온 것만 둔다.** 사용자가 쓴 글은 노트로 둔다.
<!-- en -->
- **Reference materials are files that come from outside the project.** The app reads the files in the `workbench/materials/` folder and in the folders listed in `sources.materials`.
- Expand "References" in the left sidebar to see the files. The app opens PDFs, images and HTML inside the app. It opens other files in the default app of the computer.
- Drag a file onto the list to add it.
- **The list has two groups.**
  - "Papers" shows a row that opens the paper library, and the PDFs of papers in the project bib.
  - "Source files" shows other PDFs, slides, images and text documents.
- The list does not show Markdown files or text files from the materials folders. You can see these files in ⋯ › "Files" in the header row of the left sidebar.
- The scripts in an HTML document cannot read the app's data.
- **References does not show the PDFs of papers that are in the paper library.** Click "N papers" at the top to open the paper library.
- A paper that a note only cites is in "Cited papers" on the screen of that note.
- Click "＋ Literature note" on the row of a paper PDF to make a literature note for that paper.
### Decisions
- 2026-10-29 **Reference materials hold only what comes from outside the project.** Text that you write goes in notes.
