---
id: work-and-records
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 기록 목록, en: List of records }
goal:
  ko: 사용자는 한 프로젝트의 기록을 자신이 답할 것부터 한 목록으로 보고, 종류와 곳으로 걸러 본다.
  en: The user sees the records of a project in one list that starts with what they must answer, and filters them by kind and by place.
summary:
  ko: 왼쪽 기록 화면과 오른쪽 기록 패널은 같은 목록 하나입니다. 사용자가 답할 것 → 고정 → 나머지 → 접힌 완료의 차례이고, 할 일은 기록 한 곳이 정본입니다.
  en: The Records screen on the left and the Records panel on the right are the same single list. The order is what the user must answer → pinned → the rest → done, folded. Records are the one source of to-dos.
code:
  - apps/web/src/LogPage.tsx
  - apps/web/src/RecordsPanel.tsx
  - apps/web/src/RecordList.tsx
  - apps/web/src/RecordBoard.tsx
  - apps/web/src/recordsPanelHelpers.ts
  - apps/web/src/WorkLog.tsx
  - apps/server/src/comments.ts
  - apps/server/src/commentsRead.ts
  - apps/server/src/routes/comments.ts
  - apps/web/src/api/comments.ts
  - apps/web/src/commentStore.ts
  - apps/server/src/commentFormat.ts
  - apps/web/src/journalActions.ts
  - apps/web/src/journalTargets.ts
  - apps/server/src/routes/journal.ts
  - packages/core/src/journal.ts
mcp: [list_records]
---
<!-- ko -->
- 왼쪽 기록 화면과 오른쪽 기록 패널은 같은 목록 하나입니다. 왼쪽 화면은 이 프로젝트의 기록(종결 조건이 있는 지시 포함)과 작업 일지를 보이고, 오른쪽 패널은 지금 연 것의 기록을 보입니다.
- 목록의 차례는 사용자가 답할 것 → 위에 고정한 것 → 나머지(최근 것이 위, 정렬로 바꿈) → 접힌 「완료 n」입니다. 목록은 차례로 묶음을 나누지 않습니다.
- 사용자가 답할 것은 위에서부터 검토 대기 문서, 판단할 지시(에이전트가 보낸 결과 · 종결 조건 제안), 에이전트가 물은 질문 · 지시, 옅은 점의 「확인만」(종결 조건을 통과하고 물음이 없는 결과)입니다. 「확인만 모두 승인」은 확인 창 없이 확인만을 한꺼번에 승인합니다.
- 「내 차례 n」은 에이전트가 물은 기록과 판단할 지시를 셉니다. 이 수는 왼쪽 사이드바 「기록」의 주황 수와 같습니다. 검토 대기 문서와 확인만은 맨 위에 보이지만 이 수에 넣지 않습니다. 사이드바의 기록 · 수정 검토 · 흐름 수를 더하면 레일의 프로젝트 수입니다.
- 남은 할 일은 사용자가 적은 일이라 사용자의 차례에 넣지 않습니다. 에이전트가 물은 질문에 사용자가 답하면 그 기록은 완료입니다.
- 진행 · 멈춤인 지시는 나머지에 시간 순으로 섞이고, 해결 · 폐기한 지시는 완료 안에 있습니다. 사용자가 쓰고 답을 기다리는 질문은 따로 묶지 않고 카드의 「대기」로만 알립니다.
- 흐름 결정과 수정 검토는 이 목록에 두지 않습니다. 각각 「흐름」과 「수정 검토」에서 엽니다.
- 필터는 종류(메모 · 할 일 · 질문 · 지시)마다 수와 함께 거르고, 「종결 조건 있음」은 보고서가 있는 지시만 남깁니다. 왼쪽 화면에서는 지시 기록이 지시에 들고, 오른쪽 패널은 지시 종류가 없어 지시 기록이 질문에 듭니다.
- 필터의 「곳」은 기록이 달린 곳(프로젝트 · 주제 · 노트 · 원고 · 그 밖)을 고르고, 괄호 안 수는 끝나지 않은 기록 수입니다. 곳을 고르면 그곳의 기록만 보이고(종결 조건이 있는 지시와 검토 문서는 빠짐) 입력란은 그곳에 남깁니다. 「완료한 것도 보기」는 완료도 보입니다.
- 오른쪽 패널의 「넓게 보기」는 고른 종류와 지금 보던 곳을 고른 채로 왼쪽 기록 화면을 엽니다.
- 정렬은 최근 것 먼저 · 오래된 것 먼저 · 마감 순입니다. 마감 순은 할 일을 마감이 이른 것부터, 마감이 없으면 먼저 적은 것부터 놓습니다. 이 차례는 첫 화면 작업 패널 · STATUS와 같고, 할 일이 아닌 기록은 그 뒤에 최근 것부터 옵니다.
- 프로젝트의 기록을 모아 볼 때도 노트별로 묶지 않고, 카드마다 어느 노트인지 적습니다.
- 「선택」은 여러 기록을 한꺼번에 완료로 넘기고 · 위에 고정하고 · 지웁니다. 답이 달린 기록은 지우지 않고 남깁니다.
- 할 일은 기록 한 곳이 정본입니다. 기록 화면 · 첫 화면 작업 패널 · 사이드바 수 · 달력 마감 · 에이전트가 읽는 STATUS가 같은 목록을 봅니다. 할 일을 체크하면 작업 일지에 완료로 남습니다.
- 작업 일지는 끝낸 할 일 · 상태 변화 · 예전 일지의 메모를 담습니다. 일지에는 브리핑 한 줄(판단 n 기다림 · 지시 n 진행 중 · 이번 주 마감 · 마지막 결과)과 한 주 달력이 있고, 날짜를 누르면 그날을 자세히 봅니다.
- `research.yaml`에 프로젝트 작업 목록이 있으면 앱은 그 목록을 읽기만 합니다.
- 기록 파일과 지시 파일(`workbench/tasks/`)은 그대로이고 화면만 합쳤습니다. 옛 작업 탭 주소도 기록을 열고, 옛 작업 일지 주소는 작업 일지를 펼칩니다.
### 목적
- 메모 · 할 일 · 질문 · 맡긴 일이 화면마다 따로 있으면, 지금 사용자가 무엇에 답해야 하는지 한눈에 보이지 않습니다.
### 의도
- 기록은 어디서 보든 같은 목록 하나이고, 사용자가 답할 것이 늘 맨 위에 있습니다.
### 종결 조건
- 사용자는 기록 목록을 실제 연구에 쓴다.
- 사용자는 목록 맨 위만 보고 지금 답할 것을 안다.
- 사용자는 왼쪽 기록 화면과 오른쪽 기록 패널에서 같은 차례를 본다.
### 범위 밖
- 흐름 결정과 수정 검토는 기록 목록에 두지 않습니다.
### 중단 조건
- 사용자가 기록을 종류나 곳으로 나눈 여러 목록이 낫다고 판단할 때.
### 지킬 것
- 왼쪽 기록 화면과 오른쪽 기록 패널은 같은 차례와 같은 카드를 씁니다.
- 「내 차례 n」은 왼쪽 사이드바 「기록」의 주황 수와 같습니다. 남은 할 일 · 검토 대기 문서 · 확인만은 이 수에 넣지 않습니다.
- 할 일의 정본은 기록 한 곳입니다.
- 답이 달린 기록은 여럿 선택해 지워도 지우지 않습니다.
### 결정
- **할 일은 기록 한 곳을 정본으로 두고, 모든 화면과 STATUS가 같은 목록을 본다.** (2026-10-16)
- **따로 있던 작업 탭을 왼쪽 사이드바 「기록」에 합친다.** (2026-10-21)
- **에이전트가 물은 질문에 사용자가 답한 것도 완료로 본다.** (2026-11-23)
- **사이드바의 기록 · 수정 검토 · 흐름 수를 더하면 레일의 프로젝트 수가 되게 맞춘다.** (2026-11-26)
  - 까닭: 사이드바가 같은 흐름을 두 번 세고, 기록의 내 차례가 할 일까지 셌다.
  - 출처: #715
- **기록 패널을 묶음 없는 목록 하나로 하고 고정 · 필터 · 정렬 · 여럿 선택을 더한다.** (2026-11-28)
  - 출처: #785
- **기록 화면도 오른쪽 기록 패널과 같은 목록 하나로 한다. 2026-10-31의 「기록 종류는 버튼 줄로 둔다」(#356)를 이 화면에서 바꿨다.** (2026-11-29)
  - 출처: #809, 사용자 결정 「기록 화면도 목록 하나로」
- **내 차례는 한 목록이고, 확인만은 확인 창 없이 한꺼번에 승인한다.** (2026-11-30)
  - 출처: #823, 사용자 결정 「내 차례는 한 목록」

<!-- en -->
- The Records screen on the left and the Records panel on the right are the same single list. The left screen shows the records of this project (instructions with completion criteria included) and the work journal. The right panel shows the records of what is open now.
- The order of the list is what the user must answer → pinned → the rest (newest first; the sort changes it) → the folded "Done n". The list does not split into groups by turn.
- What the user must answer is, from the top: documents awaiting review, instructions to decide (results and proposed completion criteria from agents), questions and instructions that agents asked, and "Confirm only" with a light dot (results that passed their completion criteria with nothing asked). "Approve all confirm-only" approves all confirm-only items at once, with no confirmation dialog.
- "Your turn n" counts the records agents asked the user about and the instructions to decide. It equals the orange number next to "Records" in the left sidebar. Documents awaiting review and Confirm only show on top, but this number does not count them. Records + Edit review + Flow in the sidebar add up to the project's number on the rail.
- To-dos left are the user's own list, so they do not count as the user's turn. When the user answers a question an agent asked, that record is done.
- Instructions in progress or blocked mix into the rest by time. Solved or dropped instructions are inside Done. The user's own questions that wait for an answer are not grouped apart; the card only says "Waiting".
- Flow decisions and edit review are not in this list. Open them from "Flow" and "Edit review".
- The filter selects each kind (memo · to-do · question · instruction) with its count. "Has completion criteria" keeps only instructions with a report. On the left screen, instruction records count as Instruction. The right panel has no Instruction kind, so instruction records count as Question there.
- "Place" in the filter selects where records are attached (project · topics · notes · manuscript · other). The number in brackets is the count of open records. When the user selects a place, only its records show (instructions with completion criteria and review documents drop out), and the input saves there. "Show done too" also shows done records.
- "Open wide" in the right panel opens the left Records screen with the kinds the user selected and the place the user was on already selected.
- Sort is newest first, oldest first or by deadline. By deadline puts to-dos with the earliest deadline first, then to-dos without one in the order written. This order is the same as the work panel on the project home and STATUS. Other records follow, newest first.
- Project-wide records are not grouped by note either. Each card names its note.
- "Select" moves several records to done, pins them or deletes them at once. Records with answers are kept, not deleted.
- Records are the one source of to-dos. The Records screen, the work panel on the project home, the sidebar count, calendar deadlines and the STATUS that agents read show the same list. When the user checks a to-do off, the work journal logs it as done.
- The work journal holds finished to-dos, status changes and memos from the old journal. It has a one-line briefing (n awaiting decision · n instructions in progress · due this week · last result) and a week calendar. Click a date to see that day in detail.
- If `research.yaml` has a project task list, the app only reads it.
- The record files and the instruction files (`workbench/tasks/`) are unchanged. Only the screens were merged. Old Work tab addresses open Records, and the old work journal address opens the work journal.
### Purpose
- When memos, to-dos, questions and delegated work sit on different screens, the user cannot see at a glance what the user must answer now.
### Intent
- Records are one list wherever the user sees them, and what the user must answer is always on top.
### Done when
- The user actually uses the list of records in the user's research.
- The user looks only at the top of the list and knows what to answer now.
- The user sees the same order in the left Records screen and the right Records panel.
### Out of scope
- Flow decisions and edit review are not in the list of records.
### Stop when
- The user decides that several lists split by kind or place are better.
### Keep
- The left Records screen and the right Records panel use the same order and the same cards.
- "Your turn n" equals the orange number next to "Records" in the left sidebar. To-dos left, documents awaiting review and Confirm only are not counted.
- Records are the one source of to-dos.
- Records with answers are not deleted, even when the user selects several and deletes.
### Decisions
- **Records are the one source of to-dos, and every screen and STATUS show the same list.** (2026-10-16)
- **Merge the separate Work tab into "Records" in the left sidebar.** (2026-10-21)
- **A question an agent asked counts as done when the user has answered it.** (2026-11-23)
- **Make Records + Edit review + Flow in the sidebar add up to the project's number on the rail.** (2026-11-26)
  - Why: the sidebar counted the same flow twice, and Your turn in Records also counted to-dos.
  - Source: #715
- **Make the Records panel one list with no groups, and add pin, filter, sort and multi-select.** (2026-11-28)
  - Source: #785
- **Make the Records screen the same single list as the right Records panel. This replaces the 2026-10-31 decision "record kinds stay a button row" (#356) on this screen.** (2026-11-29)
  - Source: #809, the user's decision "one list on the Records screen too"
- **Your turn is one list, and Confirm only is approved all at once with no confirmation dialog.** (2026-11-30)
  - Source: #823, the user's decision "your turn is one list"
