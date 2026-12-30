---
id: agent-accounts
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 에이전트 계정, en: Agent accounts }
goal:
  ko: 사용자는 기기마다 로그인한 에이전트 계정과 API 키를 한 쪽에서 더하고 지우며, 계정마다 남은 한도를 본다.
  en: The user adds and removes the agent accounts signed in on each device and the API keys on one page, and sees each account's remaining limit.
summary:
  ko: 고른 기기의 계정 표(줄 하나가 그 기기에 로그인한 계정 하나) · 그 기기의 에이전트 · API 키입니다. Claude · ChatGPT · Google을 나란히 연결합니다. Claude 구독 · Claude 콘솔 · Codex 계정을 더하고, 콘솔 계정은 이번 달 추정 비용을 월 한도와 견줍니다. 질문에 답할 AI와 그 API 키, ChatGPT로 연결도 여기 있고, /usage는 계정마다 쓴 양을 보입니다.
  en: The accounts of the picked device (one row is one account signed in there), the agents on that device, and API keys. Claude, ChatGPT and Google connect side by side. The user adds Claude subscription, Claude Console and Codex accounts, and a Console account compares this month's estimated cost with a monthly limit. AI for questions with its API keys and Connect ChatGPT are here too, and /usage shows each account's usage.
code: [apps/web/src/appPassword.tsx, apps/server/src/appPassword.ts, apps/server/src/appPasswordGuard.ts, apps/server/src/routes/appPassword.ts, apps/web/src/AgentAccountTable.tsx, apps/web/src/AgentAccountAdd.tsx, apps/web/src/AgentAccountRemote.tsx, apps/web/src/AgentAccountRoles.tsx, apps/web/src/ClaudeAccountsSettings.tsx, apps/web/src/AiKeySettings.tsx, apps/web/src/AgentUsageCard.tsx, apps/web/src/AcpAgents.tsx, apps/web/src/GoogleConnect.tsx, apps/web/src/accountOrder.ts, apps/server/src/claudeAccounts.ts, apps/server/src/accountLogout.ts, apps/server/src/routes/claudeAccounts.ts, apps/server/src/aiKey.ts, apps/server/src/agentKinds.ts, apps/server/src/ask.ts, apps/server/src/codexCli.ts]
---
<!-- ko -->
- 이 쪽은 **기기** · **그 기기의 계정** · **그 기기의 에이전트** · **API 키** 차례입니다(12/30). 계정은 그 기기에 로그인한 것이고, 에이전트는 그 계정으로 일하는 프로그램입니다. 두 표는 위에서 고른 같은 기기의 것입니다. 에이전트 표는 설치 · 연결을 보이고 ACP 에이전트를 더하고 삭제합니다([Codex · Gemini 대화](#/about/agents/other-agents)).
  - 여러 기기로 쓰기가 꺼진 컴퓨터(새 설치의 기본, 12/2)에서는 첫 절이 **이 컴퓨터의 계정**입니다. 같은 표에 기기 고르기 · 다른 기기의 계정 줄 · 다른 기기에 더하기가 없습니다.
- 맨 위의 **앱 비밀번호**(12/26)는 로그인 · 키 · 돈이 드는 설정을 바꿀 때 넣습니다. 서버가 그 요청마다 확인하고 그 일 하나만 합니다.
  - 묻는 일: AI 키 넣기 · 바꾸기 · 지우기, Claude · Codex 계정 추가 · 로그인 · 로그아웃 · 제거와 콘솔의 월 한도, 터미널에서 로그인, ChatGPT로 연결, GitHub · 구글 로그인과 로그아웃, 구글 클라이언트, 비공개 달력 주소 추가 · 제거, 서버 정하기, 다른 기기의 로그인 · 로그아웃 · 계정 제거, 이어서 할 계정과 「여기까지 쓰기」. 기본 계정 · 중앙이 쓸 계정 · 질문에 답할 AI는 쓴 만큼 돈을 낼 수 있는 것을 고를 때만 묻습니다.
  - 계정 이름 보기와 수정, 로그인 취소, 로그인 도중의 코드 넣기, 대화에서 계정 고르기에는 묻지 않습니다(12/26).
  - 다른 기기의 일은 누른 컴퓨터가 제 비밀번호로 확인하고 넘깁니다. 비밀번호는 넘기지 않습니다.
  - 정하지 않았으면 그 일을 누를 때 정하는 창이 먼저 뜹니다. 여덟 자 이상으로, 앱이 도는 컴퓨터의 화면에서만 정합니다. 바꾸기는 지금 비밀번호를 넣고 합니다.
  - 비밀번호는 컴퓨터마다 따로입니다. 앱은 비밀번호 대신 확인용 값(소금을 친 scrypt 해시)만 이 컴퓨터의 설정 폴더(`secrets/app-password.json`)에 둡니다.
  - 비밀번호 창이 떠 있을 때 다른 일이 비밀번호를 물으면, 앞 창이 끝난 뒤에 그 창이 뜹니다. 확인을 누른 뒤 답이 올 때까지는 취소 · Esc · 바깥 누르기로 닫히지 않습니다(12/27).
  - 다섯 번 틀리면 1분을 기다립니다. 더 틀리면 2 · 4 · 8 · 10분으로 늘고 10분을 넘지 않습니다. 앱을 다시 켜도 이어집니다.
  - 잊었으면 비밀번호 칸의 **잊었을 때**에서 새로 정합니다. 먼저 이 컴퓨터에 저장한 로그인과 키(앱에 더한 Claude · Codex 계정, API 키, 구글 로그인)를 지웁니다. 지울 것은 창에 보입니다. 대화가 넘어갈 기기 기본 로그인에 돈이 들 수 있거나 드는지 확인하지 못했으면 그것도 보입니다. 기기 기본 로그인 · GitHub 로그인 · 비공개 달력 주소 · 연구 파일은 그대로입니다. 폰과 다른 컴퓨터에서는 하지 못합니다.
  - 에이전트가 이 일을 부르면 앱은 하지 않고 이 화면의 링크를 돌려줍니다.
- **Google 계정**(12/30)은 Antigravity(Google의 에이전트)로 씁니다. Claude · Codex와 같은 표의 한 줄입니다.
  - **Google로 연결**을 누르면 설치 → 로그인 → 연결 확인을 차례로 안내합니다. 앱은 명령을 앱 안 터미널에 넣기만 하고 Enter와 로그인은 사용자가 합니다. 창은 터미널을 가리지 않게 닫히고, 설치가 보이면 로그인 단계로 다시 열립니다. 로그인하면 앱이 저절로 확인합니다.
  - 이미 깔린 Antigravity는 저절로 찾아 한 번 확인합니다. 로그인되어 있으면 할 일이 없습니다.
  - 서버를 고르면 서버의 상태를 보이고, 설치와 로그인은 그 기기의 앱에서 합니다. 이 컴퓨터의 로그인은 넘어가지 않습니다.
  - 앱은 Google의 토큰을 받지 않고, 한도도 읽지 못합니다. Gemini API 키를 쓰려면 아래 「API 키」에 넣습니다.
- **기기별 계정**은 표 하나(계정 | 한도 | 역할 | 관리)이고, 줄 하나가 한 기기에 로그인한 계정 하나입니다(12/1, 그 전에는 서버 · 이 컴퓨터 · 다른 기기 · Claude · Codex로 나뉜 절 여럿).
  - 제목 줄 오른쪽의 기기 고르기를 눌러 펼친 메뉴에서 기기 하나를 고르면 그 기기의 계정만 보입니다(12/8). 단추는 고른 기기의 켜짐 점과 이름이고, 메뉴의 줄마다 켜짐 점 · 기기 이름 · 그 기기 계정들의 가장 높은 한도 %가 있으며, 80%를 넘으면 주의 색입니다. 처음은 지금 대화가 도는 기기(서버, 서버가 없으면 이 컴퓨터)이고, 고른 것은 기억하지 않습니다.
  - 표 위 한 줄은 고른 기기의 이름과 그 기기가 무엇인지(지금 대화가 도는 곳 · 역할은 서버에서 고름 · 꺼짐 · 마지막 값)입니다.
  - 계정 칸은 로고 · 이름 · 요금제 태그와 이메일입니다. 기기 기본 로그인(이 컴퓨터의 Claude Code · Codex 로그인)은 이메일 앞부분을 이름으로 씁니다. 이 컴퓨터의 계정은 이름 옆 연필로 이름을 고칩니다(12/26). 기본 로그인에 붙인 이름은 그 이메일로 로그인한 동안만 보이고, 비우면 이메일 앞부분으로 돌아갑니다. 이 이름은 다른 기기의 줄에는 보이지 않습니다.
  - 한도 칸은 5시간 · 이번 주 가운데 높은 쪽 막대 하나이고, 다른 하나와 다시 차는 때는 아래 한 줄입니다(12/8, 콘솔은 이번 달 추정). 역할 칸은 지금 대화가 도는 기기에만 있고, 그 계정이 기본인지, 중앙이 쓰는지 읽기만 합니다(기본 계정은 [대화 기본 설정](#/about/settings/conversation-defaults)에서, 중앙이 쓸 계정도 같은 쪽에서 고릅니다).
  - 관리 칸: 이 컴퓨터에 더한 계정은 로그인 · 로그아웃 · 제거입니다. 로그아웃하면 줄은 남아 다시 로그인할 수 있고, 제거하면 줄과 로그인 폴더가 없어집니다(12/26). 기기 기본 로그인은 **터미널에서 로그인**으로, 앱 안 터미널에 `claude auth login` · `codex login`을 넣기만 하고 Enter는 사용자가 누릅니다. 이미 로그인했으면 **로그아웃** 단추가 있고, 터미널에 로그인 명령을 넣는 일은 그 아래 **다른 계정으로** 링크가 합니다(12/26). 기본 로그인을 로그아웃하면 터미널의 claude · codex도 로그아웃되고, 줄은 「로그인하지 않았습니다」로 남습니다. 터미널을 쓸 수 없는 화면이면 Claude는 안내 글, Codex는 「다른 계정으로」입니다. 서버 · 다른 기기에 앱으로 더한 계정도 여기서 제거합니다(12/2). 그 기기의 기본 로그인만 「그 기기에서」입니다.
  - 처음 차례는 서버 → 이 컴퓨터 → 다른 기기이고 사용자가 보이는 줄 사이에서 차례를 바꿀 수 있습니다(12/4). 꺼진 기기의 줄은 흐립니다. 로그인 중 코드 넣기와 콘솔 어긋남은 그 줄 아래 한 줄에 보입니다. 폰 폭에서는 줄마다 카드로 접힙니다.
- **계정 추가**는 종류(Claude 구독 · Claude 콘솔 · Codex), 이름, 콘솔이면 월 한도를 받습니다. 표 아래 단추는 고른 기기에 더합니다(「＋ 이 컴퓨터에 계정 추가」 · 「＋ <기기>에 계정 추가」, 12/8). 꺼진 기기 · 서버로 정한 컴퓨터가 없을 때는 단추가 막히고 까닭이 옆에 보입니다.
- **콘솔 계정**(11/30, 「Claude 콘솔」 = API 사용량 청구)은 그 계정 폴더에서 `claude auth login --console`로 로그인합니다. 그 계정으로 도는 대화는 Anthropic 콘솔의 크레딧 · API 사용량으로 청구됩니다.
  - 키는 로그인이 만들고 Claude Code가 그 폴더(맥은 키체인)에 둡니다. 앱은 키를 받거나 저장하지 않습니다.
  - 줄에는 5시간 · 이번 주 막대 대신 **이번 달 추정**(그 계정으로 돈 대화의 추정 비용 합) / 적어 둔 월 한도 막대, 한도를 고치는 연필, 「콘솔에서 보기」가 있습니다. 정확한 값은 콘솔입니다.
  - 80%를 넘으면 막대가 주의 색이 되고 계정 단추에 회색 점이 붙습니다(12/2).
  - 콘솔로 더했는데 브라우저에서 구독 조직으로 이어져 구독으로 로그인되면, 줄에 그렇다고 적고 「로그인」을 다시 보입니다.
  - 콘솔 한도나 크레딧이 다 되면 그 대화의 차례가 멈추고, 할 일(콘솔에서 한도 늘리기 · 크레딧 채우기 · 다른 계정으로 바꾸기)을 적습니다.
- **API 키** 절(옛 이름 「AI API 키」 · 「질문 답변용 키」)에서 Gemini · Claude API 키를 넣고 바꾸고 지웁니다. 화면에는 끝 네 자만 보이고, 질문에 쓰는 키에는 「질문에 답하는 중」이 붙습니다(11/20). 키는 이 컴퓨터의 앱 설정 폴더(`ai-key.json`)에만 둡니다(11/8). 처음 넣은 키는 바로 골라집니다.
  - Gemini 키를 넣으면 Gemini 에이전트 대화도 그 키로 돕니다(12/12). 앱이 Gemini CLI에 자기 시스템 설정 파일(`gemini-system-settings.json`, 앱 설정 폴더)을 넘겨 키 로그인으로 띄우고, 사용자의 `~/.gemini` 설정과 구글 계정 로그인은 건드리지 않습니다. Gemini가 돌리는 명령에는 키가 보이지 않습니다. 키가 없으면 이미 있는 대화만 Gemini CLI 자신의 로그인으로 잇고, 새 대화에는 나오지 않습니다(12/30).
- **질문에 답할 AI**(API 키 절 맨 위, 12/1 전에는 연결 쪽)에서 이 컴퓨터의 Claude · Codex(ChatGPT) · Gemini · Claude API 가운데 연결해 둔 것 하나를 고릅니다. 그러면 Claude Code가 없는 컴퓨터에서도 논문 · 노트에 남긴 질문에 이 앱이 그 AI를 직접 불러 답합니다.
  - 질문이 가리키는 PDF나 노트를 요청에 붙이고(PDF는 글을 뽑아 붙임), 답은 그 AI 이름으로 질문 아래에 붙습니다.
  - 이름 앞에 그 회사 로고가 붙습니다. ChatGPT · Codex가 나오는 고르기 · 「ChatGPT로 연결」 · 계정 줄에는 OpenAI 로고입니다(11/10).
- **ChatGPT로 연결**은 키 대신 OpenAI의 Codex를 처음 한 번 받고(약 180MB, 맥에 ChatGPT 앱이나 npm으로 깐 codex가 있으면 그것을 씀), 브라우저에서 ChatGPT 유료 계정으로 로그인하면 그 요금제 안에서 답합니다. 같은 `~/.codex` 로그인이라 Codex 기기 기본 로그인 줄과 한 줄이고, Codex가 없거나 로그인 전이면 그 줄 아래에 보입니다(11/20부터 12/1 전까지는 계정 페이지).
- 계정마다 얼마나 썼는지는 대화 입력란의 `/usage`로 봅니다(11/30). 앱이 받아 에이전트에게 보내지 않고, 대화에 **계정별 사용량** 카드(계정마다 이름 · 요금제 · 맡은 대화(기본 · 중앙) · 이 대화의 계정 표시, 5시간 · 이번 주 막대와 다시 차는 때, 기본 계정을 고르는 대화 기본 설정으로 가는 줄)를 붙입니다.
  - Codex 대화의 카드는 Codex 계정을, 그 밖의 대화는 Claude 계정을 보입니다(12/28). 두 에이전트의 계정을 한 카드에 섞지 않습니다. Codex 카드의 제목은 「계정별 사용량 · Codex」입니다.
  - 로그인한 계정마다 그 계정 폴더로 Claude Code나 Codex에 사용량을 물어 읽고, 읽은 값은 이 쪽의 막대에도 남습니다. 전에는 한도가 바뀔 때 오는 알림의 창 하나만 적어, 그 알림이 오지 않은 계정은 막대가 비어 있었습니다.
  - `/usage`를 치지 않아도 화면에서 계정 목록을 열 때, 값이 없거나 30분보다 오래된 계정만 앱이 뒤에서 한 계정씩 차례로 물어 채우고 목록을 바로 다시 그립니다. 못 받은 계정은 30분부터 두 배씩 6시간까지 쉬었다 다시 묻고, 앱을 닫으면 멈춥니다(11/30). 에이전트 대화가 같은 목록을 읽을 때는 채우지 않습니다.
### 목적
- 에이전트 계정은 기기마다 로그인이 다르고, 구독 · 콘솔 · API 키마다 한도와 청구가 다릅니다.
### 의도
- 어느 기기에 어느 계정이 로그인했고 얼마나 남았는지를 한 표로 보고, 키는 앱이 들고 있지 않게 합니다.
### 종결 조건
- 사용자는 에이전트 계정를 실제 연구에 쓴다.
- 사용자는 계정을 더하고 로그인하고 지우는 일을 이 쪽에서 마친다.
- 사용자는 콘솔 계정의 이번 달 추정 비용이 한도에 가까워지면 알아챈다.
- Claude Code가 없는 컴퓨터에서도 사용자가 남긴 질문에 고른 AI가 답한다.
### 범위 밖
- 대화가 쓸 기본 계정은 [대화 기본 설정](#/about/settings/conversation-defaults)에서 고릅니다.
- 콘솔의 정확한 비용은 Anthropic 콘솔이 정본입니다.
### 중단 조건
- 사용자가 에이전트 계정을 각 에이전트 앱의 로그인에만 맡기는 편이 낫다고 판단할 때.
### 지킬 것
- 콘솔 계정의 키는 앱이 받거나 저장하지 않습니다. 로그인이 만들고 Claude Code가 그 폴더(맥은 키체인)에 둡니다.
- API 키는 이 컴퓨터의 `ai-key.json`에만 두고, 화면에는 끝 네 자만 보입니다.
- 앱 비밀번호는 저장하지 않고 확인용 해시만 이 컴퓨터에 둡니다. 비밀번호와 해시는 저장소 · 기록 · 대화에 남기지 않습니다.
- 터미널에서 로그인은 명령을 넣기만 하고 Enter는 사용자가 누릅니다.
- `/usage`는 에이전트에게 보내지 않습니다.
- 사용량을 뒤에서 채우는 것은 화면이 계정 목록을 열 때만이고, 에이전트 대화가 읽을 때는 채우지 않습니다.
### 결정
- **질문에 답할 AI의 API 키는 이 컴퓨터의 앱 설정 폴더(`ai-key.json`)에만 두고 화면에는 끝 네 자만 보인다.** (2026-11-08)
- **API 키 절이 질문에 쓰는 키에 「질문에 답하는 중」을 보인다.** (2026-11-20)
- **콘솔 계정(API 사용량 청구)을 더하고, 키는 앱이 받지 않는다.** (2026-11-30)
- **`/usage`가 계정마다 Claude Code에 사용량을 물어 계정별 사용량 카드를 붙이고, 계정 목록을 열 때 오래된 값을 뒤에서 채운다.** (2026-11-30)
  - 까닭: 한도 알림이 오지 않은 계정은 막대가 비어 있었다.
- **기기별 계정을 표 하나로 모으고(시안 「에이전트 설정 탭 넷」), 질문에 답할 AI 줄을 API 키 절 맨 위로, ChatGPT로 연결을 Codex 기기 기본 로그인 줄로 옮긴다. API 키 절의 이름을 바꾼 까닭: 콘솔 계정의 API 사용량 청구와 헷갈리지 않게.** (2026-12-01)
- **여러 기기로 쓰기가 꺼진 컴퓨터에서는 쪽 이름을 「에이전트 계정」으로, 기기 칸을 한도 칸으로 보인다. 서버 · 다른 기기에 앱으로 더한 계정도 여기서 지운다. 콘솔 80%를 넘으면 계정 단추에 회색 점을 붙인다.** (2026-12-02)
- **기기별 계정 표는 제목 줄의 기기 고르기로 한 기기의 계정만 보인다(시안 「기기별 계정」 안 라). 기기 칸을 빼고 한도는 높은 쪽 막대 하나로, 역할 칸은 지금 대화가 도는 기기에만, 계정 추가는 고른 기기에.** (2026-12-08)
  - 까닭: 기기가 늘면 표가 길어져 한 기기의 계정을 찾기 어려웠다.
- **기기 고르기를 한 줄 단추 묶음에서 눌러 펼치는 메뉴로 바꾼다(사용자 「눌렀을 때 펼치는 칸으로 하자」).** (2026-12-08)
  - 까닭: 실제 기기 이름이 길어 1024px 폭에서 한 줄이 넘쳐 넷째 기기가 가려졌다. 메뉴 폭은 360px로 고정한다(사용자 「메뉴 폭이 충분하게 잡고 고정해줘」, 실제 가장 긴 줄이 319px).
- **API 키 절의 Gemini 키로 Gemini 에이전트 대화를 돌리고, 구글 계정 로그인은 쓰지 않게 권한다(사용자 「구독 로그인은 claude외에 대중적인 로그인으로도 충분히 가능하게 해줘」).** (2026-12-12)
  - 까닭: Gemini CLI 약관은 다른 프로그램이 Gemini CLI의 구글 로그인을 쓰는 것을 막는다. 키는 사용자의 `~/.gemini` 설정을 바꾸지 않게 앱의 시스템 설정으로 넘긴다.
  - 다시 볼 때: Gemini CLI 약관이 다른 프로그램의 구글 로그인을 허락하거나, 앱이 Gemini를 다른 길로 부를 때.
  - 출처: #1216, 사용자 결정
- **계정 표에 Google 줄을 두고 Antigravity로 연결하며, 계정 · 에이전트 · API 키를 고른 기기 아래에 차례로 둔다. 「맡길 에이전트」는 「{기기}의 에이전트」로 부른다(시안 `.agents/notes/designs/2026-12-30-google-connect/`).** (2026-12-30)
  - 까닭: 계정 표는 고른 기기를, 에이전트 표는 늘 이 컴퓨터를 보여 어느 기기의 것인지 알기 어려웠고, 「맡길 에이전트」라는 이름의 뜻이 드러나지 않았습니다.
  - 다시 볼 때: Antigravity가 로그인 상태나 한도를 앱에 알려 주거나, 다른 기기의 에이전트 목록도 기기 알림으로 받을 때.
  - 출처: 사용자 결정(12/30)

<!-- en -->
- The **App password** at the top (12/26) is entered to change sign-ins, keys and settings that cost money. The server checks it with each request and does only that one thing.
  - It is asked for adding, changing or removing an AI key; adding, signing in to, signing out of or removing a Claude or Codex account and a Console monthly limit; Sign in in terminal; Connect ChatGPT; signing in to or out of GitHub and Google; the Google client; adding or removing a secret calendar address; setting the server; signing in, signing out or removing an account on another device; and the accounts to continue on with "Use up to". The default account, the account for Central and the AI for questions ask only when the choice may be billed by usage.
  - Viewing and editing account names, cancelling a sign-in, entering the code during a sign-in and choosing an account in a conversation do not ask (12/26).
  - For work on another device, the computer where it was pressed checks its own password and passes the work on. The password is not passed on.
  - If no password is set, pressing one of those opens the dialog to set it first. It needs at least eight characters and can be set only on the screen of the computer the app runs on. Changing it asks for the current password.
  - Each computer has its own password. The app keeps no password, only a value to check it with (a salted scrypt hash), in this computer's settings folder (`secrets/app-password.json`).
  - If something else asks for the password while a password dialog is open, its dialog opens after the first one ends. From confirming until the answer arrives, Cancel, Esc and clicking outside do not close the dialog (12/27).
  - After five wrong tries you wait 1 minute. Further wrong tries raise the wait to 2, 4, 8 and 10 minutes, never more. The wait continues after the app restarts.
  - If you forget it, set a new one from **Forgot it** next to the password field. This first removes the sign-ins and keys saved on this computer (the Claude and Codex accounts added to the app, API keys and the Google sign-in). The dialog lists what is removed. It also says when the device's default sign-in, which conversations move to, may cost money or could not be checked. The device's default sign-ins, the GitHub sign-in, secret calendar addresses and your research files stay. It cannot be done from a phone or another computer.
  - When an agent calls one of these, the app does not do it and returns the link to this screen.
- This page runs **Device**, **Accounts on that device**, **Agents on that device**, then **API keys** (12/30). An account is a sign-in on that device, and an agent is the program that works on it. Both tables show the device picked at the top. The agents table shows install and connection state, and adds and deletes ACP agents ([Codex and Gemini conversations](#/about/agents/other-agents)).
  - On a computer with Use on several devices off (the default on a new install, 12/2), the first section is **Accounts on This computer**. The same table has no device picker, no rows for other devices and no adding to another device.
- A **Google account** (12/30) is used through Antigravity, Google's agent. It is one row in the same table as Claude and Codex.
  - **Connect Google** walks through install, sign-in and a connection check. The app only puts the command in its terminal; the user presses Enter and signs in. The dialog closes so it does not cover the terminal, and opens again at the sign-in step once the install shows up. After sign-in the app checks by itself.
  - An Antigravity that is already installed is found and checked once. If it is signed in, there is nothing to do.
  - Picking the server shows the server's state; install and sign in with the app on that device. The sign-in on this computer does not carry over.
  - The app receives no Google token and cannot read the limits. To use a Gemini API key, add it under "API keys" below.
- **Accounts per device** is one table (Account | Limit | Role | Manage), where each row is one account signed in on one device (12/1; before, several sections for the server, this computer, other devices, Claude and Codex).
  - Picking a device in the menu that opens from the device picker right of the title shows only that device's accounts (12/8). The button shows the picked device's on dot and name; each menu line has an on dot, the device name and the highest limit % among its accounts, in the caution color above 80%. It starts on the device conversations run on now (the server, or this computer without one), and the pick is not remembered.
  - A line above the table names the picked device and what it is (where conversations run now · roles are chosen on the server · off, last known).
  - The Account cell has the logo, the name, a plan tag and the email. A device's default sign-in (this computer's Claude Code or Codex sign-in) uses the part of the email before @ as its name. The pencil next to the name renames an account on this computer (12/26). A name given to the default sign-in shows only while that email is signed in, and clearing it brings back the part of the email. Other devices' rows do not show this name.
  - The Limit cell has one bar for the higher of the 5-hour and weekly limits, with the other one and the reset time on a line below (12/8; this month's estimate for Console). The Role column shows only for the device conversations run on; it shows whether the account is the default and whether Central uses it and is read only (the default is chosen in [Conversation defaults](#/about/settings/conversation-defaults), and so is the account for Central).
  - Manage: an account added on this computer has Sign in, Sign out and Remove. Sign out keeps the row so the user can sign in again; Remove deletes the row and its sign-in folder (12/26). The default sign-in has **Sign in in terminal**, which puts `claude auth login` or `codex login` in the app's terminal and leaves Enter to the user. When it is already signed in, the row has **Sign out**, and the **Switch account** link below it puts the sign-in command in the terminal (12/26). Signing out of the default sign-in also signs out claude or codex in the terminal, and the row stays as "Not signed in". Where the terminal is not available, Claude shows a hint and Codex keeps Switch account. Accounts added with the app on the server or another device can also be removed here (12/2). Only a device's default sign-in says "On that device".
  - Rows start as server → this computer → other devices, and the user can reorder the shown rows (12/4). Rows of devices that are off are dimmed. Sign-in codes and a Console mismatch show on a line under the row. At phone width each row folds into a card.
- **Add account** takes a kind (Claude subscription, Claude Console, Codex), a name, and for Console a monthly limit. The button under the table adds to the picked device ("＋ Add account on This computer" or on that device, 12/8). For a device that is off, or with no computer set as the server, the button is disabled with the reason beside it.
- A **Console account** (11/30, "Claude Console" = API usage billing) signs in with `claude auth login --console` in its account folder. Conversations on it are billed to Anthropic Console credits and API usage.
  - The sign-in creates the key and Claude Code keeps it in that folder (the Keychain on a Mac). The app never receives or stores a key.
  - Instead of the 5-hour and weekly bars, its row shows **This month (est.)** (the summed estimated cost of conversations on it) against the monthly limit the user entered, a pencil to edit the limit, and "Open in Console". The Console has the exact amount.
  - Above 80% the bar turns to the caution color and the account button gets a gray dot (12/2).
  - If an account added as Console ends up signed in with a subscription (the browser went to the subscription organization), the row says so and shows Sign in again.
  - When the Console limit or credits run out, that conversation's turn stops with what to do (raise the limit or add credits on the Console, or switch to another account).
- The **API keys** section (formerly "AI API keys" and "Keys for answering questions") adds, changes and removes Gemini and Claude API keys. The screen shows only the last four characters, and the key in use says "Answering questions" (11/20). Keys stay only in this computer's app settings folder (`ai-key.json`, 11/8). The first key the user adds is picked at once.
  - A Gemini key also runs Gemini agent conversations (12/12). The app hands Gemini CLI its own system settings file (`gemini-system-settings.json` in the app settings folder) so it starts on the key, and leaves the user's `~/.gemini` settings and Google sign-in alone. Commands Gemini runs do not see the key. Without a key, only existing conversations continue on Gemini CLI's own sign-in, and new conversations do not offer it (12/30).
- Under **AI for questions** (at the top of the API keys section; before 12/1 on Connections) the user picks one of Claude on this computer, Codex (ChatGPT), Gemini or Claude API that is connected. The app then calls that AI itself for questions left on papers and notes, even on a computer without Claude Code.
  - It attaches the PDF or note the question points to (PDFs as extracted text), and the answer appears under the question with that AI's name.
  - Each name has its company's logo. The OpenAI logo goes with ChatGPT and Codex in the picker, Connect ChatGPT and the account row (11/10).
- **Connect ChatGPT** needs no key: it downloads OpenAI's Codex once (about 180 MB; on a Mac, a codex from the ChatGPT app or npm is used if present), then the user signs in with a paid ChatGPT account in the browser and answers come out of that plan. It is the same `~/.codex` sign-in, so it is part of the Codex default sign-in row, shown under it when Codex is missing or signed out (from 11/20 until 12/1 on the Account page).
- How much each account has used is shown by `/usage` in a conversation's input box (11/30). The app handles it without sending it to the agent and adds a **Usage per account** card to the conversation (each account's name, plan, what it serves (Default, Central), a mark on this conversation's account, the 5-hour and weekly bars with when they refill, and a line leading to Conversation defaults, where the default account is chosen).
  - In a Codex conversation the card shows the Codex accounts, and in any other conversation the Claude accounts (12/28). One card never mixes the accounts of the two agents. The title of the Codex card is "Usage per account · Codex".
  - It asks Claude Code or Codex for the usage of each signed-in account through that account's folder, and what it reads also fills the bars on this page. Before, only the one window in the notice sent when a limit changed was kept, so an account that never got that notice had empty bars.
  - Even without `/usage`, when the account list opens on the screen the app asks in the background, one account after another, only for accounts with no value or one older than 30 minutes, and redraws the list at once. An account that could not be read waits 30 minutes, then twice as long each time up to 6 hours, and it stops when the app closes (11/30). When an agent conversation reads the same list, nothing is asked.
### Purpose
- Agent accounts are signed in differently on each device, and subscriptions, Console accounts and API keys each have their own limits and billing.
### Intent
- See in one table which account is signed in on which device and how much is left, and keep keys out of the app's hands.
### Done when
- The user actually uses Agent accounts in their research.
- The user adds, signs in and removes accounts on this page.
- The user notices when a Console account's estimated cost this month nears its limit.
- Even on a computer without Claude Code, the picked AI answers the questions the user left.
### Out of scope
- The default account for conversations is chosen in [Conversation defaults](#/about/settings/conversation-defaults).
- The Anthropic Console is the source of truth for exact Console costs.
### Stop when
- The user decides it is better to leave agent accounts to each agent app's own sign-in.
### Keep
- The app never receives or stores a Console account's key. The sign-in creates it and Claude Code keeps it in that folder (the Keychain on a Mac).
- API keys stay only in this computer's `ai-key.json`, and the screen shows only the last four characters.
- The app password is not saved; only a hash to check it with stays on this computer. Neither goes into a repository, a record or a conversation.
- Sign in in terminal only puts the command in; the user presses Enter.
- `/usage` is never sent to the agent.
- Usage is filled in the background only when the screen opens the account list, never when an agent conversation reads it.
### Decisions
- **API keys for AI for questions stay only in this computer's app settings folder (`ai-key.json`), and the screen shows only the last four characters.** (2026-11-08)
- **The API keys section marks the key used for questions with "Answering questions".** (2026-11-20)
- **Console accounts (API usage billing) are added, and the app never receives their key.** (2026-11-30)
- **`/usage` asks Claude Code for each account's usage and adds a Usage per account card, and opening the account list fills old values in the background.** (2026-11-30)
  - Why: accounts that never got a limit notice had empty bars.
- **Accounts per device become one table (mockup "four agent settings tabs"), AI for questions moves to the top of the API keys section, and Connect ChatGPT joins the Codex default sign-in row. The API keys section was renamed so it is not confused with a Console account's API usage billing.** (2026-12-01)
- **On a computer with Use on several devices off, the page is called "Agent accounts" and the Device column shows limits. Accounts added with the app on the server or another device can be removed here. Above 80% of a Console limit the account button gets a gray dot.** (2026-12-02)
- **The accounts per device table shows one device's accounts, picked in the title row (mockup "Accounts per device", option D). The Device column goes, the limit is one bar for the higher window, the Role column shows only for the device conversations run on, and Add account adds to the picked device.** (2026-12-08)
  - Why: with more devices the table grew long and one device's accounts were hard to find.
- **The device picker changes from a row of buttons to a menu that opens on click (the user: "make it a box that opens when clicked").** (2026-12-08)
  - Why: real device names are long, so at 1024px the row overflowed and hid the fourth device. The menu is a fixed 360px wide (the user: "give the menu enough width and fix it"; the longest real line is 319px).
- **The Gemini key in the API keys section runs Gemini agent conversations, and Google sign-in is not recommended (the user: "make subscription sign-in work with popular sign-ins besides Claude").** (2026-12-12)
  - Why: Gemini CLI's terms bar other software from using Gemini CLI's Google sign-in. The key goes through the app's system settings so the user's `~/.gemini` settings are not changed.
  - Revisit when: Gemini CLI's terms allow other software to use its Google sign-in, or the app calls Gemini another way.
  - Source: #1216, user decision
- **The account table gets a Google row that connects through Antigravity, and accounts, agents and API keys follow in that order under the picked device. "Agents to hand work to" is now "Agents on <device>" (mockup `.agents/notes/designs/2026-12-30-google-connect/`).** (2026-12-30)
  - Why: the account table showed the picked device while the agents table always showed this computer, so it was hard to tell whose list it was, and the old name did not say what it meant.
  - Revisit when: Antigravity tells the app its sign-in state or limits, or devices also report their agents.
  - Source: user decision (12/30)
