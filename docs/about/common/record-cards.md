---
id: record-cards
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 기록 카드와 답, en: Record cards and answers }
goal:
  ko: 사용자는 기록 카드 하나에서 무엇이고 누가 썼고 지금 무엇을 할지 보고, 답을 그 기록 아래에서 주고받는다.
  en: On one record card the user sees what it is, who wrote it and what to do now, and exchanges answers under that record.
summary:
  ko: 기록 카드는 줄마다 뜻이 하나이고, 겉에는 사용자의 차례를 끝내는 행동만 둡니다. 답은 평소에 말풍선과 수로 접혀 있고, 카드를 펼치면 카드 아래에 달립니다. 사용자가 쓴 기록에 답이 오면 닫기 전까지 주황 점이 남습니다.
  en: Each row of a record card has one meaning, and only the actions that end the user's turn are on the card. Answers stay folded as a speech bubble with a count and hang under the card when it is open. When an answer comes to a record the user wrote, an orange dot stays until the user closes it.
code:
  - apps/web/src/RecordThread.tsx
  - apps/web/src/RecordMenus.tsx
  - apps/web/src/recordFold.ts
  - apps/web/src/recordPaint.ts
  - apps/web/src/parts/Card.tsx
  - apps/web/src/parts/NameTag.tsx
was: [project/record-cards]
---
<!-- ko -->
- 기록 카드는 줄마다 뜻이 하나입니다. 상단줄은 무엇이고 지금 무엇을 할 수 있는지, 본문줄은 무슨 내용인지, 하단줄은 쓴 이 · 시각 · 딸린 것입니다. 오른쪽 기록 패널과 왼쪽 기록 화면이 같은 카드를 씁니다.
- 카드 겉에는 하면 사용자의 차례가 끝나는 행동만 둡니다. 질문 · 지시는 「답하기」와 끝내기, 할 일은 끝내기이고, 메모는 처리할 것이 없습니다. 에이전트가 남긴 메모에는 「답하기」가 있고, 물은 것에 답이 오면 끝내기도 있습니다(12/28). 그 밖의 행동은 ⋯ 안에 있습니다.
- 에이전트가 한 질문도 이름은 「질문」 하나입니다. 누가 물었는지는 쓴 이 · 주황 점 · 본문(가리킨 부분 인용이 앞)으로 갈립니다.
- 하단줄의 쓴 이는 이렇습니다. 에이전트는 로고와 이름이고, 사용자가 쓴 질문 · 지시는 「나」이고, 메모 · 할 일은 쓴 이를 적지 않습니다. 앱이 저절로 남긴 것은 「앱」이고, 앱이나 MCP를 거치지 않고 파일에 직접 쓴 기록은 빨간 「작성자 없음」입니다.
- 시각은 오늘 쓴 것이면 시각, 그 전이면 날짜입니다. 상태 글은 「에이전트 대기」와 「답함」입니다. 작은 카드에는 에이전트가 물은 것이면 「내 차례」, 사용자가 물은 것에 답이 왔으면 「답이 왔습니다」가 주황으로 보입니다(12/27).
- 답은 평소에 접혀 있고, 작은 카드에는 말풍선과 답의 수만 보입니다. 말풍선에 마우스를 올리면 마지막 답의 결론이 보입니다. 카드를 펼치면 답이 카드 상자 아래에 「ㄴ」자 선으로 달리고, 답마다 말풍선 하나입니다. 앱이 에이전트의 답에 덧붙인 줄(예: 노트를 고치지 않은 까닭)은 그 답의 말풍선 안 맨 아래에 있습니다(12/28). 댓글이 넷 이상이면 마지막 둘만 보이고 나머지는 「이전 댓글 n개 더 보기」로 펼칩니다(12/28).
- 작은 카드 · 한 줄 기록 · 지우기 전에 묻는 창의 답 수는 사람과 에이전트가 쓴 답만 셉니다. 「작업으로 전환했습니다」처럼 앱이 남긴 줄은 세지 않습니다(12/28).
- 닫기 전까지 점: 사용자가 쓴 기록이나 사용자가 글을 단 에이전트의 메모에 에이전트의 답이 달리고 그 뒤로 사용자가 답하지도 닫지도 않았으면 그 답 줄 앞에 주황 점이 붙습니다. 읽음을 따로 적지 않아 펼쳐 보기만 해서는 사라지지 않고, 답하거나 끝내면 사라집니다.
- 이 기록은 사용자의 차례로 셉니다. 목록 맨 위 「사용자가 답할 것」으로 올라가고(할 일에 딸린 사용자의 질문은 오른쪽 기록 패널에서는 그 할 일 아래에서 빠져 위로 올라가고, 넓은 기록 화면에서는 할 일 카드 안에 그대로 있음), 「내 차례 n」 · 레일과 사이드바 기록의 주황 수 · 알림 종의 「답할 것」 · 프로젝트 정보의 내 차례 · 폰의 차례에 듭니다. 노트 본문의 그 자리도 주황으로 칠해집니다.
- 에이전트가 물은 질문은 상단줄의 차례 점만 씁니다. 에이전트가 노트를 쓰다가 확인을 부탁하면 질문(MCP `record_add`)이 남고, 이것은 사용자의 차례라 기록 줄과 노트 본문의 그 자리가 주황입니다. 「답하기」로 답하면 답함이 됩니다.
- 고른 글이 붙은 진행 중 기록은 노트 본문에 하이라이트로 늘 칠해지고, 완료하면 칠이 사라집니다. 기록을 고르면 그 칠에 테두리가 둘러집니다.
- 기록이 달린 곳의 이름(이 프로젝트 · 노트 · 주제)을 누르면 그 화면으로 갑니다.
- 펼친 질문 · 할 일과 에이전트가 남긴 메모의 맨 아래에는 입력란이 늘 있고, 답처럼 「ㄴ」자 선으로 달립니다. 답이 길어 끝이 보이지 않는 동안에는 입력란이 목록 아래쪽에 붙어 보입니다(12/28). 보내면 카드의 차례가 바뀌어 자리를 옮겨도 방금 쓴 댓글이 보입니다. 더 묻거나 덧붙이면 다시 에이전트 차례가 됩니다. 적던 답이 있는 카드는 다른 화면에 다녀와도 펼쳐져 있습니다.
- 사용자가 쓴 질문 · 지시에 아직 답이 없으면 답하기 대신 「수정」으로 글을 고칩니다. 고치는 중에는 종류(메모 · 할 일 · 질문)도 바꿀 수 있고, 다른 곳에서 같은 기록을 고쳤으면 충돌 안내가 나옵니다.
- 「종류 바꾸기」는 글은 두고 종류만 바꿉니다. 사용자가 쓰고 아직 답이 없는 기록만 바꿀 수 있고, 「분류 전」 기록은 종류를 고르면 분류가 끝납니다.
- 고치는 중에 인용을 떼거나 그림 · 파일을 붙이고 떼는 것은 아직 없습니다. 기록 파일에 붙인 것을 적는 자리가 없습니다.
- 완료 기록은 지울 수 있지만 고칠 수 없고, 상태 기록은 그대로 둡니다.
- 할 일을 펼치면 그 할 일에 대해 에이전트에게 물을 수 있습니다. 주고받은 글은 그 할 일 아래에 쌓이고, 에이전트는 할 일 글을 함께 받습니다. 그 가운데 사용자의 질문 · 지시도 완료 · 다시 열기와 삭제(답이 있으면 답도 함께 지움)를 하고, 아직 답이 없는 열린 것은 에이전트에게 보냅니다. 할 일은 「작업으로 전환 ›」으로 작업으로도 넘깁니다. 넘긴 할 일은 사용자가 끝낼 때까지 열려 있습니다.
- 기록 글에 \`…\`로 감싼 저장소 경로는 파일 링크가 되고, 누르면 그 파일을 읽기 전용 탭으로 엽니다. 옮긴 파일은 git 이력에서 새 자리를 찾아 열고 「옮김」, 지운 파일은 삭제 전 판을 보이고 「지움」이라고 적습니다(지운 PDF · 그림은 보일 수 없다고 적음). 옮긴 파일의 탭에서 「기록의 경로를 새 자리로 수정」은 기록 글의 경로를 바꿉니다.
- 접힌 「완료」의 끝난 기록은 한 줄 카드입니다. 줄을 누르면 그 기록만 카드로 펼쳐져 답 · 다시 열기 · ⋯를 씁니다.
### 목적
- 기록이 많아지면, 카드마다 무엇이고 지금 누가 할 차례인지 읽기 어렵습니다.
### 의도
- 카드는 줄마다 뜻이 하나이고, 겉에는 사용자의 차례를 끝내는 행동만 있어, 카드를 보면 할 일이 하나로 보입니다.
### 종결 조건
- 사용자는 기록 카드를 실제 연구에 쓴다.
- 사용자는 자신이 쓴 기록에 온 답을 주황 점으로 알아보고, 답하거나 닫는다.
### 범위 밖
- 고치는 중에 인용을 떼거나 그림 · 파일을 붙이고 떼는 것은 아직 없습니다.
### 중단 조건
- 사용자가 기록을 대화 말풍선으로 보는 편이 낫다고 판단할 때.
### 지킬 것
- 카드 겉에는 하면 사용자의 차례가 끝나는 행동만 둡니다.
- 닫기 전까지 점은 펼쳐 보기만 해서는 사라지지 않습니다. 답하거나 닫아야 사라집니다.
- 답이 달린 기록과 완료 기록은 고칠 수 없습니다. 종류 바꾸기는 사용자가 쓰고 답이 없는 기록만 합니다.
- 앱이나 MCP를 거치지 않고 파일에 직접 쓴 기록은 「작성자 없음」으로 보입니다.
### 결정
- **기록 카드를 한 모양으로 맞추고, 끝난 기록은 한 줄 카드로 접는다.** (2026-11-28)
  - 출처: #785, #786
- **기록 카드 · 지시 카드를 한 카드 틀로 하고, 행동은 하면 사용자의 차례가 끝나는 것만 겉에 두고 나머지는 ⋯ 안에 둔다. 2026-11-30의 「자주 쓰는 동작은 카드 겉에」(#860)를 바꿨다.** (2026-12-01)
  - 출처: #907
- **사용자가 쓴 기록에 에이전트의 답이 오면 닫기 전까지 점을 둔다(사용자 결정).** (2026-12-01)
- **기록 글 속 경로를 코드 글씨 대신 파일 기호와 밑줄 글 링크로 보인다.** (2026-12-02)
  - 출처: #989
- **에이전트의 답은 평소에 말풍선과 수로 접고, 펼치면 카드 상자 아래에 단다.** (2026-12-26)
  - 까닭: 카드마다 결론 한 줄을 보이면 목록을 훑기 어렵다.
  - 다시 볼 때: 사용자가 답을 보려고 카드를 하나씩 펼치는 일이 잦을 때.
  - 출처: 사용자 결정

<!-- en -->
- Each row of a record card has one meaning. The top row says what it is and what the user can do now, the body says what it contains, and the bottom row says who wrote it, when, and what hangs off it. The right Records panel and the left Records screen use the same card.
- The card shows only the actions that end the user's turn. A question or an instruction has "Reply" and Finish, a to-do has Finish, and a memo has nothing to process. A memo that an agent left has "Reply", and also Finish once an answer came to what the user asked there (12/28). Other actions are inside ⋯.
- A question an agent asked is also labelled "Question". Who asked shows in the author, the orange dot and the body (the quoted part comes first).
- The author on the bottom row works like this. An agent gets its logo and name, the user's own questions and instructions get "Me", and memos and to-dos name no one. Records the app left by itself say "App". A record written straight into the file, not through the app or MCP, shows a red "No author".
- The time is the time for today and the date before today. The status words are "Waiting for agent" and "Answered". A small card shows "Your turn" in orange when an agent asked, and "Answer in" when an answer came to what the user asked (12/27).
- Answers are folded by default, and the small card shows only a speech bubble with the number of answers. Hovering the bubble shows the conclusion of the last answer. When the card is open, the answers hang under the card on a connector line, one bubble for each answer. A line that the app adds to an agent's answer (for example, why the note was not changed) is at the bottom of that answer's bubble (12/28). With four or more comments only the last two show, and "Show n earlier comments" opens the rest (12/28).
- The number of answers on a small card, on a one-line record and in the delete question counts only what people and agents wrote. Lines the app left, such as the note that a record was turned into a task, do not count (12/28).
- A dot until the user closes it: when a record the user wrote, or an agent's memo the user wrote under, has an agent's answer and after it the user has neither replied nor closed the record, an orange dot sits before that answer line. Nothing records reading, so unfolding alone does not clear it. Replying or finishing clears it.
- Such a record counts as the user's turn. It rises to "what the user must answer" at the top of the list (in the right Records panel the user's question under a to-do leaves that to-do and rises too; on the wide Records screen it stays inside the to-do card), and it counts in "Your turn n", the orange numbers on the rail and the sidebar's Records, "To answer" in the bell, Your turn in project info and the phone's turns. Its place in the note is painted orange too.
- A question an agent asked uses only the turn dot on the top row. When an agent writing a note wants the user to check something, it leaves a question (MCP `record_add`). That is the user's turn, so the record row and its place in the note body are orange. Answer with "Reply" and it becomes answered.
- An open record with selected text keeps that text painted in the note like a highlighter. The paint goes when the record is done. Choosing the record outlines the paint.
- Click the name of the place a record is attached to (this project, a note, a topic) to go to that screen.
- An open question, to-do or memo that an agent left always has an input at the bottom, joined to the card by the same line as the answers. While the end of a long answer is out of view, the input stays visible at the bottom of the list (12/28). After sending, the new comment is in view even when the card moves in the list. Asking more or adding to it makes it the agent's turn again. A card with a draft stays open when the user comes back from another screen.
- While the user's own question or instruction has no answer yet, change its text with "Edit" instead of replying. While the user edits, the user can also change the kind (memo · to-do · question). If the same record was changed elsewhere, a conflict notice appears.
- "Change kind" keeps the text and changes only the kind. It works only on records the user wrote that have no answer yet. Picking a kind for an "Unsorted" record sorts it.
- Detaching the quote and attaching or removing pictures and files while the user edits are not there yet. The record file has no place for attachments.
- Done records can be deleted but not edited, and status records stay as they are.
- An open to-do lets the user ask an agent about it. The exchange stacks under that to-do, and the agent receives the to-do text with it. The user's questions and instructions there also have Close or Reopen, Delete (its answers go too), and Send to agent while open and unanswered. "Turn into a task ›" turns the to-do into a task. The to-do stays open until the user closes it.
- A repository path in backticks in a record becomes a file link that opens the file in a read-only tab. A moved file is found through git history and marked "Moved". A deleted file shows its last version and is marked "Deleted" (a deleted PDF or image says it cannot be shown). In a moved file's tab, "Update the path in the record" changes the path in the record.
- Finished records in the folded "Done" are one-line cards. Click a line to expand only that record into a card with answers, reopen and ⋯.
### Purpose
- When records pile up, it is hard to read on each card what it is and whose turn it is now.
### Intent
- Each row of a card has one meaning, and the card shows only the actions that end the user's turn, so one card shows one thing to do.
### Done when
- The user actually uses record cards in the user's research.
- The user notices an answer to the user's own record by its orange dot, and the user replies or closes it.
### Out of scope
- Detaching the quote and attaching or removing pictures and files while the user edits are not there yet.
### Stop when
- The user decides it is better to see records as chat bubbles.
### Keep
- The card shows only the actions that end the user's turn.
- The dot until the user closes it does not go away when the user only unfolds the answers. It goes away only when the user replies or closes.
- Records with answers and done records cannot be edited. Change kind works only on records the user wrote that have no answer.
- A record written straight into the file, not through the app or MCP, shows as "No author".
### Decisions
- **Make record cards one shape, and fold finished records into one-line cards.** (2026-11-28)
  - Source: #785, #786
- **Record cards and instruction cards use one card frame. Only the actions that end the user's turn are on the card, and the rest are inside ⋯. This changed the 2026-11-30 "common actions on the card".** (2026-12-01)
  - Source: #907, #860
- **When an agent answers a record the user wrote, a dot stays until the user closes it (the user's decision).** (2026-12-01)
- **Show paths in record text as underlined links with a file mark instead of code text.** (2026-12-02)
  - Source: #989
- **Agent answers stay folded as a speech bubble with a count, and hang under the card when it is open.** (2026-12-26)
  - Why: a conclusion line on every card made the list hard to scan.
  - Revisit when: the user often opens cards one by one only to read the answers.
  - Source: the user's decision
