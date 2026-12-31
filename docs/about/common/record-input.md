---
id: record-input
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 기록 남기기, en: Leaving a record }
goal:
  ko: 사용자는 입력란 하나에서 메모 · 할 일 · 질문을 남기고, 맡길 일은 에이전트 입력란에 쓴다.
  en: The user leaves a memo, a to-do or a question in one input, and writes work to hand over in the agent input.
summary:
  ko: 기록의 종류는 누가 움직이는지로 나뉩니다. 입력란 아랫줄에서 할 일 · 메모 · 질문을 고르고(처음은 메모), @로 에이전트를 부르면 질문이 되며, 날짜를 앞에 쓰면 마감입니다.
  en: Record kinds differ by who acts. The row below the input sets to-do, memo or question (memo at first), and calling an agent with @ makes it a question. A date at the start sets a deadline.
code:
  - apps/web/src/RecordComposer.tsx
  - apps/web/src/recordAgent.ts
  - apps/web/src/RecordsPanel.tsx
  - apps/web/src/recordDrafts.ts
  - apps/web/src/recordLabels.ts
  - apps/server/src/comments.ts
  - apps/server/src/classify.ts
was: [project/record-input]
---
<!-- ko -->
- 시작하기에서 고른 에이전트가 첫 질문에 붙습니다. 추가한 에이전트의 이름은 기록에 `@x-Antigravity`처럼 남습니다.
- 프로젝트의 것은 기록과 흐름 둘입니다. 기록은 메모 · 할 일 · 질문 · 지시이고, 흐름은 질문 › 주장 › 시도입니다.
- 종류는 누가 움직이는지로 나눕니다. 메모는 아무도 하지 않고, 할 일은 사용자가 하고, 질문은 에이전트가 답하고, 지시는 에이전트가 하고 나서 답합니다(수정 · 검산 · 찾기 · 그리기처럼 답 하나로 끝나는 부탁).
- 입력란 아랫줄의 알약이 지금 종류를 보입니다. 누르면 할 일 · 메모 · 질문에서 고릅니다(12/28). 처음은 메모입니다.
- 오른쪽 기록 칸의 입력란은 비어 있어도 두 줄입니다. 좁으면 「남길 곳」의 제목만 줄어듭니다(12/28).
- 글에 @claude(또는 @codex · @gemini)를 적으면 글 맨 앞의 알약이 되고, 그 에이전트에게 가는 질문이 됩니다. 이름 없는 @(「10 @ 5 K」)와 @모두는 부르지 않고 글로 남습니다(12/27). 「질문」을 누르면 마지막에 부른 에이전트의 알약이 붙습니다. 알약을 누르면 다른 에이전트로 바꿉니다.
  - 알약을 지운 질문은 질문으로 남고, 에이전트에게 바로 가지 않습니다. 할 일이나 메모로 바꾸면 알약이 빠집니다.
  - 남은 기록의 카드에서도 부른 에이전트가 알약으로 보입니다. 파일에는 `@codex …`로 적힙니다.
- 제목 칸은 없습니다. 줄을 바꿔 쓰면 카드에서 첫 줄이 제목처럼 굵고 나머지는 접힙니다. 한 줄이면 그대로 보입니다(12/26).
- 입력란에 @를 치면 목록이 두 묶음으로 뜹니다. 위가 「에이전트」이고, 아래가 노트 · 개념노트 · 문헌 · 파일을 링크로 넣는 「글에 넣을 링크」입니다(12/27). 종류가 할 일이거나 `[[`를 치면 링크로 넣을 것만 보입니다.
- 오른쪽의 둥근 ↑나 ⌘↵로 저장합니다. 에이전트를 불렀으면 보내기입니다. ⌘↵는 한글을 친 직후에도 됩니다.
- 댓글과 답을 적는 입력란은 앱 어디서나 같은 모양입니다. 한 줄에서 시작해 쓰는 만큼 늘어나고, 오른쪽의 둥근 ↑나 ⌘↵로 보냅니다. 눌러서 연 입력란에는 닫는 ×가 있고 Esc로도 닫힙니다. 기록의 댓글 · 피드백의 의견 · 앱 소개 이력의 의견 · 앱 문서의 답 · 작업물과 그림의 댓글 · 대화의 「다르게 말하기」가 이 모양입니다. 여러 개를 한 번에 보내는 곳은 아래 버튼으로 보냅니다.
- 글 앞에 "10/20까지 —"처럼 날짜를 쓰면 마감이 됩니다.
- 입력란은 이 프로젝트에 남깁니다. 필터에서 곳을 골랐으면 그곳에 남깁니다. 할 일 · 메모 · 질문 · 지시는 모두 기록(`workbench/comments/`)에 남습니다.
- 할 일 카드마다 붙은 곳(노트 · 주제)이 적힙니다. 빠른 메모(M 키)의 할 일도 기록에 남습니다.
- 고른 글 메뉴의 「기록」은 고른 글 바로 아래에 같은 입력란을 엽니다(12/26). 프로젝트의 대화에서 고른 글은 이 프로젝트에 남고, 글 끝에 그 대화의 링크가 붙습니다.
- 기록 입력란과 종류 필터에는 「지시」가 없습니다. 맡길 일은 에이전트 입력란에 쓰고, 지금 연 노트가 자동으로 붙습니다.
- 예전에 남긴 지시는 오른쪽 기록 패널 필터의 「질문」과 함께 보이고, 「대화 보기」로 그 대화를 엽니다. 자동 분류도 메모 · 할 일 · 질문으로만 나누고, 할 일 아래 입력란은 묻기만 합니다.
- 소개의 다른 절에 나오는 기록의 지시는 예전 기록과, 에이전트가 MCP로 남긴 지시입니다. 보고서로 받을 큰 일은 작업으로 맡깁니다.
### 목적
- 생각을 적어 두는 일과 에이전트에게 묻는 일이 따로 있으면, 쓰기 전에 어디에 쓸지부터 골라야 합니다.
### 의도
- 기록은 그 자리에 남는 것(메모 · 할 일 · 질문)이고, 입력란 하나에서 종류를 보면서 적습니다. 고르지 않으면 메모이고, 에이전트를 부르면 질문입니다. 맡길 일은 에이전트 입력란 한 곳에 씁니다.
### 종결 조건
- 사용자는 기록 입력란을 실제 연구에 쓴다.
- 사용자는 입력란 하나에서 메모 · 할 일 · 질문을 남기고, 보내기 전에 어느 에이전트에게 가는지 안다.
- 사용자는 맡길 일을 에이전트 입력란에만 쓴다.
### 범위 밖
- 기록 입력란은 지시를 받지 않습니다. 맡길 일은 에이전트 입력란이 받습니다.
### 중단 조건
- 사용자가 종류마다 다른 입력란이 낫다고 판단할 때.
### 지킬 것
- 기록 파일의 형식은 그대로입니다. 에이전트를 부른 메모는 질문 기록으로 저장됩니다.
- 할 일 · 메모 · 질문 · 지시는 모두 `workbench/comments/`에 남습니다.
### 결정
- **⌘↵는 한글을 친 직후에도 저장 · 보내기를 한다.** (2026-10-28)
- **지시는 에이전트 입력란에서만 보내고, 기록에는 메모 · 할 일 · 질문만 남긴다.** (2026-11-21)
  - 까닭: 기록의 지시와 에이전트 입력란이 똑같이 대화를 하나 열어 어디에 쓸지 흐렸다.
  - 출처: #627
- **메모에 @claude처럼 적으면 그 에이전트가 답한다.** (2026-11-21)
  - 출처: #629
- **댓글과 답을 적는 입력란을 앱 전체에서 한 모양으로 맞춘다.** (2026-12-26)
  - 까닭: 자리마다 상자와 버튼이 달라 같은 일을 다르게 해야 했다.
  - 다시 볼 때: 댓글이 아닌 긴 글을 이 입력란에 자주 적게 될 때.
  - 출처: 사용자 결정
- **입력란에 「할 일 | 메모 | 질문」 줄을 두고, 부른 에이전트는 알약으로 보인다. 제목 칸은 두지 않고 첫 줄을 제목처럼 보인다(사용자 승인, 시안 C-7).** (2026-12-26)
  - 까닭: 글만 보고는 무엇으로 남는지, 어느 에이전트에게 가는지 보내기 전에 알기 어려웠다. 제목 칸은 짧은 기록에도 채울 것을 하나 더 만든다. 11/21에 종류 줄을 뺀 결정을 바꾼다.
  - 다시 볼 때: 더한 에이전트(앱에 등록한 다른 에이전트)도 기록에서 부르고 싶을 때.
  - 출처: 피드백 12/26 18:31
- **기록에서는 이름을 적은 @(@claude · @codex · @gemini)만 에이전트를 부른다. 이름 없는 @와 @모두는 글이다.** (2026-12-27)
  - 까닭: 입력란은 이름을 적은 @만 알약으로 보이는데 서버는 이름 없는 @도 Claude를 부른 것으로 읽어, 측정값에 @를 쓴 메모가 Claude에게 갔다. 11/21에 정한 「이름 없는 @는 기본 에이전트」를 바꾼다.
  - 다시 볼 때: 이름을 적지 않고 바로 묻고 싶은 일이 잦을 때.
  - 출처: 피드백 12/27 11:26
- **기록 종류는 알약 하나에 지금 것만 보이고, 누르면 셋에서 고른다(사용자 승인, 시안 record-box-a).** (2026-12-28)
  - 까닭: 세 종류를 늘 보이면 노트 제목이 긴 좁은 칸에서 단추가 겹치고 「남길 곳」이 읽히지 않았다. 12/26에 정한 「할 일 | 메모 | 질문」 줄을 바꾼다. 부른 에이전트의 알약과 제목 칸이 없는 것은 그대로다.
  - 다시 볼 때: 종류를 자주 바꿔 한 번 더 누르는 것이 번거로울 때.
  - 출처: 피드백 12/28 08:54

<!-- en -->
- The first question uses the agent selected in First steps. An added agent is recorded as, for example, `@x-Antigravity`.
- A project holds two kinds of things: records and flows. Records are memos, to-dos, questions and instructions. A flow is question › claims › attempts.
- Kinds differ by who acts. Nobody acts on a memo, the user does a to-do, an agent answers a question, and an agent does an instruction and then answers (a request closed by one answer, such as fixing, checking, finding or drawing).
- The pill in the row below the input shows the kind. Press it to choose to-do, memo or question (12/28). It starts as a memo.
- The input in the right Records panel keeps two lines even when empty. When space is short, only the title in "Saved to" gets shorter (12/28).
- Write @claude (or @codex, @gemini) in the text and it turns into a pill at the start, and the record becomes a question to that agent. A bare @ ("10 @ 5 K") and @all call no one and stay as text (12/27). "Question" adds the pill of the agent called last. Press the pill to change the agent.
  - A question without a pill stays a question and does not go to an agent right away. Changing to a to-do or a memo removes the pill.
  - The card of a saved record also shows the called agent as a pill. The file keeps `@codex …`.
- There is no title field. When the text has more than one line, the card shows the first line in bold like a title and folds the rest. One line stays as it is (12/26).
- Typing @ in the input opens a list in two groups: "Agent" on top, then "Links for the text" with notes, concept notes, papers and files (12/27). When the kind is a to-do, or after `[[`, the list has only the things to link.
- The round ↑ on the right or ⌘↵ saves the record. When the text calls an agent, it sends it. ⌘↵ works even right after the user types Korean.
- Every input for a comment or an answer has the same shape across the app. It starts as one line, grows with the text, and sends with the round ↑ on the right or ⌘↵. An input the user opened has an × to close it, and Esc closes it too. This covers comments on records, comments on feedback and on the history of this About, answers in the app docs, comments on outputs and pictures, and "Say something else" in a conversation. Places that send several at once use the button below.
- Start the text with a date such as "10/20까지 —" (by 10/20) to set a deadline.
- The input saves to this project, or to the place selected in the filter. To-dos, memos, questions and instructions all go in the records (`workbench/comments/`).
- Each to-do card names where it belongs (a note, a topic). To-dos from the quick memo (M key) also go in the records.
- "Record" in the selection menu opens the same input right below the selected text (12/26). Text selected in a project's conversation is kept in the project, with a link to that conversation at the end.
- The record input and the kind filter have no "Instruction". Write work to hand over in the agent input. The open note is attached by itself.
- Instructions left earlier show with "Question" in the filter of the right Records panel, and "See conversation" opens their conversation. Auto-sort only uses memo, to-do and question, and the input under a to-do only asks.
- Record instructions in other sections of this About are earlier records and instructions that agents left over MCP. Bigger work that needs a report goes to a task.
### Purpose
- When writing a thought down and asking an agent are in different places, the user must first choose where to write.
### Intent
- Records are what stays in place (memos, to-dos, questions), and one input shows the kind while the user writes. It is a memo unless the user chooses, and calling an agent makes it a question. Work to hand over goes in one place, the agent input.
### Done when
- The user actually uses the record input in the user's research.
- The user leaves a memo, a to-do or a question in one input, and knows before sending which agent it goes to.
- The user writes work to hand over only in the agent input.
### Out of scope
- The record input does not take instructions. The agent input takes work to hand over.
### Stop when
- The user decides that a separate input for each kind is better.
### Keep
- The format of the record files does not change. A memo that calls an agent is saved as a question record.
- To-dos, memos, questions and instructions all go in `workbench/comments/`.
### Decisions
- **⌘↵ saves or sends even right after the user types Korean.** (2026-10-28)
- **Instructions are sent only from the agent input, and records keep only memos, to-dos and questions.** (2026-11-21)
  - Why: a record instruction and the agent input both opened a conversation, which blurred where to write.
  - Source: #627
- **Write @claude in a memo and that agent answers.** (2026-11-21)
  - Source: #629
- **Every input for a comment or an answer has one shape across the app.** (2026-12-26)
  - Why: the box and the buttons differed from place to place for the same action.
  - Revisit when: users often write long texts, not comments, in this input.
  - Source: the user's decision
- **The input has a "To-do | Memo | Question" row and shows the called agent as a pill. There is no title field; the first line looks like a title (approved by the user, mockup C-7).** (2026-12-26)
  - Why: from the text alone it was hard to know before sending what it would be saved as and which agent it would go to. A title field adds one more thing to fill in even for a short record. This changes the 11/21 decision that removed the kind row.
  - Revisit when: the user wants to call agents they added themselves from a record.
  - Source: feedback 12/26 18:31
- **In records, only an @ with a name (@claude, @codex, @gemini) calls an agent. A bare @ and @all are text.** (2026-12-27)
  - Why: the input shows a pill only for an @ with a name, but the server read a bare @ as a call to Claude, so a memo with @ in a measured value went to Claude. This changes the 11/21 rule that a bare @ means the default agent.
  - Revisit when: the user often wants to ask right away without writing a name.
  - Source: feedback 12/27 11:26
- **One pill shows the current record kind, and pressing it offers the three (approved by the user, mockup record-box-a).** (2026-12-28)
  - Why: with all three always shown, the buttons overlapped in a narrow panel with a long note title, and "Saved to" could not be read. This changes the "To-do | Memo | Question" row of 12/26. The pill of the called agent and the missing title field stay.
  - Revisit when: the user changes the kind often and the extra press gets in the way.
  - Source: feedback 12/28 08:54
