---
id: background-work
card: feature
tier: core
status: active
definition: layout/agents
component: 백그라운드 일
title: { ko: 백그라운드 일, en: Background work }
goal:
  ko: 사용자는 에이전트가 뒤에서 돌리는 하위 에이전트와 명령이 무엇이고, 허락을 기다리는지, 끝났는지를 작업 현황 한 곳에서 본다.
  en: The user sees in one place, Work status, which sub-agents and commands the agent runs in the background, and whether they wait for permission or have finished.
summary:
  ko: 에이전트 대화의 작업 현황에 하위 에이전트와 뒤에서 도는 명령 · 모니터가 한 줄씩 보입니다. 허락을 기다리면 「답하기」로 답할 카드에 넘기고, 끝나면 결과 한 줄, 도는 일은 그 일만 멈출 수 있습니다.
  en: An agent conversation's Work status lists sub-agents and background commands and monitors, one row each. A row waiting for permission sends the user to its card with Answer, a finished row shows a one-line result, and the user can stop just one running job.
code:
  - apps/web/src/AgentJobs.tsx
  - apps/web/src/backgroundJobs.ts
  - apps/server/src/agentJobs.ts
  - apps/server/src/agentAlarm.ts
  - packages/core/src/contract/agentAlarm.ts
---
<!-- ko -->
- 에이전트가 하위 에이전트(Agent 도구)를 띄우거나 명령 · 모니터를 뒤에서 돌리면 **작업 현황**의 **백그라운드 n**에 한 줄씩 보입니다(11/30 피드백 안 A). 줄은 종류(하위 에이전트면 그 종류도) · 이름 · 걸린 시간과 상태입니다.
  - 차례는 허락을 기다리는 것 → 도는 것(먼저 시작한 것이 위) → 끝난 것(최근에 끝난 것이 위)이고, 끝난 일은 셋까지 보이고 나머지는 「끝난 일 n개 더 보기」로 엽니다.
  - 상태는 허락 기다림(사용자 차례) · 도는 중 · 끝남 · 멈춤 · 실패입니다.
- **허락을 기다리는 일**: 하위 에이전트 안에서 명령 허락을 물으면 그 줄에 도구와 명령 머리, 「답하기」가 보입니다. 「답하기」는 입력란 위 답할 카드의 그 카드로 넘깁니다. 허락 화면은 그 카드 하나뿐입니다.
- 각 줄의 설명 한 줄은 명령이면 명령 줄(첫 줄), 끝난 일이면 결과 한 줄(실패면 그 까닭), 하위 에이전트가 돌면서 진행 한 줄을 보내면 그것입니다.
- 도는 일의 ×는 **그 일만** 멈춥니다. 대화의 차례와 다른 일은 그대로입니다. 에이전트가 닫힌 뒤(쉬다 닫힘 · 앱이 다시 켜짐)에는 돌던 일이 함께 끝나 「멈춤」이 됩니다.
- 백그라운드 명령은 차례가 끝나도 살아 있고, 끝나면 에이전트가 이어서 일합니다. 그동안 대화는 「작업 중 · 백그라운드 명령 n개」입니다(11/21).
- **확인 예약**(12/23 피드백): 오래 걸리는 계산은 에이전트가 기다리지 않습니다. 에이전트는 예상 시간과 확인할 것을 앱에 적고(`wake_later`) 차례를 끝냅니다. 그 시각이 되면 앱이 대화를 깨워 확인하게 하고, 아직 돌면 에이전트가 다시 예약합니다.
  - 예약은 「확인 예약 · 16:30」 한 줄로 보이고, ×가 예약을 지웁니다. 계산은 멈추지 않습니다.
  - 대화마다 하나이고, 5분에서 7일까지입니다. 새로 예약하면 앞의 것을 바꿉니다. 중앙 대화와 토론방에는 없습니다.
  - 예약은 대화 파일에 남습니다. 앱이 꺼진 사이 지난 예약은 앱이 켜진 뒤 깨웁니다.
  - 일하는 중이거나 답할 카드가 있거나 사용자가 멈춘 대화는 깨우지 않고, 그 상태가 풀린 뒤 깨웁니다. 보관하면 예약을 지웁니다.
  - 사용자의 말 없이 20번까지만 이어서 깨웁니다.
  - 깨우는 글을 보내지 못하면 예약 줄에 그 까닭을 적고 30초 뒤 다시 보냅니다. 5번 못 보내면 예약을 「실패」로 닫고 까닭을 남깁니다.
- 앞에서 도는 보통 명령(끝날 때까지 기다리는 셸 명령)은 대화의 단계 줄로 보이고 여기에는 넣지 않습니다. 뒤로 보내면 여기에 옵니다. 무엇이 도는지 알 수 없는 실행기(Codex 등)는 예전처럼 「백그라운드 명령 n개가 도는 중」 한 줄입니다.
- 서버는 Claude Agent SDK가 알리는 일 사건(task_started · task_updated · task_progress · task_notification · background_tasks_changed)과 허락 요청의 하위 에이전트 id로 대화마다 목록을 만들어 대화 응답의 `jobs`로 보냅니다(대화마다 30개까지, 오래 끝난 것부터 버림).
### 목적
- 에이전트가 뒤에서 무엇을 돌리고, 그중 무엇이 사용자를 기다리는지 한 곳에서 알아봅니다.
### 의도
- 백그라운드 일은 작업 현황 한 곳에서만 보입니다. 허락은 새 화면을 만들지 않고 이미 있는 답할 카드로 보냅니다.
### 종결 조건
- 사용자는 백그라운드 일 목록을 실제 연구에 쓴다.
- 사용자는 허락을 기다리는 하위 에이전트를 목록에서 알아보고 「답하기」로 답한다.
- 사용자는 필요 없는 백그라운드 일 하나만 멈춘다.
### 범위 밖
- 하위 에이전트의 진행 요약(SDK agentProgressSummaries)을 켜는 것. 30초마다 하위 대화를 갈라 요약하는 값이 듭니다.
- 백그라운드 일을 위한 새 오른쪽 사이드바 단추.
### 중단 조건
- 사용자가 백그라운드 일을 대화의 한 줄로만 보는 편이 낫다고 판단할 때.
### 지킬 것
- 허락은 입력란 위 답할 카드 하나로만 답합니다. 작업 현황에 두 번째 허락 화면을 만들지 않습니다.
- 실패한 일만 실패로 보입니다. 사용자가 멈춘 일은 멈춤입니다.
- ×는 그 일만 멈추고 대화의 차례는 그대로 둡니다.
### 결정
- **백그라운드 명령이 도는 대화는 「종료」 대신 「작업 중 · 백그라운드 명령 n개」로 보인다.** (2026-11-21)
  - 출처: #555
- **하위 에이전트가 허락을 기다리는데 화면에는 「백그라운드 명령이 도는 중」만 보였다(피드백 10:14 · 10:36). 안 A로 작업 현황에 한 줄씩 보이고, 새 오른쪽 사이드바 단추는 만들지 않는다.** (2026-11-30)
  - 출처: #863
- **하위 에이전트의 진행 한 줄(SDK agentProgressSummaries)은 켜지 않는다.** (2026-11-30)
  - 까닭: 30초마다 하위 대화를 갈라 요약하는 값이 들고, 결과 한 줄과 명령 줄로 볼 수 있습니다.
  - 출처: #863
- **긴 계산은 에이전트가 기다리지 않고, 예상 시간이 지나면 앱이 대화를 깨워 확인하게 한다.** (2026-12-23)
  - 까닭: 기다리는 명령은 시간 한도(기본 30분, 최대 2시간)에 걸려 멈추고, 다시 띄울 때마다 토큰이 듭니다.
  - 다시 볼 때: 에이전트가 예상 시간을 자주 틀려, 일찍 끝난 결과를 오래 놓치거나 여러 번 헛되이 깰 때.
  - 출처: 12/16 피드백 「백그라운드 작업」의 사용자 답(12/23)

<!-- en -->
- When the agent starts a sub-agent (the Agent tool) or runs a command or monitor in the background, it shows as one row under **Background n** in **Work status** (11/30 feedback, option A). A row is the kind (for a sub-agent also its type), the name, the time taken and the state.
  - Rows waiting for permission come first, then running ones (oldest first), then finished ones (latest first); three finished rows show and "Show n more finished" opens the rest.
  - The states are waiting for permission (the user's turn), running, done, stopped and failed.
- **Waiting for permission**: when a sub-agent asks to run a command, its row shows the tool, the head of the command and Answer. Answer moves the card dock above the input to that card. That card is the only permission screen.
- Each row's one-line description is the command line (first line) for a command, the one-line result for a finished job (the reason if it failed), or the progress line a running sub-agent sends.
- The × on a running job stops **only that job**. The conversation's turn and the other jobs go on. Once the agent closes (idle close, or the app restarts) the running jobs end with it and show as Stopped.
- A background command stays alive after the turn ends, and the agent continues when it finishes. Meanwhile the conversation reads "Working · n background commands" (11/21).
- **Set check** (12/23 feedback): the agent does not wait for a long calculation. It gives the app the expected time and what to check (`wake_later`) and ends its turn. At that time the app wakes the conversation to check, and the agent sets a new time if the calculation still runs.
  - It shows as one row, "Check at 16:30". The × removes the check and does not stop the calculation.
  - One per conversation, from 5 minutes to 7 days. A new one replaces the one before. The central conversation and debate rooms do not have it.
  - It is kept in the conversation file. One that came due while the app was closed wakes the conversation after the app starts.
  - A conversation that is working, has a card to answer or was stopped by the user is not woken until that clears. Archiving removes the check.
  - The app wakes a conversation at most 20 times in a row without a message from the user.
- An ordinary foreground command (a shell command the turn waits on) shows as a step in the conversation, not here; once moved to the background it appears here. Runners that do not say what runs (Codex and others) keep the old single line "n background commands running".
- The server builds the list per conversation from the Claude Agent SDK's job events (task_started, task_updated, task_progress, task_notification, background_tasks_changed) and the sub-agent id on permission requests, and sends it as `jobs` in the conversation reply (up to 30 per conversation, dropping the oldest finished first).
### Purpose
- See in one place what the agent runs in the background and which of it is waiting for the user.
### Intent
- Background work shows only in Work status. Permission does not get a new screen; it goes to the existing card dock.
### Done when
- The user actually uses the background work list in their research.
- The user spots a sub-agent waiting for permission in the list and answer it with Answer.
- The user stops just one background job they do not need.
### Out of scope
- Turning on the sub-agent progress summaries (SDK agentProgressSummaries). They fork the sub-agent every 30 seconds to summarize, which costs tokens.
- A new right-sidebar button for background work.
### Stop when
- The user decides it is better to see background work only as a line in the conversation.
### Keep
- Answer permission only with the card dock above the input. Do not build a second permission screen in Work status.
- Only a failed job shows as failed. A job the user stopped shows as stopped.
- × stops only that job and leaves the conversation's turn alone.
### Decisions
- **A conversation with background commands running reads "Working · n background commands" instead of "Ended".** (2026-11-21)
  - Source: #555
- **A sub-agent was waiting for permission while the screen only said "a background command is running" (feedback 10:14, 10:36). With option A it shows as one row each in Work status, and no new right-sidebar button is added.** (2026-11-30)
  - Source: #863
- **The sub-agent progress line (SDK agentProgressSummaries) stays off.** (2026-11-30)
  - Why: it forks the sub-agent every 30 seconds to summarize, which costs tokens, and the result line and the command line cover it.
  - Source: #863
- **The agent does not wait for a long calculation; the app wakes the conversation to check after the expected time.** (2026-12-23)
  - Why: a waiting command is stopped by its time limit (30 minutes by default, 2 hours at most), and each restart costs tokens.
  - Revisit when: the agent often misjudges the time, so that a finished result waits long or it wakes many times for nothing.
  - Source: the user's answer (12/23) to the 12/16 feedback on background work
