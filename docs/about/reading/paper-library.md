---
id: paper-library
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 논문 목록, en: List of papers }
goal:
  ko: 사용자는 모든 프로젝트가 함께 쓰는 논문과 책을 한 목록에서 보고, 거르고, 정렬한다.
  en: The user sees, filters and sorts the papers and books that all projects share in one list.
summary:
  ko: 레일 「논문」은 모든 프로젝트가 함께 쓰는 논문과 책의 목록입니다. 첫 화면은 최근 확인한 논문을 보이고, 목록은 표나, 분야별로 묶은 카드입니다.
  en: Papers on the rail is the list of papers and books that all projects share. The home screen shows recently checked papers, and the list is a table or cards grouped by field.
code:
  - apps/web/src/PapersPage.tsx
  - apps/web/src/PaperCards.tsx
  - apps/web/src/paperGroups.ts
  - apps/web/src/LibraryHome.tsx
  - apps/web/src/PaperTable.tsx
  - apps/web/src/PaperTitle.tsx
  - apps/web/src/pdfThumb.ts
  - apps/server/src/papers.ts
  - apps/server/src/bibText.ts
  - apps/server/src/paperIds.ts
  - apps/web/src/api/papers.ts
  - apps/server/src/routes/papers.ts
---
<!-- ko -->
- 논문 라이브러리는 모든 프로젝트가 함께 쓰는 논문과 책의 목록입니다.
- 「최근 확인한 논문」은 답이 온 질문이 있는 논문을 먼저 보이고, 그 카드에 「답이 온 질문 n」을 적습니다. 그다음에는 이 컴퓨터에서 최근에 연 논문을 보입니다.
  - 앱은 사용자가 정보 패널에 2초 넘게 둔 논문도 연 논문으로 셉니다.
  - 카드는 PDF의 첫 쪽을 보입니다. 이 컴퓨터에 PDF가 없으면 카드는 제목, 저자, 저널, 연도를 보입니다.
- 목록은 표나 카드입니다. 사용자가 논문을 고르면 오른쪽 사이드바가 그 논문의 정보를 보입니다.
  - 「보기」는 목록을 프로젝트에 안 묶임, 기록 있음, 답 기다리는 질문으로 거릅니다.
  - 표의 열은 제목, 저자, 연도, 분류, 태그, 프로젝트, PDF입니다. 화면이 좁으면 앱이 태그, 분류, 프로젝트의 차례로 열을 숨깁니다.
  - 사용자가 분류 열로 정렬하면 앱이 다음 분류를 맨 앞에 둡니다.
  - 태그는 그 논문을 출처로 적은 개념노트입니다. 개념노트는 머리말 `sources:`나 본문 `[@키]`로 출처를 적습니다. 개념노트를 고치면 태그도 바로 바뀝니다.
  - 카드는 왼쪽에 표지를, 오른쪽에 줄이지 않은 제목, 저자, 연도, 분류, 태그, 프로젝트, PDF 상태를 보입니다. 분류 칩은 그 분야를 열고, 태그 칩은 그 개념노트를 엽니다.
  - 창이 좁아도 카드 두 장이 250px씩 들어가면 한 줄에 두 장을 보입니다. 더 좁으면 한 장을 보입니다.
  - 앱은 카드를 분야마다 묶습니다. 분야는 라이브러리의 「분류」입니다. 전체 문헌은 가장 위 분야로, 한 분야는 그 하위 분야로 묶습니다. 사용자는 「묶기」에서 「묶지 않음」을 고를 수 있습니다.
  - 분류가 둘 이상인 논문은 맞는 분야마다 나옵니다. 그래서 묶음의 수를 더하면 전체보다 많습니다.
  - 카드 위의 분야 칩은 사이드바의 분류와 같은 곳을 엽니다. 고른 분야의 ×는 전체 문헌으로 돌아갑니다.
  - 분류가 없는 논문의 카드에는 「＋ 분류」가 있습니다. 앱은 고르는 즉시 저장합니다.
- 앱은 arXiv 번호나 DOI가 같은 논문을 한 논문으로 셉니다.
- 앱은 논문 제목의 TeX를 수식으로 그립니다. 제목 · 저자 · 저널의 LaTeX 명령(`{\o}`, `\emph{…}`)은 글자로 바꿔 보입니다. bib 파일은 바꾸지 않습니다.
### 목적
- 논문이 프로젝트마다 흩어져 있으면 같은 논문을 여러 번 모으고, 어느 연구가 어느 논문을 쓰는지 보이지 않습니다.
### 의도
- 논문과 책은 라이브러리의 한 목록에 두고, 프로젝트 · 분류 · 개념노트와의 연결을 그 목록에서 봅니다.
### 종결 조건
- 사용자는 논문 목록을 실제 연구에 쓴다.
- 사용자는 프로젝트에 안 묶인 논문을 걸러 본다.
- 사용자는 한 논문을 출처로 적은 개념노트를 태그로 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 논문 목록을 앱 밖(Zotero 등)에서 관리하는 편이 낫다고 판단할 때.
### 지킬 것
- arXiv 판과 저널 판은 한 논문입니다.
- 최근 확인한 논문은 이 컴퓨터에서 연 것만 셉니다.
### 결정
- **논문 라이브러리에 보기 상자, 정해 둔 열, 분류 · 태그를 둔다.** (2026-10-31)
  - 출처: #354
- **arXiv 판과 저널 판은 한 논문이다.** (2026-11-02)
  - 출처: #358
- **정보 패널에서 본 논문도 최근 확인한 논문으로 센다.** (2026-11-05)
  - 출처: #374
- **논문 제목의 수식을 그린다.** (2026-11-20)
  - 출처: #500
- **노트 · 개념노트 · 논문 카드를 문서 카드 하나로 맞춘다.** (2026-11-30)
  - 출처: 피드백 「노트/문서/논문 카드 디자인 통일」, #864
- **목록의 카드는 가로로 눕히고, 제목을 줄이지 않고, 분야마다 묶는다.** (2026-12-27)
  - 까닭: PDF가 없는 논문은 세로 표지 카드가 거의 비고 제목이 잘려, 한눈에 알아보기 어려웠다.
  - 고침(2026-12-27): 좁은 창에서 한 줄에 한 장은 너무 크다는 말에 따라, 250px씩 들어가면 두 장을 둔다.
  - 다시 볼 때: 한 줄에 들어가는 카드가 적어 찾기 느리다는 말이 나올 때.
  - 출처: 피드백 12/27 00:21 (시안 paper-fields-one), 명세 153

<!-- en -->
- The paper library is the list of papers and books that all projects share.
- "Recently checked papers" shows papers with answered questions first, with "n answered questions" on the card. Then it shows the papers that the user opened most recently on this computer.
  - The app also counts a paper as opened when the user keeps it in the Info panel for more than two seconds.
  - A card shows the first page of the PDF. If the PDF is not on this computer, the card shows the title, authors, journal and year.
- The list is a table or cards. Select a paper to show its info in the right sidebar.
  - "Show" filters the list: not in a project, with records, or questions awaiting answers.
  - The table columns are title, authors, year, subject, tags, projects and PDF. On a narrow screen, the app hides tags, then subject, then projects.
  - When the user sorts by the subject column, the app puts the next subject first.
  - Tags are the concept notes that name the paper as a source. A concept note names a source with `sources:` in its front matter or `[@key]` in its text. When a concept note changes, its tags change at once.
  - A card shows the cover on the left, and the full title, authors, year, subjects, tags, projects and PDF state on the right. A subject chip opens that field, and a tag chip opens that concept note.
  - In a narrow window, a row still shows two cards when each gets 250px. In a narrower window, it shows one.
  - The app groups the cards by field. The fields are the subjects of the library. All literature is grouped by the top fields, and one field by the fields below it. The user can choose "None" in "Group".
  - A paper with two or more subjects appears in each field that fits. So the group counts add up to more than the total.
  - The field chips above the cards open the same place as the subjects in the sidebar. The × of the chosen field goes back to all literature.
  - The card of a paper without a subject has "＋ Subject". The app saves each choice immediately.
- The app counts papers with the same arXiv number or the same DOI as one paper.
- The app shows TeX in paper titles as math. It shows LaTeX commands in titles, authors and journals (`{\o}`, `\emph{…}`) as plain letters. It does not change the bib file.
### Purpose
- When papers are spread across projects, the user collects the same paper many times and cannot see which research uses which paper.
### Intent
- Keep papers and books in one list in the library, and see their links to projects, subjects and concept notes in that list.
### Done when
- The user actually uses the list of papers in their research.
- The user filters the papers that are not in a project.
- The user sees as tags the concept notes that name a paper as a source.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to keep the list of papers outside the app (Zotero and so on).
### Keep
- The arXiv version and the journal version are one paper.
- Recently checked papers count only papers opened on this computer.
### Decisions
- **The paper library gets a Show box, fixed columns, and subjects and tags.** (2026-10-31)
  - Source: #354
- **The arXiv version and the journal version are one paper.** (2026-11-02)
  - Source: #358
- **A paper seen in the Info panel also counts as recently checked.** (2026-11-05)
  - Source: #374
- **Math in paper titles is drawn.** (2026-11-20)
  - Source: #500
- **Note, concept note and paper cards become one document card.** (2026-11-30)
  - Source: feedback "one card design for notes, documents and papers", #864
- **The cards of the list lie sideways, never cut the title, and are grouped by field.** (2026-12-27)
  - Why: for a paper without a PDF, the upright cover card was almost empty and the title was cut, so it was hard to recognize at a glance.
  - Changed (2026-12-27): one card per row was too large in a narrow window, so a row shows two when each gets 250px.
  - Revisit when: someone finds that too few cards fit in a row to find papers quickly.
  - Source: feedback 12/27 00:21 (mockup paper-fields-one), spec 153
