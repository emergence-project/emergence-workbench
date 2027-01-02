---
id: reading-papers
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 논문 읽기, en: Reading papers }
goal:
  ko: 사용자는 논문 PDF를 앱 안에서 목차 · 찾기 · 번호 링크로 따라 읽고, 그 옆에서 논문의 정보를 본다.
  en: The user reads a paper PDF in the app by following its contents, search and number links, and sees the paper's info beside it.
summary:
  ko: 앱은 논문 PDF 옆의 오른쪽 사이드바에 정보, 기록, 에이전트 대화를 보입니다. PDF는 목차 · 찾기 · 번호 링크와 돌아가기를 갖고, 마지막에 읽던 쪽으로 다시 열립니다.
  en: The app shows the info, the records and the agent conversation in the right sidebar next to the paper PDF. The PDF has contents, search, number links and Back, and opens again at the page the user last read.
code:
  - apps/web/src/PdfView.tsx
  - apps/web/src/PdfNavPanels.tsx
  - apps/web/src/pdfTouch.ts
  - apps/web/src/phone/PdfPages.tsx
  - apps/web/src/phone/PickedArea.tsx
  - apps/web/src/pdfNav.ts
  - apps/web/src/pdfPlace.ts
  - apps/web/src/PaperRead.tsx
  - apps/web/src/PaperInfo.tsx
  - apps/web/src/PaperAbstract.tsx
  - apps/web/src/abstractPeek.ts
  - apps/web/src/PapersPage.tsx
  - apps/server/src/papers.ts
  - apps/web/src/pdfjs.ts
  - apps/web/src/pdf.worker.ts
---
<!-- ko -->
- 사용자가 논문을 열면 앱이 PDF와 오른쪽 사이드바를 보입니다. 오른쪽 사이드바는 정보, 기록, 에이전트 대화를 보입니다.
- 논문 화면 머리줄의 「arXiv ↗」와 「출판사 ↗」는 그 논문의 외부 페이지를 엽니다(12/23). 앱은 있는 것만 보이고, 둘 다 있으면 둘 다 보입니다. 라이브러리에 넣기 전의 논문에도 같은 자리에 있습니다.
- 연 논문에 PDF가 없으면 PDF 자리에 「받아서 보기」가 있습니다(12/28). 누르면 앱이 arXiv에서 PDF를 PDF 폴더에 받고 그 자리에 보입니다. arXiv 번호가 없으면 버튼 대신 PDF를 넣는 방법을 보입니다.
- 목차는 PDF의 목차를 보이고, 지금 읽는 절을 표시합니다. 라이브러리에 넣기 전의 논문도 목차를 보입니다.
- 사용자는 ⌘F로 PDF의 글을 찾습니다. Enter는 다음 결과로 가고, ⇧Enter는 이전 결과로 갑니다.
- 사용자가 인용, 식, 그림 번호의 링크를 누르면 앱이 그 자리로 갑니다. 「돌아가기」는 앞에서 보던 자리로 갑니다.
- 사용자가 논문을 다시 열면 앱이 마지막에 읽던 쪽과 비율로 엽니다. 이 브라우저가 쪽과 비율을 기억합니다. 라이브러리에 넣기 전의 논문도 같고, 「＋ 추가」를 누르면 읽던 쪽에서 이어집니다(12/28).
- 라이브러리에 넣기 전의 논문은 PDF 머리줄의 「댓글」, 「하이라이트」, 「기록」을 비활성으로 보입니다(12/28). 마우스를 올리면 「추가하면 기록 · 댓글을 씁니다」가 나타납니다.
- 폰에서는 머리줄 하나 아래에 PDF의 쪽이 화면 폭을 다 씁니다(2027-01-02). 노트, 원고, 참고 자료의 PDF도 같습니다.
  - 머리줄에는 이름, 찾기, ⋯가 있습니다. ⋯에는 모은 댓글, 「논문 전체에 기록」, 「arXiv에서 열기」, 「출판사에서 열기」가 있습니다. 원고의 「컴파일」과 참고 자료의 「새 창」도 여기 있습니다. 넣기 전 논문은 머리줄에 「＋ 추가」를 두고 찾기를 ⋯에 둡니다.
  - 쪽 번호는 아래 가운데에 떠 있습니다. 넘기는 동안 뚜렷하고, 멈추면 옅어집니다. 누르면 쪽으로 가기와 목차가 열립니다.
  - 두 손가락으로 벌리면 PDF만 커집니다. 두 번 누르면 폭에 맞추고, 이미 맞으면 그 자리를 두 배로 키웁니다.
- 정보 패널은 초록, 기본정보, 서지, 연결을 보입니다. 앱은 값이 없는 줄을 숨깁니다.
  - 초록은 여섯 줄까지 보이고 「더 보기」로 폅니다. 앱은 사용자가 논문을 고른 채 0.5초가 지나면 그 논문의 arXiv 번호나 DOI를 arXiv나 Crossref로 보내 초록을 받습니다. 앱은 초록을 파일로 저장하지 않습니다. 초록이 없으면 이 절을 숨깁니다.
  - 논문 목록에서는 초록 아래의 「본문 보기」가 PDF를 엽니다. PDF가 없고 arXiv 번호가 있으면 「받아서 보기」가 PDF를 받고 바로 엽니다. 둘 다 없으면 버튼이 없습니다.
  - 기본정보는 이름, 종류, 파일, 「고친 때」입니다. 파일은 `references.bib`의 키입니다.
  - 「고친 때」는 그 논문의 `references.bib` 항목이나 `papers.yaml` 항목을 마지막으로 수정한 커밋의 날짜와 작성자입니다. 커밋하지 않은 변경사항이 있으면 앱이 「올리기 전 고침 있음」을 보입니다.
  - 서지는 저자, 연도, 출처, arXiv, DOI, PDF입니다.
  - 연결은 분류, 프로젝트, 기록입니다. 사용자는 연필을 켜고 분류와 프로젝트를 고칩니다. 앱은 사용자가 고르는 즉시 저장합니다.
### 목적
- 논문을 앱 밖의 PDF 보기로 읽으면, 읽은 자리와 그 논문의 기록 · 연결이 따로 놉니다.
### 의도
- 논문은 앱 안에서 읽고, 읽는 자리 옆에 그 논문의 정보 · 기록 · 대화를 둡니다.
### 종결 조건
- 사용자는 앱의 논문 읽기를 실제 연구에 쓴다.
- 사용자는 식 번호 링크를 따라갔다가 「돌아가기」로 읽던 자리에 온다.
- 사용자는 논문을 다시 열어 마지막에 읽던 쪽에서 잇는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 논문을 앱 밖의 PDF 보기로 읽는 편이 낫다고 판단할 때.
### 지킬 것
- 읽던 쪽과 비율은 이 브라우저가 기억합니다.
- 논문의 정보 패널은 다른 문서와 같은 양식입니다.
### 결정
- **논문 읽기에 PDF 목차 · 찾기 · 번호 따라가기와 돌아가기 · 읽던 쪽 기억을 둔다.** (2026-10-30)
  - 출처: #334
- **논문을 열면 PDF 목차를 왼쪽 사이드바에 보인다.** (2026-11-10)
  - 출처: #415, #418
- **넣기 전 논문도 PDF 목차를 보인다.** (2026-11-11)
  - 출처: #422
- **논문의 정보 패널은 다른 문서와 같은 양식을 쓴다.** (2026-11-30)
  - 출처: 사용자 결정 「화면 결정 모음」 8d–8f, #832
- **외부(arXiv · 출판사)로 가는 버튼을 논문 화면 머리줄에 둔다. 둘 다 있으면 둘 다 보인다.** (2026-12-23)
  - 까닭: 정보 칸을 닫아도 외부 페이지로 한 번에 간다.
  - 다시 볼 때: 좁은 화면에서 제목이 너무 잘린다는 말이 나올 때.
  - 출처: 피드백 12/23 00:59 (12/23 시안 카드에서 A를 고름)
- **고른 논문의 정보 패널 맨 위에 초록과 「본문 보기」를 둔다.** (2026-12-27)
  - 까닭: 본문을 열기 전에 초록으로 무슨 논문인지 알고, 버튼 한 번으로 연다.
  - 다시 볼 때: 고른 논문의 번호를 arXiv나 Crossref로 보내는 것이 불편하다는 말이 나올 때.
  - 출처: 피드백 12/27 00:21, 명세 153
- **넣기 전 논문의 PDF 머리줄에 댓글 · 하이라이트 · 기록을 비활성으로 두고 까닭은 마우스를 올릴 때 보인다. 추가하면 읽던 쪽에서 잇는다.** (2026-12-28)
  - 까닭: 안내가 정보 패널 맨 아래에만 있어 기능이 사라진 것처럼 보였다. 머리줄이나 정보 패널에 글을 늘 두는 것보다 이 방식이 낫다(사용자).
  - 다시 볼 때: 넣기 전 논문에서도 기록 · 댓글을 쓰게 할 때.
  - 출처: 피드백 12/28 21:15
- **폰에서는 PDF의 도구 막대와 둘째 머리줄을 없애고 쪽이 화면 폭을 다 쓴다. 도구는 ⋯와 쪽 번호에, 고른 것에 할 일은 화면 맨 아래의 칸에 둔다(사용자 승인).** (2027-01-02)
  - 까닭: 막대와 머리줄 셋이 좁은 화면의 윗부분을 차지했고, 고른 글 메뉴는 오른쪽이 잘렸다. 버린 안: 고른 곳 옆에 뜨는 카드(읽던 글을 가리고, 안드로이드의 복사 메뉴와 겹칠 수 있다).
  - 다시 볼 때: 고른 곳과 아래 칸이 멀어 불편하다는 말이 나올 때.
  - 출처: 2027-01-02 사용자 결정(시안 phone-pdf-menu의 B)

<!-- en -->
- When the user opens a paper, the app shows the PDF and the right sidebar. The right sidebar shows the info, the records and the agent conversation.
- "arXiv ↗" and "Publisher ↗" in the header row of the paper screen open the outside pages of the paper (12/23). The app shows only the ones that exist, and both when there are both. A paper that is not in the library yet has them in the same place.
- When an open paper has no PDF, "Download and read" is in the place of the PDF (12/28). It downloads the PDF from arXiv into the PDF folder and shows it there. When there is no arXiv number, the app shows how to add a PDF instead of the button.
- The contents show the contents of the PDF and mark the section that the user is reading. A paper that is not in the library yet also shows its contents.
- Press ⌘F to find text in the PDF. Enter goes to the next result. ⇧Enter goes to the previous result.
- Click the link of a citation, an equation or a figure number to go to that place. "Back" returns the user to the place where they were.
- When the user opens a paper again, the app opens it at the last page and ratio. This browser remembers them. This is the same for a paper that is not in the library yet, and "＋ Add" continues at the page the user was reading (12/28).
- A paper that is not in the library yet shows "Ask", "Highlight" and "Record" as disabled in the header row of the PDF (12/28). Point at one to see "Add it to use Record and Ask".
- On a phone, the pages of the PDF use the full width of the screen under one header row (2027-01-02). The PDFs of notes, manuscripts and reference materials look the same.
  - The header row holds the name, find and ⋯. The ⋯ has the collected asks, "Record on the whole paper", "Open on arXiv" and "Open at the publisher". "Compile" of a manuscript and "New window" of a reference are there too. A paper that is not in the library yet has "＋ Add" in the header row and find in ⋯.
  - The page number floats at the bottom center. It is clear while the user scrolls and pale when the page is still. Tap it to go to a page or to open the contents.
  - A pinch enlarges only the PDF. A double tap fits the page to the width, or doubles the size at that place when it already fits.
- The Info panel shows Abstract, Basic info, Citation and Connections. The app hides lines that have no value.
  - The abstract shows up to six lines, and "Show more" opens the rest. When a paper stays selected for half a second, the app sends its arXiv number or DOI to arXiv or Crossref to get the abstract. The app does not save the abstract to a file. When there is no abstract, the app hides this section.
  - In the list of papers, "Read paper" under the abstract opens the PDF. When there is no PDF but there is an arXiv number, "Download and read" downloads the PDF and opens it. When there is neither, there is no button.
  - Basic info is the name, kind, file and last change. The file is the key in `references.bib`.
  - The last change is the date and author of the last commit that edited the entry of the paper in `references.bib` or `papers.yaml`. If there are changes that are not committed, the app shows "Changes not yet committed".
  - Citation is the authors, year, venue, arXiv, DOI and PDF.
  - Connections are the subject, projects and records. Turn on the pencil to change the subject and the projects. The app saves each choice immediately.
### Purpose
- When the user reads papers in a PDF viewer outside the app, the place they read and the records and links of that paper stay apart.
### Intent
- Read papers in the app, with the paper's info, records and conversation next to the place the user reads.
### Done when
- The user actually uses paper reading in the app in their research.
- The user follows an equation number link and comes back to where they were with "Back".
- The user opens a paper again and goes on from the last page they read.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to read papers in a PDF viewer outside the app.
### Keep
- This browser remembers the last page and ratio.
- The Info panel of a paper uses the same form as other documents.
### Decisions
- **Paper reading gets PDF contents, search, following numbers with Back, and remembering the page.** (2026-10-30)
  - Source: #334
- **Opening a paper shows the PDF contents in the left sidebar.** (2026-11-10)
  - Source: #415, #418
- **A paper not added yet also shows its PDF contents.** (2026-11-11)
  - Source: #422
- **The Info panel of a paper uses the same form as other documents.** (2026-11-30)
  - Source: the user's decision "screen decisions" 8d–8f, #832
- **The buttons that go outside (arXiv, publisher) are in the header row of the paper screen. When there are both, both show.** (2026-12-23)
  - Why: the user gets to the outside page in one click, also when the Info panel is closed.
  - Revisit when: someone finds that the title is cut too short on a narrow screen.
  - Source: feedback 12/23 00:59 (picked A on the mockup card, 12/23)
- **The abstract and "Read paper" are at the top of the Info panel of a selected paper.** (2026-12-27)
  - Why: the user learns from the abstract what the paper is before opening it, and opens it with one button.
  - Revisit when: someone objects to sending the number of a selected paper to arXiv or Crossref.
  - Source: feedback 12/27 00:21, spec 153
- **The PDF header row of a paper not added yet has Ask, Highlight and Record as disabled, and shows the reason on hover. Adding continues at the page the user was reading.** (2026-12-28)
  - Why: the hint was only at the bottom of the Info panel, so the features looked as if they were gone. This is better than a text that always shows in the header row or the Info panel (user).
  - Revisit when: Record and Ask become usable for a paper that is not added yet.
  - Source: feedback 12/28 21:15
- **On a phone, the PDF has no tool bar and no second header row, and its pages use the full width. The tools are in ⋯ and the page number, and the actions for a selection are in a panel at the bottom of the screen (approved by the user).** (2027-01-02)
  - Why: the bar and three header rows took the top of a narrow screen, and the selection menu was cut on the right. Rejected: a card beside the selection (it covers the text being read and can overlap the copy menu of Android).
  - Revisit when: someone finds the panel too far from the selection.
  - Source: user decision 2027-01-02 (mockup phone-pdf-menu, B)
