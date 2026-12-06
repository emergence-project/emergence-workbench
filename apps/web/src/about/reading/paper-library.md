---
title: { ko: 논문 찾기와 목록, en: Finding and listing papers }
summary:
  ko: 레일 「논문」은 모든 프로젝트가 함께 쓰는 논문과 책의 목록입니다. 사용자는 여기서 논문을 찾고 추가합니다.
  en: Papers on the rail is the list of papers and books that all projects share. You find and add papers here.
code:
  - apps/web/src/PapersPage.tsx
  - apps/web/src/LibraryHome.tsx
  - apps/web/src/PaperFind.tsx
  - apps/web/src/PaperTable.tsx
  - apps/web/src/PaperTitle.tsx
  - apps/server/src/papers.ts
  - apps/server/src/paperAdd.ts
  - apps/server/src/paperIds.ts
  - apps/server/src/paperRecommend.ts
  - apps/server/src/paperSearch.ts
prs: [81, 105, 334, 354, 355, 357, 358, 374, 375, 390, 394, 401, 407, 415, 418, 422, 475, 492]
---
<!-- ko -->
- **논문 라이브러리는 모든 프로젝트가 함께 쓰는 논문과 책의 목록입니다.** 사용자는 레일의 「논문」으로 라이브러리를 엽니다.
- **첫 화면은 찾기 칸, 최근 확인한 논문, 추천 논문, 점검, 통계를 보입니다.** 첫 화면은 위젯 격자입니다(12/6, 소개 › 지식 › 라이브러리 첫 화면). 사용자는 「+ 위젯」으로 프로젝트별 논문을 더합니다.
  - 「최근 확인한 논문」은 답이 온 질문이 있는 논문을 먼저 보이고, 그 카드에 「답이 온 질문 n」을 적습니다. 그다음에는 이 컴퓨터에서 최근에 연 논문을 보입니다.
  - 앱은 사용자가 정보 칸에 2초 넘게 둔 논문도 연 논문으로 셉니다.
  - 카드는 PDF의 첫 쪽을 보입니다. 이 컴퓨터에 PDF가 없으면 카드는 제목, 저자, 저널, 연도를 보입니다.
  - 「추천 논문」은 사용자가 최근에 열거나 추가한 논문과 가까운 새 논문을 보입니다. Semantic Scholar가 추천 논문을 고릅니다.
  - 분류 나무가 있으면 사용자는 제목 아래 칩으로 추천의 기준이 될 분류를 고릅니다.
  - 추천 논문을 받지 못하면 앱은 그 까닭을 보입니다.
- **찾기 칸은 라이브러리, PDF 폴더, 인터넷에서 논문을 찾습니다.** 사용자가 「/」 키를 누르면 커서가 찾기 칸으로 갑니다.
  - 칩 「라이브러리」 · 「Google Drive」 · 「인터넷」은 찾는 곳을 하나로 좁힙니다. 「Google Drive」는 모든 PDF 폴더에서 찾습니다. 칩 「모두」는 모든 곳에서 찾습니다.
  - 찾기 결과는 라이브러리의 논문, 분류와 프로젝트, PDF 폴더에만 있는 PDF, 인터넷의 논문으로 나뉩니다.
  - 인터넷 결과는 arXiv, Semantic Scholar, Crossref에서 옵니다.
  - 목록 화면에서는 앱이 표의 논문도 바로 거릅니다.
- **사용자는 논문을 라이브러리에 추가하기 전에 읽을 수 있습니다.** 사용자가 추천 논문이나 인터넷 결과의 줄을 누르면 앱이 논문을 엽니다. 앱은 arXiv 논문의 PDF를 보이고, 다른 논문은 초록과 출판사 링크를 보입니다.
- **「＋ 추가」는 논문을 라이브러리에 추가합니다.** 앱은 PDF 폴더에 있는 파일을 옮기지 않고 그 자리의 파일을 잇습니다. 사용자는 논문을 추가한 뒤에 하이라이트와 메모를 남길 수 있습니다.
- 앱은 arXiv 번호나 DOI가 같은 논문을 한 논문으로 셉니다. 추천 논문과 찾기의 바깥 결과는 라이브러리에 있는 논문을 보이지 않습니다.
- **왼쪽 사이드바는 목록을 고릅니다.**
- **목록은 표나 카드입니다.** 사용자가 논문을 고르면 오른쪽 사이드바가 그 논문의 정보를 보입니다.
  - 머리줄의 「보기」는 목록을 프로젝트에 안 묶임, 기록 있음, 답 기다리는 질문으로 거릅니다.
  - 표의 열은 제목, 저자, 연도, 분류, 태그, 프로젝트, PDF입니다. 화면이 좁으면 앱이 태그, 분류, 프로젝트의 차례로 열을 숨깁니다.
  - 사용자가 열 이름을 누르면 앱이 그 열로 표를 정렬합니다. 사용자가 분류 열 이름을 누르면 앱이 다음 분류를 맨 앞에 둡니다.
  - 카드 보기에서는 사용자가 고르기 상자로 정렬을 고릅니다.
  - 태그는 그 논문을 출처로 적은 개념노트입니다. 개념노트는 머리말 `sources:`나 본문 `[@키]`로 출처를 적습니다.
- 앱은 논문 제목의 TeX를 수식으로 그립니다.
### 결정
- 2026-11-02 **arXiv 판과 저널 판은 한 논문이다.**
<!-- en -->
- **The paper library is the list of papers and books that all projects share.** Click "Papers" on the rail to open it.
- **The home screen shows the search box, recently checked papers, recommended papers, Check and Stats.** The home screen is a widget grid (12/6, About › Knowledge › Library home). Add Papers by project with "+ Widget".
  - "Recently checked papers" shows papers with answered questions first, with the number of answers on the card. Then it shows the papers that you opened most recently on this computer.
  - The app also counts a paper as opened when you keep it in the Info column for more than two seconds.
  - A card shows the first page of the PDF. If the PDF is not on this computer, the card shows the title, authors, journal and year.
  - "Recommended papers" shows new papers that are close to the papers you recently opened or added. Semantic Scholar selects them.
  - If there is a subject tree, use the chips below the heading to select the subjects for the recommendations.
  - If no recommendations arrive, the app shows the reason.
- **The search box searches the library, the PDF folders and the internet.** Press / to move the cursor to the search box.
  - The chips "Library", "Google Drive" and "Internet" limit the search to one place. "Google Drive" searches all PDF folders. The chip "All" searches everywhere.
  - The results are in groups: papers in the library, subjects and projects, PDFs that are only in a PDF folder, and papers on the internet.
  - Internet results come from arXiv, Semantic Scholar and Crossref.
  - On the list screen, the app also filters the papers in the table.
- **You can read a paper before you add it to the library.** Click a recommended paper or an internet result to open it. The app shows the PDF of an arXiv paper. For other papers, it shows the abstract and a link to the publisher.
- **"＋ Add" adds a paper to the library.** The app does not move a file that is in a PDF folder. It links to the file in its place. After you add a paper, you can leave highlights and memos on it.
- The app counts papers with the same arXiv number or the same DOI as one paper. Recommended papers and outside search results do not show papers that are in the library.
- **The left sidebar selects the list.**
- **The list is a table or cards.** Select a paper to show its info in the right sidebar.
  - "Show" in the header row filters the list: not in a project, with records, or questions awaiting answers.
  - The table columns are title, authors, year, subject, tags, projects and PDF. On a narrow screen, the app hides tags, then subject, then projects.
  - Click a column name to sort the table by that column. Click the subject column name to put the next subject first.
  - In the card view, use the select box to choose the order.
  - Tags are the concept notes that name the paper as a source. A concept note names a source with `sources:` in its front matter or `[@key]` in its text.
- The app shows TeX in paper titles as math.
### Decisions
- 2026-11-02 **The arXiv version and the journal version are one paper.**
