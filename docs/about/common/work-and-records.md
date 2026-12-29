---
id: work-and-records
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 기록 목록, en: List of records }
goal:
  ko: 사용자는 한 프로젝트의 메모 · 할 일 · 질문을 한눈에 보고, 내 차례나 종류나 노트 하나로 좁혀 본다.
  en: The user sees the memos, to-dos and questions of a project at a glance, and narrows them to their turn, to one kind or to one note.
summary:
  ko: 왼쪽 목차의 「작업」과 「기록」은 따로 된 줄입니다. 기록 화면은 질문 · 할 일 · 메모를 카드 격자 하나로 보이고, 오른쪽 기록 패널과 같은 작은 카드를 씁니다. 할 일은 기록 한 곳이 정본입니다.
  en: "Tasks" and "Records" are separate rows in the left sidebar. The Records screen shows questions, to-dos and memos in one grid of cards and uses the same small cards as the right Records panel. Records are the one source of to-dos.
code:
  - apps/web/src/LogPage.tsx
  - apps/web/src/RecordsPanel.tsx
  - apps/web/src/RecordList.tsx
  - apps/web/src/RecordBoard.tsx
  - apps/web/src/RecordColumns.tsx
  - apps/web/src/RecordHead.tsx
  - apps/web/src/RecordPlacePick.tsx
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
mcp: [record_list]
was: [project/work-and-records]
---
<!-- ko -->
- 왼쪽 목차에서 「작업」과 「기록」은 따로 된 줄이고, 「작업」이 바로 위에 있습니다. 「기록」을 누르면 질문 · 할 일 · 메모가 바로 열립니다(12/28). 작업 목록은 「완료 조건이 있는 지시」 절에 있습니다.
- 기록 화면은 이 프로젝트의 기록을 보이고, 오른쪽 기록 패널은 지금 연 것의 기록을 보입니다. 둘은 같은 기록 카드를 씁니다.
- 기록 화면은 질문 · 할 일 · 메모를 한데 모은 카드 격자 하나입니다. 화면 폭에 맞춰 카드를 옆으로 놓고, 펼친 카드는 한 줄을 다 씁니다. 폰처럼 좁은 화면에서는 한 줄로 놓습니다. 종류는 카드의 아이콘으로 알아봅니다. 스물네 개까지 보이고 나머지는 「나머지 n개」로 폅니다(12/28).
- 새 기록은 화면 아래 입력란에서 종류를 골라 적습니다.
- 머릿줄 맨 왼쪽에서 노트 하나를 고르면 그 노트의 기록만 보입니다. 목록에는 기록이 있는 노트만 있고, 내 차례가 있는 노트가 위입니다. 노트를 정하지 않고 남긴 기록은 「노트 없음」입니다. 노트를 고른 동안 새 기록도 그 노트에 남습니다.
- 두 곳의 카드는 평소에 작은 카드이고, 누르면 그 자리에서 펼쳐집니다. 줄을 바꿔 쓴 기록은 첫 줄이 제목처럼 굵고 나머지는 접힙니다(12/26). 펼친 카드의 첫 줄은 본문처럼 수식 · 링크 · 굵은 글씨를 그립니다(12/27). 작은 카드에서 글 속의 링크는 이름만 보이고, 펼친 카드에서 누릅니다(12/27). 노트 이름은 카드 아랫줄의 링크 칩이고, 문서 안의 자리는 「12줄」 같은 링크입니다.
- 기록의 차례는 기록 화면에서도 오른쪽 패널에서도 사용자가 답할 것 → 위에 고정한 것 → 나머지 → 접힌 「완료 n」입니다.
- 기록 화면에서 사용자가 답할 것은 검토 대기 문서와 에이전트가 물은 질문 · 지시입니다. 검토 대기 문서는 목록 맨 위에 있습니다. 판단할 작업은 작업 목록에 있습니다.
- 프로젝트의 오른쪽 기록 패널은 기록만 세고 보입니다. 판단할 작업과 검토 대기 문서는 카드 위의 한 줄 「기록 밖의 내 차례」에 수로 있고, 누르면 내 차례만 고른 작업 목록이나 기록 화면을 엽니다(12/27).
- 「내 차례 n」은 줄마다 따로 세고, 한 항목을 두 줄에서 세지 않습니다. 「작업」은 내 차례인 작업을, 「기록」은 에이전트가 물은 기록과 검토 대기 문서를 셉니다. 사이드바의 작업 · 기록 · 수정 검토 수를 더하면 레일의 프로젝트 수입니다.
- 남은 할 일은 사용자가 적은 일이라 사용자의 차례에 넣지 않습니다. 에이전트가 물은 질문에 사용자가 답하면 그 기록은 완료입니다.
- 사용자가 쓰고 답을 기다리는 질문은 따로 묶지 않고 카드의 「대기」로만 알립니다.
- 수정 검토는 이 목록에 두지 않습니다. 「수정 검토」에서 엽니다.
- 기록 화면의 머릿줄에는 「모두」와 「내 차례」가 수와 함께 있습니다. 필터에는 종류(질문 · 할 일 · 메모)와 답이 온 질문 · 에이전트가 일하는 중 · 마감 있는 할 일 · 7일 넘게 열린 질문이 있습니다. 할 일이나 마감 있는 할 일만 고르면 마감이 이른 것부터 놓습니다. 수가 0인 것은 보이지 않습니다. 할 일 카드 안에서 물은 질문에 에이전트가 답하는 동안에는 그 할 일이 「에이전트가 일하는 중」에 나옵니다(12/28).
- 오른쪽 패널의 수와 필터 · 정렬 · 선택은 패널 제목 「기록」과 같은 줄에 있습니다(12/28).
- 오른쪽 패널의 필터는 종류(메모 · 할 일 · 질문)마다 수와 함께 거릅니다. 패널에는 지시 종류가 없어 옛 지시 기록이 질문에 듭니다.
- 오른쪽 패널의 「넓게 보기」는 지금 보던 곳이나 고른 종류를 고른 채로 기록 화면을 엽니다.
- 오른쪽 패널의 할 일을 기록 화면에서 보려면 펼친 카드의 ⋯ 「할 일 목록에서 보기」를 누릅니다. 지식 라이브러리에는 기록 화면이 없어 이 동작이 없습니다.
- 오른쪽 패널의 정렬은 최근 것 먼저 · 오래된 것 먼저 · 마감 순입니다. 마감 순은 할 일을 마감이 이른 것부터, 마감이 없으면 먼저 적은 것부터 놓습니다. 이 차례는 첫 화면 「할 일」 위젯 · STATUS와 같고, 할 일이 아닌 기록은 그 뒤에 최근 것부터 옵니다.
- 프로젝트의 기록을 한 목록으로 모아 볼 때는 카드마다 어느 노트인지 적습니다.
- 「선택」은 여러 기록을 한꺼번에 완료로 넘기고 · 위에 고정하고 · 지웁니다. 답이 달린 기록이 있으면 함께 지워지는 답의 수를 묻는 창에 보입니다.
- 할 일은 기록 한 곳이 정본입니다. 기록 화면 · 첫 화면 「할 일」 위젯 · 사이드바 수 · 달력 마감 · 에이전트가 읽는 STATUS가 같은 목록을 봅니다. 할 일을 체크하면 작업 일지에 완료로 남습니다.
- 작업 일지(`workbench/log/`)는 끝낸 할 일 · 상태 변화 · 예전 일지의 메모를 담습니다. 파일은 그대로 쌓이고, 프로젝트 화면에는 일지 영역을 두지 않습니다. 홈의 달력 · 프로젝트 정보의 「최근 기록」 · 찾기에서 일지 줄을 누르면 그날의 일지 파일을 읽기 화면으로 엽니다.
- `research.yaml`에 프로젝트 작업 목록이 있으면 앱은 그 목록을 읽기만 합니다.
- 기록 파일과 작업 파일(`workbench/tasks/`)은 그대로입니다. 옛 작업 탭 주소와 옛 작업 일지 주소는 기록 화면을 엽니다.
### 목적
- 메모 · 할 일 · 질문 · 맡긴 일이 화면마다 따로 있으면, 지금 사용자가 무엇에 답해야 하는지 한눈에 보이지 않습니다.
### 의도
- 기록은 어디서 보든 같은 카드이고, 사용자가 답할 것이 늘 먼저 있습니다.
### 종결 조건
- 사용자는 기록 목록을 실제 연구에 쓴다.
- 사용자는 목록 맨 위만 보고 지금 답할 것을 안다.
- 사용자는 기록 화면과 오른쪽 기록 패널에서 같은 카드를 본다.
### 범위 밖
- 수정 검토는 기록 목록에 두지 않습니다.
### 중단 조건
- 사용자가 종류를 섞은 목록에서 답할 것을 찾기 어렵다고 판단할 때.
### 지킬 것
- 기록 화면과 오른쪽 기록 패널은 같은 차례와 같은 카드를 씁니다.
- 「작업」과 「기록」의 내 차례 수에는 같은 항목이 없습니다. 남은 할 일 · 확인만은 이 수에 넣지 않습니다.
- 할 일의 정본은 기록 한 곳입니다.
- 답이 달린 기록은 답도 함께 지워진다는 것을 사용자가 확인한 뒤에만 지웁니다. 확인하는 사이 새 답이 붙으면 지우지 않습니다.
### 결정
- **할 일은 기록 한 곳을 정본으로 두고, 모든 화면과 STATUS가 같은 목록을 본다.** (2026-10-16)
- **따로 있던 작업 탭을 왼쪽 사이드바 「기록」에 합친다.** (2026-10-21)
- **에이전트가 물은 질문에 사용자가 답한 것도 완료로 본다.** (2026-11-23)
  - 바꾼 것: 그 답을 받은 대화가 답 없이 끝났으면 완료가 아니라 사용자의 차례다(12/28).
- **사이드바의 기록 · 수정 검토 · 흐름 수를 더하면 레일의 프로젝트 수가 되게 맞춘다.** (2026-11-26)
  - 까닭: 사이드바가 같은 흐름을 두 번 세고, 기록의 내 차례가 할 일까지 셌다.
  - 출처: #715
- **내 차례는 한 목록이고, 확인만은 확인 창 없이 한꺼번에 승인한다.** (2026-11-30)
  - 출처: #823, 사용자 결정 「내 차례는 한 목록」
- **작업과 메모 · 할 일 · 질문을 다른 화면에 두고, 작업 일지 영역을 화면에서 뺀다. 2026-11-29의 「기록 화면도 목록 하나로」(#809)를 이 화면에서 바꿨다.** (2026-12-18)
  - 까닭: 작업은 판정할 주장을 담은 문서라 메모와 한 목록에서 훑기 어렵다. 하위 줄로 두면 기록을 열 때마다 한 번 더 눌러야 하고, 작업이 기록의 한 종류로 보였다.
  - 다시 볼 때: 사용자가 작업과 메모를 오가며 한 목록으로 보고 싶어 할 때.
  - 출처: 명세 108, 12/28 사용자 결정 「작업을 위에 두자」
  - 바꾼 것: 「기록」의 하위 줄이던 「작업」을 「기록」 바로 위의 독립된 줄로 꺼내고, 「기록」의 접기와 두 수의 합을 없앴다(12/28).
- **기록 화면은 종류를 나누지 않은 카드 격자 하나로 두고, 노트 하나를 골라 보게 한다. 문서별로 묶던 목록을 바꿨다.** (2026-12-26)
  - 까닭: 종류마다 기록의 수가 달라 넓은 화면에서 세 칸과 한 줄 목록에 빈 곳이 많았다. 할 일의 마감과 질문의 답 기다림은 서로 달라 종류 자체는 남긴다.
  - 다시 볼 때: 사용자가 섞인 카드에서 한 종류를 자주 골라 볼 때.
  - 출처: 12/28 사용자 결정(시안 「카드를 옆으로 나란히」)
  - 바꾼 것: 12/26에 나눈 질문 · 할 일 · 메모 세 칸을 카드 격자 하나로 합쳤다. 종류는 카드의 아이콘과 필터에 남는다(12/28).
- **답이 달린 기록도 한 번 확인한 뒤 지울 수 있게 한다. 답이 달리면 지우지 못하던 것을 바꿨다.** (2026-12-26)
  - 까닭: 에이전트가 답한 기록은 필요 없어져도 정리할 길이 없었다. 답을 모르고 잃지 않도록 함께 지워지는 답의 수를 묻는 창에 보인다.
  - 다시 볼 때: 사용자가 지운 답을 되찾고 싶어 할 때.
  - 출처: 12/26 사용자 결정
- **오른쪽 기록 패널에는 기록 카드만 두고, 판단할 작업과 검토할 문서는 카드 위의 링크 한 줄로 줄인다. 「확인만 모두 승인」은 현황으로 옮긴다.** (2026-12-27)
  - 까닭: 작업과 문서의 제목이 쌓여 기록 카드를 밀어냈고, 이름이 「기록」인데 기록이 아닌 것이 먼저 보였다.
  - 다시 볼 때: 사용자가 이 패널에서 작업과 문서의 제목을 바로 보고 싶어 할 때.
  - 출처: 12/27 사용자 결정
- **오른쪽 기록 패널은 묶음 없는 목록 하나로 두고(2026-11-28, #785), 수와 필터 · 정렬 · 선택을 제목 줄로 올린다. 제목 아래에 따로 두던 줄을 바꿨다.** (2026-12-28)
  - 까닭: 정보 · 수정 검토 패널은 단추가 제목 줄에 있는데 기록 패널만 줄이 하나 더 있어 머리줄이 맞지 않았다.
  - 다시 볼 때: 패널을 좁게 쓸 때 수가 자주 잘릴 때.
  - 출처: 12/28 사용자 결정

<!-- en -->
- "Tasks" and "Records" are separate rows in the left sidebar, with "Tasks" right above. Clicking "Records" opens the questions, to-dos and memos directly (12/28). The list of tasks is described in the section "Instructions with a done condition".
- The Records screen shows the records of this project. The right Records panel shows the records of what is open now. Both use the same record cards.
- The Records screen is one grid of cards with questions, to-dos and memos together. Cards sit side by side to fit the width, and an opened card takes a full row. On a narrow screen such as a phone, the cards are in one column. The icon on a card shows its kind. The grid shows up to 24 cards, and "n more" unfolds the rest (12/28).
- The user writes a new record in the input at the bottom and selects its kind there.
- Select one note at the far left of the head, and the screen shows only that note's records. The list has only the notes that have records, with notes on the user's turn first. Records left without a note are under "No note". While a note is selected, new records go to that note too.
- In both places a record is a small card, and pressing it opens it in place. A record with more than one line shows its first line in bold like a title and folds the rest (12/26). In the opened card, the first line shows math, links and bold text the same way as the body (12/27). A small card shows only the name of a link in the text; press the link in the opened card (12/27). The note is a link chip on the bottom row, and a spot inside a document is a link such as "line 12".
- The order of records is the same on the Records screen and in the right panel: what the user must answer → pinned → the rest → the folded "Done n".
- On the Records screen, what the user must answer is the documents awaiting review and the questions and instructions that agents asked. Documents awaiting review are at the top of the list. Tasks to decide are in the list of tasks.
- The right Records panel of a project counts and shows only records. Tasks to decide and documents awaiting review are counts on one line above the cards, "Your turn elsewhere". Clicking a count opens the list of tasks with only the user's turn selected, or the Records screen (12/27).
- "Your turn n" is counted per row, and no item counts on two rows. "Tasks" counts the tasks on the user's turn. "Records" counts the records agents asked the user about and the documents awaiting review. Tasks + Records + Edit review in the sidebar add up to the project's number on the rail.
- To-dos left are the user's own list, so they do not count as the user's turn. When the user answers a question an agent asked, that record is done.
- The user's own questions that wait for an answer are not grouped apart; the card only says "Waiting".
- Edit review is not in this list. Open it from "Edit review".
- The head of the Records screen has "All" and "Your turn" with their counts. The filter has the kinds (questions, to-dos, memos), answered questions, agent working, to-dos with a deadline and questions open over 7 days. With only to-dos or to-dos with a deadline selected, the earliest deadline comes first. Choices with nothing in them are hidden.
- In the right panel, the counts and the filter, sort and select buttons are on the same line as the panel title "Records" (12/28).
- The filter in the right panel selects each kind (memo · to-do · question) with its count. The panel has no Instruction kind, so old instruction records count as Question there.
- "Open wide" in the right panel opens the Records screen with the place the user was on, or the kind the user selected, already selected.
- To see a to-do of the right panel on the Records screen, open the card and choose ⋯ "See in the to-do list". The knowledge library has no Records screen, so it does not have this action.
- Sort in the right panel is newest first, oldest first or by deadline. By deadline puts to-dos with the earliest deadline first, then to-dos without one in the order written. This order is the same as the To-do widget on the project home and STATUS. Other records follow, newest first.
- When project-wide records are shown as one list, each card names its note.
- "Select" moves several records to done, pins them or deletes them at once. If some have answers, the confirmation shows how many answers go with them.
- Records are the one source of to-dos. The Records screen, the To-do widget on the project home, the sidebar count, calendar deadlines and the STATUS that agents read show the same list. When the user checks a to-do off, the work journal logs it as done.
- The work journal (`workbench/log/`) holds finished to-dos, status changes and memos from the old journal. The files keep growing as before, and the project screens have no journal area. A journal line in the home calendar, in "Recent journal" on Project info or in search opens that day's journal file in the reader.
- If `research.yaml` has a project task list, the app only reads it.
- The record files and the task files (`workbench/tasks/`) are unchanged. Old Work tab addresses and the old work journal address open the Records screen.
### Purpose
- When memos, to-dos, questions and delegated work sit on different screens, the user cannot see at a glance what the user must answer now.
### Intent
- Records are the same cards wherever the user sees them, and what the user must answer always comes first.
### Done when
- The user actually uses the list of records in the user's research.
- The user looks only at the top of the list and knows what to answer now.
- The user sees the same cards on the Records screen and in the right Records panel.
### Out of scope
- Edit review is not in the list of records.
### Stop when
- The user decides that what to answer is hard to find in a list that mixes the kinds.
### Keep
- The Records screen and the right Records panel use the same order and the same cards.
- The your-turn numbers of "Tasks" and "Records" never count the same item. To-dos left and Confirm only are not counted.
- Records are the one source of to-dos.
- A record with answers is deleted only after the user confirms that its answers go too. If a new answer arrives while the app asks, nothing is deleted.
### Decisions
- **Records are the one source of to-dos, and every screen and STATUS show the same list.** (2026-10-16)
- **Merge the separate Work tab into "Records" in the left sidebar.** (2026-10-21)
- **A question an agent asked counts as done when the user has answered it.** (2026-11-23)
  - Replaces: if the conversation that got the answer ended without a reply, the question is not done but the user's turn (12/28).
- **Make Records + Edit review + Flow in the sidebar add up to the project's number on the rail.** (2026-11-26)
  - Why: the sidebar counted the same flow twice, and Your turn in Records also counted to-dos.
  - Source: #715
- **Your turn is one list, and Confirm only is approved all at once with no confirmation dialog.** (2026-11-30)
  - Source: #823, the user's decision "your turn is one list"
- **Keep tasks and memos · to-dos · questions on different screens, and take the work journal area off the screen. This replaces the 2026-11-29 decision "one list on the Records screen too" (#809) on this screen.** (2026-12-18)
  - Why: a task is a document with claims to judge, which is hard to scan in one list with memos. As a sub-line it made the user click once more to open the records, and a task looked like a kind of record.
  - Revisit when: the user keeps switching between tasks and memos and wants one list.
  - Source: spec 108, 12/28 user decision "put Tasks above"
  - Replaces: "Tasks", a sub-line of "Records" until now, is its own row right above "Records". The folding of "Records" and the sum of the two numbers are gone (12/28).
- **The Records screen is one grid of cards, not split by kind, and the user can select one note. This replaces the list grouped by document.** (2026-12-26)
  - Why: the kinds have different numbers of records, so the three columns and the one-line list left much blank space on a wide screen. The deadline of a to-do and the wait of a question differ, so the kinds themselves stay.
  - Revisit when: the user often filters the mixed cards to one kind.
  - Source: 12/28 user decision (mockup "cards side by side")
  - Replaces: the three columns of 12/26 (questions, to-dos, memos) became one grid of cards. The kind stays on the card's icon and in the filter (12/28).
- **The user can delete a record with answers after one confirmation. Before, a record with answers could not be deleted.** (2026-12-26)
  - Why: there was no way to clear records that an agent had answered. The confirmation shows how many answers go with them, so no answer is lost unnoticed.
  - Revisit when: the user wants a deleted answer back.
  - Source: 12/26 user decision
- **The right Records panel has only record cards, and tasks to decide and documents to review become one line of links above the cards. "Approve all confirm-only" moves to Status.** (2026-12-27)
  - Why: the titles of tasks and documents piled up and pushed the record cards down, so a panel named "Records" showed other things first.
  - Revisit when: the user wants to see the titles of tasks and documents right in this panel.
  - Source: 12/27 user decision
- **The right Records panel stays one list with no groups (2026-11-28, #785), and its counts and filter, sort and select buttons move up to the title line. This replaces the separate line under the title.** (2026-12-28)
  - Why: the Info and Edit review panels have their buttons on the title line, and only the Records panel had one more line, so the heads did not line up.
  - Revisit when: the counts are often cut off in a narrow panel.
  - Source: 12/28 user decision
