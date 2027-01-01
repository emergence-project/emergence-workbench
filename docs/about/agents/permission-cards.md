---
id: permission-cards
card: feature
tier: core
status: active
definition: layout/agents
component: 권한
title: { ko: 권한과 허락 카드, en: Permissions and permission cards }
goal:
  ko: 사용자는 대화마다 에이전트가 묻지 않고 할 일을 정하고, 그 밖의 일은 허락 카드에서 한 번 · 늘 · 다르게 하라고 답한다.
  en: The user decides per conversation what an agent may do without asking, and answers everything else on a permission card with once, always, or do it differently.
summary:
  ko: 대화마다 권한(자동 · 계획 먼저 · 읽기만, 격리가 없는 대화에서는 묻기도)을 고르고, 읽기 · 편집 · 실행 · 웹 보기는 토글로 묻지 않게 할 수 있습니다. 삭제 · 외부에는 토글이 없고 한 번씩 묻습니다(자동에서 git으로 그대로 되살릴 수 있는 지우기는 묻지 않음). 꺼진 일은 허락 카드로 묻고, 계획 카드는 사용자만 답합니다.
  en: Each conversation picks a permission (Auto, Plan first or Read only, and Ask when it is not isolated), and reading, editing, running and web viewing can be set not to ask with toggles. Deleting and outside actions have no toggle and ask once (in Auto, a delete that git can restore exactly does not ask). Anything switched off asks with a permission card, and only the user answers plan cards.
code:
  - apps/server/src/agentPolicy.ts
  - apps/server/src/agentChatCards.ts
  - apps/server/src/agentStartTrust.ts
  - apps/web/src/AgentAskDock.tsx
  - apps/web/src/AgentPermTable.tsx
  - apps/web/src/AgentPermSteps.tsx
  - packages/core/src/agent-always-ask.ts
  - packages/core/src/ask-heavy.ts
  - apps/server/src/critical.ts
  - apps/server/src/agentOwnOutput.ts
  - apps/server/src/planNotice.ts
  - apps/server/src/agentQuestions.ts
  - apps/web/src/AgentQuestionCard.tsx
  - apps/web/src/AgentAskParts.tsx
  - apps/web/src/AgentAskHeavy.tsx
  - apps/server/src/heavyFacts.ts
  - apps/web/src/askReason.ts
  - apps/web/src/AgentConfirmCard.tsx
  - apps/server/src/agentConfirmCard.ts
  - apps/server/src/repoConfirm.ts
  - packages/core/src/contract/agentConfirm.ts
---
<!-- ko -->
- **권한 이름**: 대화마다 자동 · 계획 먼저 · 읽기만 가운데 하나를 고르고, 격리가 없는 대화에서는 묻기도 고릅니다(12/25, 명세 138). 저장 값은 그대로라, 아래 글의 「계획」은 계획 먼저, 「읽기 전용」은 읽기만입니다. 「편집 자동」은 옛 값으로, 계획을 승인할 때의 「수정 자동」과 카드의 「늘 편집」으로만 생기고 그 대화의 메뉴 끝에 보입니다. 앱은 명령을 하는 일(읽기 · 편집 · 삭제 · 실행 · 웹 보기 · 외부)로 나누어 판정합니다([명령 판정](#/about/agents/command-verdict)).
- **이 대화의 권한**(10/29 결정, #314): 평소에는 권한 이름 한 줄만 보이고, 토글은 「상세 보기」로 펼친 표에 있습니다. 권한은 하는 일로 나눕니다(10/28 결정, #298): 읽기 · 편집 · 실행 · 웹 보기는 「자동 허용」 토글로 켜면 묻지 않고, 삭제 · 외부는 토글 없이 한 번씩 묻습니다. 12/23부터 「자동」에서는 git으로 그대로 되살릴 수 있는 지우기를 묻지 않습니다(#1477, [명령 판정](#/about/agents/command-verdict)). OS 격리가 걸린 대화의 명령은 금지 목록에 있는 것 등을 빼고 묻지 않습니다(12/2, [명령의 OS 격리](#/about/promises/command-sandbox)).
- 권한 이름을 고르면 토글이 그 기본값으로 맞춰집니다: 읽기 전용 · 계획은 읽기, 편집 자동은 읽기와 편집, 묻기는 모두 끔, 자동은 모두 켬입니다. 토글 하나를 바꾸면 이름이 「직접 정함」이 됩니다. 일하는 도중에 「자동」으로 바꾸면 「웹 보기」가 그 자리에서 켜져 공개 사이트를 더 묻지 않습니다(12/27 사용자 결정). 권한 이름을 바꿔 넓힌 읽기 · 편집 · 실행은 다음 차례부터 듣습니다. 격리된 Codex 대화의 접속은 대화를 열 때 정해져 다음 지시부터 듣습니다. 이 컴퓨터와 내부 네트워크의 페이지 읽기는 「웹 보기」가 켜져 있어도 매번 묻습니다(12/27).
- **허락 카드**: 꺼진 일을 하려 하면 허락 카드(하는 일 태그)가 뜨고 답할 때까지 기다립니다. 허락 · 계획 카드는 입력란 바로 위에 모이고, 여러 개면 하나씩 넘기며 답합니다(11/30 결정, #853). 긴 명령은 세 줄로 접히며, 대화 흐름에는 한 줄만 남습니다. 답은 1 허락 · 2 네, … 늘 · 3 거절 · 이유 쓰기(할 말을 적으면 에이전트가 그대로 읽음)입니다.
  - **카드 틀**(12/15 「대화 카드 모음」): 답할 카드는 모두 같은 틀입니다. 머리줄에 차례 점 · 갈래 태그(허락 · 질문 · 제안) · 묻는 말 · 오른쪽 도구, 그 아래 흰 내용 상자(명령 · 계획 · 시안 · 만들 것을 앱에서 보이는 모양 그대로), 맨 아래 앱 기본 크기 단추 줄입니다. 단추 줄 왼쪽은 고치는 쪽(거절 · 이유 쓰기, 수정), 오른쪽은 끝내는 쪽이고 맨 오른쪽 검은 단추 하나가 주 행동입니다. 번호 키는 그대로이고 번호는 단추 툴팁에 있습니다. 허락 · 계획은 「허락」, 시안 · 질문은 「질문」, 피드백 · 프로젝트 · 프로젝트 정보 · 설정 제안은 「제안」(누르면 앱이 만들거나 바꿈) 갈래입니다(AgentAskParts.tsx). 프로젝트 정보 카드는 [개요와 프로젝트 수정](#/about/project/project-info)에 있습니다(12/23).
  - **에이전트의 설명**(12/23 사용자 결정, 시안 permit-one-press): 에이전트가 명령에 한 문장 설명을 적었으면(Claude Bash의 description) 모든 허락 카드가 맨 위 상자 「에이전트의 설명」에 그 문장을 보이고, 그 아래 「묻는 까닭」을 둡니다. 명령은 접혀 「<하는 일> 명령 전문 보기 · n줄」(예: 「외부 명령 전문 보기 · 6줄」)로 펼칩니다. 설명은 에이전트가 적은 말이라 참고로만 보이고, 묻는 까닭 · 하는 일 태그 · 칠 문장은 앱이 정합니다. 설명이 없으면 「에이전트의 설명」 없이 지금처럼 묻는 까닭과 명령을 바로 보입니다. 무거운 카드의 「삭제」 상자는 접지 않고 늘 보입니다. 「늘」을 고를 수 있는 카드는 접어도 명령 첫 줄을 한 줄로 보여, 무엇을 늘 허락하는지 보지 않고 누르지 않게 합니다(12/25 검토). 중앙 대화의 우회 카드는 앱이 적은 명령 · 까닭 · 폴더 세 줄이라 접지 않습니다(까닭이 곧 에이전트의 설명). 다른 도구(MCP 등)의 description 칸은 보낼 글이라 설명으로 보이지 않습니다. 보이지 않는 글자(폭 없는 글자 · 방향 바꾸는 글자 · 공백)만 있는 설명은 없는 것으로 보고, 섞인 제어 · 방향 글자는 지웁니다.
  - 앱 고치기 대화의 보호 경로 카드에는 「늘」 대신 「허락 · PR을 합칠 때까지 이 파일은 묻지 않기」가 있습니다(12/27, [에이전트가 앱을 고치는 길](#/about/settings/how-agents-fix-the-app)).
  - 읽기 · 편집 · 웹 보기의 「늘」은 그 토글을 켭니다. 실행의 「늘」은 그 프로그램만 허락하고(「이 대화의 권한」에서 ×로 지움), 한 줄에 프로그램이 여럿이면 모두 허락된 때만 묻지 않습니다. 삭제 · 외부에는 「늘」이 없습니다.
  - **무거운 허락**: git으로 되돌릴 수 없는 일(기본 원칙의 목록)은 「네」 대신 「사용자는 <대상>을 허용합니다」를 그대로 쳐서 허락합니다. 대상은 그 일 하나입니다(예: 「notes/a.md 삭제」). 문장은 복사 칸(오른쪽 끝 복사 단추)에 있고, 그 아래 입력란에 붙여 넣거나 씁니다. 카드는 명령 위에 「삭제」 상자를 두어 지울 파일 · 폴더를 이름(굵게) · 경로(옅게)로 보이고, 폴더는 안의 파일 수, 노트는 노트 제목을 보입니다. 에이전트가 적은 명령 설명은 「에이전트의 설명」에 참고로만 둡니다(12/25, 12/15 사용자 「긴 명령 대신 파일 이름과 역할」. 아래 「에이전트의 설명」). 「삭제」 상자가 있으면 무엇을 지우는지 다 보이므로, 문장을 치는 대신 빨간 「n개 삭제」 버튼 한 번으로 허락합니다(12/25 사용자 결정). 그 버튼은 번호 키로 눌리지 않고, 「늘」도 없습니다. 상자는 묻지 않고 지우기와 같은 읽기로, 지우는 것을 빠짐없이 보일 수 있을 때만 생깁니다: 줄의 조각이 모두 rm · git rm이고, 경로가 글자 그대로이며 디스크에 있고, 절대 경로이거나 줄이 `cd /절대경로 &&`로 시작할 때(대화의 셸은 앞 차례의 cd를 기억합니다). 변수 · 글로브 · 따옴표가 든 줄, 없는 경로, 저장소 밖이나 .git 안의 경로, 링크를 거치는 경로, 20개가 넘는 목록은 상자 없이 명령만 보이고 문장을 받습니다. 버튼을 누른 뒤 실행 직전에 다시 읽어 지울 것이 바뀌었으면 하지 않고 에이전트가 다시 묻게 하며, 앱을 다시 켠 뒤의 카드도 새 카드로 다시 묻습니다. 그 상자가 있으면 아래 명령 상자의 이름은 「명령」입니다. 맞을 때만 단추 줄의 「허락」이 켜지고 Enter로도 보냅니다(빈칸 · 끝 마침표 차이는 넘깁니다). 친 문장은 답한 뒤의 한 줄에 남습니다. 앱이 지금 무겁게 묻는 것은 지우기 전부, 강제 올리기, 남에게 닿는 보내기(메일 · 메시지 · 공개 게시)입니다. 앱이 다 읽지 못했을 뿐인 명령은 문장 없이 한 번 누르고, 카드가 읽지 못했다고 묻고 까닭을 보입니다(12/23, 읽지 못한 곳이 있는 외부 명령도. 그 태그는 「실행」. 12/24부터 읽지 못한 곳이 있는 실행 명령도 같고, 사용자만 답하며 「늘」이 없습니다, 명세 132). 합치기 · 비밀처럼 더 또렷한 까닭이 있으면 그 까닭을 보입니다. 합치기 · 다시 시작 · 지우기 · git 내부 · 노트 · 계정의 까닭은 브랜치 이름이나 PR 제목의 낱말로도 정해지므로, 카드는 그 일을 하는 명령이라고 말하지 않고 그런 글이 명령에 있어 묻는다고 말합니다(12/23). 그 줄에 지우기 · 강제 올리기 · 보내기가 보이면 그 조각만 대상으로 문장을 받습니다. `xargs` · `parallel` 같은 앞말 뒤에 낱말이 몇 개든 앱은 끝까지 읽습니다. 파일 이름은 빈칸이나 `*`가 있어도 세지 않습니다. 다만 40번째 낱말 뒤에 프로그램 이름(`git` · `rm` 등)이나 셸이 펼치는 글(변수 · 중괄호 · 돌리기)이 40개를 넘으면, 서버가 멈추지 않게 가리지 않고 문장을 받습니다(12/24, 명세 132). 강제 올리기는 같은 줄의 변수 · 중괄호 · `git -c` 설정으로 적은 것도 봅니다. 내 저장소 push와 PR 열기는 한 번 누릅니다. osascript는 바깥 카드에서 무겁습니다. 공개 저장소 push, git에 없는 글 덮어쓰기, 저장소에 저장된 git 별칭 · 설정의 push, 배포 도구(vercel · mkdocs gh-deploy), 「늘」로 허락한 실행(run:glab · run:mail)의 보내기, 목록에 없는 보내는 도구(스크립트 · make · nc · gsutil 등)는 아직 가려내지 못해 문장을 받지 않습니다.
    - 지우기 카드는 대상이 git이 추적하는 파일이어도 모두 문장입니다(「자동」에서 묻지 않는 지우기는 카드가 없음). 앱은 카드를 잴 때 git을 돌리지 않습니다: 에이전트가 고친 저장소 설정의 명령이 격리 밖에서 돌 수 있고, 에이전트 셸의 자리도 알 수 없기 때문입니다.
  - PR 닫기(`pr_close`)는 어느 권한에서나 이 카드로 묻습니다. 「늘」이 없고 사용자만 답합니다(12/27, [에이전트가 앱을 고치는 길](#/about/settings/app-fix)).
  - PR 댓글(`pr_comment`)도 같습니다. 카드는 받는 PR과 댓글 전문을 접지 않고 보이고, 문장 대신 「댓글 올리기」 버튼 한 번으로 허락합니다. 이 버튼은 번호 키로 눌리지 않습니다(1/2).
- **계획 카드**: 「계획」 권한의 대화는 계획 카드에 답 넷으로 답합니다: 1 허락 · 자동(첫 단추, 12/26) · 2 허락 · 수정 자동 · 3 허락 · 하나씩 확인(편집마다 묻는 「묻기」 권한. 전 이름 「네, 수동」은 온전한 「네」가 아니라서 바꿈, 12/1 결정, #918) · 4 아니요, 바꿀 점 쓰기(그 자리에 바꿀 것을 씀). 고른 답이 그 뒤의 권한이 되고, 토글도 메뉴에서 고를 때처럼 그 기본값으로 맞춰집니다(12/27). 숫자 키로도 고릅니다. 계획 카드는 사용자만 답합니다(카드에 적힘, 11/30).
  - 「계획」이 아닌 권한의 대화가 계획을 내면(ExitPlanMode) 카드 없이 지나갑니다. 이때 도구는 에이전트에게 「사용자가 계획을 승인했다」고 답하므로, 앱은 그 뒤에 「이 계획은 사용자에게 보이지 않았고 아무도 승인하지 않았다」고 덧붙입니다(12/25). 사용자의 승인이 필요한 계획이면 에이전트가 답글에 계획을 적고 묻습니다.
  - 카드의 계획은 Claude Code가 계획 파일에서 읽어 넣습니다. 격리에 든 앱 고치기 대화는 이 파일을 작업 폴더의 `planning/`에 둡니다(12/27). 계정 폴더의 기본 자리는 읽기 거절 규칙이 막아 카드가 비었습니다. git이 이 폴더를 무시하므로 계획은 PR에 들지 않습니다.
- **질문 카드**(12/13): 에이전트가 AskUserQuestion으로 물으면 허락 카드의 코드 상자 대신 질문 카드가 뜹니다. 묻는 말은 머리줄에, 번호 붙은 선택지(이름과 옅은 설명)와 「직접 쓰기」는 내용 상자에 있고, 여럿 고르기 질문은 여러 개를 고릅니다. 질문이 여럿이면 한 장씩 넘깁니다: 답할 카드 묶음과 같은 「‹ 1 / 3 ›」(CardPager)이 질문 머리줄에 있고, 하나 고르기 질문은 고르면 다음 장으로 갑니다. 「보내기」는 지금 질문에 답하면 켜지고, 누르면 남은 질문으로 넘어가며, 남은 질문이 없으면 답을 모두 보냅니다(12/23). 「건너뛰기」는 지금 질문을 답 없이 넘깁니다. 빨리 두 번 눌러도 한 질문만 건너뜁니다. 질문 하나 · 하나 고르기면 누르는 즉시 보냅니다. 키보드로도 답합니다: 번호 키는 그 번호의 선택지(마지막은 「직접 쓰기」)를 고르고, `⌘↵`는 「보내기」입니다(12/26). 고른 답은 도구의 답으로 에이전트에게 갑니다. 머리줄 오른쪽 끝의 ×(답하지 않고 닫기)는 도구를 거절하고, 모두 건너뛴 것도 닫은 것과 같습니다. 건너뛰거나 닫은 질문은 에이전트에게 답이 없고, 승인도 선택도 아니며, 그 답이 있어야 하는 일은 하지 말라고 갑니다. 이 도구는 무엇도 바꾸지 않으므로 권한 판정을 거치지 않고, 사용자만 답합니다(중앙은 답하지 못함).
- **확정 카드**(12/23): 프로젝트 대화가 브랜치의 일을 마치면 「확정할까요?」 카드를 띄웁니다(도구 `confirm_ask`). 카드는 저장소와 공개 여부, 올릴 컴퓨터, 브랜치 → 기본 브랜치, 바뀐 파일 수, PR 제목, 설명 항목과 근거 커밋을 보입니다. 어느 설명에도 없는 커밋은 「설명 없는 커밋」으로 따로 보입니다. 답은 1 확정(올리기 · PR · 합치기) · 2 PR까지만 · 3 하지 않기 · 4 아니요, 할 말 쓰기입니다. 누르면 브랜치가 있는 컴퓨터의 앱이 합니다. 대화는 GitHub 로그인을 받지 않습니다.
  - **브랜치만 올리기**(12/31): 백업처럼 PR이 필요 없으면 대화가 「브랜치만 올릴까요?」 카드를 띄웁니다. 답은 1 올리기 · 2 하지 않기 · 3 아니요, 할 말 쓰기입니다. 앱은 브랜치를 GitHub의 같은 이름으로 올리기만 하고, PR을 열거나 합치지 않습니다. 그 브랜치에 열린 PR이 있으면 커밋이 그 PR에도 들어가므로 카드가 번호를 모두 보입니다. 올리기 바로 전에 다시 보아, 카드에 없던 열린 PR이 있으면 올리지 않고 멈춥니다. 공개 저장소의 문장과 멈추는 조건은 확정 카드와 같습니다.
  - 지식 라이브러리 대화는 이 카드를 열지 못합니다. 도구 `confirm_ask`도 받지 않습니다. 대화는 이 컴퓨터에만 있는 브랜치와 커밋을 사용자에게 알립니다(12/26).
  - 공개 저장소에서는 「사용자는 <소유자/저장소>에 공개로 올리기를 허용합니다」를 쳐야 1과 2가 켜집니다. 공개인지 읽지 못하면 공개로 봅니다.
  - 그 브랜치에 열린 PR이 이미 있으면 그 PR에 올립니다. 카드가 번호를 보이고, 그 PR의 제목과 설명은 고치지 않습니다.
  - 합치기는 커밋과 작성자를 그대로 남깁니다(merge commit). GitHub 검사가 도는 중이면 60분까지 기다리고, 앱을 다시 켜면 그때부터 다시 60분을 셉니다. 60분이 지난 뒤에도 멈추기 전에 1분쯤 더 확인하고, 그때 검사가 초록이면 합칩니다.
  - 카드를 연 뒤 새 커밋이 생기거나, 검사가 실패하거나, 기본 브랜치와 부딪히거나, 올릴 권한이 없으면 합치지 않습니다. 까닭은 접힌 카드와 대화에 보입니다.
  - 합치기 요청과 바로 뒤의 확인이 함께 실패하면(잠깐 끊김) 앱이 다음 확인 때 요청을 다시 보냅니다. 다시 보내기 전에 합쳐졌는지와 새 커밋이 없는지를 먼저 봅니다. 기다리는 60분 안에서는 몇 번이든 다시 보냅니다(12/24, 명세 132).
  - 답한 뒤 앱이 꺼져 있었으면, 다시 켠 앱이 얼마나 늦었든 고른 일을 끝까지 합니다. 카드에 적힌 커밋 그대로일 때만입니다. 멈추려면 PR을 닫거나 브랜치에 커밋을 더합니다. PR이 아직 없으면 이 컴퓨터의 브랜치를 지워도 됩니다. 그 일을 직접 올려 합쳤다면 브랜치를 지우세요. 남아 있으면 앱이 다시 올릴 수 있습니다(12/24, 명세 132).
  - 올리는 중이거나 검사를 기다리는 대화를 보관해도 앱은 일을 끝까지 합니다. 그동안은 원문을 압축하지 않고, 끝난 뒤에 매시간 정리가 압축합니다. 보관한 대화는 결과 알림을 받지 않습니다. 결과는 카드에 남고 대화를 꺼내면 보입니다. 꺼낸 뒤에는 다음에 앱이 결과를 전합니다(12/23, 명세 131).
  - 이 수정 전에 보관하면서 압축되어 멈춘 카드는 앱을 다시 켤 때 풀어서 잇습니다. 늦었어도 끝까지 합니다(12/24, 명세 132).
- **시작 권한**: 새 대화는 「자동」으로 시작합니다. 종류마다 고르던 시작 권한은 없앴고, 저장된 옛 값이 더 좁으면 「묻지 않게 바꾸기」를 누를 때까지 그 값으로 시작합니다(12/25, [대화 기본 설정](#/about/settings/conversation-defaults)). 새 설치에서는 격리되어 도는 대화만 「자동」, 아니면 「묻기」로 시작합니다(12/26). Codex · Gemini는 **격리가 없는 대화의 권한**보다 넓게 시작하지 않습니다. 대화 안에서 바꾼 권한은 그 대화에만 먹습니다.
- **OS 격리**(11/28 결정, #774): 연구 프로젝트 · 지식 · 중앙 대화의 명령은 운영체제가 가둡니다. 쓰기 · 읽기 · 네트워크의 벽과 이 컴퓨터로 나가지 못하는 것(12/1)은 [명령의 OS 격리](#/about/promises/command-sandbox)에 있습니다.
### 목적
- 에이전트가 일하는 동안 사용자가 매번 묻는 카드에 붙잡히지 않으면서, 되돌릴 수 없는 일은 사용자가 정하게 합니다.
### 의도
- 묻지 않고 할 일은 하는 일의 갈래로 정하고, 되살릴 수 없는 삭제와 밖으로 보내기는 한 번 묻습니다. 계획처럼 방향을 정하는 답은 사용자만 합니다.
### 종결 조건
- 사용자는 권한과 허락 카드를 실제 연구에 쓴다.
- 사용자는 대화마다 권한을 골라 에이전트가 묻는 횟수를 줄인다.
- 사용자는 허락 카드에서 「늘」로 한 프로그램만 허락하고, 그 프로그램이 다시 묻지 않는 것을 본다.
### 범위 밖
- 삭제 · 외부에 「늘」을 두는 것. 이 둘의 카드는 한 번씩 답합니다.
### 중단 조건
- 사용자가 대화마다 권한을 고르지 않고 하나의 권한으로 모든 대화를 돌리기로 할 때.
### 지킬 것
- 삭제 · 외부는 어느 권한에서도 「늘」 없이 한 번씩 묻습니다(OS 격리 안의 명령은 격리 규칙을 따르고, 「자동」에서 git으로 그대로 되살릴 수 있는 지우기는 묻지 않음, #1477).
- 실행의 「늘」은 그 프로그램만 허락합니다. 한 줄에 다른 프로그램이 붙으면 다시 묻습니다.
- 계획 카드와 읽지 못한 명령 카드는 사용자만 답합니다. 중앙이 대신 답하지 않습니다.
- 앱이 무겁다고 가려낸 일은 사용자가 친 문장으로만 허락합니다. 중앙은 이 카드에 답하지 않고, 서버도 친 문장을 다시 견줍니다.
- 확정 카드는 사용자만 답합니다. 앱은 카드에 적힌 끝 커밋만, 강제로 올리지 않고, 연구 저장소의 훅과 설정을 쓰지 않고 올립니다.
- Codex · Gemini는 「격리가 없는 대화의 권한」보다 넓게 시작하지 않습니다. 대화 안에서 바꾼 권한은 그 대화에만 먹습니다.
### 결정
- **실행의 「늘」이 뒤에 붙인 다른 프로그램까지 돌리지 않는다.** (2026-11-21)
  - 출처: #618
- **권한에 「자동」을 더한다: 읽기 · 작업 폴더 명령 · 웹은 묻지 않고 크리티컬한 일만 묻는다.** (2026-11-23)
  - 출처: #667
- **계획 카드는 사용자만 답한다.** (2026-11-30)
  - 출처: #879
- **허락을 가볍고 무거운 둘로 나눈다: git으로 되돌릴 수 없는 일은 「사용자는 <대상>을 허용합니다」를 쳐서 허락하고, 그 밖은 한 번 누른다.** (2026-12-09)
  - 까닭: 되돌릴 수 없는 일을 번호 하나로 허락하지 않게(사용자 결정 12/5).
- **무거운 보내기는 남에게 닿는 것(메일 · 메시지 · 공개 게시 · 공개 저장소 push)만이다. 내 개인 저장소 push와 PR 열기는 가볍다. 대상은 그 일 하나다(사용자 결정 12/8). 앱은 아직 공개 저장소 push를 가려내지 못한다. PR 댓글 도구는 예외다: 문장을 치지 않고, 전문이 다 보이는 카드에서 버튼 한 번으로 올린다(사용자 결정 1/2, 시안 pr-comment-a-press). 셸의 `gh`로 다는 댓글과 다른 공개 게시는 그대로 문장이다.** (2026-12-09)
  - 까닭: 예외를 둔 것은 올라갈 글이 카드에 모두 보이고, 댓글마다 문장을 치면 터미널에서 직접 올리는 것보다 손이 덜 가지 않기 때문이다.
  - 다시 볼 때: 읽지 않고 누른 댓글이 올라간 일이 생길 때.
  - 출처: 피드백 1/2 01:20
- **지우기는 모두 무겁다. git 상태로 좁히던 것을 뺀다(사용자 결정 12/9 「좁히기를 뺀」).** (2026-12-09)
  - 까닭: 카드를 잴 때 git을 돌리면 에이전트가 고친 설정의 명령이 서버에서 돌고, 에이전트 셸의 자리를 알 수 없다.
- **이 앱 저장소의 `claude/*` 브랜치 push는 공개 저장소지만 묻지 않는다. 그 브랜치는 PR 검토를 거쳐야 main에 들어간다(사용자 결정 「예외로 둠」). main push와 남의 저장소 push는 그대로 묻는다.** (2026-12-09)
- **프로젝트 대화의 올리기 · PR · 합치기는 「확정할까요?」 카드 하나로 한다. 앱이 대신 하고, 대화의 격리는 풀지 않는다(사용자 결정 「시안 confirm-card로 진행」).** (2026-12-23)
  - 까닭: 격리된 대화는 GitHub에 올릴 수 없어, 사용자가 터미널 명령을 받아 직접 돌려야 했다. PR 없이 브랜치만 올리는 일은 12/31 사용자 결정으로 따로 된 카드로 묻는다: 「확정」을 잘못 눌러 합쳐지는 일이 없게.
  - 다시 볼 때: 파일을 골라 확정하는 일(할 일 97의 3단계)이 이 카드를 넓힐 때.
  - 출처: 피드백 12/14 14:40 · 12/31 00:52
- **앱이 다 읽지 못했을 뿐인 명령은 문장 없이 한 번 눌러 허락한다. 보이는 지우기 · 강제 올리기 · 보내기만 문장의 대상이고, 명령 전문은 문장에 넣지 않는다(사용자 결정 「이렇게 하자」).** (2026-12-23)
  - 까닭: 긴 명령이 문장에 들어가 읽지 않고 붙여 넣게 되었다. 앱이 읽지 못한 글 속에 숨은 지우기가 한 번 눌러 지나갈 수 있음은 감수한다.
  - 다시 볼 때: 한 번 누른 명령이 숨은 지우기를 돌린 일이 생기면.
  - 출처: #1496
- **계획을 승인하는 첫 단추는 「허락 · 자동」이다. 수정 자동 · 하나씩 확인 · 거절은 그대로 둔다.** (2026-12-26)
  - 까닭: 계획을 읽고 승인했으면 하나씩 더 묻지 않고 끝까지 하게 한다.
  - 다시 볼 때: 자동으로 이어 간 대화가 계획에 없는 일을 했을 때.
  - 출처: 사용자 결정(12/26 「추천대로 진행」)

<!-- en -->
- **Permission names**: each conversation picks one of Auto, Plan first and Read only, and Ask when it is not isolated (12/25, spec 138). Saved values are unchanged, so below Plan means Plan first. Auto edit is an earlier value: only approving a plan with auto-edit and "Always for edits" on a card produce it, and it shows at the end of that conversation's menu. The app judges commands by what they do (read, edit, delete, run, web view, outside) ([Command checks](#/about/agents/command-verdict)).
- **This conversation's permissions** (10/29 decision, #314) normally shows only the permission name, and "Details" opens the table with the toggles. Permissions are split by what is done (10/28 decision, #298): reading, editing, running and web viewing stop asking when their "Allow automatically" toggle is on, while deleting and outside actions have no toggle and ask once. Since 12/23, Auto does not ask for a delete that git can restore exactly (#1477, [Command checks](#/about/agents/command-verdict)). Commands in a conversation under OS isolation do not ask, except those on the blocked list and similar (12/2, [OS isolation for commands](#/about/promises/command-sandbox)).
- Picking a permission name resets the toggles to its defaults: Read only and Plan turn on reading, Auto edit reading and editing, Ask none and Auto all. Changing one toggle renames it to "Custom". Switching to Auto while the agent works turns Web on at once, so public sites stop asking (user decision 12/27). Reading, editing and running widened by a new permission name apply from the next turn. The connections of an isolated Codex conversation are set when it opens, so they change from the next instruction. Reading a page on this computer or the local network asks every time even with Web on (12/27).
- **Permission cards**: when the agent tries something switched off, a permission card (with a tag for what it does) shows and waits for the user's answer. Permission and plan cards gather right above the input box and are answered one at a time (11/30 decision, #853). A long command folds to three lines, and only one line stays in the conversation. The answers are 1 Allow · 2 Yes, always … · 3 Decline with a reason (what the user types is read by the agent as it is).
  - **Card frame** (12/15 "Chat cards"): every answer card has the same frame. The head line has the turn dot, a kind tag (Approval · Question · Proposal), the question and the tool on the right; below it a white content box shows the command, plan, mockup or thing to create as it looks in the app; at the bottom is a row of default-size buttons. The left of the row holds the changing actions (decline with a reason, edit), the right the finishing ones, with one black primary button at the far right. Number keys still work, and each button's tooltip shows its number. Permission and plan cards are Approval, mockup and question cards are Question, feedback, project, project info and settings proposals are Proposal (the app makes or changes it on click) (AgentAskParts.tsx). The project info card is described in [Overview and editing a project](#/about/project/project-info) (12/23).
  - **Agent's description** (user decision 12/23, mockup permit-one-press): when the agent wrote a one-sentence description for the command (the description of Claude's Bash), every permission card shows it in a top box "Agent's description", with "Why it asks" below it. The command is folded and opens with "Show the <what it does> command · n lines" (for example "Show the Outside command · 6 lines"). The description is the agent's own words, shown for reference only; the reason, the tag for what it does and the sentence to type are set by the app. Without a description there is no "Agent's description", and the card shows the reason and the command right away as before. The "Delete" box of a heavy card is never folded. A card that offers "Always" keeps the command's first line visible even when folded, so that "Always" is never pressed without seeing what it covers (12/25 review). The central conversation's bypass card is not folded, because its text is three lines written by the app: command, reason and folder (the reason is the agent's description). The description field of other tools (MCP and the like) is text to send, so it is not shown as a description. A description made only of invisible characters (zero-width, direction controls, spaces) counts as absent, and control and direction characters mixed into one are removed.
  - In an app-fix conversation, the card for a protected path has "Allow, and do not ask for this file until the PR is merged" instead of "Always" (12/27, [How agents fix the app](#/about/settings/how-agents-fix-the-app)).
  - "Always" for reading, editing and web viewing turns that toggle on. "Always" for running allows only that program (remove it with × in This conversation's permissions), and a line with several programs runs without asking only when all of them are allowed. Deleting and outside actions have no "Always".
  - **Typed approval**: a step that git cannot undo (the list in the working principles) is allowed by typing "The user allows <target>" exactly, not by "Yes". The target is that one step (for example "deleting notes/a.md"). The sentence sits in a copy box (copy button at the right end), and the user pastes or types it in the field below. Above the command, a "Delete" box shows each file or folder by name (bold) and path (muted), with the number of files in a folder and the title of a note. The description the agent wrote for the command sits under "Agent's description", for reference only (12/25; user 12/15 "file names and roles instead of long commands"; see "Agent's description" below). With the "Delete" box, everything to be deleted is visible, so a red "Delete n" button allows it in one click instead of a typed sentence (user decision 12/25). That button does not respond to number keys and has no "Always". The box appears only when the app can show everything that is deleted, read the same way as deletes that need no question: every piece of the line is rm or git rm, the paths are literal and exist on disk, and they are absolute or the line starts with `cd /absolute &&` (the chat shell remembers an earlier cd). Lines with variables, globs or quotes, missing paths, paths outside the repository or inside .git, paths through links, and lists of more than 20 show only the command and take the sentence. Right before running, the app reads the list again; if it changed, nothing runs and the agent asks again. A card answered after a restart asks again with a new card. When the box is there, the command box below is named "Command". "Allow" in the button row turns on only when it matches, and Enter sends too (spaces and a trailing period are ignored). The typed sentence stays in the folded line after the answer. The app now asks for typed approval for every delete, force pushing, and sending that reaches other people (email, messages, public posts). A command the app merely could not read in full takes one click without a sentence, and the card says that it could not read the command and why (12/23; outside commands with an unread part too, tagged "Run"; since 12/24 run commands with an unread part too, answered only by the user and without "Always", spec 132). If there is a clearer reason, such as a merge or a secret, the card shows that reason. The reasons merge, restart, delete, git internals, notes and accounts can also come from a word in a branch name or a pull request title, so the card does not say that the command does that; it says that the command has such text and that this is why it asks (12/23). When a delete, force push or send is visible in such a line, the sentence covers only those pieces. The app reads a line to the end however many words follow a prefix such as `xargs` or `parallel`. File names do not count, even with spaces or `*`. But when more than 40 words after the 40th are program names (`git`, `rm` and so on) or text the shell expands (variables, braces, redirections), the app takes the sentence without telling them apart, so that the server does not freeze (12/24, spec 132). A force push also counts when the same line writes it through a variable, braces or a `git -c` setting. Pushing to your own repository and opening a pull request take one click. The app cannot yet tell pushes to a public repository, overwrites of text that git does not keep, pushes through git aliases or config saved in the repository, deploy tools (vercel, mkdocs gh-deploy), sends through a run allowed with "Always" (run:glab, run:mail) or senders it does not list (scripts, make, nc, gsutil and the like), so those do not ask for a sentence. osascript is heavy on outside cards.
    - Every delete card needs the sentence, even for files git tracks (a delete that Auto does not ask about has no card). The app does not run git while weighing a card: repository config the agent can change could run commands outside isolation, and the app cannot see the agent shell's directory.
  - Closing a pull request (`pr_close`) asks with this card in every permission. It has no "Always", and only the user answers it (12/27, [How agents fix the app](#/about/settings/app-fix)).
  - Commenting on a pull request (`pr_comment`) works the same way. The card shows the pull request and the whole comment unfolded, and one press of "Post comment" allows it instead of a typed sentence. Number keys do not press that button (1/2).
- **Question cards** (12/13): when an agent asks with AskUserQuestion, a question card shows instead of a permission card with a code box. The question is on the head line, and the numbered options (name and a light description) and "Write my own" are in the content box; a pick-any question takes several. Several questions page one at a time with the same "‹ 1 / 3 ›" pager as the stacked answer cards (CardPager), on the question's head line; a single-pick question moves on when picked. "Send" turns on once the current question has an answer; it moves to a question that is left, and sends every answer when none is left (12/23). "Skip" passes the current question without an answer. A quick double click skips only one question. With one single-pick question a click sends at once. The keyboard works too: a number key picks that option (the last one is "Write my own"), and `⌘↵` sends (12/26). The picks go back to the agent as the tool's answer. The × at the right end of the head line (Close without answering) declines the tool, and skipping every question is the same as closing. For a skipped or closed question the agent is told that there is no answer, that this is neither an approval nor a choice, and not to do anything that needs the answer. The tool changes nothing, so it skips the permission verdict, and only the user answers it (central cannot).
- **Plan cards**: a conversation on Plan answers the plan card with four answers: 1 Allow, auto (the first button, 12/26) · 2 Allow, auto-edit · 3 Allow, confirm one by one (Ask, which asks for each edit; formerly "Yes, manual", renamed because it was not a full "yes", 12/1 decision, #918) · 4 No, say what to change (type the change there). The chosen answer becomes the permission from then on, and the toggles reset to its defaults just as when it is picked in the menu (12/27). Number keys pick it too. Only the user answers plan cards (the card says so, 11/30).
  - When a conversation on a permission other than Plan puts out a plan (ExitPlanMode), it passes without a card. The tool then tells the agent that the user approved the plan, so the app adds afterwards that this plan was not shown to the user and no one approved it (12/25). If the plan needs the user's approval, the agent writes it in its reply and asks.
  - Claude Code fills the card's plan from a plan file. An isolated app-fixing conversation keeps this file in `planning/` of its work folder (12/27): the default place in the account folder is closed by the read deny rules, which left the card empty. Git ignores this folder, so a plan never enters a pull request.
- **Confirm card** (12/23): when a project conversation has finished the work on a branch, it opens a "Confirm this?" card (tool `confirm_ask`). The card shows the repository and whether it is public, the computer that will push, branch → default branch, the number of changed files, the pull request title, and the descriptions with their commits. Commits that no description covers show separately as "commits without a description". The answers are 1 Confirm (push, pull request, merge) · 2 Pull request only · 3 Do not do it · 4 No, write a note. The app on the computer that has the branch then does the work. The conversation never gets the GitHub login.
  - **Push only the branch** (12/31): when no pull request is needed, for example for a backup, the conversation opens a "Push only the branch?" card. The answers are 1 Push · 2 Do not do it · 3 No, write a note. The app only pushes the branch to the same name on GitHub. It opens no pull request and merges nothing. When the branch already has open pull requests, the commits also go into them, so the card shows every number. The app looks again right before the push and stops without pushing when there is an open pull request that the card did not show. The sentence for a public repository and the reasons to stop are the same as on the confirm card.
  - A knowledge library conversation cannot open this card and does not get the tool `confirm_ask`. It tells the user which branch and commits are only on this computer (12/26).
  - For a public repository, 1 and 2 turn on only after the user types "The user allows publishing to the public repository <owner/repository>". A repository whose visibility cannot be read counts as public.
  - When the branch already has an open pull request, the app uses it. The card shows its number, and its title and description stay as they are.
  - The merge keeps the commits and their authors as they are (merge commit). While GitHub checks run, the app waits up to 60 minutes. After an app restart it counts 60 minutes again from that moment. After the 60 minutes it looks for about one more minute before it stops, and merges if the checks are green then.
  - The app does not merge when a new commit appeared after the card opened, a check failed, the branch conflicts with the default branch, or there is no permission to push. The folded card and the conversation show the reason.
  - When the merge request and the check right after it both fail (a short network cut), the app sends the request again at the next check. Before sending again it first looks whether the pull request was merged and whether a new commit appeared. Within the 60 minutes of waiting it sends again as often as needed (12/24, spec 132).
  - When the app was off after the user answered, the restarted app finishes the chosen work, however late. It does so only for the commit shown on the card. To stop it, close the pull request or add a commit to the branch. While there is no pull request yet, deleting the branch on this computer also stops it. If you pushed and merged the work yourself, delete the branch; otherwise the app may push it again (12/24, spec 132).
  - Archiving a conversation while the app pushes or waits for checks does not stop the work. The app does not compress that conversation meanwhile; the hourly tidy compresses it after the work ends. An archived conversation gets no result message. The result stays on the card and shows when the conversation is taken out. After that, the app tells the conversation the result the next time it delivers results (12/23, spec 131).
  - A card that stopped because its conversation was archived and compressed before this fix is unpacked and continued when the app starts. It is finished however late it is (12/24, spec 132).
- **Starting permission**: a new conversation starts at Auto. The starting permission per conversation kind is gone; when an earlier saved value is narrower, conversations start at it until the user presses "Stop asking" (12/25, [Conversation defaults](#/about/settings/conversation-defaults)). On a new install only isolated conversations start at Auto, and the others at Ask (12/26). Codex and Gemini never start wider than **Permission without isolation**. A permission changed inside a conversation applies to that conversation only.
- **OS isolation** (11/28 decision, #774): the operating system confines the commands of research project, knowledge and Central conversations. The walls for writing, reading and the network, and why commands cannot reach this computer (12/1), are in [OS isolation for commands](#/about/promises/command-sandbox).
### Purpose
- Keep the user from being held up by a card for every step while an agent works, and still leave the steps that cannot be undone to the user.
### Intent
- What runs without asking is set by the kind of work, and deletes that cannot be restored and sending outside ask once. Answers that set direction, such as plans, are the user's alone.
### Done when
- The user actually uses permissions and permission cards in their research.
- The user picks a permission per conversation and the agent asks less often.
- The user allows one program with "Always" on a card and see that program not ask again.
### Out of scope
- "Always" for deleting and outside actions. Their cards are answered one at a time.
### Stop when
- The user decides to run every conversation on one permission instead of picking per conversation.
### Keep
- Deleting and outside actions ask once in every permission, with no "Always" (commands inside OS isolation follow the isolation rules, and Auto does not ask for a delete that git can restore exactly, #1477).
- "Always" for running allows only that program. Another program added to the line asks again.
- Only the user answers plan cards and cards for commands that could not be read. Central does not answer them.
- A step the app finds heavy is allowed only by the sentence the user types. Central does not answer these cards, and the server checks the typed sentence again.
- Only the user answers confirm cards. The app pushes only the last commit shown on the card, never forces, and does not use the hooks or config of the research repository.
- Codex and Gemini never start wider than "Permission without isolation". A permission changed inside a conversation applies to that conversation only.
### Decisions
- **"Always" for running does not run other programs added to the line.** (2026-11-21)
  - Source: #618
- **Add the "Auto" permission: reading, work-folder commands and the web do not ask; only critical steps ask.** (2026-11-23)
  - Source: #667
- **Only the user answers plan cards.** (2026-11-30)
  - Source: #879
- **Approvals are split into light and heavy: a step that git cannot undo is allowed by typing "The user allows <target>", and everything else takes one click.** (2026-12-09)
  - Why: a step that cannot be undone should not be allowed with one number key (user decision 12/5).
- **Heavy sending is only sending that reaches other people (email, messages, public posts, pushing to a public repository). Pushing to your own personal repository and opening a pull request are light. The target is that one step (user decision 12/8). The app cannot yet tell pushes to a public repository. The pull request comment tool is an exception: no typed sentence, one press on a card that shows the whole text (user decision 1/2). A comment made with `gh` in the shell and other public posts still need the sentence.** (2026-12-09)
  - Why: the exception exists because the card shows all of the text, and typing a sentence for each comment would be no less work than posting from the terminal.
  - Revisit when: a comment goes out that the user pressed without reading.
  - Source: feedback 1/2 01:20
- **Every delete is heavy. Narrowing by git state is removed (user decision 12/9).** (2026-12-09)
  - Why: running git while weighing a card would run commands from config the agent controls on the server, and the app cannot see the agent shell's directory.
- **Pushing a `claude/*` branch of this app's repository is not asked about, although the repository is public. Such a branch reaches main only through a reviewed PR (user decision). Pushing main or another repository is still asked about.** (2026-12-09)
- **A project conversation pushes, opens a pull request and merges through one "Confirm this?" card. The app does the work, and the conversation stays isolated (user decision).** (2026-12-23)
  - Why: an isolated conversation cannot push to GitHub, so the user had to run terminal commands by hand. Pushing only a branch, without a pull request, is asked on its own card (user decision 12/31), so that a wrong press on "Confirm" cannot merge it.
  - Revisit when: confirming picked files (step 3 of to-do 97) widens this card.
  - Source: feedback 12/14 14:40 · 12/31 00:52
- **A command the app merely could not read in full is allowed with one click, without a sentence. Only visible deletes, force pushes and sends are the target of the sentence, and the whole command never goes into it (user decision).** (2026-12-23)
  - Why: long commands ended up in the sentence, so users pasted it without reading. A delete hidden in text the app cannot read may pass with one click; this is accepted.
  - Revisit when: a command allowed with one click ran a hidden delete.
  - Source: #1496
- **The first button that approves a plan is "Allow, auto". Auto-edit, confirm one by one and declining stay.** (2026-12-26)
  - Why: once the user has read and approved a plan, work runs to the end without asking step by step.
  - Revisit when: a conversation that continued on Auto does something the plan did not say.
  - Source: user decision (12/26)
