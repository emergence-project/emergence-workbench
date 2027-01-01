---
id: conversation-defaults
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 대화 기본 설정, en: Conversation defaults }
goal:
  ko: 사용자는 새 대화가 쓸 계정 · 모델 · 노력을 한 번만 정하고, 대화에서 직접 고른 것만 예외로 둔다. 새 대화의 권한도 한 곳에서 본다.
  en: The user sets the account, model and effort of new conversations once, and only what is picked in a conversation differs. The permission of new conversations is in the same place.
summary:
  ko: 새 대화의 권한 · 정하는 차례(그 대화에서 직접 고름 › 프로젝트 › 기본) · 계정 · 모델 · 노력의 기본값 하나 · 앱 개발 대화의 격리 · 중앙이 쓸 계정 · 이어서 할 계정 · 중앙 메모입니다. 서버로 정한 컴퓨터가 따로 있으면 이 컴퓨터 값이 서버와 다를 때 맞추자고 묻습니다.
  en: Permission of new conversations, which value wins (picked in that conversation › project › default), one default for account, model and effort, isolation for app development, the account for Central, accounts to continue on, and the Central memo. When another computer is the server, this computer asks to match when its values differ.
code: [apps/server/src/nextActions.ts, apps/server/src/agentChatsRun.ts, packages/core/src/contract/agentChatsItems.ts, apps/web/src/NextActions.tsx, apps/web/src/next-actions.css, apps/web/src/AgentConversationSettings.tsx, apps/web/src/AgentStartPerm.tsx, apps/web/src/AgentDefaults.tsx, apps/web/src/AgentMergeNotice.tsx, apps/web/src/AppBoxRow.tsx, apps/web/src/NextAccounts.tsx, apps/server/src/nextAccounts.ts, apps/web/src/AgentServerSync.tsx, apps/web/src/CentralMemoSettings.tsx, apps/web/src/AgentPrefs.tsx, apps/server/src/agentKinds.ts, apps/server/src/agentStartTrust.ts, apps/server/src/agentSandbox.ts, apps/server/src/routes/settings.ts, apps/server/src/routes/appBox.ts]
---
<!-- ko -->
- **다음 행동 제안**을 끄면 일반 대화에서 입력란 위의 **다음 행동**이 사라집니다. 켜면 답변 뒤에 접힌 채 나타납니다. 에이전트가 답변을 작성할 때 유용한 후속 질문을 최대 세 개 함께 제안합니다. 제안이 없으면 단추도 보이지 않습니다. 별도 호출은 없지만 지시와 질문에 토큰을 씁니다. 끄면 다음 요청부터 추천 지시를 보내지 않습니다. 질문을 누르면 바로 보냅니다. 둘러보기 길잡이와 프로젝트 설정 질문은 이 설정을 꺼도 표시합니다.
- 새 프로젝트의 주 대화는 프로젝트에서 따로 고른 에이전트가 없으면 새 대화의 기본 에이전트를 씁니다. 이미 열린 대화는 그대로입니다.
- 이 쪽은 새 대화의 권한 · 정하는 차례(그 대화에서 직접 고름 › 프로젝트 › 기본) · 계정 · 모델 · 노력 · 앱 개발 대화의 격리 · 중앙입니다. 종류마다 고르던 표는 12/26에 기본값 하나로 합쳤습니다.
- **새 대화의 권한**(12/25, 명세 138): 새 대화는 「자동」으로 시작합니다. 새 설치에서는 다릅니다(아래). 대화의 입력란에서 「계획 먼저」 · 「읽기만」으로 바꿉니다. 격리가 없는 대화에서는 「묻기」도 고릅니다. 중앙 대화는 늘 읽기만 합니다. 종류마다 고르던 시작 권한은 없앴습니다.
  - **새 설치**(12/26부터 처음 켠 설치): 격리되어 도는 새 대화는 「자동」, 격리가 없거나 격리를 확인하지 못한 새 대화는 「묻기」로 시작합니다. 묻기로 시작하는 환경에는 종류와 단추 「묻지 않게 바꾸기」가 보입니다. 이미 쓰던 설치와 사용자가 저장한 권한은 그대로입니다.
  - 저장된 옛 값이 「자동」보다 좁은 환경은 전처럼 시작합니다. 그 환경의 줄에 어느 종류가 무엇으로 시작하는지와 단추 「묻지 않게 바꾸기」가 보입니다. 누르면 그 환경의 새 대화가 「자동」으로 시작합니다. 누르기 전에는 아무것도 넓어지지 않습니다.
  - 누른 환경의 줄에는 전에 고른 값과 단추 「전에 고른 대로 되돌리기」가 보입니다. 누르면 그 환경이 다시 옛 값으로 시작합니다. 옛 값이 「자동」보다 좁지 않은 환경에는 줄이 없습니다.
  - 「서버와 맞춤」을 켠 맥의 서버가 옛 버전이면 「묻지 않게 바꾸기」가 저장되지 않습니다. 이때 화면이 서버의 앱을 업데이트하라고 알립니다.
  - 옛 값은 지우지 않습니다. 누른 환경만 따로 적어, 앞 버전의 앱으로 돌아가면 옛 값 그대로 읽힙니다. 에이전트는 이 단추를 누르지 못합니다.
  - 눌러도 그대로인 것: 중앙 · 피드백 검수 · 기록의 질문은 읽기만 하고, Codex · Gemini는 「격리가 없는 대화의 권한」을 넘지 않습니다.
- 맨 위 **새 대화의 기본 에이전트**(12/12)에서 Claude · Codex · Gemini와 직접 추가한 에이전트 가운데 설치하고 연결한 것 하나를 고릅니다. 고른 에이전트의 로고가 목록 앞에 붙습니다. 이 컴퓨터의 값입니다.
  - 새 대화 입력란은 이 브라우저에서 고른 에이전트가 없으면 이것으로 시작합니다. 여기서 고르면 이 브라우저의 입력란도 그것으로 바뀌고, 입력란에서 고른 것은 이 브라우저가 기억합니다.
  - 고른 에이전트가 깔리지 않았거나 로그인하지 않았으면, 입력란은 로그인한 것이 확실한 다른 에이전트로 시작합니다(그 전에는 깔리지 않았을 때만). 앱에 딸려 오는 Claude에 로그인하지 않고 Gemini 키만 넣은 컴퓨터가 그 예입니다.
  - 중앙 대화 · 피드백 검수 · 계획 모드는 Claude로만 돕니다. 사용자가 고르지 않고 도구로 여는 대화는 전처럼 Claude입니다.
- **계정 · 모델 · 노력**(12/26, 명세 138)은 기본값 한 벌입니다. 모든 종류의 새 대화가 이 값을 쓰고, 다른 값은 그 대화의 입력란에서 고릅니다.
  - **계정**: Claude와 Codex를 하나씩 고릅니다. 계정이 하나면 그 이름만 보입니다. 중앙이 쓸 계정만 아래에서 따로 고릅니다.
  - **모델** · **노력**: Claude 대화가 씁니다. 처음 값은 Opus · 보통입니다. Codex · Gemini 대화는 그 에이전트의 모델과 노력을 씁니다.
  - **다른 계정을 직접 고른 대화**가 있으면 그 수가 보이고(「1개 ›」), 누르면 그 대화들이 링크로 펼쳐집니다.
  - **옛 값 옮기기**: 종류마다 고른 모델 · 노력은 쓰지 않습니다. 쓰지 않게 된 값이 있으면 무엇이었는지 한 번 알리고, 「확인」을 누르면 사라집니다. 옛 값은 설정 파일에 남습니다.
  - **옛 계정 옮기기**: 기본 계정에 돈이 들지 않으면 모든 대화가 기본 계정을 쓰고, 전에 고른 계정을 한 번 알립니다. 기본 계정에 돈이 들 수 있거나 확인하지 못했으면 옮기지 않습니다. 종류마다 전에 고른 계정을 그대로 쓰고 그렇다고 알립니다. 사용자가 기본 계정을 고르거나 「모두 기본 계정으로」를 누르면 그때 합칩니다.
  - 대화의 종류는 한 판별로 정합니다. 겹치면 중앙 › 피드백 처리 › 기록 › 하위 › 앱 고치기 › 프로젝트 차례입니다.
- **프로젝트의 시작 값**(12/30, 명세 171): 프로젝트마다 새 대화가 시작하는 에이전트 · 모델 · 노력과 권한을 따로 정할 수 있습니다. 새 프로젝트 창의 「고급 설정」이나 프로젝트 수정 창에서 고르고, 「앱 기본으로」를 누르면 이 쪽의 값을 따릅니다. 이 컴퓨터의 설정에 남습니다. Codex · Gemini는 「계획 먼저」가 없고 「격리가 없는 대화의 권한」을 넘지 않습니다.
- **격리**: 이 컴퓨터에서 격리를 띄울 수 없으면 「새 대화의 권한」에 까닭이 보입니다. 환경마다 격리가 있는지는 [환경](#/about/settings/environments)에서 봅니다.
- **앱 개발 대화의 격리**(12/25)의 「격리 켜기」는 앱 고치기 · 피드백 대화의 격리를 처음 한 번 켭니다. 앱이 다시 시작하고, 이 컴퓨터의 브라우저는 앱이 열어 잇고, 폰과 다른 기기는 QR로 한 번씩 다시 잇습니다. 누른 브라우저와 다른 브라우저가 열릴 수 있습니다. 앱이 켜지지 않으면 격리를 끄고 다시 켠 뒤 이유를 알립니다. 이때도 기기를 다시 이어야 할 수 있습니다.
  - 일하는 대화나 뒤에서 도는 명령이 있으면 켤 수 없습니다. 다시 시작이 2분을 넘기면 푸는 명령을 보입니다.
  - 맥 앱 창에서 누르면, 켠 뒤 창을 다시 열어야 함을 켜기 전에 알립니다. 열쇠를 건네지 못하는 옛 창일 수 있으면 새로 만들거나 크롬에서 켜는 명령도 보입니다.
  - 켜기 전에는 앱이 그 요청이 화면에서 왔는지 완전히 가리지 못합니다. 그래서 요청한 쪽에 새 열쇠를 주지 않습니다.
  - 켠 뒤에는 「격리됨」만 보입니다. 문제가 생기면 앱이 도는 컴퓨터에서 `pnpm app:box off`로 끕니다.
  - 폰 · 맥이 아닌 컴퓨터 · 설치 파일로 깐 앱 · 서비스로 등록하지 않은 앱에서는 단추 대신 이유가 보입니다. 에이전트는 켜지 못합니다.
- **이어서 할 계정**(12/25)은 맡긴 일이 한도에 걸리거나 「여기까지 쓰기」를 넘었을 때 이을 계정의 차례입니다. ↑ ↓로 차례를, 고르기로 50–100%를 정하고 ×로 뺍니다. 넣을 수 없는 계정은 까닭이 아래에 보입니다. 위의 **중앙이 쓸 계정**은 일을 옮기는 중앙 대화가 도는 계정이고, 기본 계정과 따로 고르는 유일한 자리입니다. 쓴 만큼 돈을 낼 수 있거나 확인되지 않은 계정에는 「돈이 들 수 있음」이 붙습니다. 그런 계정은 사용자만 화면에서 고릅니다(12/25). 고르면 이유가 이 칸에 보이고, 앱은 그 중앙에 계정 옮기기를 부탁하지 않고 직접 옮깁니다(12/26). 기기 기본 로그인이 없으면 중앙과 피드백 처리가 지금 쓰는 계정도 여기에 보입니다. 「기본을 따름」으로 두면 기본 계정으로 돌고, 그 계정이 돈을 낼 수 있거나 맡긴 작업을 하는 계정과 같으면 이 칸이 알립니다. Codex 계정은 격리를 확인할 때까지 넣지 못합니다. 이 설정은 이 컴퓨터에만 남습니다. 어떻게 잇는지는 [대화가 도는 계정](#/about/agents/chat-accounts)에 있습니다.
- 계정은 열린 대화도 다음 차례부터 따라갑니다. 새 대화의 권한이 좁아지면(「격리가 없는 대화의 권한」을 좁히거나 「묻지 않게 바꾸기」를 되돌린 때) 권한을 직접 고르지 않은 열린 대화도 따라 좁아지고, 넓어지면 새 대화부터 듣습니다([권한과 자동화 범위](#/about/settings/agent-permissions)).
- 새 대화 입력란은 기본값을 보이고, 입력란에서 바꾼 칸만 직접 고른 것으로 보냅니다(12/1 전에는 늘 보내서 직접 고른 것과 가를 수 없었고, 모델 · 노력은 이 브라우저의 마지막 값이었습니다). 대화 하나의 계정은 그 대화의 입력란 아래에서 바꿉니다.
- **서버와 맞춤**(12/1): 서버로 정한 컴퓨터가 따로 있는 맥에서는 대화가 서버에서 돌아, 서버의 시작 권한 · 모델 · 노력 · 격리가 없는 대화의 권한 · 검토자 · 자동 검토를 씁니다.
  - 이 컴퓨터 값이 서버와 다르면 계정 · 모델 · 노력 맨 위 서버 띠(서버 이름 · 여러 기기로 쓰기 링크 · 「서버와 맞춤」 스위치) 아래에 「서버와 설정이 다릅니다」가 다른 항목의 이름과 함께 뜨고, 「서버 값으로 맞추기」(권함) · 「이 컴퓨터 값을 서버에」 · 「따로 두기」를 고릅니다. 「묻지 않게 바꾸기」를 누른 환경만 달라도 뜨고, 「이 컴퓨터 값을 서버에」는 누른 환경도 이 컴퓨터와 같게 합니다. 이 컴퓨터에서 누르지 않은 환경은 서버에서도 풀리지 않습니다(12/27). 권한과 자동화 범위의 「앱이 정하는 값」(동시 실행 수 · 자동 압축 기준)도 견주고 보냅니다(12/28).
  - 맞추면 이 화면이 서버 값을 보이고, 고치면 서버에 적힙니다(앱 피드백 항목과 같은 길). 서버에 닿지 않으면 바꿀 수 없습니다. 「서버와 맞춤」을 켠 맥에서는 모델 · 노력과 「묻지 않게 바꾸기」도 서버에 적힙니다.
  - 따로 두면 이 컴퓨터 값은 이 컴퓨터에서 도는 대화에만 먹고 다시 묻지 않습니다. 서버 띠의 「서버와 맞춤」 스위치로 언제든 맞춥니다. 권한과 자동화 범위의 에이전트 절 위에는 누구의 값인지 한 줄만 보입니다.
  - 기본 계정은 맞춤과 상관없이 늘 서버에 적힙니다. 어느 쪽이든 서버에서 도는 새 대화의 입력란은 서버의 시작 권한으로 시작합니다.
  - 서버의 앱이 이 칸을 모르는 옛 버전이면 함께 쓰는 상태의 계약 번호가 달라, 이 컴퓨터는 서버 설정을 읽기만 합니다(저장된 것처럼 보이지 않게).
- **중앙** 절의 **중앙 메모**는 앞으로 지킬 규칙처럼 오래 갈 사실입니다. 중앙이 새 대화를 열 때 읽고, 사용자가 말한 규칙은 중앙이 직접 적기도 합니다. 개인 저장소가 있으면 거기 두어 두 컴퓨터가 같은 메모를 읽습니다. 그 아래 줄은 [중앙 메모](#/about/agents/central-memo)로 갑니다.
### 목적
- 대화 종류마다 계정 · 모델 · 노력을 따로 두면 칸이 많아지고, 무엇이 기본인지 알기 어렵습니다.
### 의도
- 기본값 한 벌을 모든 대화에 쓰고, 그 대화에서 직접 고른 것만 예외로 둡니다. 서버와 이 컴퓨터의 값은 하나로 맞추기를 권합니다.
### 종결 조건
- 사용자는 대화 기본 설정을 실제 연구에 쓴다.
- 사용자가 기본값을 바꾸면 새 대화가 그 값으로 시작한다.
- 사용자는 어느 열린 대화가 기본과 다른 계정으로 도는지 이 쪽에서 찾는다.
- 사용자는 서버와 이 컴퓨터의 값이 다를 때 그것을 알고 맞춘다.
### 범위 밖
- 권한을 판정하는 규칙 자체는 바꾸지 않습니다.
- 대화 하나의 계정 · 권한은 그 대화의 입력란에서 고릅니다.
### 중단 조건
- 사용자가 대화마다 값을 고르는 편이 낫다고 판단할 때.
### 지킬 것
- 정하는 차례는 그 대화에서 직접 고름 › 프로젝트 › 기본입니다.
- 돈이 들 수 있는 계정으로는 앱이 대화나 기본값을 옮기지 않습니다. 확인하지 못한 계정도 그렇게 봅니다. 사용자가 고른 것만 따릅니다. 앱이 합친 뒤 기본 계정에 돈이 들게 되면 전에 고른 계정으로 돌아갑니다.
- 리눅스는 격리가 실제로 막는지 시험하기 전이라, 새 설치의 새 대화가 「묻기」로 시작합니다.
- 옛 설정을 읽은 뒤 어느 대화도 전보다 넓게 시작하지 않습니다. 넓어지는 것은 사용자가 「묻지 않게 바꾸기」를 누른 환경뿐입니다.
- 옛 시작 권한과 종류마다 고른 모델 · 노력은 설정 파일에서 지우지 않습니다.
- 새 대화 입력란은 바꾼 칸만 직접 고른 것으로 보냅니다.
- 기록의 질문은 늘 읽기만 하고, 넓히거나 자동 허용을 넣지 않습니다.
- 중앙의 권한은 고정입니다(읽기만).
- 대화에 넣는 처음 값과 그 출처(직접 고름 · 설정을 따름)는 한 곳(`agentStartTrust.ts`)에서 정합니다.
- 서버가 이 칸을 모르는 옛 버전이면 이 컴퓨터는 서버 설정을 읽기만 합니다.
### 결정
- **시작 권한 · 모델 · 노력은 대화 종류마다 고르고, 설정 값이 모든 종류 대화의 기본이며 그 대화에서 직접 고른 것만 예외다(사용자 결정, 같은 날 시안 「에이전트 설정 탭 넷」 2절).** (2026-12-01)
- **종류마다 고르던 시작 권한을 없애고 새 대화는 「자동」으로 시작한다. 옛 값이 더 좁은 환경은 사용자가 「묻지 않게 바꾸기」를 누를 때까지 전처럼 시작한다(명세 138 Q2 · 「옛 설정을 옮긴다」).** (2026-12-25)
  - 까닭: 환경의 폴더가 범위를 정하므로 종류 일곱에 권한을 따로 고를 까닭이 없다. 옮기면서 권한이 넓어지면 안 되므로 옛 값은 지우지 않고 그대로 따른다.
  - 다시 볼 때: 한 환경 안에서 종류마다 다른 권한이 필요하다는 말이 나올 때.
  - 출처: 사용자 결정(명세 138 Q2 「셋만 남기기」, 12/25)
- **계정 · 모델 · 노력은 기본값 한 벌로 합치고, 다른 값은 대화에서 고른다(명세 138 Q3 「한 번만 고른다」). 기본 계정에 돈이 들 수 있으면 앱이 합치지 않고 사용자가 고를 때까지 전에 고른 계정을 쓴다.** (2026-12-26)
  - 까닭: 종류 여덟에 칸이 32개였고, 대화마다 달라질 수 있는 것은 대화에서 고르면 된다. 설정을 옮기는 일이 사용자 모르게 돈을 쓰게 하면 안 된다.
  - 다시 볼 때: 종류마다 다른 모델을 쓰고 싶어 대화마다 바꾸는 일이 잦을 때.
  - 출처: 사용자 결정(명세 138 Q3, 12/25 · 12/26)
- **새 설치의 새 대화는 격리되어 돌면 「자동」, 아니면 「묻기」로 시작한다.** (2026-12-26)
  - 까닭: 격리된 대화는 환경의 폴더 밖을 고치지 못해 묻지 않아도 된다. 격리가 없으면 허락 카드가 막는 일을 맡는다.
  - 다시 볼 때: 처음 쓰는 사람이 묻기 카드가 너무 많거나 적다고 할 때.
  - 출처: 사용자 결정(12/26)
- **중앙은 설정 변경을 카드로 제안만 하고, 사용자가 카드에서 누르면 바뀐다. 돈이 들 수 있는 계정은 카드가 위험을 보이고 설정 화면만 연다.** (2026-12-26)
  - 까닭: 설정 화면을 찾아가지 않고 대화에서 읽고 한 번 눌러 바꾼다. 돈이 드는 선택의 앱 비밀번호(명세 140)는 그대로 둔다.
  - 다시 볼 때: 카드로 바꾼 설정을 사용자가 되돌리는 일이 잦을 때.
  - 출처: 명세 139, 사용자 결정
- **서버와 이 컴퓨터의 값이 다르면 맞추자고 묻고 맞춤을 권한다(사용자 결정 「다르면 맞추자고 묻고, 통일을 권함」).** (2026-12-01)
- **새 대화 입력란은 바꾼 칸만 직접 고른 것으로 보낸다.** (2026-12-01)
  - 까닭: 늘 보내면 직접 고른 것과 가를 수 없었다.
- **중앙 대화도 OS 격리 안에서 돈다.** (2026-12-02)
- **새 대화의 기본 에이전트를 이 컴퓨터의 설정으로 고른다(명세 85, 사용자 「구독 로그인은 claude외에 대중적인 로그인으로도 충분히 가능하게 해줘」).** (2026-12-12)
  - 까닭: 새 대화가 늘 Claude로 시작해, Claude 구독 없이 ChatGPT · Gemini로 쓰는 사람이 대화마다 바꿔야 했다.
  - 다시 볼 때: 중앙 대화나 피드백 검수도 다른 에이전트로 돌게 될 때.
  - 출처: #1217, 명세 85, 사용자 결정
- **앱 개발 대화의 격리는 앱에서 켜고, 끄기는 컴퓨터의 명령으로만 한다(명세 134, 사용자 「격리 키는 거 앱에서 할 수 있어야하는거 아니야?」).** (2026-12-25)
  - 까닭: 환경은 늘 격리되어 있고 환경마다 범위만 다르다. 앱 개발만 아직 켜지 않은 것이라 켜고 끄는 스위치를 두지 않는다. 새 열쇠는 요청한 쪽에 주지 않는다. 켜기 전에는 그쪽이 화면인지 다른 프로그램인지 가를 수 없다.
  - 다시 볼 때: 멀리 있는 폰에서도 켜야 할 때.
  - 출처: 명세 134, 사용자 결정

<!-- en -->
- **Suggest next steps** controls the collapsed **Next steps** button above the input after replies in regular chats. The agent may include up to three questions in the same reply. This uses extra tokens without a separate call. No questions means no button. Turning this off omits the instruction from subsequent requests. Picking one sends it immediately. Tour navigation and project setup questions remain available when this is off.
- A new project’s main chat uses the default agent for new chats unless the project specifies one. Existing chats keep their agent.
- This page has Permission of new conversations, Which value wins (picked in that conversation › project › default), Account, model and effort, Isolation for app development, and Central. The table per conversation kind became one default on 12/26.
- **Permission of new conversations** (12/25, spec 138): a new conversation starts at Auto, except on a new install (below). The user changes it to Plan first or Read only in the conversation's input box. A conversation that is not isolated also offers Ask. The central conversation always reads only. The starting permission per conversation kind is gone.
  - **New install** (first opened on 12/26 or later): a new conversation that runs isolated starts at Auto. One that is not isolated, or whose isolation is not confirmed, starts at Ask. An environment that starts at Ask shows the kinds and a button, "Stop asking". Existing installs and a permission the user saved stay as they are.
  - An environment whose earlier saved value is narrower than Auto starts as before. Its row says which kinds start at what and has a button, "Stop asking". Pressing it makes new conversations of that environment start at Auto. Nothing gets wider before the user presses it.
  - The row of an environment where the user pressed it shows the values chosen before and a button, "Start as chosen before". Pressing it makes that environment start at the earlier values again. An environment whose earlier values are not narrower than Auto has no row.
  - When the server of a Mac with Match the server on runs an earlier version, "Stop asking" is not saved. The page then tells the user to update the app on the server.
  - Earlier values are not erased. Only the environments the user pressed are recorded separately, so an earlier version of the app reads the earlier values as they were. An agent cannot press this button.
  - What stays the same after pressing: Central, Feedback screening and record questions read only, and Codex and Gemini never go past "Permission without isolation".
- **Default agent for new conversations** at the top (12/12) selects a connected agent, including one added on this computer. The picked agent's logo sits before the list. It is this computer's value.
  - The new-conversation input box starts on it when this browser has no picked agent. Picking here also switches this browser's input box, and an agent picked in the input box is remembered by this browser.
  - If the picked agent is not installed or not signed in, the input box starts on another agent that is surely signed in (before, only when it was not installed). An example is a computer where Claude, which comes with the app, is not signed in and only a Gemini key was added.
  - The central conversation, feedback checks and Plan mode run on Claude only. Conversations opened by tools without a picked agent stay on Claude as before.
- **Account, model and effort** (12/26, spec 138) is one set of defaults. New conversations of every kind use it, and another value is picked in the input box of that conversation.
  - **Account**: one for Claude and one for Codex. With one account only its name shows. Only the account for Central is picked separately, below.
  - **Model** and **Effort** are for Claude conversations. They start as Opus and Medium. Codex and Gemini conversations use their own model and effort.
  - **Conversations with another account picked** shows their number when there are any ("1 ›"). Clicking it lists them as links.
  - **Moving earlier values**: a model or effort chosen per kind is no longer used. If any was dropped, the page says once what it was, until the user presses OK. The earlier values stay in the settings file.
  - **Moving earlier accounts**: when the default account does not cost money, every conversation uses it and the page says once which accounts were chosen before. When the default account may cost money, or that could not be confirmed, nothing moves. Each kind keeps the account chosen before, and the page says so. The accounts are merged when the user picks a default account or presses "Use the default for all".
  - One function decides a conversation's kind. When several fit, the order is Central › Feedback › Records › Sub › App fixes › Project.
- **A project's own start** (12/30, spec 171): each project can set the agent, model, effort and permission its new conversations start with, under Advanced in the New project dialog or in the Edit project dialog. "Use the app default" follows this page again. The values stay in this computer's settings. Codex and Gemini have no Plan first and never go past "Permission without isolation".
- **Isolation**: when this computer cannot start isolation, "Permission of new conversations" shows why. Whether each environment is isolated is shown in [Environments](#/about/settings/environments).
- **Isolation for app development** (12/25) has Turn on isolation, which turns it on once for app-fixing and feedback conversations. The app restarts and opens this computer's browser to link it; phones and other devices are linked once more with the QR code. The browser that opens may differ from the one the user pressed in. If the app does not start, isolation is turned off, the app restarts and the row says why. Devices may need to be linked again then too.
  - It cannot be turned on while a conversation is working or a command runs in the background. If the restart takes over 2 minutes, the row shows the commands that fix it.
  - When it is pressed in a Mac app window, the confirmation says that the window must be opened again afterwards. If the window may be an old one that cannot hand over the key, it also shows the commands to rebuild it or to turn isolation on in Chrome.
  - Before isolation is on, the app cannot fully tell whether the request came from its screen. So it never gives the new key to whoever asked.
  - Afterwards the row shows only Isolated. If something goes wrong, `pnpm app:box off` on the computer the app runs on turns it off.
  - On a phone, on a computer that is not a Mac, in the downloaded app and in an app that is not a registered service, the row shows why instead of the button. Agents cannot turn it on.
- **Accounts to continue on** (12/25) is the order of accounts that take over when handed-off work hits a limit or passes "Use up to". ↑ ↓ change the order, the picker sets 50–100%, and × removes an account. The reason an account cannot be added shows below. **Account for Central** above it is the account of the central conversation, which moves the work. It is the only account chosen apart from the default. An account that may be billed by usage, or is not confirmed, is marked "may cost money". Only the user can pick such an account, on the screen (12/25). The reason then shows here, and the app moves work itself instead of asking Central on that account (12/26). When this computer has no default sign-in, the accounts that Central and feedback use now show here too. When it follows the default, Central runs on the default account. A note shows here when that account may be billed or is also the account that does the assigned work. Codex accounts cannot be added until their sandbox is checked. These settings stay on this computer. How work continues is in [Which account a conversation runs on](#/about/agents/chat-accounts).
- Accounts apply to open conversations from their next turn. When the permission of new conversations gets narrower ("Permission without isolation" is narrowed, or "Stop asking" is undone), open conversations whose permission was not picked in them follow; when it gets wider, only new conversations do ([Permissions and automation](#/about/settings/agent-permissions)).
- The new-conversation input box shows the defaults and sends only the fields the user changed as picks (before 12/1 it always sent them, so a pick could not be told apart, and model and effort were this browser's last values). One conversation's account is changed under its input box.
- **Match the server** (12/1): on a Mac that uses another computer as the server, conversations run on the server and use its starting permission, model, effort, Permission without isolation, Reviewer and Automatic review.
  - When this computer's values differ, a "Differs from the server" row appears under the server band at the top of Account, model and effort (the server's name, a Use on several devices link and the Match the server switch), naming what differs, with "Use the server's" (recommended), "Send this computer's" and "Keep separate". The row also appears when only the environments set to "Stop asking" differ, and "Send this computer's" makes those match this computer too: an environment not set here is cleared on the server (12/27). "Values the app sets" in Permissions and automation (Conversations at once and Auto-compact) are compared and sent too (12/28).
  - Matched, the page shows the server's values and changes are saved there (the same path as the App feedback items). Nothing can be changed while the server is unreachable. On a Mac with Match the server on, the model, the effort and "Stop asking" are saved on the server too.
  - Kept separate, this computer's values apply only to conversations running on this computer and it does not ask again. The Match the server switch in the server band matches any time. Above the Agents section of Permissions and automation there is only one line saying whose values they are.
  - The default accounts are always saved on the server, matched or not. Either way the input box of a new conversation on the server starts with the server's starting permission.
  - If the server's app is an older version without these fields, the shared-state contract number differs and this computer only reads the server's settings (so nothing looks saved when it was not).
- The **Central memo** in the **Central** section holds lasting facts such as rules to keep from now on. Central reads it when a new conversation opens and writes rules the user states. With a personal repository it lives there, so both computers read the same memo. The row under it goes to [Central memo](#/about/agents/central-memo).
### Purpose
- Keeping an account, model and effort for each conversation kind makes many cells and hides what the default is.
### Intent
- One set of defaults is used by every conversation; only what was picked in that conversation differs. Matching the server and this computer is recommended.
### Done when
- The user actually uses Conversation defaults in their research.
- When the user changes a default, new conversations start with it.
- The user finds on this page which open conversations run on an account other than the default.
- The user knows when the server and this computer differ, and matches them.
### Out of scope
- The rules that judge permissions do not change here.
- One conversation's account and permission are picked in its input box.
### Stop when
- The user decides it is better to pick values in each conversation.
### Keep
- Which value wins: picked in that conversation › default.
- The app never moves a conversation or a default to an account that may cost money. An account that could not be confirmed counts as one. Only what the user picked is followed. If the default starts to cost money after the app merged the accounts, each kind goes back to the account chosen before.
- On Linux the isolation has not been tested yet, so new conversations on a new install start at Ask.
- After earlier settings are read, no conversation starts wider than before. Only an environment where the user pressed "Stop asking" gets wider.
- Earlier starting permissions, and models and efforts chosen per kind, are never erased from the settings file.
- The new-conversation input box sends only the fields the user changed as picks.
- Record questions are always read only, never widened and never given Allow without asking.
- Central's permission is fixed (read only).
- The first values put into a conversation and where they came from (picked or following the setting) are decided in one place (`agentStartTrust.ts`).
- If the server is an older version without these fields, this computer only reads the server's settings.
### Decisions
- **Starting permission, model and effort are chosen per conversation kind; the setting is the default for every kind and only what was picked in that conversation differs (user decision, mockup "four agent settings tabs" section 2 the same day).** (2026-12-01)
- **The starting permission per conversation kind is removed and new conversations start at Auto. An environment whose earlier value is narrower starts as before until the user presses "Stop asking" (spec 138 Q2 and "Move the earlier settings").** (2026-12-25)
  - Why: the folders of the environment set the range, so there is no reason to pick a permission for each of seven kinds. Moving the settings must not widen anything, so earlier values are kept and still followed.
  - Revisit when: someone needs different permissions for kinds within one environment.
  - Source: the user's decision (spec 138 Q2, keep three; 12/25)
- **Account, model and effort become one set of defaults, and another value is picked in the conversation (spec 138 Q3, "pick once"). When the default account may cost money, the app does not merge, and each kind keeps the account chosen before until the user chooses.** (2026-12-26)
  - Why: eight kinds had 32 cells, and what can differ per conversation can be picked there. Moving settings must not spend money without the user knowing.
  - Revisit when: people often change the model in each conversation because they want one per kind.
  - Source: the user's decision (spec 138 Q3; 12/25 and 12/26)
- **On a new install, a new conversation starts at Auto when it runs isolated and at Ask otherwise.** (2026-12-26)
  - Why: an isolated conversation cannot edit outside its environment's folders, so it need not ask. Without isolation, the permission cards do that work.
  - Revisit when: first-time users say there are too many or too few cards.
  - Source: the user's decision (12/26)
- **Central only proposes a settings change on a card, and it changes when the user presses the card. For an account that may cost money, the card shows the risk and only opens the settings screen.** (2026-12-26)
  - Why: the user reads and changes a setting in the conversation without looking for the screen. The app password for a choice that costs money (spec 140) stays.
  - Revisit when: the user often changes back a setting changed on a card.
  - Source: spec 139, user decision
- **When the server and this computer differ, the app asks to match and recommends matching (user decision "ask to match when they differ, and recommend matching").** (2026-12-01)
- **The new-conversation input box sends only the fields the user changed as picks.** (2026-12-01)
  - Why: when it always sent them, a pick could not be told apart.
- **Central conversations also run inside the OS sandbox.** (2026-12-02)
- **The default agent for new conversations is a setting on this computer (spec 85; the user: "make subscription sign-in work with popular sign-ins besides Claude").** (2026-12-12)
  - Why: new conversations always started on Claude, so someone using ChatGPT or Gemini without a Claude subscription had to switch in every conversation.
  - Revisit when: central conversations or feedback checks can run on another agent.
  - Source: #1217, spec 85, user decision
- **Isolation for app development is turned on in the app and turned off only by a command on the computer (spec 134; the user: "shouldn't I be able to turn isolation on in the app?").** (2026-12-25)
  - Why: every environment is isolated and only the scope differs, so app development is just not turned on yet and needs no on/off switch. The new key is never given to whoever asked, because before isolation the app cannot tell its screen from another program.
  - Revisit when: it has to be turned on from a phone far away.
  - Source: spec 134, user decision
