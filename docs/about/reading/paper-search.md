---
id: paper-search
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 논문 찾기와 추가, en: Finding and adding papers }
goal:
  ko: 사용자는 라이브러리 · PDF 폴더 · 인터넷에서 논문을 한 번에 찾고, 읽어 본 뒤 라이브러리에 추가한다.
  en: The user searches the library, the PDF folders and the internet for a paper in one place, reads it, and adds it to the library.
summary:
  ko: 찾기 입력란은 라이브러리, PDF 폴더, 인터넷(arXiv · Semantic Scholar · Crossref)에서 논문을 찾습니다. 사용자는 추가하기 전에 논문을 읽고, 「＋ 추가」로 라이브러리에 넣습니다.
  en: The search box searches the library, the PDF folders and the internet (arXiv, Semantic Scholar, Crossref) for papers. The user reads a paper before they add it, and "＋ Add" puts it in the library.
code:
  - apps/web/src/PaperFind.tsx
  - apps/web/src/paperPick.ts
  - packages/core/src/find-text.ts
  - apps/web/src/PapersPage.tsx
  - apps/server/src/paperSearch.ts
  - apps/server/src/paperAdd.ts
  - apps/server/src/paperIds.ts
  - apps/server/src/paperPeek.ts
---
<!-- ko -->
- 찾기 입력란은 라이브러리, PDF 폴더, 인터넷에서 논문을 찾습니다. 「/」 키는 커서를 찾기 입력란으로 옮깁니다.
  - 찾기 입력란 안 왼쪽의 고르기 「찾는 곳」에서 「라이브러리」 · 「Google Drive」 · 「인터넷」을 고르면 찾는 곳을 하나로 좁힙니다. 「Google Drive」는 모든 PDF 폴더에서 찾습니다. 「모두」는 모든 곳에서 찾습니다(12/25).
  - 결과는 라이브러리의 논문, 분류와 프로젝트, PDF 폴더에만 있는 PDF, 인터넷의 논문으로 나뉩니다.
  - 인터넷 결과는 arXiv, Semantic Scholar, Crossref에서 옵니다.
  - 목록 화면에서는 앱이 표의 논문도 바로 거릅니다.
  - 라이브러리의 논문은 제목 · 저자 · 저널 · bib 키 · 연도 · arXiv 번호 · DOI로 찾습니다. 대소문자와 악센트는 가리지 않고, 붙여 넣은 arXiv · DOI 주소는 번호로 읽습니다. [전역 검색](#/about/common/search)도 글자와 주소를 똑같이 읽습니다.
- 사용자는 논문을 라이브러리에 추가하기 전에 읽을 수 있습니다. 앱은 arXiv 논문의 PDF를 보이고, 다른 논문은 초록을 보입니다. 외부로 가는 버튼은 머리줄에 있습니다.
- 「＋ 추가」는 논문을 라이브러리에 추가합니다. 앱은 PDF 폴더에 있는 파일을 옮기지 않고 그 자리의 파일을 잇습니다. 사용자는 논문을 추가한 뒤에 하이라이트와 메모를 남길 수 있습니다.
- 찾기의 바깥 결과는 라이브러리에 있는 논문을 보이지 않습니다. 앱은 arXiv 번호와 DOI 어느 쪽으로도 같은 논문을 뺍니다.
### 목적
- 논문을 찾는 곳(라이브러리 · 클라우드 폴더 · 인터넷)이 나뉘면 같은 논문을 여러 번 찾고 여러 번 받습니다.
### 의도
- 찾기 입력란 하나가 모든 곳을 찾고, 이미 있는 논문은 다시 보이지 않습니다. 추가하기 전에 읽어 봅니다.
### 종결 조건
- 사용자는 논문 찾기와 추가를 실제 연구에 쓴다.
- 사용자는 인터넷 결과의 논문을 읽어 본 뒤 「＋ 추가」로 라이브러리에 넣는다.
- 사용자는 PDF 폴더에만 있던 PDF를 파일을 옮기지 않고 라이브러리에 잇는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 논문을 앱 밖에서 찾아 넣는 편이 낫다고 판단할 때.
### 지킬 것
- 앱은 PDF 폴더의 파일을 옮기지 않습니다.
- 라이브러리에 있는 논문은 바깥 결과에 보이지 않습니다.
### 결정
- **찾기 결과를 라이브러리 · 분류 · 프로젝트 · Google Drive · 인터넷으로 묶어 보인다.** (2026-10-31)
  - 출처: #355
- **이미 있는 논문은 arXiv 번호 · DOI 어느 쪽으로도 뺀다.** (2026-11-02)
  - 출처: #358
- **추천 논문을 넣기 전에 읽는다.** (2026-11-05)
  - 출처: #374
- **찾기 입력란에 찾는 곳 칩을 두고, 결과 목록을 입력란 바로 아래에 둔다.** (2026-11-08)
  - 출처: #394
- **찾는 곳은 찾기 입력란 안 왼쪽의 작은 고르기로 옮기고, 입력란 아래 칩 줄을 없앤다.** (2026-12-25)
  - 까닭: 사용자가 고른 시안 papers-find A. 선택지가 넷이라 고르기 상자 규칙을 따른다.
  - 다시 볼 때: 찾는 곳을 자주 바꾸는데 고르기가 번거롭다는 피드백이 올 때.
  - 출처: #1630

<!-- en -->
- The search box searches the library, the PDF folders and the internet for papers. The / key moves the cursor to the search box.
  - The "Where to search" picker at the left inside the search box limits the search to one place: "Library", "Google Drive" or "Internet". "Google Drive" searches all PDF folders. "All" searches everywhere (12/25).
  - The results are in groups: papers in the library, subjects and projects, PDFs that are only in a PDF folder, and papers on the internet.
  - Internet results come from arXiv, Semantic Scholar and Crossref.
  - On the list screen, the app also filters the papers in the table.
  - Papers in the library are found by title, author, journal, bib key, year, arXiv number and DOI. Letter case and accents do not matter, and a pasted arXiv or DOI address is read as its number. [Global search](#/about/common/search) reads letters and addresses in the same way.
- The user can read a paper before they add it to the library. The app shows the PDF of an arXiv paper. For other papers, it shows the abstract. The buttons that go outside are in the header row.
- "＋ Add" adds a paper to the library. The app does not move a file that is in a PDF folder; it links to the file in its place. After the user adds a paper, they can leave highlights and memos on it.
- Outside search results do not show papers that are in the library. The app removes a paper that matches by arXiv number or by DOI.
### Purpose
- When the places to find papers (the library, cloud folders, the internet) are separate, the user finds and downloads the same paper many times.
### Intent
- One search box searches every place, and papers that the user already has do not show again. The user reads a paper before they add it.
### Done when
- The user actually uses paper search and adding in their research.
- The user reads a paper from the internet results and puts it in the library with "＋ Add".
- The user links a PDF that was only in a PDF folder to the library without moving the file.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to find and add papers outside the app.
### Keep
- The app does not move files in the PDF folders.
- Papers in the library do not show in outside results.
### Decisions
- **Search results are grouped into library, subjects, projects, Google Drive and internet.** (2026-10-31)
  - Source: #355
- **Papers that are already there are removed by arXiv number or by DOI.** (2026-11-02)
  - Source: #358
- **The user reads a recommended paper before they add it.** (2026-11-05)
  - Source: #374
- **The search box gets chips for where to search, and the results sit right below the box.** (2026-11-08)
  - Source: #394
- **Where to search moves into a small picker at the left inside the search box, and the chip row below the box goes away.** (2026-12-25)
  - Why: the user picked mockup papers-find A. With four options it follows the picker rule.
  - Revisit when: feedback says switching where to search with a picker is a bother.
  - Source: #1630
