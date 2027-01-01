---
id: other-agents
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: Codex · Gemini 대화, en: Codex and Gemini conversations }
goal:
  ko: 사용자는 Claude 말고 Codex · Gemini에게도 같은 안전 규칙 아래에서 노트 일을 맡긴다.
  en: The user hands note work to Codex and Gemini as well as Claude, under the same safety rules.
summary:
  ko: 새 대화를 맡을 에이전트로 Claude · Codex · Antigravity를 고르고, Gemini API 키가 있으면 Gemini CLI도 고릅니다. 이 컴퓨터에 깐 CLI를 공통 규약(ACP)으로 띄워 그 로그인을 쓰고, ACP를 지원하는 다른 CLI(OpenCode · Grok)도 사용자가 더해 같이 씁니다. 허락 카드 · 범위 · 잡은 파일 · 수정 검토 · 앱 도구는 Claude와 같습니다.
  en: The user picks Claude, Codex or Antigravity to handle a new conversation, or Gemini CLI when there is a Gemini API key. The app runs the CLI installed on this computer through the common protocol (ACP) with its sign-in, and the user can add other CLIs that speak ACP (OpenCode, Grok) to use the same way. Permission cards, scope, claimed files, edit review and app tools are the same as for Claude.
code:
  - apps/server/src/acpCompaction.ts
  - apps/server/src/agentAcp.ts
  - apps/server/src/acpSteer.ts
  - apps/server/src/agyGuard.ts
  - apps/server/src/acpGuard.ts
  - apps/server/src/childStop.ts
  - apps/server/src/codexAcp.ts
  - apps/server/src/codexCli.ts
  - apps/web/src/agentLogos.tsx
  - apps/web/src/ChatGptConnect.tsx
  - apps/server/src/agentMcpHttp.ts
  - apps/server/src/acpCustom.ts
  - apps/server/src/routes/acpAgents.ts
  - apps/web/src/AcpAgents.tsx
---
<!-- ko -->
- Codex 연결부가 자동 압축 완료를 알리면 [이 대화](#/about/agents/this-conversation)에 한 번 셉니다. 이전 대화를 다시 열 때 읽는 내역과 실패하거나 취소한 압축은 세지 않습니다.
- 대화를 맡을 에이전트는 새 대화의 모델 메뉴에서 Claude · Codex · Antigravity 중 하나를 고릅니다(10/30, Antigravity는 12/30부터 기본 제공). Gemini CLI와 사용자가 더한 에이전트도 쓸 수 있으면 함께 나옵니다. 대화에는 그 에이전트의 로고와 이름이 붙고(11/9, Antigravity는 Google의 공식 컬러 아이콘 12/31), 시작한 대화는 그 에이전트로 고정됩니다(세션이 에이전트마다 따로라서, 다른 에이전트는 새 대화에서).
- Codex와 Gemini는 이 컴퓨터에 깐 CLI를 에디터 공통 규약(ACP)으로 띄워 그 로그인을 그대로 씁니다: Gemini는 `gemini --acp`, Codex는 공개 연결부 `codex-acp`입니다.
- **Google은 Antigravity가 기본이고 Gemini CLI는 선택입니다**(12/30). Antigravity는 더하지 않아도 목록에 있고, 깔려 있으면 앱이 찾습니다. 전에 더한 Antigravity는 같은 줄로 이어져 대화와 확인 결과가 그대로입니다.
  - Gemini CLI는 그 컴퓨터에 Gemini API 키가 있을 때만(앱의 「API 키」나 환경 변수 `GEMINI_API_KEY` · `GOOGLE_API_KEY`) 새 일에 나옵니다: 새 대화 · 단체방 초대 · 토론 참가자 · 검토자 · 중앙의 위임(chat_open과 검토 · 토론 제안). 키가 없는 컴퓨터에서 중앙이 Gemini CLI를 부르면 다른 에이전트로 바꾸지 않고 거절합니다.
  - 키가 없어도 이미 있는 Gemini CLI 대화와 방의 Gemini는 그대로 이어 씁니다. 전에 골라 둔 Gemini CLI는 「키 없음」과 함께 그대로 보이고, 새 대화는 보내지 못합니다. 입력란이 까닭과 키를 넣을 곳을 알리고, 쓰던 글은 남습니다.
- **Codex는 앱이 맡습니다**: 설정 › 에이전트 › 에이전트 계정의 Codex 「기기 기본 로그인」에서 「ChatGPT로 연결」만 하면 Node · npm 없이 Codex가 ChatGPT 계정으로 노트를 읽고 만들고 고칩니다. 설치 파일로 깐 앱은 연결부를 앱에 넣어 두었고, 저장소에서 도는 앱(맥)은 처음 Codex 대화를 열 때 같은 판을 받아 둡니다(11/8). 앱이 연결부의 판을 올리면 전에 받은 것을 뒤에서 새 판으로 바꾸고, 받지 못하면 전의 것을 그대로 씁니다(12/29). 질문에 답하는 Codex와 같은 codex · 같은 로그인을 씁니다. 이 컴퓨터에 codex가 여럿이면(앱이 받은 것, npm, Homebrew, ChatGPT 앱) [격리](#/about/promises/command-sandbox)를 시험한 버전을 먼저 씁니다. 그런 것이 없으면 앱이 받은 것, PATH의 것 차례로 첫째를 쓰고, 그 대화는 격리되지 않습니다(12/30).
- 에이전트 · 모델 · 계정 목록은 대화가 도는 컴퓨터의 것입니다(12/30). 서버를 쓰는 맥에서 「이 컴퓨터」를 고른 새 대화와 이 컴퓨터에서 도는 대화는 이 컴퓨터의 목록을, 나머지는 서버의 목록을 봅니다. 설정 › 에이전트의 설치 · 연결은 이 컴퓨터의 것입니다.
- 에이전트를 고른 적이 없는 새 대화는 Claude를 쓸 수 없으면, 깔리고 로그인한 에이전트 가운데 첫째로 시작합니다. 고른 에이전트는 대화가 도는 컴퓨터에 없어도 다른 에이전트로 바꾸지 않고, 모델 메뉴가 까닭과 그 기기를 알립니다(12/30). 깔리지 않은 에이전트는 메뉴에 「설치 안 됨」으로 보이고, 깔 명령(Antigravity · Gemini CLI)과 「ChatGPT로 연결」(Codex)은 설정 › 에이전트에 있습니다.
- 노트 만들기는 앱 도구 `note_new`로 빈 노트를 만든 뒤 내용을 노트 고치기로 채워, 고친 문단은 수정 검토에 올라갑니다. 주제에 넣어 노트 폴더가 옮겨 가면 앱 도구는 옮긴 뒤의 경로를 돌려주고, 옛 경로로 노트를 읽거나 고치면 지금 경로를 함께 알립니다(12/28).
- 허락 카드 · 범위 · 잡은 파일 · 수정 검토 · 앱 도구는 Claude와 같습니다. 앱 도구(노트 고치기 등)는 에이전트가 묻지 않고 불러도 앱이 같은 규칙으로 판단합니다.
- **스킬과 커넥터는 에이전트마다 다릅니다**(12/29). 앱이 Codex · Gemini · Antigravity에 붙이는 것은 앱 도구뿐입니다. 맥의 Claude Code에 둔 스킬과 커넥터는 넘기지 않습니다.
  - 이 에이전트들은 작업 폴더의 `.agents/skills`를 스스로 읽습니다. 그래서 입력란의 `/` 메뉴는 그 스킬만 보이고, `@` 메뉴는 커넥터를 보이지 않습니다.
  - Codex와 Antigravity는 제 설정에 등록한 커넥터를 스스로 띄웁니다. 그 도구를 쓸 때는 커넥터와 도구의 이름을 밝혀 허락 카드로 묻습니다. 격리된 Codex 대화에서는 그 커넥터를 끕니다.
- 맥의 Codex 대화는 환경의 폴더로 격리하고 그 안에서는 묻지 않습니다([명령의 OS 격리](#/about/promises/command-sandbox)). 격리를 확인하지 못한 Codex의 연구 대화는 읽기 전용 샌드박스에서 돌아, 파일을 쓰거나 네트워크를 쓰려면 허락을 묻습니다. 앱이 명령 하나를 막으면 Codex는 그 명령만 건너뛰고 이어 가고, 차례를 통째로 멈추려 하면 앱이 막은 까닭을 알려 이어 가게 합니다(11/9).
- 「이 대화」의 모델 칸은 그 에이전트가 알려 준 모델 이름입니다. Codex가 모델 이름에 붙여 보내는 노력은 앱이 떼어 따로 보이고, 입력란에서도 노력으로 고릅니다(11/9).
- Codex가 내는 경고와 알림은 답변에 섞지 않고 옅은 한 줄로 따로 보입니다(12/28). 대화를 다시 열 때 Codex가 다른 모델로 이어 간다고 경고하면, 고른 모델이 적용된 때만 답하는 모델을 그 줄에 함께 적습니다. 고른 모델을 적용하지 못하면 그 까닭을 알리고 경고도 그대로 둡니다.
- Codex · Gemini가 대화를 여는 동안 2분 넘게 아무 말도 없으면 앱이 오류로 끝내고 그 프로세스를 끕니다. 일하는 차례에는 기한이 없습니다(12/26). 앱이 닫힐 때 바로 끝나지 않는 Codex · Gemini 프로세스도 남기지 않고 끕니다(12/26).
- 도는 차례에 보낸 말은 Codex와 Grok도 Claude처럼 하던 명령을 끊지 않고 다음 단계에서 읽습니다(12/30). 읽기 전에 멈추면 그 말은 「다음에 보냄」에 남습니다. Gemini · Antigravity · OpenCode에 보낸 말과 Grok에 그림을 붙여 보낸 말은 「다음에 보냄」으로 기다렸다가 차례가 끝나면 읽힙니다. Gemini CLI의 기본 동작도 이렇습니다.
- 「계획」 권한 · 되돌리기 · 탐색 하위 에이전트 · 뒤에서 도는 명령은 Claude만 됩니다(Codex · Gemini에서는 메뉴에 없음).
- 에이전트 이름은 어디서나 Codex이고, ChatGPT는 로그인하는 계정 이름입니다.
- **에이전트 더하기 · 삭제**(12/14): 설정 › 에이전트 › 에이전트 계정의 「이 컴퓨터의 에이전트」 표(서버를 고르면 서버의 표, 12/30)에 Claude · Codex · Antigravity(기본 제공)와 Gemini CLI(선택)가 삭제 없이 있고, 사용자가 더한 에이전트가 줄마다 설치 · 연결과 함께 보입니다. 「＋ 에이전트 추가」 창은 앱이 아는 ACP CLI(OpenCode의 `opencode acp`와 Grok의 `grok agent stdio`, 12/30) 가운데 고른 기기에 깔린 것만 보이고, 「추가」를 누르면 더합니다(12/17). 이름 · 명령 · 인자를 넣는 칸은 없습니다. 창의 줄은 로고 · 이름 · 한 줄 설명 · 「추가」이고, 실행 명령은 더한 뒤 표에서 보입니다(12/30). 더한 에이전트는 새 대화와 작업 맡기기의 에이전트 메뉴 · 단체방 초대 · 토론 참가자 · @부르기(@OpenCode) · room_ask에 Codex · Gemini처럼 나옵니다. `/토론`은 방에 없는 에이전트도 @이름으로 부릅니다.
  - 설치는 실행 파일을 찾았는지, 연결은 「연결 확인」이 ACP 초기화와 세션 열기를 실제로 해 본 결과(연결됨 · 로그인 필요 · 연결 실패)입니다. 더하면 한 번 저절로 확인합니다. 그래서 불렀을 때에야 「찾지 못함」이 나오지 않습니다.
  - 목록은 이 컴퓨터의 앱 설정 폴더(acp-agents.json)에만 둡니다. 다른 기기에는 그 기기에서 더합니다. 더한 에이전트의 대화는 「묻기」에서 시작하고 그보다 넓은 상한은 없습니다. 지운 에이전트로 연 대화는 Claude로 넘기지 않고 목록에 없다고 알립니다.
- Antigravity 대화는 사용자의 터미널용 허용 규칙과 자동 모드를 따르지 않고, 도구마다 앱에 묻습니다(12/29). 앱은 사용자의 설정 파일을 고치지 않고 앱 아래에서만 읽는 설정을 따로 둡니다. 사용자의 막기 · 묻기 규칙은 그대로 따릅니다.
  - 저장소에 Antigravity가 스스로 실행하는 훅 · MCP 서버 · 플러그인이 있으면 대화를 열기 전에 허락을 묻습니다. 허락한 내용이 그대로면 다시 묻지 않고, 거절하면 열지 않습니다. 이 카드는 사용자만 답하고 「늘」이 없습니다.
  - Antigravity가 앱 도구를 부르기 전에 읽는 그 도구의 설명 파일은 묻지 않습니다(12/29). 묻지 않는 곳은 Antigravity가 앱 도구의 설명을 적어 두는 폴더 하나이고, 읽기만 됩니다.
  - 앱이 요청을 거절한 뒤 Antigravity가 답 없이 끝내면, 앱이 까닭을 알려 이어 가게 합니다. 여러 요청 가운데 하나만 거절했을 때도 같습니다.
- OpenCode · Grok · Gemini CLI 대화도 사용자의 터미널용 허용 설정(모두 허용 · 자동 승인)을 따르지 않고, 도구마다 앱에 묻습니다(12/30). 앱은 사용자의 설정 파일을 고치지 않고, 띄울 때만 쓰는 설정을 넘깁니다. 그 설정이 켜진 것을 확인하지 못하면 지시를 보내지 않고 오류로 알립니다.
  - Gemini CLI: 고치기 · 명령 · 웹 읽기 · 다른 MCP 서버의 도구를 묻는 규칙을 관리자 규칙 자리에 넣고 기본 모드로 엽니다. 회사가 정한 Gemini 규칙이 이 컴퓨터에 있으면 앱의 규칙이 듣지 않아 대화를 열지 않습니다. 사용자가 Gemini 설정에서 막아 둔 도구도 앱에서는 거절이 아니라 묻는 것이 됩니다(12/31).
  - OpenCode: 저장소의 OpenCode 설정은 끄고, 규칙(AGENTS.md)과 `.agents/skills`만 앱이 알려 줍니다. 저장소에 OpenCode 설정 · 플러그인 · 도구가 있으면 대화를 열기 전에 허락을 묻습니다. OpenCode의 하위 에이전트는 쓰지 않습니다. OpenCode 2.x에서는 터미널에서 저장한 「항상 허용」을 쓰지 않고, 다른 세션을 열거나 시키는 것과 예약도 막습니다.
  - Grok: 하위 에이전트의 도구도 저마다 묻습니다. 저장소의 규칙 · 스킬 · 훅 · MCP 서버는 사용자가 Grok에서 믿는다고 한 폴더에서만 읽습니다. 윈도우에서는 추가 창에 나오지 않습니다(묻게 하는 훅이 맥 · 리눅스의 셸로 돕니다).
  - DeepSeek 같은 다른 회사의 모델은 OpenCode에 그 회사의 키를 넣어 씁니다. 키는 OpenCode가 갖습니다.
### 목적
- 한 회사의 에이전트에만 매이지 않고, 일에 맞는 에이전트에게 맡깁니다.
### 의도
- 에이전트가 달라도 안전 규칙과 결과가 쌓이는 길(허락 카드 · 범위 · 수정 검토 · 앱 도구)은 같습니다. 앱은 각 에이전트의 CLI와 로그인을 그대로 씁니다.
### 종결 조건
- 사용자는 Codex · Gemini 대화를 실제 연구에 쓴다.
- 사용자는 Node · npm을 깔지 않고 「ChatGPT로 연결」만으로 Codex 대화를 연다.
- 사용자는 Codex 대화의 노트 고침이 Claude와 같은 수정 검토로 오는 것을 본다.
### 범위 밖
- 시작한 대화의 에이전트를 바꾸는 것. 세션이 에이전트마다 따로라서, 다른 에이전트는 새 대화에서 엽니다.
### 중단 조건
- 사용자가 Claude 한 에이전트만 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 앱 도구는 에이전트가 묻지 않고 불러도 앱이 같은 규칙으로 판단합니다.
- 격리를 확인하지 못한 Codex의 연구 대화는 읽기 전용 샌드박스에서 돌고, 쓰기 · 네트워크는 허락을 묻습니다.
- 메뉴는 그 에이전트가 되는 것만 보입니다(계획 · 되돌리기 · 탐색 하위 에이전트 · 뒤에서 도는 명령은 Claude만).
- 에이전트의 더하기 · 삭제 · 연결 확인은 사람만 설정 화면에서 합니다(이 컴퓨터에서 프로그램을 띄우는 일이라서). 에이전트 입구(x-rw-agent)는 막습니다.
- 더하기는 앱이 아는 목록의 이름만 받고, 명령 · 인자는 서버가 그 목록에서 정합니다. 화면이나 요청이 아무 명령이나 넣지 못하고, 목록 파일(acp-agents.json)에 적힌 명령도 쓰지 않습니다.
- 「터미널에서 이어 하기」는 Claude Code 대화만 됩니다. 다른 에이전트의 세션을 `claude --resume`에 넘기지 않습니다.
- 앱은 더한 에이전트의 키 · 토큰을 받지 않습니다. 로그인은 그 CLI에서 합니다.
### 결정
- **에이전트 대화에 Codex · Gemini를 공통 규약(ACP)으로 잇는다(#338, 사용자 결정 「둘 다, 공통 규약(ACP)으로」).** (2026-10-31)
- **설치판에서도 Codex에게 노트 만들기 · 고치기를 맡긴다.** (2026-11-08)
  - 출처: #389
- **맥에서도 「ChatGPT로 연결」 하나로 Codex 대화까지 쓴다.** (2026-11-08)
  - 출처: #396
- **Codex 대화의 모델 칸이 Opus로 보이던 것과, 막힌 명령 하나로 차례가 취소되던 것을 고친다.** (2026-11-09)
  - 출처: #399
- **사용자가 ACP 에이전트를 더하고 지우게 하고, Antigravity(`agy acp`)를 기본 제공이 아닌 「이 컴퓨터에서 찾음」 추천으로 둔다(사용자 결정 「에이전트 추가 · 삭제(ACP)」, 시안 「맡길 에이전트」).** (2026-12-14)
  - 까닭: agy는 막 나온 CLI(1.5)라 명령이 바뀔 수 있고 로그인 흔적 파일도 알려져 있지 않습니다. 기본 제공에 넣으면 앱 코드가 그것을 따라가야 하지만, 추천으로 두면 한 번 눌러 더합니다. 명령이 바뀌면 사용자가 고치게 하려던 것은 12/17에 거두어, 앱의 알려진 목록에서 고칩니다.
  - 다시 볼 때: agy의 ACP 명령과 로그인 확인 방법이 굳어 기본 제공으로 넣을 만할 때.
  - 출처: 사용자 결정(12/14 「나로 하자」: 에이전트 추가 · 삭제(ACP)를 만들고 agy를 첫 항목으로)
- **추가 창의 이름 · 명령 · 인자 칸을 빼고, 앱이 아는 ACP CLI 가운데 이 컴퓨터에 깔린 것만 눌러 더한다(사용자 「굳이 없어도 되는 기능을 왜 만들어?」 「한번 고치고 알려줘」).** (2026-12-17)
  - 까닭: 실제로 쓰는 길은 「이 컴퓨터에서 찾음」을 한 번 누르는 것뿐이었습니다. 직접 입력 칸은 쓰지 않을 기능이고, 적은 명령을 앱이 그대로 실행하는 위험만 늘렸습니다. 새 CLI는 앱의 알려진 목록에 한 줄을 더해 지원합니다.
  - 다시 볼 때: 사용자가 앱이 모르는 ACP CLI를 쓰려 할 때.
  - 출처: 사용자 결정(12/17)
- **앱이 아는 ACP CLI에 OpenCode와 Grok을 더한다.** (2026-12-30)
  - 까닭: OpenCode는 여러 회사의 모델(DeepSeek 포함)을 골라 쓰고, Grok은 xAI의 CLI입니다. 둘 다 사용자 설정이 모두 허용이면 앱에 묻지 않고 도구를 돌려서, 앱이 띄울 때 묻게 하는 설정을 함께 넘깁니다.
  - 다시 볼 때: 두 CLI가 판을 올려 묻게 하는 방법이 바뀔 때.
  - 출처: 사용자 결정(12/30, 피드백에서 진행)
- **에이전트 목록과 연결 상태는 대화를 돌릴 기기의 것을 보이고, 그 기기에 없는 에이전트를 다른 에이전트로 바꾸지 않는다.** (2026-12-30)
  - 까닭: 더하기는 이 컴퓨터에 하고 목록은 서버에서 읽어, 더한 에이전트가 목록에 없고 추가 창에도 없었습니다.
  - 다시 볼 때: 설정에서 다른 기기의 에이전트를 관리하게 될 때.
  - 출처: 사용자 결정(12/30 「에이전트 목록과 연결 상태는 실제 작업을 실행할 기기를 기준으로 통일한다」)
- **Antigravity를 기본 제공으로 두고, Gemini CLI는 Gemini API 키가 있을 때만 새 일에 권한다(12/14의 「이 컴퓨터에서 찾음」 추천을 바꿈).** (2026-12-30)
  - 까닭: Google이 개인 계정의 Gemini CLI 로그인을 닫아, Google 계정으로는 Antigravity를 써야 합니다. 키 없는 Gemini CLI를 새 대화에 보이면 골라도 답하지 못합니다. 이미 있는 대화 · 키 · 기록은 지키려고 새 일에서만 뺍니다.
  - 다시 볼 때: Google이 Gemini CLI의 계정 로그인을 다시 열거나, 회사 Google 계정으로 Gemini CLI를 쓰는 사람이 새 대화에도 쓰려 할 때.
  - 출처: 사용자 결정(12/30)

<!-- en -->
- When the Codex connector reports a completed automatic compaction, [This conversation](#/about/agents/this-conversation) counts it once. Replayed history, failures and cancellations do not count.
- In a new conversation, pick the agent from Claude, Codex and Antigravity in the model menu (10/30; Antigravity is built in since 12/30). Gemini CLI and agents the user added also show there when they can be used. The conversation carries that agent's logo and name (11/9; Antigravity shows Google's official color icon since 12/31), and once started it stays with that agent (each agent has its own session; use a new conversation for another agent).
- Codex and Gemini run the CLI installed on this computer through the editors' common protocol (ACP) and use its sign-in as it is: Gemini with `gemini --acp`, Codex with the public adapter `codex-acp`.
- **For Google, Antigravity is the default and Gemini CLI is optional** (12/30). Antigravity is in the list without being added, and the app finds it when it is installed. An Antigravity added earlier continues as the same row, with its conversations and last check kept.
  - Gemini CLI is offered for new work only when that computer has a Gemini API key (in the app's "API keys" or the environment variables `GEMINI_API_KEY` and `GOOGLE_API_KEY`): new conversations, room invites, debate seats, reviewers, and what the central conversation hands over (chat_open and its review and debate proposals). Without a key, a central request for Gemini CLI is refused, not given to another agent.
  - Without a key, existing Gemini CLI conversations and Gemini in the room still continue. A Gemini CLI picked earlier stays shown with "No key", and a new conversation cannot be sent with it. The composer says why and where to add the key, and the draft stays.
- **The app takes care of Codex**: "Connect with ChatGPT" in Codex's "device default sign-in" in Settings › Agents › Agent accounts is enough for Codex to read, create and edit notes with the user's ChatGPT account, with no Node or npm. The installed app carries the adapter, and the app running from the repository (Mac) downloads the same version when it opens the first Codex conversation (11/8). When the app moves to a newer adapter, it replaces the downloaded one in the background, and keeps the old one if the download fails (12/29). It uses the same codex and sign-in as the Codex that answers questions. When this computer has several (the app's download, npm, Homebrew, the ChatGPT app), one whose version was tested for the [isolation](#/about/promises/command-sandbox) comes first. If there is none, the app takes the first one in the order of its own download and then PATH, and the conversation is not isolated (12/30).
- The lists of agents, models and accounts are those of the computer the conversation runs on (12/30). On a Mac that uses a server, a new conversation set to "This computer" and conversations running on this computer read this computer's lists; the others read the server's. Install and connection under Settings › Agents are for this computer.
- When no agent was ever picked and Claude cannot be used, a new conversation starts with the first agent that is installed and signed in. A picked agent is never swapped for another when the computer that runs the conversation does not have it; the model menu says why and on which device (12/30). Agents that are not installed show as "Not installed" in the menu; the install command (Antigravity and Gemini CLI) and "Connect with ChatGPT" (Codex) are in Settings › Agents.
- Creating a note makes an empty note with the app tool `note_new`, then fills it with note edits, so the changed paragraphs go to edit review. When putting a note in a topic moves its folder, the app tools return the path after the move, and reading or editing a note by its old path also tells the current path (12/28).
- Permission cards, scope, claimed files, edit review and app tools are the same as for Claude. When an agent calls an app tool (such as editing a note) without asking, the app still judges it by the same rules.
- **Skills and connectors differ by agent** (12/29). The app attaches only the app tools to Codex, Gemini and Antigravity. It does not pass on the skills and connectors kept in Claude Code on the Mac.
  - These agents read the work folder's `.agents/skills` on their own. So the `/` menu of the input box shows only those skills, and the `@` menu shows no connectors.
  - Codex and Antigravity start the connectors registered in their own settings. Using such a tool asks with a permission card that names the connector and the tool. An isolated Codex conversation turns those connectors off.
- On a Mac, Codex conversations are isolated to the environment's folders and do not ask inside them ([OS isolation for commands](#/about/promises/command-sandbox)). When the isolation could not be confirmed, Codex research conversations run in a read-only sandbox and ask before writing files or using the network. When the app blocks one command, Codex skips only that command and goes on; when it tries to cancel the whole turn, the app tells it why the command was blocked so it goes on (11/9).
- The model field of This conversation shows the model name the agent reports. The effort Codex attaches to the model name is split off and shown separately, and the user also picks it as effort in the input box (11/9).
- Warnings and notices from Codex show as a faint line of their own, not inside the answer (12/28). When Codex warns on reopening a conversation that it resumes with another model, the line also names the answering model, but only when the selected model was applied. When the selected model could not be applied, the app says why and keeps the warning.
- When Codex or Gemini says nothing for 2 minutes while a conversation opens, the app ends it with an error and stops the process. A working turn has no such limit (12/26). When the app closes, it also stops a Codex or Gemini process that does not end by itself (12/26).
- Codex and Grok, like Claude, read a message sent during a turn at their next step without cutting off the running command (12/30). If the user stops before it is read, it stays under "Sends next". A message to Gemini, Antigravity or OpenCode, or one with a picture to Grok, waits under "Sends next" and is read when the turn ends. This is also what Gemini CLI does by default.
- The Plan permission, rewind, the search sub-agent and background commands work only with Claude (the menus of Codex and Gemini do not have them).
- The agent is called Codex everywhere; ChatGPT is the name of the account the user signs in with.
- **Adding and deleting agents** (12/14): the "Agents on this computer" table under Settings › Agents › Agent accounts (the server's table when the server is picked, 12/30) lists Claude, Codex and Antigravity (built in) and Gemini CLI (optional), which cannot be deleted, and the agents the user added, each with its install and connection state. "＋ Add agent" shows only the ACP CLIs the app knows (OpenCode's `opencode acp` and Grok's `grok agent stdio`, 12/30) that are installed on this computer, and "Add" adds one (12/17). There are no fields for a name, command or arguments. A row of the dialog has a logo, a name, a one-line description and "Add"; the command shows in the table after adding (12/30). An added agent shows like Codex and Gemini in the agent menu of new conversations and of handing over a task, room invites, debate seats, @mentions (@OpenCode) and room_ask. `/debate` also calls an agent that is not in the room by @name.
  - Install means the command was found; connection is the result of "Check connection", which actually runs ACP initialize and opens a session (connected, sign-in needed, could not connect). Adding checks once by itself, so "not found" no longer shows only when the agent is called.
  - The list lives only in this computer's app settings folder (acp-agents.json); on another device, add it there. An added agent's conversations start at Ask, with no wider limit. A conversation opened with an agent that was later deleted does not fall back to Claude; it says the agent is not in the list.
- An Antigravity conversation does not follow the user's allow rules for the terminal or auto mode; it asks the app for every tool (12/29). The app leaves the user's settings file as it is and keeps separate settings read only under the app. The user's deny and ask rules still hold.
  - If the repository has hooks, MCP servers or plugins that Antigravity runs on its own, the app asks before opening the conversation. It does not ask again while the allowed content is unchanged, and it does not open the conversation when refused. Only the user answers this card, and it has no "Always".
  - The app does not ask when Antigravity reads the description file of an app tool before calling it (12/29). This covers only the one folder where Antigravity writes the app tools' descriptions, and only reading.
  - When Antigravity ends without an answer after the app refused a request, the app tells it why and lets it go on. The same holds when only one of several requests was refused.
- OpenCode, Grok and Gemini CLI conversations do not follow the user's allow settings for the terminal (allow all, auto-approve) either; they ask the app for every tool (12/30). The app leaves the user's settings files as they are and passes settings used only for that launch. When it cannot confirm that those settings are on, it sends no instruction and reports an error.
  - Gemini CLI: the app adds rules at the admin level that ask before edits, commands, web reads and tools of other MCP servers, and opens it in the default mode. If this computer has Gemini policies set by an organization, the app's rules would not apply, so the conversation is not opened. A tool the user blocked in Gemini's settings becomes one that asks in the app (12/31).
  - OpenCode: the repository's OpenCode settings are turned off, and the app passes only the rules (AGENTS.md) and `.agents/skills`. If the repository has OpenCode settings, plugins or tools, the app asks before opening the conversation. OpenCode's sub-agents are not used. With OpenCode 2.x, "Always allow" answers saved in the terminal are not used, and opening or prompting other sessions and automations are blocked.
  - Grok: each tool of a sub-agent asks too. Grok reads the repository's rules, skills, hooks and MCP servers only in folders the user trusted in Grok. It does not show in the add dialog on Windows (the hook that makes it ask runs in a Mac or Linux shell).
  - Models of other companies, such as DeepSeek, are used by giving OpenCode that company's key. OpenCode keeps the key.
### Purpose
- Hand work to the agent that suits it, without being tied to one company's agent.
### Intent
- Whatever the agent, the safety rules and the path results take (permission cards, scope, edit review, app tools) stay the same. The app uses each agent's own CLI and sign-in.
### Done when
- The user actually uses Codex and Gemini conversations in their research.
- The user opens a Codex conversation with "Connect with ChatGPT" alone, without installing Node or npm.
- The user sees a Codex conversation's note edits arrive in the same edit review as Claude's.
### Out of scope
- Switching the agent of a started conversation. Each agent has its own session, so another agent opens in a new conversation.
### Stop when
- The user decides it is better to use Claude alone.
### Keep
- When an agent calls an app tool without asking, the app still judges it by the same rules.
- Codex research conversations whose isolation was not confirmed run in a read-only sandbox, and writing or network use asks for permission.
- Menus show only what that agent can do (Plan, rewind, the search sub-agent and background commands are Claude only).
- Only the user adds, deletes and checks agents to hand work to, in Settings (it starts a program on this computer). The agent entry (x-rw-agent) is refused.
- Adding takes only a name from the app's known list, and the server takes the command and arguments from that list. Neither the screen nor a request can put in an arbitrary command, and a command written in the list file (acp-agents.json) is not used.
- "Continue in Terminal" works only for Claude Code conversations. Another agent's session is not passed to `claude --resume`.
- The app does not receive keys or tokens for added agents. Sign-in happens in that CLI.
### Decisions
- **Codex and Gemini join agent conversations through the common protocol (ACP) (#338, user decision "both, through the common protocol (ACP)").** (2026-10-31)
- **Codex creates and edits notes in the installed app too.** (2026-11-08)
  - Source: #389
- **On a Mac too, "Connect with ChatGPT" alone is enough for Codex conversations.** (2026-11-08)
  - Source: #396
- **Fix the model field of Codex conversations showing Opus, and a single blocked command cancelling the turn.** (2026-11-09)
  - Source: #399
- **Let the user add and delete ACP agents, and offer Antigravity (`agy acp`) as a "Found on this computer" suggestion rather than a built-in (user decision "add and delete agents (ACP)", mockup "Agents to hand work to").** (2026-12-14)
  - Why: agy is a new CLI (1.5), its command may change and its sign-in file is not known. A built-in would make the app code follow it; a suggestion is added in one click. Letting the user fix a changed command was withdrawn on 12/17; it is fixed in the app's known list.
  - Revisit when: agy's ACP command and a way to check its sign-in settle enough to make it built in.
  - Source: user decision (12/14 "let's go with (b)": build adding and deleting ACP agents, with agy first)
- **Drop the name, command and arguments fields from the add dialog; the user clicks one of the ACP CLIs the app knows that is installed on this computer (the user: "why build a feature we don't need?", "fix it once and tell me").** (2026-12-17)
  - Why: the only path actually used was one click on "Found on this computer". The free-form fields were a feature nobody would use, and they only added the risk of the app running whatever command was typed. A new CLI is supported by adding one line to the app's known list.
  - Revisit when: the user wants an ACP CLI the app does not know.
  - Source: user decision (12/17)
- **Add OpenCode and Grok to the ACP CLIs the app knows.** (2026-12-30)
  - Why: OpenCode lets the user pick models of many companies (DeepSeek included), and Grok is xAI's CLI. When the user's settings allow everything, both run tools without asking the app, so the app passes settings that make them ask at launch.
  - Revisit when: a new version of either CLI changes how it is made to ask.
  - Source: user decision (12/30, approved in the feedback)
- **The agent list and connection state are those of the device that runs the conversation, and an agent missing there is never swapped for another.** (2026-12-30)
  - Why: adding wrote to this computer while the list was read from the server, so an added agent was neither in the list nor in the add dialog.
  - Revisit when: Settings can manage the agents of another device.
  - Source: user decision (12/30)
- **Antigravity is built in, and Gemini CLI is offered for new work only with a Gemini API key (replaces the "Found on this computer" suggestion of 12/14).** (2026-12-30)
  - Why: Google closed Gemini CLI sign-in for personal accounts, so a Google account needs Antigravity. A Gemini CLI without a key could be picked but not answer. Existing conversations, keys and history are kept, so it is left out of new work only.
  - Revisit when: Google opens account sign-in for Gemini CLI again, or someone with a company Google account wants Gemini CLI in new conversations.
  - Source: user decision (12/30)
