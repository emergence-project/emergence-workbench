---
id: home-widgets
card: feature
tier: core
status: done
definition: layout/settings
component: 홈과 프로젝트 목록
title: { ko: 홈 위젯, en: Home widgets }
goal:
  ko: 사용자는 홈에 보고 싶은 위젯을 골라 두고, 모든 프로젝트의 답할 것과 최근 노트를 홈에서 본다.
  en: The user chooses the widgets they want on Home and sees what to answer and the recent notes of all projects there.
summary:
  ko: 홈은 프로젝트 · 라이브러리 첫 화면과 같은 위젯 격자입니다. 기본 배치는 프로젝트 목록 · 한 일 달력 · 달력 메모이고, 답할 것 · 최근 노트 · 추천 논문을 더할 수 있습니다. 칸보다 긴 내용은 「n개 더 보기」로 펴서 칸 안에서 내립니다.
  en: Home is a widget grid like the project and library homes. The default layout is Project list, the activity calendar and Memos, and the user can add To answer, Recent notes and Recommended papers. Content longer than its cell expands with "Show n more" and scrolls inside the cell.
code: [apps/web/src/HomeWidgets.tsx, apps/web/src/HomePage.tsx, apps/web/src/homeLayout.ts, apps/web/src/parts/WidgetGrid.tsx, apps/web/src/parts/WidgetBox.tsx, apps/web/src/useScreenLayout.ts]
---
<!-- ko -->
- 홈은 위젯 격자입니다. 프로젝트 · 라이브러리 첫 화면과 같은 부품 · 같은 배치 고치기 · 같은 접기를 씁니다([프로젝트 첫 화면](#/about/project)). 배치는 설정 `config.yaml`의 `ui.layouts.home` 하나입니다.
- 기본 배치는 그 전 홈과 같은 차례입니다: **[프로젝트 목록](#/about/home/project-list)** 4 × 3(12/29에 이름을 「프로젝트」에서 바꿈) 아래 **한 일 달력** 3 × 4와 그 오른쪽 **달력 메모** 1 × 4.
- 모든 홈 위젯은 같은 틀과 같은 머리줄을 씁니다(12/28).
  - 왼쪽은 제목입니다. 넓게 보는 화면이 있으면 제목 끝에 「›」가 있고, 누르면 그 화면이 열립니다: 한 일 달력과 달력 메모 → 달력 · 메모 페이지의 달력 탭과 메모 탭, 답할 것 → 내 차례, 추천 논문 → 논문 첫 화면. 넓은 화면이 없는 위젯(프로젝트 목록 · 최근 노트)의 제목은 글입니다.
  - 오른쪽은 동작이고 차례가 늘 같습니다: 「n개 더 보기」 → 주 넘기기나 필터 → ＋ → ⋯.
  - 위젯의 폭이 좁으면 프로젝트와 한 일 달력의 머리줄은 두 줄이 됩니다. 단추를 자르지 않습니다.
- 「+ 위젯」으로 더하는 것:
  - **달력 메모** 1 × 3 — 어디에도 속하지 않는 메모 목록([달력 메모](#/about/home/calendar-memos)).
  - **답할 것** 1 × 3 — 진행 중인 모든 프로젝트의 기록에서 사용자의 답을 기다리는 질문 · 지시. 줄을 누르면 그 기록이 있는 곳(노트 · 주제 · 기록 화면)이 열리고 그 기록을 보입니다.
  - **최근 노트** 3 × 3 — 진행 중인 모든 프로젝트의 노트를 고친 때 순으로 보입니다. 기간(오늘 · 이번 주 · 이번 달 · 전체)과 보이는 양(크기에 맞춤 · 6 · 12)을 고릅니다. 프로젝트를 건너 노트를 모아 보는 화면이 없어 제목은 글입니다(12/8). 줄을 누르면 그 노트를 엽니다.
  - **추천 논문** 2 × 4 — 논문 첫 화면의 「추천 논문」 위젯과 같습니다([추천 논문](#/about/reading/paper-recommend)). 홈에서는 넣지 않습니다: 줄의 「＋ 추가」 자리에 논문 아이콘이 있고, 누르면 논문 첫 화면으로 가서 거기서 넣습니다(12/14).
- 모든 홈 위젯은 칸보다 내용이 길면 들어가는 줄 · 카드만 보입니다. 「n개 더 보기 ▾」로 펴면 머리줄 아래만 칸 안에서 내리고, 끝까지 내려도 페이지로 넘기지 않으며, 「접기 ▴」로 돌아갑니다. 답할 것 · 최근 노트는 칸에 들어가는 줄만 보입니다.
  - 머리줄과 한 일 달력 맨 아래의 기호 뜻은 펴도 고정입니다.
- 시작 카드([시작 카드](#/about/home/start-cards))는 위젯이 아니고 격자 위에 있습니다.
### 목적
- 홈에 무엇을 둘지는 사람마다 다르고, 한 화면에 고정된 홈은 프로젝트가 늘면 넘칩니다.
### 의도
- 홈을 프로젝트 · 라이브러리 첫 화면과 같은 위젯 격자로 만들어, 사용자가 보고 싶은 것을 골라 둡니다.
### 종결 조건
- 사용자는 홈 위젯을 실제 연구에 쓴다.
- 사용자는 홈에서 위젯을 더하고 옮기고 뺀다.
- 사용자는 칸보다 긴 위젯을 「n개 더 보기」로 펴서 끝까지 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 고정된 홈이 낫다고 판단할 때.
### 지킬 것
- 홈 위젯은 프로젝트 · 라이브러리 첫 화면과 같은 부품 · 같은 배치 고치기 · 같은 접기를 씁니다.
- 기본 배치는 그 전 홈과 같은 차례입니다.
- 칸 안에서 내릴 때 머리줄은 고정이고, 끝에 닿아도 페이지가 내려가지 않습니다.
### 결정
- **앱 홈을 위젯 격자로 조립한다.** (2026-12-06)
  - 출처: #1065
- **홈 프로젝트 칸을 4 × 3으로 줄인다.** (2026-12-06)
  - 출처: #1066
- **위젯 안에서 내릴 때 머리줄을 고정하고 끝에서 페이지로 넘기지 않는다.** (2026-12-06)
  - 출처: #1070
- **칸보다 긴 위젯 내용은 머리줄 「n개 더 보기」로 편다.** (2026-12-06)
  - 출처: #1071, 사용자 결정 「더 보기로 통일」
- **홈에 「추천 논문」 위젯을 더할 수 있다. 홈에서는 보기만 하고, 넣는 일은 논문 라이브러리 한 곳에 둔다.** (2026-12-14)
  - 까닭: 사용자 피드백(12/13 「추천 논문을 담는 위젯」), 시안 코멘트 「추가 말고 라이브러리에서 보기」 · 「아이콘으로 두자」.
  - 다시 볼 때: 사용자가 홈에서도 바로 넣고 싶다고 할 때.
  - 출처: #1298
- **홈 위젯은 모두 같은 틀과 머리줄을 쓴다. 왼쪽 제목은 넓은 화면을 열고, 오른쪽은 동작이다. 프로젝트 등록은 머리줄 ＋로 옮긴다(12/6 「등록 줄 위까지만 내린다」를 바꿈).** (2026-12-28)
  - 까닭: 위젯마다 틀 · 제목 크기 · 단추 자리가 달랐다.
  - 다시 볼 때: 라이브러리 첫 화면의 위젯도 이 틀로 옮길 때.
  - 출처: 사용자 결정 (12/28, 피드백 「홈 위젯의 디자인 시스템을 통일하자」)

<!-- en -->
- Home is a widget grid. It uses the same part, Edit layout and folding as the project and library homes ([Project home](#/about/project)). Its layout is the one `ui.layouts.home` in the settings file `config.yaml`.
- The default layout keeps the order of the earlier Home: **[Project list](#/about/home/project-list)** 4 × 3 (renamed from Projects on 12/29) above the **Activity calendar** 3 × 4, with **Memos** 1 × 4 to its right.
- Every Home widget uses the same frame and the same header row (12/28).
  - The title is on the left. When a wider screen exists, the title ends with "›" and opens it: Activity calendar and Memos → the Calendar and Memos tabs of the calendar and memos page, To answer → Your turn, Recommended papers → the papers home. The title of a widget without one (Project list, Recent notes) is plain text.
  - Actions are on the right, always in the same order: "Show n more" → week buttons or filter → ＋ → ⋯.
  - In a narrow widget the header of Project list and of the activity calendar takes two rows. No button is cut off.
- What the user can add with "+ Widget":
  - **Memos** 1 × 3 — the list of memos that belong nowhere ([Calendar memos](#/about/home/calendar-memos)).
  - **To answer** 1 × 3 — questions and instructions waiting for the user's answer in the records of every active project. A row opens the place that holds the record (a note, a topic or the Records screen) and shows that record.
  - **Recent notes** 3 × 3 — the notes of every active project, newest edit first. The user chooses a period (Today · This week · This month · All) and an amount (Fit to size · 6 · 12). No screen gathers notes across projects, so the title is plain text (12/8). A row opens that note.
  - **Recommended papers** 2 × 4 — the same widget as Recommended papers on the papers home ([Recommended papers](#/about/reading/paper-recommend)). Home does not add papers: each row has a papers icon instead of "＋ Add", which opens the papers home, where the user adds it (12/14).
- When content is longer than its cell, every Home widget shows only the rows or cards that fit. "Show n more ▾" expands it so only the part under the heading scrolls inside the cell; reaching the end does not scroll the page, and "Collapse ▴" goes back. To answer and Recent notes show only the rows that fit.
  - The header row, and the symbol legend at the bottom of the activity calendar, stay put when expanded.
- The start cards ([Start cards](#/about/home/start-cards)) are not widgets and sit above the grid.
### Purpose
- What belongs on Home differs from person to person, and a fixed Home overflows as projects grow.
### Intent
- Make Home a widget grid like the project and library homes, so the user chooses what they want to see.
### Done when
- The user actually uses the Home widgets in their research.
- The user adds, moves and removes widgets on Home.
- The user expands a widget longer than its cell with "Show n more" and read it to the end.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides a fixed Home is better.
### Keep
- Home widgets use the same part, Edit layout and folding as the project and library homes.
- The default layout keeps the order of the earlier Home.
- When a cell scrolls, its heading row stays put, and reaching the end does not scroll the page.
### Decisions
- **The app's Home is built as a widget grid.** (2026-12-06)
  - Source: #1065
- **The Projects cell on Home shrinks to 4 × 3.** (2026-12-06)
  - Source: #1066
- **When a widget scrolls inside, the heading row stays put and the end does not pass on to the page.** (2026-12-06)
  - Source: #1070
- **Widget content longer than its cell expands with "Show n more" in the heading row.** (2026-12-06)
  - Source: #1071, user decision "use Show more everywhere"
- **Recommended papers can be added to Home. Home only shows them; adding stays in the paper library alone.** (2026-12-14)
  - Why: user feedback (12/13 "a widget with recommended papers") and mockup comments "not Add but see in the library", "make it an icon".
  - Revisit when: the user wants to add papers right from Home.
  - Source: #1298
- **All Home widgets use one frame and one header row: the title on the left opens the wider screen, actions are on the right. Register project moves to ＋ in the header (this replaces the 12/6 decision "scroll only down to above the register row").** (2026-12-28)
  - Why: each widget had its own frame, title size and button places.
  - Revisit when: the widgets of the library homes move to this frame.
  - Source: user decision (12/28, feedback "let's unify the design system of the Home widgets")
