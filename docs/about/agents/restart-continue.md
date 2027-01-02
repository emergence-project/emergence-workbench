---
id: restart-continue
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 앱이 다시 켜질 때 이어 가기, en: Carrying on when the app restarts }
goal:
  ko: 사용자는 앱이 새 버전으로 다시 켜져도 돌던 대화와 답을 기다리던 카드를 잃지 않고, 일하는 중에는 다시 켜짐이 잦지 않다.
  en: The user loses neither running conversations nor cards waiting for their answer when the app restarts into a new version, and restarts do not come often while agents work.
summary:
  ko: 앱이 다시 켜지면 돌던 대화는 같은 대화로 저절로 이어 가고, 허락 · 계획 카드는 그대로 남습니다. 새 버전은 일하는 대화를 20분까지 기다리고, 일하는 중에는 마지막으로 켜진 뒤 고른 간격(처음 값 45분)이 지나야 다시 켭니다. 화면만 바뀐 새 버전은 다시 켜지 않습니다.
  en: When the app restarts, running conversations carry on in the same conversation by themselves, and permission and plan cards stay. A new version waits up to 20 minutes for working conversations, and while you or agents work it restarts only after the interval you chose since the last start (45 minutes at first). A new version that only changes screens does not restart.
code:
  - apps/server/src/restartHold.ts
  - apps/server/src/agentChatsBase.ts
  - apps/server/src/agentChatsStored.ts
  - apps/server/src/routes/settings.ts
  - apps/server/src/agentAskRestore.ts
  - apps/server/src/agentChats.ts
  - apps/server/src/agentChatsView.ts
  - apps/server/src/agentChatsResume.ts
  - apps/server/src/agentChatsJoin.ts
  - apps/server/src/agentOpening.ts
  - apps/server/src/agentKeep.ts
  - apps/server/src/agentKeeper.ts
  - apps/server/src/agentKeeperClaude.ts
  - apps/server/src/agentToolsRenewed.ts
  - apps/server/src/agentGuideRenewed.ts
  - apps/server/src/acpKeeper.ts
  - apps/server/keeper/keeper.mjs
  - apps/server/src/agentCardAnswers.ts
  - apps/server/src/parentLink.ts
  - apps/web/src/AgentAskRestored.tsx
---
<!-- ko -->
- 앱이 다시 켜지면(새 버전 · 다시 시작) 돌던 대화는 잠깐 멈췄다가 같은 대화로 저절로 이어 갑니다. 대화에 「앱이 다시 켜졌습니다. 멈춘 데서 이어서 해 주세요.」가 남고, 이어 가는 말에는 멈춘 차례의 마지막 지시가 함께 붙습니다(11/23). 그 지시 뒤에 사용자가 시안 · 질문 · 계획 카드에 한 답도 붙어, 에이전트가 이미 승인된 일을 옛 지시대로 다시 하지 않습니다(12/28). 허락 카드의 답은 붙이지 않습니다. 그때 돌던 명령은 [다시 켜질 때 끊긴 명령](#/about/agents/interrupted-commands)으로 남습니다. 앱이 정리하고 닫혀도(서비스 재시작 · 앱 끄기 · 터미널의 Ctrl-C), 갑자기 꺼져도 같습니다. 사용자가 멈춘 대화는 멈추는 도중에 꺼졌어도 이어 가지 않고, 쉬던 대화는 쉬던 그대로입니다(12/26).
  - 뒤에서 돌던 명령이 끊긴 대화를 이으면 에이전트가 그 알림만 적은 빈 결과를 먼저 냅니다. 앱은 이것을 차례의 끝으로 세지 않습니다. 그래서 이어 가는 말이나 카드의 답을 읽기 전에 보고를 부탁하지 않습니다(12/28).
- 줄 서 있던 대화는 받은 지시 그대로 다시 줄을 섭니다. 줄에 서 있는 동안은 몇 번 다시 켜져도 지시를 지닌 채 줄에 남습니다. 끝난 대화는 깨우지 않습니다. 실제로 돌던 차례가 끝나기 전에 두 번 이어 갔으면 멈춤 그대로 두니, 이어서 지시하면 다시 시작합니다. 앱이 정리하고 닫힌 뒤에 이어 간 것은 이 두 번에 세지 않습니다(12/26).
  - 첫 차례를 시작했지만 에이전트의 세션이 열리기 전에 앱이 꺼진 대화도 받은 지시 그대로 다시 줄을 섭니다(12/28). 횟수는 위와 같이 셉니다. 두 번을 넘어 멈추면 그 지시는 「다음에 보냄」에 남아 다음 말과 함께 읽힙니다.
  - 저절로 이어 가지 못하고 멈춘 하위 대화와 피드백 대화는 중앙에 알립니다(12/28).
- 화면만 바뀐 새 버전은 다시 시작하지 않으므로 대화가 끊기지 않습니다(11/19).
- **새 버전을 기다리는 동안**(11/29, 12/1): 새 버전으로 다시 시작하는 것은 일하는 에이전트 대화(중앙 포함)가 끝날 때까지 20분까지 기다리고, 그동안 설정 › 앱 기본정보와 레일에 「업데이트 대기 중」이 보입니다. 「지금 다시 시작」을 누르면 바로 다시 시작하고, 다시 켜진 뒤 그 대화를 잇습니다.
  - 기다리는 동안 앱이 저절로 여는 차례(중앙이 연 하위 대화 · 피드백 대화 · 중앙이 전한 말 · 보고 부탁)는 「대기」로 줄을 섭니다. 중앙(깨우기 포함)과 사용자가 입력란에서 보낸 말(줄 선 대화에 보내면 줄 선 차례와 함께)은 바로 시작합니다(12/1 피드백). 뒤에서 명령이 도는 대화에 보낸 지시도 그대로 넘깁니다.
  - 줄 선 지시는 파일에 남아 다시 켜진 뒤 시작하고, 새 버전이 없어져 기다림이 풀리면 바로 시작합니다. 줄 선 대화는 「업데이트 기다림이 끝나면 시작합니다」로 그 까닭을 입력란과 작업 현황에 보입니다(11/30, 작업 현황은 12/28).
  - 돌던 차례(바로 시작한 차례 포함)는 기다리기 시작한 때부터 20분까지만 기다린 뒤 다시 켜고 같은 대화로 이어 가니, 다시 시작이 그보다 늦어지지 않습니다. 줄 세우기도 그 20분까지입니다. 다만 20분이 되었을 때 시험 · PR 올리기 같은 명령이 도는 중이면, 그 명령이 끝날 때까지 10분까지 더 기다리고 줄도 그때까지 섭니다(12/22).
- **일하는 중에는 고른 간격에 한 번**(12/2 사용자 결정 「일할 때는 30–60분에 한 번만」, 12/29 「시간 간격은 사용자가 정할 수 있게」): 앱을 쓰는 중이거나 일하는 대화가 있으면, 앱이 마지막으로 켜진 뒤 고른 간격이 지나야 다시 켜거나 위의 기다림을 시작합니다. 준비되면 바로 · 30분 · 45분(처음 값) · 1시간 · 3시간 · 쉴 때만 가운데 고르고, 바꾸면 바로 듣습니다. 그 전에는 새 버전을 받아 빌드만 해 두고 줄도 세우지 않습니다. 쉬는 중(5분 동안 쓰지 않고, 도는 에이전트와 계산이 없음)이면 간격 없이 바로 다시 켜고, 사용자가 누른 「업데이트하고 다시 시작」 · 「지금 다시 시작」에도 간격이 없습니다(`BUSY_RESTART_GAP_MS`).
- 구독 한도로 멈춰 풀리기를 기다리던 대화는 앱이 다시 켜져도 그 때에 한 번만 이어 갑니다. 다른 에이전트로 일을 넘기는 도중에 꺼졌으면 넘기기 전으로 되돌린 뒤 다시 넘깁니다(12/25, [대화가 도는 계정](#/about/agents/chat-accounts)).
- **바뀐 앱 도구의 설명**(1/2): Claude Code는 이어 연 대화에 처음 받은 도구 설명을 그대로 씁니다. 그래서 Claude 대화를 이어 열 때 앱이 그 대화가 받은 설명과 지금의 설명을 견주어, 달라진 칸과 설명만 첫 지시에 덧붙입니다. 같은 것은 한 번만 알리고, 맥락을 요약한 뒤에는 대화가 새 설명을 받습니다.
- **바뀐 지침**(1/2): 지침도 이어 연 Claude 대화에는 처음 받은 것이 남습니다. 그래서 대화를 이어 열 때 앱이 그 대화가 받은 지침과 지금의 지침(대화의 범위 · 쓰기 단계 · 계획 먼저 포함)을 견주어, 새로 쓴 줄 · 다른 절로 옮긴 줄 · 빠진 줄만 절의 제목과 함께 첫 지시에 덧붙입니다. 차례만 바뀐 줄은 알리지 않습니다. 같은 것은 한 번만 알리고, 맥락을 요약한 뒤에는 대화가 새 지침을 받습니다. 대화가 열려 있는 동안 바뀐 지침은 다음에 이어 열 때 알립니다. Codex 등 다른 에이전트의 대화에는 아직 알리지 않습니다.
- 스스로 다시 시작할 수 없는 앱(서비스로 돌지 않는 개발 실행 등)은 기다리지 않아 줄도 세우지 않습니다. 뒤에서 계산이 도는 대화는 차례가 돌든 아니든 계산이 끝날 때까지 기다립니다.
- 서버와 계약 번호가 달라 읽기만인 기기에서는 서버의 대화에 보내는 지시가 거절되고, 어느 쪽을 업데이트할지 한 줄이 뜨며, 새 대화는 이 컴퓨터에서 돕니다.
- **끊기지 않고 이어 가기 (시험 중, 처음에는 꺼짐)**(12/29, 명세 162): 설정 › 앱 기본정보의 「업데이트 중 작업 유지」나 터미널의 `pnpm app:keeper on`으로 켜면, 그 뒤에 연 대화는 앱이 꺼졌다 켜져도 멈추지 않습니다. 대화마다 작은 프로그램 「에이전트 백그라운드 실행기」가 앱과 따로 떠서 에이전트를 쥐고, 다시 켜진 앱이 같은 에이전트에 다시 붙습니다. 돌던 명령과 뒤의 계산은 한 번만 끝까지 돌고, 답을 기다리던 카드에는 그대로 답합니다. Claude · Codex · Gemini · Grok 등 모든 에이전트가 같습니다(12/30). 멈춤과 일하는 중에 보낸 말도 다시 켜기 전과 같이 됩니다.
  - 새 버전이 에이전트가 받는 지침 · 앱 도구 · 에이전트 프로그램을 바꿨으면 하던 차례를 마친 뒤 새로 엽니다. 막는 자리를 더했으면 새 허락을 주지 않고, 도는 명령과 계산이 끝난 뒤 같은 대화로 새로 엽니다.
  - 앱이 꺼진 때에 돌던 앱 도구(PR 올리기 · 합치기 등)는 결과를 모른다고 에이전트에게 알리고, 저절로 다시 부르지 않습니다.
  - 두 길은 같은 값을 보이고 바꿉니다(설정 폴더의 `agent-keeper`에 `on` · `off`). 끄면 하던 차례와 뒤에서 도는 계산을 마친 뒤 실행기 없이 다시 엽니다. 고른 적이 없으면 처음 값을 따르고, 끔을 고른 앱은 처음 값이 바뀌어도 꺼져 있습니다(1/1).
  - 실행기가 살아 있는데 답이 늦으면 앱은 계산을 끄지 않고 붙을 때까지 기다립니다(1/1). 대화에 「다시 잇는 중」 줄이 보이고, 그동안 보낸 말은 「다음에 보냄」에 두었다가 붙은 뒤 한 번만 넘깁니다. 기다리는 동안은 쉬던 대화도 도는 것으로 보이고, 「멈춤」은 바로 들어 계산까지 끕니다. 기다린 시간은 피드백 대화의 한 차례 한도에 세지 않습니다. 기다리는 중에 앱이 다시 켜지거나 갑자기 꺼져도 같습니다.
  - 기다려도 풀리지 않는 까닭(이 앱이 모르는 버전의 실행기 · 맞지 않는 열쇠 · 없는 소켓이나 열쇠 파일)이면 다시 붙어 보지 않고 까닭을 대화에 적습니다. 그래도 실행기와 계산은 끄지 않고, 같은 세션을 새로 열지도 않습니다. 사용자가 「멈춤」을 누르면 모두 끄고, 다음 지시부터 새로 이어 갑니다(1/1). 그때까지 이 대화는 동시 실행 수와, 앱이 저절로 다시 켤 때 보는 「일하는 대화」에 세지 않습니다.
  - 앱보다 옛 버전의 실행기에도 붙습니다. 하던 차례와 계산이 끝나면 새 버전으로 다시 엽니다(1/1).
  - 앱이 없는 동안 쌓인 출력이 200MB에 닿거나 디스크에 적지 못하면, 실행기는 출력을 더 읽지 않고 에이전트를 기다리게 합니다. 줄은 버리지 않고, 앱이 붙으면 이어 갑니다(1/1).
  - 실행기가 꺼져 다시 붙지 못한 대화는 위의 방식으로 이어 갑니다. 다시 붙은 뒤 앱이 두 번 갑자기 꺼진 대화는 멈춤으로 두고, 이어서 지시하면 다시 시작합니다. 앱이 하루 넘게 켜지지 않으면 쉬는 에이전트는 스스로 꺼집니다.
  - 새 버전은 이 대화들의 차례와 뒤에서 도는 계산을 기다리지 않고, 저절로 여는 차례를 줄 세우지도 않습니다(12/30). 앱 안에서 도는 앱 도구(PR 올리기 · 합치기 등)만 하나에 10분까지, 모두 합쳐 길어야 30분까지 기다립니다. 토론과, 단체방 구성원이나 검토가 답하는 중인 대화는 전처럼 20분까지 기다립니다. 다시 켜는 간격은 똑같이 지킵니다.
- **다시 켜도 남는 허락 · 계획 카드**(11/28): 허락 · 계획 승인을 기다리던 카드는 앱이 다시 켜져도 닫히지 않고 남습니다. 그 대화는 「내 차례」와 알림 종의 답할 것에 남고, 「이어 하기」 대신 카드에 답해서 잇습니다. 카드에는 물은 시각과 다시 켜진 시각이 붙습니다.
  - 물은 뒤 작업 폴더에서 바뀐 것(커밋하지 않은 파일 · 브랜치의 커밋 · main의 새 커밋 · PR 검사)이 없으면 「이상 없음」, 있으면 「⚠ 변경사항 n」이고, 펼치면 많이 바뀐 파일(+n −n)과 커밋 수가 보입니다. 커밋하지 않은 파일이 2,000개를 넘으면 하나씩 세지 않고 「⚠ 변경사항 많음」이고, 1MB가 넘는 파일은 내용 대신 크기와 수정 시각으로 견줍니다.
  - 답하면 같은 대화를 이어 가고, 에이전트에게는 파일 목록 대신 바뀐 파일 · 커밋 수와 함께 git status · git diff로 직접 보라고 알립니다(11/29). 허락했으면 에이전트가 바뀐 것을 보고 다시 판단해, 글자까지 같은 호출 하나만 묻지 않고 통과하고 다른 호출은 새 카드로 다시 묻습니다. 바뀐 것이 있거나 아직 세는 중이면 「늘」은 숨기고 허락은 「네, 변경사항을 보고 다시 판단하게」가 됩니다.
  - 새 버전을 기다리는 동안 화면에서 카드에 답하면, 이어 가는 차례는 입력란에서 보낸 말처럼 줄 서지 않고 바로 시작합니다(12/12). 중앙이 답한 카드는 앱이 여는 차례라 줄을 섭니다.
  - 대화를 저절로 이어 가면 그 대화의 옛 허락 카드는 닫습니다(12/7). 이어 간 차례에 답할 수 없고, 끝난 뒤 답하면 끝난 일을 다시 시키기 때문입니다. 에이전트에게 아직 필요하면 새 카드로 다시 묻습니다. 계획 · 시안 카드는 사용자만 답하므로 남기고, 답을 기다리던 대화는 이어 가지 않으니 카드도 그대로입니다. 남은 카드가 여럿일 때 하나에 답해 대화를 이으면 나머지 허락 카드도 같은 까닭으로 닫습니다(12/22). 카드에 답하지 않고 새 말(내 지시 · 피드백 알림 · 중앙이 전한 말)로 대화가 다시 돌 때도 닫습니다(12/23).
### 목적
- 앱을 고치고 새 버전으로 바꾸는 일이 맡긴 일을 끊거나 잃지 않게 합니다.
### 의도
- 다시 켜짐은 일하는 대화를 기다리되 한없이 미루지 않고(20분), 일하는 날에는 묶어서 드물게(고른 간격) 합니다. 다시 켜진 뒤에는 같은 대화가 멈춘 데서 이어 가고, 답을 기다리던 카드는 사용자의 답을 기다립니다.
### 종결 조건
- 사용자는 다시 켜진 뒤 이어 가기를 실제 연구에 쓴다.
- 사용자는 앱이 다시 켜진 뒤 돌던 대화가 손대지 않아도 이어 가는 것을 본다.
- 사용자는 다시 켜진 뒤에도 남은 허락 · 계획 카드에 답해 그 대화를 잇는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 새 버전은 늘 손으로만 다시 켜기로 할 때.
### 지킬 것
- 다시 켜기는 일하는 대화를 기다리기 시작한 때부터 20분을 넘겨 미루지 않습니다. 그때 명령이 도는 중이면 그 명령까지만, 길어야 30분입니다.
- 줄 선 지시는 파일에 남아 다시 켜져도 잃지 않습니다. 끝난 대화는 깨우지 않습니다.
- 다시 켜진 뒤 허락은 글자까지 같은 호출 하나에만 쓰고, 작업 폴더가 바뀌었으면 「늘」을 주지 않습니다.
- 사용자가 누른 다시 시작에는 간격을 두지 않습니다.
### 결정
- **앱이 다시 켜지면 돌던 에이전트 대화를 같은 대화로 저절로 이어 간다.** (2026-10-30)
  - 출처: #320
- **화면만 바뀐 업데이트는 다시 시작 없이 바꿔 끼우고, 서버 업데이트는 일하는 대화가 끝난 뒤 한다.** (2026-11-19)
  - 출처: #487
- **이어 가는 대화에 멈춘 차례의 마지막 지시를 붙인다.** (2026-11-23)
  - 출처: #638
- **앱이 다시 켜져도 허락 · 계획 카드가 남고, 업데이트가 카드를 기다리지 않는다.** (2026-11-29)
  - 출처: #791
- **일하는 대화를 20분까지만 기다렸다가 새 버전으로 다시 시작한다.** (2026-11-29)
  - 출처: #800
- **업데이트를 기다리는 동안에도 중앙과 사용자가 입력란에서 보낸 말은 바로 시작한다.** (2026-12-01)
  - 출처: #940
- **일하는 대화가 있으면 앱을 켠 뒤 45분이 지나야 저절로 업데이트해 다시 켠다.** (2026-12-02)
  - 까닭: PR이 30분쯤 간격으로 합쳐지는 날, 합칠 때마다 다시 켜지 않고 두세 개씩 묶는다.
  - 출처: #970, 사용자 결정
- **앱이 대화를 저절로 이어 갈 때 옛 허락 카드를 닫는다. 계획 · 시안 카드와 답을 기다리던 대화의 카드는 남긴다.** (2026-12-07)
  - 출처: #1098, 사용자 피드백
- **남은 카드 하나에 답해 대화를 이으면 다른 옛 허락 카드도 닫는다. 이어 가지 못하면 닫은 카드를 되돌린다.** (2026-12-22)
  - 까닭: 이어 간 차례가 끝난 뒤 남은 카드를 허락하자 앱이 끝난 일을 다시 시켰다. 새 말로 대화가 다시 돌 때도 닫는다(12/23): 옛 카드가 새 카드보다 앞에 남아, 거기서 누른 허락을 앱이 버렸다.
  - 다시 볼 때: 닫힌 카드의 일을 에이전트가 다시 묻지 않아 빠뜨리는 일이 보일 때.
  - 출처: 사용자 피드백
- **20분이 되었을 때 도는 명령은 끝까지 기다렸다 끊는다. 더 기다리는 것은 10분까지다.** (2026-12-22)
  - 까닭: 시험이나 PR 올리기가 한가운데서 끊겨, 다시 켜진 뒤 처음부터 다시 돌렸다(사용자 요청). 명령 사이에서 끊으면 잃는 결과가 없다. 앱이 꺼져도 명령만 살려 두는 안은 버렸다. 명령을 부른 에이전트가 함께 꺼져 결과를 받을 곳이 없다.
  - 다시 볼 때: 10분을 넘겨 끊기는 명령이 자주 보일 때.
  - 출처: #1393, 사용자 요청

<!-- en -->
- When the app restarts (new version or restart), running conversations stop for a moment and then continue the same conversation by themselves. The conversation shows "The app restarted. Please continue where you stopped.", and the continue message carries the last instruction of the stopped turn (11/23). It also carries what the user answered on mockup, question and plan cards after that instruction, so the agent does not redo approved work from an older instruction (12/28). Answers on permission cards are not added. Commands running at that moment remain as [Commands cut off by a restart](#/about/agents/interrupted-commands). This is the same whether the app closes in order (service restart, quitting the app, Ctrl-C in the terminal) or goes down suddenly. A conversation the user stopped does not continue, even when the app went off while it was still stopping, and an idle one stays idle (12/26).
  - When a conversation whose background command was cut off continues, the agent first returns an empty result that only notes the cut. The app does not count it as the end of the turn, so it does not ask for a report before the agent has read the continue message or the card answer (12/28).
- A queued conversation queues again with the message it was given. While queued, it keeps its message through any number of restarts. A finished conversation is not woken. A conversation whose running turn already continued twice before finishing stays stopped; send another message and it starts again. Continuing after the app closed in order does not count toward the two (12/26).
  - A conversation whose first turn had started, but whose agent session was not open yet when the app went off, also queues again with the message it was given (12/28). Restarts are counted as above. When it stays stopped after two, that message stays under "Sends next" and is read together with the next one.
  - Central is told about sub-conversations and feedback conversations that stay stopped because they could not continue by themselves (12/28).
- A new version that only changes screens does not restart, so conversations are not cut off (11/19).
- **While a new version waits** (11/29, 12/1): restarting into a new version waits up to 20 minutes for working agent conversations (Central included) to finish, and meanwhile Settings › About this app and the rail show "Update waiting". "Restart now" restarts at once, and the conversations carry on after it.
  - While it waits, turns the app opens by itself (sub-conversations opened by Central, feedback conversations, messages passed on by Central, report requests) queue as "Queued". Central (wake-ups included) and what the user sends from an input box (sent to a queued conversation, it goes with the queued turn) start at once (12/1 feedback). A message to a conversation with a background command running also goes through.
  - Queued messages stay in a file and start after the restart, or at once if the new version goes away and the wait ends. A queued conversation shows why, in its input box and in the work status: "Starts once the update wait is over" (11/30, work status 12/28).
  - A running turn (including one that started at once) is waited for only up to 20 minutes from when the wait began, then the app restarts and the same conversation carries on, so the restart is never later than that. Queuing also lasts only those 20 minutes. If a command such as a test run or a pull request submission is running when the 20 minutes end, the app waits up to 10 more minutes for it to finish, and queuing lasts until then (12/22).
- **Once per chosen interval during work** (12/2 user decision "while I work, only once every 30–60 minutes", 12/29 "let the user set the interval"): while the app is in use or a conversation is working, the app restarts, or starts the wait above, only after the chosen interval since it last started. The choices are as soon as ready, 30 minutes, 45 minutes (the first value), 1 hour, 3 hours and only when idle, and a change applies at once. Before that, the app downloads and builds the new version and queues nothing. When idle (not used for 5 minutes, with no running agent or computation) it restarts at once with no gap, and "Update and restart" or "Restart now" pressed by the user has no gap either (`BUSY_RESTART_GAP_MS`).
- A conversation that waits for a subscription limit to reset still continues at that time, once, after the app restarts. If the app went off while handing work to another agent, it goes back to before the hand-over and hands it over again (12/25, [Which account a conversation runs on](#/about/agents/chat-accounts)).
- **Changed app tool descriptions** (1/2): Claude Code keeps using the tool descriptions a conversation first received when that conversation is reopened. So when the app reopens a Claude conversation, it compares what the conversation received with the current descriptions and adds only the changed fields and descriptions to the first message. Each change is told once, and after the context is summarized the conversation receives the new descriptions.
- **Changed guides** (1/2): a reopened Claude conversation also keeps the guides it first received. So when the app reopens it, the app compares the guides it received with the current ones (including the scope, the write level and plan first) and adds only the new lines, the lines moved to another section and the dropped lines, with their headings, to the first message. Lines that only changed order are not told. Each change is told once, and after the context is summarized the conversation receives the new guides. Guides that change while a conversation is open are told the next time it is reopened. Conversations of other agents, such as Codex, are not told yet.
- An app that cannot restart itself (a development run not running as a service, and so on) does not wait, so it queues nothing. A conversation with a calculation running in the background is waited for until the calculation ends, whether or not a turn runs.
- On a device that is read-only because its contract number differs from the server's, messages to the server's conversations are refused, one line says which side to update, and new conversations run on this computer.
- **Carrying on without a break (being tried, off at first)** (12/29, spec 162): "Keep agents working through updates" in Settings › About this app, or `pnpm app:keeper on` in a terminal, makes conversations opened after that keep running while the app restarts. A small program, the agent background runner, runs apart from the app for each conversation and holds the agent, and the restarted app attaches to the same agent again. Running commands and background computations run once to the end, and a card that was waiting is answered as it is. This is the same for every agent, such as Claude, Codex, Gemini and Grok (12/30). Stopping and messages sent while it works behave as they did before the restart.
  - If the new version changed the guides, the app tools or the agent program, the agent is reopened after its turn ends. If it added places that are blocked, the old agent gets no new permission and is reopened in the same conversation once its commands and computations end.
  - An app tool that was running when the app went off (submitting or merging a pull request and so on) is reported to the agent as having an unknown result and is not called again by itself.
  - Both ways show and change the same value (`on` or `off` in `agent-keeper` in the settings folder). When turned off, a conversation reopens without the runner once its turn and background computations end. An app where nothing was chosen follows the first value, and an app where off was chosen stays off even if the first value changes (1/1).
  - When the runner is alive but slow to answer, the app waits until it can attach and does not end the computation (1/1). The conversation shows a "Reconnecting" line, and messages sent meanwhile stay under "Sends next" and go to the agent once, after it attaches. While it waits, an idle conversation also shows as working, and Stop works at once and ends the computation too. The wait does not count toward the per-turn limit of feedback conversations, also when the app restarts or crashes during it.
  - When waiting cannot help (a runner version this app does not know, a key that does not match, a missing socket or key file), the app stops trying and writes the reason in the conversation. It still does not end the runner or the computation, and does not open the same session again. When the user presses Stop, all of it ends, and the next message continues in a new agent (1/1). Until then, this conversation does not count toward the number running at once, nor as a working conversation when the app decides to restart by itself.
  - The app also attaches to a runner of an older version, and reopens the conversation with the new version once its turn and computations end (1/1).
  - When output kept while the app is away reaches 200 MB, or cannot be written to disk, the runner stops reading it and the agent waits. No line is thrown away, and it goes on when the app attaches (1/1).
  - A conversation whose runner is gone carries on in the way above. If the app crashed twice after attaching, the conversation stays stopped until the user gives the next instruction. If the app stays off for more than a day, resting agents end by themselves.
  - A new version does not wait for the turns or background computations of these conversations, and turns the app opens by itself do not queue (12/30). It waits only for app tools running inside the app (submitting or merging a pull request, for example): up to 10 minutes for each, 30 minutes in all. Debates, and conversations where a room member or a review is still answering, are waited for up to 20 minutes as before. The restart interval applies in the same way.
- **Permission and plan cards survive a restart** (11/28): a card waiting for permission or plan approval is not closed when the app restarts; it stays. The conversation stays in "Your turn" and in the bell's answers, and the user continues it by answering the card instead of "Continue". The card carries the time it asked and the time of the restart.
  - When nothing changed in the work folder since it asked (uncommitted files, commits on the branch, new commits on main, PR checks), it says "No changes"; otherwise "⚠ n changes", which opens to the most-changed files (+n −n) and the commit count. Over 2,000 uncommitted files are not counted one by one ("⚠ Many changes"), and files over 1 MB are compared by size and modification time instead of content.
  - Answering continues the same conversation, and the agent is told the changed files and commit count and asked to look with git status and git diff itself (11/29). If the user allowed it, the agent looks at the changes and judges again: only the one call with exactly the same text passes without asking, and other calls ask with a new card. While there are changes or counting is not done, "Always" is hidden and the permission reads "Yes, look at the changes and judge again".
  - While a new version waits, answering a card on screen starts the continued turn at once instead of queuing, like a message from the input box (12/12). A card Central answered queues, as a turn the app opens.
  - When a conversation continues by itself, its old permission cards close (12/7): they could not be answered during the continued turn, and answering after it would make the agent redo finished work. If the agent still needs it, it asks again with a new card. Plan and mockup cards stay because only the user answers them, and a conversation that was waiting for the user's answer does not continue by itself, so its cards stay too. When several cards are left, answering one continues the conversation and closes the other permission cards for the same reason (12/22). They also close when a new message (yours, a feedback notice or one passed on by Central) starts the conversation again without an answer to the card (12/23).
### Purpose
- Keep fixing the app and switching to a new version from cutting off or losing handed-off work.
### Intent
- A restart waits for working conversations without putting it off forever (20 minutes), and on working days it comes rarely and in batches (the chosen interval). After a restart the same conversation continues where it stopped, and a card that waited for the user's answer keeps waiting for it.
### Done when
- The user actually uses carrying on after a restart in their research.
- The user sees running conversations carry on after the app restarts without their help.
- The user answers a permission or plan card that survived a restart and continue that conversation.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides to always restart into a new version by hand.
### Keep
- A restart is never put off more than 20 minutes from when the wait for working conversations began, or 30 at most when a command is still running then.
- Queued messages are kept in a file and survive restarts. A finished conversation is not woken.
- After a restart, a permission covers only the one call with exactly the same text, and "Always" is not offered when the work folder changed.
- A restart the user presses has no gap.
### Decisions
- **When the app restarts, running agent conversations continue in the same conversation by themselves.** (2026-10-30)
  - Source: #320
- **An update that only changes screens swaps in without a restart, and a server update waits until working conversations end.** (2026-11-19)
  - Source: #487
- **The continue message carries the last instruction of the stopped turn.** (2026-11-23)
  - Source: #638
- **Permission and plan cards survive a restart, and updates do not wait for cards.** (2026-11-29)
  - Source: #791
- **The server waits for working conversations only up to 20 minutes before restarting into a new version.** (2026-11-29)
  - Source: #800
- **While an update waits, Central and what the user sends from an input box still start at once.** (2026-12-01)
  - Source: #940
- **With a working conversation, the app updates and restarts by itself only 45 minutes after it started.** (2026-12-02)
  - Why: on days when pull requests merge about every 30 minutes, restarts are batched two or three at a time instead of one per merge.
  - Source: #970, user decision
- **When the app continues a conversation by itself, it closes the old permission cards. Plan and mockup cards, and the cards of a conversation that was waiting for an answer, stay.** (2026-12-07)
  - Source: #1098, user feedback
- **Answering one leftover card to continue the conversation also closes the other old permission cards. If continuing fails, the closed cards come back.** (2026-12-22)
  - Why: allowing a leftover card after the continued turn had ended made the app redo finished work. A new message that starts the conversation again closes them too (12/23): the old card stayed in front of the new one, and the app threw away a permission given there.
  - Revisit when: the agent is seen skipping the work of a closed card instead of asking again.
  - Source: user feedback
- **A command running when the 20 minutes end is waited for before the cut, up to 10 more minutes.** (2026-12-22)
  - Why: tests and pull request submissions were cut midway and ran again from the start after the restart (user request). A cut between commands loses no result. Keeping only the command alive while the app is off was not chosen: the agent that called it ends too, so nothing receives the result.
  - Revisit when: commands longer than the 10 minutes are often cut.
  - Source: #1393, user request
