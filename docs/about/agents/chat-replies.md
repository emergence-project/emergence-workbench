---
id: chat-replies
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 에이전트 답 읽기, en: Reading agent answers }
goal:
  ko: 사용자는 에이전트의 답을 한 차례에 하나로 읽고, 과정은 필요할 때만 펼치며, 답 속 링크로 그 대화 · 피드백 · PR · 파일에 바로 간다.
  en: The user reads an agent's answer as one block per turn, opens the process only when needed, and goes straight to the conversation, feedback item, pull request or file a link in the answer names.
summary:
  ko: 한 차례의 답은 카드 하나로 묶이고, 생각과 도구를 쓴 과정은 한 줄로 접힙니다. 수식 · 표 · 인용 · 제목 · 코드를 그리고, 대화 id · 피드백 키 · PR 번호 · 저장소 경로는 갈 곳 기호가 붙은 링크가 됩니다.
  en: A turn's answer is gathered in one card, and the thinking and tool steps fold into one line. Math, tables, quotes, headings and code are drawn, and conversation ids, feedback keys, pull request numbers and repository paths become links marked with where they go.
code:
  - apps/web/src/AgentChatItems.tsx
  - apps/web/src/AgentAskCards.tsx
  - apps/web/src/AgentAskFrame.tsx
  - apps/web/src/AgentAnswer.tsx
  - apps/web/src/AgentScreenCard.tsx
  - apps/web/src/AgentScreenQuiz.tsx
  - apps/server/src/agentScreenCard.ts
  - apps/web/src/AgentTurnNotes.tsx
  - apps/web/src/ChatWorking.tsx
  - apps/web/src/ToolName.tsx
  - packages/core/src/tool-names.ts
  - apps/web/src/AppLinkText.tsx
  - apps/web/src/appLinks.ts
  - apps/web/src/repoPaths.tsx
  - apps/web/src/appFiles.tsx
  - apps/server/src/appChatFiles.ts
  - apps/web/src/chatOpen.tsx
  - apps/web/src/ChatOpenHost.tsx
  - apps/web/src/linkMark.tsx
  - apps/web/src/styles/parts/link-chip.css
  - apps/server/src/agentItems.ts
  - apps/server/src/agentRelay.ts
  - apps/web/src/CodeBlock.tsx
  - apps/web/src/chatPlace.ts
  - apps/web/src/chatSelection.ts
  - apps/web/src/copyMarkdown.ts
---
<!-- ko -->
- Codex가 자동 압축을 마치면 대화에 「앞 내용을 압축해 이어 갑니다」가 표시됩니다. 연결부가 압축 전후의 토큰 수를 보내지 않으면 숫자는 생략합니다.
- **한 차례에 답 하나**(12/2): 한 차례가 끝나면 마지막 도구 뒤의 글을 모두 카드 하나에 묶습니다. 카드 아래 첫 줄에는 늘 「복사」(카드의 원문 Markdown, 폰에서도)와 걸린 시간 · 컨텍스트가 있습니다. 그 앞 도구 사이에 쓴 짧은 글은 「과정」 줄 안에 「중간 보고」로 접히고, 과정 요약에 「중간 보고 n」이 붙습니다. 아직 도는 차례의 글은 쓰는 대로 보이다가 차례가 끝나면 묶입니다.
- **도구 사이의 긴 글**(2027-01-02): Claude Opus 5.5부터는 도구 사이에 쓴 글이 한두 문장보다 길면 Claude가 원문 대신 줄인 요약을 보냅니다. 앱은 이 요약을 에이전트의 글로 쓴 차례대로 남깁니다. 원문은 앱에 오지 않습니다. 이 글을 가르는 표시는 Claude Code가 붙입니다. 표시가 없으면 「생각」으로 남습니다.
- **고르기와 복사**(12/29): 대화 줄에서 끌어 고르면 옆 칸이나 입력란으로 나가도 대화 줄 안의 글만 고릅니다. 대화 줄을 누른 뒤의 `⌘A`도 그 대화 줄만 고릅니다. 고른 글을 복사하면 목록의 - 와 번호, 굵게, 코드, 수식, 표, 인용이 원문처럼 Markdown으로 남습니다. 항목 하나나 코드 하나의 안에서 고르면 그 글만 복사합니다. 서식을 받는 앱에는 서식으로 붙습니다. 기록과 피드백의 글도 같게 복사됩니다.
- **고친 노트로 가기**(12/28): 그 차례에 노트를 고쳤으면 답 아래 둘째 줄에 「노트 n」과 고친 노트의 링크가 있습니다. 연구노트와 개념노트가 같습니다. 앱이 대화의 기록에서 찾아 붙이므로 에이전트는 따로 적지 않습니다. 본문에 이미 링크된 노트도 빠지지 않습니다. 줄은 펼친 채 시작하고 그 자리에서 접습니다. 링크를 누르면 가운데에 노트가 열립니다. 대화가 오른쪽 사이드바에 있으면 대화는 그대로 있습니다. 다른 자리의 대화면, 검토할 고침이 남은 노트는 오른쪽에 「수정 검토」 칸을 함께 엽니다. 막힌 고침은 세지 않습니다. 앱 고치기 대화에는 그 자리에 「변경사항 n」이 있습니다.
- **중앙이 전한 말**(11/30): 중앙이 하위 대화에 보낸 말은 사용자의 지시와 같은 모양에 「중앙이 전함 · 시각」을 달아, 사용자가 한 말과 구별됩니다.
- **댓글로 온 말**(12/28): 「수정 검토」의 댓글로 온 말에는 위에 노트 이름과 제안 번호, 그 제안으로 가는 링크가 있고, 말풍선 안에 그 문단이 있습니다([내 문단에 대한 제안](#/about/common/suggestions)).
- **과정**(11/20): 에이전트가 생각하고 도구를 쓴 과정은 「과정 3–5 · 12초 동안 일함 · 읽기 3번 ›」 한 줄로 접혀 있습니다. 펼치면 그 자리에서 시각과 함께 한 줄씩 보이고, 줄을 다시 누르면 도구 내용이나 생각이 보입니다.
- **도구 이름**(12/27): 과정, 「작업 중」 줄, 허락 카드, 백그라운드 일에는 도구가 하는 일이 화면의 말로 보입니다(「노트 읽기」, 「저장소 상태 보기」, 「명령」). 가리키면 코드 이름이 보입니다. 다른 MCP 서버의 도구는 코드 이름으로 보입니다. 과정 요약의 「읽기 n번」은 읽기만 하는 도구를 모두 셉니다. 에이전트가 부르는 코드 이름은 「대상_동작」 순서입니다(`note_read`, `repo_status`). 전의 이름(`read_note`)은 도구 목록에 없지만, 그 이름으로 불러도 같은 도구가 돌고 허락 판정도 같습니다. 지난 대화에 남은 전의 이름도 같은 화면 이름으로 보입니다.
- **「작업 중」 줄**(12/26): 에이전트가 일하는 동안 입력란 바로 위에 「작업 중 · 지금 하는 일 · 걸린 시간」 한 줄이 있습니다. 대화를 위로 올려 읽어도 보입니다. 하는 일은 지금 도는 도구와 그 요약, 「답 쓰는 중」, 「생각하는 중」, 「앞 내용을 압축하는 중」 가운데 하나입니다. 1분 넘게 바뀐 것이 없으면 「마지막 변화 3분 전」이 붙습니다. 오래 걸리는 명령은 도는 동안 소식이 없으므로 이 글은 고장이라는 뜻이 아닙니다. 점은 천천히 깜박이고, 컴퓨터에서 움직임 줄이기를 켜면 깜박이지 않습니다.
- **화면으로 보이기**(12/29, 명세 176): 설명이나 작업물을 화면으로 보여 달라고 하면, 에이전트가 답 안에 한 장씩 넘기는 카드를 놓습니다. 한 장에는 자료 하나(작업물, 그림, PDF, 슬라이드의 한 장), 제목, 글, 근거가 들어갑니다. ‹ › 단추나 ← → 키로 넘기고, 「크게 보기」로 대화를 옆에 둔 채 봅니다. 에이전트는 넣을 것만 고르고 배치는 앱이 합니다. 있는 자료를 가리키므로 새 파일이 생기지 않고, 작업물이 바뀌면 카드에도 새 판이 보입니다. 프로젝트와 지식 라이브러리의 대화에서 됩니다. 다른 컴퓨터에서 이 대화를 열면 카드는 보이지 않습니다.
- **문제**(12/29, 명세 176): 배운 것을 문제로 내 달라고 하면 그 카드에 문제가 한 장에 하나씩 놓입니다. 선택지를 고르거나 짧은 답을 적습니다. 정답 · 해설 · 근거는 답한 뒤에만 보입니다. 문제가 나온 차례부터의 「생각」도 답할 때까지 감추므로, 답하지 않고 힌트를 물어도 「과정」에 정답이 보이지 않습니다. 다만 에이전트가 문제를 만드는 동안, 카드가 놓이기 전에 펼친 「과정」에는 그 차례의 생각이 보입니다. 대화가 400줄을 넘어 앞줄이 잘려도, 답하지 않은 문제와 맞음 · 틀림을 정하지 않은 짧은 답은 남습니다. 고르기는 앱이 채점하고, 짧은 답은 모범 답과 견주어 사용자가 「맞음」이나 「틀림」을 누릅니다. 답은 카드에 남고 한 번만 할 수 있습니다. 에이전트에게는 저절로 가지 않고, 「대화에 첨부」를 누르면 문제와 내 답이 입력란에 붙습니다. 에이전트는 부탁받을 때만 문제를 내고, 문제마다 근거를 답니다.
- **그리기**: 수식은 그려서 보입니다. 글 안의 `$…$` · `\(…\)`는 그 자리에, `$$…$$` · `\[…\]`는 가운데 한 줄로 그립니다(여러 줄도, 10/28). `$` 바로 안쪽이 공백이거나 닫는 `$` 뒤가 숫자면 수식이 아니라 글로 둡니다(돈 · 셸 변수, 12/31). 마크다운 표는 표로 그리고, 넓으면 폭 안에 맞춰 칸 안에서 줄을 바꿉니다(12/2. 칸이 7개를 넘는 표만 옆으로 넘김). `> `로 시작한 줄은 인용으로 보입니다(12/2). 번호 목록은 하위 항목이나 빈 줄이 끼어도 이어서 1, 2, 3으로 셉니다(11/19). `# ` · `## ` · `### `로 시작한 줄은 굵은 제목으로, 백틱으로 감싼 글은 코드로 보입니다(11/19). 메모 · 코멘트도 같습니다.
- **링크**: `[이름](#/…)` 링크는 새 창이 아니라 앱 안에서 그 화면으로 가고, 가리키면 갈 곳이 보입니다. 주소가 이미 그 화면인데 대화나 PDF 탭이 가리고 있어도, 누르면 그 화면이 다시 보입니다(12/23). 작업물 · 파일 링크와 저장소 경로(`workbench/…md`)는 대화를 옆에 둔 채 엽니다(12/22). 그 프로젝트의 오른쪽 사이드바에서 누르면 가운데 탭으로, 에이전트 화면 · 홈 · 다른 프로젝트 · 폰에서 누르면 크게 봅니다. 크게 본 창의 왼쪽은 그것, 오른쪽은 이 대화입니다. 같은 답의 것은 ← →로 넘기고, Esc · ×로 보던 자리에 돌아옵니다. 위 줄 「탭으로 열기」는 프로젝트의 가운데 탭으로 옮기고 이 대화를 오른쪽 사이드바에 둡니다. 기다림인 작업물이면 그 왼쪽의 체크 단추로 확인함으로 표시합니다. 에이전트는 화면 가는 길을 글로 적지 않고 이 링크로 답합니다. `#/register?title=…&parent=…&goal=…`는 제목 · 만들 곳 · 목표가 채워진 등록 창을 열고, 만들기는 사용자가 누릅니다(12/14 피드백 14:44). 지식 라이브러리 대화는 개념노트를 `#/library/t/<id>`로 적습니다. 예전 답에 적힌 `#/r/_library/c/<id>`도 그 개념노트를 엽니다(12/29).
- **앱 고치기 대화의 파일 경로**(12/23): 글 속 파일 경로가 파일 칩이 되고, 누르면 이 대화를 옆에 둔 채 그 파일을 크게 엽니다. 백틱으로 감싸지 않은 경로, 붙여넣은 절대 경로, 줄 번호가 붙은 경로(`a.tsx:12`)도 됩니다. 보낸 지시의 파일 · 시안 첨부 칩도 눌러 엽니다. 입력란의 `@`는 그 대화의 작업 폴더에 있는 파일을 붙입니다(작업 폴더가 아직 없는 새 대화에서는 안 됩니다). 앱은 그 대화의 작업 폴더에서 먼저 찾고, 없으면 앱 저장소의 지금 파일에서 찾습니다. 다른 앱을 고치는 대화는 작업 폴더에서만 찾습니다. git이 빼는 파일과 비밀이 든 파일은 링크가 되지 않습니다. 줄 번호 자리로 옮겨 가지는 않습니다. 중앙 대화의 경로는 어느 저장소의 것인지 알 수 없어 글로 둡니다.
- **대화 안 링크**(11/20): 중앙 · 하위 대화의 글에 나온 대화 id(`2026-11-19-10ac153f`, 아는 대화면 `10ac153f`만), 피드백 항목 키(`2026-11-19 12:14 에이전트`), PR 번호(`#488`)는 링크가 됩니다. 대화 id의 날짜는 이 컴퓨터 시간대의 날짜입니다(11/30). 대화 링크는 id 대신 그 대화의 이름으로 보입니다. 파일 경로 속 폴더 이름인 대화 id는 링크가 되지 않고 경로 그대로 보입니다(12/26). 대화 id는 그 대화로, 피드백 키는 피드백 화면에서 그 항목을 펼쳐 처리 기록 · 답까지, PR 번호는 GitHub의 그 PR로 갑니다. 중앙과 앱을 고치는 대화에서는 PR 번호에 마우스를 올리면 그 PR의 제목이 보입니다(2027-01-01). 중앙은 하위 대화 · 피드백을 말할 때 이 꼴로 적고 무엇인지(대화 · 피드백 · PR) 함께 밝힙니다.
- **논문 링크**(12/23): 대화에 나온 arXiv 논문 주소와 doi.org 주소는 앱의 논문 화면을 엽니다. 라이브러리에 있는 논문이면 그 논문을, 없으면 넣기 전 읽기 화면을 엽니다. 링크를 눌러도 논문은 라이브러리에 들어가지 않습니다. 주소를 그대로 적은 링크는 번호(`arXiv:…` · `doi:…`)로 보입니다. 외부로 가는 버튼은 논문 화면 머리줄에 있습니다. arXiv의 검색 · 목록 주소, 출판사 사이트, 기사 · 블로그 · 영상은 외부로 엽니다.
- 링크는 코드 글씨가 아니라 갈 곳의 색 칩이고, 앞에 갈 화면의 작은 기호가 붙어 코드와 갈립니다(12/2 기호, 12/22 색 칩). 비슷한 일을 하는 곳은 같은 색입니다: 대화 · 피드백은 보라, 원고 · 개념노트 · 문헌노트 · 논문 · 자료 · 작업물은 초록, 지시 · 기록 · 흐름은 호박, 그 밖의 앱 화면(소개 · 설정 등)은 무채색 칩입니다. 기호는 작업 화면 탭의 것과 같습니다(대화 반짝이, 피드백, 원고, 개념노트, 문헌노트, 파일, 지시, 기록, 흐름, 그 밖 →). 웹 주소와 GitHub PR처럼 앱 밖으로 가는 링크는 칩이 아니라 파랑 밑줄 글이고 끝에 ↗ 기호가 하나 붙습니다. 웹 링크의 이름에 PR 번호 · 대화 id · 피드백 키 · 주소가 있어도 그 글은 따로 링크가 되지 않고, 누르면 링크에 적힌 주소로 갑니다(12/23).
- **파일 칩**(12/23): 대화와 기록의 글 속 저장소 파일은 노트 본문과 같은 흰 칩입니다. 파일 종류 기호와 파일 이름만 보이고, 가리키면 전체 경로가 보입니다. 색은 기호에만 있습니다: 코드 · 설정 청록, 문서 초록, 자료 · 그림 자주, 그 밖 무채색. 긴 이름은 …으로 줄고 확장자는 남습니다. 한 글에 이름이 같은 파일이 둘이면 위 폴더가 붙습니다. 줄 번호와 사람이 붙인 링크 이름은 그대로 보입니다. 앞 폴더를 줄여 적은 경로(`routes/a.ts`)도 이름이 같은 파일이 하나뿐이면 칩이 되고, 가리키면 전체 경로가 보입니다. 줄여 적은 경로에는 「옮김」이 붙지 않습니다. 칩은 바로 앞의 여는 괄호와 같은 줄에 있습니다.
- **피드백 처리 기록 줄**(11/23): 어느 피드백(시각 · 화면 › 부분)인지와 상태가 적혀, 피드백 화면이 묶음 대화를 항목별로 나눠 보입니다.
- 할 일은 지금 하는 일 한 줄로 보이고, 누르면 목록이 펼쳐집니다. 대화가 끝나거나 멈추면 하는 중이던 단계도 「남음」으로 보입니다(12/26). 계획과 사용자의 지시도 복사할 수 있습니다.
- 위로 올려 읽는 동안에는 새 줄이 와도 그 자리에 있고, 「↓ 최신으로」로 내려갑니다. 앞줄이 잘리거나 과정으로 접혀도 읽던 줄을 지킵니다(12/28).
- 맨 아래를 보고 있으면 사용자가 위로 올릴 때까지 맨 아래에 있습니다. 입력란이나 「작업 중」 줄의 높이가 바뀌어도, 다른 화면을 보는 사이 새 줄이 와도 같습니다. 맨 아래에서 과정을 펼치면 누른 줄이 그 자리에 있습니다(12/28).
- **마지막으로 보던 자리**(12/26): 대화를 다시 열면 마지막으로 보던 자리에서 시작합니다. 맨 아래까지 본 대화와 처음 여는 대화는 맨 아래에서, 위로 올려 읽던 대화는 읽던 줄에서 열리고 「↓ 최신으로」가 보입니다. 수식이나 그림이 늦게 떠서 줄이 길어져도 그 자리를 지킵니다. 앱을 새로 고쳐도 남고, 이 브라우저에만 최근 100개 대화까지 둡니다. 대화에서 그림을 눌러 크게 보면 옆 대화는 그 그림이 있던 줄에서 시작합니다.
### 목적
- 긴 차례에서도 에이전트의 결론을 바로 찾고, 답에 나온 대화 · 피드백 · PR · 파일로 바로 갑니다.
### 의도
- 결론은 한 카드에, 과정은 접힌 한 줄에 둡니다. 답 속의 이름은 글이 아니라 갈 곳으로 이어집니다.
### 종결 조건
- 사용자는 에이전트 답을 실제 연구에 쓴다.
- 사용자는 과정을 펼치지 않고도 한 차례의 결론을 읽는다.
- 사용자는 답 속 대화 id · 피드백 키 · PR 번호 · 저장소 경로를 눌러 그곳에 간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 과정을 늘 펼쳐 보는 편이 낫다고 판단할 때.
### 지킬 것
- 링크는 코드 글씨로 보이지 않습니다. 앱 안 링크는 갈 곳 기호와 색 가족 칩(저장소 파일은 종류 기호의 흰 칩), 앱 밖 링크는 파랑 밑줄과 ↗로 코드와 갈립니다.
- 같은 색 가족에는 비슷한 일을 하는 곳만 둡니다. 가족 하나에는 한 색만 씁니다.
- 중앙이 전한 말은 사용자가 한 말과 구별되게 보입니다.
- 위로 올려 읽는 동안 새 줄이 와도 읽는 자리를 옮기지 않습니다.
### 결정
- **피드백 항목 옆에 맡은 에이전트 대화를 붙인다.** (2026-11-23)
  - 출처: #663
- **답을 한 차례에 카드 하나로 묶고, 늘 보이는 복사 · 인용 · 넓은 표 · 앱 안 링크를 둔다.** (2026-12-02)
  - 출처: #980
- **글 속 링크를 갈 곳의 색 가족 칩으로 한다: 소통 보라 · 연구 글 초록 · 일 호박 · 그 밖 무채색, 앱 밖은 파랑 밑줄.** (2026-12-22)
  - 까닭: 링크가 갈 곳을 색으로 바로 읽고, 웹 링크와 앱 안 링크를 가른다. 「비슷한 기능은 비슷한 색」 「외부 웹 링크들은 비슷한 색」 「가에서 구분이 더 확실해야」
  - 다시 볼 때: 칩 색이 상태 색(연결 초록 · 주의 노랑)과 헷갈린다는 말이 나올 때.
  - 출처: 사용자 결정(12/22 시안 카드에서 가′ 「가족마다 한 색」을 고름)
  - 바꾼 것: 12/2 결정 「답 · 기록 글 속 링크를 코드 글씨 대신 갈 곳 기호와 밑줄 글로 한다」(#989). 기호는 그대로 두고 밑줄 글을 색 칩으로 바꿈. 12/27부터 노트 본문의 개념노트 링크와 연결 노트 같은 목록도 같은 칩을 씀(소개 「값과 부품」의 칩 규칙)
- **앱 고치기 대화의 파일 경로도 프로젝트 대화처럼 대화를 옆에 둔 채 연다. 붙여넣은 경로와 첨부 칩도 연다.** (2026-12-23)
  - 까닭: 프로젝트 대화의 경로만 열려 방식이 갈렸다. 「직접 치는 것보다 경로를 복사하거나 첨부하거나 호출하는 일이 더 잦다」
  - 다시 볼 때: 링크가 너무 많아 답을 읽기 어렵다는 말이 나올 때.
  - 출처: 피드백 12/18 23:17 (12/23 시안을 보고 진행)
- **대화의 논문 링크는 외부가 아니라 앱의 논문 화면으로 연다. 저절로 라이브러리에 넣지는 않는다.** (2026-12-23)
  - 까닭: 논문은 라이브러리에서 보고, 라이브러리가 외부와 이어지게 한다.
  - 다시 볼 때: 출판사 본문을 보려고 늘 한 번 더 누르게 되어 번거롭다는 말이 나올 때.
  - 출처: 피드백 12/23 00:59 (12/23 시안 카드에서 A를 고름)
- **대화와 기록의 글 속 저장소 파일도 노트 본문처럼 이름만 적힌 흰 칩으로 한다. 색은 종류 기호에만 둔다.** (2026-12-23)
  - 까닭: 긴 경로 대신 파일 이름만 읽고, 코드와 문서를 기호로 가른다. 같은 파일이 화면마다 다르게 보이지 않게 한다.
  - 다시 볼 때: 이름만으로 어느 파일인지 알기 어렵다는 말이 나올 때.
  - 출처: 피드백 12/16 17:45 (12/23 시안 카드에서 종이 윤곽을 지운 안을 고름)
  - 바꾼 것: 12/22 결정 「글 속 링크를 갈 곳의 색 가족 칩으로 한다」에서 저장소 파일만 초록 칩에서 흰 칩으로 바꿈
- **「작업 중」 줄을 대화 끝에서 입력란 바로 위로 옮기고, 지금 하는 일과 걸린 시간을 보인다.** (2026-12-26)
  - 까닭: 글과 점이 차례가 끝날 때까지 그대로라 일이 나아가는지 멈췄는지 알 수 없었고, 위로 올려 읽으면 보이지 않았다.
  - 다시 볼 때: 입력란 위의 줄이 많아 대화 칸이 좁다는 말이 나올 때.
  - 출처: 피드백 12/25 18:58 (12/26 시안에서 A를 고름)
- **대화에는 도구의 코드 이름 대신 하는 일의 이름을 보인다. 코드 이름은 가리킬 때만 보인다.** (2026-12-27)
  - 까닭: 코드 이름만으로는 무엇을 하는지 알기 어려웠다. 「대화 목록에 뜰때도 쉽게 알 수 있도록 도구 이름이 직관적이고 정돈 되면 좋겠어」
  - 다시 볼 때: 이름만으로 어느 도구인지 알기 어렵다는 말이 나올 때.
  - 출처: 사용자 결정(12/27 시안 카드에서 A를 고름)
- **고친 노트의 링크는 앱이 답 아래에 붙인다. 첫 줄은 늘 보이는 정보이고, 나머지 줄은 접고 펼친다.** (2026-12-28)
  - 까닭: 답이 「노트를 썼습니다」라고만 하면 그 노트를 찾아가야 했다. 「앱이 이러면 링크로 잡거나, 링크추천을 해주면 편할 것 같아」 「에이전트는 토큰을 최대한 안쓰면 좋겠어」 「사용자가 관심있는 것은 노트지 수정검토 페이지는 아닌 것 같아」
  - 다시 볼 때: 노트를 많이 고친 차례에서 줄이 너무 길다는 말이 나올 때.
  - 출처: 피드백 12/28 10:47 (시안을 보고 진행)
- **설명과 작업물은 에이전트가 고른 내용을 앱의 정해 둔 부품으로 그려 답 안의 카드로 보인다.** (2026-12-29)
  - 까닭: HTML 파일을 통째로 쓰면 토큰이 많이 들고 모양이 앱과 달라진다. 정해 둔 부품이면 모든 에이전트의 카드가 같은 모양이다.
  - 다시 볼 때: 두 주 써 본 뒤, 부품으로 안 되어 HTML로 만든 화면을 보고.
  - 출처: 명세 176 (결정 카드에서 「승인하고 문제까지 만들기」를 고름)

<!-- en -->
- When Codex finishes automatic compaction, the conversation shows “Compacted earlier messages to keep going”. Token counts appear only when reported.
- **One answer per turn** (12/2): when a turn ends, all text after the last tool is gathered in one card. The first line under the card always has Copy (the card's Markdown source, on a phone too) with the time taken and the context. Short text written between earlier tools folds into the Process line as "Interim notes", and the process summary gets "Interim notes n". Text of a turn still running shows as it is written and is gathered when the turn ends.
- **Long text between tools** (2027-01-02): since Claude Opus 5.5, when text written between tools is longer than a sentence or two, Claude sends a shortened summary instead of the original. The app keeps this summary as the agent's text, in the order it was written. The original does not reach the app. Claude Code adds the mark that tells this text apart. Without the mark it stays under Thinking.
- **Selecting and copying** (12/29): a selection dragged from the conversation lines takes only text in those lines, even when the pointer leaves for a side pane or the input box. `⌘A` after a click in the lines also selects only those lines. Copied text keeps list marks and numbers, bold, code, math, tables and quotes as Markdown, as in the source. Text selected inside one list item or one piece of code is copied without marks. An app that takes formatting gets formatting. Text in records and feedback copies the same way.
- **Going to the edited notes** (12/28): when the turn edited notes, the second line under the answer has "Notes n" and links to those notes. Research notes and concept notes work the same. The app finds them in the conversation's record, so the agent writes nothing extra. A note already linked in the text is listed too. The line starts open and folds in place. A link opens the note in the center. A conversation in the right sidebar stays where it is. From a conversation anywhere else, a note with edits left to review also opens the "Edit review" panel on the right. A refused edit is not counted. A conversation that changes the app has "Changes n" there instead.
- **Messages passed on by Central** (11/30): a message Central sent to a sub-conversation looks like the user's own message and carries "Passed on by Central · time", so it is told apart from what the user said.
- **Messages that came as comments** (12/28): a message from a comment in "Edit review" has the note name, the suggestion number and a link to that suggestion above it, and the paragraph inside the bubble ([Suggestions on your paragraphs](#/about/common/suggestions)).
- **Process** (11/20): the agent's thinking and tool steps fold into one line, "Process 3–5 · worked 12 s · read 3 times ›". Opened, it shows one line per step with the time, and clicking a line again shows the tool content or the thinking.
- **Tool names** (12/27): the process, the working line, permission cards and background work show what a tool does in the words of the screen ("Read note", "View repository status", "Command"). Hovering shows the code name. Tools of other MCP servers show their code name. "n reads" in the process summary counts every tool that only reads. The code names that agents call put the object first and the action second (`note_read`, `repo_status`). The earlier names (`read_note`) are not in the tool list, but a call with one runs the same tool under the same permission checks. Earlier names in past conversations show the same screen name.
- **Working line** (12/26): while the agent works, one line right above the input shows "Working · what it does now · time taken". It stays in view when you scroll up. What it does now is the running tool with its summary, "Writing the answer", "Thinking" or "Compacting earlier messages". After a minute with no change, "last change 3 min ago" is added. A long command sends no news while it runs, so this does not mean a fault. The dot pulses slowly, and stays still when the computer asks for reduced motion.
- **Show as a screen** (12/29, spec 176): ask the agent to show an explanation or outputs on a screen, and it puts a card you page through in its answer. A page holds one material (an output, a picture, a PDF, or one slide), a title, text and sources. Move with the ‹ › buttons or the ← → keys, and Enlarge shows it with the conversation beside it. The agent picks only the content; the app does the layout. The card points at existing material, so no new file is made, and when an output changes the card shows its new version. It works in conversations of a project and of the knowledge library. On another computer the conversation shows without the card.
- **Questions** (12/29, spec 176): ask for questions on what you studied, and the card holds one question a page. Pick a choice or write a short answer. The right answer, the explanation and the sources show only after you answer. "Thinking" is also hidden from the turn with the question until you answer, so asking for a hint first does not show the answer in the process. But while the agent is still making the questions, before the card appears, an opened process shows the thinking of that turn. When a conversation passes 400 lines and its earlier lines are cut, a question without an answer and a short answer not yet marked stay. The app marks choices; for a short answer you compare with the model answer and press Right or Wrong. Answers stay on the card and can be given once. They do not go to the agent by themselves: Attach to chat puts the question and your answer in the input box. The agent makes questions only when asked, and every question has a source.
- **Drawing**: math is drawn. `$…$` and `\(…\)` are drawn in place, `$$…$$` and `\[…\]` on a centered line of their own (multi-line too, 10/28). With a space just inside a `$`, or a digit right after the closing `$`, it stays text (prices, shell variables, 12/31). Markdown tables are drawn as tables; a wide table fits the width and wraps inside cells (12/2; only tables with more than 7 columns scroll sideways). Lines starting with `> ` show as quotes (12/2). Numbered lists keep counting 1, 2, 3 across sub-items and blank lines (11/19). Lines starting with `# `, `## ` or `### ` show as bold headings and text in backticks as code (11/19). Memos and comments work the same.
- **Links**: a `[name](#/…)` link goes to that page inside the app, not a new window, and hovering shows where it goes. When the address is already that page but a conversation or PDF tab covers it, pressing the link shows the page again (12/23). Links to outputs and files, and repository paths (`workbench/…md`), open with the conversation beside them (12/22). From the right sidebar of that project they open as a tab in the center; from the agent page, home, another project or a phone they open large. The large view has the item on the left and this conversation on the right. ← → page through the items of the same reply, and Esc or × returns to where the user was. "Open in a tab" in the top row moves the item to a tab in the project and puts this conversation in the right sidebar. For a waiting output, the check button to its left marks it checked. Agents answer with these links instead of describing the way to a page. `#/register?title=…&parent=…&goal=…` opens the registration form with title, location and goal filled in; the user presses Create (12/14 feedback 14:44). A knowledge library conversation links a concept note as `#/library/t/<id>`. The `#/r/_library/c/<id>` links in earlier replies open that concept note too (12/29).
- **File paths in app-fix conversations** (12/23): a file path in the text becomes a file chip, and clicking it opens the file large with this conversation beside it. Paths without backticks, pasted absolute paths and paths with a line number (`a.tsx:12`) work too. File and mockup chips on a sent message also open. `@` in the input box attaches files from that conversation's work folder (not in a new conversation, which has no work folder yet). The app looks in the conversation's work folder first, then in the current files of the app repository. A conversation that fixes another app looks only in its work folder. Files that git ignores and files that hold secrets do not become links. The view does not jump to the line number. Paths in Central stay text, because the app cannot tell which repository they belong to.
- **Links in conversations** (11/20): in Central and sub-conversation text, conversation ids (`2026-11-19-10ac153f`, or just `10ac153f` for a known one), feedback item keys (`2026-11-19 12:14 에이전트`) and PR numbers (`#488`) become links. The date in a conversation id is the date in this computer's time zone (11/30). A conversation link shows the conversation's name instead of the id. A conversation id that is a folder name inside a file path does not become a link; the path stays as written (12/26). A conversation id goes to that conversation, a feedback key opens that item on the Feedback page with its handling record and answer, and a PR number goes to that pull request on GitHub. In Central and app-fixing conversations, hovering a PR number shows the title of that pull request (2027-01-01). Central writes sub-conversations and feedback in this form and says what each is (conversation, feedback, PR).
- **Paper links** (12/23): an arXiv paper address or a doi.org address in a conversation opens the paper screen of the app. A paper in the library opens as that paper; any other paper opens in the read-before-adding screen. Clicking the link does not add the paper to the library. A bare address shows as its number (`arXiv:…`, `doi:…`). The buttons that leave the app are in the header row of the paper screen. arXiv search and list addresses, publisher sites, articles, blogs and videos open outside the app.
- Links are colored chips for where they go, not code type, with a small mark of the target page in front, so they are told apart from code (12/2 marks, 12/22 color chips). Places that do similar work share a color: conversations and feedback are violet; manuscripts, concept notes, literature notes, papers, materials and outputs are green; instructions, records and flows are amber; other app pages (About, Settings and so on) are neutral chips. The marks are the same as on workspace tabs (sparkle for conversations, feedback, manuscript, concept note, literature note, file, instruction, record, flow, → for others). Links that leave the app, such as web addresses and GitHub pull requests, are blue underlined text with one ↗ mark at the end instead of chips. A PR number, conversation id, feedback key or address inside the name of a web link does not become a link of its own; clicking goes to the address written in the link (12/23).
- **File chips** (12/23): a repository file in conversation or record text is the same white chip as in a note body. It shows only the file type mark and the file name, and hovering shows the full path. Only the mark has color: teal for code and settings, green for documents, magenta for data and pictures, neutral for the rest. A long name is shortened with … and keeps its extension. When two files in one text have the same name, the parent folder is added. Line numbers and link names a person wrote show as they are. A path with its leading folders left out (`routes/a.ts`) also becomes a chip when only one file has that name, and hovering shows the full path. Such a path does not get "Moved". A chip stays on the same line as the opening bracket right before it.
- **Feedback handling lines** (11/23) name the feedback (time · screen › part) and its state, so the Feedback page can split a bundled conversation by item.
- To-dos show as one line, the current one, and open to the full list. When the conversation ends or stops, a step that was in progress shows as "Left" (12/26). Plans and the user's messages can be copied too.
- While the user scrolls up to read, new lines do not move them, and "↓ Latest" takes them down.
- At the end of a conversation, the view stays at the end until the user scrolls up, also when the input or the working line changes height or new lines come while another screen is shown. Opening steps at the end keeps the pressed line in place. While scrolled up, the line being read stays even when the first lines are cut or lines fold into steps (12/28).
- **Last place read** (12/26): a conversation reopens where the user last was. One read to the end, or opened for the first time, opens at the end. One left while scrolled up opens at the line being read, with "↓ Latest" shown. The place holds when math or pictures load late and lines grow. It survives a reload and is kept in this browser only, for the latest 100 conversations. When a picture in a conversation is opened large, the conversation beside it starts at the line with that picture.
### Purpose
- Find the agent's conclusion at once even in a long turn, and go straight to the conversations, feedback, pull requests and files an answer names.
### Intent
- The conclusion sits in one card and the process in one folded line. Names in an answer lead to the place, not only to text.
### Done when
- The user actually uses agent answers in their research.
- The user reads the conclusion of a turn without opening the process.
- The user clicks a conversation id, feedback key, PR number or repository path in an answer and arrives there.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to always see the process open.
### Keep
- Links never show in code type. In-app links are told apart from code by a mark of where they go and a color-family chip (a repository file is a white chip with its type mark), links that leave the app by blue underline and ↗.
- A color family holds only places that do similar work, and one family uses one color.
- Messages passed on by Central are told apart from what the user said.
- New lines never move the user's reading position while they scroll up.
### Decisions
- **The agent conversation that handled a feedback item is shown next to it.** (2026-11-23)
  - Source: #663
- **An answer is one card per turn, with Copy always shown, quotes, wide tables and in-app links.** (2026-12-02)
  - Source: #980
- **Links in text become color-family chips for where they go: talk violet, research writing green, work amber, others neutral; links that leave the app are blue underlined.** (2026-12-22)
  - Why: color tells at once where a link goes, and web links stand apart from in-app links: "similar features in similar colors", "external web links in a similar color", "A should separate more clearly".
  - Revisit when: someone finds the chip colors confused with status colors (connected green, caution yellow).
  - Source: user decision (12/22, picked A′ "one color per family" on the mockup card)
  - Replaces: the 12/2 decision "Links in answers and records show a mark of where they go and underlined text instead of code type" (#989). The marks stay; underlined text becomes color chips. From 12/27, concept note links in note bodies and lists such as linked notes use the same chip (the chip rule in About, "Values and components")
- **File paths in app-fix conversations also open beside the conversation, as in project conversations. Pasted paths and attachment chips open too.** (2026-12-23)
  - Why: only paths in project conversations opened, so the two worked differently. "I copy, attach or call up a path more often than I type it."
  - Revisit when: someone finds a reply hard to read because it has too many links.
  - Source: feedback 12/18 23:17 (approved 12/23 on the mockup)
- **Paper links in conversations open the paper screen of the app, not an outside page. They never add the paper to the library by themselves.** (2026-12-23)
  - Why: papers are read in the library, and the library connects to the outside.
  - Revisit when: someone finds the extra click to reach the publisher's text a burden.
  - Source: feedback 12/23 00:59 (picked A on the mockup card, 12/23)
- **A repository file in conversation and record text is a white chip with only its name, as in a note body. Only the file type mark has color.** (2026-12-23)
  - Why: the user reads a file name instead of a long path, and the mark tells code from documents. The same file looks the same on every screen.
  - Revisit when: someone finds it hard to tell which file a name means.
  - Source: feedback 12/16 17:45 (picked the version without the paper outline on the mockup card, 12/23)
  - Replaces: in the 12/22 decision on color-family chips, only repository files change from a green chip to a white chip
- **The working line moves from the end of the conversation to right above the input, and shows what the agent does now and the time taken.** (2026-12-26)
  - Why: the text and the dot stayed the same until the turn ended, so the user could not tell progress from a stall, and scrolling up hid the line.
  - Revisit when: someone finds that the lines above the input leave too little room for the conversation.
  - Source: feedback 12/25 18:58 (picked A from the mockups, 12/26)
- **A conversation shows what a tool does instead of its code name. The code name shows only on hover.** (2026-12-27)
  - Why: the code name alone did not tell what the tool does. "I want the tool names to be intuitive and tidy, so they are easy to understand in the conversation too"
  - Revisit when: someone finds it hard to tell which tool a name stands for.
  - Source: user decision (picked A on the mockup card, 12/27)
- **The app puts links to the edited notes under the answer. The first line is information that always shows, and every other line folds and unfolds.** (2026-12-28)
  - Why: when an answer only said "I wrote the note", the user had to go and find it. "It would be handy if the app caught this as a link or suggested one", "I want the agent to use as few tokens as possible", "What the user cares about is the note, not the edit review page"
  - Revisit when: someone finds the line too long after a turn that edits many notes.
  - Source: feedback 12/28 10:47 (approved from the mockups)
- **Explanations and outputs appear as a card inside the answer: the agent picks the content and the app draws it with fixed parts.** (2026-12-29)
  - Why: writing a whole HTML file costs many tokens and looks different from the app. With fixed parts, cards from every agent look the same.
  - Revisit when: after two weeks of use, looking at the screens that still had to be made as HTML.
  - Source: spec 176 (picked "Approve and build questions too" on the decision card)
