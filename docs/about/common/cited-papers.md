---
id: cited-papers
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 인용한 논문, en: Cited papers }
goal:
  ko: 사용자는 노트를 읽다가 그 노트가 인용한 논문의 PDF와 문헌노트로 바로 간다.
  en: While the user reads a note, they go straight to the PDFs and literature notes of the papers that the note cites.
summary:
  ko: 읽기 화면 아래의 「인용한 논문」이 그 노트가 인용한 논문을 보입니다. 거기서 arXiv PDF를 받고 문헌노트를 Markdown으로 만듭니다.
  en: "Cited papers" below the reading view shows the papers that the note cites. There the user downloads the arXiv PDF and makes a literature note in Markdown.
code:
  - apps/web/src/citedBib.ts
  - apps/web/src/PaperNoteMd.tsx
was: [notes/cited-papers]
---
<!-- ko -->
- 「인용한 논문」은 그 노트가 인용한 논문을 보입니다. 앱은 이 패널을 펼쳤는지 노트마다 기억합니다.
- 사용자는 이 패널에서 arXiv PDF를 받고 문헌노트를 만듭니다.
- PDF와 arXiv 번호가 모두 없으면 이 패널은 PDF를 찾는 링크를 보입니다. DOI가 있으면 「출판사에서 보기」이고, DOI가 없으면 「Scholar에서 찾기」입니다.
- 「라이브러리에서 열기」는 공유 라이브러리의 논문을 논문 라이브러리에서 엽니다.
- 문헌노트는 공유 라이브러리의 `papers/<인용 키>.md`에 Markdown으로 생깁니다. 사용자는 개념노트처럼 읽기 화면의 연필로 문헌노트를 수정합니다. 옛 `.tex` 문헌노트도 앱에서 열립니다.
### 목적
- 노트를 읽다가 인용한 논문을 보려면, 라이브러리에서 그 논문을 다시 찾아야 했습니다.
### 의도
- 노트가 인용한 논문의 PDF와 문헌노트를 그 노트 아래에서 바로 엽니다.
### 종결 조건
- 사용자는 「인용한 논문」을 실제 연구에 쓴다.
- 사용자는 PDF가 없는 논문도 이 패널의 링크로 찾아간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 인용한 논문을 라이브러리에서만 여는 편이 낫다고 판단할 때.
### 지킬 것
- 새 문헌노트는 Markdown입니다. 옛 `.tex` 문헌노트도 계속 열립니다.
### 결정
- **PDF가 없으면 찾아갈 링크를 보이고, 새 문헌노트는 Markdown으로 만든다.** (2026-11-05)
  - 출처: #373

<!-- en -->
- "Cited papers" shows the papers that the note cites. The app remembers for each note whether the panel is expanded.
- In this panel, the user downloads the arXiv PDF and makes a literature note.
- If there is no PDF and no arXiv number, the panel shows a link to find the PDF. With a DOI, the link is "View at publisher". Without a DOI, the link is "Find on Scholar".
- "Open in the library" opens a paper of the shared library in the paper library.
- The app makes a literature note in Markdown at `papers/<cite key>.md` in the shared library. Edit a literature note with the pencil in its reading view, as for a concept note. Old `.tex` literature notes also open in the app.
### Purpose
- To see a cited paper while the user reads a note, the user had to find that paper again in the library.
### Intent
- Open the PDFs and literature notes of the papers that a note cites directly below that note.
### Done when
- The user actually uses "Cited papers" in the user's research.
- The user finds a paper with no PDF through the link in this panel.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to open cited papers only from the library.
### Keep
- New literature notes are Markdown. Old `.tex` literature notes still open.
### Decisions
- **Show a link to find a missing PDF, and make new literature notes in Markdown.** (2026-11-05)
  - Source: #373
