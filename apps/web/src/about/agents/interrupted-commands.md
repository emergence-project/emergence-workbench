---
id: interrupted-commands
title: { ko: 다시 켜질 때 끊긴 명령, en: Commands cut off by a restart }
summary:
  ko: 차례가 도는 중에 앱이 다시 켜지면 그때 돌던 명령마다 대화에 옅은 줄 「앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름」이 붙고, 저절로 이어 가는 말에는 결과를 모르니 먼저 상태를 보고 바꾸는 명령은 그냥 다시 돌리지 말라는 안내가 붙습니다.
  en: When the app restarts mid-turn, each command that was running gets a faint line in the conversation, "This command was cut off when the app restarted · result unknown", and the automatic continue message tells the agent the result is unknown, to check the current state first and not simply rerun commands that change things.
code:
  - apps/server/src/agentInterrupted.ts
---
<!-- ko -->
- 앱이 다시 켜지면(새 버전 · 다시 시작) 돌던 차례는 끊기고, 그때 돌던 명령은 결과 없이 끝납니다. 앱이 켜질 때 대화를 읽으며 차례 끝에 결과 없이 남은 명령을 찾아, 명령마다 옅은 한 줄을 붙입니다: 도구 이름, 「앱이 다시 켜지며 이 명령이 끊겼습니다 · 결과 모름」, 명령 머리(첫 줄 80자). 오류가 아니라서 빨강이 아니고, 그 아래에 원래의 멈춤 줄이 이어집니다.
- 세는 명령은 셸 명령(Claude · Codex · Gemini 모두 `Bash`로 옵니다)과 앱 고치기 대화의 `app_submit` · `app_merge`입니다. 읽기 도구 · 하위 에이전트 호출은 세지 않습니다.
- 끊긴 명령 찾기: 도구 결과가 돌아오면 앱이 그 단계 줄에 「끝남」을 적어 둡니다(Claude의 도구 결과 · Codex · Gemini의 호출 상태). 다시 켜질 때 대화의 끝에서 거꾸로 읽어, 주 에이전트의 글 · 생각 · 차례 끝 · 오류 · 끊긴 줄이 나올 때까지 끝남이 없는 명령을 모읍니다. 그 사이의 다른 줄(일하는 중에 보낸 지시 · 우회 실행 · 고침 · 곁 질문 · 사용량 · 요약 · 할 일 · 하위 에이전트의 줄)은 건너뜁니다. 허락받지 못했거나 앱이 막은 명령은 돌지 않았으니 뺍니다(하위 에이전트의 카드는 주 에이전트의 명령을 빼지 않습니다). 끝남을 적기 전에 저장된 대화는 끝났는지 모르니 그 차례의 마지막 단계가 명령일 때 그 하나만 셉니다. 허락을 기다리던 대화도 보아, 나란히 돌던 다른 명령을 찾습니다(기다리던 명령은 빼고).
- 같은 대화가 저절로 이어 가면(앞의 「앱에서 맡기는 대화」 절, 두 번까지) 그 말 뒤에 에이전트에게만 안내가 붙습니다: 끊긴 명령 목록, 그 결과는 모른다는 것, 먼저 지금 상태를 확인하라는 것(git status · git log · gh pr view 등), 무언가를 바꾸는 명령(push · merge · gh pr merge · app_submit · app_merge · 지우기)은 그냥 다시 돌리지 말고 이미 되었는지 본 뒤 되지 않았을 때만 다시 하라는 것. 대화에 보이는 말은 「앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.」 그대로입니다.
- 새로 깨우는 길은 없습니다. 이어 가기 횟수를 다 썼거나 보관한 대화는 줄만 붙고 깨우지 않습니다.
### 지킬 것
- 끊긴 줄은 명령 하나에 한 번입니다. 다시 켜져도 이미 단 명령은 다시 달지 않습니다(끊긴 줄 · 멈춤 줄 뒤에서 찾기를 멈춥니다).
- 안내는 저절로 이어 가는 말에만 붙고, 새 깨우기 길을 만들지 않습니다.
### 결정
- 2026-11-30 피드백 「앱 다시 시작 · 반영 대기」: 차례 도중 다시 켜지면 돌던 명령이 「결과 모름」으로 남았다. 끊긴 명령마다 옅은 줄 하나와, 이어 가는 말에 상태를 먼저 보라는 안내를 붙인다.
- 2026-11-30 #871 검토: 단계 줄만으로는 끝난 명령도 끊긴 것으로 셌다(끝난 push 뒤에 다른 호출이 돌던 경우). 도구 결과가 오면 단계 줄에 끝남을 적고, 그것이 없는 명령만 센다.

<!-- en -->
- When the app restarts (new version · restart), a running turn is cut off and the commands running at that moment end without a result. When the app starts and reads the conversations, it finds the commands left at the end of the turn without a result and adds one faint line per command: the tool name, "This command was cut off when the app restarted · result unknown", and the head of the command (its first line, up to 80 characters). It is not an error, so it is not red, and the usual stopped line follows it.
- Counted commands are shell commands (Claude, Codex and Gemini all report them as `Bash`) and `app_submit` · `app_merge` in app-fix conversations. Read tools and sub-agent calls are not counted.
- Finding them: when a tool result comes back, the app marks that step line as done (Claude's tool results, the call status from Codex and Gemini). On restart the conversation is read backwards from the end until a main-agent text, thinking, turn end, error or cut-off line, collecting commands not marked done. Other lines in between (a message sent mid-turn, a bypassed command, an edit, a side question, usage, a summary, the to-do list, sub-agent lines) are skipped. A command that was not allowed or that the app blocked never ran and is left out (a sub-agent's card does not remove the main agent's command). A conversation saved before steps were marked cannot tell, so only the last step of the turn counts, and only if it is a command. A conversation that was waiting for permission is read too, for other commands running alongside (the one waiting is left out).
- When the same conversation continues by itself (see the section Conversations started from the app, up to twice), a note is added after that message for the agent only: the list of cut-off commands, that their result is unknown, to check the current state first (git status, git log, gh pr view and so on), and not to simply rerun commands that change things (push, merge, gh pr merge, app_submit, app_merge, deletes) but to check whether they already took effect and run them again only if not. The message shown in the conversation stays "The app restarted. Please continue where you stopped."
- There is no new wake-up path. A conversation that used up its continues, or an archived one, only gets the lines and is not woken.
### Keep
- One line per cut-off command. A later restart does not add it again (the search stops at a cut-off line or a stopped line).
- The note goes only into the automatic continue message; no new wake-up path.
### Decisions
- 2026-11-30 Feedback "App restart · waiting to apply": after a restart mid-turn, the running command was left as "result unknown". Add one faint line per cut-off command and a note in the continue message to check the state first.
- 2026-11-30 Review of #871: step lines alone counted finished commands too (a finished push followed by another running call). Mark a step done when its tool result comes back, and count only commands without that mark.
