---
id: asking-while-reading
card: feature
tier: core
status: done
definition: layout/library
component: 논문
title: { ko: 읽으며 묻기, en: Asking while reading }
port: 'pdf-comments'
goal:
  ko: 사용자는 노트 · 편집기 · PDF에서 읽던 글을 골라 그 자리에서 하이라이트 · 코멘트 · 질문을 남기고, 에이전트의 답을 기록에서 받는다.
  en: The user selects the text they are reading in a note, the editor or a PDF, leaves a highlight, a comment or a question in that place, and gets the agent's answer in the records.
summary:
  ko: 사용자는 노트, 편집기, PDF에서 글을 골라 하이라이트와 기록(할 일, 메모, 질문)을 남기거나 대화에 첨부합니다. 에이전트 대화가 질문에 답하고, 대화는 사용자가 보는 화면을 압니다.
  en: Select text in a note, the editor or a PDF to leave a highlight or a record (a to-do, a memo or a question), or to attach it to a conversation. An agent conversation answers the question, and the conversation knows the screen that the user sees.
code:
  - apps/web/src/Comments.tsx
  - apps/web/src/PickBox.tsx
  - apps/web/src/phone/DockHead.tsx
  - apps/web/src/PagePick.tsx
  - apps/web/src/pickChat.ts
  - apps/web/src/pickedRange.ts
  - apps/web/src/selectedText.ts
  - apps/web/src/pdfLayers.tsx
  - apps/server/src/comments.ts
  - apps/server/src/routes/comments.ts
  - apps/server/src/ask.ts
  - apps/server/src/aiKey.ts
---
<!-- ko -->
- 두 패널이 켜져 있고 사용자가 노트를 쓰는 동안 참고 자료, 진술, 개념노트를 열면 앱이 옆 패널에 보입니다.
- 사용자가 글을 골라 여는 고른 글 메뉴는 노트, 편집기, PDF에서 같습니다. 손가락으로 길게 눌러 고르면 고르기를 멈춘 뒤 잠시 지나 메뉴가 뜹니다.
  - 폰에서는 메뉴와 적는 칸이 고른 글 옆이 아니라 화면 맨 아래에 섭니다(2027-01-02). 첫 줄에 고른 글과 복사가 있습니다. 자판이 올라오면 적는 칸은 자판 위에 있습니다.
  - 폰의 PDF에서는 이 메뉴에 「댓글」도 있습니다. 글이 없는 곳(그림, 수식 옆)을 길게 누른 뒤 끌면 영역이 잡히고 같은 메뉴가 뜹니다. 두 모서리의 동그라미로 크기를 고칩니다.
  - 하이라이트 네 색은 고른 글을 칠합니다.
  - 「대화에 첨부」와 「기록」은 고른 글 아래에 같은 모양의 칸을 엽니다(12/26). 칸은 적는 만큼 커지고, 화면 높이의 절반을 넘으면 안에서 스크롤합니다.
  - 「대화에 첨부」 칸에서 클립을 누르면 고른 글과 적은 말이 한 덩어리로 대화의 입력란에 붙습니다. 보내지는 않습니다. 받을 대화는 지금 열린 대화이고, 없으면 새 대화입니다. 칸 아래의 알약에서 이 프로젝트의 다른 대화로 바꿉니다. 프로젝트에서 연 개념노트의 글도 옆에 있는 그 프로젝트의 대화에 붙습니다.
  - 알약의 대화는 관련도 순서이고, 관련도가 같으면 최근 대화가 먼저입니다(2027-01-01). 관련도는 지금 열린 대화, 보는 것을 다룬 대화, 이 프로젝트(지식 화면이면 지식)의 대화, 중앙, 다른 곳의 대화 순서입니다. 보는 것을 다룬 대화는 그 노트를 고쳤거나, 그 작업물을 건넸거나, 그 작업을 맡았거나, 그 공부 주제를 정하거나 조율하는 대화입니다. 중앙과 다른 곳의 대화는 프로젝트 밖의 화면과 공부 주제에서만 보입니다.
  - 고른 글에 든 수식은 어느 화면에서나 `$TeX$`로 붙습니다(12/28). 일부만 고른 수식도 통째로 붙습니다. PDF의 글은 보이는 글자 그대로입니다.
  - 「기록」 칸에서는 할 일, 메모, 질문 가운데 하나로 남깁니다. `@codex`처럼 에이전트를 부르면 알약이 되고 종류가 질문이 됩니다. 남겨도 오른쪽에 열린 것은 바뀌지 않고, 「기록에 남김 · 보기」만 잠깐 보입니다.
- 프로젝트의 대화에서 글을 골라도 「대화에 첨부」와 「기록」이 뜹니다. 「기록」은 고른 글과 적은 말을 그 대화의 링크와 함께 이 프로젝트의 기록에 남깁니다. 색은 없습니다.
- 작업물의 글과 라이브러리 · 중앙 · 앱 고치기 · 토론의 대화에서 글을 고르면 같은 칸의 「대화에 첨부」가 뜹니다. 「기록」은 없습니다.
  - 피드백, 소개, 앱 문서 같은 나머지 화면의 글도 같습니다(12/26). 프로젝트 밖의 화면에서는 오른쪽 사이드바에 열린 대화가 받고, 없으면 중앙 대화가 받습니다. 알약에서 다른 최근 대화로 바꿉니다. 공부 주제를 연 화면에서는 옆에 있는 지식의 대화가 받고, 없으면 새 대화가 받습니다(2027-01-01). 앱 문서의 글 한 장을 연 화면에서는 앱 고치기 대화가 받습니다. 에이전트는 어느 화면의 글인지도 함께 받습니다. 입력칸, 단추, 터미널의 글에는 뜨지 않습니다.
- 사용자는 하이라이트의 색을 바꾸고, 코멘트를 달고, 지웁니다.
- 에이전트 대화가 질문에 답합니다. 대화는 질문한 파일을 읽습니다. 앱은 대화의 마지막 글을 기록에 답으로 적습니다. 사용자가 AI의 API 키를 설정했으면 그 AI가 한 번 답합니다.
- 앱은 `@`로 에이전트를 부른 질문을 바로 보냅니다. 설정 › 에이전트 › 권한과 자동화 범위 › 질문 처리는 앱이 다른 질문을 보내는 때를 정합니다. 값은 「직접 부탁」, 「바로」, 「하루 한 번」입니다. 사용자는 기록 카드의 「에이전트에게 보내기」로 질문을 직접 보낼 수 있습니다. 앱 밖에서 일하는 에이전트도 답이 없는 질문에 답할 수 있습니다.
- 앱은 프로젝트 PDF의 기록을 `workbench/comments/<대상>.md`에 저장합니다. 사용자가 카드의 쪽 번호를 누르면 앱이 PDF의 그 자리로 갑니다.
- 에이전트 대화는 사용자가 보는 화면을 압니다. 앱은 사용자가 말을 보낼 때마다 화면 이름, 프로젝트, 노트나 파일을 대화에 함께 보냅니다. 화면이 앞과 같으면 대화는 그 줄을 읽지 않습니다. 사용자가 여러 기기를 쓰면 앱은 마지막으로 보낸 기기의 화면을 보냅니다.
- 사용자는 대화 입력란의 ＋ 메뉴에서 지금 화면을 붙입니다.
- PDF 머리줄의 가운데에는 「댓글」, 확대/축소, 「하이라이트」, 「기록」이 있습니다(12/22). 「댓글」을 켜고 글을 고르거나 빈 곳을 끌면 그 옆에 입력 칸이 열립니다.
  - 「보내기」는 쪽 번호와 고른 곳을 오른쪽 사이드바에 열린 대화로 보냅니다. 열린 대화가 없으면 새 대화를 만듭니다. 「모으기」로 붙여 둔 댓글은 다음 「보내기」에 한 번에 갑니다.
  - 댓글은 대화에만 가고 기록에 남지 않습니다. 남길 말은 「기록」으로 쓰고, 답도 논문에 남기려면 그 칸에서 「질문」을 고릅니다.
  - 라이브러리에 넣기 전의 논문에는 「댓글」이 없습니다.
### 목적
- 읽다 생긴 질문을 다른 곳에 옮겨 적으면, 질문이 어느 글에 대한 것인지 잃고 답도 그 자리로 돌아오지 않습니다.
### 의도
- 읽는 자리에서 글을 골라 바로 묻고, 답은 그 글에 붙은 기록으로 받습니다. 에이전트는 사용자가 보는 것을 알고 답합니다.
### 종결 조건
- 사용자는 읽으며 묻기를 실제 연구에 쓴다.
- 사용자는 PDF의 글을 골라 「기록」에서 질문을 남기고, 에이전트의 답을 그 기록에서 본다.
- 사용자는 카드의 쪽 번호를 눌러 질문한 자리로 돌아간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 읽다 생긴 질문을 에이전트 대화에서만 하는 편이 낫다고 판단할 때.
### 지킬 것
- 고른 글 메뉴는 노트, 편집기, PDF에서 같습니다.
- 기록에는 대화의 결론(마지막 글)만 답으로 적힙니다.
- 화면이 앞과 같으면 대화는 화면 줄을 다시 읽지 않습니다.
### 결정
- **기록의 질문 · 지시에 「보내기」를 둔다.** (2026-10-28)
  - 출처: #300
- **기록에서 에이전트에게 바로 보내고, 질문과 지시의 처리를 따로 둔다.** (2026-10-30)
  - 출처: #315
- **논문을 읽으며 고른 곳에 메모와 질문을 함께 단다.** (2026-10-31)
  - 출처: #335
- **보낸 기기의 지금 화면을 대화에 알리고, 입력란 ＋에 지금 화면과 고른 글을 붙인다.** (2026-11-19)
  - 출처: #460
- **고른 글 메뉴에 「질문」을 넣고, 어느 화면에서 고른 글이든 입력란에 붙인다.** (2026-11-19)
  - 출처: #469
  - 바꾼 것: 12/26에 ＋ 메뉴의 「고른 글 추가」를 빼고, 어느 화면에서든 고른 글 옆의 「대화에 첨부」로 붙인다(피드백 12/26 19:35).
- **메모에서 `@`로 에이전트를 부르면 그 메모는 질문이 된다.** (2026-11-21)
  - 출처: #629
- **PDF에서도 앱의 다른 보는 곳과 같은 막대로 댓글을 보낸다. 댓글은 대화로만 가고 기록에 남기지 않는다(사용자 승인, 명세 122).** (2026-12-22)
  - 까닭: 읽다 바로 묻고 싶은 말까지 기록에 남으면 논문의 기록이 흐려집니다. 버린 안: 「질문」을 댓글로 합치기(답이 논문에 남지 않습니다).
  - 다시 볼 때: 사용자가 「댓글」과 「질문」을 자주 헷갈릴 때.
  - 출처: 사용자 결정(12/22 「공통적으로 사용할 수 있도록 해줘」)
- **고른 글로 할 일은 「대화에 첨부」와 「기록」 둘로 나누고, 둘 다 고른 글 아래의 같은 칸에서 적는다. 「코멘트」와 「질문」은 「기록」에 합친다(사용자 승인, 시안 C-7).** (2026-12-26)
  - 까닭: 같은 글을 골라도 화면마다 단추와 적는 곳이 달랐고, 대화로 갈지 기록에 남을지 누르기 전에 알 수 없었다. 버린 안: 칸 안의 체크로 고르기(어디로 갈지 보내기 직전에야 보인다).
  - 다시 볼 때: 사용자가 첨부한 뒤 대화에서 보내기를 자주 잊을 때.
  - 출처: 피드백 12/26 18:31
  - 바꾼 것: 2027-01-02에 폰에서는 메뉴와 칸을 화면 맨 아래에 두고, PDF의 메뉴에 「댓글」을 더했다(사용자 승인, 시안 phone-pdf-menu의 B).
- **프로젝트의 대화에서 고른 글도 「기록」으로 남긴다. 프로젝트 밖의 대화에는 두지 않는다(사용자 승인).** (2026-12-26)
  - 까닭: 같은 글 고르기가 대화에서만 달랐다. 프로젝트 밖의 대화에는 기록을 둘 곳이 없다. 버린 안: 그런 대화의 글을 달력의 메모로 남기기(쓸 일이 드문데 새로 만들 것이 많다).
  - 다시 볼 때: 프로젝트 밖의 대화에서도 글을 남기고 싶을 때.
  - 출처: 피드백 12/26 18:31
- **「받을 대화」는 관련도 순서로 보이고, 관련도가 같으면 최근 대화를 먼저 둔다.** (2027-01-01)
  - 까닭: 공부 주제에서는 옆에 열린 대화 대신 중앙이 먼저 보였다.
  - 다시 볼 때: 사용자가 찾는 대화가 목록의 아래쪽에 있는 일이 잦을 때.
  - 출처: 피드백 2027-01-01 11:13

<!-- en -->
- If two panes are on and the user opens a reference, a statement or a concept note while they write a note, the app shows it in the side pane.
- The selection menu that opens when the user selects text is the same in notes, the editor and PDFs. When the user selects with a long press, the menu opens a moment after the selection stops changing.
  - On a phone, the menu and the boxes to write in stand at the bottom of the screen, not beside the selected text (2027-01-02). The first line shows the selected text and Copy. When the keyboard opens, the box stands above it.
  - In a PDF on a phone, this menu also has "Ask". Press and hold where there is no text (a figure, or next to a formula) and drag to pick an area, and the same menu opens. Drag the circles at two corners to change its size.
  - The four highlight colors color the selected text.
  - "Attach to chat" and "Record" open a box of the same shape below the selected text (12/26). The box grows with the text, and scrolls inside after half the height of the screen.
  - In the "Attach to chat" box, the clip attaches the selected text and the user's words to the input of a conversation as one piece. Nothing is sent. The conversation is the one that is open, or a new one if none is open. The pill at the bottom of the box changes it to another conversation of this project. Text from a concept note opened in a project also goes to that project's conversation beside it.
  - The conversations in the pill are in order of relevance, and the most recent comes first when relevance is equal (2027-01-01). The order of relevance is: the open conversation, conversations that worked on what is on screen, conversations of this project (of knowledge on a knowledge screen), Central, and conversations of other places. A conversation worked on what is on screen if it changed the note, handed over the output, holds the task, or sets up or adjusts the study topic. Central and conversations of other places show only on screens outside a project and on a study topic.
  - A formula in the selected text is attached as `$TeX$` on every screen (12/28). A formula that is only partly selected is attached whole. Text from a PDF stays as the visible characters.
  - In the "Record" box, the user leaves a to-do, a memo or a question. Calling an agent, such as `@codex`, turns into a pill and makes the record a question. What is open on the right does not change, and only "Saved to records · View" shows for a moment.
- Selecting text in a project's conversation also offers "Attach to chat" and "Record". "Record" keeps the selected text and the user's words in the records of the project, with a link to the conversation. It has no color.
- Selecting text in an output, or in a conversation of the library, Central, app fixing or a debate, offers "Attach to chat" with the same box. "Record" is not there.
  - Text on the other screens, such as Feedback, About and App docs, works the same way (12/26). On a screen outside a project, the conversation open in the right sidebar gets it, or the Central conversation if none is open. The pill changes it to another recent conversation. On a screen that shows a study topic, the knowledge conversation beside it gets the text, or a new one if none is open (2027-01-01). On a page that shows one app document, an app fix conversation gets it. The agent also gets the name of the screen that the text is from. The button does not appear for text in an input, a button or the terminal.
- The user can change the color of a highlight, add a comment to it, and delete it.
- An agent conversation answers the question. The conversation reads the file that the question is about. The app writes the last message of the conversation in the record as the answer. If the user sets an API key for an AI, that AI answers once.
- The app immediately sends a question that calls an agent with `@`. Settings › Agents › Permissions and automation › Questions sets when the app sends other questions: when the user asks, right away, or once a day. The user can also send a question with "Send to agent" on the record card. Agents that work outside the app can also answer questions that have no answer.
- The app saves the records of a project PDF in `workbench/comments/<target>.md`. Click the page number on a card to go to that place in the PDF.
- An agent conversation knows the screen that the user sees. When the user sends a message, the app also sends the screen name, the project, and the note or file. If the screen did not change, the conversation does not read that line. If the user uses more than one device, the app sends the screen of the device that sent the last message.
- The user attaches the current screen from the ＋ menu of the conversation input.
- The middle of the PDF header row holds "Ask", zoom, "Highlight" and "Record" (12/22). Turn on "Ask", then select text or drag over an empty spot, and an input opens beside it.
  - "Send" sends the page number and the picked place to the conversation that is open in the right sidebar. If none is open, the app starts a new one. What "Collect" keeps goes together with the next "Send".
  - What the user asks this way goes only to the conversation and is not kept as a record. Use "Record" for words to keep, and select "Question" in that box when the answer should stay with the paper.
  - A paper that is not in the library yet has no "Ask".
### Purpose
- When the user copies a question from reading to another place, they lose which text it is about, and the answer does not come back to that place.
### Intent
- Select text where the user reads and ask at once, and get the answer as a record attached to that text. The agent knows what the user sees when it answers.
### Done when
- The user actually uses asking while reading in their research.
- The user selects text in a PDF, leaves a question with "Record", and sees the agent's answer in that record.
- The user clicks the page number on a card and goes back to the place they asked about.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to ask questions from reading only in the agent conversation.
### Keep
- The selection menu is the same in notes, the editor and PDFs.
- The record gets only the conclusion of the conversation (its last message) as the answer.
- If the screen did not change, the conversation does not read the screen line again.
### Decisions
- **Questions and instructions in records get "Send".** (2026-10-28)
  - Source: #300
- **Records send to an agent directly, and questions and instructions are handled separately.** (2026-10-30)
  - Source: #315
- **While reading a paper, the user attaches a memo and a question to the selected place together.** (2026-10-31)
  - Source: #335
- **The conversation learns the current screen of the device that sent the message, and ＋ in the input attaches the current screen and the selected text.** (2026-11-19)
  - Source: #460
- **The selection menu gets "Question", and text selected on any screen can be attached to the input.** (2026-11-19)
  - Source: #469
- **A memo that calls an agent with `@` becomes a question.** (2026-11-21)
  - Source: #629
- **PDFs use the same bar as the other viewers to ask the agent. What is asked goes only to the conversation and is not kept as a record (approved by the user, spec 122).** (2026-12-22)
  - Why: if every passing question became a record, the records of a paper would get cluttered. Rejected: merging "Question" into it (the answer would not stay with the paper).
  - Revisit when: the user often mixes up "Ask" and "Question".
  - Source: the user's decision (12/22)
- **Selected text has two actions, "Attach to chat" and "Record", and both are written in the same box below the text. "Comment" and "Question" merge into "Record" (approved by the user, mockup C-7).** (2026-12-26)
  - Why: the buttons and the place to write differed from screen to screen, and the user could not tell beforehand whether the words went to a conversation or to the records. Rejected: a check box inside one box (the destination shows only right before sending).
  - Revisit when: the user often forgets to send after attaching.
  - Source: feedback 12/26 18:31
  - Replaces: since 2027-01-02, on a phone the menu and the boxes are at the bottom of the screen, and the menu of a PDF also has "Ask" (approved by the user, mockup phone-pdf-menu, B).
- **Text selected in a project's conversation can also be kept with "Record". Conversations outside a project do not have it (approved by the user).** (2026-12-26)
  - Why: selecting text worked differently only in conversations. A conversation outside a project has no place for records. Rejected: keeping such text as a calendar memo (rarely needed, and much to build).
  - Revisit when: the user wants to keep text from conversations outside a project.
  - Source: feedback 12/26 18:31
- **The list of receiving conversations is in order of relevance, and the most recent comes first when relevance is equal.** (2027-01-01)
  - Why: on a study topic, Central came first instead of the conversation open beside it.
  - Revisit when: the conversation the user wants is often near the bottom of the list.
  - Source: feedback 2027-01-01 11:13
