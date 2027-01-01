---
id: this-conversation
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 이 대화 패널, en: This conversation panel }
goal:
  ko: 사용자는 한 대화가 어디를 고치는지, 누구 권한으로 어느 계정에서 도는지, 컨텍스트를 얼마나 썼는지 한 곳에서 보고, 필요하면 압축하거나 중앙을 새로 시작한다.
  en: In one place the user sees where a conversation may make changes, with whose permissions and on which account it runs and how much context it has used, and compacts it or starts Central fresh when needed.
summary:
  ko: 에이전트 화면 오른쪽 사이드바 「이 대화」(ⓘ). 기본정보(맨 위가 에이전트가 고칠 수 있는 담당 영역) · 이 대화의 권한 · 사용 중인 파일 · 하위 에이전트 · 모델 · 컨텍스트 차례이고, PR · 작업 폴더 옆 작은 단추가 GitHub · Finder · 터미널로 엽니다. 중앙은 보관하지 않고, 모델 · 컨텍스트나 ⋯ 메뉴의 「새로 시작」으로 요약을 넘겨 새로 시작합니다.
  en: '"This conversation" (ⓘ) in the right sidebar of the agent screen: basics (starting with where the agent may make changes), its permissions, claimed files, subagents, then model and context. Small buttons next to the PR and the work folder open them on GitHub, in Finder or in Terminal. Central is not archived: it starts fresh from model and context or the ⋯ menu, carrying a summary over.'
code:
  - apps/web/src/AgentChatInfo.tsx
  - apps/web/src/AgentChatCi.tsx
  - apps/web/src/RelatedLinks.tsx
  - apps/web/src/ChatLinkKinds.tsx
  - apps/web/src/chatPrs.ts
  - apps/server/src/chatPrs.ts
  - apps/server/src/routes/chatPrs.ts
  - apps/web/src/ChatRecords.tsx
  - apps/web/src/ChatOrigin.tsx
  - apps/server/src/agentCi.ts
  - apps/web/src/AgentChatContext.tsx
  - apps/web/src/chatContext.ts
  - apps/web/src/styles/parts/context-bar.css
  - apps/server/src/agentContextUsage.ts
  - apps/web/src/PlaceMark.tsx
  - apps/web/src/ConsoleSpend.tsx
  - apps/server/src/routes/agentChatOutside.ts
  - apps/web/src/CentralFresh.tsx
  - apps/web/src/centralLong.ts
  - apps/server/src/centralFresh.ts
  - apps/server/src/agentCentralBase.ts
  - apps/web/src/agentTokens.ts
  - packages/core/src/turn-cost.ts
---
<!-- ko -->
- Codex 대화에서는 첫 압축 완료 알림부터 모델 · 컨텍스트에 횟수와 마지막 압축 시각을 표시합니다. 이전 버전에서 받지 못한 알림은 소급해서 세지 않습니다.
- 중요한 것부터 **기본정보**(담당 영역 · 종류 · 연 곳 · 상태 · 맡은 명세 · PR · CI · 받는 지침 · 컴퓨터 · 계정 · 시작과 마지막 · 작업 폴더 · 링크) · 이 대화의 권한(중앙과 토론은 확장 패널의 참가와 권한, 12/31) · 사용 중인 파일 · 하위 에이전트 · **모델 · 컨텍스트**(아래) 차례입니다(11/30). 대화가 오른쪽 사이드바에 있으면 머리줄의 [도구 단추](#/about/agents/changes-pane)로 이 패널을 엽니다(2027-01-01).
- **링크 패널**(12/28): 연구 프로젝트의 대화에서는 레일에 사슬 단추가 있습니다. 누르면 맡은 작업 · 고친 노트 · 건넨 작업물이 링크로 모입니다. 줄의 오른쪽 끝은 고치거나 건넨 때, 작업은 상태입니다. 누르면 그것이 가운데에 열리고 이 대화는 오른쪽 사이드바에 남습니다. 묶음마다 다섯 개까지 보입니다. 읽기만 한 노트와 개념노트는 고친 파일로 적히지 않아 보이지 않습니다. 지식 · 중앙 · 토론 대화에는 이 패널이 없습니다.
  - 머리줄 오른쪽의 단추로 종류를 고릅니다(2027-01-01). 연구 프로젝트의 대화는 「작업」과 「노트와 작업물」, 앱을 고치는 대화는 「피드백」과 「PR」입니다. 머리줄에는 고른 종류와 그 수가 보입니다. 고르기 전에는 든 것이 있는 첫 종류가 열립니다.
  - **PR**(2027-01-01): 앱을 고치는 대화가 낸 PR(「만듦」)이 먼저, 글에 번호로 나온 PR(「언급」)이 다음입니다. PR 하나가 카드 하나이고, 번호 · 상태(열림 · 합침 · 닫힘) · 제목 전문이 보입니다. 번호를 누르면 GitHub에서 열립니다. PR이 맡은 명세는 「ㄴ 명세 139 · PR 1」로 붙고, 누르면 앱 문서에서 열립니다. 제목을 읽지 못한 PR은 번호만 보입니다.
  - 앱을 고치는 대화의 링크 패널에는 **관련 피드백**이 모입니다(12/29). 이 대화가 맡은 피드백에는 「맡음」, 이 대화가 PR로 고쳤거나 일을 맡아 만드는 피드백에는 「만듦」이 붙습니다. 줄의 오른쪽 끝은 피드백의 상태입니다. 누르면 피드백 화면에서 그 항목이 열립니다. 피드백 쪽에서는 보고서의 「관련 대화」가 이 대화를 엽니다([처리와 반영](#/about/feedback/handling-and-shipping)).
- **기록 패널**(12/28): 연구 프로젝트와 지식의 대화에서는 레일에 말풍선 단추가 있습니다. 이 대화의 기록을 [노트와 같은 카드](#/about/common/record-cards)로 보입니다.
  - 위부터 **남긴 기록**(이 대화의 에이전트가 쓴 것. 내 차례가 먼저, 다섯 개까지 보이고 나머지는 「n개 더 보기」), **맡은 기록**(기록의 질문 · 지시에서 시작한 대화면 그 기록), 접힌 「완료한 기록」입니다.
  - 카드를 누르면 댓글과 입력란이 펼쳐집니다. 여기서 쓴 댓글은 이 대화로 오고, 답은 그 기록에도 달립니다. 노트 이름을 누르면 노트가 가운데에 열리고 이 대화는 오른쪽 사이드바에 남습니다.
  - 단추의 주황 수는 이 대화의 기록 가운데 내 차례인 것입니다.
  - 어느 대화가 썼는지 적히지 않은 예전 기록은 남긴 기록에 보이지 않습니다.
- **기록에서 온 말**(12/28): 기록 카드에서 쓴 말은 대화에서 말풍선 위에 「기록에서 · 시각」이 붙습니다. 대화 입력란에 바로 쓴 말의 답은 기록에 달리지 않습니다.
- **종류**(12/28): 무슨 대화인지입니다. 피드백 처리 · 피드백 검수 · 독립 검산 · 증명 검토 · 뜻 점검 · 프로젝트의 주 대화 · 프로젝트 대화 · 지식 대화 · 앱 수정 대화 · 중앙 · 토론 가운데 하나입니다.
- **연 곳**(12/28): 이 대화를 처음 연 곳 하나입니다. 기호와 이름을 보이고, 종류와 때는 마우스를 올리면 보입니다. 누르면 그곳이 열립니다.
  - 피드백에서 시작했으면 그 피드백의 글입니다. 중앙이 맡긴 피드백 대화도 피드백만 보입니다. 기록의 질문 · 지시에서 시작했으면 그 기록의 글입니다.
  - 중앙이 열었으면 「중앙 대화」, 프로젝트의 주 대화가 열었으면 그 대화의 제목입니다.
  - 앱이 저절로 열었으면 「맡긴 명세」의 그 명세나 「에이전트 제안」입니다. 갈 곳이 없으면 「앱이 엶」입니다. 앱 문서가 저절로 연 확인 대화(승인 전 견줌 · 완료 확인)는 확인하는 그 명세이고, 사용자가 「다시 확인」처럼 눌러서 연 것은 「직접 엶」입니다.
  - 사용자가 화면에서 열었으면 「직접 엶」이고 링크가 없습니다.
  - 연 쪽은 12/28부터 저장합니다. 그 전의 대화는 피드백 · 기록 · 중앙 · 주 대화처럼 이미 적혀 있던 것만 보이고, 모르면 줄이 없습니다. 중앙과 토론, 다른 컴퓨터에서 이어 온 대화에도 모르면 없습니다.
- **링크 복사**(12/28): 기본정보 맨 아래 「링크」 줄의 복사 단추와 대화 머리줄 ⋯ 메뉴의 「링크 복사」가 이 대화의 링크를 복사합니다. [대화 입력란](#/about/agents/chat-input)에 붙이면 대화 제목이 이름인 링크가 되고, 글만 받는 곳에는 주소가 들어갑니다. 그 주소는 이 앱에 연결된 브라우저에서만 열립니다. 다른 컴퓨터의 대화는 ⋯ 메뉴가 없어 기본정보에서 복사합니다.
- **담당 영역**(12/1): 에이전트가 고칠 수 있는 곳입니다. 연구 프로젝트면 왼쪽 레일과 같은 머리글자 정사각형(같은 색)과 프로젝트 이름(누르면 그 프로젝트 개요), 함께 고르게 한 프로젝트가 있으면 그것도 나란히, 주제 · 노트 범위면 그 이름이 붙습니다. 지식 라이브러리면 레일의 지식 아이콘과 「지식 라이브러리」, 앱 고치기면 「이 앱의 저장소」(다른 앱이면 그 앱 이름)입니다. 아래 옅은 줄이 읽기만 하는 곳입니다: 「다른 프로젝트와 개념노트는 읽기만」, 지식 라이브러리는 「개념노트를 고칩니다 · 연구 프로젝트는 읽기만」, 주제 · 노트 범위는 「노트는 이 범위만, 코드는 이 프로젝트 안에서 · 다른 프로젝트와 개념노트는 읽기만」, 앱 고치기는 「작업 폴더에서만 고칩니다 · 연구 프로젝트는 읽기만」. 서버가 막는 범위(고칠 수 있는 프로젝트 = 이 대화의 프로젝트와 함께 고른 프로젝트, 주제 · 노트면 그 폴더)와 같은 말입니다. 중앙 · 토론은 참가와 권한 패널이 따로 있어 이 줄이 없습니다. 프로젝트 이름과 범위는 여기에만 적고 종류 줄에는 적지 않습니다. 넓은 에이전트 화면의 대화 머리줄에도 제목 앞에 대화 줄과 같은 표지가 있습니다(12/8. 좁은 패널은 패널 머리줄 앞의 표시로 봅니다).
- **값 옆 바깥 단추**(11/30 안 A): PR 번호를 누르거나 그 옆 상자 밖 화살표(「GitHub에서 열기」)를 누르면 브라우저에서 PR이 열립니다. 작업 폴더 옆에는 열린 폴더(「Finder에서 보기」, 그 폴더를 Finder에서 고른 채로)와 `>_`(「터미널에서 이어 하기」)가 있습니다. 터미널에서 이어 하기는 맥 터미널 앱을 새 창으로 열어 그 폴더로 가서, 그 대화의 Claude Code 세션을 `claude --resume <세션>`으로 잇습니다(더한 Claude 계정의 대화면 그 계정 폴더로). 값이 있는 단추만 보입니다.
  - Finder · 터미널 단추는 이 컴퓨터에서 연 화면, 이 컴퓨터의 대화에만 있습니다(폰 · 다른 기기의 화면, 다른 컴퓨터의 대화에는 없음). 터미널은 맥에서만, Claude 대화만, 첫 차례가 끝나 세션이 생긴 뒤에, 대화가 일하는 중이 아닐 때 됩니다. 안 되면 까닭이 알림으로 뜹니다.
- **CI**(12/23 피드백): PR을 올린 대화의 PR 아래 한 줄입니다. 「도는 중 · 4분」(마지막으로 올린 때부터) · 「통과」 · 「실패」와 떨어진 검사 이름(셋까지, 누르면 GitHub의 그 기록)입니다. 에이전트의 차례가 끝나도 바뀝니다. 앱은 CI가 도는 동안 1분마다 GitHub에 묻고, 끝난 CI는 PR이 열려 있는 동안 10분마다 다시 묻습니다. 그래서 GitHub에서 다시 돌린 검사와 늦게 걸린 검사도 줄에 들어옵니다. PR을 합치거나 닫으면 줄이 사라집니다. 올린 뒤 30분이 지나도 걸린 검사가 하나도 없으면 줄을 거두고 더 묻지 않습니다.
- **모델 · 컨텍스트**(12/2 사용자 결정, Claude Code · Claude 데스크톱의 컨텍스트 절처럼): 모델 아래에 「47% 사용 · 86k / 183k」(쓴 양 / 압축 창), 컨텍스트 막대, 「자동 압축까지 64k 남음」과 「지금 압축」(중앙이면 「새로 시작」도), 「압축 2번 · 마지막 32분 전 (150k → 29k)」, 「자동 압축 기준 15% · 150k 중앙 기본」과 「설정 ›」, 그 아래 항목별 목록이 있고, 맨 아래 사용 토큰과 API 가격 · 일한 시간입니다.
  - **쓴 양 / 압축 창**: 압축 창은 자동 압축이 시작되는 양(설정 › 에이전트 › 권한과 자동화 범위 › 앱이 정하는 값의 %)에 Claude Code가 남겨 두는 버퍼(약 3.3만)를 더한 창입니다. 차례 끝 줄 「컨텍스트 86k / 183k」도 같은 분모입니다. 전에는 쓴 양 / 요약하는 선이었습니다(11/23).
  - **컨텍스트 막대**: 압축해도 남는 몫(시스템 프롬프트 · 시스템 도구 · MCP 도구 · Skills · MCP 서버 지침 · 커스텀 에이전트 · 메모리 파일)과 메시지를 항목마다 다른 색 칸으로, 여유 공간은 빈칸, 맨 끝 자동 압축 버퍼는 빗금입니다. 버퍼에 닿으면 앞 내용을 압축합니다. 색은 상태가 아니라 항목을 가릅니다(디자인 기준 「색은 상태에만」의 예외, 12/2 사용자 결정).
  - **지금 압축**: 입력란에 `/compact`를 보내는 것과 같습니다. 차례가 도는 중이면 흐립니다. Claude 대화에만 있습니다. 입력란의 `/compact` · `/context`는 어느 Claude 대화에서든(중앙 포함, 12/2) 앱이 아무것도 앞에 붙이지 않고 그대로 넘겨 Claude Code가 압축하고, 압축은 「압축 n번」에 셉니다. 일하는 중에 보내면 그 차례에 섞지 않고 「다음에 보냄」으로 기다렸다가 차례가 끝난 뒤 홀로 한 차례로 갑니다. 중앙이 아직 한 번도 돌지 않았으면 압축할 것이 없다고 알립니다. 명령에 붙인 그림은 보내지 않습니다. Codex · Gemini 대화에서 보내면 에이전트에게 가지 않고 입력란에 「Claude 대화에서만 됩니다」가 뜹니다(`/` 메뉴에는 그대로 보입니다).
  - **압축 횟수**(12/28 피드백): 대화 전체에서 셉니다. 대화가 400줄을 넘어 앞줄이 잘려도 줄지 않습니다. 「길어졌어요」 띠와 「새로 시작」의 요약 초안도 같은 수를 씁니다. 앞줄을 저장하기 전(12/26 전)에 지워진 줄의 압축은 셀 수 없고, 그런 대화에서는 줄에 마우스를 올리면 그렇게 알립니다.
  - **자동 압축 기준**은 보기만 합니다. 바꾸는 곳은 「설정 ›」(권한과 자동화 범위) 한 곳이고, 대화마다 바꾸지 않습니다.
  - **항목별**: 메시지 · 시스템 프롬프트 · 시스템 도구 · MCP 도구 · Skills · MCP 서버 지침 · 커스텀 에이전트 · 메모리 파일 · 자동 압축 버퍼 · 여유 공간의 토큰과 압축 창 대비 %입니다. 0인 줄은 숨깁니다(앱의 대화는 CLAUDE.md를 읽지 않아 메모리 파일은 대개 0). 그 아래 옅은 줄은 창 밖에 두고 필요할 때 불러오는 도구(「MCP 도구 · 필요할 때 불러옴 · 창 밖」)입니다. MCP 도구(서버별 도구 수 · 토큰) · Skills · 커스텀 에이전트 · 메모리 파일(파일 이름만)은 꺾쇠로 펼칩니다. 맨 아래 「Claude Code가 어림한 값 · 이번 차례 끝 17:48 기준」.
  - 항목별 몫은 Claude 대화의 차례가 끝날 때 앱이 Claude Code에 한 번 물어(`getContextUsage`, 어림값이라 토큰 세기 API를 부르지 않음) 그 차례 끝 기록에 남깁니다. 대화에는 마지막 것만 남습니다. 사용자가 `/context`를 보내면 오는 값도 받아 둡니다. 묻기가 안 되면(옛 Claude Code, 오류, 5초 넘음) 쓴 양 / 압축 창과 막대 하나만 보이고 차례는 그대로 끝납니다. 이 기능 전에 끝난 차례의 항목별 몫은 없습니다.
  - **Codex · Gemini 대화**는 에이전트가 알려 주는 쓴 양 / 창과 무채색 막대 하나만 보입니다. 항목별 몫 · 압축 기준 · 「지금 압축」은 없습니다(그 에이전트에서 압축 명령이 되는지 확인하지 않았습니다).
- **중앙 새로 시작**(11/30): 중앙에만 막대 아래 「새로 시작」이 있고, 대화 머리줄 ⋯ 메뉴에도 「보관함에 넣기」 자리에 「새로 시작」이 있습니다(12/1. 둘은 같은 창을 엽니다). 누르면 넘길 요약 창이 열리고, 앱이 가진 자료로 모은 초안(하위 대화의 상태 · PR · 보고, 의도 장부의 최근 결정, 사용자가 답할 것, 하던 일과 중앙의 마지막 글)을 고칠 수 있습니다. 「새로 시작」을 누르면 그 요약이 새 중앙 대화의 첫 말이 되고(같은 모델. 계정은 옛 중앙에서 직접 골랐을 때만 잇고 아니면 중앙의 계정을 따름(12/1), 안내와 메모를 다시 붙임), 하위 대화와 자리를 기다리는 앱 고치기는 새 중앙 아래로 옮겨 작업 현황이 그대로 이어집니다. 옛 중앙은 지우지 않고 보관함에 넣어, 에이전트 목록의 보관함 「중앙」 묶음에서 다시 엽니다. 옛 중앙은 읽기만 합니다: 입력란 대신 「옛 중앙 대화」 줄과 「지금 중앙으로」가 있고, 보관함에서 꺼내지 않으며(지우기는 그 대화의 ⋯에서), 앱도 거기에 보내지 않습니다. 중앙이 일하는 중이거나 답을 기다리면 단추가 흐립니다. 고친 요약이 있는데 창을 닫으면 버릴지 묻습니다.
- **중앙은 보관하지 않음**(12/1 사용자 결정): 중앙 대화에는 보관(⋯ 메뉴, 해결 체크, 여러 개 고르기)이 없고, 대화창 정리 · 컨텍스트 관리는 「새로 시작」 하나로 합니다. 앱도 중앙의 보관을 거절하고 「새로 시작」을 쓰라고 알립니다. 전에는 중앙을 보관하면 그 중앙에 딸린 하위 대화가 새 중앙으로 옮겨지지 않아, 끝나거나 기다려도 새 중앙이 깨지 않았습니다. 12/1 전에 보관한 옛 중앙에 남은 하위 대화 · 기다리는 앱 고치기는 앱을 켤 때나 중앙을 새로 열 때 지금 중앙으로 옮깁니다(새로 시작과 같은 옮기기). 7일 지난 대화의 저절로 보관에는 전부터 중앙이 빠져 있습니다.
- **길어졌어요 띠**(11/30): 중앙 · 주 대화가 앞 내용을 2번 이상 압축하면 입력란 위에(12/15 사용자 「둘이 동일하게」: 「하루가 넘으면」 조건은 뺌) 무채색 점과 「이 대화가 길어졌어요 · 압축 n번」, 「컨텍스트 보기 ›」(오른쪽 사이드바 「이 대화」를 열고 모델 · 컨텍스트로 내려감), ×가 있습니다. ×로 닫으면 그 대화에서는 다시 보이지 않습니다(이 브라우저가 기억).
- **콘솔 계정의 대화**(11/30): 기본정보의 계정 옆에 「API 사용량 청구」, 그 아래 **콘솔 지출** 줄에 설정 › 에이전트 › 계정과 같은 「이번 달 추정 $12.40 / $500」 막대와 「콘솔에서 보기」가 있습니다. 모델 · 컨텍스트의 비용은 「API 가격 약 $…」 대신 「API로 청구됨 · 약 $…」입니다. 비용은 차례마다 늘어난 만큼만 더합니다: 차례 끝의 비용은 에이전트를 연 뒤의 누적값이라, 예전에는 그대로 더해 몇 배로 부풀었습니다. 앱이나 컴퓨터가 갑자기 꺼졌다 켜지면 Claude Code의 누적값이 옛 값으로 돌아가는데, 이미 센 몫은 다시 더하지 않고 쓴 것이 없는 차례는 0입니다(12/22). 끊겨서 결과를 받지 못한 차례의 비용은 알 수 없어 합에 없습니다.
### 목적
- 한 대화의 범위 · 권한 · 계정 · 컨텍스트를 대화를 거슬러 읽지 않고 한 곳에서 압니다.
### 의도
- 담당 영역과 컨텍스트는 서버와 Claude Code가 아는 것만 그 말로 보이고, 모르는 것은 지어내지 않습니다. 중앙의 정리는 보관이 아니라 「새로 시작」 하나로 합니다.
### 종결 조건
- 사용자는 「이 대화」 패널을 실제 연구 대화에서 쓴다.
- 사용자는 담당 영역을 보고 그 대화가 어느 프로젝트를 고치는지 안다.
- 사용자는 컨텍스트를 보고 압축하거나 중앙을 새로 시작한다.
### 범위 밖
- 자동 압축 기준을 대화마다 바꾸는 것. 바꾸는 곳은 설정 한 곳입니다.
- Codex · Gemini 대화의 항목별 몫 · 압축 기준 · 「지금 압축」(그 에이전트에서 압축 명령이 되는지 확인하지 않음).
### 중단 조건
- 컨텍스트 항목별 몫을 묻는 것이 차례를 눈에 띄게 늦추면 그 묻기를 멈출지 사용자에게 묻습니다.
### 지킬 것
- 담당 영역은 서버의 범위 판정(`agentPolicy.ts`의 `changeable` · `inScope`)과 같은 말로만 적고, 서버가 모르는 곳을 지어내지 않습니다. 표시는 레일의 것(머리글자 정사각형 · 지식 아이콘)만 쓰고 새 기호를 만들지 않습니다.
- 상자 밖 화살표는 앱을 떠날 때만 씁니다(디자인 기준 4절 「앱 밖으로」). Finder · 터미널을 띄우는 요청은 이 컴퓨터의 화면에서 온 것만 받고, 예제 · 시험에서는 띄우지 않습니다.
- 터미널에 칠 명령은 셸 따옴표로 감싸고, 글을 AppleScript에 끼워 넣지 않고 인자로 넘깁니다.
- 중앙은 보관하지 않고 정리는 「새로 시작」 하나로 합니다. 새로 시작은 옛 중앙을 지우지 않고 보관하며(읽기만), 하위 대화를 새 중앙으로 옮겨 작업 현황을 끊지 않습니다.
- 컨텍스트 막대의 색은 항목을 가를 때만 쓰고(`tokens.css`의 `--ctx-*`), 상태 색(진행 파랑 · 내 차례 주황 · 해결 청록 · 연결 초록 · 주의 노랑)과 같은 값을 쓰지 않으며, 점 · 알약 모양으로 쓰지 않습니다. 항목별 몫이 없는 대화의 막대는 무채색입니다.
- 차례 끝 항목별 몫을 묻다 실패해도 차례를 실패로 만들지 않습니다. 화면은 모르는 것(Codex · Gemini의 항목, 압축 기준)을 지어내지 않습니다.
### 결정
- **콘솔 계정(API 키 1단계, 사용자 선택 (라) 「콘솔 계정 로그인」)의 대화는 이번 달 추정 / 적은 월 한도 막대를 보이고, 80%를 넘으면 계정 단추에 주황 점, 비용은 「API로 청구됨」으로 적는다.** (2026-11-30)
  - 출처: #876
- **중앙 대화를 새로 시작한다: 모델 · 컨텍스트에 요약 횟수와 「새로 시작」, 넘길 요약은 앱이 가진 자료로 모은 초안을 사용자가 고침, 옛 중앙은 보관, 길어지면 입력란 위 띠.** (2026-11-30)
  - 까닭: 피드백 10:38.
  - 출처: #866
- **「이 대화」 기본정보 맨 위에 담당 영역(레일과 같은 표시 + 이름, 아래에 읽기만 하는 곳)을 두고, 에이전트 머리줄 앞에 같은 표시를 둔다.** (2026-12-01)
  - 까닭: 어느 프로젝트에서 연 대화인지 알기 어려웠습니다(피드백 22:04).
  - 출처: #938
- **중앙 대화에서 「보관」을 빼고 「새로 시작」(요약을 넘기고 하위 대화를 새 중앙으로 옮김) 하나만 둔다.** (2026-12-01)
  - 까닭: 중앙을 보관하면 하위 대화가 새 중앙으로 옮겨지지 않아 새 중앙이 깨지 않았습니다.
  - 출처: #942
- **모델 · 컨텍스트를 Claude Code의 컨텍스트 절처럼(시안 J 안 a) 쓴 양 / 압축 창, 항목별 막대와 목록, 지금 압축, 압축 기록으로 두고, 자동 압축 기준은 보기만 한다. 항목은 색으로 가르고(「색은 상태에만」의 예외), 말은 「요약」 대신 「압축」, Codex · Gemini는 아는 것(쓴 양 / 창)만 보인다.** (2026-12-02)
  - 출처: #984
- **넓은 에이전트 화면의 대화 머리줄 제목 앞에 대화 줄과 같은 대상 표지를 두고, 좁은 폭의 작업 현황 팝오버는 지금대로 둔다.** (2026-12-08)
  - 까닭: 오른쪽 패널에는 표시가 있었는데 넓은 화면 머리줄에만 없었습니다.
  - 출처: 사용자 결정, #938 · #916
- **기본정보의 PR 아래에 CI 한 줄을 두고, 에이전트가 기다리는지가 아니라 CI가 도는지를 보인다. 작업 현황에는 이 줄을 더하지 않는다.** (2026-12-23)
  - 까닭: 대화가 CI를 기다리는지 멈췄는지 알 수 없었습니다. CI는 에이전트가 기다리기를 멈춰도 돕니다. 작업 현황은 따로 다시 짜는 중입니다.
  - 다시 볼 때: 다시 짠 작업 현황이 들어온 뒤에도 사용자가 CI가 도는지 되물을 때.
  - 출처: 12/23 피드백의 사용자 진행
- **대화의 레일에 링크(사슬)와 기록(말풍선) 단추를 둔다. 링크에는 맡은 작업 · 고친 노트 · 건넨 작업물, 기록에는 남긴 기록과 맡은 기록을 모은다. 링크는 머리줄 단추로 종류를 나누고, 앱을 고치는 대화의 PR은 제목이 있는 카드로 모은다. 답의 글에는 PR 제목을 붙이지 않고 번호에 마우스를 올리면 보인다(2027-01-01).** (2026-12-28)
  - 까닭: 대화에서 고친 노트를 찾아 열 길이 없었고, 대화 맨 위의 「맡은 기록」 상자는 무엇인지 알기 어려웠다. 같은 날 「이 대화」 머리줄에 두었던 사슬을 노트처럼 레일로 옮겼다. 기록을 링크나 기본정보 안에 두는 안은 기록이 쌓이면 다른 것이 밀려 고르지 않았다. PR은 번호만으로 무엇인지 알 수 없었고, 답의 번호 뒤나 아래에 제목을 다는 안은 글이 지저분해져 고르지 않았다.
  - 다시 볼 때: 읽기만 한 노트도 찾고 싶어 하면(새 기록이 필요하다). 레일의 단추가 많아 고르기 어려우면. 답을 읽다 PR 제목을 보려고 링크 패널을 자주 열면
  - 출처: 사용자 결정(시안 카드), 2027-01-01 피드백의 사용자 진행(시안 안 F)
- **대화 링크 복사는 기본정보의 「링크」 줄과 머리줄 ⋯ 메뉴에 두고, 머리줄에 늘 보이는 단추는 더하지 않는다.** (2026-12-28)
  - 까닭: 한 번에 복사하는 단추가 기본정보에 있고, 좁은 패널의 머리줄에는 단추가 이미 여럿이다. 머리줄의 복사 단추는 대화 내용을 복사하는 것으로 읽힐 수 있다.
  - 다시 볼 때: 사용자가 머리줄에서 링크를 자주 복사해 메뉴를 여는 것이 번거롭다고 할 때.
  - 출처: 12/28 피드백의 사용자 진행(시안 안 A)
- **「종류」는 무슨 대화인지만 적고, 어디서 왔는지는 「연 곳」 줄에 기호와 이름으로 하나만 보인다.** (2026-12-28)
  - 까닭: 한 줄에 섞으면 종류와 출처가 구분되지 않았습니다. 글로 종류와 때를 적는 안(A)과 두 줄 안(B)은 고르지 않았습니다.
  - 다시 볼 때: 중앙이 맡긴 피드백 대화에서 중앙으로 가는 길을 자주 찾을 때. 전에 있던 「중앙의 하위 대화 ›」는 피드백 대화에서 빠졌습니다.
  - 출처: 12/28 피드백의 사용자 결정(시안 카드 안 C)

<!-- en -->
- For Codex, Model and context shows the count and time of the last compaction starting with the first completion received. Events missed by older versions are not backfilled.
- From the most important: **Basics** (works in · kind · opened from · state · its spec · PR · CI · guidance it receives · computer · account · started and last · work folder · link) · permissions of this conversation (Central and debates have members and permissions in the extension panel, 12/31) · claimed files · subagents · **Model · context** (below) (11/30). When the conversation is in the right sidebar, the [tools button](#/about/agents/changes-pane) in its header opens this panel (2027-01-01).
- **Links panel** (12/28): in a conversation of a research project the rail has a chain button. It gathers, as links, the tasks this conversation works on, the notes it changed and the outputs it handed over. The right end of a row is when it was changed or handed over, or the state of a task. Clicking one opens it in the center and keeps this conversation in the right sidebar. Each group shows up to five. Notes it only read and concept notes are not recorded as changed files, so they do not show. Knowledge, Central and debate conversations do not have this panel.
  - Buttons at the right of the panel header pick a kind (2027-01-01): "Tasks" and "Notes and outputs" in a research project's conversation, "Feedback" and "PR" in an app-fixing one. The header shows the chosen kind and its count. Before the user picks, the first kind that has something is open.
  - **PR** (2027-01-01): pull requests this app-fixing conversation opened ("Opened") come first, then those named by number in its text ("Mentioned"). Each is one card with the number, the state (open, merged, closed) and the full title. The number opens it on GitHub. The spec it belongs to is attached as "Spec 139 · PR 1" and opens in App docs. A pull request whose title could not be read shows only its number.
  - In an app-fixing conversation the links panel gathers **Related feedback** (12/29). Feedback this conversation handles is marked “Handles”; feedback it fixed with a pull request, or was given the work for, is marked “Built”. The right end of a row is the state of the feedback. Clicking one opens that item on the feedback screen. From the other side, “Related conversations” in the report opens this conversation ([Handling and shipping](#/about/feedback/handling-and-shipping)).
- **Records panel** (12/28): in conversations of a research project and of knowledge the rail has a speech bubble button. It shows the records of this conversation on [the same cards as in a note](#/about/common/record-cards).
  - From the top: **Records it wrote** (by the agent of this conversation; your turn first, up to five and then "Show n more"), **Record it handles** (the record, when the conversation started from a record's question or instruction) and the folded "Done records".
  - Clicking a card opens its comments and an input. A comment written here comes to this conversation, and the answer is added to that record too. Clicking the note name opens the note in the center and keeps this conversation in the right sidebar.
  - The orange number on the button counts the records of this conversation that are the user's turn.
  - Older records that do not say which conversation wrote them do not show under Records it wrote.
- **Messages from a record** (12/28): a message written on a record card has "From a record · time" above its bubble in the conversation. The answer to a message typed straight into the conversation is not added to the record.
- **Kind** (12/28): what conversation this is: feedback handling, feedback screening, independent check, proof review, meaning check, main conversation of the project, project conversation, knowledge conversation, app-fixing conversation, Central or debate.
- **Opened from** (12/28): the one place this conversation was first opened from. It shows a symbol and a name; the kind and time are in the tooltip. Clicking opens that place.
  - Started from feedback: the text of that feedback. A feedback conversation that Central handed out also shows only the feedback. Started from a record's question or instruction: the text of that record.
  - Opened by Central: "Central conversation". Opened by a project's main conversation: the title of that conversation.
  - Opened by the app on its own: the spec that was handed over, or "Agent proposals". With nowhere to go it says "Opened by the app". A check that App docs opened by itself (before approval, completion) shows the spec it checks. One the user opened with a button, such as "Check again", says "Opened by you".
  - Opened by the user on the screen: "Opened by you", without a link.
  - Who opened it is stored since 12/28. An earlier conversation shows only what was already recorded (feedback, record, Central, main conversation), and has no line when it is not known. The same holds for Central, debates and conversations continued from another computer.
- **Copy link** (12/28): the copy button in the "Link" row at the end of the basics, and "Copy link" in the ⋯ menu of the conversation header, copy the link of this conversation. Pasted into the [conversation input](#/about/agents/chat-input) it becomes a link named by the conversation title; a place that takes only text gets the address. That address opens only in a browser connected to this app. Another computer's conversation has no ⋯ menu, so copy it from the basics.
- **Works in** (12/1): where the agent may make changes. For a research project it is the same initials square as on the left rail (same color) and the project name (click to open its overview), any projects chosen to change along with it beside it, and the topic or note name for a topic or note scope. For the knowledge library it is the rail's Knowledge icon and "Knowledge library"; for an app fix, "This app's repository" (or the other app's name). The faint line below says what is read-only: "Other projects and concept notes are read-only", for the library "Edits concept notes · research projects are read-only", for a topic or note scope "Notes only in this scope, code inside this project · other projects and concept notes are read-only", for an app fix "Edits only in its work folder · research projects are read-only". It says the same as the scope the server enforces (the changeable projects are this conversation's project and the ones chosen with it; a topic or note scope is that folder). Central and debates have their own members-and-permissions panel and no such row. The project name and scope are shown only here, not in the Kind row. In the wide agent screen the conversation header also shows the same mark as the conversation row before the title (12/8; a narrow panel shows it before the panel header).
- **Outside buttons next to values** (11/30 option A): the PR number, or the arrow-out-of-a-box next to it ("Open on GitHub"), opens the PR in the browser. Next to the work folder are an open folder ("Show in Finder", selecting that folder in Finder) and `>_` ("Continue in Terminal"). Continue in Terminal opens a new window of the Mac Terminal app in that folder and resumes the conversation's Claude Code session with `claude --resume <session>` (for a conversation on an added Claude account, with that account's folder). Only buttons whose value exists are shown.
  - The Finder and Terminal buttons appear only in a window opened on this computer, for a conversation on this computer (not on a phone or another device, not for another computer's conversation). Terminal works only on a Mac, only for Claude conversations, once the first turn has made a session, and not while the conversation is working. If it cannot, a notice says why.
- **CI** (12/23 feedback): one line under the PR of a conversation that opened one: "Running · 4 min" (since the last push), "Passed", or "Failed" with the names of the failed checks (up to three; click one to open its log on GitHub). It keeps changing after the agent's turn ends. The app asks GitHub once a minute while CI runs, and asks again about finished CI every 10 minutes while the PR is open. So a check that was run again on GitHub, or one that started late, also reaches the line. The line goes away when the PR is merged or closed. If no check at all has started 30 minutes after the push, the app removes the line and stops asking.
- **Model · context** (12/2 user decision, like the context section of Claude Code and Claude desktop): under the model, "47% used · 86k / 183k" (used / compaction window), the context bar, "64k left before auto-compact" with "Compact now" (and "Start fresh" for Central), "Compacted 2 times · last 32 min ago (150k → 29k)", "Auto-compact at 15% · 150k Central default" with "Settings ›", then the list by category, and at the bottom tokens with the API price and time worked.
  - **Used / compaction window**: the compaction window is where auto-compact starts (the percent in Settings › Agents › Permissions and automation › Values the app sets) plus the buffer Claude Code keeps (about 33k). The turn-end line "Context 86k / 183k" uses the same denominator. Before, it was used / the summarizing line (11/23).
  - **Context bar**: what stays after compaction (system prompt · system tools · MCP tools · Skills · MCP server instructions · custom agents · memory files) and messages, each category in its own color, free space empty, and the autocompact buffer hatched at the end. Reaching the buffer compacts earlier turns. The colors tell categories apart, not states (an exception to the design rule "color only for state", 12/2 user decision).
  - **Compact now** sends `/compact`, the same as typing it. It is dimmed while a turn runs. Only Claude conversations have it. `/compact` and `/context` typed in the input go through unchanged in every Claude conversation, Central included (12/2): the app adds nothing in front, Claude Code compacts, and the compaction counts in "Compacted n times". Sent while a turn runs, they are not mixed into that turn but wait under "Sends next" and run as a turn of their own after it. If Central has never run yet, it says there is nothing to compact. Images attached to a command are not sent. Sent in a Codex or Gemini conversation, they do not reach the agent and the input shows "work only in Claude conversations" (the `/` menu still lists them).
  - **Times compacted** (12/28 feedback) counts the whole conversation. It does not drop when earlier lines are cut past 400. The "got long" band and the Start fresh draft use the same number. Compactions in lines removed before the app saved them (before 12/26) cannot be counted, and in such a conversation the line's tooltip says so.
  - **Auto-compact at** is shown only. It is changed in one place, "Settings ›" (Permissions and automation), not per conversation.
  - **By category**: tokens and the share of the compaction window for messages · system prompt · system tools · MCP tools · Skills · MCP server instructions · custom agents · memory files · autocompact buffer · free space. Rows at 0 are hidden (app conversations do not read CLAUDE.md, so memory files are usually 0). The faint rows below are tools kept outside the window and loaded when needed ("MCP tools · loaded when needed · outside"). MCP tools (tools and tokens per server), Skills, custom agents and memory files (file names only) open with a caret. At the bottom: "Estimated by Claude Code · as of the end of the turn at 17:48".
  - When a Claude turn ends the app asks Claude Code once (`getContextUsage`, an estimate that does not call the token-counting API) and keeps the answer on that turn-end record; a conversation keeps only the last one. The structured value that comes with a `/context` the user sends is kept too. If asking fails (an older Claude Code, an error, over 5 seconds), only used / compaction window and a single bar show, and the turn ends as usual. Turns that ended before this feature have no breakdown.
  - **Codex and Gemini conversations** show only the used / window the agent reports and one neutral bar. No breakdown, threshold or Compact now (whether their compact command works was not checked).
- **Start central fresh** (11/30): only Central has "Start fresh" under the bar, and the ⋯ menu in the conversation header has "Start fresh" where "Archive" was (12/1; both open the same dialog). It opens a dialog with a draft of what to carry over, gathered from data the app already has (sub-conversations' state, PR and report, the latest intent-ledger decisions, what waits for the user, work in progress and Central's last message), which the user can edit. "Start fresh" makes that summary the first message of a new central conversation (same model; the account carries over only if it was picked in the old Central, otherwise Central's account applies (12/1); with the brief and memo attached again) and moves the sub-conversations and app fixes waiting for room under it, so Work status carries on. The old Central is archived, not deleted, and reopens from the "Central" group in the agent list's archive. It is read-only: instead of the input box it shows an "Earlier central conversation" line and "Go to Central"; it is not restored from the archive (delete it from its ⋯ menu), and the app does not send to it. The button is dimmed while Central is working or waiting for an answer. Closing the dialog after editing asks whether to discard the edits.
- **Central is not archived** (12/1 user decision): the central conversation has no Archive (⋯ menu, resolve check, picking several); tidying the window and managing context is the one "Start fresh". The app also refuses to archive Central and points to Start fresh. Before, archiving Central left its sub-conversations under it instead of the new Central, so the new Central did not wake when they ended or waited. Sub-conversations and held app fixes left under a Central archived before 12/1 move to the current Central when the app starts or a Central is opened (the same move as Start fresh). The 7-day automatic archiving has always skipped Central.
- **Got long band** (11/30): once Central or a main conversation has compacted earlier turns 2 or more times (12/15 user, "make the two the same": the "over a day old" condition was dropped), a band above its input box shows a neutral dot, "This conversation got long · compacted n times", "See context ›" (opens This conversation in the right sidebar at Model · context) and ×. Closed with ×, it does not come back for that conversation (this browser remembers).
- **Conversations on a Console account** (11/30): Basics shows "API usage billing" next to the account, and a **Console spend** line below it with the same "This month (est.) $12.40 / $500" bar as the account page and "Open in Console". Under Model · context the cost reads "billed to the API · about $…" instead of "about $… at API prices". The cost adds only what each turn added: the cost at the end of a turn is the running total since the agent opened, and it used to be summed as is, inflating it several times. When the app or the computer stops suddenly and comes back, Claude Code's running total falls back to an older value; what was already counted is not added again, and a turn that spent nothing shows 0 (12/22). The cost of a turn that was cut off before its result arrived is unknown and is not in the sum.
### Purpose
- Know a conversation's scope, permissions, account and context in one place without reading back through it.
### Intent
- Works in and context show only what the server and Claude Code know, in their words, and invent nothing. Central is tidied with the one "Start fresh", not by archiving.
### Done when
- The user actually uses the This conversation panel in their research conversations.
- From Works in the user knows which project the conversation may change.
- From the context view the user compacts a conversation or start Central fresh.
### Out of scope
- Changing the auto-compact threshold per conversation. It is changed in one place, Settings.
- A breakdown, threshold or Compact now for Codex and Gemini conversations (whether their compact command works was not checked).
### Stop when
- If asking for the context breakdown noticeably slows turns, ask the user whether to stop asking.
### Keep
- Works in uses only the words of the server's scope check (`changeable` · `inScope` in `agentPolicy.ts`) and never invents places the server does not know. Its marks are the rail's own (initials square, Knowledge icon); no new symbol.
- The arrow-out-of-a-box is only for leaving the app (design guide §4 "Leave the app"). Requests that launch Finder or Terminal are accepted only from a window on this computer, and the sample and tests never launch them.
- The Terminal command is shell-quoted, and the text is passed to AppleScript as an argument, never spliced into the script.
- Central is not archived; tidying is Start fresh alone. Starting Central fresh archives the old Central (read-only) rather than deleting it, and moves the sub-conversations to the new one so Work status is not cut.
- The context bar uses color only to tell categories apart (`--ctx-*` in `tokens.css`), never the values of the state colors (progress blue · your-turn orange · solved teal · connected green · caution yellow), and never as a dot or pill. A conversation without a breakdown gets a neutral bar.
- A failed breakdown request never fails the turn. The view does not invent what it does not know (categories or a threshold for Codex and Gemini).
### Decisions
- **Conversations on a Console account (API key stage 1, the user chose option D "Console account sign-in") show an estimated-this-month / entered-monthly-limit bar, an orange dot on the account button above 80%, and the cost reads "billed to the API".** (2026-11-30)
  - Source: #876
- **Central can start fresh: summary count and "Start fresh" in Model · context, a draft gathered from the app's data that the user edits, the old Central archived, and a band above the input once it gets long.** (2026-11-30)
  - Why: feedback 10:38.
  - Source: #866
- **Works in sits at the top of This conversation's basics (the rail's mark and the name, with the read-only places below), and the same mark sits before the agent header.** (2026-12-01)
  - Why: it was hard to tell which project a conversation was opened in (feedback 22:04).
  - Source: #938
- **Central loses Archive and keeps only Start fresh (carry a summary over, move the sub-conversations to the new Central).** (2026-12-01)
  - Why: archiving Central left its sub-conversations behind, so the new Central did not wake.
  - Source: #942
- **Model · context works like Claude Code's context section (mockup J option a): used / compaction window, a bar and list by category, Compact now and compaction history, with the auto-compact threshold shown only. Categories are told apart by color (an exception to "color only for state"), the words say "compact" instead of "summarize", and Codex and Gemini show only what they report (used / window).** (2026-12-02)
  - Source: #984
- **The wide agent screen's conversation header shows the same mark as the conversation row before the title, and the narrow-width work status popover stays as it is.** (2026-12-08)
  - Why: the right panel had the mark but the wide header did not.
  - Source: user decision, #938 · #916
- **The basics show one CI line under the PR, and it says whether CI runs, not whether the agent waits for it. Work status does not get this line.** (2026-12-23)
  - Why: the user could not tell a conversation waiting for CI from a stopped one. CI keeps running when the agent stops waiting. Work status is being redesigned separately.
  - Revisit when: the user still asks whether CI is running after the redesigned work status is in.
  - Source: the user's go-ahead on 12/23 feedback
- **The rail of a conversation has Links (chain) and Records (speech bubble). Links gathers its tasks, changed notes and outputs; Records gathers the records it wrote and the one it handles. Header buttons split Links into kinds, and the pull requests of an app-fixing conversation are cards with titles. Answers do not get pull request titles in their text; hovering a number shows the title (2027-01-01).** (2026-12-28)
  - Why: There was no way to find and open the notes a conversation had changed, and the "record it handles" box at the top of a conversation was hard to understand. The chain, first placed in the header of This conversation the same day, moved to the rail as in notes. Records inside Links or the basics would push the rest down as they pile up. A number alone did not say which pull request it was, and a title after or below every number in an answer would clutter the text.
  - Revisit when: the user also wants to find notes it only read (that needs a new record), the rail has too many buttons to pick from, or the user often opens the links panel only to see a pull request title
  - Source: user decision (mockup card), the user's go-ahead on 2027-01-01 feedback (mockup option F)
- **Copying a conversation link sits in the "Link" row of the basics and in the header's ⋯ menu; the header gets no always-visible button.** (2026-12-28)
  - Why: the basics already have a one-click button, and the header of a narrow panel already holds several buttons. A copy button in the header could be read as copying the conversation's text.
  - Revisit when: the user copies links from the header often and finds opening the menu a bother.
  - Source: the user's go-ahead on 12/28 feedback (mockup option A)
- **"Kind" says only what conversation it is; where it came from is one symbol and name in the "Opened from" row.** (2026-12-28)
  - Why: mixed in one row, the kind and the source could not be told apart. Writing the kind and time as text (option A) and two lines (option B) were not chosen.
  - Revisit when: the user often looks for the way to Central from a feedback conversation that Central handed out. The earlier "Central sub-conversation ›" link is gone from feedback conversations.
  - Source: the user's decision on 12/28 feedback (mockup card, option C)
