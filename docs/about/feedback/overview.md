---
id: overview
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
title: { ko: 모아 보기, en: Overview }
goal:
  ko: 사용자는 모든 피드백을 한 목록에서 차례대로 보고, 자신이 답할 것부터 골라 그 자리에서 답한다.
  en: The user sees all feedback in one list by turn, picks what they need to answer first, and answers it in place.
summary:
  ko: 피드백 화면은 모든 항목을 차례(내 차례 · 에이전트 차례 · 끝남)로 모아 한 표에 보입니다. 상태는 사용자가 할 일을 말하고, 항목을 펼치면 보고서 · 대화 · 답 입력란이 이어집니다.
  en: The Feedback screen gathers every item by turn (your turn, agent's turn, done) in one table. The status says what the user needs to do, and an opened item shows the report, the conversation and the reply box.
code:
  - apps/web/src/FeedbackPage.tsx
  - apps/web/src/FeedbackConversation.tsx
  - apps/web/src/OlderToggle.tsx
  - apps/web/src/talkFold.ts
  - apps/web/src/feedbackListFilter.ts
  - apps/web/src/feedbackRowState.ts
  - apps/web/src/feedbackThread.ts
  - apps/web/src/feedbackJump.ts
  - apps/web/src/feedbackNotify.ts
  - packages/core/src/feedback-buckets.ts
  - apps/server/src/feedbackTalking.ts
  - apps/web/src/api/feedback.ts
  - apps/web/src/feedbackBuckets.ts
  - apps/web/src/feedbackFocus.tsx
  - apps/web/src/feedbackTags.ts
  - apps/web/src/feedbackFormat.ts
---
<!-- ko -->
- 차례는 모두 · 내 차례 · 에이전트 차례 · 기다림 · 끝남 가운데 하나를 고릅니다. 모두는 끝남을 뺀 것입니다. 기다림은 다른 PR을 기다려 누구의 차례도 아닌 것이고, 그런 항목이 있거나 고른 때만 메뉴에 보입니다(12/27). 처음 열면 내 차례가 있을 때 내 차례, 없으면 모두가 골라져 있고, 화면을 떠나면 처음으로 돌아갑니다. 방금 남긴 피드백은 에이전트 차례라 「내 차례」에 없으므로, 표 위 한 줄이 에이전트 차례의 수와 가장 최근 시각을 알리고 그 차례로 갑니다(12/26). 유형(수정 · 질문 · 제안)으로도 거릅니다.
- 정렬하지 않으면 차례 순서(내 차례 → 에이전트 차례 → 기다림 → 끝남, 그 안에서 최근 것부터)입니다. 열 머리를 누르면 그 열로 정렬하고, 다시 누르면 거꾸로, 세 번째는 차례 순서로 돌아갑니다.
- 상태는 사용자가 할 일을 말합니다.
  - 사용자 차례: 진행 승인(만들지 묻는 답) · 반영 확인(고쳐서 반영함) · 답 확인(답변 · 거절 · 나중에) · 답 필요(물음이 붙은 답, 대화가 남긴 글의 확인 물음).
  - 에이전트 차례: 만드는 중(맡은 대화가 일하는 중) · 에이전트 차례. 그리고 끝남(중단으로 끝났으면 「중단」).
  - 맡은 대화에서 답하면 그 대화가 일하는 동안 에이전트 차례입니다. 새 처리 없이 마치면 다시 사용자 차례입니다.
  - 차례 계산은 레일의 수 · 기록 패널 · `pnpm agent:feedback`과 같습니다(대화가 일하는 동안의 셈은 화면에만 있습니다). 화면은 저장한 기록을 바꾸지 않습니다.
- 목록의 줄에서는 승인 · 재처리를 하지 않습니다. 줄을 펼쳐 보고서와 대화를 읽고 답합니다(한 번에 한 항목).
- 대화는 주고받은 글(처리 · 답 · 사용자의 답 · 질문)과 그 항목을 맡은 에이전트 대화의 글을 시각순 한 줄기로 보입니다. 처리에서 바뀐 칸과 PR은 「변경사항 n ›」으로 접혀 있고, 도구를 쓴 과정은 맡은 대화에만 있습니다(12/28). 사용자의 글은 관리자가 답하기 전까지 고치고, 마지막 답은 되돌립니다.
  - 처음에는 마지막 두 글만 보이고(12/23), 위의 글은 「이전 n개 ›」로 펼치고 「이전 n개 접기」로 다시 접습니다. 글이 둘 이하면 접지 않습니다. 자동 처리를 켠 항목의 맡은 대화도 같은 줄로 접습니다(12/25). 지시 · 답 · 오류만 글로 세고 과정 · 고친 파일 줄 · PR을 합쳤다는 앱 알림(12/26)은 그 사이에 붙어 함께 접히며, 답할 카드와 입력란은 접지 않습니다. 맡은 대화에서는 내 마지막 말과 그 뒤의 답이 둘을 넘어도 늘 보이고, 일하는 중의 짧은 글은 가장 최근 하나만 보입니다(12/26). 대화 화면과 크게 보기 창은 접지 않으니, 전문은 펼치거나 「대화 보기 ›」로 봅니다.
- 자동 처리를 켰는지에 따라 대화와 의견 보내기로 갈립니다(12/23).
  - 켜면 보고서 아래가 그 항목을 맡은 에이전트 대화 그대로입니다(여느 대화와 같은 모양 · 입력란). 종류를 고르지 않고 말하고, 대화가 아직 없으면 첫 글이 대화를 엽니다. 만들 내용이 바뀌면 에이전트가 보고서를 새 판으로 고칩니다. 「의견 보내기」는 쓸 수 없고, 「이대로 진행」은 결정을 묻는 답 모두에 있습니다. 피드백 화면에서 주고받은 옛 기록은 대화 위에 접혀 있습니다.
  - 끄면 「의견」 칸에서 종류를 골라 보내고, 에이전트는 맡긴 뒤에 읽습니다. 사용자가 아직 확인하지 않은 중앙 대화의 글은 켜져 있어도 이 칸입니다.
- 의견을 보내는 답 입력란은 답의 종류에 따라 고를 수 있는 답이 다릅니다.
  - 결과를 알린 답에는 진행 · 질문 · 논의 · 재처리(결과가 틀렸다, 기록은 반려)을 고르고, 질문이 골라진 채로 시작합니다.
  - 결정을 물은 답에는 진행 · 질문 · 논의 · 중단을 고르고, 진행이 골라진 채로 시작합니다. 대화가 남긴 글의 확인 물음에는 진행 · 논의 · 중단입니다.
  - 질문 · 재처리 · 논의는 글을 써야 보내고, 진행 · 중단은 글 없이도 보냅니다. 질문은 처리를 그대로 두고 답만 받고, 진행 · 재처리 · 논의는 에이전트가 다시 처리합니다(논의는 고치지 않고 시안 · 물음으로). 에이전트 차례에는 입력란 자리에 「기다리는 중 · 까닭」 한 줄이 보입니다. 자동 처리를 꺼 두고 아직 맡기지 않았으면 맡겨야 답한다고 적습니다(12/28).
- 레일의 「피드백」과 [앱 문서](#/about/settings/app-docs) 왼쪽 목록의 「피드백」 줄에서 엽니다. 어느 쪽으로 열어도 앱 문서의 왼쪽 목록이 함께 보입니다.
- 레일의 주황 수와 맥 알림은 결정이 필요한 것만 셉니다. 확인만 남으면 옅은 수입니다. 맥 알림은 설정 › 알림의 「피드백 알림」에서 끕니다.
- 지금 보이는 목록에서 여럿을 골라 공개 저장소의 버그 양식 하나에 적고, 올릴 글 전부를 보고 고친 뒤 브라우저에 엽니다(GitHub 이슈로 보내기, [관리자에게 보내기](#/about/feedback/send-to-maintainer)). 올리기 · 보내기 결과는 화면 아래 알림으로 보입니다.
- 항목 하나의 주소는 `#/feedback/<키>`입니다(11/20). 그 주소로 오면 그 항목이 보이게 거르기를 풀고, 펼쳐서 그 자리로 내립니다. 에이전트 대화 글의 피드백 키를 누르면 이 주소로 옵니다. 표에서 줄을 펼치거나 접어도 주소가 그 항목을 따라가, 에이전트에게 가는 「지금 화면」과 붙인 부위가 보고 있는 항목을 가리킵니다. 에이전트 제안 갈래도 같습니다(12/26).
- 끝난 항목은 차례에서 「끝남」을 고르면 보입니다.
- 중앙 대화에 요청할 일과 피드백으로 남길 일은 [앱에서 맡기는 대화](#/about/agents/agent-conversations)의 「중앙 대화와 피드백 가르기」가 나눕니다.
### 목적
- 피드백이 쌓여도 지금 사용자가 답할 것과 에이전트가 할 것을 한눈에 가립니다.
### 의도
- 표에는 사용자가 할 일을 상태로 보이고, 판단은 보고서와 대화를 읽은 자리에서 합니다.
### 종결 조건
- 사용자는 피드백 모아 보기를 실제 연구에 쓴다.
- 사용자는 「내 차례」만 골라 보고, 항목을 펼쳐 답한다.
- 사용자는 에이전트 대화의 피드백 키를 눌러 그 항목으로 간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 피드백 확장을 끄기로 할 때.
### 지킬 것
- 차례 계산은 레일의 수 · 기록 패널 · `pnpm agent:feedback`과 같게 둡니다.
- 레일의 주황 수와 맥 알림은 결정이 필요한 것만 셉니다.
- 결과가 틀렸다는 답(재처리, 기록은 반려)만 재처리 횟수로 셉니다. 진행은 세지 않습니다.
### 결정
- **여럿을 골라 GitHub 이슈 하나로 보낸다.** (2026-10-22)
  - 출처: #251
- **피드백이 새로 확인 필요가 되면 맥 알림을 보낸다.** (2026-10-31)
  - 출처: #353
- **결정을 묻는 답에는 진행이 골라진 채로 시작한다.** (2026-11-08)
  - 출처: #393
- **답 고르기 차례를 진행 · 질문 · 논의 · 반려로 하고, 질문과 논의의 기준을 뜻에 적는다.** (2026-11-09)
  - 출처: #408
- **항목 하나의 주소를 `#/feedback/<키>`로 한다.** (2026-11-20)
  - 출처: #490
- **「내 차례」를 결정 필요 · 확인만 두 묶음으로 나누고, 수는 결정 필요만 센다.** (2026-11-23)
  - 출처: #670
- **피드백 대화 · 답 입력란을 에이전트 대화와 같은 말풍선 · 입력란으로 한다.** (2026-11-30)
  - 출처: #858
- **피드백 화면을 한 패널 보고서와 대화로 다시 짠다: 차례 칩 · 일곱 열 표 · 진행 승인과 반영 확인. 사용자 결정 「이대로 만들기」.** (2026-12-02)
  - 출처: #959
- **자동 처리를 켜면 종류 고르기 대신 맡은 대화로 이야기하고, 끄면 의견을 보낸다.** (2026-12-23)
  - 까닭: 글이 곧바로 대화로 가는데 종류를 또 고르게 해, 사용자와 에이전트가 헷갈렸다.
  - 다시 볼 때: 에이전트가 대화의 말을 승인으로 잘못 읽는 일이 생길 때.
  - 출처: 사용자 결정(12/23 「좋아 이대로 하자」)

<!-- en -->
- Pick one turn: All, Your turn, Agent's turn, Waiting or Done. All leaves out Done. Waiting holds the items that wait for another pull request and are nobody's turn; it is in the menu only when there is such an item or it is picked (12/27). When the user opens the page, Your turn is picked if there is any, otherwise All, and leaving the page resets it. Feedback just left is on the agent's turn and so not under Your turn: one line above the table says how many items are on the agent's turn and when the latest was left, and goes to that turn (12/26). The user can also filter by kind (fix, question, suggestion).
- Unsorted, rows follow the turn order (the user's turn → agent's turn → waiting → done, newest first within each). Click a column head to sort by it, again to reverse, and a third time to go back to the turn order.
- The status says what the user needs to do.
  - Your turn: Approve to build (an answer asking whether to build), Check result (fixed and applied), Check answer (answered, declined, later), Needs your answer (an answer with a question, or the check question on text a conversation left).
  - Agent's turn: Building (the conversation that took it is working) and Agent's turn. And Done ("Stopped" if the user stopped it).
  - Once the user answers in the conversation that took the item, it is the agent's turn while that conversation works. If it ends without a new answer, it is the user's turn again.
  - The turn rules are the same as the rail count, the records panel and `pnpm agent:feedback` (counting a working conversation applies only on screen). The screen does not change the saved records.
- The user does not approve or redo from a list row. Open the row, read the report and the conversation, and answer there (one item at a time).
- The conversation shows the replies (handling, answers, the user's answers, questions) and the messages of the agent conversation that took the item as one thread in time order. Fields changed by a handling and its pull request are folded under "n changes ›", and the tool steps are only in the handling conversation (12/28). The user can edit their own message until the maintainer answers, and undo their last answer.
  - At first only the last two messages show (12/23). "n earlier messages ›" opens the ones above and "Collapse n earlier messages" folds them again. Two messages or fewer are not folded. The handling conversation of an item with auto handling on folds with the same line (12/25). Only instructions, answers and errors count as messages; process and edited-file lines fold with them, and cards waiting for an answer and the input never fold. In the handling conversation the user's last message and the answers after it always show, even when there are more than two, and of the short messages written while the agent works only the latest shows (12/26). The conversation screen and the enlarged view do not fold, so the whole conversation is there by expanding or with "Open conversation ›".
- Whether auto handling is on decides between a conversation and sending a reply (12/23).
  - On: below the report is the agent conversation that handles the item, as it is (same look and input as any conversation). The user talks without picking a kind, and when there is no conversation yet, the first message opens one. When what is to be built changes, the agent writes a new version of the report. "Send a reply" cannot be used, and "Go ahead" is on every answer that asks for a decision. Earlier replies from the feedback screen are folded above the conversation.
  - Off: the user picks a kind and sends it under "Reply", and the agent reads it after it is handed off. Text a central conversation left that the user has not confirmed uses this box even when auto handling is on.
- The reply box offers different answers for each kind of answer.
  - On an answer that reports a result the user picks Proceed, Ask, Discuss or Revise (the result is wrong; saved as a revision), and it starts on Ask.
  - On an answer that asks the user to decide they pick Proceed, Ask, Discuss or Stop, and it starts on Proceed. On the check question of text a conversation left, it is Proceed, Discuss or Stop.
  - Ask, Revise and Discuss need text; Proceed and Stop can be sent without. Ask leaves the handling as it is and gets an answer only; Proceed, Revise and Discuss make the agent handle it again (Discuss replies with mockups and a question, without changes). On the agent's turn one line "Waiting: reason" stands in place of the input. With auto handling off and the item not handed off yet, it says that the agent answers after the user hands it off (12/28).
- Open it from Feedback on the rail or from the Feedback row in the left list of [App docs](#/about/settings/app-docs). Either way the left list of App docs shows beside it.
- The orange rail count and Mac notifications count only items that need a decision. When only confirmations are left, the count is faint. Turn Mac notifications off with "Feedback notifications" in Settings › Notifications.
- The user can pick several items from the list on screen, write them into one bug form of the public repository, check and edit the whole text, and open it in the browser (Send as GitHub issue, [Sending to the maintainer](#/about/feedback/send-to-maintainer)). Results of pushing and sending show as a notice at the bottom of the screen.
- The address of one item is `#/feedback/<key>` (11/20). Opening it clears the filters so the item shows, opens it and scrolls to it. Clicking a feedback key in an agent conversation comes here. Opening or folding a row in the table also moves the address to that item, so the current screen and the screen elements sent to an agent point to the item on screen. The Agent proposals branch works the same (12/26).
- To see finished items, pick Done among the turns.
- What to ask the central conversation and what to leave as feedback is in "Central or feedback" of [Conversations started from the app](#/about/agents/agent-conversations).
### Purpose
- Even as feedback piles up, tell at a glance what the user needs to answer now and what the agent will do.
### Intent
- The table shows what the user needs to do as a status, and they decide where they read the report and the conversation.
### Done when
- The user actually uses the feedback overview in their research.
- The user shows only Your turn, opens an item and answers it.
- The user clicks a feedback key in an agent conversation and lands on that item.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to turn the Feedback extension off.
### Keep
- Keep the turn rules the same as the rail count, the records panel and `pnpm agent:feedback`.
- The orange rail count and Mac notifications count only items that need a decision.
- Only an answer that says the result is wrong (Revise) counts as a revision. Proceed does not.
### Decisions
- **Pick several items and send them as one GitHub issue.** (2026-10-22)
  - Source: #251
- **Send a Mac notification when an item newly needs the user's check.** (2026-10-31)
  - Source: #353
- **An answer that asks the user to decide starts with Proceed picked.** (2026-11-08)
  - Source: #393
- **Order the answers Proceed, Ask, Discuss, Revise, and write the difference between Ask and Discuss in their meanings.** (2026-11-09)
  - Source: #408
- **The address of one item is `#/feedback/<key>`.** (2026-11-20)
  - Source: #490
- **Split Your turn into needs a decision and only confirm, and count only what needs a decision.** (2026-11-23)
  - Source: #670
- **The feedback conversation and reply box use the same bubbles and input as agent conversations.** (2026-11-30)
  - Source: #858
- **Rebuild the Feedback screen as one report and conversation: turn chip, seven-column table, approve to build and check result. The user's decision "build it as shown".** (2026-12-02)
  - Source: #959
- **With auto handling on, the user talks in the handling conversation instead of picking a kind; with it off, they send a reply.** (2026-12-23)
  - Why: the text went straight to a conversation, yet the user still had to pick a kind, which confused both the user and the agent.
  - Revisit when: an agent wrongly reads words in the conversation as approval.
  - Source: the user's decision (12/23)
