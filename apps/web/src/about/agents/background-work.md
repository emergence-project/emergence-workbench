---
id: background-work
title: { ko: 백그라운드 일, en: Background work }
summary:
  ko: 에이전트 대화 오른쪽 사이드바 「작업 현황」의 「백그라운드 n」에 하위 에이전트와 뒤에서 도는 명령 · 모니터가 한 줄씩 보입니다. 허락을 기다리면 주황 점과 「답하기」, 끝나면 결과 한 줄, 도는 일은 ×로 그 일만 멈춥니다.
  en: In an agent conversation, Work status › Background in the right sidebar lists sub-agents and background commands and monitors, one row each. A row waiting for permission has an orange dot and Answer, a finished row shows a one-line result, and × stops only that running job.
code:
  - apps/web/src/AgentJobs.tsx
  - apps/web/src/backgroundJobs.ts
  - apps/server/src/agentJobs.ts
---
<!-- ko -->
- 에이전트가 하위 에이전트(Agent 도구)를 띄우거나 명령 · 모니터를 뒤에서 돌리면, 오른쪽 사이드바 **작업 현황** 칸의 **백그라운드 n**에 한 줄씩 보입니다(11/30 피드백 안 A). 줄은 점 · 종류(하위 에이전트면 그 종류도, 예: 하위 에이전트 · Explore) · 이름 · 걸린 시간입니다. 차례는 허락을 기다리는 것 → 도는 것(먼저 시작한 것이 위) → 끝난 것(최근에 끝난 것이 위)이고, 끝난 일은 셋까지 보이고 나머지는 「끝난 일 n개 더 보기」로 엽니다.
- 점은 허락 기다림이 사용자 차례 주황 점, 도는 중이 파랑, 끝남이 청록, 멈춤이 회색 고리이고, 실패만 빨강입니다.
- **허락을 기다리는 일**: 하위 에이전트 안에서 명령 허락을 물으면 그 줄이 주황이 되고, 둘째 줄에 도구와 명령 머리, 오른쪽에 「답하기」가 있습니다. 「답하기」는 입력란 위 답할 카드의 그 카드로 넘깁니다. 허락 화면은 그 카드 하나뿐입니다.
- 둘째 줄은 옅은 한 줄입니다: 명령은 명령 줄(첫 줄), 끝난 일은 결과 한 줄(실패면 그 까닭), 하위 에이전트가 돌면서 진행 한 줄을 보내면 그것입니다.
- 도는 일 오른쪽의 ×는 **그 일만** 멈춥니다. 대화의 차례와 다른 일은 그대로입니다. 에이전트가 닫힌 뒤(쉬다 닫힘 · 앱이 다시 켜짐)에는 돌던 일이 함께 끝나 「멈춤」이 됩니다.
- 앞에서 도는 보통 명령(끝날 때까지 기다리는 셸 명령)은 대화의 단계 줄로 보이고 여기에는 넣지 않습니다. 뒤로 보내면 여기에 옵니다. 무엇이 도는지 알 수 없는 실행기(Codex 등)는 예전처럼 「백그라운드 명령 n개가 도는 중」 한 줄입니다.
- 서버는 Claude Agent SDK가 알리는 일 사건(task_started · task_updated · task_progress · task_notification · background_tasks_changed)과 허락 요청의 하위 에이전트 id로 대화마다 목록을 만들어 대화 응답의 `jobs`로 보냅니다(대화마다 30개까지, 오래 끝난 것부터 버림).
### 지킬 것
- 허락은 입력란 위 답할 카드 하나로만 답합니다. 작업 현황에 두 번째 허락 화면을 만들지 않습니다.
- 빨강은 실패한 일에만 씁니다. 사용자가 멈춘 일은 회색 고리입니다.
### 결정
- 2026-11-30 하위 에이전트가 허락을 기다리는데 화면에는 「백그라운드 명령이 도는 중」만 보였다(피드백 10:14 · 10:36). 안 A: 작업 현황에 한 줄씩, 새 오른쪽 사이드바 단추는 만들지 않는다.
- 2026-11-30 하위 에이전트의 진행 한 줄(SDK agentProgressSummaries)은 30초마다 하위 대화를 갈라 요약하는 값이 들어 켜지 않는다. 결과 한 줄과 명령 줄로 본다.

<!-- en -->
- When the agent starts a sub-agent (the Agent tool) or runs a command or monitor in the background, it shows as one row under **Background n** in the **Work status** view of the right sidebar (11/30 feedback, option A). A row is a dot, the kind (for a sub-agent also its type, e.g. Sub-agent · Explore), the name and the time taken. Rows waiting for permission come first, then running ones (oldest first), then finished ones (latest first); three finished rows show and "Show n more finished" opens the rest.
- The dot is the orange your-turn dot when waiting for permission, blue when running, teal when done, a grey ring when stopped, and red only when it failed.
- **Waiting for permission**: when a sub-agent asks to run a command, its row turns orange, the second line shows the tool and the head of the command, and Answer sits on the right. Answer moves the card dock above the input to that card. That card is the only permission screen.
- The second line is one faint line: the command line (first line) for a command, the one-line result for a finished job (the reason if it failed), or the progress line a running sub-agent sends.
- The × on a running row stops **only that job**. The conversation's turn and the other jobs go on. Once the agent closes (idle close, or the app restarts) the running jobs end with it and show as Stopped.
- An ordinary foreground command (a shell command the turn waits on) shows as a step in the conversation, not here; once moved to the background it appears here. Runners that do not say what runs (Codex and others) keep the old single line "n background commands running".
- The server builds the list per conversation from the Claude Agent SDK's job events (task_started, task_updated, task_progress, task_notification, background_tasks_changed) and the sub-agent id on permission requests, and sends it as `jobs` in the conversation reply (up to 30 per conversation, dropping the oldest finished first).
### Keep
- Answer permission only with the card dock above the input. Do not build a second permission screen in Work status.
- Red is only for a failed job. A job the user stopped is a grey ring.
### Decisions
- 2026-11-30 A sub-agent was waiting for permission while the screen only said "a background command is running" (feedback 10:14, 10:36). Option A: one row each in Work status, no new right-sidebar button.
- 2026-11-30 The sub-agent progress line (SDK agentProgressSummaries) forks the sub-agent every 30 seconds to summarize, which costs tokens, so it stays off. The result line and the command line cover it.
