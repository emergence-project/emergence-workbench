---
title: { ko: 인용, en: Citations }
summary:
  ko: 노트는 references.bib의 키로 논문을 인용합니다. 읽기 화면 아래의 「인용한 논문」은 인용한 논문의 PDF와 문헌노트로 갑니다.
  en: A note cites papers with keys in references.bib. "Cited papers" below the reading view leads to the PDFs and literature notes of the cited papers.
code:
  - apps/web/src/citeKeys.ts
  - apps/web/src/citedBib.ts
  - apps/web/src/PaperNoteMd.tsx
  - apps/server/src/noteBib.ts
  - apps/server/src/libraryBib.ts
prs: [128, 373]
---
<!-- ko -->
- **Markdown 노트는 `[@키]`로 인용하고, LaTeX 원고와 노트는 `\cite{키}`로 인용합니다.** 인용 항목은 `references.bib`에 있습니다. PDF에서 `[@키]`는 `\cite`가 됩니다.
  - 앱은 노트 폴더의 .bib를 먼저 보고, 그다음 프로젝트의 bib를 봅니다.
  - Markdown 노트에서 두 bib에 없는 키는 앱이 공유 라이브러리의 `references.bib`에서 찾습니다. 앱은 라이브러리에서 찾은 항목을 `library-refs.bib`에 넣습니다.
  - PDF의 참고문헌 절은 인용한 항목만 담습니다.
  - 어디에도 없는 키는 PDF에 [?]로 보입니다. 프로젝트의 노트와 원고를 컴파일할 때 앱은 따로 경고하지 않습니다. 지식 라이브러리의 노트를 컴파일할 때만 앱이 라이브러리 `references.bib`에 없는 키를 경고합니다.
- **읽기 화면 본문 맨 아래의 「인용한 논문」은 그 노트가 인용한 논문을 보입니다.** 이 칸은 본문과 함께 움직입니다. 앱은 칸을 펼쳤는지 노트마다 기억합니다.
  - LaTeX 노트에서는 이 칸이 편집기 아래에 있습니다. 사용자는 칸의 위 경계를 끌어 높이를 바꿉니다.
  - 사용자는 이 칸에서 arXiv PDF를 받고 문헌노트를 만듭니다.
  - PDF와 arXiv 번호가 모두 없으면 이 칸은 PDF를 찾는 링크를 보입니다. DOI가 있으면 「출판사에서 보기」이고, DOI가 없으면 「Scholar에서 찾기」입니다.
  - 「라이브러리에서 열기」는 공유 라이브러리의 논문을 논문 라이브러리에서 엽니다.
- **문헌노트는 공유 라이브러리의 `papers/<인용 키>.md`에 Markdown으로 생깁니다.** 사용자는 개념노트처럼 읽기 화면의 연필로 문헌노트를 수정합니다. 옛 `.tex` 문헌노트도 앱에서 열립니다.
### 결정
- 2026-11-05 **새 문헌노트는 Markdown으로 만든다.**
<!-- en -->
- **Markdown notes cite with `[@key]`, and LaTeX manuscripts and notes cite with `\cite{key}`.** The entries are in `references.bib`. In the PDF, `[@key]` becomes `\cite`.
  - The app looks in the .bib of the note folder first, and then in the project bib.
  - In a Markdown note, the app looks for keys that are in neither bib in the `references.bib` of the shared library. The app puts the entries from the library in `library-refs.bib`.
  - The reference section of the PDF holds only the cited entries.
  - A key that is in no bib shows as [?] in the PDF. When you compile the notes and manuscripts of a project, the app gives no separate warning. Only when you compile a note in the knowledge library does the app warn about keys that are not in the library `references.bib`.
- **"Cited papers" at the bottom of the reading body shows the papers that the note cites.** This panel moves with the body. The app remembers for each note whether the panel is expanded.
  - In a LaTeX note, this panel is below the editor. Drag the top edge of the panel to change its height.
  - In this panel, you download the arXiv PDF and make a literature note.
  - If there is no PDF and no arXiv number, the panel shows a link to find the PDF. With a DOI, the link is "View at publisher". Without a DOI, the link is "Find on Scholar".
  - "Open in the library" opens a paper of the shared library in the paper library.
- **The app makes a literature note in Markdown at `papers/<cite key>.md` in the shared library.** Edit a literature note with the pencil in its reading view, as for a concept note. Old `.tex` literature notes also open in the app.
### Decisions
- 2026-11-05 **Make new literature notes in Markdown.**
