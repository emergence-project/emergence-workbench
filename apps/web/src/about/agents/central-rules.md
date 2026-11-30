---
id: central-rules
title: { ko: 중앙이 하는 것과 남기는 것, en: What Central does and leaves to you }
summary:
  ko: 중앙이 스스로 답하고 맡기는 것과 사용자에게 남기는 것은 표 하나(일반 허락 · 크리티컬 · 계획 승인과 시안 · PR 합치기 · 다시 시작 · 승인 전달 · 화면 · 새 대화 · 백그라운드)이고, 중앙과 하위 대화의 안내는 이 표에서 만듭니다. 새 앱 고치기를 열기 전에 같은 파일의 열린 대화와 3일 안에 합친 PR을 보고, 첫 지시에 그 파일의 소개 절을 붙입니다. 의도 장부의 결정은 바꾸거나 끝낼 수 있습니다.
  en: What Central answers and hands off itself and what it leaves to you is one table (ordinary permissions, critical ones, plan approval and mockups, merging, restarting, passing on approval, screens, opening conversations, background agents), and Central's and sub-conversations' instructions are built from it. Before opening an app fix it checks open conversations and pull requests merged in the last 3 days on the same files, and the first message carries those files' About sections. Ledger decisions can be replaced or ended.
code:
  - apps/server/src/centralRules.ts
  - apps/server/src/centralBrief.ts
  - apps/server/src/centralOpen.ts
  - apps/server/src/agentCentralReview.ts
  - apps/server/src/agentMockupAsk.ts
  - apps/server/src/agentMockupChats.ts
  - apps/server/src/agentRelay.ts
mcp: [chat_open, chat_answer, chat_send, mockup_ask]
---
<!-- ko -->
- **중앙의 표**(11/30): 중앙이 일을 어떻게 나누는지 한 표에 둡니다. 중앙의 안내문과 중앙이 연 앱 고치기의 안내는 이 표에서 만들어져 서로 다르게 적히지 않습니다. 표는 안내이고, 실제로 막는 것은 허락 판정(크리티컬 목록)입니다.
  - 일반 허락 → 중앙이 사용자 말을 근거로 답합니다(11/23).
  - 계획 승인 · 화면 시안 → 사용자만(11/30 바뀐 규칙). 앱이 중앙의 답(`chat_answer`)을 거절하고, 중앙은 처음 요청을 근거로 대신 진행을 주지 않고 「지금 확인할 것」으로 알립니다. 작업 현황에서는 내 차례에 「계획 기다림 (사용자)」 · 「시안 기다림 (사용자)」로 보이고 정체로 치지 않습니다.
  - 크리티컬(squash가 아닌 합치기 · main에 바로 푸시 · 앱 다시 시작 · 지우기 · 외부로 내보내기 · git 내부 · 노트 변경 확정 · 돈 · 계정) → 사용자. 판정이 쓰는 목록을 그대로 읽습니다.
  - PR 합치기 → CI가 초록이면 하위 대화가 합칩니다. CLAUDE.md 고위험 영역을 고친 PR은 곧바로 합치지 않습니다(11/30 바뀐 규칙): 하위 대화는 검토와 브리핑이 필요하다고 보고하고, 중앙이 독립 검토(깊은 검토, 권한 · 명령 판정이면 main과 판정을 나란히 견주기)를 맡겨 CI · 찾은 것 · 고친 것을 PR 설명에 적게 한 뒤 사용자에게 네 가지(바꾼 것 · 검토가 찾고 고친 것 · 남은 위험 · 하지 않은 시험)로 짧게 알립니다. 사용자가 브리핑 뒤 자기 말로 승인하면(앞선 요청이나 옮긴 말이 아니라) 하위 대화나 중앙이 합칩니다. 깊은 검토로 보류된 PR은 검토가 끝날 때까지 합치지 않습니다. 고위험 목록은 표의 한 곳에서 읽고 CLAUDE.md의 목록과 같은지 시험이 봅니다.
  - 앱 다시 시작 → 앱이 쉬는 틈에 저절로. 중앙은 하지 않습니다.
  - 승인 전달 → 중앙이 사용자 대신 허락 카드를 거절하며 한 말도 에이전트에게는 중앙의 말로 갑니다. 중앙은 사용자 말을 하위 대화에 「승인」으로 옮기지 않고 말 그대로 보냅니다. 둘 이상으로 읽히면 먼저 묻습니다. 중앙이 보낸 말(`chat_send`, `chat_open`의 첫 지시)은 하위 대화에 사용자 말풍선과 같은 모양으로 왼쪽에 「중앙이 전함 · 시각」을 달고 보이고(되돌리기는 없음), 에이전트에게는 「[중앙이 전함]」과 사용자의 승인이 아니라는 줄이 붙어 갑니다. 검토 · 곁 질문 · 방 · 토론 · 이어 받기 · 다시 켠 뒤 이어 가기처럼 다른 모델에게 넘기는 글에서도 사용자 말이 아니라 중앙이 전한 말로 적힙니다.
  - 화면이 바뀌는 일 → 하위 대화가 시안을 만들고 **시안 카드**(`mockup_ask`)를 열어 답을 기다립니다(11/30). 카드는 계획 카드처럼 입력란 위에 「시안」 머리와 주황 점, 시안 그림, 「어느 시안으로 만들까요? 이 카드는 사용자만 답합니다」, 안마다 「A로 진행」(안이 하나면 「진행」)과 「아니요, 이렇게 바꿔서…」를 보이고, 답하면 「시안 · A로 진행 · 사용자 · 21:42」 한 줄로 접힙니다. 에이전트는 고른 안과 한 말을 받아 그것을 만들거나 시안을 고쳐 다시 묻습니다. 답은 꼭 한 번 갑니다: 기다리는 에이전트가 바로 읽고, 읽지 못하면(차례가 먼저 끝남 · 에이전트가 닫힘 · 앱이 다시 켜짐) 같은 세션에 새 말로 갑니다. 카드는 그동안 열려 있고, 카드를 남기고 끝난 차례는 보고를 부탁받지 않고 중앙은 「시안 기다림 (사용자)」으로 깨어납니다. 피드백 대화의 한 차례 한도도 카드를 기다리는 동안은 멈추지 않습니다. 차례를 멈추면(쉬는 대화도) 카드는 답 없이 닫히고, 쉬는 대화에서 할 말 없이 「아니요」를 누르면 차례를 열지 않고 「닫음」으로 접힙니다. 멈추거나 보관하면 기다리던 답 보내기도 거두고, 그 답은 다음 차례가 읽습니다. 중앙이 연 앱 고치기 · 피드백 대화의 안내에 들어가고, 안내의 「이 차례에 끝내라」도 시안 카드를 기다릴 때는 빼 둡니다.
  - 새 대화 열기 → 같은 일 · 같은 파일의 열린 대화가 있으면 거기로, 같은 화면을 최근 합친 PR이나 결정이 있으면 먼저 묻고, 아니면 새로. 피드백은 한 건에 대화 하나.
  - 백그라운드 에이전트 → 중앙은 읽기만 하는 Explore 유형만 씁니다(작업 현황 「백그라운드」에 보임). 바꾸는 일은 하위 대화로.
- 표가 정한 것도 사용자나 새 장부 항목이 달리 말하면 새 말을 따르고 표가 낡았다고 알립니다. 크리티컬 · 계획 승인과 시안 · 승인 전달 세 줄만은 표를 고쳐야만 바뀝니다.
- **열기 전 겹침**(11/30): 중앙이 앱 고치기를 열 때 고칠 파일(`chat_open`의 `files`, 또는 맡긴 글에 적힌 저장소 경로)을 같은 파일을 바꾸는 열린 앱 고치기 대화와, 최근 3일 안에 합친 커밋(이 컴퓨터의 git 기록, 네트워크 없이)과 견줍니다. 겹치면 열지 않고 그 대화 · PR 번호를 중앙에게 돌려주어 사용자에게 먼저 묻게 하고, 사용자가 그래도 열라고 하면 `overlapOk`로 엽니다. 급한 앱 고치기(`urgent`, 앱이 멈춤)는 합친 PR을 묻지 않고(방금 합친 PR이 앱을 망가뜨렸을 수 있어서) 열린 대화와의 겹침만 봅니다. 합치지 않고 닫은 PR의 대화는 보관해야 빠집니다.
- **첫 지시에 붙는 것**(11/30): 그 파일을 구현으로 적은 소개 절의 요약 · 지킬 것(앱 고치기 대화의 소개 건네기와 같은 계산)과, 그 절 이름 · 파일 이름을 말하는 의도 장부 항목이 첫 지시 뒤에 붙습니다. 대화 화면의 첫 말은 맡긴 글 그대로입니다.
- **의도 장부의 끝냄**(11/30): 결정이 바뀌면 새 말을 「바꾸기」(`replaces`)로 더해 옛 항목에 「대체됨」이, 새 규칙 없이 더는 기준이 아니면 끝낸 사용자의 말을 「끝냄」(`ends`)으로 더해 옛 항목에 「끝남」이 붙습니다. 지우지는 않고, 대체됨 · 끝남 항목과 끝낸 말은 중앙이 보는 장부와 새로 시작 요약에서 빠집니다. 장부는 개인 저장소로 다른 맥(옛 버전일 수 있음)과 함께 쓰므로 장부 파일의 모양은 그대로 두고(끝난 항목은 「대체됨」 칸에), 어느 말이 「끝냄」인지만 옆 파일 `agent/central-decisions-ended.json`에 둡니다. 옛 버전은 끝난 항목을 대체된 것으로 읽습니다.
### 지킬 것
- 중앙 안내의 그 부분은 표에서만 만듭니다. 안내문에 같은 규칙을 따로 적지 않습니다.
- 표는 안내일 뿐입니다. 사용자 승인 없이 고위험 PR을 합치지 못하게 막는 코드는 아직 없습니다(판정 파일은 고위험 영역). 계획 · 시안 카드는 막습니다: 중앙의 `chat_answer`가 409로 거절됩니다.
- 시안 카드에 답하기 전에 화면 파일을 고치지 못하게 막지는 않습니다(안내만, 11/30 시안 C의 막기는 하지 않음).
### 결정
- 2026-11-30 중앙의 안내 · 크리티컬 목록 · 의도 장부가 서로 달라 중앙이 그때그때 다르게 움직였다. 표 하나로 모으고 안내를 표에서 만든다. 계획 승인은 중앙에 둔다.
- 2026-11-30 피드백은 한 건에 대화 하나(예전 안내의 「묶음 하나에 대화 하나」를 지움).
- 2026-11-30 (사용자 결정, 시안 C-B-B) 중앙이 보낸 말은 사용자 말풍선과 같은 부품을 왼쪽에 「중앙이 전함」으로(새 모양을 만들지 않음). 계획 승인과 화면 시안은 사용자만 답한다: 시안은 시안 카드로 묻고, 중앙은 두 카드에 답하지 못한다. 위의 「계획 승인은 중앙에 둔다」를 바꿨다.
- 2026-11-30 고위험 PR은 「사용자가 합침」에서 「독립 검토 뒤 브리핑하고, 사용자 승인으로 에이전트가 합침」으로 바뀌었다(#874). 표의 합치기 줄을 그대로 맞췄다.

<!-- en -->
- **Central's table** (11/30): how Central divides the work is one table. Central's instructions and the instructions of the app fixes it opens are built from it, so they cannot say different things. The table instructs; what actually blocks is the permission check (the critical list).
  - Ordinary permissions → Central answers from what you asked (11/23).
  - Plan approval and screen mockups → you only (rule changed 11/30). The app refuses Central's answer (`chat_answer`); Central never gives the go-ahead from the original request and tells you to look at it instead. Work status shows them under your turn as "Waits for your plan approval" and "Waits for your mockup choice", never as stalled.
  - Critical ones (merging other than by squash, pushing straight to main, restarting the app, deleting, sending outside, git internals, committing note changes, money and accounts) → you. It reads the same list the permission check uses.
  - Merging a pull request → the sub-conversation merges it once CI is green. A pull request that touches a CLAUDE.md high-risk area is not merged right away (rule changed 11/30): the sub-conversation reports that it needs review and a briefing; Central has an independent review run (deep review; for permission and command judging, verdicts compared side by side with main), has CI, findings and fixes written in the pull request description, and briefs you in four short points (what changed, what review found and fixed, remaining risk, tests not done). Once you approve it in your own words after the briefing (not an earlier request or relayed words), the sub-conversation or Central merges it. A pull request held by a deep review is not merged until the review ends. The high-risk list is read from one place in the table, and a test checks it matches CLAUDE.md.
  - Restarting the app → the app does it by itself when idle. Central never does.
  - Passing on approval → when Central declines a permission card for you, the agent reads the note as Central's words. Central never turns your words into an "approval" for a sub-conversation; it sends them as they are, and asks first when they can be read two ways. What Central sends (`chat_send`, and the task of `chat_open`) shows in the sub-conversation as the same bubble as yours, on the left under "Relayed by Central · time" (no rewind), and reaches the agent headed 「[중앙이 전함]」 with a line that it is not your approval. Texts handed to other models (review, side question, room, debate, carry-over, resume after a restart) label it as relayed by Central, not as yours.
  - Work that changes a screen → the sub-conversation makes a mockup and opens a **mockup card** (`mockup_ask`) and waits for its answer (11/30). Like the plan card it sits above the input: a "Mockup" head with the orange dot, the mockup pictures, "Which mockup should it build? Only you can answer this card", one "Go with A" per option (a single "Go ahead" for one) and "No, change it like this…"; once answered it folds to one line "Mockup · Go with A · You · 21:42". The agent gets the chosen option and your words, then builds it or revises the mockup and asks again. The answer reaches the agent exactly once: the waiting agent reads it, or if it cannot (the turn ended first, the agent closed, the app restarted) it goes to the same session as a new message. The card stays open meanwhile; a turn that ends with it open is not asked for a report, and Central wakes with "Waits for your mockup choice". The per-turn limit of feedback conversations does not stop a turn waiting on the card. Stopping the turn (also on an idle conversation) closes the card unanswered, and "No" without a note on an idle conversation folds it to "Closed" without starting a turn. A stop or archive also cancels a pending delivery; that answer comes with the next turn. This is in the instructions of the app fixes and feedback conversations Central opens, and their "finish in this turn" line leaves out waiting on a mockup card.
  - Opening a conversation → an open one on the same work or files gets it; when a recently merged pull request or a decision covers the same screen, Central asks first; otherwise a new one. Feedback: one conversation per item.
  - Background agents → Central uses only the read-only Explore type (shown under Background in Work status). Changes go to a sub-conversation.
- When you or a newer ledger entry say otherwise, the newer words win and Central tells you the table is out of date. Only the critical, plan-approval-and-mockups and passing-on-approval rows change only in the table.
- **Overlap before opening** (11/30): when Central opens an app fix, the files it will change (`files` of `chat_open`, or repository paths written in the task) are compared with open app fixes changing the same files and with commits merged in the last 3 days (this computer's git history, no network). On overlap it does not open and returns those conversations and pull request numbers so Central asks you first; if you still want it, Central opens it with `overlapOk`. An urgent app fix (`urgent`, the app is stuck) skips the merged check (a just-merged pull request may be what broke the app) and checks only open conversations. A conversation whose pull request was closed unmerged drops out only once archived.
- **What the first message carries** (11/30): the summary and Keep lines of the About sections that list those files (the same computation that hands About sections to app fixes), and the intent ledger entries that name those sections or files, after the task. The conversation screen shows the task as written.
- **Ending a ledger decision** (11/30): when a decision changes, the new words are added with "replaces" (`replaces`) and the old entry is marked replaced; when it no longer holds without a new rule, your words ending it are added with "ends" (`ends`) and the old entry is marked ended. Nothing is deleted; replaced and ended entries and the ending words drop out of the ledger Central sees and of the fresh-start summary. The ledger is shared with other Macs (possibly older app versions) through the personal repository, so its file keeps the old shape (an ended entry is written as replaced) and only which words ended something sits in a side file, `agent/central-decisions-ended.json`. Older versions read an ended entry as replaced.
### Keep
- That part of Central's instructions is built only from the table. Do not write the same rule separately in the brief.
- The table only instructs. No code yet blocks merging a high-risk pull request without your approval (the permission files are a high-risk area). Plan and mockup cards are enforced: Central's `chat_answer` is refused with 409.
- Nothing blocks editing screen files before the mockup card is answered (instructions only; option C of the 11/30 mockups, blocking, is not done).
### Decisions
- 2026-11-30 Central's instructions, the critical list and the intent ledger disagreed, so Central behaved differently each time. One table, and the instructions are built from it. Plan approval stays with Central.
- 2026-11-30 Feedback: one conversation per item (the old "one conversation per group" line is gone).
- 2026-11-30 (your decision, mockups C-B-B) What Central sends is the same bubble as yours, on the left under "Relayed by Central" (no new style). Plan approval and screen mockups are yours alone: a mockup is asked with a mockup card, and Central cannot answer either card. This replaces "plan approval stays with Central" above.
- 2026-11-30 High-risk pull requests changed from "you merge them" to "independent review, then a briefing, then the agent merges on your approval" (#874). The table's merge row follows it.
