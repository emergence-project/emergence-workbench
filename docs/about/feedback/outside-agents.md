---
id: outside-agents
card: feature
tier: default
status: done
definition: layout/feedback
port: feedback
mcp: [feedback_turns, feedback_read, feedback_answer, feedback_release]
title: { ko: 앱 밖 에이전트의 피드백 처리, en: Feedback handling by agents outside the app }
goal:
  ko: 사용자는 앱 밖의 에이전트(터미널의 Claude Code 등)와 함께 피드백을 처리하고, 그 대화에서 끝낸 것은 다시 승인하지 않는다.
  en: The user handles feedback together with an agent outside the app (Claude Code in a terminal and so on), and what they closed in that conversation does not need approval again.
summary:
  ko: 앱 MCP를 붙인 앱 밖 에이전트는 도구 셋으로 피드백 차례를 보고, 한 항목을 맡고, 처리 기록을 앱이 대신 적게 합니다. 사용자와 함께 결과까지 보고 끝낸 처리는 「대화에서 확인함」으로 닫힙니다.
  en: An agent outside the app with the app MCP uses three tools to see the feedback turns, take one item, and have the app write the handling record. Handling the user saw through to the result together is closed as "Confirmed in chat".
code:
  - apps/server/src/mcpChats.ts
  - apps/server/src/routes/feedback.ts
  - apps/server/src/feedbackClaims.ts
  - packages/core/src/feedback-buckets.ts
---
<!-- ko -->
- 앱 밖에서 앱 MCP를 붙인 에이전트는 셸 명령 대신 도구 셋으로 피드백을 처리합니다(12/1). `feedback_turns`가 에이전트 차례 목록을, `feedback_read`가 한 항목 전문을 보이고 `take`로 그 항목을 맡으며, `feedback_answer`가 처리 기록을 앱이 대신 적게 합니다. 출력이 짧고 정해져 있고, 명령마다 허락을 묻지 않습니다.
- 맡기는 `pnpm agent:feedback`과 같은 `handoff.yaml` · 같은 기본 이름을 씁니다. 처리 기록을 적기 직전에 한 번 더 맡아, 다른 이름이나 앱의 대화가 맡은 항목에는 아무것도 적지 않습니다.
- 반대로 앱 밖 에이전트가 맡은 항목은 개인 저장소가 없어도 앱의 바로 맡기기 · 직접 맡기기 · 중앙이 건너뜁니다. 맡음을 풀면 다시 맡길 수 있습니다.
- 처리하지 않고 끝낼 때는 `feedback_release`로 그 이름의 맡음을 풉니다(12/8, `pnpm agent:feedback --release`와 같음). `key`를 주면 그 항목만, 없으면 그 이름의 맡음을 모두 풉니다. 다른 이름이나 앱 대화가 맡은 것은 그대로입니다. 이 컴퓨터의 대화가 맡은 항목은 이름이 같아도 두고, 컴퓨터 이름(앱 대화가 맡을 때 쓰는 이름)은 받지 않습니다. 개인 저장소가 있으면 먼저 받은 뒤 풀고 올립니다.
- 판정 · 시안 · 고친 뒤 그림은 이 도구로 적지 않습니다. 그것은 피드백 화면과 앱 안 대화의 몫입니다. 중앙 대화는 목록 · 읽기만 하고 처리는 하위 대화에 맡기며, 앱 안 피드백 대화는 차례 목록(12/8) · 읽기와 자기 처리 기록 도구를 씁니다. 앱 안 피드백 대화는 앱이 맡긴 제 항목만 처리하므로 맡기 · 풀기 도구가 없습니다.
- 에이전트 도구 `pnpm agent:feedback`은 맡기 전에 개인 저장소를 받습니다(12/1). 뒤처진 것이 없으면 받지 않고, 아직 올리지 않은 합치기 커밋이 있으면 앱처럼 합치기로, 없으면 rebase로 받습니다. 받기가 부딪히면 그만두고 저장소를 받기 전 그대로 돌려놓은 뒤 맡지 못했다고 알립니다. 이미 진행 중인 합치기 · rebase에는 손대지 않습니다.
- 대화에서 함께 끝낸 처리(12/1): 사용자가 직접 연 대화에서 에이전트와 함께 고치고 결과(그림 · 브리핑)까지 보고 끝낸 피드백은 피드백 화면이 승인을 다시 묻지 않습니다.
  - 에이전트가 처리 기록에 `confirmed: <시각>`을 함께 적으면 그 항목은 사용자 차례가 아니라 「끝남」에 들고, 레일의 주황 수에도 세지 않습니다. 보고서에는 「대화에서 확인함 · 시각」이 붙고 처리 내용은 그대로 남습니다.
  - 마음이 바뀌면 의견을 보내 다시 엽니다. 사용자의 판정 파일에는 아무것도 적히지 않았으므로 여느 결과 답과 같습니다.
  - 차례 계산은 `packages/core/src/feedback-buckets.ts`의 `confirmedInChat`입니다. 규칙은 「피드백 처리 규칙」 절에 있습니다.
### 목적
- 앱 밖에서 일하는 에이전트도 앱과 같은 차례 · 맡음 · 처리 기록으로 피드백을 처리합니다.
### 의도
- 앱 밖 에이전트는 정해진 도구로만 처리 기록을 쓰고, 사용자가 대화에서 이미 확인한 것은 다시 묻지 않습니다.
### 종결 조건
- 사용자는 앱 밖 에이전트의 피드백 처리를 실제 연구에 쓴다.
- 사용자는 터미널의 에이전트가 피드백 하나를 맡아 처리 기록을 적는 것을 피드백 화면에서 본다.
- 사용자는 대화에서 함께 끝낸 피드백이 「끝남」에 든 것을 본다.
### 범위 밖
- 판정 · 시안 · 고친 뒤 그림을 이 도구로 적는 것. 피드백 화면과 앱 안 대화가 맡습니다(12/1).
### 중단 조건
- 앱 밖 에이전트로 피드백을 처리하지 않게 될 때.
### 지킬 것
- 처리 기록을 적기 직전에 다시 맡아, 남이 맡은 항목에는 적지 않습니다.
- 에이전트는 사용자가 그 대화에 있었고, 결과를 보았고, 합쳐졌고, 남은 물음이 없을 때만 `confirmed`를 적습니다.
- 앱이 저절로 맡긴 피드백 대화 · 중앙 대화 · 정기 작업은 `confirmed`를 쓰지 못합니다. 사용자가 아직 확인하지 않은 「중앙 대화가 남긴 글」은 이 칸이 있어도 닫히지 않습니다.
- `pnpm agent:feedback`은 받기가 부딪히면 저장소를 받기 전 그대로 돌려놓습니다.
### 결정
- **앱 밖 대화에서 사용자와 함께 끝낸 피드백은 승인을 다시 묻지 않고 닫는다.** (2026-12-01)
  - 출처: #898
- **앱 밖 에이전트도 MCP 도구로 피드백 차례를 보고 맡고 처리 기록을 적는다.** (2026-12-01)
  - 출처: #926
- **앱 밖 에이전트에게 맡음 풀기 도구(`feedback_release`)를, 앱 안 피드백 대화에 차례 목록(`feedback_turns`)을 준다.** (2026-12-08)
  - 까닭: 맡음을 풀려면 셸 명령을 따로 돌려야 했고, 피드백 대화는 함께 볼 항목을 셸 없이 보지 못했다.
  - 출처: #926, 사용자 결정
- **`pnpm agent:feedback`은 개인 저장소를 받을 때 합치기 커밋이 있으면 합치기로 받는다.** (2026-12-01)
  - 까닭: 늘 rebase로 받아 합치기 커밋이 쌓인 이력에서 실패하고 저장소가 rebase 도중인 채 남았다.

<!-- en -->
- An agent that connects the app MCP from outside the app handles feedback with three tools instead of shell commands (12/1). `feedback_turns` lists the agent's turn, `feedback_read` shows one item in full and takes it with `take`, and `feedback_answer` has the app write the handling record. The outputs are short and fixed, and there is no permission prompt per command.
- Taking uses the same `handoff.yaml` and the same default name as `pnpm agent:feedback`. The tool takes the item again right before writing, so it writes nothing on an item another name or an app conversation took.
- In turn, an item an outside agent took is skipped by the app's right-away hand-off, direct hand-off and Central, even without a personal repository. Release the claim to hand it off again.
- When it ends without handling, the agent releases what its name took with `feedback_release` (12/8, the same as `pnpm agent:feedback --release`). With `key` only that item is released; without it, every item taken under that name. Items another name or an app conversation took stay. Items that a conversation on this computer holds stay even under the same name, and a computer name (the name app conversations take items under) is refused. When there is a personal repository, the app pulls first, then releases and pushes.
- Verdicts, mockups and after pictures are not written with these tools. They belong to the Feedback screen and to conversations in the app. The central conversation only lists and reads and hands the handling to sub-conversations; feedback conversations in the app use the turn list (12/8), reading and their own handling-record tool. A feedback conversation in the app handles only the items the app gave it, so it has no take or release tool.
- The agent tool `pnpm agent:feedback` pulls the personal repository before taking an item (12/1). It skips the pull when nothing is behind, pulls by merge like the app when there are unpushed merge commits, and by rebase otherwise. If the pull conflicts, it gives up, puts the repository back as it was before the pull, and reports that it could not take the item. It does not touch a merge or rebase already in progress.
- Handled and closed together in a conversation (12/1): feedback that the user and an agent fixed in a conversation the user opened themselves, where they already saw the result (pictures, briefing), is not put up for approval again on the Feedback screen.
  - When the agent also writes `confirmed: <time>` in the handling record, the item goes to Done instead of the user's turn and is not counted in the rail's orange number. The report gets "Confirmed in chat · time", and the handling stays as it is.
  - If the user changes their mind, they send a reply to reopen it. Nothing was written to the user's verdict file, so it behaves like any reported result.
  - The turn calculation is `confirmedInChat` in `packages/core/src/feedback-buckets.ts`. The rule is in the section "Feedback handling rules".
### Purpose
- Agents that work outside the app handle feedback with the same turns, claims and handling records as the app.
### Intent
- Agents outside the app write handling records only through fixed tools, and what the user already confirmed in a conversation is not asked again.
### Done when
- The user actually uses feedback handling by agents outside the app in their research.
- The user sees on the Feedback screen an agent in a terminal take one item and write its handling record.
- The user sees feedback they closed together in a conversation listed under Done.
### Out of scope
- Writing verdicts, mockups or after pictures with these tools. The Feedback screen and conversations in the app do that (12/1).
### Stop when
- The user no longer handles feedback with agents outside the app.
### Keep
- Take the item again right before writing the handling record, so nothing is written on an item someone else took.
- An agent writes `confirmed` only when the user was in that conversation, saw the result, the change was merged, and no question is left.
- Feedback conversations the app started on its own, the central conversation and scheduled tasks cannot write `confirmed`. Text left by the central conversation that the user has not confirmed yet does not close even with that field.
- When its pull conflicts, `pnpm agent:feedback` puts the repository back as it was before the pull.
### Decisions
- **Feedback the user closed together with an agent in a conversation outside the app closes without asking for approval again.** (2026-12-01)
  - Source: #898
- **Agents outside the app also see the feedback turns, take items and write handling records with MCP tools.** (2026-12-01)
  - Source: #926
- **Agents outside the app get a release tool (`feedback_release`), and feedback conversations in the app get the turn list (`feedback_turns`).** (2026-12-08)
  - Why: releasing a claim needed a separate shell command, and feedback conversations could not see related items without the shell.
  - Source: #926, the user's decision
- **When `pnpm agent:feedback` pulls the personal repository and there are merge commits, it pulls by merge.** (2026-12-01)
  - Why: it always rebased, which failed on a history with merge commits and left the repository in the middle of a rebase.
