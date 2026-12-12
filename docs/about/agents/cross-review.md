---
id: cross-review
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 다른 에이전트의 검토, en: Review by another agent }
goal:
  ko: 사용자는 Claude가 고친 것을 Codex · Gemini에게 읽기 전용으로 검토받고, 검토 글을 골라 받을 대화에 넘긴다.
  en: The user has Codex or Gemini review what Claude changed, read-only, and passes the review to the conversation they choose.
summary:
  ko: Claude가 쓰고 Codex · Gemini가 검토합니다. 검토자는 읽기 전용으로 요청과 고친 곳과 마지막 답을 읽고 검토 카드를 붙이며, 여럿을 고르면 서로 보지 않고 따로 검토합니다. 사용자가 넘기기 전에는 Claude가 검토를 보지 않습니다.
  en: Claude writes and Codex or Gemini reviews. A reviewer reads the requests, the edits and the last answer read-only and adds a review card; with several reviewers each reviews alone without seeing the others. Claude does not see a review until the user passes it on.
code:
  - apps/server/src/agentReviewers.ts
  - apps/server/src/mcpReview.ts
  - apps/web/src/AgentReview.tsx
  - apps/web/src/ReviewPane.tsx
---
<!-- ko -->
- **검토만 맡기기**(11/9): 대화의 검토(검토자 고르기 · 「검토하기」 · 지난 검토)나 입력란의 `/codex`(Codex만)로 검토만 맡깁니다. 노트 검토 `/검토`와 다릅니다.
- 검토에서 Codex · Gemini 중 여럿을 고르면 **고른 에이전트 각각이 따로** 같은 글을 읽고 카드를 하나씩 붙입니다(서로의 검토는 보지 않음, 고른 것은 이 브라우저에 기억, 11/23).
- 검토자는 늘 읽기 전용으로, 사용자의 첫 요청과 마지막 요청, 지난 검토 뒤에 Claude가 고친 곳, Claude의 마지막 답을 읽고 대화에 **검토 카드**를 붙입니다. 카드는 항목마다 「고칠 것」 또는 「볼 것」과 위치이고, 문제가 없으면 「고칠 것 없음」입니다. 카드에 걸린 시간과 「넘기기 전에는 Claude가 보지 않음」이 적힙니다.
- **넘기기**: 넘기기는 검토 글을 입력란에 넣고(보내기 전에 고칠 수 있음), 넘기기 전에는 Claude가 검토를 보지 않습니다. 넘기기 아이콘은 처음 값(이 대화, 받을 수 없으면 프로젝트의 최근 대화, 없으면 중앙)에 넘깁니다. 옆 ▾ 「받을 대화 고르기」에서 이 대화 · 다른 열린 대화 · 중앙을 고르면 고르자마자 그 대화에 넘깁니다(12/8). 다른 대화로 넘기면 쓰던 글 뒤에 붙이고 그 대화를 엽니다(보내지 않음, 고른 것은 저장하지 않음). 에이전트끼리 저절로 주고받지 않습니다.
- **자동 검토**: 설정 › 에이전트 › 권한과 자동화 범위에서 켜면, Claude가 파일을 고친 차례가 끝날 때마다 고른 검토자가 검토 카드를 붙입니다(처음 값 끔, 12/1 전에는 Codex만).
### 목적
- 쓴 에이전트가 스스로 놓친 것을 다른 에이전트가 찾게 합니다.
### 의도
- 검토자는 읽기만 하고 서로의 검토를 보지 않습니다. 검토를 쓴 에이전트에게 넘길지는 사용자가 정합니다.
### 종결 조건
- 사용자는 다른 에이전트의 검토를 실제 연구에 쓴다.
- 사용자는 Claude가 고친 것을 Codex · Gemini에게 따로 검토받는다.
- 사용자는 검토 글을 고쳐서 받을 대화에 넘긴다.
### 범위 밖
- 에이전트끼리 검토를 저절로 주고받는 것. 넘기기는 사용자가 합니다.
### 중단 조건
- 사용자가 다른 에이전트의 검토가 찾는 것이 없다고 판단할 때.
### 지킬 것
- 검토자는 늘 읽기 전용입니다.
- 여러 검토자는 서로의 검토를 보지 않고 따로 검토합니다.
- 사용자가 넘기기 전에는 Claude가 검토를 보지 않습니다. 넘겨도 보내기는 사용자가 합니다.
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

<!-- en -->
- **Review only** (11/9): ask only for a review with the conversation's review (pick reviewers · "Review" · past reviews) or `/codex` in the input box (Codex only). This is not note review with `/검토`.
- Picking several of Codex and Gemini makes **each picked agent review alone**: each reads the same text and adds its own card (they do not see each other's reviews; the pick is remembered in this browser, 11/23).
- A reviewer is always read-only. It reads the user's first and last requests, what Claude changed since the last review and Claude's last answer, and adds a **review card** to the conversation: per item "Fix" or "Look" with the place, or "Nothing to fix". The card shows the time taken and "Claude does not see this until you pass it on".
- **Pass on**: passing on puts the review text in the input box (the user can edit it before sending); until then Claude does not see the review. The pass icon passes it to the default (this conversation; if it cannot take it, the project's latest conversation, otherwise Central). Picking this conversation, another open conversation or Central in the ▾ "Choose the conversation" menu next to it passes it there at once (12/8). Passing to another conversation appends it to the text there and opens that conversation (not sent; the pick is not saved). Agents never pass reviews to each other by themselves.
- **Auto review**: turned on in Settings › Agents › Permissions and automation, the chosen reviewers add a review card each time a Claude turn that changed files ends (off by default; before 12/1 Codex only).
### Purpose
- Let another agent find what the writing agent missed.
### Intent
- Reviewers only read and do not see each other's reviews. The user decides whether a review goes to the agent that wrote.
### Done when
- The user actually uses reviews by other agents in their research.
- The user has Codex and Gemini review Claude's edits separately.
- The user edits a review and passes it to the conversation that should get it.
### Out of scope
- Agents passing reviews to each other by themselves. The user passes them on.
### Stop when
- The user decides reviews by other agents find nothing useful.
### Keep
- A reviewer is always read-only.
- Several reviewers review alone, without seeing each other's reviews.
- Claude does not see a review until the user passes it on. Even then, the user sends it.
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
