---
id: search
card: feature
tier: core
status: done
definition: layout/common
component: 검색
title: { ko: 전역 검색, en: Global search }
goal:
  ko: 사용자는 어느 화면에서든 모든 프로젝트와 라이브러리의 노트 · 논문 · 기록 · 사람 · 소개를 한 창에서 찾아 그것이 있는 곳을 연다.
  en: From any screen, the user finds notes, papers, records, people and About text in all projects and libraries in one dialog, and opens the place where each one is.
summary:
  ko: 검색은 어느 화면에서나 열고, 모든 프로젝트의 이름들 · 개념노트 · 논문 · 사람 · 앱 화면 · 소개 글 · 기록을 한 창에서 묶어 찾습니다. 논문과 기록은 찾을 때마다 서버가 찾고, 보관한 기록은 「보관 포함」을 켤 때만 찾습니다.
  en: Search opens from any screen and finds, in one dialog, names in all projects, concept notes, papers, people, app screens, About text and records. The server searches papers and records each time, and archived records are found only with "Include archived" on.
code:
  - apps/web/src/Search.tsx
  - apps/web/src/searchMatch.ts
  - packages/core/src/find-text.ts
  - apps/web/src/settingsSearch.ts
  - apps/web/src/aboutSearch.ts
  - apps/server/src/routes/search.ts
  - apps/server/src/search.ts
  - apps/server/src/recordSearch.ts
  - apps/web/src/api/search.ts
  - apps/web/src/openRecord.ts
---
<!-- ko -->
- 검색은 어느 화면에서나 엽니다. 글을 쓰는 중이 아닐 때 「/」 키도 검색을 엽니다. 「/」는 지식 첫 화면에서는 그 화면의 찾기 입력란으로 갑니다.
- 한 창에서 묶어 찾는 것: 등록한 모든 프로젝트의 카드 · 원고 · 장 · 노트 · 진술 이름, 개념노트(이름 · 다른 이름 · 본문), 라이브러리의 논문과 문헌노트, 네트워킹의 사람, 앱 화면, 이 소개의 글, 노트 · 원고 · 일지 본문의 줄. 소개 글에서는 용어 이름과 같은 정의 줄이 맨 앞입니다.
- 기록: 모든 프로젝트와 지식 라이브러리의 메모 · 할 일 · 질문 · 지시를 그 글 · 인용 · 답으로 찾아 「기록」 묶음에 보입니다. 줄에는 맞은 글 한 줄, 곳(프로젝트 › 노트), 종류가 적힙니다.
  - 기록을 누르면 그 기록이 있는 곳(노트 · 주제 · 진술 · 작업 · PDF, 개념노트는 지식, 프로젝트 · 원고 기록은 기록 화면에서 그곳을 고른 채)으로 가서 오른쪽 기록 패널을 열고 그 기록을 보입니다.
  - 보관한 기록은 처음에는 찾지 않습니다. 「보관 포함」을 켜면 함께 찾고, 종류 옆에 「보관」이 붙습니다. 켜지 않았는데 보관에서 맞은 것이 있으면 「보관 포함」이 그 수를 알립니다.
  - 보관한 기록을 누르면 기록 패널의 「보관」을 펼쳐 그 줄을 보입니다. 종류 필터가 걸려 있으면 풉니다.
  - 「보관 포함」을 켜면 보일 자리의 1/3은 보관한 기록 몫으로 남겨, 지금 기록이 많이 맞아도 보관한 기록이 보입니다.
  - 처음에는 6개를 보이고, 더 맞은 것이 있으면 「n개 더 보기」로 30개까지 펼칩니다. 그 뒤로는 수만 보입니다. 다른 것이 맞지 않은 채 기록을 찾는 동안에는 「기록 찾는 중…」이 보입니다.
- 앱 화면에는 설정의 쪽도 듭니다. 쪽 이름(백업)이나 그 쪽에서 정하는 것(테마)을 적으면 「화면」 묶음에서 그 설정을 바로 엽니다.
- 논문: 라이브러리의 논문(`references.bib`)을 bib 키 · 제목 · 저자 · 연도 · arXiv 번호 · DOI로 찾아 「논문」 묶음에 보입니다. 줄에는 제목, 저자, 연도, arXiv 번호가 적힙니다.
  - 논문을 누르면 논문 라이브러리의 그 논문이 열립니다. 문헌노트가 있는 논문도 한 줄이고, 문헌노트는 그 논문의 정보 칸에서 엽니다.
  - `references.bib`에 없고 문헌노트만 있으면 줄에 「문헌노트」가 적히고, 누르면 그 노트가 열립니다.
  - 수식이 든 제목은 수식 기호 없이 적어도 찾습니다(RuCl3으로 RuCl$_3$).
  - 다섯 편까지 보이고, 더 맞은 것은 수만 알립니다.
  - `references.bib`를 읽지 못하면 문헌노트에서만 찾고 그 까닭을 보입니다. 다른 묶음은 그대로 찾습니다. 라이브러리가 없으면 아무것도 알리지 않습니다.
- 작업물 라이브러리와 작업 보고서는 아직 찾지 않습니다.
- 지식 첫 화면 맨 위의 찾기 입력란은 **개념노트**(이름 · 다른 이름이 맞는 노트, 이름이 같으면 먼저)와 **본문**(낱말이 모두 든 줄)을 묶어 보이고, 엔터는 첫 노트를 엽니다. 개념노트를 찾는 다른 길은 [개념노트 찾기](#/about/f-library/finding)에 있습니다.
### 목적
- 노트 · 기록 · 개념노트 · 사람이 여러 프로젝트와 라이브러리에 흩어져 있어, 어디에 두었는지 모르면 다시 찾기 어렵습니다.
### 의도
- 어느 화면에서든 한 창에서 묶어 찾고, 고른 것이 있는 곳으로 바로 갑니다. 기록이 수천 개가 되어도 검색은 느려지지 않습니다.
### 종결 조건
- 사용자는 전역 검색을 실제 연구에 쓴다.
- 사용자는 기록을 그 글이나 답으로 찾아 그 기록이 있는 곳을 연다.
- 사용자는 보관한 기록도 「보관 포함」으로 찾는다.
### 범위 밖
- 하이라이트는 노트 본문의 조각이라 찾지 않습니다.
### 중단 조건
- 사용자가 화면마다 있는 찾기 입력란만으로 충분하다고 판단할 때.
### 지킬 것
- 논문과 기록은 찾을 때마다 서버가 찾습니다. 검색 창이 받는 목록은 논문이나 기록이 수천 개가 되어도 커지지 않습니다.
- 서버는 바뀐 기록 파일과 바뀐 `references.bib`만 다시 읽습니다.
- ⌘K는 개념노트 편집기의 명령 메뉴입니다. 검색에 쓰지 않습니다.
- 「/」 키는 글을 쓰는 중에는 검색을 열지 않습니다.
### 결정
- **검색 창이 소개 글도 찾는다.** (2026-11-04)
  - 출처: #367
- **지식 첫 화면 맨 위에 논문과 같은 찾기 입력란을 둔다.** (2026-11-09)
  - 출처: #409
- **전역 검색이 기록을 글 · 인용 · 답으로 찾고, 「보관 포함」으로 보관한 기록도 찾는다.** (2026-11-29)
  - 출처: #808
- **전역 검색이 라이브러리의 논문을 찾고, 문헌노트가 있는 논문도 한 줄로 보여 논문을 연다.** (2026-12-26)
  - 까닭: 논문은 논문 화면에서만 찾을 수 있었고, 문헌노트와 논문을 따로 보이면 같은 논문이 두 번 나옵니다. 버린 안: 논문 전체를 검색 창의 목록에 넣기(논문이 많으면 목록이 커집니다).
  - 다시 볼 때: 사용자가 검색에서 문헌노트를 바로 열고 싶어 할 때.
  - 출처: 사용자가 승인한 시안(2026-12-26)

<!-- en -->
- Search opens from any screen. The "/" key opens it too when the user is not typing. On the Knowledge home, "/" goes to that screen's search box instead.
- What one dialog finds together: the names of cards, manuscripts, chapters, notes and statements in all registered projects, concept notes (name, other names and body), the library's papers and literature notes, people in Networking, app screens, the text of this About, and lines in the bodies of notes, manuscripts and journals. In About text, a definition line whose name matches comes first.
- Records: memos, to-dos, questions and instructions in all projects and the knowledge library are found by their text, quote and answers, and shown under "Records". A row shows the matching line, the place (project › note) and the kind.
  - A click on a record goes where it lives (the note, topic, statement, task or PDF; Knowledge for concept notes; the Records screen with that place picked for project and manuscript records), opens the Records panel on the right and shows that record.
  - Archived records are not searched at first. With "Include archived" on, they are found too, and their kind reads "Archived". When it is off and archived records match, "Include archived" tells the user how many.
  - A click on an archived record opens "Archive" in the Records panel at that row. A kind filter there is cleared.
  - With "Include archived" on, a third of the shown rows is kept for archived records, so they show even when many current records match.
  - Six rows show at first; when more match, "Show n more" opens up to 30, and after that only the count shows. While records are searched and nothing else matched, "Searching records…" shows.
- App screens include the settings pages. Type a page name (Backup) or what is set there (theme), and the "Screens" group opens that page directly.
- Papers: the library's papers (`references.bib`) are found by bib key, title, author, year, arXiv number and DOI, and shown under "Papers". A row shows the title, authors, year and arXiv number.
  - A click on a paper opens that paper in the paper library. A paper with a literature note is still one row, and its literature note opens from the paper's info panel.
  - When only a literature note exists and `references.bib` does not have the paper, the row reads "Literature note" and a click opens that note.
  - A title with math is found without the math signs too (RuCl3 finds RuCl$_3$).
  - Up to five papers show; when more match, only the count shows.
  - When `references.bib` cannot be read, search looks only in literature notes and shows the reason. The other groups are searched as usual. Without a library, nothing is reported.
- The output library and task reports are not searched yet.
- The search box at the top of the Knowledge home shows **Concept notes** (notes whose name or other name matches, exact names first) and **In the text** (lines that contain every word) together, and Enter opens the first note. Other ways to find concept notes are in [Finding concept notes](#/about/f-library/finding).
### Purpose
- Notes, records, concept notes and people are spread across many projects and libraries, so they are hard to find again when the user does not know where they put them.
### Intent
- From any screen, find everything together in one dialog and go straight to where the chosen item is. Search does not slow down when records grow to thousands.
### Done when
- The user actually uses global search in their research.
- The user finds a record by its text or its answer and opens the place where it is.
- The user also finds archived records with "Include archived".
### Out of scope
- Highlights are pieces of the note body, so search does not find them.
### Stop when
- The user decides that the search box on each screen is enough.
### Keep
- The server searches papers and records each time. The list the search dialog loads stays small even with thousands of papers or records.
- The server reads again only the record files that changed, and `references.bib` only when it changed.
- ⌘K is the command menu in the concept note editor. Do not use it for search.
- The "/" key does not open search while the user types.
### Decisions
- **The search dialog finds About text too.** (2026-11-04)
  - Source: #367
- **The Knowledge home gets the same search box at the top as Papers.** (2026-11-09)
  - Source: #409
- **Global search finds records by text, quote and answers, and finds archived records with "Include archived".** (2026-11-29)
  - Source: #808
- **Global search finds the library's papers, and a paper with a literature note is one row that opens the paper.** (2026-12-26)
  - Why: papers could be found only on the Papers screen, and separate rows for the literature note and the paper would show the same paper twice. Rejected: putting every paper in the list the dialog loads (the list grows with the library).
  - Revisit when: the user wants to open literature notes directly from search.
  - Source: mockup approved by the user (2026-12-26)
