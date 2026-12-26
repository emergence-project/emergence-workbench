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
  ko: 기록의 종류는 누가 움직이는지로 나뉩니다. 입력란에 쓰면 메모, 「할 일」을 켜면 할 일, @로 에이전트를 부르면 질문이고, 날짜를 앞에 쓰면 마감입니다.
  en: Record kinds differ by who acts. What the user writes in the input is a memo, "To-do" makes it a to-do, and calling an agent with @ makes it a question. A date at the start sets a deadline.
code:
  - apps/web/src/RecordsPanel.tsx
  - apps/web/src/recordDrafts.ts
  - apps/web/src/recordLabels.ts
  - apps/server/src/comments.ts
  - apps/server/src/classify.ts
was: [project/record-input]
---
<!-- ko -->
- 프로젝트의 것은 기록과 흐름 둘입니다. 기록은 메모 · 할 일 · 질문 · 지시이고, 흐름은 질문 › 주장 › 시도입니다.
- 종류는 누가 움직이는지로 나눕니다. 메모는 아무도 하지 않고, 할 일은 사용자가 하고, 질문은 에이전트가 답하고, 지시는 에이전트가 하고 나서 답합니다(수정 · 검산 · 찾기 · 그리기처럼 답 하나로 끝나는 부탁).
- 입력란에 쓰면 메모이고, 「할 일」을 켜면 할 일입니다. 글에 @claude(또는 @codex · @gemini)를 적으면 그 에이전트에게 가는 질문이 됩니다. 이름 없이 @만 쓰면 Claude입니다.
- 입력란에 @를 치면 목록이 뜹니다. 맨 위가 부를 에이전트이고, 그 아래가 글에 링크로 넣을 노트 · 개념노트 · 문헌 · 파일입니다. 「할 일」을 켰거나 `[[`를 치면 링크로 넣을 것만 보입니다.
- 메모 · 할 일은 「저장」, 에이전트에게 가는 것은 「보내기」이고, 둘 다 ⌘↵로도 됩니다. ⌘↵는 한글을 친 직후에도 됩니다.
- 글 앞에 "10/20까지 —"처럼 날짜를 쓰면 마감이 됩니다.
- 입력란은 이 프로젝트에 남깁니다. 필터에서 곳을 골랐으면 그곳에 남깁니다. 할 일 · 메모 · 질문 · 지시는 모두 기록(`workbench/comments/`)에 남습니다.
- 할 일 카드마다 붙은 곳(노트 · 주제)이 적힙니다. 빠른 메모(M 키)의 할 일도 기록에 남습니다.
- 고른 글 메뉴의 「질문」은 입력란에 @claude를 먼저 적어 줍니다.
- 기록 입력란과 종류 필터에는 「지시」가 없습니다. 맡길 일은 에이전트 입력란에 쓰고, 지금 연 노트가 자동으로 붙습니다.
- 예전에 남긴 지시는 오른쪽 기록 패널 필터의 「질문」과 함께 보이고, 「대화 보기」로 그 대화를 엽니다. 자동 분류도 메모 · 할 일 · 질문으로만 나누고, 할 일 아래 입력란은 묻기만 합니다.
- 소개의 다른 절에 나오는 기록의 지시는 예전 기록과, 에이전트가 MCP로 남긴 지시입니다. 보고서로 받을 큰 일은 작업으로 맡깁니다.
### 목적
- 생각을 적어 두는 일과 에이전트에게 묻는 일이 따로 있으면, 쓰기 전에 어디에 쓸지부터 골라야 합니다.
### 의도
- 기록은 그 자리에 남는 것(메모 · 할 일 · 질문)이고, 입력란 하나에서 종류가 글로 정해집니다. 맡길 일은 에이전트 입력란 한 곳에 씁니다.
### 종결 조건
- 사용자는 기록 입력란을 실제 연구에 쓴다.
- 사용자는 종류를 고르지 않고 글만으로 메모 · 할 일 · 질문을 남긴다.
- 사용자는 맡길 일을 에이전트 입력란에만 쓴다.
### 범위 밖
- 기록 입력란은 지시를 받지 않습니다. 맡길 일은 에이전트 입력란이 받습니다.
### 중단 조건
- 사용자가 종류를 직접 고르는 편이 낫다고 판단할 때.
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

<!-- en -->
- A project holds two kinds of things: records and flows. Records are memos, to-dos, questions and instructions. A flow is question › claims › attempts.
- Kinds differ by who acts. Nobody acts on a memo, the user does a to-do, an agent answers a question, and an agent does an instruction and then answers (a request closed by one answer, such as fixing, checking, finding or drawing).
- What the user writes in the input is a memo, and "To-do" makes it a to-do. Write @claude (or @codex, @gemini) in the text and it becomes a question to that agent. A bare @ means Claude.
- Typing @ in the input opens a list. The agents to call come first, then the notes, concept notes, papers and files to put in the text as a link. With "To-do" on, or after `[[`, the list has only the things to link.
- Memos and to-dos use "Save", and what goes to an agent uses "Send". Both also work with ⌘↵. ⌘↵ works even right after the user types Korean.
- Start the text with a date such as "10/20까지 —" (by 10/20) to set a deadline.
- The input saves to this project, or to the place selected in the filter. To-dos, memos, questions and instructions all go in the records (`workbench/comments/`).
- Each to-do card names where it belongs (a note, a topic). To-dos from the quick memo (M key) also go in the records.
- "Question" in the selection menu starts the input with @claude.
- The record input and the kind filter have no "Instruction". Write work to hand over in the agent input. The open note is attached by itself.
- Instructions left earlier show with "Question" in the filter of the right Records panel, and "See conversation" opens their conversation. Auto-sort only uses memo, to-do and question, and the input under a to-do only asks.
- Record instructions in other sections of this About are earlier records and instructions that agents left over MCP. Bigger work that needs a report goes to a task.
### Purpose
- When writing a thought down and asking an agent are in different places, the user must first choose where to write.
### Intent
- Records are what stays in place (memos, to-dos, questions), and the text in one input sets the kind. Work to hand over goes in one place, the agent input.
### Done when
- The user actually uses the record input in the user's research.
- The user leaves a memo, a to-do or a question with the text alone, without selecting a kind.
- The user writes work to hand over only in the agent input.
### Out of scope
- The record input does not take instructions. The agent input takes work to hand over.
### Stop when
- The user decides it is better to select the kind themselves.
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
