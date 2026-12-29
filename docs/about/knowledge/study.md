---
id: study
card: feature
tier: core
status: done
definition: layout/library
component: 공부
title: { ko: 공부 (책 · 강의), en: Study (books and lectures) }
goal:
  ko: 사용자는 책 · 강의를 장마다 학습 목표와 읽을 것 · 개념노트 · 할 일로 계획하고, 진도를 체크하며 정리를 개념노트로 쌓는다.
  en: The user plans a book or lecture chapter by chapter with learning goals, readings, concept notes and to-dos, ticks off progress, and builds their notes as concept notes.
summary:
  ko: 책 · 강의 하나를 장(강의는 회차)마다 상태 · 학습 목표 · 체크리스트 셋(읽을 것 · 개념노트 · 할 일)으로 계획합니다. 정리는 따로 쌓지 않고 처음부터 개념노트로 쌓고, 책 하나는 라이브러리의 파일 하나에 계획과 진도만 적습니다.
  en: Plans one book or lecture by chapter (session, for lectures) with a state, learning goals and three checklists (reading, concept notes, to-dos). Notes are not kept apart but go into concept notes from the start, and one book is one library file holding only its plan and progress.
code:
  - apps/web/src/Study.tsx
  - apps/server/src/study.ts
  - apps/server/src/routes/study.ts
  - packages/core/src/study.ts
  - packages/core/src/contract/study.ts
  - apps/web/src/ObsidianMarkdown.tsx
  - apps/web/src/api/study.ts
  - apps/server/src/mcpLibraryReads.ts
was: [ext-features/study, ext/study]
---
<!-- ko -->
- 왼쪽 레일의 라이브러리 아래 「공부」에서 엽니다. 왼쪽 목록에는 책 · 강의마다 끝낸 장 수 / 전체 장 수가 보입니다.
- 책 하나를 열면 장(강의는 회차)마다 상태(아직 · 읽는 중 · 끝), 학습 목표, 체크리스트 셋이 보입니다: 읽을 것(논문 라이브러리의 문헌과 쪽 · 절, 또는 영상 · 코드 주소) · 개념노트 · 할 일. 체크하면 바로 저장되고, 장마다 한 것 / 전체가 보입니다.
- 학습 목표는 체크하지 않고, 장을 「끝」으로 둘 때 기준으로 봅니다(11/11).
- 읽을 것을 누르면 논문 라이브러리에서 그 문헌이 열리고, 주소가 있는 것은 새 탭이 열립니다. 개념노트를 누르면 그 노트가 열리고, 확인한 노트에는 체크가 붙습니다. 아직 없는 노트를 누르면 그 이름으로 만듭니다.
- 정리는 따로 쌓지 않고 처음부터 개념노트로 쌓습니다. 연구 노트는 공부에서 만든 개념노트도 똑같이 인용합니다(11/4 · 11/11).
- 장 · 상태 · 학습 목표 · 읽을 것 · 개념노트 · 할 일은 고치기 창에서 고칩니다. 읽는 중인 장은 펼친 채로 열립니다. 학습 목표 · 할 일은 한 줄에 하나씩 적습니다.
- 책 하나는 라이브러리의 `study/<id>.yaml` 한 파일이고, 계획과 진도만 적습니다.
- 에이전트는 MCP 도구 `study_chapter`로 한 장의 학습 목표 · 읽을 것 · 할 일과, 그 장의 개념노트마다 상태(없음 · 빈 틀 · 초안 · 확인함)를 한 번에 읽습니다. 확인한 뒤 바뀐 노트는 초안으로 세고 그렇다고 적습니다. 읽기만 합니다.
### 목적
- 책 · 강의로 배우는 것을 장마다 계획하고, 진도를 잃지 않습니다.
### 의도
- 공부에서 정리한 지식이 흩어지지 않게, 처음부터 연구가 인용하는 개념노트로 쌓습니다.
### 종결 조건
- 사용자는 공부를 실제 연구에 쓴다.
- 사용자는 책 하나를 장마다 계획하고 체크리스트로 진도를 표시한다.
- 사용자는 공부에서 만든 개념노트를 연구 노트에서 인용한다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 책 · 강의의 계획을 앱 밖에서 하는 편이 낫다고 판단할 때.
### 지킬 것
- 공부의 파일에는 계획과 진도만 적습니다. 정리는 개념노트로 쌓습니다.
- 학습 목표는 체크하지 않습니다. 장을 끝낼 때의 기준입니다.
### 결정
- **공부의 정리는 처음부터 개념노트로 쌓는다. 사용자 결정 「지식이 흩어지지 않게」.** (2026-11-04)
- **지식 화면에 공부를 둔다: 책 · 강의의 장과 개념노트.** (2026-11-10)
  - 출처: #420. 자리는 2026-12-29에 레일로 바꿨다.
- **공부를 회차마다 계획한다: 학습 목표와 읽을 것 · 개념노트 · 할 일 체크리스트. 사용자 결정 「회차별 계획」, 「공부의 출처도 등록」.** (2026-11-11)
  - 출처: #423
- **공부는 확장이 아니라 기본 기능이고, 레일의 라이브러리 아래에 네트워킹과 한 묶음으로 둔다(사용자 결정).** (2026-12-29)
  - 까닭: 공부는 라이브러리의 주목적이 아니면서 지식과 논문을 함께 쓴다.
  - 다시 볼 때: 공부를 거의 열지 않아 레일의 단추가 자리만 차지할 때.
  - 출처: 2026-12-29 대화의 사용자 결정
  - 바꾼 것: 「기본 확장으로 정한다」(2026-11-28, #782)와 지식 왼쪽 목록의 자리(2026-11-10)

<!-- en -->
- Open it from Study in the left rail, below the library. The left list shows chapters done / all chapters for each book or lecture.
- Opening a book shows each chapter (session, for lectures) with its state (not started, reading, done), learning goals and three checklists: reading (references in the paper library with pages or sections, or video and code links), concept notes and to-dos. Ticking a box saves at once, and each chapter shows done / all.
- Learning goals are not ticked; they are what the user checks before marking a chapter done (11/11).
- Clicking a reading opens that reference in the paper library, or a new tab for a link. Clicking a concept note opens it, and checked notes get a check mark. Clicking a note not written yet creates it under that name.
- Notes are not kept apart; they go into concept notes from the start. Research notes cite concept notes from study like any other (11/4, 11/11).
- Edit chapters, states, goals, readings, concept notes and to-dos in the edit dialog. Chapters being read open unfolded. Goals and to-dos take one line each.
- One book is one file `study/<id>.yaml` in the library, holding only its plan and progress.
- An agent reads one chapter in one call with the MCP tool `study_chapter`: its goals, readings and to-dos, and the state of each concept note (missing, empty, draft, checked). A note changed since the check counts as a draft and says so. The tool only reads.
### Purpose
- Plan what the user learns from books and lectures chapter by chapter, and never lose track of progress.
### Intent
- So that knowledge from study does not scatter, it goes from the start into concept notes that research cites.
### Done when
- The user actually uses Study in the user's research.
- The user plans one book chapter by chapter and marks progress with the checklists.
- The user cites a concept note made in Study from a research note.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to plan books and lectures outside the app.
### Keep
- Study files hold only the plan and progress. Notes go into concept notes.
- Learning goals are not ticked. They are the standard for finishing a chapter.
### Decisions
- **Notes from study go into concept notes from the start. The user's decision "keep knowledge in one place".** (2026-11-04)
- **Study goes on the Knowledge screen: chapters of books and lectures with concept notes.** (2026-11-10)
  - Source: #420. The place moved to the rail on 2026-12-29.
- **Plan study per session: learning goals and checklists of readings, concept notes and to-dos. The user's decisions "plan each session" and "register study sources".** (2026-11-11)
  - Source: #423
- **Study is a built-in feature, not an extension, and sits in the rail below the library, grouped with Networking (the user's decision).** (2026-12-29)
  - Why: Study is not the main purpose of the library, and it uses both knowledge and papers.
  - Revisit when: Study is hardly opened and its rail button only takes up space.
  - Source: the user's decision in a conversation on 2026-12-29
  - Replaces: "Study is set as a default extension" (2026-11-28, #782) and its place in the Knowledge sidebar (2026-11-10)
