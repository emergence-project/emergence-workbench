---
id: chat-input
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 대화 입력란, en: The conversation input box }
goal:
  ko: 사용자는 입력란 하나에서 맡길 말과 붙일 것(노트 · 그림 · 화면 · 고른 글)과 모델 · 노력 · 권한을 정해 보낸다.
  en: The user sets what to say, what to attach (notes, images, screen parts, quoted text) and the model, effort and permission in one input box, and sends it.
summary:
  ko: 모든 대화가 같은 입력란 하나를 씁니다. 지금 연 노트가 저절로 붙고, /로 자주 하는 일과 스킬을, @로 노트 · 파일 · 커넥터를 붙입니다. 도는 동안 보낸 말은 그 차례에 바로 넘어가고, 고른 설정은 다음 차례부터 먹습니다.
  en: Every conversation uses the same one input box. The open note is attached by itself; / adds common tasks and skills, and @ attaches notes, files and connectors. A message sent while a turn runs reaches that turn at once, and changed settings apply from the next turn.
code:
  - apps/web/src/VoiceInput.tsx
  - apps/web/src/VoiceSuggestions.tsx
  - apps/web/src/voiceInput.css
  - apps/web/src/dictation.ts
  - apps/web/src/ChatComposer.tsx
  - apps/web/src/chatPaste.ts
  - apps/web/src/listInput.ts
  - apps/web/src/ChatChips.tsx
  - apps/web/src/ChatQuote.tsx
  - apps/web/src/ModelPick.tsx
  - apps/web/src/agentTrouble.ts
  - apps/web/src/chatDrop.ts
  - apps/web/src/chatFiles.ts
  - apps/server/src/chatUploads.ts
  - apps/web/src/openChats.ts
  - apps/server/src/agentExtras.ts
  - apps/server/src/agentUiFiles.ts
  - apps/web/src/screenView.ts
  - apps/web/src/screenRecord.ts
  - apps/web/src/RecordBar.tsx
---
<!-- ko -->
- Mac의 설정에서 받아쓰기를 찾아 「설치하고 켜기」를 누릅니다. 대화·댓글·기록·메모·피드백·작업·에이전트에게 보낼 글이나 마크다운·개념·LaTeX 노트에서 넣을 자리를 클릭하고 마이크를 누릅니다. 처음에는 마이크 사용을 허용합니다. 시간 제한 없이 말하는 동안 자막이 이어집니다. 네모를 누르거나 다른 탭으로 이동하면 녹음이 멈추고 그 자리에 결과가 들어갑니다. 녹음하고 인식하는 동안에는 보내기 단추가 없습니다(1/1). 전송은 글이 들어간 뒤 따로 하고 노트는 평소처럼 저장됩니다. ×로 취소하면 원래 글이 남습니다. 주황색으로 표시한 숫자나 단위는 교정 후보를 누르거나 「직접 작성」으로 바꿀 수 있습니다. 원래 표기를 누르면 되돌아갑니다. 직접 작성 중 Enter로 적용하고 Esc로 취소합니다. ×로 후보를 닫아도 글은 남습니다. 마이크는 보내기 · 저장 단추의 왼쪽에 있고, 그런 단추가 바로 아래에 없는 칸은 글 칸의 오른쪽 아래에 있습니다(12/31). 이름 · 찾기 같은 한 줄 칸, 원문 · 코드 · 설정 칸, 프로젝트 · 그림의 설명 칸, 폰에는 마이크가 없습니다.
- 입력란 하나에서 다 합니다. 지금 연 노트는 저절로 붙고 빼도 됩니다. 저절로 붙은 문서는 이름과 경로만 가고, 에이전트에게 지금 보는 문서이니 필요할 때만 읽으라고 알립니다. 직접 붙인 것은 먼저 읽으라고 알립니다(12/25). `@`는 노트 · 주제 · 파일을 붙입니다. `/`는 자주 하는 일(계산 · 검토 · 교정 · 기록 · 문헌 · 흐름 · 요약)과 Claude Code 명령(`/곁` 곁 질문 · `/compact` 앞 내용 압축 · `/context` 컨텍스트 보기 · `/usage` 계정별 사용량)입니다. `/usage`는 앱이 카드로 답하고, `/compact` · `/context` · `/usage`는 고르면 바로 보내지며 일하는 중이면 다음 차례로 줄 섭니다(11/20).
- **스킬과 커넥터**: 맥의 Claude Code에 둔 스킬(`~/.claude/skills`)은 `/` 메뉴에, 커넥터(사용자 범위로 등록한 MCP 서버)는 `@` 메뉴에 함께 보입니다. 스킬을 고르면 그 스킬로 하라는 말로 시작하고, 커넥터를 붙이면 에이전트가 그 커넥터의 도구를 씁니다. 커넥터 도구는 쓸 때마다 허락 카드로 묻습니다. Claude Code의 훅과 허락 규칙은 가져오지 않습니다(허락은 앱이 정합니다). claude.ai에서 붙인 커넥터는 맥의 설정 파일에 없어 보이지 않습니다.
  - 그 대화가 받는 저장소 스킬(그 프로젝트 저장소의 `.claude/skills`)도 `/` 메뉴에 「저장소 스킬」로 보입니다. 이름이 같으면 에이전트가 받는 것과 같이 맥의 스킬만 보입니다. 중앙 · 토론 대화는 저장소 스킬을 받지 않아 보이지 않습니다.
  - Claude가 아닌 에이전트의 대화에서는 그 에이전트가 읽는 저장소 스킬(`.agents/skills`)만 보이고 커넥터는 보이지 않습니다(12/29, [Codex · Gemini 대화](#/about/agents/other-agents)).
- **그림**: 그림은 고르거나 붙여넣거나 끌어 놓아 붙입니다(셋 다 같은 그림 카드, 12/2). 노트 · 파일 · 고른 글 · 터미널 글 · 화면 요소는 그림 카드와 같은 높이의 타일로 붙습니다: 종류 기호와 이름, 그 아래 이름 두 줄이고 × 는 오른쪽 위입니다. 타일과 그림 카드는 한 줄에 놓이고 넘치면 다음 줄로 갑니다. 입력란이 타일보다 좁으면 타일이 입력란 폭까지 줄어듭니다(12/28). 누르면 입력란 위에 내용을 펼쳐 봅니다(12/25). 「새 대화」처럼 입력란 위에 자리가 좁으면 아래에 펼칩니다(12/28). 펼친 칸의 「첨부 제거」도 칩과 같은 × 단추로 오른쪽 위에 있습니다(12/28). 끌어 놓을 곳은 입력란만이 아니라 그 대화 패널 전체(연 대화 · 패널 · 새 대화 · 중앙 시작)입니다. 대화 패널 밖에 놓은 파일은 아무 일도 하지 않습니다(창이 그 파일로 넘어가거나 밖에서 열리지 않음, 12/2). 데스크톱 앱에서도 Finder의 파일 · 스크린샷 썸네일을 끌어 놓을 수 있습니다(11/20). 보낸 지시에는 붙인 그림이 작은 그림과 이름으로 보이고, 누르면 크게 열립니다(2027-01-01). 그림은 그 대화의 파일로 남고 대화를 지우면 함께 지웁니다. 그 전에 보낸 그림은 남아 있지 않아 이름만 보입니다. 그림 카드는 그림 비율대로 보이고, 너무 좁거나 넓은 그림은 최소 · 최대 폭 안에 잘리지 않게 담깁니다. 글 없이 그림이나 칩만 붙여도 보낼 수 있습니다(12/24).
- **파일**(12/26): PDF · CSV 같은 이 컴퓨터의 파일도 그림과 같이 고르거나 붙여넣거나 끌어 놓아 붙입니다. 타일 윗줄에 종류와 크기가 보입니다. 하나에 50MB, 한 번에 10개까지이고, 넘으면 붙이지 않고 까닭을 보입니다. 폴더와 빈 파일도 붙지 않습니다. 5MB가 넘는 그림은 그림 카드가 아니라 파일로 붙습니다.
  - 파일은 보낼 때 대화가 도는 컴퓨터로 올라갑니다. 그 대화의 것이고, 연구 저장소와 참고 자료에는 넣지 않습니다. 에이전트는 그 대화만의 임시 폴더에 둔 사본을 읽습니다. 이 폴더는 대화를 열 때부터 읽을 수 있어, 뒤에서 명령이 도는 동안 처음 붙인 파일도 바로 읽습니다(12/27). 대화를 지우면 함께 지웁니다.
  - 보내지 못해 다시 보내면 이미 올린 파일을 다시 씁니다. 받을 컴퓨터가 바뀌었거나 그 파일이 없으면 새로 올립니다. 끝내 보내지 않은 파일은 하루가 지나면 앱을 켤 때나 다음 파일을 올릴 때 저절로 지웁니다. 보낸 파일은 저절로 지우지 않습니다.
- **＋ 메뉴**(12/26): 파일 · 그림 올리기와 노트 · 프로젝트 파일 추가(`@`), 지금 화면 추가와 화면 녹화, 명령 · 스킬 고르기(`/`)를 얇은 줄로 나눈 세 묶음으로 보입니다. 고른 글은 이 메뉴가 아니라 그 글 옆에 뜨는 「대화에 첨부」로 붙입니다.
- **화면 녹화**(2027-01-01): 깜빡임처럼 그림 한 장으로 보이지 않는 것을 에이전트에게 보입니다. ＋ 메뉴에서 누르면 브라우저가 무엇을 찍을지 먼저 묻고, 고른 뒤 10초까지 찍습니다. 찍는 동안 아래에 막대가 떠 있고 「멈추기」로 바로 멈춥니다. 다른 화면으로 옮겨 가도 이어집니다.
  - 앱은 0.1초마다 화면을 보고 바뀐 때의 장면만 많아야 12개 골라, 몇 초인지 적은 그림 한두 장으로 그 입력란에 붙입니다. AI는 쓰지 않습니다. 내내 바뀌는 화면에서는 앞 장면과 덜 다른 것부터 버립니다. 0.1초보다 짧은 깜빡임은 놓칠 수 있습니다.
  - 영상 파일은 만들지 않습니다. 그림은 사용자가 보내야 나가고, 그 뒤는 붙여 넣은 그림과 같습니다. 에이전트는 녹화를 시작할 수 없습니다. 영상으로 하지 않은 까닭은 [앱 화면 보기](#/about/ext/app-view)의 결정에 있습니다.
  - 폰에서는 메뉴에 보이지 않습니다. 화면을 찍지 못하는 창에서는 크롬에서 앱을 열라고 알립니다. Mac 앱 창에서 되는지는 아직 확인하지 않았습니다.
- **링크 붙여넣기**(12/23): 대화에서 복사한 앱 안 링크를 붙이면 이름만이 아니라 `[이름](#/…)`로 들어가고, 보낸 말에서 다시 링크가 됩니다. 이 앱 화면의 주소를 붙여도 같습니다. 이름은 화면 이름이고, 대화의 「링크 복사」로 복사했으면 그 대화의 제목입니다(12/28).
- **화면 고르기**(11/18): 앱 화면의 한 곳을 골라 붙이면 부위 이름 · 글자 · 둘레 그림이 칩 하나로 붙습니다. 앱 고치기 · 중앙 대화에는 소스 파일:줄도 붙습니다(11/30). 그림을 찍는 동안 보내면 칩이 붙은 뒤에 나갑니다(12/27). `Esc`로 그만둡니다.
- **대화에 첨부**(12/26, 그 전에는 「답글」): 대화 줄에서 앞 답 일부를 끌어 고르고 「대화에 첨부」를 누르면 그 글 아래에 칸이 열립니다. 적은 말과 고른 글이 한 덩어리로 고른 대화의 입력란에 붙습니다(여러 개). 보내기 전에는 그 칩을 눌러 펼친 칸에서 적은 말을 고치거나 더하고, 고치는 대로 칩에 들어갑니다(12/28). 노트 · 보고서 · PDF · 작업물과 피드백 · 소개 같은 다른 화면의 글도 같은 칸으로 붙입니다. 크게 본 그림 옆의 대화에서도 붙이고, 그 창의 입력란에 붙습니다(12/27). 보낼 때 에이전트는 고른 글과 그 글에 적은 말을 짝지어 받습니다. 작업 형식 2를 켠 프로젝트에서는 에이전트의 답을 고르면 「주장으로 남기기」도 뜹니다(12/22). 프로젝트의 대화에서는 「기록」도 함께 뜹니다(「읽으며 묻기」).
- **도는 동안 보낸 말**: Claude Code처럼 그 차례에 바로 넘어가, 에이전트가 하던 일 사이에 읽고 이어 갑니다(Claude · Codex · Grok, 나머지는 [차례가 끝난 뒤](#/about/agents/other-agents)). 모델 · 노력 · 권한을 바꾼 뒤 보낸 말, 멈춰서 읽지 못한 말, 도는 동안 읽지 못하는 에이전트에 보낸 말은 「다음에 보냄」으로 기다렸다가 다음 차례에 읽힙니다. 잘 끝난 차례가 읽은 말은 다시 보내지 않습니다(1/2). 기다리는 말은 다시 고치거나 뺄 수 있습니다.
- **쓰기**: `Enter`는 줄바꿈, `⌘↵`는 보내기입니다. `- ` · `* ` · `1. `로 시작한 줄에서 줄을 바꾸면 다음 줄에 같은 표시가 붙고(번호는 하나 늘림), 빈 항목에서 줄을 바꾸면 목록이 끝납니다. 목록 줄에서 `⇥` · `⇧⇥`는 들여쓰기 · 내어쓰기입니다(11/19). 줄 맨 앞의 - · * 뒤에 빈칸을 치면 글머리 •로 보이고, 보낼 때는 - 로 갑니다(11/30). 붙여 넣은 - 목록도 같습니다(12/26). 입력란에서 복사하거나 잘라 낸 목록도 - 로 담깁니다(12/29). 중앙에게 말하는 입력란과 시안 지시 입력란도 같은 입력란입니다(11/29–11/30).
- **글 꾸미기**(12/29): `⌘B`는 굵게(`**`), `⌘E`는 코드(`` ` ``)를 켜고 끕니다. 글을 고른 채 `"` · `` ` `` · `*`를 치면 글을 지우지 않고 그 기호로 감쌉니다. 저절로 바뀐 목록과 꾸민 글도 `⌘Z`로 되돌립니다. 기록 · 댓글 · 메모 같은 다른 여러 줄 입력란도 같습니다. 원문을 그대로 고치는 칸(LaTeX · 지침)은 다릅니다. 입력란에는 기호가 그대로 보이고, 보낸 말에서 굵은 글씨와 코드로 보입니다.
- **권한 · 모델 · 노력**: 권한은 자동 · 계획 먼저 · 읽기만에서 고르고(12/25, 명세 138), `⇧⇥`로 차례로 바꿉니다. 격리가 없는 대화에서는 묻기도 고릅니다. 옛 값(편집 자동, 격리된 대화의 묻기)으로 도는 대화에서는 그 값이 메뉴 끝에 보입니다. 메뉴는 권한마다 설명을 보이고, 맨 아래 「권한 자세히 보기」는 소개의 「앱에서 맡기는 대화」를 엽니다(12/27, 그 전에는 옆의 ? 단추). 에이전트 · 모델 · 노력은 알약 하나(「Opus 5.6 · 보통」)의 메뉴에서 한 번에 고릅니다(12/23). 메뉴는 왼쪽에서 오른쪽으로 세 단이고(폰은 권한까지 든 [시트](#/about/settings/phone) 하나, 2027-01-02), 에이전트를 고르면 모델 단이, 모델을 고르면 노력 단이 그것이 받는 목록으로 바뀝니다. 고른 뒤에도 열려 있고 바깥을 누르거나 `Esc`로 닫습니다. 계정이 둘 이상이면 알약에 지금 도는 계정 이름도 붙습니다(12/1, [대화가 도는 계정](#/about/agents/chat-accounts)).
- **설정이 덜 된 에이전트**(12/23): 메뉴의 에이전트 이름 옆에 「설치 안 됨」 · 「로그인 안 됨」 · 「키 없음」 · 「연결 실패」(더한 에이전트의 연결 확인)가 보입니다. 그런 에이전트를 누르면 고른 것은 그대로이고, 메뉴 아래 줄에 까닭과 그것을 고치는 설정 화면의 링크가 나옵니다. 지금 고른 에이전트나 계정이 그러면 알약에 주황 점이 붙습니다. 문제가 없어도 아래 줄 오른쪽 끝의 설정 아이콘으로 설정 › 에이전트를 엽니다.
- **모델 목록**: 맥의 Claude Code가 고를 수 있게 하는 모델을 버전까지 보입니다. 갈래마다 최신 하나만 보이고(예: Opus 5.6 · Sonnet 5.6 · Haiku 5.5), 나머지는 「⋯ 이전 버전 10」을 눌러 펼칩니다(12/23). 이 대화가 쓰는 이전 버전은 접혀 있어도 보입니다. Claude의 최신을 고른 대화는 새 버전이 나오면 그것으로 돌고, 이전 버전을 고른 대화는 그 버전에 남습니다. Codex도 같은 모양이고, Codex가 모델마다 따로 보내는 노력은 노력 단에 모읍니다. 앱에 든 Claude Code보다 이 컴퓨터에 깐 claude가 새 버전이면 그것으로 대화를 돌려, Claude가 새 모델 · 스킬을 내면 앱을 업데이트하지 않아도 목록에 보입니다(11/20). 그 claude는 앱이 켜질 때와 6시간마다 앱이 `claude update`로 올립니다(12/22: 터미널에서 열지 않는 컴퓨터는 옛 버전에 멈춰 새 모델이 나오지 않았습니다). 공식 설치만 올리고, 설정 › 동기화의 앱 업데이트 확인이 수동이거나 Claude Code의 자동 업데이트를 꺼 두었으면 올리지 않습니다. 모델 단의 「새 모델 확인」(1/1)은 그 자리에서 업데이트하고 결과를 한 줄로 보입니다. 저절로 올리기를 꺼 두었어도 됩니다. 대화가 도는 컴퓨터의 것을 올립니다. 공식 설치가 없는 컴퓨터는 앱에 든 Claude Code를 쓰고, 그것은 앱을 업데이트할 때 바뀝니다. 앱에 든 것은 개발자가 `pnpm claude:update`로 올립니다.
- **기본 모델은 없습니다**(11/20): Claude 대화는 Opus로, Codex · Gemini 대화는 그 에이전트가 지금 쓰는 모델로 시작하고 대화 안에서 바꿉니다.
- 고른 설정은 바로 보이고, 대화 중에 바꾼 설정은 다음 차례부터 적용됩니다. 도는 중에 글이 비어 있으면 보내기 자리가 멈추기(`Esc`)가 됩니다. 받아쓰기를 켰으면 그때도 멈추기 왼쪽에 마이크가 보입니다(12/31).
- 차례 끝 줄에는 걸린 시간과 토큰이, 「이 대화」 패널에는 첫 차례가 끝난 뒤부터 지금 컨텍스트와 API 가격으로 친 비용이 보입니다. 구독 로그인이면 그 비용은 청구되지 않습니다.
- 보내지 않은 글과 붙인 것은 다른 화면을 보고 와도 그 입력란에 남습니다(대화마다, 새 대화는 프로젝트마다. 글은 앱을 새로 열어도 있고, 붙인 것은 없어집니다). ＋ 메뉴의 「명령 · 스킬 고르기」로 명령을 골라도 적던 글은 그 뒤에 남습니다(12/26).
### 목적
- 맡길 말과 함께 붙일 것과 설정을 한 곳에서 정하고 보냅니다.
### 의도
- 모든 대화가 Claude Code · Claude 데스크톱과 같은 손놀림의 입력란 하나를 씁니다. 사용자는 대화 종류마다 다른 입력 방법을 익히지 않습니다.
### 종결 조건
- 사용자는 대화 입력란을 실제 연구에 쓴다.
- 사용자는 노트 · 그림 · 파일 · 화면 요소 · 고른 글을 입력란에서 붙여 보낸다.
- 사용자는 일하는 에이전트에게 말을 보태고, 에이전트가 그 차례에 읽는 것을 본다.
### 범위 밖
- Claude Code의 훅과 허락 규칙을 가져오는 것. 허락은 앱이 정합니다.
### 중단 조건
- 사용자가 대화 종류마다 다른 입력란이 낫다고 판단할 때.
### 지킬 것
- 커넥터 도구는 쓸 때마다 허락 카드로 묻습니다. 허락은 앱이 정합니다.
- 대화 패널 밖에 놓은 파일은 아무 일도 하지 않습니다.
- 대화 중에 바꾼 모델 · 노력 · 권한은 도는 차례를 바꾸지 않고 다음 차례부터 먹습니다. 다만 「자동 허용」 토글과 권한을 좁힌 것, 「자동」으로 바꿔 켜진 「웹 보기」는 도는 차례에도 바로 듣습니다(12/27 사용자 결정, 격리된 Codex 대화의 접속은 다음 지시부터, [권한과 허락 카드](#/about/agents/permission-cards)).
- 기본 모델을 두지 않습니다.
- 입력란에 올린 파일은 연구 저장소와 참고 자료에 넣지 않습니다.
### 결정
- **이 컴퓨터의 어떤 파일이든 입력란에 붙이고, ＋ 메뉴를 붙이는 것 · 지금 화면 · 명령의 세 묶음으로 나누며 「고른 글 추가」를 뺀다(사용자 결정, 시안 A).** (2026-12-26)
  - 까닭: 그림만 올릴 수 있어 PDF를 에이전트에게 주려면 프로젝트에 먼저 넣어야 했다. 고른 글은 고른 자리에서 바로 붙이는 것이 가깝다.
  - 다시 볼 때: 50MB나 10개 한도에 자주 걸릴 때.
  - 출처: 피드백 12/26 19:35
- **/ 메뉴에 맥의 스킬과 그 대화가 받는 저장소 스킬(사용자 결정 12/5)을, @ 메뉴에 커넥터를 보인다.** (2026-12-08)
  - 출처: #286
- **입력란에서 화면 요소를 골라 붙이고, 피드백 · 가리키기와 같은 고르기를 쓴다.** (2026-11-19)
  - 출처: #450
- **「기본 모델」을 없애고 대화는 정한 모델로 시작한다.** (2026-11-20)
  - 까닭: 계정마다 기본값이 달라 크레딧이 드는 모델로 풀려 대화가 멈춘 적이 있다.
  - 출처: #541
- **그림 파일은 대화 패널 어디에 끌어 놓아도 붙고(#983), 붙인 그림은 그림 카드로 보인다.** (2026-12-02)
  - 까닭: 피드백 「그림 첨부가 너무 작다」.
  - 출처: #987
- **글 첨부도 그림 카드와 같은 높이의 타일로 한 줄에 놓는다.** (2026-12-25)
  - 까닭: 사용자가 고른 시안 attach A. 그 전에는 글은 한 줄 칩, 그림은 카드라 높이가 달라 줄이 들쭉날쭉했다.
  - 다시 볼 때: 첨부가 많아 타일 줄이 입력란을 덮을 때.
  - 출처: #1630
- **저절로 붙은 문서는 지금 보는 문서라고 알리고 필요할 때만 읽게 한다(사용자 결정).** (2026-12-25)
  - 까닭: 직접 붙인 것과 같이 「먼저 읽어라」로 가서, 노트와 상관없는 말에도 에이전트가 노트를 다 읽을 수 있었다.
  - 다시 볼 때: 에이전트가 「이 노트」를 묻는 말에도 노트를 읽지 않고 답할 때.
  - 출처: 피드백 12/25 19:01
- **에이전트 · 모델 · 노력을 알약 하나와 세 단 메뉴에서 한 번에 고르고, 설정이 덜 됐으면 거기서 설정으로 간다(사용자 결정, 시안 B-5).** (2026-12-23)
  - 까닭: 단추가 둘이고 고를 때마다 메뉴가 닫혀, 셋을 고르려면 여러 번 열어야 했다. 에이전트는 더 늘어난다.
  - 다시 볼 때: 에이전트나 모델이 많아져 메뉴가 창 높이를 넘을 때.
  - 출처: 피드백 12/22 17:57
- **모델 단에는 갈래마다 최신 하나만 보이고 이전 버전은 접는다. 최신은 새 버전을 따르고, 계정은 단추 위 팝업에서 고른다(사용자 결정, 시안 C-3 안 1).** (2026-12-23)
  - 까닭: 구버전과 신버전이 함께 떠 고르기 불편했고, 계정 목록은 아래로 떠 굴려야 했다.
  - 다시 볼 때: 이전 버전을 자주 펼칠 때.
  - 출처: 피드백 12/22 17:57
- **폰의 입력란은 단추를 ＋ · 모델 · 보내기 셋으로 줄여 크게 둔다. 권한은 모델 시트에, 화면 고르기는 ＋에 둔다. 「받는 이」는 방장 말고 다른 이에게 갈 때만 보인다(사용자 결정).** (2027-01-02)
  - 까닭: 아이콘이 15px이라 작았고, 받는 이는 모델 단추의 로고와 겹쳤다. 합쳐 빈 자리로 단추를 키웠다.
  - 다시 볼 때: 권한을 자주 바꿔 두 번 누르는 것이 불편할 때, 다른 이에게 잘못 보낸 일이 생길 때.
  - 출처: 사용자가 고른 시안 「권한은 모델에, 화면 고르기는 ＋에」
  - 바꾼 것: 폰에서만, ＋ 옆의 화면 고르기 단추(2026-11-30), 따로 둔 권한 단추(2026-11-21), 단추에서 떠오르던 모델 메뉴와 계정 팝업(2026-12-23)

<!-- en -->
- Find Dictation in Settings on your Mac and choose “Install and enable”. Click the insertion point in a chat, comment, record, memo, feedback, task, text to send to an agent, Markdown, concept or LaTeX note before pressing the microphone. Allow microphone access the first time. Live captions continue without a recording time limit. Pressing the square or switching tabs stops recording and inserts the result at the cursor. There is no send button while recording or transcribing (1/1). Send separately once the text is in. Notes keep their normal save behavior. Cancel with × to keep the original. For numbers and units highlighted in orange, choose a suggestion or select “Write my own”. Click the original wording to restore it. When typing a correction, press Enter to apply or Esc to cancel. Dismissing the suggestions keeps the text. The microphone is to the left of the send or save button; a box without such a button right below has it at the bottom right of the text (12/31). One-line boxes such as names and search, source, code and settings boxes, the descriptions of projects and figures, and the phone have no microphone.
- One input box does everything. The open note is attached by itself, and the user can remove it. Only the name and path of a document attached this way are sent, and the agent is told that it is on the user's screen and to read it only when needed. The agent is told to read what the user attached first (12/25). `@` attaches notes, topics and files. `/` offers common tasks (calculate, review, proofread, record, literature, flow, summary) and Claude Code commands (`/곁` side question, `/compact` compacts earlier turns, `/context` shows the context, `/usage` usage per account). The app answers `/usage` with a card, and `/compact`, `/context` and `/usage` are sent as soon as the user picks them; while the agent works they queue for the next turn (11/20).
- **Skills and connectors**: skills kept in Claude Code on the Mac (`~/.claude/skills`) show in the `/` menu, and connectors (MCP servers registered at user scope) in the `@` menu. Picking a skill starts with a request to use it; attaching a connector lets the agent use its tools. Each use of a connector tool asks with a permission card. Claude Code's hooks and permission rules are not imported (the app decides permissions). Connectors added in claude.ai are not in the Mac's settings file, so they do not show.
  - The repository skills the conversation receives (`.claude/skills` in that project's repository) also show in the `/` menu as "Repository skill". When names clash, only the Mac's skill shows, as the agent receives it. Central and debate conversations receive no repository skills, so none show.
  - A conversation of an agent other than Claude shows only the repository skills that agent reads (`.agents/skills`), and no connectors (12/29, [Codex and Gemini conversations](#/about/agents/other-agents)).
- **Images**: pick, paste or drop an image (all three make the same image card, 12/2). Notes, files, quoted text, terminal text and screen elements attach as tiles as tall as image cards: the kind icon and name, then two lines of the name below, with × at the top right. Tiles and image cards sit in one row and wrap to the next. When the input is narrower than a tile, the tile shrinks to the input's width (12/28). Clicking one opens its content above the input (12/25), or below it when there is little room above, as in a new conversation (12/28). "Remove attachment" in the opened box is the same × button at the top right as on the chip (12/28). The user can drop anywhere in that conversation panel (an open conversation, a panel, a new conversation, the Central start), not only on the input box. A file dropped outside a conversation panel does nothing (the window does not switch to it or open it elsewhere, 12/2). The desktop app also takes files and screenshot thumbnails dragged from Finder (11/20). A sent message shows attached images as small pictures with their names, and a click opens them large (2027-01-01). The images stay as files of that conversation and are deleted with it. Images sent before this were not kept, so only their names show. An image card keeps the image's proportions; a very narrow or wide image fits inside a minimum and maximum width without cropping. A message can be sent with only images or chips and no text (12/24).
- **Files** (12/26): other files on this computer, such as PDF or CSV, attach the same way: pick, paste or drop. The top line of the tile shows the type and size. The limit is 50 MB per file and 10 files at a time; past it the file is not attached and the reason shows. Folders and empty files are not attached either. An image over 5 MB attaches as a file, not as an image card.
  - Files are uploaded when the message is sent, to the computer the conversation runs on. They belong to that conversation and never go into the research repository or the references. The agent reads a copy in a temporary folder of that conversation only. The agent can read this folder from the moment the conversation opens, so it also reads a first file attached while a background command runs (12/27). Deleting the conversation deletes them.
  - When a send fails and you send again, files already uploaded are used again. They are uploaded anew if the receiving computer changed or the file is gone. Files that were never sent are deleted automatically after a day, when the app starts or the next file is uploaded. Files that were sent are never deleted automatically.
- **The ＋ menu** (12/26) has three groups split by thin lines: upload files or images and add notes or project files (`@`); add the current screen or record the screen; pick a command or skill (`/`). Selected text is attached with "Attach to chat" beside the selection, not from this menu.
- **Screen recording** (2027-01-01) shows an agent what one picture cannot, such as a flicker. Pick it in the ＋ menu: the browser first asks what to record, then the app records for up to 10 seconds. A bar stays at the bottom while it records, and "Stop" ends it at once. It goes on when the user moves to another page.
  - The app looks at the screen every 0.1 s and keeps only the moments when it changed, 12 at most. It attaches them to that input box as one or two images with the time under each scene. No AI is used. On a screen that changes all the time, the scenes that differ least from the one before are dropped first. A flicker shorter than 0.1 s can be missed.
  - No video file is made. The images leave only when the user sends them, and are then the same as pasted images. An agent cannot start a recording. Why it is not a video is in the decisions of [App view](#/about/ext/app-view).
  - The menu item is hidden on a phone. In a window that cannot record, the app says to open it in Chrome. Whether the Mac app window can record has not been checked yet.
- **Pasting links** (12/23): an in-app link copied from a conversation is pasted as `[name](#/…)`, not just its name, and becomes a link again in the sent message. An address of a page of this app is pasted the same way, named by its page, or by the conversation title when it was copied with "Copy link" of a conversation (12/28).
- **Pick on screen** (11/18): pick one place on the app screen and its name, text and a picture of its surroundings attach as one chip. App fixes and Central also get the source file and line (11/30). A message sent while the picture is being taken goes out once the chip is attached (12/27). `Esc` cancels.
- **Attach to chat** (12/26, "Reply" before): select part of an earlier answer and press "Attach to chat", and a box opens below it. The user's words and the selected text attach as one piece to the input of the selected conversation (several allowed). Before sending, the user clicks the chip and edits or adds the words in the opened box; each change goes into the chip at once (12/28). Text in notes, reports, PDFs and outputs, and on other screens such as Feedback and About, attaches with the same box. When the message is sent, the agent gets each selected text paired with the words written about it. In a project with task format 2, selecting an agent's answer also offers "Keep as a claim" (12/22). A project's conversation offers "Record" as well (see "Asking while reading").
- **Messages sent while it runs** reach that turn at once, as in Claude Code: the agent reads them between its steps and carries on (Claude, Codex and Grok; the others read them [after the turn](#/about/agents/other-agents)). A message sent after changing model, effort or permission, one a stop kept from being read, and one sent to an agent that cannot read mid-turn wait under "Sends next" and are read in the next turn. The user can edit or remove a waiting message.
- **Writing**: `Enter` adds a line, `⌘↵` sends. A new line after a line starting with `- `, `* ` or `1. ` gets the same mark (numbers count up), and a new line on an empty item ends the list. On a list line `⇥` and `⇧⇥` indent and outdent (11/19). A space after - or * at the start of a line shows as a bullet •, and it is sent as - (11/30). A pasted - list works the same (12/26). A list copied or cut from the box also comes out with - (12/29). The box for talking to Central and the mockup instruction input box are the same input box (11/29–11/30).
- **Text marks** (12/29): `⌘B` turns bold (`**`) on and off, and `⌘E` turns code (`` ` ``) on and off. Typing `"`, `` ` `` or `*` with text selected wraps the text in that mark and does not delete it. `⌘Z` also undoes lists the app continued and marks it added. Other multi-line inputs, such as records, comments and memos, work the same. Boxes that edit a source text as it is (LaTeX, guidance) do not. The box shows the marks themselves; the sent message shows bold text and code.
- **Permission, model, effort**: choose the permission from Auto, Plan first and Read only (12/25, spec 138); `⇧⇥` steps through them. A conversation that is not isolated also offers Ask. A conversation that runs at an earlier value (Auto edit, or Ask in an isolated conversation) shows that value at the end of the menu. The menu explains each permission, and "More about permissions" at the bottom opens "Conversations started from the app" in About (12/27; a ? button beside it before). One pill ("Opus 5.6 · Medium") opens one menu for the agent, model and effort (12/23). The menu has three columns from left to right (on a phone, one [sheet](#/about/settings/phone) that also has the permission, 2027-01-02): picking an agent changes the model column, and picking a model changes the effort column to what it takes. The menu stays open after a pick; a click outside or `Esc` closes it. With two or more accounts the pill also names the account in use (12/1, [Which account a conversation runs on](#/about/agents/chat-accounts)).
- **An agent that is not set up** (12/23): the menu shows "Not installed", "Not signed in", "No key" or "Could not connect" (an added agent's connection check) next to the agent's name. Clicking such an agent keeps the current pick, and the bottom row shows the reason with a link to the settings page that fixes it. When the picked agent or account has the problem, the pill carries an orange dot. The settings icon at the right end of the bottom row always opens Settings › Agents.
- **The model list** shows the models Claude Code on the Mac allows, with versions. It shows only the newest of each line (for example Opus 5.6, Sonnet 5.6, Haiku 5.5); "⋯ Older versions 10" unfolds the rest (12/23). The older version this conversation uses shows even when folded. A conversation on Claude's newest model moves to a new version when one comes out, and a conversation on an older version stays on it. Codex looks the same, and the efforts Codex sends separately for each model are gathered in the effort column. When the claude installed on this computer is newer than the Claude Code inside the app, conversations run on it, so new Claude models and skills show in the list without an app update (11/20). The app keeps that claude up to date with `claude update`, after it starts and every 6 hours (12/22: on a computer where nobody opens it in a terminal, it stayed on an old version and new models did not show). It updates only the official install, and not when the app update check in Settings › Sync is manual or automatic updates are off in Claude Code. "Check for new models" in the model column (1/1) updates it on the spot and shows the result in one line, also when automatic updates are off. It updates the computer that the conversation runs on. A computer without the official install uses the Claude Code inside the app, which changes with an app update; developers raise it with `pnpm claude:update`.
- **There is no default model** (11/20): Claude conversations start on Opus, Codex and Gemini conversations on the model that agent uses now, and the user changes it inside the conversation.
- Chosen settings show at once, and settings changed during a conversation apply from the next turn. While a turn runs with an empty box, the send button becomes Stop (`Esc`). With dictation on, the microphone still shows to the left of Stop (12/31).
- The turn-end line shows the time taken and tokens; the This conversation panel shows the current context and the cost at API prices from the end of the first turn. With a subscription sign-in that cost is not billed.
- Unsent text and attachments stay in their input box while the user looks at other pages (per conversation; per project for a new conversation; the text is still there when the app is opened anew, attachments are not). Picking a command from "Pick a command or skill" in the ＋ menu keeps the text already written after it (12/26).
### Purpose
- Set what to say, what to attach and the settings in one place, and send it.
### Intent
- Every conversation uses one input box that works like Claude Code and the Claude desktop app. The user does not learn a different input for each kind of conversation.
### Done when
- The user actually uses the conversation input box in their research.
- The user attaches notes, images, files, screen elements and quoted text in the input box and send them.
- The user adds to a working agent's task and sees the agent read it in that turn.
### Out of scope
- Importing Claude Code's hooks and permission rules. The app decides permissions.
### Stop when
- The user decides that a different input box for each kind of conversation is better.
### Keep
- Each use of a connector tool asks with a permission card. The app decides permissions.
- A file dropped outside a conversation panel does nothing.
- Model, effort or permission changed during a conversation never changes the running turn; it applies from the next turn. However, the "Allow automatically" toggles, a narrowed permission, and Web turned on by switching to Auto apply to the running turn at once (user decision 12/27; the connections of an isolated Codex conversation change from the next instruction, [Permissions and cards](#/about/agents/permission-cards)).
- There is no default model.
- Files uploaded in the input box never go into the research repository or the references.
### Decisions
- **Any file on this computer attaches in the input box, and the ＋ menu has three groups (attach, current screen, commands) without "Add selected text" (user decision, mockup A).** (2026-12-26)
  - Why: only images could be uploaded, so a PDF had to go into the project first. Selected text is easier to attach where it is selected.
  - Revisit when: the 50 MB or 10 file limit is hit often.
  - Source: feedback 12/26 19:35
- **The / menu shows the Mac's skills and the repository skills the conversation receives (user decision 12/5), and the @ menu shows connectors.** (2026-12-08)
  - Source: #286
- **The user picks screen elements from the input box, with the same picker as feedback and pointing.** (2026-11-19)
  - Source: #450
- **The "default model" is gone; conversations start on a set model.** (2026-11-20)
  - Why: defaults differ per account, and a conversation once stopped after falling back to a model that costs credits.
  - Source: #541
- **An image file attaches wherever it is dropped in the conversation panel (#983), and attached images show as image cards.** (2026-12-02)
  - Why: feedback "image attachments are too small".
  - Source: #987
- **Text attachments are also tiles as tall as image cards, in one row.** (2026-12-25)
  - Why: the user picked mockup attach A. Before, text was a one-line chip and images were cards, so the row heights did not match.
  - Revisit when: so many attachments that the tile rows cover the input.
  - Source: #1630
- **A document attached by itself is named as the one on screen, to be read only when needed (user decision).** (2026-12-25)
  - Why: it went with the same "read these first" as what the user attached, so the agent could read the whole note even for a message that had nothing to do with it.
  - Revisit when: the agent answers a question about "this note" without reading the note.
  - Source: feedback 12/25 19:01
- **One pill and a three-column menu pick the agent, model and effort at once, and lead to settings when something is not set up (user decision, mockup B-5).** (2026-12-23)
  - Why: there were two buttons and the menu closed after each pick, so choosing all three took several openings. More agents are coming.
  - Revisit when: there are so many agents or models that the menu is taller than the window.
  - Source: feedback 12/22 17:57
- **The model column shows only the newest of each line and folds older versions. The newest follows new versions, and the account is picked in a popup above its button (user decision, mockup C-3 option 1).** (2026-12-23)
  - Why: old and new versions together made picking hard, and the account list opened downward and had to be scrolled.
  - Revisit when: the user often unfolds older versions.
  - Source: feedback 12/22 17:57
- **On the phone the input has only three buttons, ＋, model and send, and they are large. The permission is in the model sheet and Pick on screen is in ＋. "To" shows only when the message goes to someone other than the host (user decision).** (2027-01-02)
  - Why: the icons were small at 15px, and "To" repeated the logo on the model button. The room this freed makes the buttons larger.
  - Revisit when: the user changes the permission often and two taps get in the way, or a message goes to the wrong agent.
  - Source: mockup the user chose ("permission with the model, Pick on screen in ＋")
  - Replaces: on the phone only, the Pick on screen button beside ＋ (2026-11-30), the separate permission button (2026-11-21), and the model menu and account popup that floated over their buttons (2026-12-23)
