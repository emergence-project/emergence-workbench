---
id: work-and-records
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 기록 목록, en: List of records }
goal:
  ko: 사용자는 한 프로젝트의 메모 · 할 일 · 질문을 자신이 답할 것부터 보고, 문서별로 묶거나 종류와 곳으로 거른다.
  en: The user sees the memos, to-dos and questions of a project starting with what they must answer, and groups them by document or filters them by kind and place.
summary:
  ko: 왼쪽 목차의 「기록」은 하위 줄 둘(작업 · 메모 · 할 일 · 질문)입니다. 메모 화면은 오른쪽 기록 패널과 같은 기록 카드를 문서별로 묶어 보이고, 할 일은 기록 한 곳이 정본입니다.
  en: "Records" in the left sidebar has two sub-lines (Tasks; Memos · to-dos · questions). The memos screen shows the same record cards as the right Records panel, grouped by document. Records are the one source of to-dos.
code:
  - apps/web/src/LogPage.tsx
  - apps/web/src/RecordsPanel.tsx
  - apps/web/src/RecordList.tsx
  - apps/web/src/RecordBoard.tsx
  - apps/web/src/recordsPanelHelpers.ts
  - packages/core/src/record-turn.ts
  - apps/web/src/WorkLog.tsx
  - apps/server/src/comments.ts
  - apps/server/src/commentsRead.ts
  - apps/server/src/routes/comments.ts
  - apps/web/src/api/comments.ts
  - apps/web/src/commentStore.ts
  - apps/server/src/commentFormat.ts
  - apps/web/src/workRecords.ts
  - apps/server/src/routes/journal.ts
  - packages/core/src/journal.ts
mcp: [list_records]
was: [project/work-and-records]
---
<!-- ko -->
- 왼쪽 목차의 「기록」 아래에는 하위 줄 「작업」과 「메모 · 할 일 · 질문」이 있습니다. 「기록」에 들어가면 펼치고, 안에서 다시 누르면 접습니다. 작업 목록은 「완료 조건이 있는 지시」 절에 있습니다.
- 「메모 · 할 일 · 질문」 화면은 이 프로젝트의 기록을 보이고, 오른쪽 기록 패널은 지금 연 것의 기록을 보입니다. 둘은 같은 기록 카드를 씁니다.
- 메모 화면의 「묶기」는 「문서별」(처음)과 「최근 것 먼저」입니다. 문서별은 기록이 달린 곳(프로젝트 · 주제 · 노트 · 원고 · 그 밖)마다 접을 수 있는 머리를 두고, 머리에 기록 수와 내 차례 수를 보입니다. 최근 것 먼저와 오른쪽 패널은 묶음 없는 한 목록입니다.
- 기록의 차례는 어디서나 사용자가 답할 것 → 위에 고정한 것 → 나머지(최근 것이 위) → 접힌 「완료 n」입니다. 문서별 묶음 안도 같습니다.
- 메모 화면에서 사용자가 답할 것은 검토 대기 문서와 에이전트가 물은 질문 · 지시입니다. 검토 대기 문서는 목록 맨 위에 있습니다. 판단할 작업은 작업 목록에 있습니다.
- 「내 차례 n」은 하위 줄마다 따로 셉니다. 「작업」은 내 차례인 작업을, 「메모 · 할 일 · 질문」은 에이전트가 물은 기록과 검토 대기 문서를 셉니다. 「기록」을 접으면 그 줄에 두 수의 합이 보입니다. 사이드바의 기록 · 수정 검토 수를 더하면 레일의 프로젝트 수입니다.
- 남은 할 일은 사용자가 적은 일이라 사용자의 차례에 넣지 않습니다. 에이전트가 물은 질문에 사용자가 답하면 그 기록은 완료입니다.
- 사용자가 쓰고 답을 기다리는 질문은 따로 묶지 않고 카드의 「대기」로만 알립니다.
- 수정 검토는 이 목록에 두지 않습니다. 「수정 검토」에서 엽니다.
- 메모 화면의 「보기」는 모두 · 답이 온 질문 · 에이전트가 일하는 중 · 마감 있는 할 일(마감이 이른 것부터) · 7일 넘게 열린 질문, 종류 하나, 곳 하나에서 고릅니다. 수가 0인 것은 보이지 않습니다. 거른 동안에도 머릿줄의 수는 전체입니다.
- 오른쪽 패널의 필터는 종류(메모 · 할 일 · 질문)마다 수와 함께 거릅니다. 패널에는 지시 종류가 없어 옛 지시 기록이 질문에 듭니다.
- 「보기」에서 곳을 고르면 그곳의 기록만 보이고(검토 문서는 빠짐) 입력란은 그곳에 남깁니다.
- 오른쪽 패널의 「넓게 보기」는 지금 보던 곳이나 고른 종류를 고른 채로 메모 화면을 엽니다.
- 오른쪽 패널의 할 일 카드를 누르면 메모 화면의 할 일 목록에서 그 할 일을 엽니다. 거기서 완료로 넘기거나 「에이전트에게 ›」로 묻습니다. 카드의 「할 일 목록 ›」도 같습니다. 할 일이 붙은 곳은 카드 윗줄의 곳 이름이 엽니다. 여럿 선택 중이거나 고치는 중이면 화면을 옮기지 않습니다. 지식 라이브러리에는 메모 화면이 없어 이 동작이 없습니다.
- 오른쪽 패널의 정렬은 최근 것 먼저 · 오래된 것 먼저 · 마감 순입니다. 마감 순은 할 일을 마감이 이른 것부터, 마감이 없으면 먼저 적은 것부터 놓습니다. 이 차례는 첫 화면 「할 일」 위젯 · STATUS와 같고, 할 일이 아닌 기록은 그 뒤에 최근 것부터 옵니다.
- 프로젝트의 기록을 한 목록으로 모아 볼 때는 카드마다 어느 노트인지 적습니다.
- 「선택」은 여러 기록을 한꺼번에 완료로 넘기고 · 위에 고정하고 · 지웁니다. 답이 달린 기록은 지우지 않고 남깁니다.
- 할 일은 기록 한 곳이 정본입니다. 기록 화면 · 첫 화면 「할 일」 위젯 · 사이드바 수 · 달력 마감 · 에이전트가 읽는 STATUS가 같은 목록을 봅니다. 할 일을 체크하면 작업 일지에 완료로 남습니다.
- 작업 일지(`workbench/log/`)는 끝낸 할 일 · 상태 변화 · 예전 일지의 메모를 담습니다. 파일은 그대로 쌓이고, 프로젝트 화면에는 일지 영역을 두지 않습니다. 홈의 달력 · 프로젝트 정보의 「최근 기록」 · 찾기에서 일지 줄을 누르면 그날의 일지 파일을 읽기 화면으로 엽니다.
- `research.yaml`에 프로젝트 작업 목록이 있으면 앱은 그 목록을 읽기만 합니다.
- 기록 파일과 작업 파일(`workbench/tasks/`)은 그대로입니다. 옛 작업 탭 주소와 옛 작업 일지 주소는 메모 화면을 엽니다.
### 목적
- 메모 · 할 일 · 질문 · 맡긴 일이 화면마다 따로 있으면, 지금 사용자가 무엇에 답해야 하는지 한눈에 보이지 않습니다.
### 의도
- 기록은 어디서 보든 같은 카드이고, 사용자가 답할 것이 늘 먼저 있습니다.
### 종결 조건
- 사용자는 기록 목록을 실제 연구에 쓴다.
- 사용자는 목록 맨 위만 보고 지금 답할 것을 안다.
- 사용자는 메모 화면과 오른쪽 기록 패널에서 같은 카드를 본다.
### 범위 밖
- 수정 검토는 기록 목록에 두지 않습니다.
### 중단 조건
- 사용자가 기록을 종류나 곳으로 나눈 여러 목록이 낫다고 판단할 때.
### 지킬 것
- 메모 화면과 오른쪽 기록 패널은 같은 차례와 같은 카드를 씁니다.
- 하위 줄 둘의 내 차례 수를 더하면 「기록」을 접었을 때의 수입니다. 남은 할 일 · 확인만은 이 수에 넣지 않습니다.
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
- **「기록」을 하위 줄 「작업」과 「메모 · 할 일 · 질문」으로 나누고, 작업 일지 영역을 화면에서 뺀다. 2026-11-29의 「기록 화면도 목록 하나로」(#809)를 이 화면에서 바꿨다.** (2026-12-18)
  - 까닭: 작업은 판정할 주장을 담은 문서라 메모와 한 목록에서 훑기 어렵다.
  - 다시 볼 때: 사용자가 작업과 메모를 오가며 한 목록으로 보고 싶어 할 때.
  - 출처: 명세 108

<!-- en -->
- "Records" in the left sidebar has two sub-lines, "Tasks" and "Memos · to-dos · questions". Entering Records unfolds them, and clicking "Records" again inside folds them. The list of tasks is described in the section "Instructions with a done condition".
- The "Memos · to-dos · questions" screen shows the records of this project. The right Records panel shows the records of what is open now. Both use the same record cards.
- "Group" on the memos screen is "By document" (the default) or "Newest first". By document puts a foldable heading on each place that has records (project · topics · notes · manuscript · other), with the number of records and the number on the user's turn. "Newest first" and the right panel are one list with no groups.
- The order of records is the same everywhere: what the user must answer → pinned → the rest (newest first) → the folded "Done n". It is the same inside each document group.
- On the memos screen, what the user must answer is the documents awaiting review and the questions and instructions that agents asked. Documents awaiting review are at the top of the list. Tasks to decide are in the list of tasks.
- "Your turn n" is counted per sub-line. "Tasks" counts the tasks on the user's turn. "Memos · to-dos · questions" counts the records agents asked the user about and the documents awaiting review. When "Records" is folded, its line shows the sum. Records + Edit review in the sidebar add up to the project's number on the rail.
- To-dos left are the user's own list, so they do not count as the user's turn. When the user answers a question an agent asked, that record is done.
- The user's own questions that wait for an answer are not grouped apart; the card only says "Waiting".
- Edit review is not in this list. Open it from "Edit review".
- "Show" on the memos screen selects all, answered questions, agent working, to-dos with a deadline (earliest first), questions open over 7 days, one kind, or one place. Choices with nothing in them are hidden. The number in the head stays the total while the list is filtered.
- The filter in the right panel selects each kind (memo · to-do · question) with its count. The panel has no Instruction kind, so old instruction records count as Question there.
- When the user selects a place in "Show", only its records show (review documents drop out), and the input saves there.
- "Open wide" in the right panel opens the memos screen with the place the user was on, or the kind the user selected, already selected.
- Pressing a to-do card in the right panel opens that to-do in the to-do list of the memos screen. There the user closes it or asks with "Ask the agent ›". "To-do list ›" on the card does the same. The place name on the top line of the card opens the place the to-do is attached to. While selecting several records or editing, the screen does not change. The knowledge library has no memos screen, so it does not have this action.
- Sort in the right panel is newest first, oldest first or by deadline. By deadline puts to-dos with the earliest deadline first, then to-dos without one in the order written. This order is the same as the To-do widget on the project home and STATUS. Other records follow, newest first.
- When project-wide records are shown as one list, each card names its note.
- "Select" moves several records to done, pins them or deletes them at once. Records with answers are kept, not deleted.
- Records are the one source of to-dos. The Records screen, the To-do widget on the project home, the sidebar count, calendar deadlines and the STATUS that agents read show the same list. When the user checks a to-do off, the work journal logs it as done.
- The work journal (`workbench/log/`) holds finished to-dos, status changes and memos from the old journal. The files keep growing as before, and the project screens have no journal area. A journal line in the home calendar, in "Recent journal" on Project info or in search opens that day's journal file in the reader.
- If `research.yaml` has a project task list, the app only reads it.
- The record files and the task files (`workbench/tasks/`) are unchanged. Old Work tab addresses and the old work journal address open the memos screen.
### Purpose
- When memos, to-dos, questions and delegated work sit on different screens, the user cannot see at a glance what the user must answer now.
### Intent
- Records are the same cards wherever the user sees them, and what the user must answer always comes first.
### Done when
- The user actually uses the list of records in the user's research.
- The user looks only at the top of the list and knows what to answer now.
- The user sees the same cards on the memos screen and in the right Records panel.
### Out of scope
- Edit review is not in the list of records.
### Stop when
- The user decides that several lists split by kind or place are better.
### Keep
- The memos screen and the right Records panel use the same order and the same cards.
- The your-turn numbers of the two sub-lines add up to the number on "Records" when it is folded. To-dos left and Confirm only are not counted.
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
- **Split "Records" into the sub-lines "Tasks" and "Memos · to-dos · questions", and take the work journal area off the screen. This replaces the 2026-11-29 decision "one list on the Records screen too" (#809) on this screen.** (2026-12-18)
  - Why: a task is a document with claims to judge, which is hard to scan in one list with memos.
  - Revisit when: the user keeps switching between tasks and memos and wants one list.
  - Source: spec 108
