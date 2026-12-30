---
id: auto-handling
card: feature
tier: default
status: done
definition: ext/feedback
port: feedback
title: { ko: 에이전트에게 맡기기와 자동 처리, en: Handing to agents and auto handling }
goal:
  ko: 사용자는 피드백을 에이전트에게 맡기거나 저절로 맡겨지게 하고, 여러 맥이 같은 항목을 두 번 맡지 않는 것을 믿는다.
  en: The user hands feedback to agents, or lets it be handed off on its own, and trusts that several Macs never take the same item twice.
summary:
  ko: 앱 저장소가 있는 맥은 피드백 하나에 앱 고치기 대화 하나를 열어 맡깁니다. 자동 처리를 켜면 아무도 맡지 않은 항목을 저절로 맡기고, 여러 기기를 쓰면 서버 한 곳이 맡습니다. 맡음은 개인 저장소에 적어 겹치지 않게 합니다.
  en: A Mac with the app repository opens one app-fix conversation per feedback item and hands it off. With auto handling on, items nobody took are handed off on their own; with several devices one server takes them. Claims are written to the personal repository so nothing overlaps.
code:
  - apps/server/src/agentFeedbackTick.ts
  - apps/server/src/ciShot.ts
  - apps/server/src/zipPick.ts
  - apps/server/src/feedbackClaims.ts
  - apps/server/src/feedbackCloud.ts
  - apps/server/src/feedbackGroups.ts
  - apps/server/src/feedbackPictureCopies.ts
  - apps/server/src/feedbackResultPr.ts
  - apps/server/src/serverRelay.ts
  - apps/server/src/freshFetch.ts
  - apps/web/src/agentSettingsQuery.ts
  - apps/web/src/FeedbackAgentLine.tsx
  - apps/web/src/FeedbackChat.tsx
  - apps/web/src/feedbackChatPart.ts
  - packages/core/src/feedback-lessons.ts
  - packages/core/src/feedback-rest.ts
---
<!-- ko -->
- 앱 저장소가 있는 맥에서는 에이전트 차례인 항목을 에이전트에게 맡깁니다. 맡기면 그 피드백을 맡은 앱 고치기 대화가 열려, 따로 둔 작업 폴더에서 고치고 시험한 뒤 PR을 엽니다.
  - 대화의 첫 지시에는 피드백 글 · 짚은 부위 · 남길 때 그림이 붙어 갑니다. 처리 기록은 그 대화가 앱을 거쳐 적고, 고친 화면이면 CI가 찍은 그림을 남길 때 그림과 함께 전후로 붙입니다. 남길 때 그림이 없으면 「후」 한 장만 붙입니다(12/28). 그 그림을 받지 못하면 처리 기록을 적지 않고 까닭을 나누어 알립니다: CI가 끝나지 않음 · 그림을 내려받지 못함(GitHub의 오류를 함께) · 묶음에 그 이름의 그림이 없음(12/28). CI의 그림 묶음(180MB 남짓)을 통째로 받지 않고 그 그림 한 장의 자리만 읽습니다(12/28: 전에는 묶음을 5분 안에 받지 못해 그림을 붙일 수 없었습니다).
  - 남길 때 그림과 사용자가 그 대화에 붙인 피드백 그림 · 시안은, 앱이 그 대화만의 폴더에 사본을 두고 그 경로를 알립니다(12/28: 전에는 격리된 대화가 읽지 못하는 피드백 폴더의 경로를 받아 그림을 열지 못했습니다).
  - 맡긴 뒤에는 그 대화의 글이 항목의 대화에 주고받은 글과 함께 시각순으로 보입니다(12/2).
  - 자동 처리를 켰으면 항목의 화면이 그 대화를 그대로 보이고, 사용자는 종류를 고르지 않고 거기에 말합니다. 아직 대화가 없으면 첫 글이 대화를 엽니다(12/23). 답을 쓰는 중에 대화가 생기면 쓰던 글은 그 대화의 입력란으로 옮겨집니다. 고른 글을 이 대화에 첨부하면 항목 아래의 입력란이 아니라, 오른쪽 사이드바에 열리는 같은 대화의 입력란에 붙습니다(12/31).
- 피드백 하나에 대화 하나입니다(12/2). 자동 처리 · 중앙 대화 · 직접 맡기기 모두 항목마다 대화를 하나 열고, 처리 기록이 그 항목의 보고서, 대화가 작업 기록입니다. 같은 항목에 코멘트 · 반려 · 진행이 오면 새 대화를 열지 않고 그 항목의 대화가 이어 받습니다.
  - 대화가 일하지 않고 사용자를 기다리면(허락 · 계획 카드, 또는 차례를 마치고 답을 기다림) 「쉼」이고, 쉬는 대화는 동시에 도는 대화 수에 세지 않습니다. 대화 목록에서 차례를 마친 피드백 대화는 「종료」 대신 「쉼」입니다.
  - 11/19–12/2에는 같은 화면의 수정끼리, 질문 · 제안끼리 한 대화에 묶었습니다. 그때 연 묶음 대화는 그대로 읽히고, 각 항목에는 그 대화에서 그 항목 몫만 보입니다(처리 기록이 대화를 마디로 끊음).
  - 여러 대화는 메모리와 CPU에 여유가 있는 만큼 동시에 돌고 나머지는 줄을 섭니다. 같은 항목은 한 대화만 맡습니다.
- 언제 맡기고 언제 합칠지는 설정 › 에이전트 › 앱 피드백에서 정합니다. 자동 처리는 피드백 화면의 「자동 처리」 스위치로도 켜고 끕니다(11/20).
  - 자동 처리를 켜 두면 피드백 · 코멘트 · 답을 저장하는 순간과 1분마다, 아무도 맡지 않은 대기 항목을 맡깁니다(가장 최근에 손댄 항목부터, 동시에 돌 수 있는 대화 수만큼). 스위치를 켜는 순간에도 쌓인 대기를 바로 맡깁니다.
  - 그 항목을 맡았던 대화가 있으면 새 대화를 열지 않고 그 대화에 이어 맡깁니다. 그 대화에서 진행 · 승인 · 반려 · 중단 · 논의를 말하면 에이전트가 화면에서 고른 것처럼 적습니다(11/20).
  - 앞서 올린 PR이 이미 합쳐졌으면 새 PR · CI를 처음부터 보되, 합친 PR은 남겨 둡니다. 새 PR 없이 처리 기록을 적으면 고친 뒤 그림 · PR 번호 · 앱 확인(✓)이 그 PR을 씁니다(12/25: 전에는 처리 기록을 적기 전에 합쳐지면 그 칸들을 적을 수 없었습니다).
  - 앱은 어느 PR이 그 피드백을 고쳤는지 짐작하지 않습니다. 적을 수 있는 번호(이 대화의 PR과 그 항목에 이미 적힌 번호)가 둘 이상이면, 에이전트가 「반영」 답의 첫 줄에 「수정 완료 (#PR)」로 번호를 적어야 합니다. 번호가 없으면 앱은 아무것도 적지 않고, 적을 수 있는 번호를 모두 알려 다시 보내게 합니다. 하나뿐이면 번호가 없어도 됩니다(12/27).
- 설정 › 여러 기기로 쓰기에서 서버로 정한 컴퓨터가 있으면 피드백을 맡는 것은 그 서버뿐입니다(11/21). 다른 컴퓨터에서 맡겨도 서버가 맡고, 다른 컴퓨터의 설정과 「자동 처리」 스위치는 서버의 값을 보이고 바꿉니다.
  - 서버에 닿지 않으면 그렇다고 보이고 값을 바꿀 수 없으며, 그 컴퓨터가 대신 맡지 않습니다.
  - 「자동 처리」 스위치 옆의 글은 서버에 닿지 않은 것, 닿았지만 서버가 오류로 답한 것, 값을 바꾸지 못한 것을 나누어 말하고 「다시 시도」가 있습니다. 서버의 값을 읽지 못한 동안 앱은 20초마다, 그리고 창으로 돌아올 때 다시 읽고, 읽히면 글이 사라집니다. 바꾸지 못한 것은 저절로 다시 하지 않습니다(12/28).
  - 서버의 설정은 물을 때마다 새 연결로 묻습니다. 그래서 노트북이 잠든 동안 끊긴 연결에 걸리지 않습니다. 바로 닿지 못한 읽기는 1.5초 뒤 한 번 더 하고, 바꾸는 요청은 되풀이하지 않습니다. 그래도 실패하면 까닭이 그 컴퓨터의 앱 이력 「오류」에 남습니다(12/28).
  - 서버가 아닌 맥에서 「피드백 돕기」를 켜 두면, 서버의 자리가 찼을 때 서버가 넘치는 항목을 그 컴퓨터에 맡깁니다(한 번에 1–3개, 서버 한 곳이 정함, 11/23). 그 컴퓨터가 3분 넘게 꺼지면 서버가 맡음을 풀고 다시 맡깁니다.
  - 서버를 정하지 않았으면 맥마다 제 값으로 맡고, 여러 맥에서 켜 두면 먼저 맡은 컴퓨터만 맡습니다(맡은 컴퓨터를 개인 저장소에 적어 올립니다).
- 피드백은 맥의 대화만 맡습니다. claude.ai의 정기 작업에 맡기던 「클라우드에서 처리」 스위치는 없앴습니다(12/27 사용자 결정, 아래 11/5 · 11/20의 클라우드 결정을 대신함. 까닭은 [자동으로 하는 일과 알림](#/about/settings/automatic-work)의 결정). 예전에 켜 둔 `feedback/cloud.yaml`은 지우지 않으므로, claude.ai의 옛 정기 작업은 사용자가 지워야 멈춥니다.
- 대화가 처리를 시작하면 그 항목을 맡았다고 `feedback/handoff.yaml`에 적어 올리고, 다른 곳은 그 항목을 건너뜁니다. 맡은 항목에는 누가 언제 맡았는지와 저절로 풀리는 때가 보입니다. 맡은 쪽이 끝내지 못하고 사라져도 세 시간 뒤 풀리고, 기다리지 않으려면 바로 풉니다(11/9).
  - 한 컴퓨터가 맡은 항목은 다른 컴퓨터의 에이전트가 맡지 않습니다(12/27 사용자 결정 「한 컴퓨터가 맡으면 다른 컴퓨터의 에이전트는 맡으면 안되」).
  - 두 곳이 거의 동시에 적으면 먼저 올린 쪽이 맡습니다. 대화가 일하는 동안에는 맡음이 저절로 늘어나, 세 시간이 넘게 걸려도 다른 곳이 맡지 않습니다(12/27).
  - 일하는 중에 새 코멘트가 와도 맡은 곳이 이어 합니다. 앱의 대화는 답을 적은 뒤에도 맡음이 풀릴 때까지(최대 세 시간) 그 항목을 지키고(사용자 결정), 정기 작업 · 앱 밖 에이전트 · 돕는 맥의 맡음은 답을 적은 뒤 사용자가 다시 손대면 끝납니다(12/27).
### 목적
- 쌓인 피드백을 사용자가 하나하나 맡기지 않아도 에이전트가 처리하고, 여러 곳이 같은 항목을 두 번 고치지 않습니다.
### 의도
- 피드백 하나는 대화 하나가 끝까지 맡고, 맡을 곳은 한 곳(서버 · 먼저 맡은 쪽)이 정합니다.
### 종결 조건
- 사용자는 에이전트에게 맡기기와 자동 처리를 실제 연구에 쓴다.
- 사용자는 자동 처리를 켜 두고, 새 피드백이 저절로 대화에 맡겨지는 것을 본다.
- 사용자는 두 컴퓨터를 함께 켜 두어도 한 항목을 한 곳만 맡는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 피드백 확장을 끄기로 할 때.
### 지킬 것
- 같은 항목은 한 대화 · 한 컴퓨터만 맡습니다. 맡음은 개인 저장소에 적습니다.
- 서버를 정했으면 서버에 닿지 않을 때 다른 컴퓨터가 대신 맡지 않습니다.
- 쉬는 대화는 동시에 도는 대화 수에 세지 않습니다.
### 결정
- **피드백 화면에서 앱 고치기 대화에 맡긴다.** (2026-10-22)
  - 출처: #237
- **클라우드 피드백 처리를 앱에서 켜고 끈다.** (2026-11-05)
  - 출처: #371
- **맡음은 세 시간 뒤 저절로 풀리고, 누가 맡았는지와 바로 푸는 것을 보인다.** (2026-11-09)
  - 출처: #398
- **피드백 화면에서 바로 맡기기를 켜고 끈다.** (2026-11-19)
  - 출처: #480
- **대화에서 말한 판정을 화면에서 고른 것처럼 적는다.** (2026-11-20)
  - 출처: #494
- **클라우드 처리가 켜져 있어도 맥의 자동 처리가 돌고, 클라우드가 맡은 항목만 건너뛴다.** (2026-11-20)
  - 출처: #529
- **자동 처리를 켜면 쌓인 대기 피드백을 바로, 자리가 남는 만큼 한 번에 맡긴다.** (2026-11-20)
  - 출처: #550
- **서버를 정하면 피드백 맡기기 · 자동 처리 설정을 서버 한 곳에서 한다.** (2026-11-21)
  - 출처: #552
- **서버의 자리가 차면 넘치는 피드백을 「피드백 돕기」를 켠 맥에 맡긴다.** (2026-11-23)
  - 출처: #643
- **피드백 하나에 대화 하나로 맡기고, 답을 기다리는 피드백 대화는 「쉼」으로 자리를 비운다.** (2026-12-02)
  - 출처: #956

<!-- en -->
- On a Mac with the app repository, an item on the agent's turn is handed to an agent. Handing it off opens an app-fix conversation for that feedback, which fixes and tests it in a separate work folder and opens a pull request.
  - The conversation's first message carries the feedback text, the part the user pointed at and the picture left with it. That conversation writes the handling record through the app, and for a screen fix it attaches the picture CI took next to the one left with the feedback, as before and after. When no picture was left with the feedback, only the "After" picture is attached (12/28). When the picture cannot be fetched, the app does not write the record and says which it was: CI has not finished, the picture could not be downloaded (with GitHub's error), or the set has no picture of that name (12/28). The app reads only the part of CI's picture set (about 180 MB) that holds that one picture, not the whole set (12/28: before, the set did not arrive within 5 minutes and no picture could be attached).
  - For the picture left with the feedback, and the feedback pictures and mockups the user attaches in that conversation, the app puts a copy in that conversation's own folder and gives its path (12/28: before, an isolated conversation got a path in the feedback folder, which it cannot read, and could not open the picture).
  - Once handed off, what that conversation writes shows in the item's conversation, in time order with the replies (12/2).
  - With auto handling on, the item's screen shows that conversation as it is, and the user talks there without picking a kind. When there is no conversation yet, the first message opens one (12/23). When a conversation opens while the user writes a reply, the text moves to that conversation's input.
- One conversation per feedback item (12/2). Auto handling, the central conversation and a direct hand-off all open one conversation per item; the handling record is that item's report and the conversation is the work log. When a comment, a revise or a go-ahead comes in on the same item, its conversation picks it up instead of a new one.
  - A conversation that is not working and waits for the user (an approval or plan card, or its turn is over and it waits for their answer) is "resting", and resting conversations do not count toward the conversations running at once. In the conversation list, a feedback conversation whose turn is over shows "Idle" instead of "Done".
  - From 11/19 to 12/2, fixes on the same screen, and questions and suggestions, were bundled into one conversation. Those bundled conversations still read as before, and each item shows only its own part of that conversation (the handling records cut the conversation into parts).
  - Conversations run at once as far as free memory and CPU allow, and the rest wait. One item goes to only one conversation.
- Settings › Agents › App feedback decides when to hand off and when to merge. Auto handling can also be turned on and off with the "Auto handling" switch on the Feedback screen (11/20).
  - With auto handling on, items nobody has claimed are handed off the moment the user saves feedback, a comment or an answer, and every minute (the most recently touched item first, as many as conversations can run at once). Waiting items are also handed off right away when the user turns the switch on.
  - If a conversation already took that item, it continues there instead of a new one. When the user says Proceed, Approve, Revise, Stop or Discuss in that conversation, the agent records it as if they had chosen it on the screen (11/20).
  - If its earlier pull request is already merged, the new pull request and CI start fresh, but the merged one is kept: a handling record written without a new pull request uses it for the after picture, the PR number and the app check (✓) (12/25: before, if it merged before the record was written, those fields could not be filled).
  - The app does not guess which pull request fixed the feedback. When more than one number can be recorded (the conversation's pull requests and the number already recorded for the item), the agent must name one in the first line of a 반영 answer, "수정 완료 (#PR)". Without a number the app records nothing and lists every number that can be recorded, so the agent sends the answer again. When there is only one, the number may be left out (12/27).
- When a server computer is set in Settings › Use on several devices, only that server takes feedback (11/21). Handing off from another computer hands it to the server, and the settings and the "Auto handling" switch on other Macs show and change the server's value.
  - If the server cannot be reached, that shows, the value cannot be changed, and that computer does not take the feedback instead.
  - The text next to the "Auto handling" switch tells apart a server that cannot be reached, a server that answered with an error, and a value that was not changed, and has "Try again". While the server's value cannot be read, the app reads it again every 20 seconds and when the user comes back to the window, and the text goes away once it is read. A change that failed is not repeated on its own (12/28).
  - Each request for the server's settings uses a new connection, so it does not hang on one that broke while a laptop slept. A read that fails to connect is tried once more after 1.5 seconds; a request that changes something is never repeated. If it still fails, the reason is kept in that computer's app history under errors (12/28).
  - If a Mac that is not the server turns on "Help with feedback", the server hands it the items that overflow its own slots (1–3 at a time, decided by the server alone, 11/23). If that computer is off for more than 3 minutes, the server releases its claims and hands them out again.
  - Without a server, each Mac uses its own value, and with it on in several Macs only the computer that claims an item first takes it (the claiming computer is written to the personal repository).
- Only conversations on the Macs take feedback. The "Handle in the cloud" switch, which gave it to a scheduled task on claude.ai, is gone (12/27 user decision, which replaces the 11/5 and 11/20 cloud decisions below; the reason is in the decisions of [Automatic work and notifications](#/about/settings/automatic-work)). A `feedback/cloud.yaml` left on from before is not deleted, so the old scheduled task stops only when the user deletes it on claude.ai.
- When a conversation starts handling, it writes to `feedback/handoff.yaml` that it took the item and pushes it, and others skip that item. A taken item shows who took it, when, and when the claim lapses. If the taker vanishes before finishing, the claim lapses after three hours; to not wait, the user releases it at once (11/9).
  - An item one computer has claimed is not taken by an agent on another computer (12/27 user decision: "once one computer takes it, agents on other computers must not").
  - When two places write a claim at almost the same time, the one that pushed first has it. While a conversation works, its claim is extended on its own, so no other place takes the item even when the work goes past three hours (12/27).
  - A new comment during the work does not free the item: whoever claimed it carries on. A conversation in the app keeps the item until the claim lapses (three hours at most), also after it has answered (user decision). A claim by the scheduled task, an agent outside the app or a helping Mac ends when the user touches the item again after the answer (12/27).
### Purpose
- Agents handle piled-up feedback without the user handing off each item, and several places never fix the same item twice.
### Intent
- One conversation takes one feedback item to the end, and one place (the server, or whoever claims first) decides who takes it.
### Done when
- The user actually uses hand-off and auto handling in their research.
- The user leaves auto handling on and sees new feedback handed to a conversation on its own.
- The user keeps two computers on and sees each item taken by only one of them.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to turn the Feedback extension off.
### Keep
- One item is taken by only one conversation and one computer. Claims are written to the personal repository.
- When a server is set and cannot be reached, another computer does not take feedback instead.
- Resting conversations do not count toward the conversations running at once.
### Decisions
- **Hand feedback to an app-fix conversation from the Feedback screen.** (2026-10-22)
  - Source: #237
- **Turn cloud feedback handling on and off in the app.** (2026-11-05)
  - Source: #371
- **A claim lapses after three hours, and the screen shows who took it and lets the user release it at once.** (2026-11-09)
  - Source: #398
- **Turn right-away hand-off on and off from the Feedback screen.** (2026-11-19)
  - Source: #480
- **A verdict the user says in the conversation is recorded as if chosen on the screen.** (2026-11-20)
  - Source: #494
- **With cloud handling on, auto handling on the Macs keeps running and skips only items the cloud claimed.** (2026-11-20)
  - Source: #529
- **Turning auto handling on hands off waiting feedback right away, as many as free slots allow.** (2026-11-20)
  - Source: #550
- **With a server set, feedback hand-off and auto handling are set in one place, the server.** (2026-11-21)
  - Source: #552
- **When the server's slots are full, it hands overflowing feedback to a Mac with "Help with feedback" on.** (2026-11-23)
  - Source: #643
- **One conversation per feedback item, and a feedback conversation waiting for the user's answer frees its slot as "resting".** (2026-12-02)
  - Source: #956
