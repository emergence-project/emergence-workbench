---
id: citations
card: feature
tier: core
status: done
definition: layout/common
component: 글
title: { ko: 인용, en: Citations }
goal:
  ko: 사용자는 노트와 원고에서 bib 키로 논문을 인용하고, 앱이 노트 · 프로젝트 · 공유 라이브러리의 bib에서 그 항목을 찾는다.
  en: The user cites papers with bib keys in notes and manuscripts, and the app finds the entries in the bib of the note, the project and the shared library.
summary:
  ko: Markdown 노트는 `[@키]`로, LaTeX 원고와 노트는 `\cite{키}`로 인용합니다. 앱은 노트 폴더 → 프로젝트 → 공유 라이브러리의 bib 차례로 찾습니다.
  en: Markdown notes cite with `[@key]`, and LaTeX manuscripts and notes cite with `\cite{key}`. The app looks in the bib of the note folder, then the project, then the shared library.
code:
  - apps/web/src/citeKeys.ts
  - apps/server/src/noteBib.ts
  - apps/server/src/libraryBib.ts
was: [notes/citations]
---
<!-- ko -->
- Markdown 노트는 `[@키]`로 인용하고, LaTeX 원고와 노트는 `\cite{키}`로 인용합니다. 인용 항목은 `references.bib`에 있습니다. PDF에서 `[@키]`는 `\cite`가 됩니다.
- 앱은 노트 폴더의 .bib를 먼저 보고, 그다음 프로젝트의 bib를 봅니다.
- Markdown 노트에서 두 bib에 없는 키는 앱이 공유 라이브러리의 `references.bib`에서 찾습니다. 앱은 라이브러리에서 찾은 항목을 `library-refs.bib`에 넣습니다.
- PDF의 참고문헌 절은 인용한 항목만 담습니다.
- 어디에도 없는 키는 PDF에 [?]로 보입니다. 프로젝트의 노트와 원고를 컴파일할 때 앱은 따로 경고하지 않습니다. 지식 라이브러리의 노트를 컴파일할 때만 앱이 라이브러리 `references.bib`에 없는 키를 경고합니다.
### 목적
- 같은 논문을 여러 노트와 프로젝트가 인용합니다. 노트마다 bib 항목을 다시 적으면 어긋납니다.
### 의도
- 노트는 키만 적고, 앱이 가까운 bib부터 공유 라이브러리까지 찾아 PDF를 만듭니다.
### 종결 조건
- 사용자는 이 인용을 실제 연구 노트와 원고에 쓴다.
- 사용자는 공유 라이브러리에만 있는 논문을 노트에서 키 하나로 인용한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 인용 관리를 앱 밖의 도구에 맡기는 편이 낫다고 판단할 때.
### 지킬 것
- 앱은 노트 폴더 → 프로젝트 → 공유 라이브러리의 차례로 bib를 찾습니다.
- 라이브러리에서 찾은 항목은 `library-refs.bib`에만 들어갑니다.
### 결정
- 날짜가 적힌 결정을 아직 찾지 못했습니다(12/7 바꿀 때 기록에서 찾지 못함).

<!-- en -->
- Markdown notes cite with `[@key]`, and LaTeX manuscripts and notes cite with `\cite{key}`. The entries are in `references.bib`. In the PDF, `[@key]` becomes `\cite`.
- The app looks in the .bib of the note folder first, and then in the project bib.
- In a Markdown note, the app looks for keys that are in neither bib in the `references.bib` of the shared library. The app puts the entries from the library in `library-refs.bib`.
- The reference section of the PDF holds only the cited entries.
- A key that is in no bib shows as [?] in the PDF. When the user compiles the notes and manuscripts of a project, the app gives no separate warning. Only when the user compiles a note in the knowledge library does the app warn about keys that are not in the library `references.bib`.
### Purpose
- Many notes and projects cite the same paper. If each note writes its own bib entry again, the entries do not agree.
### Intent
- A note writes only the key. The app looks from the nearest bib to the shared library and makes the PDF.
### Done when
- The user actually uses these citations in the user's research notes and manuscripts.
- The user cites a paper that is only in the shared library with one key in a note.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to manage citations with a tool outside the app.
### Keep
- The app looks for bib entries in this order: the note folder, the project, the shared library.
- Entries found in the library go only into `library-refs.bib`.
### Decisions
- No dated decision is found yet (no record found when this was converted on 12/7).
