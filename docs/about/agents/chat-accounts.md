---
id: chat-accounts
card: feature
tier: core
status: active
definition: layout/agents
component: 대화가 도는 계정
title: { ko: 대화가 도는 계정, en: Which account a conversation runs on }
goal:
  ko: 사용자는 Claude · Codex 계정을 여럿 더해 두고, 대화마다 어느 계정으로 도는지 한 규칙으로 알고 바꾸며, 기기마다의 계정과 한도를 한 곳에서 본다.
  en: The user adds several Claude and Codex accounts, knows and changes which account each conversation runs on by one rule, and sees every device's accounts and limits in one place.
summary:
  ko: Claude · Codex 계정을 여럿 더해 두고, 대화가 어느 계정으로 돌지는 한 규칙으로 정합니다. 그 대화에서 직접 고른 계정, 없으면 설정의 기본 계정(중앙은 중앙이 쓸 계정), 그것도 없으면 이 컴퓨터. 지금 도는 계정은 입력란의 모델 단추에 늘 보입니다.
  en: Add several Claude and Codex accounts; one rule decides which account a conversation runs on. The account picked in that conversation, else the default account in Settings (Central has its own), else this computer. The account in use always shows on the model button of the input box.
code:
  - apps/server/src/claudeAccounts.ts
  - apps/server/src/accountRemove.ts
  - apps/server/src/accountSessions.ts
  - apps/server/src/routes/claudeAccounts.ts
  - apps/web/src/ClaudeAccountsSettings.tsx
  - apps/web/src/AgentAccountTable.tsx
  - apps/web/src/accountOrder.ts
  - apps/web/src/AgentAccountRemote.tsx
  - apps/web/src/AgentAccountAdd.tsx
  - apps/web/src/AgentAccountRoles.tsx
  - apps/web/src/AgentDefaults.tsx
  - apps/web/src/AgentMergeNotice.tsx
  - packages/core/src/agent-kinds.ts
  - apps/web/src/AgentPick.tsx
  - apps/web/src/AgentUsageCard.tsx
  - apps/server/src/agentKinds.ts
  - apps/server/src/agentApiLimit.ts
  - apps/server/src/agentSpend.ts
  - apps/server/src/claudeLogin.ts
  - apps/server/src/agentLimits.ts
  - apps/server/src/agentAccounts.ts
  - apps/server/src/nextAccounts.ts
  - apps/server/src/routes/nextAccounts.ts
  - apps/server/src/agentNextChats.ts
  - apps/server/src/agentHandOver.ts
  - apps/server/src/agentLimitTime.ts
  - apps/web/src/NextAccounts.tsx
  - apps/web/src/api/claudeAccounts.ts
  - apps/server/src/agentAccountCard.ts
  - apps/server/src/mcpAccountCard.ts
  - apps/web/src/AgentAccountCard.tsx
  - packages/core/src/contract/accountCard.ts
---
<!-- ko -->
- **계정 더하기**(11/16): 설정 › 에이전트 › 에이전트 계정과 기기관리(여러 기기로 쓰기가 꺼져 있으면 이름이 「에이전트 계정」)의 **기기별 계정** 표(줄 하나 = 한 기기의 계정 하나, 12/1 시안 「에이전트 설정 탭 넷」) 맨 아래 「＋ 계정 추가」 창에서 종류(Claude 구독 · Claude 콘솔 · Codex)와 이름을 넣으면 브라우저가 열리고, 그 계정으로 한 번 로그인하면 앱이 계정마다 따로 된 폴더에 로그인을 담아 다시 묻지 않습니다(코드가 보이면 그 줄에 넣습니다). 「기기 기본 로그인」 줄은 이 컴퓨터의 Claude Code(터미널의 claude)에 로그인한 계정이고, 깔리지 않았으면 깔 명령을, 로그인이 없으면 로그인 방법을 보입니다.
  - **Codex 계정**도 같은 모양입니다(11/20): 브라우저에서 ChatGPT로 로그인하고(코드 없음), 계정마다 따로 된 폴더를 쓰며 이 컴퓨터 Codex의 설정(config.toml)을 복사해 둡니다. 「기기 기본 로그인」 줄에는 「다른 계정으로」도 있습니다.
- **한 규칙**(12/1): 대화가 도는 계정은 차례를 열 때마다 이 차례로 정합니다.
  - ① 그 대화에서 **직접 고른 계정**(「이 컴퓨터」를 고른 것도)
  - ② 없으면 설정의 **기본 계정**(설정 › 에이전트 › 대화 기본 설정, 12/26). 중앙 대화는 **중앙이 쓸 계정**(에이전트 계정과 기기관리)을 먼저 따릅니다. 종류마다 고르던 계정은 기본 하나로 합쳤습니다. 기본 계정에 돈이 들 수 있거나 확인하지 못했으면 앱이 합치지 않고, 사용자가 기본 계정을 고를 때까지 종류마다 전에 고른 계정을 씁니다.
  - ③ 그것도 없으면 **이 컴퓨터**. 기본 계정은 처음에는 이 컴퓨터입니다. 기본 계정은 그 밖의 Claude 일(제목 짓기 · 묻기 등)도 씁니다. 추가한 계정의 쓸 곳은 앱이 정하지 않습니다(12/25 전에는 처음 추가한 계정을 중앙과 피드백 처리에 썼습니다).
- **돈이 들 수 있는 계정은 사용자만 고릅니다**(12/25): 콘솔 계정, API 키, 추가 사용량이 켜졌거나 확인되지 않은 구독이 그런 계정입니다. 계정을 추가하고, 로그인하고, 빼는 것은 화면에서만 됩니다. 기본 계정과 중앙이 쓸 계정은 화면에서 정하거나, 중앙이 제안한 설정 카드에서 사용자가 승인해 정합니다(12/26, 명세 139, [중앙 대화](#/about/agents/central-conversation)). 그런 계정이면 설정 카드에도 「설정 열기」만 있어, 설정 화면에서 앱 비밀번호를 넣어야 정해집니다. 에이전트의 직접 요청은 거절합니다. 에이전트가 대화를 열거나 작업을 맡기거나 설정을 바꾸며 그런 계정을 지정해도 거절합니다. 추가 사용량을 10분 안에 읽지 못한 계정도 확인되지 않은 계정입니다. 앱이 저절로 고르거나 옮기는 계정에도 넣지 않습니다.
- **에이전트는 돈이 드는 계정을 카드로 제안합니다**(12/26, 명세 140): 도구 `account_propose`가 대화에 「이 대화를 돈 드는 계정으로 바꿀까요?」 카드를 엽니다. 카드를 여는 것만으로는 계정이 바뀌지 않습니다.
  - 카드에는 에이전트의 설명 한 줄과 계정 목록이 있습니다. 맨 위가 지금 계정이고, 줄마다 요금제 · 드는 돈 · 한도를 쓴 양이 보입니다. 에이전트가 적는 것은 설명뿐입니다. 지금 계정과 바꿀 계정, 이번 달 추정은 앱이 적습니다. 추정이 없는 계정은 돈이 드는 이유를 보입니다.
  - 「이 계정으로 바꾸기」를 누르면 그 대화 하나의 계정만 바뀌고 대화가 이어집니다. 비밀번호는 묻지 않습니다. 「거절 · 이유 쓰기」의 이유는 대화에 전합니다. 멈춘 대화는 거절로 깨우지 않고 다음 말에 붙여 전합니다.
  - 사용자만 화면에서 답합니다. 중앙이 대신 답하지 못하고, 권한 「자동」이나 「늘 허락」도 이 카드를 건너뛰지 않습니다.
  - 카드가 뜬 뒤 그 계정이 없어졌거나, 로그아웃되었거나, 대화의 계정이 달라졌으면 바꾸지 않고 까닭을 알립니다.
  - 바꿀 계정은 제안한 것이 골라져 있고, 사용자가 같은 에이전트의 로그인한 다른 계정으로 바꿔 고를 수 있습니다.
  - 일하는 중에 누르면 차례가 끝난 뒤 저절로 바뀝니다. 그 전에는 「취소」로 거둡니다. 사용자가 대화를 멈췄으면 계정만 바꾸고 다시 일하게 하지 않습니다. 그 전에 대화를 보관하거나 앱이 다시 켜지면 바꾸지 않고 카드를 다시 엽니다.
  - 대화는 자기 계정만 제안합니다. 중앙은 다른 대화의 계정도 제안하고, 카드는 그 대화에 뜹니다. 한도에 걸린 대화는 스스로 제안할 수 없기 때문입니다. 한 대화에 이 카드는 하나만 열리고, 새 제안이 옛 카드를 대신합니다.
- **고르지 않은 열린 대화는 설정을 따라갑니다**(12/1): 기본 계정을 바꾸면, 계정을 직접 고르지 않은 열린 대화가 **다음 차례부터** 그 계정으로 돕니다(쉬는 대화는 표시가 바로 바뀝니다). 도는 차례의 계정은 중간에 바뀌지 않고, 뒤에서 명령이 도는 대화는 그 명령이 끝난 뒤의 차례부터입니다. 계정이 바뀌면 그 대화의 기록 파일을 새 계정 폴더로 옮겨 앞 내용을 잇습니다.
- **지금 도는 계정**: 계정이 둘 이상이면 입력란의 모델 단추에 「Opus · Pro」처럼 계정 이름이 늘 붙습니다(좁은 패널 · 폰에서는 모델 이름이 숨고 로고 옆에 계정 이름만 남습니다). 「이 대화」 기본정보의 계정 칸에도 있습니다.
- **이 대화만 바꾸기**: 모델 메뉴 맨 아래 줄의 **계정** 단추를 누르면 바로 위에 계정 목록이 뜹니다. 고르거나 `Esc`나 바깥을 누르면 그 목록만 닫히고 메뉴는 열려 있습니다(12/23). 목록 맨 위 「설정을 따름 · Pro」는 설정의 계정을 따르는 것이고, 그 아래 계정을 고르면 이 대화에서 직접 고른 것입니다. 직접 고른 대화는 설정을 바꿔도 그대로이고, 「설정을 따름」을 고르면 다시 따라갑니다. 지금 계정의 로그인이 풀렸으면 그 줄에 「로그인 풀림」과 설정 링크가 나옵니다. 계정이 달라지는 선택은 일하는 중에는 막습니다. 새 대화 · 중앙 시작도 같습니다: 고르지 않으면 설정의 계정으로 보이고 그 설정을 따릅니다.
- **설정의 줄**: 대화 기본 설정에, 다른 계정을 직접 골라 도는 열린(보관하지 않은) 대화가 있으면 그 수가 「1개 ›」로 보이고, 누르면 그 대화들이 링크로 펼쳐집니다. 계정 줄의 「역할」 칸은 그 계정이 기본인지, 중앙이 쓰는지 보입니다.
- **중앙 새로 시작**: 새 중앙은 옛 중앙에서 직접 고른 계정만 잇고, 아니면 중앙의 계정을 따릅니다.
- **지운 계정**: 계정을 빼면 그 계정을 쓰던 중앙은 기본 계정으로, 기본 계정이었으면 이 컴퓨터로, 그 계정을 직접 골랐던 대화는 규칙의 다음 단계(설정의 계정 → 이 컴퓨터)로 내려갑니다. 지운 계정 폴더에 있던 기록은 잇지 못해 새로 시작합니다.
- **한도**: 계정 줄마다 **5시간 · 이번 주 한도**를 얼마 썼는지 막대와 %로, 이번 주 한도가 다시 차는 시각과 함께 보입니다. 80%를 넘으면 막대가 주의 색(노랑)입니다. 계정에 따라 Claude가 5시간 값을 주지 않고 이번 주 값만 주는데(12/2), 그때는 5시간 막대 자리에 흐린 한 줄 「5시간 — Claude가 알려 주지 않음」이 보입니다: 앱이 숨긴 것이 아니라 Claude 쪽에서 오지 않은 값입니다. `/usage` 카드도 같습니다. 값은 그 계정으로 마지막에 돈 대화가 남긴 것(Claude는 대화 중 받은 한도 알림과 `/usage` 자료, Codex는 기록 파일)과 앱이 토큰을 쓰지 않고 새로 물은 값(12/25부터 Codex도) 가운데 새것이라, 묻지 못했거나 읽지 못하면 「한도: 아직 모름」입니다.
- **한도에 걸리면 이어 가기**(12/25, 명세 137): 구독 한도로 멈춘 대화는 한도가 풀리는 때에 저절로 이어 가고, 작업 현황에 「13:20에 저절로 이어 감」과 예약을 지우는 ×가 보입니다. 계정마다 하나를 먼저 잇고, 잘 돌면 나머지를 1분 간격으로 잇습니다. 멈춘 것 · 보관한 것 · 카드의 답을 기다리는 것 · 새 말을 받은 것, 콘솔 지출 한도와 크레딧으로 멈춘 것은 잇지 않습니다. 풀리는 때를 모르면 말을 보내지 않고 남은 한도만 30분마다 다시 봅니다. 새 커밋이나 고친 파일 없이 잇달아 3번 다시 걸리면 이어 가기를 닫고 사용자 차례로 남깁니다(Claude와 Codex가 주고받은 것도 함께 셉니다). 옮긴 계정의 로그인이 풀려 있으면 그다음 계정으로 가거나 기다립니다.
  - **이어서 할 계정**(설정 › 에이전트 › 에이전트 계정과 기기관리): 사용자가 Claude 구독과 Codex 요금제 계정의 차례와 계정마다 「여기까지 쓰기」(처음 80%)를 정합니다. 처음에는 비어 있고, 비어 있으면 기다렸다 잇기만 합니다. 쓴 만큼 돈을 내는 계정, 추가 사용량을 켠 계정, 종류를 확인하지 못한 계정은 넣지 못하고 그 까닭이 보입니다. Claude의 추가 사용량과 Codex의 크레딧은 꺼져 있거나 없다고 확인될 때만 넣고, 넘기기 바로 앞에는 10분 안에 읽은 값만 믿습니다. 지금 쓰는 계정으로 저절로 이을 때도 같습니다. 값이 오래됐거나 모르면 사용량을 한 번 새로 읽고, 그래도 모르면 멈추고 이유를 보입니다. 사용자가 직접 보내는 말은 막지 않습니다. Gemini는 앱에서 API 키로 돌아 넣지 않습니다.
  - **옮기는 것은 중앙 대화가 합니다**(12/25 사용자 결정). 한도에 걸린 대화를 옮길 계정이 있으면 앱이 중앙을 깨우고, 중앙이 `chat_move`로 옮깁니다. 중앙이 없으면 엽니다. 돈 · 로그인 · 남은 한도는 옮기기 바로 앞에 앱이 다시 봅니다. 중앙이 답하지 않으면 앱이 30분마다 3번까지 다시 부탁합니다. 그래도 중앙이 옮기지 않으면 앱도 옮기지 않고, 그 대화는 자기 계정의 한도가 풀릴 때 저절로 이어 갑니다. 돈 때문에 옮기지 못한 계정과 이유는 이어 가기 줄에 보입니다.
  - **중앙이 막히면 앱이 직접 옮깁니다**(12/26 사용자 결정). 중앙의 계정이 한도에 걸렸거나, 로그인이 풀렸거나, 돈이 들 수 있어 앱이 깨우지 않거나, 부탁받은 중앙이 오류로 멈춘 때입니다. 사용자가 정한 계정과 차례를 그대로 쓰고, 돈 · 로그인 · 남은 한도를 똑같이 다시 봅니다. 목록에 없는 앞 계정으로는 앱이 직접 되돌리지 않습니다: 대화는 중앙이나 쓸 수 있는 계정이 풀리기를 기다립니다. 중앙 대화 자신도 한도에 걸리면 목록의 계정으로 옮깁니다. 그 계정까지 막혔을 때 중앙이 쓸 계정이 풀려 있으면, 몇 번을 옮겼어도 그 계정으로 먼저 돌아가고, 중앙이 쓸 계정을 바꾸면 바로 따라갑니다.
  - **지금은 Claude 계정끼리만 옮깁니다**(12/25 사용자 결정). Codex의 격리를 확인한 뒤에 아래의 Codex로 넘기기를 켭니다.
  - 맡긴 일(명세 · 피드백의 대화)은 정한 값을 넘으면 하던 차례에서 올리고 정리한 뒤 다음 계정이 잇습니다. 사용자가 직접 친 말로 연 차례에는 정리를 부탁하지 않습니다. 사용자가 직접 연 대화는 실제로 한도에 걸렸을 때, 같은 에이전트의 다른 계정으로만 잇습니다.
  - 앱이 옮긴 계정은 직접 고른 것으로 치지 않습니다. 앞 계정에 자리가 생겨도 옮긴 계정에 머물고, 기본 계정을 바꾸면 그 설정을 따릅니다.
  - 다른 Claude 계정(또는 다른 Codex 계정)으로는 같은 대화를 그대로 잇습니다. Claude와 Codex 사이에서는 맡긴 앱 고치기만, 새 대화가 같은 작업 폴더 · 브랜치 · PR에서 잇습니다. 앞 대화는 「넘김」이 되고 앱과 다른 대화의 말을 받지 않습니다. 사용자가 앞 대화에 직접 말하면 일을 되찾습니다(이은 대화가 일하는 중이면 거절).
  - Claude에서 Codex로는 앞 대화의 권한과 설정의 「격리가 없는 대화의 권한」이 둘 다 「편집 자동」 이상일 때만 넘깁니다. 이 설정의 처음 값은 「묻기」라, 바꾸지 않으면 Codex로 넘어가지 않고 한도가 풀리기를 기다립니다. 넘기지 못하는 이유는 작업 현황의 이어 가기 줄에 보입니다. Codex는 자기 샌드박스(작업 폴더 안에만 쓰기)로 돌아, 폴더 안의 고치기와 명령은 앱의 허락 판정을 거치지 않습니다. 앱의 판정은 Codex가 스스로 묻는 일에만 듭니다.
  - 넘겨받은 Codex 대화는 허락 카드에서 기다리지 않습니다. 그 일은 「묻지 않고 남겨 둠」으로 닫고, Claude의 한도가 풀리면 Claude가 잇습니다. 권한 설정은 앞 대화와 Codex 설정 가운데 좁은 쪽이고, Claude로 돌아갈 때도 좁은 쪽을 씁니다. 넘겨받은 대화가 한도가 아닌 오류로 멈추면 앞 에이전트가 다시 잇습니다. 앱의 격리 안에서 쓴 적이 있는 작업 폴더의 일은, 격리를 끈 뒤에도 Codex에 넘기지 않고 기다립니다.
- **로그인이 만료되면**(12/22): Claude 로그인이 만료되면 대화는 영어 오류 대신 어느 계정의 로그인이 만료됐는지와 할 일을 보입니다. 앱으로 더한 계정이면 기기별 계정 표의 그 줄에 「로그인」이 다시 생기고, 그것을 눌러 로그인한 뒤 다시 보냅니다. 그 계정으로 Claude가 다시 답하면 표시가 풀립니다. 「기기 기본 로그인」이면 그 컴퓨터의 터미널에서 `claude auth login`으로 로그인합니다. 노트의 질문과 곁 질문도 같은 안내를 보입니다. 앱은 로그인을 스스로 시작하지 않습니다.
- **줄 순서**(12/4): 기기별 계정 표의 줄 앞 손잡이를 끌거나, 손잡이에서 ↑ ↓ 키를 눌러 순서를 바꿉니다. 순서는 이 브라우저에만 남고, 새 계정은 끝에 붙습니다. 손가락으로 쓰는 화면에는 손잡이가 없습니다.
- **서버를 쓰는 맥 · 기기별 계정**(12/1 사용자 결정 「설정은 계정으로 로그인된 기기별 계정을 모아서 보고 다 같이 관리하는 중앙 통제실」): 대화는 대화가 도는 컴퓨터의 계정으로 돕니다. 서버로 정한 컴퓨터가 따로 있는 맥에서는 기기별 계정 표 맨 위가 **서버의 Claude · Codex 계정 줄**(한도 포함, 기기 칸에 「서버」)이고, 기본 계정과 중앙이 쓸 계정도 서버에 적힙니다. 서버 줄에서 더한 계정은 휴지통으로 뺄 수 있고 서버가 바로 뺍니다(12/2). 로그인이 풀린 계정은 「로그인」으로 다시 로그인합니다(아래 「다른 기기에 로그인하기」). 기기 기본 로그인은 「그 기기에서」입니다. 그 아래 **이 컴퓨터 줄**은 새 대화에서 「이 컴퓨터」을 고른 대화에만 쓰이고 여기서 더하고 로그인합니다. 서버에 닿지 않으면 이 컴퓨터 목록과 그 까닭이 보입니다. 맨 아래 **다른 기기 줄**은 이 앱을 쓰는 다른 컴퓨터마다 그곳의 Claude · Codex 계정과 5시간 · 이번 주 한도이고(기기가 서버에 1분마다 보내는 알림에 실음, 서버가 없으면 개인 저장소의 마지막 값이라 한도는 「아직 모름」), 꺼진 기기는 흐리게 보입니다.
- **다른 기기 계정 빼기**(12/2, 결정 5 「지금은 다른 기기 계정 빼기까지, 목표는 이 화면에서 로그인까지」): 다른 기기 줄에서 앱으로 더한 계정은 휴지통으로 뺍니다. 확인 창에 언제 빠지는지와 무엇이 남는지(대화 · 기록, 그 기기의 기본 계정)를 적습니다. 서버가 걸어 두고(서버를 다시 켜도 남음), 그 기기가 다음에 서버에 알릴 때(켜져 있으면 1분 안, 꺼져 있으면 켜진 뒤) 답으로 받아 그 계정을 로그아웃하고 로그인 폴더를 지웁니다. 그동안 줄에는 「빼는 중」이 보이고, 뺀 뒤의 알림에 그 계정이 없으면 서버가 표시를 지웁니다(답이 닿지 않아 계정이 그대로면 다시 보냅니다). 기기 기본 로그인은 그 기기의 터미널에서 바꾸므로 「그 기기에서」이고, 서버로 정한 컴퓨터가 없으면 걸어 둘 곳이 없어 휴지통이 보이지 않습니다. 로그인이 풀린 다른 기기 계정도 표에 「로그인하지 않았습니다」로 보입니다.
- **다른 기기에 로그인하기**(12/2, 결정 5의 목표): 「＋ 계정 추가」 창의 「기기」에서 서버나 켜진 다른 기기를 고르면(서버로 정한 컴퓨터가 있을 때), 또는 그 기기 줄의 「로그인」을 누르면 서버가 그 일을 걸어 둡니다. 그 기기가 다음 알림 때(켜져 있으면 1분 안, 서버면 바로) 받아 로그인을 열고, 로그인 주소를 알림에 실어 보냅니다. 표의 그 줄 아래에 「이 주소를 열어 그 계정으로 로그인하세요」가 보이고, 이 브라우저에서 로그인합니다. Claude는 브라우저가 보여 준 코드를 그 줄에 넣으면 그 기기로 돌아가고, Codex는 기기 코드 로그인(`codex login --device-auth`)이라 그 줄에 보이는 한 번 쓰는 코드를 로그인 페이지에 넣습니다. 그 기기는 로그인하는 동안 5초마다, 일을 건 화면의 맥도 10분 동안 5초마다 서버에 알려 한 단계가 몇 초 안에 넘어갑니다. 걸어 둔 일은 서버 메모리에만 두고 10분 뒤 거둡니다(꺼진 기기가 한참 뒤 로그인을 띄우지 않게). 그 기기가 일을 하지 못하면(그 에이전트가 없음 등) 까닭이 그 기기 줄 위에 보입니다. 콘솔 계정의 월 한도는 다른 기기에 더할 때 적지 않습니다.
- 입력란의 계정 메뉴도 대화가 도는 컴퓨터의 계정만 보입니다. 새 대화에서 그 컴퓨터에 없는 계정을 고르면 전에는 조용히 대화 종류의 계정으로 돌았고, 지금은 「고른 계정이 없습니다」로 거절합니다.
### 목적
- 한도가 있는 여러 계정을 나눠 쓰면서도, 어느 대화가 어느 계정으로 도는지 헷갈리지 않게 합니다.
### 의도
- 계정은 한 규칙(직접 고른 계정 → 설정의 계정 → 이 컴퓨터)으로만 정하고, 화면은 지금 도는 계정을 늘 보입니다. 설정은 기기마다의 계정을 모아 함께 다루는 한 곳입니다. 앱은 비밀번호 · 토큰을 갖지 않습니다.
### 종결 조건
- 사용자는 계정을 여럿 더해 실제 연구에 쓴다.
- 사용자는 입력란에서 지금 도는 계정을 보고, 필요하면 그 대화만 바꾼다.
- 사용자는 기기별 계정 표에서 서버 · 이 컴퓨터 · 다른 기기의 계정과 한도를 보고 더하거나 뺀다.
### 범위 밖
- 쓴 만큼 돈을 내는 계정으로 저절로 넘기는 것.
- 에이전트가 계정을 더하거나 빼거나 로그인을 거는 것. 사람만 설정 화면에서 합니다.
### 중단 조건
- 설정을 바꿨는데 열린 대화가 다른 계정으로 도는 일이 다시 보이면 멈추고 `accountOf`부터 봅니다.
### 지킬 것
- 대화의 계정을 정하는 곳은 `accountOf` 하나입니다. 대화를 만들 때 종류의 계정을 복사해 굳히지 않습니다(12/1 전에는 그래서 설정을 바꿔도 열린 대화가 옛 계정으로 돌았고, 화면은 적용된 것처럼 보였습니다).
- 돈이 들 수 있거나 확인하지 못한 계정으로는 앱이 대화도 기본 계정도 옮기지 않습니다. 화면에서 계정을 뺄 때 대화가 그런 계정으로 넘어가게 되면 빼지 않고, 쓸 계정을 먼저 고르게 합니다.
- 에이전트를 여는 때에만 계정을 정합니다. 도는 차례의 환경은 바꾸지 않습니다.
- 「이 컴퓨터」로 돌 때는 설정 폴더를 못 박지 않습니다(`CLAUDE_CONFIG_DIR`을 기본 폴더로 적으면 Claude Code가 로그인을 다른 곳에서 찾습니다).
- 앱은 비밀번호 · 토큰을 읽거나 저장하지 않습니다. 계정 목록 응답에는 이름 · 요금제 · 한도 · 수만 싣습니다.
- 대화 파일의 `account`는 지금 도는(기록 파일이 있는) 계정이고 `accountBy`가 직접 고름(`pick`) · 종류를 따름(`kind`)입니다. `accountBy`가 없는 옛 대화는 계정이 비었거나 그 종류의 계정과 같으면 따르는 것으로, 다르면 직접 고른 것으로 봅니다(다른 계정을 저절로 바꾸지 않습니다).
- 계정의 한도는 기기 알림에만 싣고 개인 저장소의 device.yaml에는 적지 않습니다(한도가 바뀔 때마다 커밋이 생기지 않게). 이 칸을 모르는 옛 버전은 계약 검사 앞에서 버립니다(`knownOnly`).
- 다른 기기의 로그인 주소 · 코드는 서버에 보내는 알림과 서버 메모리에만 두고 개인 저장소의 device.yaml에는 적지 않습니다. 토큰은 그 기기 밖으로 나가지 않습니다. 다른 기기 로그인도 사람이 설정 화면에서만 겁니다(에이전트는 403).
- 다른 기기 계정 빼기는 계정의 번호(id)로 가리키고, 번호는 그 기기가 알린 계정에만 있습니다(번호를 모르는 옛 버전의 기기에는 휴지통이 보이지 않습니다). 빼기는 사람이 설정 화면에서만 합니다. 에이전트(`x-rw-agent`)는 막고, 서버로 가는 길은 기기 열쇠로만 엽니다.
### 결정
- **Claude 계정을 여럿 두고 계정마다 한 번 로그인하며, 대화 종류마다 계정을 고르고, 처음 더한 계정은 중앙 · 피드백에 쓴다. Codex 계정도 같은 방식으로 두고, 새 대화에서도 계정을 고른다(11/20).** (2026-11-16)
  - 출처: #447, #522
- **더하기와 고르기를 설정 › 에이전트 › 계정 한 쪽에 두었다가, 같은 날 시안 「에이전트 설정 탭 넷」으로 더하기는 계정과 기기관리의 표 하나, 고르기는 대화 기본 설정으로 다시 나눈다.** (2026-12-01)
  - 출처: #885, #927
- **계정은 한 규칙(직접 고른 계정 → 대화 종류별 계정 → 이 컴퓨터)으로 정하고, 고르지 않은 열린 대화는 다음 차례부터 따라가며, 지금 도는 계정을 입력란에 늘 보이고, 설정 줄에 직접 고른 대화 수를 보인다.** (2026-12-01)
  - 까닭: 피드백 「대화 종류별 계정이 이미 열린 대화에 적용되지 않고 화면은 적용된 것처럼 보임」.
  - 출처: #901
- **종류마다 고르던 계정을 기본 하나로 합치고, 중앙이 쓸 계정만 따로 둔다. 기본 계정에 돈이 들 수 있으면 사용자가 고를 때까지 전에 고른 계정을 쓴다(명세 138).** (2026-12-26)
  - 까닭: 종류마다 칸을 두지 않아도 다른 계정은 대화에서 고를 수 있다. 설정을 옮기는 일이 사용자 모르게 돈을 쓰게 하면 안 된다. 중앙은 한도에 걸린 일을 옮기는 쪽이라 따로 둔다(명세 137).
  - 다시 볼 때: 종류마다 다른 계정을 쓰려고 대화마다 바꾸는 일이 잦을 때.
  - 출처: 사용자 결정(명세 138 Q3, 12/26)
- **에이전트는 돈이 드는 계정을 카드로 제안하기만 하고, 사용자가 화면에서 승인할 때만 그 대화 하나의 계정이 바뀐다. 비밀번호는 묻지 않는다.** (2026-12-26)
  - 까닭: 전에는 거절만 받아, 한도에 걸린 일을 이어 가려면 사용자가 계정을 직접 찾아 바꿔야 했다.
  - 다시 볼 때: 승인한 뒤에도 같은 까닭의 카드가 자주 다시 떠, 누르는 일이 번거로울 때.
  - 출처: 사용자 결정(명세 140 「고침」, 12/26)
- **대화가 도는 컴퓨터의 값을 쓰고 화면도 그 값을 보인다. 서버를 쓰는 맥은 서버의 계정 · 한도와 대화 종류별 계정, 이 컴퓨터의 계정, 다른 기기의 계정을 한 쪽에 보인다(시안 E8eUvtr1hE7hxxUf9vXzQz 4절).** (2026-12-01)
  - 까닭: 피드백 「에이전트 관리 방침을 고치는 방식이 너무 많다」.
  - 출처: #917
- **다른 기기 계정은 로그아웃과 같은 길로 뺀다(서버에 걸어 두고 그 기기의 다음 알림 답으로, 빠진 것을 볼 때까지 다시 보냄). 다른 기기의 로그인은 추가 창의 기기 고르기와 줄의 「로그인」으로 걸고, 주소를 이 화면으로 받아 여기서 로그인하며(Claude 코드 붙여 넣기, Codex 기기 코드), 로그인 중에는 5초마다 알린다. 로그인이 풀린 계정도 표에 보인다.** (2026-12-02)
  - 출처: #951, #953
- **Claude가 5시간 값을 주지 않은 계정은 막대를 숨기지 않고 「5시간 — Claude가 알려 주지 않음」 한 줄로 보인다. 값을 받는 법은 그대로다.** (2026-12-02)
  - 까닭: 피드백 「5시간 막대가 왜 없나」, 앱이 숨긴 것과 구별되게.
  - 출처: #998
- **한도에 걸리면 사용자가 미리 정한 다른 계정이 잇고, 없으면 풀릴 때 이어 간다. 쓴 만큼 돈을 내는 계정으로는 가지 않는다.** (2026-12-25)
  - 까닭: 한도로 멈춘 대화는 사람이 다시 말해야 이어져, 밤이면 아침까지 멈췄다. 옮기는 것은 중앙이 하고, 중앙이 막혔을 때만 앱이 직접 한다(12/26): 중앙도 함께 막히면 옮길 주체가 없었다.
  - 다시 볼 때: Codex 대화에 격리가 생기면 격리를 켠 작업 폴더도 넘긴다.
  - 출처: 명세 137, 사용자 결정
- **중앙은 설정 변경을 카드로 제안만 하고, 사용자가 카드에서 누르면 바뀐다. 돈이 들 수 있는 계정은 카드가 위험을 보이고 설정 화면만 연다.** (2026-12-26)
  - 까닭: 설정 화면을 찾아가지 않고 대화에서 읽고 한 번 눌러 바꾼다. 돈이 드는 선택의 앱 비밀번호(명세 140)는 그대로 둔다.
  - 다시 볼 때: 카드로 바꾼 설정을 사용자가 되돌리는 일이 잦을 때.
  - 출처: 명세 139, 사용자 결정
<!-- en -->
- **Adding accounts** (11/16): in the **Accounts per device** table of Settings › Agents › Agent accounts and devices (named "Agent accounts" when several devices are off; one row = one account on one device, 12/1 mockup "four agent settings tabs"), the ＋ Add account dialog at the bottom takes a kind (Claude subscription · Claude Console · Codex) and a name and opens the browser; sign in once and the app keeps that sign-in in a folder of its own, so it does not ask again (if the browser shows a code, enter it on that row). The default sign-in row is the account signed in to Claude Code on this computer (claude in the terminal); if it is not installed it shows the install command, and if nobody is signed in it shows how to sign in.
  - **Codex accounts** work the same way (11/20): sign in with ChatGPT in the browser (no code); each account has its own folder and gets a copy of this computer's Codex settings (config.toml). The default sign-in row also has "Switch account".
- **One rule** (12/1): each time a turn opens, the account a conversation runs on is decided in this order.
  - ① the account **picked in that conversation** (picking This computer counts)
  - ② else the **default account** in Settings (Settings › Agents › Conversation defaults, 12/26). The central conversation first follows the **Account for Central** (Agent accounts and devices). The accounts chosen per kind became one default. When the default account may cost money, or that could not be confirmed, the app does not merge them, and each kind keeps the account chosen before until the user picks a default account.
  - ③ else **this computer**. The default account starts as this computer. It also runs other Claude work (titles, questions). The app does not choose where an added account is used (before 12/25, the first added account was used for Central and Feedback).
- **Only the user picks an account that may cost money** (12/25): a Console account, an API key, or a subscription with extra usage on or not confirmed. Adding, signing in and removing accounts work only on the screen. The user sets the default account and the account for Central on the screen, or approves a settings card that Central proposes (12/26, spec 139, [Central conversation](#/about/agents/central-conversation)). For an account that may cost money the settings card has only "Open settings", so it still takes the app password on the settings screen. The app refuses direct requests from agents. It also refuses an agent that names such an account when it opens a conversation, hands over a task or changes settings. An account whose extra usage was not read in the last 10 minutes counts as not confirmed. The app never chooses or moves work to such an account by itself.
- **An agent proposes a paid account with a card** (12/26, spec 140): the tool `account_propose` opens the card "Change this conversation to a paid account?" in the conversation. Opening the card does not change the account.
  - The card has one line with the agent's description and a list of accounts. The current account is on top, and each row shows the plan, the cost and how much of the limit is used. The agent writes only the description. The app writes the current account, the new account and this month's estimate. An account without an estimate shows why it costs money.
  - "Change to this account" changes the account of that one conversation, and the conversation continues. It does not ask for the password. The reason from "Decline with a reason" goes to the conversation. A refusal does not wake a stopped conversation; the app adds it to the next message.
  - Only the user answers, on the screen. Central cannot answer for the user, and the Auto permission and "always allow" do not skip this card.
  - If the account was removed or signed out after the card opened, or the conversation now runs on another account, the app does not change it and says why.
  - The proposed account is selected, and the user can pick another signed-in account of the same agent.
  - If the button is pressed while the conversation works, the account changes by itself after the turn ends. "Cancel" takes it back before then. If the user stopped the conversation, only the account changes and the work does not restart. If the conversation is archived or the app restarts before then, nothing changes and the card opens again.
  - A conversation proposes only its own account. Central can also propose one for another conversation, and the card opens there, because a conversation stopped at a limit cannot propose for itself. One conversation has one open card of this kind; a new proposal replaces it.
- **Open conversations the user did not pick for follow the setting** (12/1): when the user changes the default account, open conversations without a picked account run on it **from their next turn** (an idle conversation shows the change at once). A running turn never changes account mid-turn, and a conversation with a command still running in the background follows from the turn after that command ends. When the account changes, the conversation's record file is copied into the new account's folder so it carries on.
- **The account in use**: with two or more accounts, the model button of the input box always carries the account name, like "Opus · Pro" (a narrow panel or a phone hides the model name and keeps the account name next to the logo). It is also in the Account field of This conversation's basics.
- **Changing one conversation**: the **Account** button on the bottom row of the model menu opens the account list right above it. A pick, `Esc` or a click outside closes only that list, and the menu stays open (12/23). The top choice "Follow settings · Pro" means the conversation follows the account in Settings, and the accounts below it are a pick for this conversation only. A picked conversation stays put when the setting changes; "Follow settings" makes it follow again. When the account in use is signed out, that row shows "Signed out" with a link to settings. A choice that changes the account is refused while the conversation is working. A new conversation and starting Central work the same way: unpicked, they show the account in Settings and follow it.
- **The settings rows**: Conversation defaults shows how many open (not archived) conversations run on another account picked in them ("1 ›"); clicking it lists them as links. The Role column of an account row shows whether the account is the default and whether Central uses it.
- **Starting Central fresh**: the new Central keeps the old one's account only if it was picked there; otherwise it follows Central's account.
- **Removed accounts**: removing an account moves Central to the default account if it used the removed one, and moves the default to this computer if the removed one was the default, and conversations that had picked it drop to the next step of the rule (the account in Settings, then this computer). Records in the removed account's folder cannot be carried over, so those start a new session.
- **When a sign-in expires** (12/22): when a Claude sign-in expires, the conversation says which account's sign-in expired and what to do instead of showing the raw error. For an account added in the app, "Sign in" comes back in its row of the Accounts per device table; press it, sign in, then send again. The mark clears once Claude answers on that account. For the default sign-in on the device, run `claude auth login` in a terminal on that computer. Questions in notes and side questions show the same guidance. The app never starts a sign-in by itself.
- **Row order** (12/4): drag the handle at the start of a row, or press ↑ ↓ on it, to reorder the Accounts per device table. The order is kept in this browser only; a new account is added at the end. Touch screens have no handle.
- **Limits**: each account row shows how much of the **5-hour and weekly limits** is used as a bar and %, with when the weekly limit resets; above 80% the bar turns the caution color (yellow). For some accounts Claude reports only the weekly value and no 5-hour value (12/2); then the 5-hour slot shows a faint line "5 hours — not reported by Claude": the app is not hiding it, the value did not come from Claude. The `/usage` card does the same. The values are what the last conversation on that account left (Claude: limit notices received during a conversation and `/usage` data; Codex: its record files) or what the app last asked for without using tokens (since 12/25 for Codex too), whichever is newer, so an account whose values cannot be read shows "Limits: not known yet".
- **Continuing after a limit** (12/25, spec 137): a conversation stopped by a subscription limit continues by itself when the limit resets, and the work status shows "Continues by itself at 13:20" with × to cancel it. One conversation per account goes first; if it runs, the rest follow one minute apart. Conversations that were stopped, archived, wait for an answer to a card or got a new message do not continue, nor do those stopped by a Console spend limit or credits. When the reset time is not known, the app sends no message and only checks the remaining limit again every 30 minutes. After three stops in a row with no new commit or changed file, it stops continuing and leaves the turn to the user (going back and forth between Claude and Codex counts too). If the account it moved to is signed out, it goes on to the next one or waits.
  - **Accounts to continue on** (Settings › Agents › Agent accounts and devices): the user sets the order of Claude subscription and Codex plan accounts, and "Use up to" for each (80% at first). The list starts empty; while empty, conversations only wait and continue. Accounts billed by usage, accounts with extra usage on, and accounts whose type cannot be confirmed cannot be added, and the reason shows. An account is accepted only when Claude extra usage is confirmed off, or Codex credits are confirmed absent, and just before moving the app trusts only a value read within the last 10 minutes. The same holds for continuing by itself on the current account. When the value is old or not known, the app reads the usage once more; if it is still not known, it stops and shows the reason. Messages the user sends are not blocked. Gemini is not offered because the app runs it on an API key.
  - **Central moves the work** (12/25 user decision). When there is an account a stopped conversation can move to, the app wakes Central, and Central moves it with `chat_move`. If there is no Central, the app opens one. Right before the move the app checks billing, sign-in and the remaining limit again. When Central does not act, the app asks again every 30 minutes, up to 3 times. If Central still does not move it, the app does not either: the conversation continues by itself when the limit of its own account resets. Accounts skipped because of billing show on the line about continuing, with the reason.
  - **When Central is blocked, the app moves the work itself** (12/26 user decision). Central is blocked when its account is at its limit or signed out, when the app does not wake it because its account may be billed, or when it stopped with an error after it was asked. The app uses the same accounts in the same order, and checks billing, sign-in and the remaining limit in the same way. The app itself does not move work back to an earlier account that is not on the list: the conversation waits until Central or an account it can use is free. The central conversation itself also moves to an account on the list when it hits a limit. If that account is blocked too and the account for Central is free again, Central goes back to that one first, however many times it has moved. When the user changes the account for Central, Central follows at once.
  - **For now work moves only between Claude accounts** (12/25 user decision). Handing work to Codex, described below, is turned on after the Codex sandbox is checked.
  - Handed-off work (conversations for a spec or feedback) that passes the value submits and wraps up in its current turn, then the next account continues. A turn that the user opened by typing is not asked to wrap up. A conversation the user opened moves only when it really hits a limit, and only to another account of the same agent.
  - An account the app moved to does not count as picked. The conversation stays on it even when the earlier account has room again, and follows the default account when that setting changes.
  - On another Claude account (or another Codex account) the same conversation continues. Between Claude and Codex only handed-off app fixes move: a new conversation continues in the same work folder, branch and pull request. The earlier one becomes "Handed over" and takes no messages from the app or other conversations. If the user writes in it, it takes the work back (refused while the other one is working).
  - Work moves from Claude to Codex only when both the earlier conversation's permission and "Permission without isolation" in Settings are "Auto edit" or wider. That setting is "Ask" at first, so unless it is changed the work does not move to Codex and waits for the limit to reset. The reason shows on the continue line in the work status. Codex runs in its own sandbox (it can write only in the work folder), so edits and commands inside the folder do not go through the app's permission verdicts; the app decides only what Codex itself asks about.
  - A Codex conversation that took work over does not wait at permission cards. The step closes as "Left without asking", and Claude does it when its limit resets. The permission settings are the narrower of the earlier conversation and the Codex settings, and the narrower side is also used when the work returns to Claude. If the conversation that took over stops with an error other than a limit, the earlier agent continues. Work in a folder that was ever used inside the app's sandbox is not handed to Codex, even after the sandbox is turned off; it waits.
- **A Mac that uses a server · accounts per device** (12/1 user decision "Settings should be a control room that gathers every device's signed-in accounts and manages them together"): a conversation runs on the accounts of the computer it runs on. On a Mac that uses another computer as the server, the top of the Accounts per device table is the **server's Claude and Codex rows** (with limits, "Server" in the Device cell), and the default account and the account for Central are saved on the server. Accounts added on the server can be removed from a server row with the trash button, and the server removes them right away (12/2). A signed-out account is signed in again with "Sign in" (see "Signing in on another device" below). The device's default sign-in stays "On that device". Below them, **this computer's rows** are used only by conversations where "This computer" was picked, and are added and signed in here. When the server is unreachable, this computer's list shows with the reason. At the bottom, **other devices' rows** list every other computer using this app with its Claude and Codex accounts and 5-hour and weekly limits (carried in the report each device sends the server every minute; without a server it is the personal repository's last copy, so limits are "not known yet"); devices that are off are dimmed.
- **Removing accounts on other devices** (12/2, decision 5 "for now, removing accounts on other devices; the goal is signing in from this page"): an account added in the app on another device has a trash button in its row. The confirmation says when it goes and what stays (conversations, records, that device's default account). The server queues it (it survives a server restart), and the device takes it in the reply to its next check-in (within a minute when on, after it is back on otherwise), signs that account out and deletes its sign-in folder. Until then the row says "Removing"; when a later check-in no longer has the account, the server clears the mark (if the reply did not arrive and the account is still there, it is sent again). A device's default sign-in is changed in that device's terminal, so it stays "On that device", and without a computer set as the server there is nowhere to queue it, so no trash button shows. Signed-out accounts on other devices also show in the table as "Not signed in".
- **Signing in on another device** (12/2, the goal of decision 5): pick the server or another device that is on under "Device" in the "＋ Add account" dialog (when a computer is set as the server), or press "Sign in" in that device's row, and the server queues the request. The device takes it at its next check-in (within a minute when on, right away for the server), starts the sign-in and sends the sign-in link back in its report. Under that row, "Open this link and sign in with that account" shows, and the user signs in in this browser. For Claude, enter the code the browser shows in that row and it goes back to the device; Codex uses device-code sign-in (`codex login --device-auth`), so enter the one-time code shown in the row on the sign-in page. The device reports every 5 seconds while signing in, and the Mac whose screen made the request does so for 10 minutes, so each step takes seconds. Queued requests stay in the server's memory only and are dropped after 10 minutes (so a device that was off does not open a sign-in much later). If the device cannot do it (the agent is missing, and so on), the reason shows above that device's rows. A Console account's monthly limit is not set when adding on another device.
- The account menu of the input box also lists only the accounts of the computer the conversation runs on. Picking, in a new conversation, an account that computer does not have used to fall back to the account of the kind silently; now it is refused with "The picked account is not on this computer".
### Purpose
- Share several accounts that each have limits without losing track of which conversation runs on which account.
### Intent
- The account is decided only by one rule (picked account → account in Settings → this computer), and the screen always shows the account in use. Settings is one place that gathers every device's accounts and manages them together. The app never holds passwords or tokens.
### Done when
- The user actually adds several accounts and uses them in their research.
- The user sees the account in use in the input box and changes it for one conversation when needed.
- In the Accounts per device table the user sees the server's, this computer's and other devices' accounts and limits, and adds or removes them.
### Out of scope
- Moving by itself to an account that is billed by usage.
- Agents adding, removing or signing in accounts. Only a person does that, in Settings.
### Stop when
- If an open conversation again runs on a different account after the setting changed, stop and look at `accountOf` first.
### Keep
- `accountOf` is the one place that decides a conversation's account. The kind's account is not copied into a conversation when it is made (before 12/1 it was, so open conversations kept the old account after the setting changed while the screen looked as if it applied).
- The app never moves a conversation or the default to an account that may cost money or could not be confirmed. When removing an account on the screen would move conversations to such an account, it is not removed until you pick the account to use.
- The account is decided only when the agent opens. The environment of a running turn is never changed.
- Running on This computer never pins the settings folder (writing the default folder into `CLAUDE_CONFIG_DIR` makes Claude Code look for the sign-in elsewhere).
- The app never reads or stores passwords or tokens. The account list reply carries only names, plans, limits and counts.
- In a conversation file `account` is the account it runs on (where its record file is) and `accountBy` says picked (`pick`) or following the kind (`kind`). An older conversation without `accountBy` follows the kind if its account is empty or equals the kind's account, and counts as picked otherwise (a different account is never changed silently).
- Account limits travel only in device reports, never in the personal repository's device.yaml (so a limit change does not make a commit). Older versions that do not know the field drop it before the contract check (`knownOnly`).
- Sign-in links and codes of other devices stay in device reports and the server's memory, never in the personal repository's device.yaml. Tokens never leave that device. Only a person starts a sign-in on another device, in Settings (agents get 403).
- Removing an account on another device points at the account's id, which only accounts reported by that device carry (devices on older versions show no trash button). Only a person removes it, in Settings: agents (`x-rw-agent`) are refused, and the path to the server opens only with the device key.
### Decisions
- **Several Claude accounts, one sign-in per account, an account per conversation kind, and the first added account for Central and Feedback. Codex accounts work the same way, and an account can be picked in a new conversation too (11/20).** (2026-11-16)
  - Source: #447, #522
- **Adding and choosing first moved to one page, Settings › Agents › Accounts; the same day the mockup "four agent settings tabs" split them again: adding is one table in Agent accounts and devices, choosing is in Conversation defaults.** (2026-12-01)
  - Source: #885, #927
- **One rule decides the account (picked account → account per kind → this computer), open conversations without a pick follow from the next turn, the account in use always shows in the input box, and the settings row counts conversations on a picked account.** (2026-12-01)
  - Why: feedback "the per-kind account did not apply to conversations already open, while the screen looked as if it did".
  - Source: #901
- **The accounts chosen per kind become one default, and only the account for Central stays separate. When the default account may cost money, each kind keeps the account chosen before until the user chooses (spec 138).** (2026-12-26)
  - Why: another account can be picked in a conversation, so a cell per kind is not needed. Moving settings must not spend money without the user knowing. Central stays separate because it moves work that hit a limit (spec 137).
  - Revisit when: people often change the account in each conversation because they want one per kind.
  - Source: the user's decision (spec 138 Q3, 12/26)
- **An agent only proposes a paid account with a card, and the account of that one conversation changes only when the user approves it on the screen. The password is not asked.** (2026-12-26)
  - Why: before, the agent was only refused, so the user had to find and change the account to continue work that hit a limit.
  - Revisit when: cards for the same reason keep coming back after an approval, and pressing them becomes a burden.
  - Source: the user's decision (spec 140, 12/26)
- **Use the values of the computer the conversation runs on, and show those. A Mac that uses a server shows the server's accounts, limits and per-kind accounts, this computer's accounts and other devices' accounts on one page (mockup E8eUvtr1hE7hxxUf9vXzQz section 4).** (2026-12-01)
  - Why: feedback "too many ways to change how agents are managed".
  - Source: #917
- **Accounts on other devices are removed the same way as sign-out (queued on the server, delivered in that device's next check-in reply, resent until the account is gone). Signing in on another device is started from the device picker in the add dialog or "Sign in" in the row; the link comes to this page and the user signs in here (Claude: paste the code, Codex: device code), with 5-second reports while signing in. Signed-out accounts show in the table too.** (2026-12-02)
  - Source: #951, #953
- **For an account where Claude gives no 5-hour value, the line "5 hours — not reported by Claude" shows instead of hiding the bar. How the values are read is unchanged.** (2026-12-02)
  - Why: feedback "why is the 5-hour bar missing", and so it is not mistaken for the app hiding it.
  - Source: #998
- **At a limit, another account the user chose beforehand continues; without one, the conversation continues when the limit resets. It never moves to an account billed by usage.** (2026-12-25)
  - Why: a conversation stopped by a limit needed a person to write again, so at night it stood still until morning. Central moves the work, and the app does it only when Central is blocked (12/26): before that, nothing could move work when Central was blocked too.
  - Revisit when: Codex conversations get a sandbox; then work in sandboxed folders can be handed over too.
  - Source: spec 137, user decision
- **Central only proposes a settings change on a card, and it changes when the user presses the card. For an account that may cost money, the card shows the risk and only opens the settings screen.** (2026-12-26)
  - Why: the user reads and changes a setting in the conversation without looking for the screen. The app password for a choice that costs money (spec 140) stays.
  - Revisit when: the user often changes back a setting changed on a card.
  - Source: spec 139, user decision
