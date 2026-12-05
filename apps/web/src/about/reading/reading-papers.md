---
title: { ko: 논문 읽기, en: Reading papers }
summary:
  ko: 앱은 논문 PDF 옆의 오른쪽 사이드바에 정보, 기록, 에이전트 대화를 보입니다. 논문의 기록은 지식 라이브러리에 저장됩니다.
  en: The app shows the info, the records and the agent conversation in the right sidebar next to the paper PDF. The records of a paper are saved in the knowledge library.
code:
  - apps/web/src/PdfView.tsx
  - apps/web/src/PdfNavPanels.tsx
  - apps/web/src/pdfNav.ts
  - apps/web/src/PdfElsewhere.tsx
  - apps/web/src/PaperRead.tsx
  - apps/web/src/PaperInfo.tsx
  - apps/web/src/PdfFolderSettings.tsx
  - apps/server/src/paperPeek.ts
  - apps/server/src/paperNotesMigrate.ts
  - apps/web/src/PapersPage.tsx
  - apps/server/src/papers.ts
---
<!-- ko -->
- **사용자가 논문을 열면 앱이 PDF와 오른쪽 사이드바를 보입니다.** 사용자는 오른쪽 레일의 버튼으로 정보, 기록, 에이전트 대화를 고릅니다.
- **PDF 머리줄은 PDF를 움직이고 찾는 버튼을 담습니다.**
  - 왼쪽에는 목차, 이전 쪽, 쪽 번호, 다음 쪽이 있습니다.
  - 오른쪽에는 찾기, 하이라이트, 코멘트, 축소, 비율, 확대가 있습니다. 사용자가 비율을 누르면 앱이 PDF를 칸의 폭에 맞춥니다.
  - 칸이 좁으면 앱이 버튼 이름을 먼저 숨깁니다. 그다음에는 확대 버튼과 쪽 버튼을 숨깁니다.
- **목차 버튼은 PDF의 목차를 왼쪽 사이드바에 보입니다.** 왼쪽 사이드바가 닫혀 있으면 앱이 목차를 PDF 왼쪽에 보입니다. 목차는 지금 읽는 절에 세로 막대를 보입니다.
- 사용자는 ⌘F로 PDF의 글을 찾습니다. Enter는 다음 결과로 가고, ⇧Enter는 이전 결과로 갑니다.
- 사용자가 인용, 식, 그림 번호의 링크를 누르면 앱이 그 자리로 갑니다. 「돌아가기」는 앞에서 보던 자리로 갑니다.
- 사용자가 논문을 다시 열면 앱이 마지막에 읽던 쪽과 비율로 엽니다. 이 브라우저가 쪽과 비율을 기억합니다.
- **논문의 기록은 노트의 기록과 같은 카드입니다.** 카드의 윗줄은 기록의 종류와 쪽을 보입니다. 기록 목록은 메모, 할 일, 질문을 보입니다. 하이라이트는 PDF에 보입니다.
- 사용자가 답할 기록이 있으면 오른쪽 레일의 기록 버튼이 주황 수를 보입니다.
- **앱은 논문마다 기록 파일 하나를 둡니다.** 파일은 지식 라이브러리의 `workbench/comments/paper-<키>.md`입니다. 앱은 설정 › 동기화에 적은 시간 뒤에 파일을 GitHub에 올립니다. 에이전트는 `list_records`에 프로젝트 이름 `_library`를 주고 이 기록을 읽습니다.
- 앱은 옛 형식의 논문 정리를 이 파일로 한 번 옮깁니다. 앱은 옛 파일을 `comments/.migrated/<키>/`에 보관합니다. 앱이 읽지 못한 옛 파일은 제자리에 남고, 앱은 그 논문의 기록에 메모로 알립니다.
- **정보 칸은 기본정보, 서지, 연결을 보입니다.** 앱은 값이 없는 줄을 숨깁니다.
  - 기본정보는 이름, 종류, 파일, 고친 때입니다. 파일은 `references.bib`의 키입니다.
  - 고친 때는 그 논문의 `references.bib` 항목이나 `papers.yaml` 항목을 마지막으로 고친 커밋의 날짜와 작성자입니다. 커밋하지 않은 고침이 있으면 앱이 「올리기 전 고침 있음」을 보입니다.
  - 서지는 저자, 연도, 출처, arXiv, DOI, PDF입니다. PDF 줄에는 PDF를 열고 받고 찾는 버튼이 있습니다.
  - 연결은 분류, 프로젝트, 기록입니다. 사용자는 머리줄의 연필을 켜고 분류와 프로젝트를 고칩니다. 앱은 사용자가 고르는 즉시 저장합니다.
- **앱은 PDF를 PDF 폴더에 보관합니다.** 사용자는 설정 › 라이브러리 관리에서 iCloud, Google Drive, 이 컴퓨터의 폴더를 고릅니다. 사용자가 폴더를 고르지 않으면 앱은 라이브러리의 `pdfs` 폴더를 씁니다.
- PDF가 클라우드에만 있으면 앱이 PDF를 먼저 받습니다. 앱이 PDF를 받지 못하면 그 까닭과 「다시 시도」 버튼을 보입니다.
- macOS가 앱 서버의 클라우드 받기를 막으면 앱은 macOS의 `osascript`로 PDF를 받습니다.
### 지킬 것
- 두 컴퓨터가 같은 라이브러리를 받아도 앱은 옛 정리를 한 번만 옮깁니다.
### 결정
- 2026-11-29 **논문 정리를 기록으로 합친다.** 출처: 사용자 결정 「논문 정리를 기록으로」.
- 2026-11-30 **논문의 정보 칸은 다른 문서와 같은 양식을 쓴다.** 출처: 사용자 결정 「화면 결정 모음」 8d–8f.
<!-- en -->
- **When you open a paper, the app shows the PDF and the right sidebar.** Use the buttons on the right rail to select the info, the records or the agent conversation.
- **The PDF header row has the buttons to move through the PDF and to search it.**
  - The left side has contents, previous page, page number and next page.
  - The right side has find, highlight, comment, zoom out, ratio and zoom in. Click the ratio to fit the PDF to the width.
  - In a narrow panel, the app hides the button names first. Then it hides the zoom buttons and the page buttons.
- **The contents button shows the contents of the PDF in the left sidebar.** If the left sidebar is closed, the app shows the contents to the left of the PDF. A vertical bar marks the section that you are reading.
- Press ⌘F to find text in the PDF. Enter goes to the next result. ⇧Enter goes to the previous result.
- Click the link of a citation, an equation or a figure number to go to that place. "Back" returns you to the place where you were.
- When you open a paper again, the app opens it at the last page and ratio. This browser remembers them.
- **The records of a paper use the same cards as the records of a note.** The top line of a card shows the kind of record and the page. The list shows memos, to-dos and questions. Highlights show on the PDF.
- If a record waits for your answer, the Records button on the right rail shows an orange number.
- **The app keeps one record file for each paper.** The file is `workbench/comments/paper-<key>.md` in the knowledge library. The app pushes the file to GitHub after the time set in Settings › Sync. Agents read these records with `list_records` and the project name `_library`.
- The app converts paper notes in the old format to this file once. It keeps the old files in `comments/.migrated/<key>/`. An old file that the app cannot read stays in its place, and a memo in the records of that paper tells you about it.
- **The Info column shows Basic info, Citation and Connections.** The app hides lines that have no value.
  - Basic info is the name, kind, file and last change. The file is the key in `references.bib`.
  - The last change is the date and author of the last commit that changed the entry of the paper in `references.bib` or `papers.yaml`. If there are changes that are not committed, the app shows "Changes not yet committed".
  - Citation is the authors, year, venue, arXiv, DOI and PDF. The PDF line has the buttons to open, download and find the PDF.
  - Connections are the subject, projects and records. Turn on the pencil in the header row to change the subject and the projects. The app saves each choice immediately.
- **The app keeps the PDFs in PDF folders.** Select folders in iCloud, in Google Drive or on this computer in Settings › Library. If you select no folder, the app uses the `pdfs` folder in the library.
- If a PDF is only in the cloud, the app downloads it first. If the download fails, the app shows the reason and a "Try again" button.
- If macOS blocks a cloud download by the app server, the app downloads the PDF with `osascript`, which is part of macOS.
### Keep
- When two computers receive the same library, the app converts the old notes only once.
### Decisions
- 2026-11-29 **Paper notes become records.** Source: your decision "paper notes become records".
- 2026-11-30 **The Info column of a paper uses the same form as other documents.** Source: your decision "screen decisions" 8d–8f.
