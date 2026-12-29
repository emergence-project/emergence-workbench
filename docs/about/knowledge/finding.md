---
id: finding
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 개념노트 찾기, en: Finding concept notes }
goal:
  ko: 사용자는 개념노트가 수만 개가 되어도 이름 · 다른 이름 · 본문으로 바로 찾는다.
  en: The user finds a concept note at once by its name, alias or text, even with tens of thousands of notes.
summary:
  ko: 지식 첫 화면의 찾기 입력란, 목록 화면의 필터, 상단바 검색이 개념노트를 찾습니다. 프로젝트 공통지식은 「프로젝트」 탭에 따로 모입니다. 앱은 .md에서 다시 만들 수 있는 색인으로 목록을 50개씩 받습니다.
  en: The search box on the Knowledge home, the filters on the list screen and the top bar search find concept notes. Shared project knowledge has its own Projects tab. The app loads the list 50 at a time from an index that it can rebuild from the .md files.
code:
  - apps/web/src/KnowledgeFind.tsx
  - apps/web/src/openTextHit.ts
  - apps/server/src/bodyHits.ts
  - apps/web/src/KnowledgeList.tsx
  - apps/web/src/knowledgeListState.ts
  - apps/web/src/knowledgeSubjects.ts
  - apps/server/src/conceptIndex.ts
  - apps/server/src/knowledge.ts
  - apps/web/src/api/knowledge.ts
  - apps/server/src/routes/knowledge.ts
  - apps/server/src/libraryReadIndex.ts
---
<!-- ko -->
- 찾기는 지식 첫 화면의 찾기 입력란, 목록 화면의 필터, 상단바 검색이 맡습니다.
- 이름이 아니라 본문에서 맞은 노트는 맞은 줄을 함께 보이고, 누르면 그 줄에서 열립니다(12/26).
- 노트가 수만 개가 되어도 빠르도록, 앱은 .md를 읽어 다시 만들 수 있는 색인(SQLite)을 따로 두고 목록을 50개씩 받습니다.
- 지식 왼쪽 메뉴에서 「목록」은 개념노트 모두를, 「프로젝트」는 프로젝트 공통지식만 보입니다.
- 목록의 표는 처음에 제목 · 분류 · 쓰는 프로젝트 · 이상 · 확인한 날 · 고친 날을 보입니다. 나머지 열은 「열 고르기」에서 켭니다. 이상의 수를 누르면 무엇이 이상한지 이름으로 보입니다.
- 본문이 없는 빈 노트는 「목록」에서 숨기고, 숨긴 수를 머리줄에 보입니다. 그 수를 누르면 빈 노트도 보입니다. 「프로젝트」에서는 빈 노트도 보입니다.
### 목적
- 개념노트가 많아지면 필요한 노트를 다시 찾기 어렵고 목록이 느려집니다.
### 의도
- 어느 화면에서든 이름 · 다른 이름 · 본문으로 바로 찾고, 노트 수가 늘어도 빠릅니다.
### 종결 조건
- 사용자는 개념노트 찾기를 실제 연구에 쓴다.
- 사용자는 다른 이름으로 찾아도 그 개념노트에 닿는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 개념노트를 상단바 검색 하나로만 찾는 편이 낫다고 판단할 때.
### 지킬 것
- 색인은 .md에서 다시 만들 수 있는 사본입니다. 정본은 .md 파일입니다.
### 결정
- **지식 첫 화면 맨 위에 논문과 같은 찾기 입력란을 둔다.** (2026-11-09)
  - 출처: #409
- **프로젝트 공통지식은 목록에서 거르지 않고 「프로젝트」 탭에 따로 모은다.** (2026-12-29)
  - 까닭: 목록에 거르기를 하나 더 두면 목록이 복잡해진다.
  - 다시 볼 때: 사용자가 일반지식과 프로젝트 공통지식을 한 목록에서 견주어야 할 때.
  - 출처: 12/29 사용자 「그냥 아래다가 탭 따로 하나 두고 프로젝트 둔 다음에 거기서 관리하자」 (명세 165)

<!-- en -->
- Finding is done by the search box on the Knowledge home, the filters on the list screen and the top bar search.
- When a note matches in its text and not in its name, the result shows the line. Clicking it opens the note at that line (12/26).
- So it stays fast even with tens of thousands of notes, the app keeps a separate index (SQLite) that it can rebuild from the .md files, and loads the list 50 at a time.
- In the Knowledge sidebar, List shows every concept note and Projects shows only shared project knowledge.
- The table first shows the title, subjects, projects that use the note, issues, check date and edit date. Turn on the other columns under Columns. Clicking the number of issues names each one.
- The list hides empty notes without a body; the header row shows how many are hidden. Click that number to show them. The Projects tab shows empty notes too.
### Purpose
- With many concept notes, it is hard to find a note again and the list becomes slow.
### Intent
- Find a note at once by its name, alias or text from any screen, and stay fast as the number of notes grows.
### Done when
- The user actually uses concept note search in the user's research.
- The user reaches a concept note when the user searches by one of its aliases.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that the top bar search alone is better for finding concept notes.
### Keep
- The index is a copy that the app can rebuild from the .md files. The .md files are the source of truth.
### Decisions
- **The top of the Knowledge home gets the same search box as Papers.** (2026-11-09)
  - Source: #409
- **Shared project knowledge gets its own Projects tab instead of a filter on the list.** (2026-12-29)
  - Why: one more filter would make the list harder to read.
  - Revisit when: the user needs to compare general and shared project knowledge in one list.
  - Source: the user, 12/29, "just put a separate tab below, for projects, and manage it there" (spec 165)
