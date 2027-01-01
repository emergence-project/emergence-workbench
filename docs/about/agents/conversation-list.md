---
id: conversation-list
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 대화 목록과 보관함, en: The conversation list and the archive }
goal:
  ko: 사용자는 대화 목록에서 자신이 움직일 대화를 먼저 찾고, 끝난 대화는 요약과 함께 보관함에 두었다가 다시 찾는다.
  en: The user finds the conversations waiting for them first in the conversation list, and keeps finished ones in the archive with a summary to find them again.
summary:
  ko: 대화는 다음에 누가 움직여야 하는지로 묶입니다(내 차례 · 작업 중 · 대기 · 합치기 전 · 종료). 내 차례에는 허락을 기다리거나 에이전트가 묻고 끝낸 대화처럼 사용자가 답할 것만 둡니다. 끝난 대화는 보관함으로 가고, 작은 모델이 세 줄 요약을 남깁니다. 지우기는 보관함에서 사용자만 합니다.
  en: Conversations are grouped by who moves next (Your turn, Working, Queued, Not merged yet, Done). Your turn holds only what the user has to answer, such as a permission or a question the agent ended with. Finished conversations go to the archive with a three-line summary by a small model. Only the user deletes, from the archive.
code:
  - apps/web/src/ReplyQuestions.tsx
  - apps/web/src/QuestionChoices.tsx
  - apps/web/src/NextActions.tsx
  - apps/web/src/next-actions.css
  - apps/server/src/agentMainChat.ts
  - apps/server/src/nextActions.ts
  - apps/web/src/AgentChatList.tsx
  - apps/web/src/AgentChatsPage.tsx
  - apps/web/src/ProjectAgentPage.tsx
  - apps/web/src/chatTasks.ts
  - apps/web/src/agentChatGroups.ts
  - apps/web/src/AgentChatParts.tsx
  - apps/web/src/agentSeen.ts
  - apps/server/src/agentTidy.ts
  - apps/server/src/agentChatFind.ts
  - apps/server/src/routes/agentChatPast.ts
  - apps/server/src/agentChatTitle.ts
  - apps/server/src/chatWaiting.ts
  - apps/server/src/agentDoneWait.ts
  - apps/server/src/centralTidy.ts
  - apps/web/src/AgentGroupPick.tsx
  - packages/core/src/chat-asks.ts
  - apps/web/src/projectMain.ts
  - apps/web/src/SideChatList.tsx
  - apps/web/src/sideChats.ts
  - apps/web/src/useChatFind.ts
  - apps/web/src/chatArchive.ts
  - apps/server/src/agentChatsList.ts
---
<!-- ko -->
- **앱 밖**(12/24, 명세 133): 앱 밖 에이전트가 맡은 명세는 목록 아래 「앱 밖」 묶음에 보입니다. 줄이나 명세 번호를 누르면 그 글이 열립니다. 명세를 맡은 앱 안 대화의 줄에도 같은 번호가 붙습니다.
- **묶음**: 에이전트 목록에서 중앙 아래 대화는 다음에 누가 움직여야 하는지로 묶입니다: **내 차례**(허락 · 계획 승인 · 에이전트의 물음 · 로그인이 필요한 오류) · **작업 중** · **대기**(동시에 도는 수가 차서 줄 선 대화, 시작할 차례대로 「대기 n번째」) · **합치기 전**(차례는 끝났지만 PR을 합치지 않은 대화. PR을 합치지 않고 닫은 대화도 보관할 때까지 여기에 있습니다) · **종료**. 끝났는데 열어 보지 않은 대화는 「합치기 전」이나 「종료」에서 주황 점으로 보입니다(12/27). 대화가 없는 묶음은 숨기지만, 사이드바의 「작업 중」은 비어도 「지금 일하는 대화가 없습니다」로 보입니다. 종료는 처음에 접혀 있고, 사이드바에서는 접혀도 열어 보지 않은 대화가 보입니다. 상태 이름은 앱 전체에서 「작업 중」 · 「대기」 · 「종료」입니다. 오른쪽 에이전트 칸의 목록은 상태가 아니라 보는 것으로 묶습니다(아래 「오른쪽 칸의 목록」). 디자인 기준 「목록은 묶음 없이 하나」의 예외는 이 둘뿐입니다.
- **오른쪽 칸의 목록**(12/28 사용자 결정): 맨 위는 「모든 대화에서 찾기」와 중앙입니다. 그 아래에 보는 것과 관련된 대화가 먼저 옵니다.
  - 개념노트 · 논문: 「지식 · 문헌」 대화 셋(주 대화부터), 프로젝트 안이면 그다음에 이 프로젝트의 대화
  - 작업물: 그 작업물을 건넨 대화, 그다음에 그 프로젝트의 대화
  - 그 밖의 프로젝트 화면: 이 프로젝트의 대화
  - 앱 문서 · 소개 · 피드백: 앱 개발 대화
  - 홈 · 설정, 고른 것이 없는 작업물 받은편지함: 모든 곳의 최근 대화
  - 묶음 안은 사용자가 답할 것 → 도는 것 → 나머지 차례입니다. 나머지 진행 중인 대화는 모두 접힌 「다른 대화」에 있습니다. 프로젝트 · 지식의 칸에는 접힌 「보관한 대화」도 있습니다.
  - 다른 곳의 대화도 그 칸 안에서 엽니다. 그 대화에는 지금 보는 노트를 저절로 붙이지 않고, 「기록으로 남기기」도 두지 않습니다.
- **주 대화**(12/15 사용자 결정): 중앙이 앱 관리자라면 프로젝트의 주 대화는 그 프로젝트 관리 책임자입니다. 프로젝트를 앱에서 처음 열면 앱이 프로젝트 이름으로 주 대화를 하나 만들어 둡니다. 사용자가 새 프로젝트 창에서 「에이전트와 만들기」를 누르거나 아직 지침 · 노트 · 작업이 없는 프로젝트의 주 대화를 처음 열면, 에이전트가 **인터뷰**를 시작합니다(12/29 사용자 결정, 명세 171). 주 에이전트는 프로젝트 목표와 작업 원칙, 결과물 형식 가운데 아직 모르는 내용을 최대 세 문항으로 한 번에 만듭니다. 입력란 자리에 뜨는 **질문** 카드에서 한 문항씩 답합니다. 번호가 붙은 선택지를 고르거나 **직접 쓰기**를 눌러 입력합니다. 위쪽 화살표로 문항을 오갑니다. 복수 선택은 여러 항목과 직접 쓴 답을 함께 쓸 수 있습니다. **건너뛰기**는 미정으로 남깁니다. **답변 확인**에서 고칠 문항을 누르고, **답변 보내기**로 한 번에 보냅니다. 답을 고르거나 수정할 때는 에이전트를 호출하지 않습니다. 선택창을 접으면 일반 입력란으로 돌아갑니다. 답은 프로젝트 정보 카드와 새 규칙 카드로 제안합니다. 사용자가 카드에서 승인해야 적히고, 모든 물음은 건너뛸 수 있습니다. 그 밖의 프로젝트에서는 사용자가 그 주 대화를 처음 열 때 프로젝트 기본 점검(상태 읽기 · 저장소 형식 검사 · 고칠 것 정리, 고치기는 허락을 거침)을 시작합니다(12/15 사용자 결정: 둘러보기만 하는 프로젝트에 토큰을 쓰지 않고, 로그인 전에 오류 대화를 남기지 않게). 열기 전에는 목록에 「열면 시작」으로 보이고 주황 점 · 알림에 세지 않습니다. 열기 전에 입력란이나 보내기 카드로 말이 오면 인터뷰나 점검을 먼저 시작하고 그 말을 잇습니다. 중앙이 보낸 말은 점검 없이 그 말만 전하고, 점검은 사용자가 처음 열 때 시작합니다(12/28 사용자 결정). 그 말로 일하거나 사용자의 답을 기다리는 동안에는 목록에 그 상태가 보입니다. 프로젝트마다 하나이고, 목록의 상태 묶음 위 「주 대화」 묶음에 고정되며, 저절로 보관하지 않습니다. 하위 대화는 주 대화가 되지 않습니다(12/23, 명세 111: 대화는 두 층). 컨텍스트가 차거나 맥락이 이상해지면 중앙과 똑같이 「새로 시작」합니다(12/15 사용자 「중앙 대화와 동일하게」): ⋯ 메뉴의 보관 자리와 「이 대화」 › 컨텍스트에 있고, 앱이 모은 넘길 요약(이 프로젝트의 다른 대화 · 답할 것 · 마지막 글)을 창에서 고치면 그 요약을 첫 말로 새 주 대화가 이어 갑니다. 옛 주 대화는 보관함에서 읽기만 하고 꺼내지 않으며, 입력란 대신 「지금 주 대화로」 줄이 보입니다. 앞 내용을 두 번 이상 압축하면 입력란 위에 중앙과 같은 「길어졌어요」 띠가 뜹니다(평소에는 압축으로 이어 가고, 새로 시작은 가끔 하는 리셋입니다). 일하는 중 · 답을 기다리는 중 · 아직 열지 않은 주 대화, 완료한 프로젝트는 새로 시작하지 않습니다. 주 대화를 다른 길로 보관하거나 지우면 다음에 프로젝트를 열 때 새로 만듭니다. 주 대화는 프로젝트 진행 상태를 따릅니다: 프로젝트를 완료로 바꾸면 앱이 주 대화를 보관하고, 진행 · 멈춤으로 되돌리면 앱이 보관한 것만 꺼냅니다(손으로 보관한 것은 둠). 완료한 프로젝트에는 주 대화를 만들지 않습니다. 상태가 바뀔 때만 움직여서, 완료한 프로젝트의 주 대화를 꺼내 쓰면 다시 넣지 않습니다. 등록에서 뺀 프로젝트의 주 대화도 보관하고, 주 대화 이름은 프로젝트 이름이 바뀌면 따라갑니다(직접 바꾼 이름은 둠). 프로젝트 제안 카드로 만든 프로젝트는 앱이 여는 첫 대화가 곧 주 대화입니다. 주 대화는 필요하면 하위 대화를 열고, 맡은 대화가 없는 작업을 직접 하거나 하위 대화에 넘깁니다(12/26). 다른 대화에 대신 답하지는 않습니다. 남길 것은 프로젝트 파일에 적어 대화를 보관해도 잃지 않게 합니다.
- **지식 주 대화**(12/25 사용자 결정 「지식 주 대화 하나가 문헌도 맡는다, 필요하면 다시 본다」): 지식 라이브러리에도 주 대화가 하나 있고, 개념노트와 논문(문헌)을 함께 맡습니다. 라이브러리 폴더를 정한 앱에서 지식이나 논문 화면을 열면 만들어 두고, 처음 열 때 기본 점검으로 지식 점검을 돌리고 논문을 훑습니다(PDF · 연도 · 저자가 빠진 것, 어디에도 쓰이지 않는 것). 분류 · 개념노트 · 논문이 하나도 없는 라이브러리에서는 점검 대신 **인터뷰**를 시작합니다(12/29 사용자 결정, 명세 171). 무엇을 모으는지, 어떤 성격의 개념을 적는지, 어느 언어로 쓰는지 묻고, 답을 [첫 분류](#/about/knowledge/subjects)와 [개념노트 규칙](#/about/knowledge/organizing-rules)의 카드로 제안합니다. 사용자가 승인해야 파일에 적습니다. 지식 · 논문 화면의 에이전트 칸은 중앙 아래에 지식 라이브러리의 대화를 먼저 보입니다.
- **대상**: 대상(전체 · 앱 개발 · 프로젝트마다 · 지식)을 고르면 그 대상의 대화만 보이고, 마지막에 고른 대상을 기억합니다. 앱 개발은 앱 수정 · 피드백을 맡긴 대화입니다. 대화 줄마다 그 대화를 연 대상의 표지가 있고, 상태는 그 표지에 점으로 붙습니다(12/2 사용자 결정 안 b).
- **대화 줄**(12/29 사용자 결정): 줄은 제목과 그 아래 한 줄이고, 앞의 표지는 두 줄의 가운데에 있습니다. 제목의 오른쪽 끝은 마지막 시각입니다. 아래 줄은 상태이고 오른쪽 끝에 고친 줄 수(+n −n)와 맡은 명세나 PR의 링크가 있습니다. 사용자를 기다리면 상태 대신 기다리는 일(「계획: …」 · 「질문: …」)이 옵니다. 상태와 잘린 글은 줄에 마우스를 올리면 보입니다.
- **내 차례 세기**(11/19, 11/27, 12/27): 「내 차례」 묶음에는 답할 대화만 둡니다. 레일 배지는 알림 종과 같이 셉니다. 주황 수는 답할 대화(허락 · 계획을 기다리거나 에이전트가 묻고 끝냈거나 사용자가 로그인해야 풀리는 오류로 멈춤)만이고, 끝났거나 그 밖의 오류로 멈췄는데 열어 보지 않은 대화만 있으면 수 없이 새 소식 점이 붙습니다. 로그인 오류는 풀릴 때까지 내 차례이고 이름이 「오류 · 로그인 필요」입니다. 한도 · 연결 끊김 같은 오류는 내 차례에 넣지 않고, 열어 볼 때까지 새 소식으로 셉니다(12/26, 12/27). 앱 창을 보는 동안 그 대화를 열면 확인한 것이 되고, 그 뒤에 다시 답을 마치면 다시 셉니다. 확인한 것은 이 브라우저에 남습니다. 답할 대화의 줄에는 「사용자 대기」, +n −n, 그리고 「허락: · 계획: · 질문:」과 카드의 첫 줄이 보입니다(11/30).
- **답 기다림**(11/24): 에이전트가 사용자에게 묻고 차례를 끝낸 대화(마지막 글의 끝 문단이 물음)는 읽기만 해서는 「종료」로 내려가지 않고, 답할 때까지 「사용자 대기」(아래 줄 「질문: …」)로 남으며 알림의 「답할 것」에도 뜹니다. 중앙도 이런 대화는 보관하지 않습니다. 답할 것이 없는 글은 물음으로 보지 않습니다(12/27): 중앙에 내는 「## 보고」 절, 「…하지 말아 주세요」 같은 당부, 처리 기록에 다른 PR을 기다린다고 적은 피드백 대화의 그 차례 글입니다. 이런 글에도 물음표나 정하거나 알려 달라는 말이 있으면 물음으로 봅니다. 헷갈리면 물음으로 봅니다.
- **보관**: 끝난 대화는 하나씩 또는 여러 개를 골라 보관함에 넣어 목록에서 숨기고, 보관함에서 다시 꺼냅니다. 에이전트 차례가 끝난 것은 해결이 아니라서, 사용자가 해결로 보는 대화는 「해결 (보관함으로)」로 넣습니다(차례가 끝난 대화에만, 11/23). 일하는 중인 대화도 고를 수 있습니다. 앱은 그 대화를 멈추지 않고 「끝나면 보관」으로 표시했다가, 차례와 백그라운드 명령이 다 끝나면 보관합니다(12/26). 에이전트가 묻고 끝냈거나 오류로 멈추면 그 일이 풀려 끝날 때까지 두고, 사용자가 멈추면 표시를 지웁니다. 표시는 그 대화의 ⋯ 메뉴에서도 켜고 끕니다. 보관한 대화에 말을 보내면 저절로 목록으로 돌아옵니다.
- **목록 받기**(12/31): 앱은 진행 중인 대화를 먼저 받아 보이고, 보관한 대화는 뒤에서 이어 받습니다. 보관한 대화를 아직 받지 못했으면 보관함에 「읽는 중…」이 보입니다. 받기에 실패하면 보관함 · 찾기 · 오른쪽 에이전트 칸에 까닭이 보이고, 앱이 10초 뒤부터 스스로 다시 받습니다(1/1).
- **저절로 보관**: 앱 수정 · 피드백 대화는 목표를 이루고 확인을 받으면 보관함에 들어갑니다(11/19). 앱 수정은 사용자가 PR을 합쳐 그 커밋이 지금 앱에 들어왔을 때, 피드백은 그 답을 승인하고(PR이 있으면 앱에 들어온 뒤) 나서입니다. 다른 대화의 PR로 반영한 피드백도 그 PR이 앱에 들어온 뒤에 보관합니다(12/28). 다른 피드백을 만든 대화는, 제 PR이 앱에 들어오고 만든 피드백을 사용자가 모두 승인한 뒤에 보관합니다(12/29). 에이전트가 묻고 끝냈거나 답하지 않은 카드가 있으면, 답을 받고 끝난 뒤에 보관합니다. 글로 물은 뒤에 한 피드백의 승인도 답으로 봅니다(12/28). 대화에 한 줄 알림이 남고, 꺼내면 다시 넣지 않습니다. 끝나고 7일 동안 손대지 않은 대화도 보관함에 들어갑니다(11/16). 사용자 차례인 대화, 에이전트가 묻고 끝낸 대화, 합쳐지지 않은 PR이 있는 앱 고치기 대화, 중앙, 프로젝트의 주 대화는 빼고입니다.
- **보관 요약**: 보관함에 넣으면 작은 모델이 결과 요약 세 줄(무엇을 했나 · 결과가 어디 있나 · 남은 일)을 쓰고, 보관함 목록의 대화 이름 아래에 그 첫 줄이 보입니다. 원문은 지우지 않고 압축해 두며, 보관한 대화를 열면 그대로 보입니다. 확정 카드의 일(올리기 · 검사 기다림)이 도는 대화는 그 일이 끝난 뒤에 압축합니다(12/23, 명세 131). 요약은 찾기 위한 것이고, 결과는 원래 자리(PR · 노트와 수정 검토 · 기록)에 있습니다.
- **중앙이 보관하기**(11/20): 하위 대화가 아닌 대화(사용자가 연 대화 · 피드백 대화 · 다른 컴퓨터의 대화)도 그 일이 다른 곳에서 끝난 것이 확인되면(피드백이 반영 · 답변, 다른 대화가 같은 수정을 합침) 중앙이 보관함에 넣습니다(`chat_archive`). 오류로 멈춘 대화도 됩니다. 일하는 중인 대화는 넣지 않습니다. 중앙 대화에 「자동: 보관 · 제목 · 이유」 한 줄이 남고, 보관함에서 다시 꺼낼 수 있습니다. 다른 컴퓨터의 대화는 보관 요청을 개인 저장소에 올려 두고, 그 컴퓨터가 다음 맞추기 때 보관합니다(그사이 그 컴퓨터에서 다시 이어 했거나 일하는 중이면 두고). 끝난 대화가 다시 필요하면 중앙이 보관함에서 꺼냅니다(`chat_unarchive`, 중앙에 「자동: 복구 · …」, 다른 컴퓨터의 대화는 같은 요청으로).
- **대화 목록 쪽**(12/16 사용자 결정): 사이드바 작업물 줄 아래 「대화 목록」 줄(오른쪽에 회색 「보관 n」)을 누르면 가운데에 모든 대화가 사이드바와 같은 묶음으로 넓게 보입니다. 머리줄은 다른 목록 페이지와 같은 한 줄이고, 왼쪽 「에이전트 대화 n」, 오른쪽 필터(대상) · 묶기와 정렬 · 보관함 · 여럿 고르기 아이콘입니다. 보관함 아이콘을 켜면 같은 자리가 「보관함 n」이 됩니다. 묶기는 진행 중이면 상태(처음 값) · 프로젝트, 보관함이면 프로젝트(처음 값) · 끝난 때(이번 주 · 이번 달 · 그 전)이고, 정렬은 최근 · 이름입니다. 고른 묶기와 보관함을 켰는지는 이 컴퓨터에 기억합니다. 여럿 고르기를 켜면 머리줄이 「n개 선택」과 보관(진행 중) 또는 복원 · 삭제(보관함) · 선택 취소로 바뀌고, 묶음 머리의 상자로 그 묶음을 모두 고릅니다. 주 대화 · 도는 대화 · 다른 컴퓨터의 대화 · 옛 중앙은 고르지 못하고 까닭이 툴팁에 보입니다. 사이드바는 진행 중인 대화만 보이고, 예전의 사이드바 고르기(⋯ 「여러 개 보관」)와 맨 아래 보관함 아이콘은 이 쪽으로 옮겼습니다.
- **대화 찾기**(12/26 사용자 승인): 대화 목록 위의 찾기는 제목과 대화의 글(사용자의 말 · 에이전트의 답)을 함께 찾고, 보관함과 다른 컴퓨터의 대화, 긴 대화에서 저장해 둔 앞부분까지 봅니다. 오른쪽 에이전트 칸의 「모든 대화에서 찾기」도 같은 찾기입니다(12/28). 결과는 「대화」와 「보관함」 두 묶음이고(오른쪽 칸은 「대화」를 이 칸의 곳과 「다른 대화」로 나눕니다), 제목에 없고 글에만 있으면 그 말의 앞뒤가 줄 아래에 보입니다. 결과는 사용자의 화면에만 나옵니다. 에이전트의 도구는 이 찾기를 쓰지 못합니다.
- **프로젝트의 대화 목록**(12/23 사용자 결정): 프로젝트의 왼쪽 목차 「에이전트」 › 「대화 목록」은 같은 쪽을 그 프로젝트의 대화로 좁혀 보입니다. 대화는 오른쪽 에이전트 칸에 열립니다. 대화가 맡은 작업이 있으면 줄에 작업의 상태가 붙고, 「작업 열기 ›」가 그 작업으로 갑니다.
- **저장소 줄**(12/23 사용자 결정): 사이드바 대화 목록 줄 아래 「저장소」 줄은 고른 대상의 프로젝트(대상이 전체면 지금 연 대화의 프로젝트)가 GitHub와 같은지를 「main · 같음」처럼 보이고, 누르면 그 저장소가 가운데에 열립니다. 자세한 것은 [저장소와 동기화](#/about/project/sync)에 있습니다.
- **지우기**: 지우기는 보관함에 넣은 대화만, 사용자가 골라서 합니다. 보관함에는 「정리해도 될 것 n개 — 마지막 활동이 30일 넘음 · 고르기」 줄이 있습니다(12/13). 지우기 전 확인 창은 지울 대화의 이름 목록, 굵은 첫 문장 「대화 기록만 지웁니다.」와 「되돌릴 수 없습니다. 노트 · 기록 · 수정 검토 · 바꾼 파일과 PR은 그대로입니다.」, 빨간 「n개 삭제」 버튼이고, 처음 누를 곳은 취소입니다(12/16 사용자 결정). 중앙은 어떤 대화도 지우지 못합니다.
- **제목**(12/2): 제목은 처음에 첫 말의 첫 줄이고, 첫 답을 마칠 때 그 대화의 에이전트가 「무엇 · 어떤 일」 명사구로 한 번 짓습니다. 20자 안팎이고, 물음표 · 「~해줘」 같은 말끝 · 프로젝트 이름 · 날짜를 넣지 않습니다. 예를 들어 「맥미니와 맥북의 피드백 숫자가 달라.」는 「맥 간 피드백 수 불일치」가 됩니다. 모델을 따로 부르지 않고 그 대화의 에이전트가 앱 도구(`chat_title`)로 짓고(Claude · Codex · Gemini 같은 안내), 일이 바뀌어도 다시 짓지 않습니다. 피드백 대화는 처음에 「피드백 · 」 뒤에 원문을 자른 제목이고, 똑같이 한 번 지으며 앞의 「피드백 · 」은 남깁니다(12/23). 기록 대화와 중앙이 연 하위 대화는 앱 · 중앙이 준 제목 그대로이고, 중앙이 대화를 열 때 주는 제목도 같은 규칙을 따릅니다. 사용자가 바꾼 제목은 에이전트가 덮지 않습니다.
### 목적
- 대화가 늘어도 사용자가 답할 대화를 먼저 찾고, 끝난 대화는 치우되 나중에 다시 찾습니다.
### 의도
- 목록은 다음에 누가 움직여야 하는지로 묶습니다. 끝난 대화는 지우지 않고 요약을 달아 보관하며, 지우기는 사용자만 합니다.
### 종결 조건
- 사용자는 대화 목록과 보관함을 실제 연구에 쓴다.
- 사용자는 레일 배지와 「내 차례」만 보고 답할 대화를 찾는다.
- 사용자는 보관함의 요약 첫 줄로 끝난 대화를 다시 찾는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 상태 묶음 없이 시간 차례 하나의 목록이 낫다고 판단할 때.
### 지킬 것
- 지우기는 보관함에 넣은 대화만, 사용자가 골라서 합니다. 앱 · 중앙은 지우지 않습니다.
- 사용자 차례인 대화와 에이전트가 묻고 끝낸 대화는 저절로 보관하지 않습니다. 일하는 중인 대화는 멈추거나 보관하지 않고, 사용자가 「끝나면 보관」으로 고른 것만 일이 끝난 뒤에 보관합니다.
- 보관은 원문을 지우지 않습니다. 결과의 정본은 PR · 노트 · 기록이고, 요약은 찾기 위한 것입니다.
- 사용자가 바꾼 제목은 에이전트가 덮지 않습니다.
### 결정
- **대화는 골라서 보관하고, 보관함에서만 지운다.** (2026-10-28)
  - 출처: #303
- **끝나고 7일 손대지 않은 대화는 요약 세 줄을 남기고 압축해 보관한다.** (2026-11-16)
  - 출처: #448
- **대화 목록을 상태 묶음 다섯(내 차례 · 작업 중 · 대기 · 합치기 전 · 종료)으로 나누고, 내 차례에는 답할 것만 둔다.** (2026-12-27)
  - 까닭: 11/20에는 묶음이 넷이었다. 열어 보지 않은 끝이 내 차례에 쌓여 「작업 중」이 밀려났고, 합치지 않은 PR이 「종료」에 섞여 끝난 일로 보였다.
  - 다시 볼 때: 사용자가 열어 보지 않은 끝을 놓치거나, 「합치기 전」이 길어 「종료」를 찾기 어렵다고 말할 때.
  - 출처: #510, 12/27 피드백 「사이드바」의 시안 카드
- **중앙이 하위 대화가 아닌 대화도 보관하고, 다른 컴퓨터의 대화는 다음 맞추기 때 보관한다.** (2026-11-20)
  - 출처: #551
- **에이전트가 묻고 끝낸 대화는 답할 때까지 내 차례로 둔다.** (2026-11-24)
  - 출처: #678
- **레일 배지의 주황 수는 답할 대화만 세고, 열어 보지 않은 끝은 새 소식 점으로 보인다.** (2026-11-27)
  - 출처: #758
- **대화 제목은 첫 답을 마칠 때 에이전트가 「무엇 · 어떤 일」 짧은 이름으로 한 번 짓는다.** (2026-12-02)
  - 출처: #986, 피드백 대화까지 넓힘은 12/23 사용자 피드백 「대화 헤더」
- **대화 줄 앞에 연 대상의 표지를 두고, 상태는 표지의 점으로 보인다.** (2026-12-02)
  - 출처: #996, 사용자 결정 안 b
- **여러 개 고르기와 보관함은 가운데 「대화 목록」 쪽에서 하고, 사이드바는 진행 중인 대화만 보인다.** (2026-12-16)
  - 까닭: 좁은 사이드바 안에서 고르면 묶음 상자 · 고르기 줄이 겹쳐 지저분했고, 진행 중인 대화와 보관한 대화를 같은 모양으로 보며 정리하는 편이 쉽다(12/15–16 사용자).
  - 다시 볼 때: 사용자가 사이드바에서 바로 고르는 일이 잦다고 말할 때.
  - 출처: 사용자 결정 「좋네 이대로 하자」 (시안 정할 것 1–4)
- **오른쪽 에이전트 칸은 중앙 다음에 보는 것과 관련된 대화를 먼저 두고, 나머지 모든 대화도 그 칸에서 찾아 연다.** (2026-12-28)
  - 까닭: 프로젝트의 칸은 그 프로젝트의 대화만 묶음 없이 보여(12/2), 다른 대화를 찾으려면 보던 화면을 떠나야 했다.
  - 다시 볼 때: 사용자가 보는 탭에 따라 순서가 바뀌는 것이 불편하다고 말할 때.
  - 출처: 12/28 피드백 「에이전트 패널」의 시안과 사용자 결정 「진행」

<!-- en -->
- **Outside the app** (12/24, spec 133): specs held by an agent outside the app show in the group "Outside the app" at the bottom of the list. A click on the row or on the spec number opens the document. A conversation in the app that holds a spec shows the same number.
- **Groups**: in the agent list, conversations below Central are grouped by who moves next: **Your turn** (permission, plan approval, a question from the agent, an error that needs sign-in), **Working**, **Queued** (waiting because the number running at once is full, "Queued nth" in start order), **Not merged yet** (the turn ended but the pull request is not merged; one whose pull request was closed without merging also stays here until it is archived) and **Done**. A finished conversation the user has not opened shows an orange dot in "Not merged yet" or "Done" (12/27). Empty groups are hidden, but "Working" in the sidebar shows even when empty, with "No conversation is working now". Done starts folded, and in the sidebar it still shows the conversations the user has not opened. The state names are "Working", "Queued" and "Done" across the app. The list in the Agent panel on the right is grouped by what is on screen, not by status (see "The list in the right panel" below). These two are the only exceptions to the design rule "one list without groups".
- **The list in the right panel** (12/28 user decision): "Find in all conversations" and Central are at the top. Below them, conversations related to what is on screen come first.
  - A concept note or paper: three "Knowledge and papers" conversations (the main one first), then, inside a project, this project's conversations
  - An output: the conversation that handed it over, then its project's conversations
  - Any other project screen: this project's conversations
  - App docs, About and Feedback: app development conversations
  - Home, Settings and the outputs inbox with nothing picked: recent conversations from everywhere
  - Inside a group the order is the user's to answer → running → the rest. Every other active conversation is in the folded "Other conversations". The panels of projects and of knowledge also have a folded "Archived conversations".
  - A conversation from another place also opens inside the panel. The note on screen is not attached to it by itself, and it has no "Keep as a record".
- **Main conversation** (12/15 user decision): as Central manages the app, a project's main conversation is responsible for managing that project. The first time a project is opened in the app, the app makes one named after the project and leaves it idle. When you press "Set up with the agent" in the New project dialog, or first open the main conversation of a project that has no guidance, notes or tasks yet, the agent starts an **interview** (12/29 user decision, spec 171). The agent prepares up to three outstanding questions about your goals, instructions and expected results together. The **Question** card replaces the message box. Pick a numbered option or select **Write my own** to type an answer. Use the arrows at the top to move between questions. Multiple-choice questions can combine several choices and a written answer. Skip leaves an answer undecided. Edit any item in **Review answers** and press **Send answers** to send one message. Selecting or editing does not call the agent. Collapse the panel to use the regular input. The agent proposes your answers as a project info card and a new rule card. Nothing is written until you approve a card, and every question can be skipped. In any other project the agent starts the basic project check (read the status, check the repository format, list what to fix; fixes go through permission) when you first open that conversation (12/15 user decision: no tokens spent on projects you only browse, and no error conversations before you sign in). Until then the list shows "Starts when opened" and it adds no orange dot or notice. A message that reaches it first, from the input or a send card, starts the interview or the check and follows it. A message from Central is passed on without the check, which still starts when you first open the conversation (12/28 user decision). While it works on that message or waits for your answer, the list shows that state. There is one per project, pinned in a "Main" group above the status groups, and it is never archived automatically. A sub-conversation never becomes the main one (12/23, spec 111: two layers). When the context fills up or goes off track, it starts fresh exactly like Central (12/15 user, "same as Central"): "Start fresh" sits in the ⋯ menu where Archive would be and in This conversation › Context; you edit a summary the app gathers (this project's other conversations, what waits for you, the last message), and a new main conversation continues from it. The old one stays read-only in the archive and cannot be restored; a "Go to main conversation" bar replaces its input. After two or more compactions, the same "got long" band as Central shows above the input (compaction carries it day to day; Start fresh is an occasional reset). A conversation that is working, waiting for an answer or not yet opened, and a done project, do not start fresh. If the main conversation is archived another way or deleted, the app makes a new one the next time the project is opened. The main conversation follows the project's state: when the project is marked done the app archives it, and when it goes back to active or paused the app restores only what it archived (one you archived yourself stays). A done project gets no main conversation. It acts only when the state changes, so a main conversation you take out of the archive for a done project stays out. A removed project's main conversation is archived too, and the name follows the project's name (a name you set stays). For a project made from a project proposal card, the first conversation the app opens is the main one. When needed, the main conversation opens sub-conversations, and it does a task that no conversation holds itself or hands it to one of them (12/26). It does not answer for other conversations. It keeps what should last in the project files so archiving it loses nothing.
- **Knowledge main conversation** (12/25 user decision "one knowledge main conversation also covers papers; revisit if needed"): the knowledge library has one main conversation too, and it covers both concept notes and papers (literature). Opening a knowledge or papers screen in an app with a library folder makes it, and its first check, when you first open it, runs the library check and looks over the papers (missing PDF, year or authors, papers nothing uses). In a library with no subjects, concept notes or papers, it starts an **interview** instead (12/29 user decision, spec 171). It asks what the user collects, what kinds of concepts the notes explain and which language they use, and proposes the answers as cards for the [first subjects](#/about/knowledge/subjects) and the [concept note rules](#/about/knowledge/organizing-rules). Files are written only when the user approves. The agent pane on the knowledge and papers screens shows the knowledge library's conversations first, below Central.
- **Target**: picking a target (All, App development, each project, Knowledge) shows only its conversations, and the last pick is remembered. App development is the conversations handling app fixes and feedback. Each row carries the mark of the target the conversation was opened in, and the state shows as a dot on that mark (12/2 user decision, option b).
- **Conversation row** (12/29, user decision): a row is the title and one line below it, with the mark centred on the two lines. The time sits at the right end of the title. The line below holds the state, and at its right end the changed line counts (+n −n) and the link to its spec or PR. When the conversation waits for the user, what it waits for ("Plan: …", "Question: …") takes the place of the state. Hovering the row shows the state and any text that was cut off.
- **Counting Your turn** (11/19, 11/27, 12/27): the group "Your turn" holds only conversations to answer. The rail badge counts like the bell. The orange number counts only conversations to answer (waiting for permission or a plan, the agent ended by asking the user, or stopped on an error that only the user's sign-in clears); when there are only conversations that finished or stopped on another error and are not opened yet, a new-news dot shows without a number. A sign-in error stays the user's turn until it clears and is named "Error · sign-in needed". Errors such as a usage limit or a lost connection are not in Your turn; they count as news until the user opens the conversation (12/26, 12/27). Opening the conversation while the app window is in view marks it seen, and it counts again after it finishes again. What the user has seen is kept in this browser. A row to answer shows "Waiting for you", +n −n, and "Permission: · Plan: · Question:" with the first line of the card (11/30).
- **Waiting for the user's answer** (11/24): a conversation whose agent ended its turn by asking the user (the last paragraph of its last message is a question) does not drop to "Done" when the user only reads it; it stays "Waiting for you" ("Question: …" below) until the user replies, and it shows in the bell's "To answer". Central does not archive these either. Text with nothing to answer does not count as a question (12/27): the "## 보고" (report) section written for Central, a request not to do something ("…하지 말아 주세요"), and what a feedback conversation writes in the turn where its handling record says it waits for another pull request. A question mark or a request to decide or to let the agent know in such text still counts, and when in doubt it is a question.
- **Archive**: put finished conversations in the archive one by one or several at once to hide them from the list, and take them out of the archive again. An agent ending its turn is not the same as solved, so a conversation the user sees as solved goes in with "Solve (to archive)" (only for a conversation whose turn has ended, 11/23). A working conversation can be picked too. The app does not stop it: it marks it "Archives when done" and archives it once its turn and background commands have ended (12/26). If the agent ended by asking the user, or the conversation stopped on an error, it stays until that clears and the work ends. When the user stops the conversation, the mark goes away. The conversation's ⋯ menu also turns the mark on and off. Sending a message to an archived conversation brings it back to the list.
- **Loading the list** (12/31): the app loads and shows active conversations first, then loads archived ones in the background. Until they arrive, the archive shows that it is loading. If that fails, the archive, the search and the agent panel on the right show why, and the app tries again by itself every 10 seconds (1/1).
- **Archived by itself**: app fixes and feedback conversations go to the archive once they reach their goal and are confirmed (11/19): an app fix when the user merged its pull request and that commit is in the running app, feedback after the user approves its answer (and, with a pull request, after it is in the app). Feedback fixed by another conversation's pull request also waits until that pull request is in the app (12/28). A conversation that built other feedback is archived after its pull request is in the app and the user has approved all the feedback it built (12/29). When the agent ended by asking, or a card is unanswered, the conversation is archived only after the user answers and it ends again; approving the feedback after a question in text also counts as the answer (12/28). A one-line notice stays in the conversation, and a conversation the user takes out is not put back. A conversation that ended and was not touched for 7 days also goes to the archive (11/16), except ones waiting for the user, ones where the agent ended by asking them, app fixes with an unmerged pull request, Central, and a project's main conversation.
- **Archive summary**: when a conversation is archived, a small model writes a three-line result summary (what was done, where the result is, what is left), and the archive list shows its first line under the name. The full conversation is not deleted but compressed, and opening an archived conversation shows it as before. A conversation whose confirm card is still at work (pushing, waiting for checks) is compressed after that work ends (12/23, spec 131). The summary is for finding things; the results stay where they belong (pull requests, notes and edit review, records).
- **Central archiving** (11/20): a conversation that is not a sub-conversation (one the user opened, a feedback one, one on another computer) is archived by Central too once its work was confirmed finished elsewhere (the feedback is applied or answered, another conversation merged the same fix) (`chat_archive`), including one stopped on an error. Never one that is working. Central shows a line 「자동: 보관 · title · reason」 and the user can take it back from the archive. For a conversation on another computer, Central leaves an archive request in the personal repository and that computer archives it at its next sync (not if it was continued there meanwhile or is working). When a finished conversation is needed again, Central takes it out of the archive (`chat_unarchive`, a line 「자동: 복구 · …」; on another computer by the same request).
- **Conversations page** (12/16 user decision): the "Conversations" row below Outputs in the sidebar (a gray "Archived n" on its right) opens every conversation in the center, in the same groups as the sidebar. Its header is the one-line header of the other list pages: "Agent conversations n" on the left; filter (place), group and sort, archive and select-several icons on the right. Turning the archive icon on makes the same place "Archive n". Grouping is by state (default) or project while active, and by project (default) or when it ended (this week, this month, earlier) in the archive; sorting is by most recent or name. The grouping and whether the archive is on are kept on this computer. Select several turns the header into "n selected" with Archive (active) or Restore and Delete (archive) and Cancel selection, and a group's box picks the whole group. The main conversation, a running one, one on another computer and an earlier Central cannot be picked, with the reason in a tooltip. The sidebar shows only active conversations; picking in the sidebar (⋯ "Archive several") and the archive icon at its bottom moved to this page.
- **Find a conversation** (12/26, approved by the user): the search box above the list looks in titles and in the text of conversations (what the user said and what the agent answered), including the archive, conversations of other computers and the saved earlier part of long ones. "Find in all conversations" in the Agent panel on the right is the same search (12/28). The results are in two groups, "Conversations" and "Archive" (the right panel splits "Conversations" into its own place and "Other conversations"), and a row whose title does not match shows the words around the match in its text. The results appear only on the user's screen. The tools of an agent cannot use this search.
- **A project's conversations** (12/23 user decision): "Agent" › "Conversations" in a project's left contents shows the same page with only that project's conversations. A conversation opens in the Agent panel on the right. When a conversation holds a task, its row shows the task's state, and "Open task ›" goes to that task.
- **Repository row** (12/23 user decision): the "Repository" row below Conversations in the sidebar shows whether the picked target's project (with All, the project of the open conversation) matches GitHub, as in "main · Same", and opens that repository in the center. Details are in [Repositories and sync](#/about/project/sync).
- **Deleting**: only conversations in the archive can be deleted, and only the user picks them. The archive has a line "n could be cleaned up: idle for over 30 days · Select them" (12/13). The confirmation lists the conversations by name, then says in bold "Only the conversation record is deleted." and "This cannot be undone. Notes, records, edit review, changed files and PRs stay.", with a red "Delete n" button and focus on Cancel (12/16 user decision). Central cannot delete any conversation.
- **Titles** (12/2): the title starts as the first line of the first message, and when the first answer ends the conversation's own agent names it once with a "what · which work" noun phrase: about 20 characters, without question marks, request endings, project names or dates. For example "The feedback numbers on the Mac mini and the MacBook differ." becomes "Feedback count mismatch between Macs". No separate model is called; the agent names it with the app tool `chat_title` (the same guidance for Claude, Codex and Gemini) and does not rename it when the work changes. A feedback conversation starts as "Feedback · " plus the cut feedback text and is named once the same way, keeping the "Feedback · " prefix (12/23). Record conversations and sub-conversations opened by Central keep the title the app or Central gave, and the titles Central gives follow the same rule. A title the user changed is never overwritten by the agent.
### Purpose
- Find the conversations the user must answer first even as conversations pile up, and clear away finished ones while still finding them later.
### Intent
- The list is grouped by who moves next. Finished conversations are archived with a summary, not deleted, and only the user deletes.
### Done when
- The user actually uses the conversation list and the archive in their research.
- The user finds the conversations to answer from the rail badge and "Your turn" alone.
- The user finds a finished conversation again by the first line of its summary in the archive.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that one list in time order, without status groups, is better.
### Keep
- Only conversations in the archive can be deleted, and only the user picks them. The app and Central never delete.
- Conversations waiting for the user and conversations where the agent ended by asking them are never archived by themselves. A working conversation is neither stopped nor archived; only one the user marked "Archives when done" is archived after its work ends.
- Archiving never deletes the full conversation. The results live in pull requests, notes and records; the summary is for finding them.
- A title the user changed is never overwritten by the agent.
### Decisions
- **The user picks conversations to archive, and delete only from the archive.** (2026-10-28)
  - Source: #303
- **A conversation untouched for 7 days after it ends is compressed and archived with a three-line summary.** (2026-11-16)
  - Source: #448
- **The conversation list has five status groups (Your turn, Working, Queued, Not merged yet, Done), and Your turn holds only what the user has to answer.** (2026-12-27)
  - Why: there were four groups since 11/20. Finishes the user had not opened piled up in Your turn and pushed Working down, and unmerged pull requests looked finished inside Done.
  - Revisit when: the user misses finished conversations they have not opened, or says a long "Not merged yet" makes "Done" hard to find.
  - Source: #510, the mockup card of the 12/27 feedback on the sidebar
- **Central also archives conversations that are not sub-conversations, and other computers archive theirs at the next sync.** (2026-11-20)
  - Source: #551
- **A conversation where the agent ended by asking the user stays in Your turn until the user answers.** (2026-11-24)
  - Source: #678
- **The rail badge's orange number counts only conversations to answer; finishes the user has not opened show as a new-news dot.** (2026-11-27)
  - Source: #758
- **When the first answer ends, the agent names the conversation once with a short "what · which work" name.** (2026-12-02)
  - Source: #986, extended to feedback conversations by user feedback on 12/23
- **Each row starts with the mark of the target it was opened in, and the state shows as a dot on that mark.** (2026-12-02)
  - Source: #996, user decision option b
- **Picking several and the archive live on the center "Conversations" page; the sidebar shows only active conversations.** (2026-12-16)
  - Why: picking inside the narrow sidebar crowded it with group boxes and picking rows, and tidying is easier when active and archived conversations look the same (user, 12/15–16).
  - Revisit when: the user says they often want to pick right in the sidebar.
  - Source: user decision (mockup decisions 1–4)
- **The Agent panel on the right puts conversations related to what is on screen right after Central, and every other conversation can be found and opened there too.** (2026-12-28)
  - Why: a project's panel showed only that project's conversations, without groups (12/2), so finding another one meant leaving the screen.
  - Revisit when: the user says the order changing with the open tab gets in the way.
  - Source: the mockups of the 12/28 feedback on the Agent panel and the user's go-ahead
