---
id: pdf-records
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 기록을 넣은 PDF, en: PDF with records }
goal:
  ko: 사용자는 노트의 기록을 PDF 주석(하이라이트 · 쪽지)으로 넣어 미리보기 · Acrobat에서 읽는다.
  en: The user puts a note's records into its PDF as annotations (highlights and notes) and reads them in Preview or Acrobat.
summary:
  ko: 컴파일 설정의 「기록 넣기」를 켜면 그 노트의 기록이 PDF 주석으로 들어갑니다. 고른 글이 있는 기록은 하이라이트, 없는 기록은 문서 맨 앞의 쪽지가 됩니다. 노트 파일은 바뀌지 않습니다.
  en: With "Include records" on in the compile settings, the note's records go into the PDF as annotations. A record with selected text becomes a highlight, and records without one collect in a note at the start. The note file does not change.
code:
  - packages/core/src/pdf-records.ts
  - apps/server/src/pdfRecords.ts
---
<!-- ko -->
- 컴파일 설정의 「기록 넣기」를 켜면 앱이 그 노트의 기록을 PDF 주석으로 넣습니다. 기본값은 끔입니다. 내보내기에는 기록을 넣지 않습니다. 사용자는 진행 중인 기록만 넣거나 완료한 기록까지 넣습니다.
- 고른 글이 있는 기록은 하이라이트가 됩니다. 하이라이트를 누르면 기록 글과 답이 보입니다. 고른 글이 표시 수식, 표, 제목, 코드에 걸치면 기록은 그 자리의 쪽지가 됩니다. 고른 글이 없는 기록은 문서 맨 앞의 쪽지 하나에 모입니다.
- 노트 파일은 바뀌지 않습니다. 미리보기와 Acrobat에서도 주석이 보입니다.
- 앱은 Markdown 노트와 본문만 있는 LaTeX 노트에만 기록을 넣습니다. 하이라이트는 XeLaTeX로 컴파일할 때만 들어가고, 다른 엔진에서는 그 자리의 쪽지가 들어갑니다.
- 기록을 넣은 PDF를 만들지 못하면 앱이 기록 없이 다시 만들고 알립니다. 오류가 있어도 PDF가 생겼으면 앱은 그 PDF를 둡니다.
### 목적
- 노트에 남긴 기록을 PDF로 읽을 때도 그 자리에서 보고 싶습니다.
### 의도
- 기록을 노트 파일에 섞지 않고, 컴파일한 PDF에만 주석으로 넣습니다.
### 종결 조건
- 사용자는 기록을 넣은 PDF를 실제 연구에 쓴다.
- 사용자는 미리보기나 Acrobat에서 하이라이트를 눌러 기록 글과 답을 본다.
### 범위 밖
- 내보내기에는 기록을 넣지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 노트 파일은 바꾸지 않습니다.
- 기록을 넣지 못하면 기록 없는 PDF를 만들고 알립니다.
### 결정
- **컴파일한 PDF에 기록을 넣는다: 컴파일 설정의 「기록 넣기」, 하이라이트와 쪽지.** (2026-10-19)
  - 출처: #187
- **PDF 기록의 쪽지 · 하이라이트 오류를 고친다.** (2026-10-20)
  - 출처: #196

<!-- en -->
- When the user turns on "Include records" in the compile settings, the app puts the records of the note in the PDF as annotations. The default is off. Export does not include records. The user includes only open records or also done records.
- A record with selected text becomes a highlight. When the user clicks the highlight, the record text and its answers show. If the selected text crosses a display equation, a table, a heading or code, the record becomes a note at that place. Records without selected text collect in one note at the start of the document.
- The note file does not change. Preview and Acrobat also show the annotations.
- The app includes records only in Markdown notes and in LaTeX notes that hold only the body. Highlights go in only when the app compiles with XeLaTeX; with other engines, a note at that place goes in instead.
- If the app cannot make the PDF with the records, it makes the PDF again without the records and tells the user. If a PDF was made despite errors, the app keeps that PDF.
### Purpose
- The user wants to see the records left on a note in place when the user reads it as a PDF too.
### Intent
- Do not mix records into the note file; put them as annotations only in the compiled PDF.
### Done when
- The user actually uses PDFs with records in the user's research.
- In Preview or Acrobat the user clicks a highlight and sees the record text and its answers.
### Out of scope
- Export does not include records.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Do not change the note file.
- If records cannot be included, make the PDF without records and tell the user.
### Decisions
- **Put records into the compiled PDF: "Include records" in the compile settings, highlights and notes.** (2026-10-19)
  - Source: #187
- **Fix errors in the notes and highlights of PDF records.** (2026-10-20)
  - Source: #196
