---
id: cross-review
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 다른 에이전트의 검토, en: Review by another agent }
goal:
  ko: 사용자는 한 에이전트가 고친 것을 다른 에이전트에게 읽기 전용으로 검토받고, 검토 글을 골라 받을 대화에 넘긴다.
  en: The user has other agents review what an agent changed, read-only, and passes the review to the conversation they choose.
summary:
  ko: 한 에이전트가 쓰고 다른 에이전트가 검토합니다. 검토자는 읽기 전용으로 요청과 고친 곳과 마지막 답을 읽고 검토 카드를 붙이며, 여럿을 고르면 서로 보지 않고 따로 검토합니다. 사용자가 넘기기 전에는 일한 에이전트가 검토를 보지 않습니다.
  en: One agent writes and other agents review. A reviewer reads the requests, the edits and the last answer read-only and adds a review card; with several reviewers each reviews alone without seeing the others. The agent that did the work does not see a review until the user passes it on.
code:
  - apps/server/src/agentReviewers.ts
  - packages/core/src/review-lines.ts
  - apps/server/src/mcpReview.ts
  - apps/web/src/AgentReview.tsx
  - apps/server/src/agentProposeCard.ts
  - apps/web/src/AgentProposeCard.tsx
  - apps/web/src/ReviewPane.tsx
---
<!-- ko -->
- **검토만 맡기기**(11/9): 대화의 검토(검토자 고르기 · 「검토하기」 · 지난 검토)나 입력란의 `/codex`(Codex만)로 검토만 맡깁니다. 노트 검토 `/검토`와 다릅니다.
- 검토는 어느 에이전트의 대화에서나 합니다(12/29, 그 전에는 Claude의 대화만). 검토자는 이 컴퓨터에 깔리고 로그인한 Claude · Codex · Antigravity · Gemini CLI(API 키가 있을 때만, 12/30) · 더한 에이전트이고, 그 대화에서 일한 에이전트는 빠집니다. 여럿을 고르면 **고른 에이전트 각각이 따로** 같은 글을 읽고 카드를 하나씩 붙입니다(서로의 검토는 보지 않음, 고른 것은 이 브라우저에 기억, 11/23). 검토자를 모두 풀 수 있고, 고른 검토자가 없으면 「검토하기」가 잠깁니다(12/31).
- 검토자는 늘 읽기 전용으로, 사용자의 첫 요청과 마지막 요청, 지난 검토 뒤에 고친 곳, 마지막 답을 읽고 대화에 **검토 카드**를 붙입니다. 카드는 항목마다 「고칠 것」 또는 「볼 것」과 위치이고, 문제가 없으면 「고칠 것 없음」입니다. 카드에 걸린 시간과 「넘기기 전에는 (일한 에이전트가) 보지 않음」이 적힙니다.
  - Claude는 도구 없이 받은 글만 읽습니다. 카드에 「파일은 열지 않음」이 적힙니다.
  - 격리된 대화에서는 Codex만 작업 폴더를 엽니다. Gemini와 더한 에이전트는 받은 글만 읽고, 카드에 「파일은 열지 않음」이 적힙니다(12/29).
  - 격리에 든 작업 폴더에서는 Codex와 Claude만 검토합니다. Gemini와 더한 에이전트를 고르면 띄우지 않고 까닭을 알립니다.
  - 답이 6분 안에 오지 않거나, 비었거나, 거절로 끝나면 카드에 오류가 보입니다. 다음 검토는 그 검토가 보지 못한 고친 곳을 다시 읽습니다.
- **주 대화의 한 줄**(12/29): 프로젝트의 주 대화가 연 하위 대화를 검토하면, 함께 부른 검토가 모두 끝난 뒤 주 대화에 한 줄이 남습니다. 줄에는 검토자, 「고칠 것」과 「볼 것」의 수, 「열기」가 있습니다. 주 대화를 깨우지 않고, 주 대화의 에이전트는 다음 차례에 수만 읽습니다.
- **주 대화의 검토**(12/29): 프로젝트의 주 대화를 검토하면, 검토자는 주 대화가 연 하위 대화들의 마지막 보고도 함께 읽고 서로 맞는지 봅니다. 그 검토자의 지난 검토 뒤에 온 보고만 읽고, 카드에 보고의 수가 보입니다.
- **에이전트의 제안**(12/29): 일한 에이전트는 검토나 토론을 카드로 제안합니다. 카드에는 까닭 한 줄과 검토자나 참가자가 있고, 토론이면 물음도 있습니다. 「검토하기」나 「토론 열기」를 누르기 전에는 아무도 부르지 않습니다. 답을 기다리는 카드는 대화마다 하나이고, 새 제안이 앞 카드를 닫습니다. 답한 뒤에는 같은 일로 다시 제안하지 못합니다. 토론이 꺼진 앱에서는 검토만 제안합니다.
- **넘기기**: 넘기기는 검토 글을 입력란에 넣고(보내기 전에 고칠 수 있음), 넘기기 전에는 일한 에이전트가 검토를 보지 않습니다. 넘기기 아이콘은 처음 값(이 대화, 받을 수 없으면 프로젝트의 최근 대화, 없으면 중앙)에 넘깁니다. 옆 ▾ 「받을 대화 고르기」에서 이 대화 · 다른 열린 대화 · 중앙을 고르면 고르자마자 그 대화에 넘깁니다(12/8). 다른 대화로 넘기면 쓰던 글 뒤에 붙이고 그 대화를 엽니다(보내지 않음, 고른 것은 저장하지 않음). 에이전트끼리 저절로 주고받지 않습니다.
- **자동 검토**: 설정 › 에이전트 › 권한과 자동화 범위에서 켜면, 파일을 고친 차례가 끝날 때마다 고른 검토자가 검토 카드를 붙입니다(처음 값 끔, 일한 에이전트는 빠짐).
### 목적
- 쓴 에이전트가 스스로 놓친 것을 다른 에이전트가 찾게 합니다.
### 의도
- 검토자는 읽기만 하고 서로의 검토를 보지 않습니다. 검토를 쓴 에이전트에게 넘길지는 사용자가 정합니다.
### 종결 조건
- 사용자는 다른 에이전트의 검토를 실제 연구에 쓴다.
- 사용자는 에이전트가 고친 것을 다른 에이전트 여럿에게 따로 검토받는다.
- 사용자는 검토 글을 고쳐서 받을 대화에 넘긴다.
### 범위 밖
- 에이전트끼리 검토를 저절로 주고받는 것. 넘기기는 사용자가 합니다.
### 중단 조건
- 사용자가 다른 에이전트의 검토가 찾는 것이 없다고 판단할 때.
### 지킬 것
- 검토자는 늘 읽기 전용입니다.
- 여러 검토자는 서로의 검토를 보지 않고 따로 검토합니다.
- 사용자가 넘기기 전에는 일한 에이전트가 검토를 보지 않습니다. 넘겨도 보내기는 사용자가 합니다.
### 결정
- **Claude가 쓰고 Codex가 검토한다: 대화의 검토 카드.** (2026-11-09)
  - 출처: #402
- **검토자를 여럿 고르면 각자 따로 검토한다(사용자 결정 「여러 에이전트에게 동시 검토」).** (2026-11-23)
- **검토 카드의 넘기기에서 검토 글을 받을 대화를 고른다(처음 값은 이 대화).** (2026-12-01)
  - 출처: #924
- **자동 검토의 검토자를 고른다(처음 값 끔).** (2026-12-01)
  - 출처: #941
- **받을 대화는 고르자마자 넘긴다(넘긴 뒤 그 대화를 여는 것은 그대로).** (2026-12-08)
  - 까닭: 고르고 아이콘을 또 누르는 두 번이 필요 없었다.
  - 출처: #924, 사용자 결정
- **검토를 모든 대화에서 부르고, 하위 대화의 검토는 주 대화에 한 줄로 알린다(깨우지 않는다).** (2026-12-29)
  - 까닭: 고친 곳과 맥락이 하위 대화에 있어, 주 대화에서만 검토하면 다시 옮겨야 한다.
  - 다시 볼 때: 주 대화의 줄이 쌓여 읽기 어려울 때
  - 출처: 명세 168, 사용자 결정
- **검토와 토론은 사용자가 부르고, 에이전트는 카드로 제안만 한다.** (2026-12-29)
  - 까닭: 검토와 토론은 돈과 시간이 들고 글이 다른 회사로 가므로, 부를지는 사용자가 정한다.
  - 다시 볼 때: 사용자가 제안을 거의 다 받아들일 때
  - 출처: 명세 168, 사용자 결정
- **검토자를 모두 풀 수 있고, 고른 검토자가 없으면 「검토하기」를 잠근다.** (2026-12-31)
  - 까닭: 하나를 늘 남기면 마지막 체크가 까닭 없이 잠긴 것으로 보였다.
  - 다시 볼 때: 검토자를 고르지 않아 「검토하기」가 잠긴 까닭을 사용자가 다시 물을 때
  - 출처: 사용자 결정

<!-- en -->
- **Review only** (11/9): ask only for a review with the conversation's review (pick reviewers · "Review" · past reviews) or `/codex` in the input box (Codex only). This is not note review with `/검토`.
- Any agent's conversation can be reviewed (12/29; before, only Claude's). The reviewers are Claude, Codex, Antigravity, Gemini CLI (only with an API key, 12/30) and added agents that are installed and signed in on this computer, without the agent that worked in the conversation. Picking several makes **each picked agent review alone**: each reads the same text and adds its own card (they do not see each other's reviews; the pick is remembered in this browser, 11/23). Every reviewer can be unchecked; with none picked, "Review" is locked (12/31).
- A reviewer is always read-only. It reads the user's first and last requests, the changes since the last review and the last answer, and adds a **review card** to the conversation: per item "Fix" or "Look" with the place, or "Nothing to fix". The card shows the time taken and that the agent that worked does not see it until the user passes it on.
  - Claude reads only the text it is given, without tools. The card says "Opened no files".
  - In an isolated conversation only Codex opens the working folder. Gemini and added agents read only the text they are given, and the card says "Opened no files" (12/29).
  - In a boxed working folder only Codex and Claude review. Gemini and added agents are not started there, and the app says why.
  - When no answer comes within 6 minutes, or it is empty or ends in a refusal, the card shows an error. The next review reads again the changes that review did not see.
- **One line in the main conversation** (12/29): when a conversation opened by the project's main conversation is reviewed, one line is left in the main conversation after all the reviews asked for together end. It shows the reviewers, how many things to fix and to check, and "Open". It does not wake the main conversation; its agent reads only the counts on its next turn.
- **Reviewing the main conversation** (12/29): the reviewer also reads the latest reports of the sub-conversations the main conversation opened and checks that they agree. It reads only reports that came after its own last review, and the card shows how many.
- **An agent's proposal** (12/29): the agent that worked can propose a review or a debate with a card. The card has one line of reason and the reviewers or participants, and the question for a debate. Nobody is called until the user presses "Review" or "Open debate". One card waits per conversation; a new proposal closes the earlier one. After the user answers, the same work cannot be proposed again. When debates are off, only reviews are proposed.
- **Pass on**: passing on puts the review text in the input box (the user can edit it before sending); until then the agent that worked does not see the review. The pass icon passes it to the default (this conversation; if it cannot take it, the project's latest conversation, otherwise Central). Picking this conversation, another open conversation or Central in the ▾ "Choose the conversation" menu next to it passes it there at once (12/8). Passing to another conversation appends it to the text there and opens that conversation (not sent; the pick is not saved). Agents never pass reviews to each other by themselves.
- **Auto review**: turned on in Settings › Agents › Permissions and automation, the chosen reviewers add a review card each time a turn that changed files ends (off by default; the agent that worked is left out).
### Purpose
- Let another agent find what the writing agent missed.
### Intent
- Reviewers only read and do not see each other's reviews. The user decides whether a review goes to the agent that wrote.
### Done when
- The user actually uses reviews by other agents in their research.
- The user has several other agents review an agent's edits separately.
- The user edits a review and passes it to the conversation that should get it.
### Out of scope
- Agents passing reviews to each other by themselves. The user passes them on.
### Stop when
- The user decides reviews by other agents find nothing useful.
### Keep
- A reviewer is always read-only.
- Several reviewers review alone, without seeing each other's reviews.
- The agent that worked does not see a review until the user passes it on. Even then, the user sends it.
### Decisions
- **Claude writes and Codex reviews: a review card in the conversation.** (2026-11-09)
  - Source: #402
- **Several picked reviewers each review alone (user decision "review by several agents at once").** (2026-11-23)
- **Passing a review card on lets the user pick the conversation that gets it (default: this conversation).** (2026-12-01)
  - Source: #924
- **The user picks the reviewers for auto review (off by default).** (2026-12-01)
  - Source: #941
- **Picking the receiving conversation passes the review at once (opening that conversation afterwards stays as it was).** (2026-12-08)
  - Why: picking and then pressing the icon again was one step too many.
  - Source: #924, the user's decision
- **Reviews can be asked for in every conversation, and a review of a sub-conversation leaves one line in the main conversation (without waking it).** (2026-12-29)
  - Why: the edits and their context are in the sub-conversation, so reviewing only in the main one would mean carrying them over.
  - Revisit when: the lines in the main conversation pile up and get hard to read
  - Source: spec 168, the user's decision
- **The user calls reviews and debates; agents only propose them with a card.** (2026-12-29)
  - Why: reviews and debates cost money and time and send text to other companies, so the user decides whether to call them.
  - Revisit when: the user accepts nearly every proposal
  - Source: spec 168, the user's decision
- **Every reviewer can be unchecked, and "Review" is locked while none is picked.** (2026-12-31)
  - Why: always keeping one made the last checkbox look locked for no reason.
  - Revisit when: the user asks again why "Review" is locked with no reviewer picked
  - Source: the user's decision
