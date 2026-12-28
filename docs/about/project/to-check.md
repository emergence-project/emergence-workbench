---
id: to-check
card: feature
tier: core
status: done
definition: layout/project
component: 현황판
title: { ko: 확인할 것과 할 일, en: To check and to-do }
goal:
  ko: 사용자는 현황판에서 지금 자기가 볼 것과 남은 할 일을 따로 보고, 그 자리에서 할 일을 끝낸다.
  en: On the dashboard the user sees what they need to look at now and their open to-dos separately, and finishes a to-do right there.
summary:
  ko: 현황판의 두 위젯입니다. 확인할 것은 검토 · 고침 · 멈춤을 사용자 차례부터 보이고, 할 일은 남은 할 일을 마감이 이른 순으로 보입니다.
  en: Two widgets of the dashboard. To check shows review, edits and blocked, the user's turn first; To-do shows open to-dos, earliest deadline first.
code:
  - apps/web/src/OverviewWidgets.tsx
  - apps/web/src/workRecords.ts
  - apps/web/src/todoItems.ts
  - apps/server/src/todos.ts
  - apps/server/src/linkedTodoWrite.ts
  - apps/server/src/agentCheck.ts
  - packages/core/src/review-status.ts
  - apps/web/src/reviewStatus.ts
---
<!-- ko -->
- 예전 한 「작업」 위젯은 12/6 사용자 결정으로 「확인할 것」과 「할 일」 둘로 나뉘었습니다. 두 위젯 모두 위젯 높이만큼 줄을 보이고, 자리가 모자라 못 보인 줄은 「n개 더 보기」로 위젯 안에서 펴서 내립니다. 보일 것이 없으면 위젯을 접지 않고 빈 글 한 줄(「확인할 것이 없습니다.」 · 「남은 할 일이 없습니다.」)을 둡니다. 제목 옆 옅은 수는 그 위젯의 줄 수입니다.
- 확인할 것은 세 묶음(검토 대기 · 에이전트 고침 · 멈춘 노트)을 사용자 차례부터 묶음 순서로 섞어 보입니다.
  - 줄이 있는 묶음이 둘 이상일 때만 제목 옆에 묶음을 고르는 알약이 생기고(12/28), 하나를 고르면 그 목록만 보입니다. 다른 묶음을 고르면 편 목록은 다시 접힙니다.
  - 주황 수는 사용자 차례인 검토와 고침에만 붙습니다(11/29).
  - 묶음이 섞이면 줄마다 묶음 태그를 붙입니다. 멈춘 노트는 주황 점이 같은 말이라 태그를 붙이지 않습니다.
  - 제목을 누르면 묶음이 하나면 그 묶음의 화면(검토 · 멈춤은 기록, 고침은 수정 검토), 섞여 있으면 기록을 엽니다.
- 할 일은 남은 할 일만 마감이 이른 순으로 보입니다. 제목을 누르면 기록 화면을 할 일 종류로 걸러 엽니다.
- 할 일 줄의 완료 칸을 누르면 그 할 일이 바로 완료가 됩니다. 확인은 묻지 않고, 기록의 완료에서 다시 열 수 있습니다. 완료하지 못하면 알림으로 까닭을 알립니다. 줄의 나머지를 누르면 기록의 할 일에서 그 항목을 보입니다. 할 일을 적는 일은 기록에서 합니다.
- 멈춘 노트 줄에는 「다시 열기」가 있습니다.
- 확인할 것은 예전 작업 위젯의 배치 id `work`를 이어 받아, 나누기 전에 저장한 배치에서도 제자리와 저장한 높이에 있습니다. 할 일(`todo`)은 그 배치에 없어도 기본 자리에 저절로 더해집니다(12/8). 배치를 저장할 때 그 버전이 알던 위젯 목록을 함께 남기고, 목록에 없던 새 위젯만 더합니다. 사용자가 뺀 위젯은 목록에 있어 계속 숨습니다.
### 목적
- 현황판에서 지금 사용자가 판단할 것과, 사용자가 스스로 할 일이 한 위젯에 섞여 구별이 어려웠습니다.
### 의도
- 사용자가 볼 것(확인할 것)과 사용자가 할 것(할 일)을 두 위젯으로 나누고, 사용자 차례인 것을 먼저 놓습니다.
### 종결 조건
- 사용자는 확인할 것과 할 일 위젯을 실제 연구에 쓴다.
- 사용자는 현황판에서 할 일을 한 번에 완료한다.
- 사용자는 나누기 전에 저장한 배치에서도 확인할 것을 제자리에서 본다.
### 범위 밖
- 할 일을 적는 일은 기록에서 합니다. 현황판에서는 적지 않습니다.
### 중단 조건
- 사용자가 두 위젯을 다시 하나로 보는 편이 낫다고 판단할 때.
### 지킬 것
- 확인할 것은 배치 id `work`를 이어 받습니다. 바꾸면 저장한 배치에서 위젯이 사라집니다.
- 주황 수는 사용자 차례에만 씁니다.
- 할 일 완료는 확인을 묻지 않는 대신 기록에서 다시 열 수 있어야 합니다.
### 결정
- **고를 묶음이 넷이면 고르기 상자를 쓰고 사용자 차례의 합을 주황 하나로 보인다.** (2026-11-29)
- **작업 위젯을 확인할 것과 할 일로 나눈다.** (2026-12-06)
  - 출처: #1066, 사용자 결정
- **못 보인 줄은 「n개 더 보기」로 위젯 안에서 편다. 그 전에는 마지막 줄 아래 「+3」이 그 묶음의 화면을 열었다.** (2026-12-06)
  - 출처: #1071, 사용자 결정 「더 보기로 통일」
- **나누기 전에 저장한 배치에도 할 일을 저절로 더한다(피드백 「할 일 위젯」 진행, 사용자 결정). 그 전에는 「+ 위젯」으로만 더했다.** (2026-12-08)
- **묶음은 수와 관계없이 제목 옆 알약 하나로 고르고, 사용자 차례의 합은 주황 하나로 보인다(11/29 고르기 상자를 바꿈).** (2026-12-28)
  - 까닭: 홈 위젯의 머리줄과 같게 한다([현황판](#/about/project)).
  - 다시 볼 때: 사용자가 묶음마다의 수를 누르지 않고 보고 싶다고 할 때.
  - 출처: 사용자 결정 「프로젝트의 홈 페이지 디자인도 통일하자」에서 에이전트가 정함

<!-- en -->
- The former single "Work" widget was split into "To check" and "To-do" by the user's decision of 12/6. Both show as many rows as their height allows, and rows that do not fit open inside the widget with "Show n more". With nothing to show, a widget does not collapse but keeps one empty line ("Nothing to check." · "No to-dos left."). The faint number next to the title is the widget's row count.
- To check mixes three groups (waiting for review · agent edits · blocked notes), the user's turn first, in group order.
  - Only when two or more groups have rows does a chip for picking a group appear next to the title (12/28); pick one to see only that list. Picking another group folds the opened list again.
  - Orange counts go only on review and edits, which are the user's turn (11/29).
  - When groups are mixed, each row carries its group as a tag. Blocked notes carry no tag, because the orange dot already says it.
  - The title opens that group's screen when there is one group (Records for review and blocked, Edit review for edits), and Records when they are mixed.
- To-do shows only open to-dos, earliest deadline first. The title opens Records filtered to to-dos.
- Click the done box of a to-do row and the to-do is done at once. There is no confirmation; the user can reopen it under Done in Records. If it fails, a notice says why. Click the rest of the row to see that item in the to-dos of Records. The user writes to-dos in Records.
- A blocked note row has "Reopen".
- To check keeps the old Work widget's layout id `work`, so a layout saved before the split keeps it in place and at its saved height. To-do (`todo`) is added at its default place even when such a layout lacks it (12/8). Saving a layout also keeps the list of widgets that version knew, and only widgets missing from that list are added. A widget the user removed is on the list, so it stays hidden.
### Purpose
- On the dashboard, what the user needs to judge now and what the user does themselves were mixed in one widget and hard to tell apart.
### Intent
- Split what the user looks at (To check) and what the user does (To-do) into two widgets, and put what is the user's turn first.
### Done when
- The user actually uses the To check and To-do widgets in the user's research.
- The user finishes a to-do on the dashboard in one step.
- The user sees To check in place in a layout saved before the split.
### Out of scope
- The user writes to-dos in Records. The dashboard does not write them.
### Stop when
- The user decides it is better to see the two widgets as one again.
### Keep
- To check keeps the layout id `work`. If it changes, the widget disappears from saved layouts.
- Orange counts are only for the user's turn.
- Finishing a to-do asks no confirmation, so it must stay possible to reopen it in Records.
### Decisions
- **With four groups to pick from, use a select and show the user's-turn total as one orange count.** (2026-11-29)
- **Split the Work widget into To check and To-do.** (2026-12-06)
  - Source: #1066, the user's decision
- **Rows that do not fit open inside the widget with "Show n more". Before, "+3" under the last row opened that group's screen.** (2026-12-06)
  - Source: #1071, the user's decision "use Show more everywhere"
- **Add To-do on its own to layouts saved before the split as well (feedback "To-do widget" proceed, the user's decision). Before, only "+ Widget" added it.** (2026-12-08)
- **However many groups there are, one chip next to the title picks a group, and the user's-turn total is one orange count (this replaces the select of 11/29).** (2026-12-28)
  - Why: it matches the header row of the Home widgets ([Dashboard](#/about/project)).
  - Revisit when: the user wants to see each group's count without a click.
  - Source: chosen by the agent under the user's decision "let's unify the design of the project home page too"
