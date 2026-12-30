---
id: interrupted-commands
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 다시 켜질 때 끊긴 명령, en: Commands cut off by a restart }
goal:
  ko: 앱이 다시 켜져 명령이 끊겨도, 사용자와 에이전트는 무엇이 끊겼는지 알고 바꾸는 명령을 두 번 돌리지 않는다.
  en: When a restart cuts commands off, the user and the agent know what was cut off, and commands that change things are not run twice.
summary:
  ko: 차례가 도는 중에 앱이 다시 켜지면 그때 돌던 명령마다 대화에 한 줄 「앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름」이 붙고, 저절로 이어 가는 말에는 결과를 모르니 먼저 상태를 보고 바꾸는 명령은 그냥 다시 돌리지 말라는 안내가 붙습니다.
  en: When the app restarts mid-turn, each command that was running gets a line in the conversation, "This command was cut off when the app restarted · result unknown", and the automatic continue message tells the agent the result is unknown, to check the current state first and not simply rerun commands that change things.
code:
  - apps/server/src/agentInterrupted.ts
---
<!-- ko -->
- 앱이 다시 켜지면(새 버전 · 다시 시작) 돌던 차례는 끊기고, 그때 돌던 명령은 결과 없이 끝납니다. 앱이 켜질 때 대화를 읽으며 차례 끝에 결과 없이 남은 명령을 찾아, 명령마다 한 줄을 붙입니다: 도구 이름, 「앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름」, 명령 머리(첫 줄 80자). 오류로 보이지 않고, 그 아래에 원래의 멈춤 줄이 이어집니다.
- 세는 명령은 셸 명령(Claude · Codex · Gemini 모두 `Bash`로 옵니다)과 앱 고치기 대화의 `app_submit` · `app_merge`입니다. 읽기 도구 · 하위 에이전트 호출은 세지 않습니다.
- 끊긴 명령 찾기: 도구 결과가 돌아오면 앱이 그 단계 줄에 「끝남」을 적어 둡니다(Claude의 도구 결과 · Codex · Gemini의 호출 상태). 다시 켜질 때 대화의 끝에서 거꾸로 읽어, 주 에이전트의 글 · 생각 · 차례 끝 · 오류 · 끊긴 줄이나 차례를 연 지시가 나올 때까지 끝남이 없는 명령을 모읍니다(멈춤으로 끝난 앞 차례에는 차례 끝 줄이 없어 지시에서 멈춥니다). 그 사이의 다른 줄(그 차례에 섞여 읽히거나 다음 차례로 줄 선 지시 · 우회 실행 · 고침 · 곁 질문 · 사용량 · 요약 · 할 일 · 하위 에이전트의 줄)은 건너뜁니다. 답하지 않은 카드의 명령은 돌지 않았으니 뺍니다. 카드 · 막은 일은 물은 호출의 id를 지녀 그 단계 줄만 빼고(id가 없는 옛 줄은 같은 도구의 가까운 단계), 거절 · 막음은 결과가 와서 끝남이 되니 도는 다른 명령을 빼지 않습니다. 하위 에이전트의 카드는 주 에이전트의 명령을 빼지 않습니다. 끝남을 적기 전에 저장된 대화는 끝났는지 모르니 그 차례의 마지막 단계가 명령일 때 그 하나만 셉니다. 허락을 기다리던 대화도 보아, 나란히 돌던 다른 명령을 찾습니다(기다리던 명령은 빼고).
- 같은 대화가 저절로 이어 가면(앞의 「앱에서 맡기는 대화」 절, 두 번까지) 그 말 뒤에 에이전트에게만 안내가 붙습니다: 끊긴 명령 목록, 그 결과는 모른다는 것, 먼저 지금 상태를 확인하라는 것(git status · git log · gh pr view 등), 무언가를 바꾸는 명령(push · merge · gh pr merge · app_submit · app_merge · 지우기)은 그냥 다시 돌리지 말고 이미 되었는지 본 뒤 되지 않았을 때만 다시 하라는 것. 대화에 보이는 말은 「앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.」 그대로입니다.
- 새로 깨우는 길은 없습니다. 이어 가기 횟수를 다 썼거나 보관한 대화는 줄만 붙고 깨우지 않습니다.
- 한계: 뒤로 돌린 명령(run_in_background)은 곧바로 결과가 와서 끝남이 되므로 끊긴 명령으로 세지 않습니다. 뒤에서 돌던 일은 작업 현황의 「백그라운드」에 「멈춤」으로 남습니다.
- 에이전트 백그라운드 실행기를 켜고 연 대화(명세 162, [앱이 다시 켜질 때 이어 가기](#/about/agents/restart-continue))는 명령이 끊기지 않으므로 이 줄이 붙지 않습니다. 다시 붙지 못한 때에만 붙습니다.
### 목적
- 다시 켜진 뒤 에이전트가 결과를 모르는 명령을 끝난 것으로 여기거나 그냥 다시 돌리지 않게 합니다.
### 의도
- 결과를 모르는 것은 모른다고 적습니다. 이미 있는 이어 가기에 안내만 더하고 새 깨우기 길은 만들지 않습니다.
### 종결 조건
- 사용자는 다시 켜진 뒤 끊긴 명령 줄을 보고 무엇이 끊겼는지 실제로 알아보고 그 대화를 쓴다.
- 이어 가는 에이전트는 push · merge 같은 명령을 다시 돌리기 전에 이미 되었는지 본다.
### 범위 밖
- 뒤로 돌린 명령(run_in_background)을 끊긴 명령으로 세는 것. 그 일은 백그라운드 일에 「멈춤」으로 남습니다.
- 이어 가기 횟수를 다 썼거나 보관한 대화를 새로 깨우는 것.
### 중단 조건
- 끝난 명령을 끊긴 것으로 세는 잘못이 다시 나오면, 고칠 때까지 끊긴 줄과 안내를 멈출지 사용자에게 묻습니다.
### 지킬 것
- 끊긴 줄은 명령 하나에 한 번입니다. 다시 켜져도 이미 단 명령은 다시 달지 않습니다(끊긴 줄 · 멈춤 줄 뒤에서 찾기를 멈춥니다).
- 안내는 저절로 이어 가는 말에만 붙고, 새 깨우기 길을 만들지 않습니다.
### 결정
- **끊긴 명령마다 한 줄을 붙이고, 이어 가는 말에 상태를 먼저 보라는 안내를 붙인다.** (2026-11-30)
  - 까닭: 피드백 「앱 다시 시작 · 반영 대기」에서 차례 도중 다시 켜지면 돌던 명령이 「결과 모름」으로 남았습니다.
  - 출처: #871
- **도구 결과가 오면 단계 줄에 끝남을 적고, 그것이 없는 명령만 센다.** (2026-11-30)
  - 까닭: 검토에서 단계 줄만으로는 끝난 push 뒤에 다른 호출이 돌던 경우 끝난 명령도 끊긴 것으로 셌습니다.
  - 출처: #871
- **카드 · 막은 일은 호출 id로 그 단계만 빼고, 거절 · 막음은 끝난 단계라 도는 명령을 빼지 않으며, 차례를 연 지시에서 멈춰 앞 차례로 넘어가지 않는다.** (2026-11-30)
  - 출처: #871 두 번째 검토

<!-- en -->
- When the app restarts (new version · restart), a running turn is cut off and the commands running at that moment end without a result. When the app starts and reads the conversations, it finds the commands left at the end of the turn without a result and adds one line per command: the tool name, "This command was cut off when the app restarted · result unknown", and the head of the command (its first line, up to 80 characters). It does not show as an error, and the usual stopped line follows it.
- Counted commands are shell commands (Claude, Codex and Gemini all report them as `Bash`) and `app_submit` · `app_merge` in app-fix conversations. Read tools and sub-agent calls are not counted.
- Finding them: when a tool result comes back, the app marks that step line as done (Claude's tool results, the call status from Codex and Gemini). On restart the conversation is read backwards from the end until a main-agent text, thinking, turn end, error or cut-off line, or the message that started the turn, collecting commands not marked done (a previous turn ended by a stop has no turn-end line, so the walk stops at the message). Other lines in between (a message read into that turn or queued for the next, a bypassed command, an edit, a side question, usage, a summary, the to-do list, sub-agent lines) are skipped. A command whose card was not answered never ran and is left out. Cards and blocked lines carry the id of the call they asked about and remove only that step (older lines without an id remove the nearest step of the same tool); a denied or blocked call still gets a result, so it is marked done and does not remove another running command. A sub-agent's card does not remove the main agent's command. A conversation saved before steps were marked cannot tell, so only the last step of the turn counts, and only if it is a command. A conversation that was waiting for permission is read too, for other commands running alongside (the one waiting is left out).
- When the same conversation continues by itself (see the section Conversations started from the app, up to twice), a note is added after that message for the agent only: the list of cut-off commands, that their result is unknown, to check the current state first (git status, git log, gh pr view and so on), and not to simply rerun commands that change things (push, merge, gh pr merge, app_submit, app_merge, deletes) but to check whether they already took effect and run them again only if not. The message shown in the conversation stays "The app restarted. Please continue where you stopped."
- There is no new wake-up path. A conversation that used up its continues, or an archived one, only gets the lines and is not woken.
- Limit: a command moved to the background (run_in_background) gets its result at once, so it is marked done and never counted as cut off. The background job itself shows as Stopped under Background in Work status.
- A conversation opened with the agent background runner on (spec 162, [Carrying on when the app restarts](#/about/agents/restart-continue)) has no commands cut off, so it gets no such line unless the app could not attach again.
### Purpose
- After a restart, the agent does not treat a command with an unknown result as done, nor simply rerun it.
### Intent
- An unknown result is written down as unknown. Only a note is added to the existing continue; no new wake-up path is made.
### Done when
- After a restart the user actually sees the cut-off command lines, knows what was cut off, and uses that conversation.
- A continuing agent checks whether push, merge and similar commands already took effect before running them again.
### Out of scope
- Counting background commands (run_in_background) as cut off. That job stays as Stopped in background work.
- Waking a conversation that used up its continues, or an archived one.
### Stop when
- If finished commands are counted as cut off again, ask the user whether to pause the lines and the note until it is fixed.
### Keep
- One line per cut-off command. A later restart does not add it again (the search stops at a cut-off line or a stopped line).
- The note goes only into the automatic continue message; no new wake-up path.
### Decisions
- **Each cut-off command gets one line, and the continue message gets a note to check the state first.** (2026-11-30)
  - Why: in the feedback "App restart · waiting to apply", a command running when the app restarted mid-turn was left as "result unknown".
  - Source: #871
- **A step is marked done when its tool result comes back, and only commands without that mark count.** (2026-11-30)
  - Why: in review, step lines alone also counted a finished push as cut off when another call was running after it.
  - Source: #871
- **Cards and blocked lines remove only their own step by call id, a denied or blocked call is a finished step and does not remove a running command, and the walk stops at the message that started the turn instead of crossing into the previous one.** (2026-11-30)
  - Source: #871 second review
