---
id: from-chat
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
title: { ko: 대화가 남긴 피드백, en: Feedback left by a conversation }
goal:
  ko: 사용자는 에이전트 대화에서 「피드백으로 남겨」라고 말하고, 그 대화가 제안한 항목을 확인한 뒤에만 피드백으로 올린다.
  en: The user says "put this in feedback" in an agent conversation, and the item that conversation proposes becomes feedback only after they confirm it.
summary:
  ko: 대화에 「피드백으로 남겨」라고 하면 그 대화의 입력란 위에 카드가 떠 유형 · 위치 · 본문을 묻습니다. 사용자가 「올리기」를 눌러야 피드백 파일에 적히고, 올린 항목은 다시 묻지 않고 에이전트 차례가 됩니다.
  en: When the user tells a conversation "put this in feedback", a card above its input asks for the kind, the place and the text. Only the user's "File it" writes it to the feedback files, and a filed item goes straight to the agent's turn without asking again.
code:
  - apps/server/src/agentFeedbackCard.ts
  - apps/server/src/agentFeedbackCardChats.ts
  - apps/server/src/feedbackGate.ts
  - apps/web/src/AgentFeedbackCard.tsx
---
<!-- ko -->
- 대화에 「피드백으로 남겨」라고 하면 그 대화가 사용자의 말을 그대로 항목 하나로 남기려 하고, 그 대화의 입력란 위에 카드 「피드백으로 올릴까요?」가 뜹니다(12/1). 중앙 대화 · 검수 대화도 같습니다.
- 중앙의 [단체방](#/about/ext-features/group-room) 참가자가 앱 개선을 제안해도 같은 카드가 중앙 대화에 뜹니다(12/26). 카드 오른쪽 위에 「Codex가 제안」처럼 제안한 이가 보입니다.
- 카드(「제안」 갈래)의 내용 상자는 올라갈 피드백을 기록 카드 모양 그대로(피드백 · 유형 · 위치 / 본문) 보입니다. 올리기 · 수정 · 올리지 않기로 답합니다. 수정은 같은 카드를 고치기 입력란으로 바꾸고, 「올리기」는 고친 글 그대로 올립니다.
- 내려받은 앱(개인 저장소 없이 쓰는 앱)의 카드에는 「GitHub에 올리기」가 더 있습니다. 누르면 카드 글로 만든 이슈 글 전부가 창에 보이고, 그 창에서 「GitHub에 올리기」를 눌러야 브라우저에 이슈 쓰기 화면이 열리며 카드도 올리기로 답합니다([관리자에게 보내기](#/about/feedback/send-to-maintainer)).
- 「올리기」를 누르기 전에는 피드백 파일에 아무것도 적히지 않고, 관리자에게 보내기에도 들지 않습니다.
- 올린 항목에는 앱이 남긴 이(예: `- 남긴 이: 중앙 대화`)와 사용자의 확인을 함께 적습니다. 그래서 다시 묻지 않고 바로 에이전트 차례가 됩니다.
  - 이 확인은 사용자의 말이 맞다는 「글 확인」이라, 진행 승인으로 세지 않습니다. 그 항목은 사용자가 직접 남긴 새 항목처럼 보고서부터 시작합니다(12/2).
- 답한 카드는 한 줄로 접히고, 누르면 피드백 화면의 그 항목으로 갑니다. 카드는 답할 때까지 그 대화에 남고(앱이 다시 켜져도), 알림 종의 「답할 것」에 보입니다.
- 다른 컴퓨터를 서버로 쓸 때도, 이 컴퓨터에서 도는 대화(「지금 검수」로 연 검수 대화 등)의 카드는 그 대화에 뜹니다(12/2).
- 카드 전(11/30 방식)에 남아 확인을 기다리는 항목은 피드백 화면에서 답합니다. 「정할 것」이 사용자가 말한 뜻과 맞는지 묻습니다.
  - 진행하면 사용자가 직접 남긴 것처럼 에이전트가 처리합니다(고칠 말은 진행에 적습니다). 중단하면 처리하지 않고 끝납니다. 확인을 기다리는 동안 글을 고칠 수 있습니다.
  - 논의를 고르면 에이전트는 고치지 않고 시안 · 물음으로만 답하고, 그 뒤에도 진행 · 논의 · 중단으로 답합니다. 논의의 답을 기다리는 동안에는 중단할 수 없습니다(알려진 한계).
### 목적
- 대화 중에 떠오른 앱의 문제를 대화를 떠나지 않고 피드백으로 남깁니다.
### 의도
- 에이전트가 사용자의 말을 옮겨 적어도, 그것이 사용자의 뜻과 맞는지는 사용자가 확인한 뒤에만 피드백이 됩니다.
### 종결 조건
- 사용자는 대화에서 피드백 남기기를 실제 연구에 쓴다.
- 사용자는 대화의 카드에서 글을 고쳐 올리고, 올린 항목이 피드백 화면에서 에이전트 차례인 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 대화에서 남기는 피드백을 쓰지 않고 피드백 모드로만 남길 때.
### 지킬 것
- 카드에 답하는 것은 사용자의 누름뿐입니다. 대화의 에이전트는 카드에 답하지 못합니다.
- 카드 전 방식의 항목에서 확인(진행)은 피드백 화면에서 사용자가 직접 누른 것만 셉니다. 대화에서 「진행」이라고 말해도 에이전트가 대신 적지 못하고, 피드백 화면에서 눌러 달라고 알립니다.
- 다른 컴퓨터의 앱이 11/30 전 버전이면 이 확인 표시를 몰라 확인 전에 처리할 수 있습니다. 함께 쓰는 컴퓨터를 모두 업데이트한 뒤에 씁니다.
### 결정
- **중앙이 사용자의 말로 남긴 피드백은 서버가 남긴 이를 적고, 사용자의 확인으로 시작한다. 사용자 결정 「중앙 대화가 남긴 글은 확인 뒤에」.** (2026-11-30)
  - 출처: #839
- **확인(진행)은 피드백 화면에서만 받고, 확인 전에는 에이전트가 묻는 것만 한다.** (2026-12-01)
  - 출처: #886
- **중앙 대화가 피드백을 올리기 전에 그 대화에서 카드로 묻고, 올린 것은 다시 확인하지 않는다.** (2026-12-01)
  - 출처: #914
- **카드로 올린 글은 단계 줄에서 「글 확인」으로 보이고 진행 승인으로 세지 않는다.** (2026-12-02)
  - 출처: #988

<!-- en -->
- When the user tells a conversation "put this in feedback", it proposes one item in the user's own words, and a card "File as feedback?" appears above the input of that conversation (12/1). The central conversation and the screening conversation work the same way.
- When a member of Central's [group room](#/about/ext-features/group-room) suggests an app improvement, the same card appears in the central conversation (12/26). Its top right shows who suggested it, for example "Suggested by Codex".
- The card (a Proposal) shows the feedback in its content box as a record card (Feedback · kind · place / text). Answer File it, Edit or Do not file. Edit turns the same card into input boxes, and "File it" files the text as the user edited it.
- In the downloaded app (an app without a personal repository), the card also has "Post to GitHub". It shows the whole issue text made from the card in a window, and only "Post to GitHub" in that window opens the issue form in the browser and answers the card with File it ([Sending to the maintainer](#/about/feedback/send-to-maintainer)).
- Until the user presses "File it", nothing is written to the feedback files and nothing is sent to the maintainer.
- On a filed item, the app writes who left it (for example `- 남긴 이: 중앙 대화`) together with the user's confirmation. So the item goes straight to the agent's turn without asking the user again.
  - This confirmation only says the text matches what the user meant ("Text confirmed"), so it does not count as approval to build. The item starts at Report like a new item the user left themselves (12/2).
- An answered card folds to one line that opens the item on the Feedback screen. A card stays in that conversation until the user answers (also across restarts) and shows under To answer in the notification bell.
- When another computer is the server, the card of a conversation that runs on this computer (such as a screening conversation opened with "Screen now") still shows in that conversation (12/2).
- Items left the earlier way (11/30, before cards) that still wait are answered on the Feedback screen. "To decide" asks whether it is what the user meant.
  - Proceed, and an agent handles it as if the user had left it themselves (write any correction in Proceed). Stop closes it without handling. While it waits, the user can edit the text.
  - If the user chooses Discuss, the agent changes nothing and answers only with mockups and a question, and they still answer with Proceed, Discuss or Stop. While a Discuss waits for the agent's answer, the user cannot stop it (a known limit).
### Purpose
- Leave an app problem the user notices during a conversation as feedback without leaving the conversation.
### Intent
- Even when an agent writes down the user's words, they become feedback only after the user confirms that they match what they meant.
### Done when
- The user actually uses leaving feedback from a conversation in their research.
- The user edits the text on the card, files it, and sees the item on the agent's turn on the Feedback screen.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user stops leaving feedback from conversations and leave it only in feedback mode.
### Keep
- Only the user's press answers a card. The agent of the conversation cannot answer it.
- For items left the earlier way, only a Proceed the user presses themselves on the Feedback screen counts as confirmation. Saying "proceed" in a conversation does not let the agent record it; the agent asks the user to press it on the Feedback screen.
- If another computer runs an app from before 11/30, it does not know this mark and may handle the item before the user confirms. Update every computer the user shares with first.
### Decisions
- **Feedback Central leaves in the user's words gets a "left by" line written by the server and starts from the user's confirmation. The user's decision "text Central leaves comes after my confirmation".** (2026-11-30)
  - Source: #839
- **Confirmation (Proceed) is taken only on the Feedback screen, and before it the agent may only ask.** (2026-12-01)
  - Source: #886
- **Central asks with a card in its conversation before it files feedback, and a filed item is not confirmed again.** (2026-12-01)
  - Source: #914
- **Text filed from a card shows as "Text confirmed" on the stage line and does not count as approval to build.** (2026-12-02)
  - Source: #988
