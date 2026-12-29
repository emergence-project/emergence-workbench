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
- 왼쪽 레일의 라이브러리 아래 「공부」에서 엽니다. 첫 화면은 「공부 현황」이고, 왼쪽 목록에는 주제마다 책 · 강의가 묶여 있습니다.
- 공부 현황은 책의 장을 주제로 묶어 보입니다. 마지막으로 공부한 주제 셋은 큰 카드이고, 나머지는 아래 「다른 주제」의 작은 카드입니다. 여섯을 넘으면 「n개 더 보기」로 폅니다. 주제를 적지 않은 책은 책 하나가 주제 하나입니다.
- 큰 카드에는 끝낸 장 수, 지금 할 장, 다음에 공부할 것 둘, 공부한 것 둘이 있습니다. 두 주 넘게 쉰 주제에는 「n주째 멈춤」이 붙습니다. 오른쪽 위의 ▷(이어서 하기)를 누르면 지금 할 장이 열립니다.
- 카드를 누르면 그 주제의 공부할 내용과 공부한 내용이 나란히 보입니다. 책이 하나인 주제는 그 책이 바로 열립니다.
- 맨 아래 「모든 주제」에는 최근 7일에 공부한 날, 남은 할 일, 아직 쓰지 않은 개념노트가 있습니다. 끝낸 장의 것은 세지 않습니다.
- 공부한 날은 앱이 적습니다. 장의 상태를 읽는 중 · 끝으로 바꾸거나 항목을 체크한 날입니다. 이 기능이 생기기 전에 공부한 장에는 날이 없습니다.
- 책 하나를 열면 장(강의는 회차)마다 상태(아직 · 읽는 중 · 끝), 학습 목표, 체크리스트 셋이 보입니다: 읽을 것(논문 라이브러리의 문헌과 쪽 · 절, 또는 영상 · 코드 주소) · 개념노트 · 할 일. 체크하면 바로 저장되고, 장마다 한 것 / 전체가 보입니다.
- 학습 목표는 체크하지 않고, 장을 「끝」으로 둘 때 기준으로 봅니다(11/11).
- 읽을 것을 누르면 논문 라이브러리에서 그 문헌이 열리고, 주소가 있는 것은 새 탭이 열립니다. 개념노트를 누르면 그 노트가 열리고, 확인한 노트에는 체크가 붙습니다. 아직 없는 노트를 누르면 그 이름으로 만듭니다.
- 정리는 따로 쌓지 않고 처음부터 개념노트로 쌓습니다. 연구 노트는 공부에서 만든 개념노트도 똑같이 인용합니다(11/4 · 11/11).
- 주제 · 장 · 상태 · 학습 목표 · 읽을 것 · 개념노트 · 할 일은 고치기 창에서 고칩니다. 읽는 중인 장은 펼친 채로 열립니다. 학습 목표 · 할 일은 한 줄에 하나씩 적습니다.
- 책 하나는 라이브러리의 `study/<id>.yaml` 한 파일이고, 주제와 계획, 진도, 공부한 날만 적습니다.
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
- 공부의 파일에는 계획과 진도(공부한 날 포함)만 적습니다. 정리는 개념노트로 쌓습니다.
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
- **공부의 첫 화면은 주제로 묶은 현황판이다. 최근 주제 셋은 큰 카드, 나머지는 「다른 주제」의 작은 카드, 모든 주제에 걸친 것은 맨 아래에 둔다(사용자 결정).** (2026-12-29)
  - 까닭: 공부할 것과 공부한 것을 주제마다 한눈에 본다. 같은 카드를 좌우로 넘기는 안은 오래 멈춘 주제가 처음에 보이지 않아 고르지 않았다.
  - 다시 볼 때: 주제가 많아 「다른 주제」가 한 화면을 넘을 때.
  - 출처: 2026-12-29 대화의 사용자 결정

<!-- en -->
- Open it from Study in the left rail, below the library. The first screen is the Study overview, and the left list groups books and lectures by topic.
- The overview groups the chapters of all books by topic. The three topics studied last are large cards, and the rest are small cards under Other topics; past six, "n more" unfolds them. A book without a topic is a topic of its own.
- A large card shows how many chapters are done, the chapter to do now, the next two, and the last two studied. A topic left for two weeks or more is marked "Paused n weeks". The ▷ (Continue) at the top right opens the chapter to do now.
- Clicking a card shows what to study and what was studied on that topic side by side. A topic with one book opens that book.
- All topics at the bottom shows the days studied in the last 7 days, the to-dos left, and the concept notes not written yet. Finished chapters are not counted.
- The app records the days studied: a day when a chapter was set to reading or done, or an item was ticked. Chapters studied before this feature have no days.
- Opening a book shows each chapter (session, for lectures) with its state (not started, reading, done), learning goals and three checklists: reading (references in the paper library with pages or sections, or video and code links), concept notes and to-dos. Ticking a box saves at once, and each chapter shows done / all.
- Learning goals are not ticked; they are what the user checks before marking a chapter done (11/11).
- Clicking a reading opens that reference in the paper library, or a new tab for a link. Clicking a concept note opens it, and checked notes get a check mark. Clicking a note not written yet creates it under that name.
- Notes are not kept apart; they go into concept notes from the start. Research notes cite concept notes from study like any other (11/4, 11/11).
- Edit the topic, chapters, states, goals, readings, concept notes and to-dos in the edit dialog. Chapters being read open unfolded. Goals and to-dos take one line each.
- One book is one file `study/<id>.yaml` in the library, holding only its topic, plan, progress and the days studied.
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
- Study files hold only the plan and progress (including the days studied). Notes go into concept notes.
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
- **The first screen of Study is a board grouped by topic: the three latest topics as large cards, the rest as small cards under Other topics, and what spans all topics at the bottom (the user's decision).** (2026-12-29)
  - Why: The user sees what to study and what was studied per topic at a glance. Paging the same cards sideways was not chosen because topics paused for long would not show at first.
  - Revisit when: There are so many topics that Other topics fills more than one screen.
  - Source: the user's decision in a conversation on 2026-12-29
