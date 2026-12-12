---
id: paper-records
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 논문의 기록, en: Records on papers }
goal:
  ko: 사용자는 논문에 남긴 메모 · 할 일 · 질문 · 하이라이트를 노트의 기록과 같은 모양으로 보고, 에이전트도 그 기록을 읽는다.
  en: The user sees the memos, to-dos, questions and highlights on a paper in the same form as note records, and agents read those records too.
summary:
  ko: 논문의 기록은 노트의 기록과 같은 카드이고, 논문마다 라이브러리의 `workbench/comments/paper-<키>.md` 하나에 있습니다. 옛 형식의 논문 정리는 이 파일로 한 번 옮겨졌습니다.
  en: Records on a paper use the same cards as note records, and each paper has one file, `workbench/comments/paper-<key>.md`, in the library. Paper notes in the old format were converted to this file once.
code:
  - apps/web/src/PaperRead.tsx
  - apps/web/src/ConceptRecords.tsx
  - apps/server/src/paperNotesMigrate.ts
  - apps/server/src/pdfRecords.ts
  - apps/server/src/comments.ts
---
<!-- ko -->
- 논문의 기록은 노트의 기록과 같은 카드입니다. 카드는 기록의 종류와 쪽을 보입니다. 기록 목록은 메모, 할 일, 질문을 보이고, 하이라이트는 PDF에 보입니다.
- 사용자가 답할 기록이 있으면 오른쪽 레일의 기록 버튼이 주황 수를 보입니다.
- 앱은 논문마다 기록 파일 하나를 둡니다. 파일은 지식 라이브러리의 `workbench/comments/paper-<키>.md`입니다. 앱은 설정 › 동기화에 적은 시간 뒤에 파일을 GitHub에 올립니다.
- 에이전트는 `list_records`에 프로젝트 이름 `_library`를 주고 이 기록을 읽습니다.
- 앱은 옛 형식의 논문 정리를 이 파일로 한 번 옮깁니다. 앱은 옛 파일을 `comments/.migrated/<키>/`에 보관합니다. 앱이 읽지 못한 옛 파일은 제자리에 남고, 앱은 그 논문의 기록에 메모로 알립니다.
### 목적
- 논문 정리와 기록이 따로 있으면 같은 논문에 대한 생각이 두 곳에 나뉘고, 에이전트가 한쪽만 읽습니다.
### 의도
- 논문에 대한 것은 연구 기록과 같은 형식의 기록 하나에 모으고, 사람과 에이전트가 같은 것을 읽습니다.
### 종결 조건
- 사용자는 논문의 기록을 실제 연구에 쓴다.
- 사용자는 에이전트가 `_library`로 읽은 논문 기록에 답하는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 논문 정리를 기록과 따로 두는 편이 낫다고 판단할 때.
### 지킬 것
- 두 컴퓨터가 같은 라이브러리를 받아도 앱은 옛 정리를 한 번만 옮깁니다.
- 앱은 옛 파일을 지우지 않고 보관합니다. 읽지 못한 옛 파일은 제자리에 둡니다.
### 결정
- **논문 정리를 기록으로 합친다.** (2026-11-29)
  - 출처: 사용자 결정 「논문 정리를 기록으로」.
- **연 논문의 정리를 기록 패널 · 기록 카드로 옮기고, 논문 정리를 연구 기록 형식(`paper-<키>.md`)으로 한 번 바꾼다.** (2026-11-30)
  - 출처: #812
- **PDF 머리줄의 기록 수 단추를 빼고, 오른쪽 레일 기록 버튼에 사용자 차례 수를 둔다.** (2026-11-30)
  - 출처: #861

<!-- en -->
- Records on a paper use the same cards as records on a note. A card shows the kind of record and the page. The list shows memos, to-dos and questions, and highlights show on the PDF.
- If a record waits for the user's answer, the Records button on the right rail shows an orange number.
- The app keeps one record file for each paper. The file is `workbench/comments/paper-<key>.md` in the knowledge library. The app pushes the file to GitHub after the time set in Settings › Sync.
- Agents read these records with `list_records` and the project name `_library`.
- The app converts paper notes in the old format to this file once. It keeps the old files in `comments/.migrated/<key>/`. An old file that the app cannot read stays in its place, and a memo in the records of that paper tells the user about it.
### Purpose
- When paper notes and records are separate, the user's thoughts on one paper are split in two places, and agents read only one of them.
### Intent
- Gather what is about a paper in one record in the same form as research records, so people and agents read the same thing.
### Done when
- The user actually uses records on papers in their research.
- The user sees an agent answer a paper record that it read through `_library`.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to keep paper notes apart from records.
### Keep
- When two computers receive the same library, the app converts the old notes only once.
- The app keeps the old files and does not delete them. An old file it cannot read stays in its place.
### Decisions
- **Paper notes become records.** (2026-11-29)
  - Source: the user's decision "paper notes become records".
- **The notes of an open paper move to the Records panel and record cards, and paper notes are converted once to the research record format (`paper-<key>.md`).** (2026-11-30)
  - Source: #812
- **The record count button leaves the PDF header row, and the Records button on the right rail shows the count of the user's turn.** (2026-11-30)
  - Source: #861
