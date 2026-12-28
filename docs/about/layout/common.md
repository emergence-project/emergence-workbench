---
id: common
card: definition
tier: core
title: { ko: 공통 요소, en: Shared elements }
summary:
  ko: 프로젝트와 라이브러리가 함께 쓰는 글 · 기록 · 수정 검토 · 오른쪽 면 · 탭과 패널 · 검색 · 알림입니다. 어디서 쓰든 형식과 손놀림이 같습니다.
  en: The writing, records, edit review, right panels, tabs and panes, search and notices that projects and the library share. They have the same format and the same use everywhere.
---
<!-- ko -->
- 노트와 개념노트는 같은 편집기를 씁니다. 에이전트가 사용자가 쓴 문단을 고치면 노트에서도 개념노트에서도 같은 제안으로 남습니다.
- 기록은 프로젝트 · 주제 · 노트 · 원고 · 개념노트에 붙고, 정본은 그 저장소의 기록 파일입니다.
### 목적
- 프로젝트와 라이브러리가 같은 글 · 기록 · 오른쪽 면을 씁니다.
### 의도
- 어디서 쓰든 형식과 손놀림이 같습니다.
### 구성요소
- **글** — 노트 · 원고 · 개념노트 · 문헌노트를 쓰는 형식, 편집기, 번호와 참조, 인용, 내보내기. 노트나 개념노트를 열면 봅니다.
- **기록** — 메모 · 할 일 · 질문 · 지시와 그 답. 왼쪽 사이드바 › 기록과 오른쪽 레일 › 기록에서 봅니다.
- **수정 검토** — 에이전트가 고친 곳과 사용자 문단에 대한 제안. 왼쪽 사이드바 › 문서 › 수정 검토와 오른쪽 레일 › 수정 검토에서 봅니다.
- **오른쪽 면** — 지금 연 것 옆에 여는 에이전트 대화 · 정보 · 기록 · 수정 검토 패널. 오른쪽 레일에서 엽니다.
- **탭과 패널** — 가운데의 주 패널과 옆 패널, 그 위의 탭, 양쪽 사이드바의 폭과 목차. 어느 화면에서나 가운데에서 봅니다.
- **검색** — 노트 · 기록 · 라이브러리를 한 번에 찾는 전역 검색. 상단바 › 검색에서 엽니다.
- **알림** — 사용자가 답할 것과 새 소식을 모으는 알림 종. 상단바 › 알림 종에서 엽니다.
### 지킬 것
- 글 · 기록 · 수정 검토는 프로젝트와 라이브러리에서 같은 형식과 같은 동작입니다. 한쪽만 바꾸지 않습니다. 사용자가 정한 예외 하나: 개념노트의 새 글은 성질마다 제안으로 남고, 오른쪽 패널에 하나씩 펼칩니다(12/28).
- 기록의 정본은 기록 파일(`workbench/comments/`)입니다. 앱은 그 위에 지우면 다시 만들 수 있는 것만 둡니다.
- 에이전트는 사용자가 쓴 문단을 바로 바꾸지 않습니다. 고침은 제안으로 남고, 승인은 사용자만 합니다.
### 결정
- **기록이 많아져도 정본은 기록 파일이고, 앱은 다시 만들 수 있는 기억만 둔다.** (2026-11-29)
  - 출처: #808, 사용자 결정
- **기록 카드 · 지시 카드 · 제안 카드를 한 카드 틀로 쓴다.** (2026-12-01)
  - 출처: #907, 「카드 통일」
- **정보는 지금 상태와 지난 이력, 기록은 대화, 아직 정하지 않은 고침은 수정 검토 패널에 따로 둔다.** (2026-12-01)
  - 출처: #925, 사용자 결정
- **공통 요소를 본체 정의 여섯 묶음의 하나로 둔다. 목차는 사용자가 확정했다.** (2026-12-07)

<!-- en -->
- Notes and concept notes use the same editor. When an agent changes a paragraph the user wrote, it stays as the same kind of suggestion in a note and in a concept note.
- Records attach to a project, a topic, a note, a manuscript or a concept note. The record files in that repository are the source of truth.
### Purpose
- Projects and the library use the same writing, records and right panels.
### Intent
- The format and the way the user uses them are the same everywhere.
### Components
- **Writing** — the format for notes, manuscripts, concept notes and literature notes, the editor, numbers and references, citations, and export. Seen when the user opens a note or a concept note.
- **Records** — memos, to-dos, questions and instructions, and their answers. Seen in Left sidebar › Records and Right rail › Records.
- **Edit review** — the changes agents made and the suggestions on the user's paragraphs. Seen in Left sidebar › Documents › Edit review and Right rail › Edit review.
- **Right panels** — the agent conversation, Info, Records and Edit review panels that open next to what is open now. Opened from the right rail.
- **Tabs and panes** — the main pane and the side pane in the middle, their tabs, and the width and contents of both sidebars. Seen in the middle of every screen.
- **Search** — the global search that finds notes, records and library items at once. Opened from Top bar › Search.
- **Notices** — the bell that collects what the user must answer and the news. Opened from Top bar › Bell.
### Keep
- Writing, records and edit review have the same format and behavior in projects and in the library. Do not change only one side. One exception the user decided: new text in a concept note stays as one suggestion per property, and the right panel opens them one at a time (12/28).
- The record files (`workbench/comments/`) are the source of truth for records. The app keeps on top of them only things it can rebuild.
- An agent does not change a paragraph the user wrote at once. The change stays as a suggestion, and only the user approves it.
### Decisions
- **When records grow, the record files stay the source of truth, and the app keeps only memory it can rebuild.** (2026-11-29)
  - Source: #808, the user's decision
- **Record cards, instruction cards and suggestion cards use one card frame.** (2026-12-01)
  - Source: #907, "one card design"
- **Info holds the current state and past history, Records holds conversations, and changes not yet decided go to the Edit review panel.** (2026-12-01)
  - Source: #925, the user's decision
- **Shared elements is one of the six core definition groups. The user confirmed the table of contents.** (2026-12-07)
