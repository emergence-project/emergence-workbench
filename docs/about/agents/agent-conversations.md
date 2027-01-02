---
id: conversations
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 앱에서 맡기는 대화, en: Conversations started from the app }
goal:
  ko: 사용자는 프로젝트 화면을 떠나지 않고 그 프로젝트의 일 하나를 에이전트에게 맡기고 결과를 받는다.
  en: The user hands one task in a project to an agent and gets the result without leaving the project.
summary:
  ko: 프로젝트 하나에 일 하나씩 에이전트에게 맡기는 대화입니다. 대화는 고른 프로젝트만 고치고 그 밖은 읽기만 하며, 범위 밖 일은 중앙에 중재를 요청합니다. 노트는 앱을 거쳐 수정 검토로 고칩니다.
  en: A conversation that hands one task in one project to an agent. It edits only the chosen projects and only reads elsewhere, and asks Central to mediate work outside its scope. Notes are edited through the app and go to edit review.
port: agent-chat
code:
  - packages/core/src/contract/agentChats.ts
  - apps/server/src/agentChats.ts
  - apps/server/src/agentChatsView.ts
  - apps/server/src/agentChatsSide.ts
  - apps/server/src/agentChatsAppPr.ts
  - apps/server/src/agentChatsResume.ts
  - apps/server/src/agentChatsBase.ts
  - apps/server/src/agentChatOlder.ts
  - apps/server/src/agentAskFull.ts
  - apps/server/src/agentChatsStored.ts
  - apps/server/src/agentChatsRun.ts
  - apps/server/src/agentRunner.ts
  - apps/server/src/agentResearchWrite.ts
  - apps/server/src/agentWriteCopies.ts
  - apps/server/src/routes/writeCopies.ts
  - apps/server/src/agentInbox.ts
  - apps/server/src/centralHelp.ts
  - apps/server/src/agentTalk.ts
  - apps/server/src/agentNoteTools.ts
  - apps/server/src/agentFieldTools.ts
  - apps/server/src/talkLedger.ts
  - apps/server/src/mcpTalk.ts
  - packages/core/src/contract/agentTalk.ts
  - apps/web/src/AgentTalk.tsx
  - apps/web/src/AgentChats.tsx
  - apps/web/src/AgentSide.tsx
  - apps/web/src/AgentProjectPick.tsx
  - apps/web/src/recordChat.ts
  - apps/web/src/api/agentChats.ts
  - apps/server/src/routes/agentChats.ts
  - apps/server/src/agentRun.ts
  - apps/server/src/agentSample.ts
  - apps/web/src/agentPanelOpen.ts
  - packages/core/src/contract/agentCloud.ts
  - apps/server/src/agentCloud.ts
  - apps/server/src/cloudLink.ts
  - apps/server/src/agentLift.ts
  - apps/server/src/appLift.ts
  - apps/server/src/routes/agentCloud.ts
  - apps/web/src/CloudChat.tsx
  - apps/server/src/cloudWatch.ts
  - apps/server/src/cloudNews.ts
  - apps/web/src/cloudName.ts
---
<!-- ko -->
- 프로젝트 하나에 일 하나씩 대화를 엽니다. 맥의 Claude Code(또는 고른 다른 에이전트)가 그 프로젝트 저장소에서 일합니다. 프로젝트 안에서는 오른쪽 사이드바의 에이전트가 지금 프로젝트의 대화이고, 기록의 질문 · 지시에서도 대화를 엽니다. 기록에 딸린 대화는 그 기록을 완료하면 보관함으로 갑니다.
- **어느 화면에서나**(11/16): 홈 · 피드백 · 소개 · 설정처럼 프로젝트 밖 화면에서도 오른쪽 사이드바에 에이전트가 열립니다. 중앙과 모든 곳의 대화를 그 자리에서 찾아 이어 가고, 거기서 새로 쓴 말은 중앙에게 갑니다. 목록의 순서는 [대화 목록과 보관함](#/about/agents/conversation-list)에 있습니다(12/28).
- **고칠 프로젝트**(11/8, 11/19): 새 대화에서 고칠 프로젝트를 여럿 고를 수 있고, 하나는 늘 남습니다. 대화는 처음 고른 프로젝트에서 열리고 **고른 프로젝트만 고칩니다**. 다른 프로젝트 · 라이브러리(개념노트)는 필요할 때 읽기만 하고 대화에 「범위 밖」으로 보입니다. 예전의 「전체」 범위는 없앴고, 전에 연 전체 · 주제 · 노트 대화는 그대로입니다. 프로젝트 안에서 연 새 대화는 그 프로젝트만 고칩니다.
- **중앙에 중재 요청**: 범위 밖을 고칠 일이나 대화 중에 만난 앱 버그는 에이전트가 `central_help`로 중앙 대화에 요청합니다. 중앙 대화는 그 대화가 도는 중에도 깨어나 맞는 하위 대화(그 프로젝트 · 앱 수정)를 엽니다. 같은 요청은 하나로 합치고, 중앙이 답하거나 사용자가 그 대화에 말하기 전에는 다른 요청을 받지 않습니다. 중앙은 자기가 열지 않은 대화에도 답합니다(12/23, 명세 111).
  - **요청의 결과**(12/23): 중앙이 요청을 맡거나, 맡은 대화의 일을 끝내 닫거나, 맡지 않으면 요청한 대화에 한 줄이 남습니다(「중앙이 요청을 맡음 · 맡은 대화 · 시각」). 맡은 대화의 이름은 링크입니다. 앱 고치기가 자리를 기다리면 맡음을 먼저 알리고, 대화가 열릴 때 링크를 알립니다. 이 줄은 요청한 대화를 깨우지 않고, 에이전트는 다음 차례에 함께 읽습니다. 보관한 대화에는 남기지 않습니다. 앱은 맡음 · 완료됨 · 맡지 않음을 중앙이 `chat_open` · `chat_send`에 요청한 대화를 적었을 때(`request`)와 `request_close`를 불렀을 때만 압니다. 중앙이 요청한 대화에 메시지로 답하면 그 답이 결과라 줄이 따로 없습니다. 그 어느 것도 없이 차례를 끝내면 「중앙이 요청을 읽음 · 아직 맡기지 않음」이, 합쳐지지 않은 맡은 대화를 사용자가 직접 보관하면 「요청을 맡은 대화를 보관함」이 남습니다. 맡은 대화의 PR이 합쳐졌거나 앱이 끝난 대화로 저절로 보관하면 중앙이 닫은 것과 같이 완료와 그 대화의 보고를 알립니다([중앙 대화](#/about/agents/central-conversation)의 저절로 깨어남).
- **대화끼리 말하기**(12/23 사용자 승인, 명세 111): 프로젝트의 대화는 두 층입니다(주 대화 → 하위 대화). 주 대화의 에이전트만 그 프로젝트에 하위 대화를 엽니다(`chat_open`). 작업 번호를 함께 주면 연 대화가 그 작업을 맡습니다(12/26, [작업](#/about/common/instructions)). 그 차례에 답을 받은 기록을 함께 주면 연 대화가 그 기록을 맡아 답합니다(2027-01-01, [에이전트가 답하는 기록](#/about/f-common/record-agents)). 사용자가 에이전트 · 모델 · 노력을 지시하면 그것으로 엽니다(12/28, [중앙 대화](#/about/agents/central-conversation)와 같은 규칙). 대화를 열지 않고 작업만 만들 때는 주 대화가 카드로 제안합니다(`task_propose`). 같은 프로젝트의 대화끼리는 `chat_message`로 말합니다.
  - **부탁**은 받는 대화를 깨우고, 첫 답은 부탁한 대화를 깨웁니다. **알림**은 깨우지 않고 다음 차례에 읽히며 답을 받지 않습니다. 보낸 대화에는 한 줄(「○○에 부탁함 · 답을 기다림」)이, 받은 대화에는 보낸 대화의 이름이 붙은 말풍선이 남습니다. 전한 말은 사용자의 승인이 아닙니다.
  - 사용자의 말 하나로 대화끼리 10차례까지 주고받습니다. 부탁 하나는 두 차례를 씁니다. 다 쓰면 그 말을 한 대화에 카드가 떠서 사용자가 「10차례 더」나 「여기서 멈춤」을 고릅니다. 그 대화에 새로 말해도 이어집니다.
  - 30분 안에 답이 없으면 「답 없음」으로 닫고 부탁한 대화에 알립니다. 늦은 답은 보이기만 합니다.
  - 일하는 중이거나 허락을 기다리거나 사용자가 멈춘 대화는 깨우지 않고 말을 모아 둡니다. 보관한 대화는 되살리지 않고 「받을 대화 없음」으로 알립니다.
- **중앙 대화와 피드백 가르기**(12/22): 지금 하는 일을 이어 가는 데 필요하면 중앙 대화에 요청하고, 앱에 대해 나중에 처리해도 되는 말은 피드백으로 남깁니다.
  - 중앙 대화: 다른 프로젝트 · 개념노트를 고칠 일, 지금 일을 막는 앱 버그. 중앙이 맞는 대화에 맡깁니다.
  - 피드백: 앱의 수정 · 질문 · 제안. 사용자가 카드의 「올리기」를 누르면 항목으로 남고, 사용자는 피드백 화면에서 처리와 답을 봅니다.
  - 같은 일은 둘 가운데 한 곳에만 남깁니다.
- 노트는 앱을 거쳐서만 고치고(수정 검토에 오름), 노트 파일을 바로 쓰지 못합니다. 고치는 동안 그 노트를 잡아 다른 대화가 같은 노트를 고치지 못합니다. 도는 대화와 사용 중인 파일은 `GET /api/agent-work`에도 보입니다.
- **코드와 자료는 쓰기 도구로 고칩니다**(12/25, 명세 136): 프로젝트 대화는 프로젝트 폴더 안의 코드와 자료를 파일 쓰기 도구(Write · Edit)로 고칩니다. 전에는 이 도구를 통째로 막아 에이전트가 파일을 셸로 썼고, 그만큼 오류와 차례가 늘었습니다.
  - 주제나 노트로 좁힌 대화도 같습니다(12/26 사용자 결정): 노트는 그 범위 안만 고치고, 코드와 자료는 그 프로젝트 저장소 어디나 고칩니다. 다른 프로젝트와 개념노트는 읽기만 합니다. 전에는 처음 받는 안내가 「범위 밖은 모두 읽기만」이라고 해서 에이전트가 코드를 고치지 않았습니다.
  - 닫힌 곳: `workbench/`(노트 · 기록 · 작업은 앱 도구로), 원자료 `sources/`, 보존본 `archive/`, git 내부, 폴더 밖. 적힌 글자가 아니라 실제로 써질 자리로 보므로 링크 · 대소문자 · 하드 링크를 거쳐도 막습니다. 셸의 격리가 쓰기를 막는 자리(git이 쓰는 훅 폴더 등)도 똑같이 막습니다: 실행기가 그 대화에 실제로 건 격리의 목록을 판정에 넘기고, 그 목록을 받지 못한 대화에는 쓰기 도구를 열지 않습니다. 다음 대화나 편집기가 읽어 실행하는 설정(`.claude/`, `.agents/skills/`, `.vscode/`, `.idea/`, `.mcp.json`, `.gitmodules`, 셸 시작 파일)도 막습니다. `workbench/`의 예외는 하나입니다(2027-01-02): 머리말 오류로 [읽기 전용이 된 작업 파일](#/about/common/instructions)은 Edit으로 머리말만 고칩니다. 마지막 커밋 그대로인 파일만 받아 git으로 되돌릴 수 있으므로 카드는 띄우지 않습니다.
  - 여는 대화: 격리가 실제로 걸린, 쓰는 프로젝트 대화만. 읽기 전용 대화는 아무것도 쓰지 못하고, 격리 밖의 대화(격리를 띄우지 못하는 컴퓨터 · 격리하지 못한 Codex · Gemini) · 계획 승인 전 · 중앙 · 토론 · 지식 라이브러리 대화는 전처럼 막습니다. 격리된 Codex 대화는 전처럼 제 격리 안에서 제 도구로 고칩니다.
  - 쓴 파일은 노트처럼 잡아, 다른 대화가 같은 파일을 쓰기 도구로 고치지 못합니다. 「묻기」 권한에서는 파일마다 묻습니다. 코드 파일은 대화의 「고친 곳」에 넣지 않습니다: 수정 검토에는 앱 도구로 고친 노트만 있습니다.
  - **덮어쓰기 전의 사본**: 덮어쓸 파일의 글이 마지막 커밋의 글과 다르면(추적하지 않는 파일 · 무시하는 자료 · 커밋하지 않은 고침 · `git add`만 한 글) 쓰기 전에 그 파일을 그대로 남깁니다. 자리는 이 컴퓨터의 앱 설정 폴더(`agent-chats/write-copies/<프로젝트>/`)라 격리된 에이전트가 고치거나 지우지 못하고, 저장소에는 아무것도 남지 않습니다. 30일 둡니다. 30일이 지난 사본은 목록에 보이지 않고 다음 사본을 남길 때 치웁니다. 사본을 남기지 못하면 그 쓰기를 막습니다. `GET /api/researches/:rid/write-copies`가 목록을, `POST …/write-copies/:id/restore`가 되살리기를 합니다. 되살릴 때 지금 글도 사본으로 남깁니다. 화면에서는 그 대화의 [변경사항](#/about/agents/changes-pane)에서 복원합니다(12/26). 셸로 덮어쓴 파일은 사본이 없습니다.
- **노트 쓰기**(12/26, 명세 136): 프로젝트의 주 대화와 하위 대화는 켜는 스위치 없이 노트를 쓰는 도구(`note_edit` · `note_new`)를 받습니다. 쓴 것은 권한 단계와 수정 검토를 그대로 거칩니다. 사용자가 부탁하면 `note_move`로 노트를 옮기고 `note_rename`으로 제목을 바꿉니다([노트 옮기기](#/about/knowledge/moving-notes), 12/28).
  - 「읽기만」 대화와 앱이 일 하나만 시켜 연 대화(독립 검산 · 뜻 점검 · 증명 검토)는 이 도구를 받지 않습니다.
  - 개념노트를 쓰는 도구(`concept_edit` · `concept_new`)는 지식 라이브러리 대화가 받습니다. 프로젝트 대화는 개념노트를 읽기만 합니다.
- **특정 유형 도구**(12/26, 명세 136): 기계 검증 도구(`verification_*`)는 Lean 코드나 검사 설정이 있거나 블록을 맡긴 프로젝트의 대화만 받습니다. 공부 계획을 읽는 `study_chapter`와 부탁받은 문제를 더하는 `study_problems_add`는 라이브러리에 공부 주제가 있을 때 받습니다. 지식에 넣을 노트를 공부 안에 마련하는 `study_note_ready`는 그 가운데 지식 라이브러리의 대화만 받습니다. 옛 흐름을 읽는 도구는 연구 대화가 받지 않습니다. 흐름은 화면과 앱 밖 에이전트의 도구로 봅니다.
  - 중앙 · 토론 · 앱 고치기 대화와 앱 밖 에이전트의 도구는 전과 같습니다.
- **기록으로 남기기**: 직접 연 대화에서 남길 것이 나오면, 에이전트가 대화를 바탕으로 물은 것 한 줄 · 결론 몇 줄 · 고친 곳을 초안으로 씁니다. 사용자가 고친 뒤 「저장」해야 기록이 됩니다.
- 차례가 끝나도 에이전트는 10분 동안 열려 있어 다음 말을 바로 받습니다. 멈추기는 하던 차례만 끊고 에이전트는 열어 두어, 다음 말이 앞 내용을 처음부터 다시 읽지 않고 이어 갑니다(뒤에서 돌던 명령도 함께 멈춤).
- **되돌리기**: 사용자의 지시를 되돌리면 그 지시와 그 뒤 대화를 지우고 지시를 입력란에 다시 넣어, 고쳐 보내면 그 앞 컨텍스트에서 이어 갑니다(Claude Code의 rewind). 앱 수정 대화는 작업 폴더의 파일(git이 무시하는 `mockups/`의 시안도, 12/25)과 커밋도 그때로 되돌리고(되돌리기 전의 모습은 작업 폴더의 git `refs/rewound`에 남김), 연구 대화의 노트 고침은 수정 검토에 남습니다.
- 오류나 멈춤(앱 재시작 포함)으로 끝난 대화는 「이어 하기」로 같은 대화에서 이어 가고, 도는 동안 보냈지만 읽지 못한 지시는 「다음에 보냄」에 남았다가 함께 읽힙니다.
- **긴 대화의 앞부분**(12/26 사용자 승인): 대화는 마지막 400줄만 바로 보입니다. 그 앞의 줄은 잘릴 때 대화 옆의 파일에 저장하고, 대화 맨 위의 「이전 n개」를 누르면 펼쳐 봅니다. 펼친 줄로는 되돌리지 못합니다. 이 기능이 생기기 전에 지운 줄은 되살리지 못하고 그 수만 알립니다. 저장한 앞부분은 대화를 지울 때 함께 지웁니다. 앞부분은 사용자의 화면에만 나오고, 에이전트에게는 가지 않습니다.
- **저장하지 못할 때**(12/26): 대화 파일을 디스크에 쓰지 못하면(권한 오류 · 디스크 참) 대화는 메모리에서 그대로 이어지고, 그 대화의 맨 아래에 「이 대화를 디스크에 저장하지 못했습니다」와 까닭이 보입니다. 앱은 5초마다 다시 쓰고, 저장되면 그 줄이 사라집니다. 앱과 다른 대화 · 터미널은 멈추지 않습니다. 앱을 켤 때 쓰지 못해도 대화는 목록에 있습니다. 저장되기 전에 앱이 꺼지면 그 뒤의 내용은 잃습니다. 일을 다른 에이전트로 넘기는 것만은 저장되지 않으면 넘기지 않습니다.
- **답할 카드의 명령 전문**(12/23): 답을 기다리는 [허락 카드](#/about/agents/permission-cards)의 「전문 보기」는 명령을 끝까지 보입니다. 저장된 카드에는 300자까지만 남고, 답한 뒤에는 그 짧은 글이 보입니다. 「실행」 카드도 같습니다(12/26). 명령이 아닌 도구의 카드(예: 여러 에이전트를 돌리는 Workflow의 스크립트)도 시키는 내용을 끝까지 보입니다(1/2).
- **맥 알림**: 앱 창을 보고 있지 않을 때 에이전트가 답을 마치거나, 허락 · 계획 승인을 기다리거나, 오류로 멈추면 맥 알림이 뜨고 누르면 그 대화가 열립니다. 설정 › 알림의 「대화 알림」에서 끕니다. 브라우저에서 연 화면과 맥 앱 창(12/25 결정, 창의 알림 플러그인으로) 모두에서 뜨고, 맥 앱 창에서는 누르면 창이 앞으로 옵니다. 플러그인이 없는 예전 판 맥 앱 창과, 맥 앱 창이 띄운 다른 컴퓨터의 서버 화면에서는 뜨지 않습니다. 예전 판에서는 설정 › 알림이 새 판으로 다시 설치하라고 알리고, 둘 다 상단바의 알림 종 · 레일의 수 · 켠 소리로 알립니다.
- **앱 수정 대화**: 새 대화에서 프로젝트 대신 「워크벤치 전체: 앱 수정」을 고르면 앱 자체를 고치는 대화가 열립니다(앱 저장소가 있는 맥에서만). 앱 저장소의 따로 둔 폴더에서 파일을 고치고, 그 폴더에서 명령(형식 검사 · 시험 · 화면 그림)을 돌려 스스로 확인합니다. 자세한 길은 [에이전트가 앱을 고치는 길](#/about/agents/app-fix)에 있습니다.
  - 수정 도구가 아니라 명령으로 바꾼 파일도 차례가 끝날 때 git diff에서 찾아 변경사항에 넣습니다. 일하는 동안에는 고친 파일이 한 줄씩 보이고, 차례가 끝나면 답 아래 「ㄴ 변경사항 n ›」 한 줄로 모입니다(12/26). 누르면 파일마다 한 줄이 펼쳐지고, 여러 번 고친 파일은 한 줄로 합칩니다. 멈춤 · 앱 재시작 · 오류로 답 없이 끊긴 차례는 끊기기 전 과정과 안내를 점선 말풍선 하나로 묶고, 고친 파일은 다음 답이 아니라 그 말풍선 아래에 둡니다(12/27). 안내 앞의 그림은 노란 i(멈춤 · 재시작 · 시간 한도)나 빨간 느낌표(비정상으로 끝난 오류)입니다. CI 결과는 되풀이해 묻지 않고 끝날 때까지 기다려 받습니다.
  - 다 고치면 앱이 커밋해 올리고 PR을 엽니다. 대화마다 자기 브랜치와 PR이라 다른 PR이 열려 있어도 올리고, main과 부딪히면 앱이 그 대화에 main을 받아 풀라고 알립니다. 앱 고치기 대화는 다른 앱 고치기 대화가 고쳤고 PR이 아직 합쳐지지 않은 파일을 고치지 않습니다(합칠 때 부딪혀서).
  - PR을 올린 뒤에 main이 바뀌어 부딪히게 돼도 그 대화에 알립니다. 올린 것마다 한 번, PR마다 세 번까지입니다. 검사가 끝난 PR은 10분마다 확인합니다. 보관했거나 보류했거나 사용자가 멈춘 대화와, 카드나 사용 한도를 기다리는 대화는 깨우지 않습니다.
  - git · gh로 올리기 · PR · 합치기와 실사용 앱 서비스는 에이전트가 직접 하지 않습니다. GitHub CI가 한 번 더 돌고, 에이전트는 그 결과를 받아 다시 고칩니다. 마지막 커밋의 검사가 모두 초록이면 에이전트가 `app_merge`로 자기 PR을 squash로 합칩니다(11/19, 피드백 대화는 빼고). CI가 초록이 아니거나 main과 부딪히면 앱이 거절합니다.
  - 앱 수정 대화는 연구 프로젝트를 읽기만 합니다. 「기계 검증」의 「검사 설정」에서 수정 권한을 켠 프로젝트만, 그 검증 코드를 고칩니다. 이 컴퓨터의 `other-apps.yaml`에 다른 앱을 적어 두면 「<그 앱 이름>: 앱 수정」도 있어, 같은 길로 그 앱을 고칩니다(11/20).
- **클라우드에서 하기**(12/27 사용자 시안 승인, 까닭은 [동시에 도는 대화와 대기](#/about/agents/run-queue)의 결정): 앱을 고치는 새 대화는 「대화 도는 곳」에서 클라우드를 골라 맡길 수 있습니다. 줄 선 대화는 「기다리는 중」 카드의 「클라우드에서 하기」로 옮깁니다. 클라우드의 대화는 이 컴퓨터의 동시 실행 수에 들지 않습니다.
  - 지금은 Claude만 맡깁니다. Codex는 시험한 뒤에 켜고, Antigravity는 맡길 길을 찾지 못했습니다.
  - 맡기면 앱이 터미널에 명령을 넣고, 사용자가 Enter를 누르면 Claude의 일반 클라우드 대화가 열립니다(12/28 사용자 시안 승인). 앱이 그 대화의 주소를 읽어 이은 뒤로는 앱에서 이어 말합니다. 누르기 전에는 「보낼 글 보기」로 보낼 글을 모두 보고, 「이 컴퓨터에서 하기」로 되돌립니다. 이 컴퓨터의 Claude Code 기본 로그인의 한도를 쓰고, 대화가 도는 컴퓨터의 화면에서만 맡깁니다.
  - 보내는 것은 사용자가 쓴 글과 정해 둔 지시뿐입니다. 이메일 · 열쇠 · 폴더 경로 · 연구 프로젝트의 이름이 든 글과 첨부가 있으면 보내지 않고 까닭을 적습니다. 줄 선 대화는 사용자가 직접 연 것만 옮깁니다.
  - 앱은 GitHub에서 그 대화의 브랜치를 보고, PR의 검사가 끝나면 결과를 대화에 적고 알립니다. 검사가 30분 넘게 걸리면 PR이 온 것을 먼저 알리고, 끝나면 그 결과를 한 번 더 적습니다. 일하는 동안에는 클라우드가 초안 PR을 먼저 열고 설명의 「진행」 칸에 한 일 · 다음 · 물어볼 것을 적습니다(12/28 사용자 시안 승인). 앱은 그 칸을 카드에 글자 그대로 보이고, 새 물음이 오면 사용자 차례로 한 번 알립니다. 답은 앱에서 이어 말합니다. 15분이 지나도 PR이 없으면 GitHub에 올릴 권한(Claude GitHub App)이 없을 수 있다고 알립니다. 자세한 과정은 「클라우드에서 보기」로 봅니다. 「결과 받지 않기」를 눌러도 클라우드의 일은 계속되므로, 멈추려면 클라우드에서 멈춥니다.
  - 「확인하고 합치기」를 누르면 이 컴퓨터의 에이전트가 그 브랜치를 받아 바뀐 코드를 확인하고, 다른 앱 수정 대화와 같은 관문으로 합칩니다. 앱은 이 컴퓨터에서 확인했거나 올린 커밋만 합칩니다.
  - 대화가 열리면 보낼 글을 지우므로, 같은 명령을 다시 눌러도 두 번 맡기지 않습니다. 앱이 주소를 읽지 못했으면 이어 말하기는 클라우드에서 하고, 결과는 PR로 그대로 받습니다.
  - **하던 대화 올리기**(12/29 사용자 승인): 사용자가 직접 연 앱 수정 대화는 ⋯의 「클라우드로 올리기」로 하던 데서 옮깁니다. 이 컴퓨터의 에이전트가 하던 일을 멈추고 한 일과 남은 일을 정리하면, 앱이 고치던 코드와 함께 그 대화의 초안 PR로 올립니다. 그 뒤 사용자가 Enter를 누르면 클라우드가 같은 브랜치에서 이어 합니다. 정리하지 못했거나 개인정보가 있으면 올리지 않고, 대화는 이 컴퓨터에 그대로 남습니다. 작업 폴더는 지우지 않고, 「확인하고 합치기」를 누르면 그 폴더가 클라우드의 커밋을 받습니다.
### 목적
- 연구 일과 앱 고치기를 앱 밖의 터미널로 옮기지 않고, 그 프로젝트 옆에서 에이전트에게 맡기고 결과를 받습니다.
### 의도
- 대화 하나는 프로젝트 하나의 일 하나입니다. 에이전트는 고른 프로젝트만 고치고 그 밖은 읽기만 하며, 범위 밖 일은 중앙이 맞는 대화에 나눕니다.
### 종결 조건
- 사용자는 맡기는 대화를 실제 연구에 쓴다.
- 사용자는 프로젝트 화면을 떠나지 않고 대화를 열고 이어 간다.
- 사용자는 범위 밖 일이 중앙을 거쳐 맞는 대화로 넘어가는 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 연구 일을 앱 밖 터미널의 에이전트에게 맡기는 편이 낫다고 판단할 때.
### 지킬 것
- 대화는 고른 프로젝트만 고칩니다. 그 밖은 읽기만 합니다.
- 노트는 앱 도구로만 고치고, 고치는 동안 그 노트를 잡습니다.
- 앱 수정 대화의 올리기 · PR · 합치기는 앱의 정해 둔 코드가 합니다. 합치기는 마지막 커밋의 CI가 모두 초록이고 main과 부딪히지 않을 때만 됩니다.
- 되돌리기는 되돌리기 전의 커밋과 커밋하지 않은 파일을 먼저 따로 남깁니다.
- 클라우드에는 사용자가 화면에서 고른 대화의 글만 보냅니다. 하던 대화를 올릴 때는 고치던 코드와 정리한 글도 올립니다. 앱이 저절로 보내지 않습니다.
- 클라우드의 결과는 이 컴퓨터의 에이전트가 확인하고 합치기의 관문을 지난 뒤에만 앱이 합칩니다.
### 결정
- **에이전트 대화를 프로젝트마다 범위 · 잡은 파일 · 허락 카드와 함께 앱 안에 둔다.** (2026-10-21)
  - 출처: #229
- **앱 고치기 대화는 작업 폴더에서 파일만 고치고, PR · 시험은 앱과 CI가 한다.** (2026-10-22)
  - 출처: #235
- **에이전트 대화를 Claude Code처럼 열어 두고, 멈추기와 되돌리기를 둔다.** (2026-10-22)
  - 출처: #246
- **직접 연 대화에서 남길 것은 「기록으로 남기기」로 초안을 만들고 사용자가 저장한다.** (2026-10-29)
  - 출처: #307
- **어느 화면에서나 오른쪽 사이드바로 중앙 · 에이전트와 대화한다.** (2026-11-16)
  - 출처: #446
- **새 대화에서 고칠 프로젝트를 여럿 고르고, 그 밖은 읽기만 하며, 범위 밖 일은 중앙에 중재를 요청한다.** (2026-11-19)
  - 출처: #471
- **앱 고치기 대화는 CI 통과 뒤 `app_merge`로 자기 PR을 squash로 합친다.** (2026-11-19)
  - 출처: #454
- **앱 수정 대화가 같은 길로 이 컴퓨터에 받아 둔 다른 앱도 고친다.** (2026-11-21)
  - 출처: #556
- **AskUserQuestion을 허락 카드 대신 질문 카드로 묻고 고른 답을 도구의 답으로 돌려준다.** (2026-12-13)
  - 까닭: 허락 카드는 질문과 선택지를 코드 상자로 보이고 「네 · 아니요」만 있어 고를 수 없었다.
  - 다시 볼 때: Claude Code가 이 도구의 입력 · 답 형식을 바꿀 때.
  - 출처: #1275, 사용자 피드백 12/10 09:52와 12/13 진행 「(가) 방법이 좋을 것 같아」
- **중앙에 보낸 요청의 결과를 요청한 대화에 한 줄로 남기고, 그 대화를 깨우지 않는다.** (2026-12-23)
  - 까닭: 요청한 대화는 일을 누가 맡았는지, 끝났는지 알 수 없었다. 깨우면 결과마다 차례를 하나 더 쓴다.
  - 다시 볼 때: 요청한 대화가 결과를 바로 이어받지 못해 사용자가 손으로 깨우는 일이 잦을 때.
  - 출처: 사용자 피드백 12/18 23:22와 12/23 진행
<!-- en -->
- The user opens one conversation per task in one project. Claude Code on the Mac (or another agent the user picks) works in that project's repository. Inside a project, the Agent pane of the right sidebar holds the current project's conversations, and questions and instructions in Records also open conversations. A conversation attached to a record goes to the archive when they complete that record.
- **From any page** (11/16): on pages outside a project (home, feedback, about, settings) the right sidebar also opens agents. The user finds and continues Central and conversations from everywhere in place, and what they type there goes to Central. The order of the list is in [The conversation list and the archive](#/about/agents/conversation-list) (12/28).
- **Projects to edit** (11/8, 11/19): a new conversation can pick several projects to edit, and one always stays. The conversation opens in the first project picked and **edits only the picked projects**. Other projects and the library (concept notes) are read only when needed and show as "out of scope" in the conversation. The old "Everything" scope is gone; earlier Everything, topic and note conversations stay as they were. A new conversation opened inside a project edits only that project.
- **Asking Central to mediate**: for an edit outside its scope, or an app bug met on the way, the agent asks the central conversation with `central_help`. Central wakes even while that conversation runs and opens the right sub-conversation (that project or an app fix). The same request is merged into one, and another is not taken until Central answers or the user speaks in that conversation. Central also answers conversations it did not open (12/23, spec 111).
  - **The result of a request** (12/23): when Central takes a request, closes the conversation that finished it, or declines it, one line stays in the conversation that asked ("Central took the request · the conversation · time"). The name of the conversation that took it is a link. When an app fix waits for room, the line first says it was taken, and the link comes when the conversation opens. The line does not wake the conversation that asked; its agent reads it in the next turn. An archived conversation gets no line. For taken, finished and declined, the app knows only what Central names: `request` on `chat_open` and `chat_send`, or a call to `request_close`. When Central answers the conversation with a message, that answer is the result and no line is added. When Central ends its turn with none of these, "Central read the request · not handed over yet" stays; when the user archives an unmerged conversation that took the request, "The conversation that took the request was archived" stays. When that conversation's pull request was merged, or the app archived it by itself as finished, the line says it is done and carries its report, as when Central closes it (Waking by itself in [Central](#/about/agents/central-conversation)).
- **Conversations talking to each other** (12/23 user approval, spec 111): a project's conversations have two layers (main → sub-conversations). Only the main conversation's agent opens sub-conversations in that project (`chat_open`). With a task id, the opened conversation holds that task (12/26, [Tasks](#/about/common/instructions)). With a record whose answer the main conversation received in that turn, the opened conversation holds that record and answers it (2027-01-01, [Records an agent answers](#/about/f-common/record-agents)). When the user names an agent, model or effort, it opens on that (12/28, the same rules as [Central conversation](#/about/agents/central-conversation)). To create a task without opening a conversation, the main conversation proposes it on a card (`task_propose`). Conversations of the same project talk with `chat_message`.
  - A **request** wakes the receiver, and its first answer wakes the asker. A **notice** wakes nobody: it is read in the next turn and takes no answer. The sender keeps one line ("asked · waiting for the answer"), and the receiver shows a bubble with the sender's name. A relayed message is never the user's approval.
  - One user message pays for 10 turns between conversations, and a request takes two. When they run out, a card appears in the conversation where the user spoke, with "10 more turns" and "Stop here". A new message there also lets them go on.
  - A request without an answer in 30 minutes closes as "No answer" and the asker is told. A late answer is only shown.
  - A conversation that is working, waits for a permission, or was stopped by the user is not woken: messages wait. An archived conversation is not restored; the sender sees "No receiver".
- **Central or feedback** (12/22): ask the central conversation when the current work needs it to go on, and leave feedback for anything about the app that can be handled later.
  - Central conversation: an edit in another project or a concept note, or an app bug that blocks the current work. Central hands it to the right conversation.
  - Feedback: a fix, question or suggestion about the app. It becomes an item when the user presses "File it" on the card, and the user sees the handling and the answer on the Feedback screen.
  - Put the same matter in only one of the two.
- Notes are edited only through the app (they go to edit review); note files are never written directly. While editing, the conversation claims the note so no other conversation edits it. Running conversations and claimed files also show in `GET /api/agent-work`.
- **Code and data are edited with the write tools** (12/25, spec 136): a project conversation edits code and data inside the project folder with the file write tools (Write, Edit). These tools used to be blocked outright, so agents wrote files through the shell, which added errors and turns.
  - A conversation narrowed to a topic or a note works the same way (12/26 user decision): it edits notes only inside that scope, and code and data anywhere in the project's repository. Other projects and concept notes are read-only. Before, its first instructions said that everything outside the scope was read-only, so the agent did not edit code.
  - Closed places: `workbench/` (notes, records and tasks go through the app tools), raw data in `sources/`, archived copies in `archive/`, git's own folder, and anything outside the folder. The app looks at the place that would really be written, not the typed path, so links, letter case and hard links do not get around it. Places the shell isolation keeps read-only (the hooks folder git uses, and the like) are refused in the same way: the runner hands the verdict the list of the isolation it really applied to that conversation, and a conversation that did not get that list gets no write tools. Settings that later conversations or an editor read and run (`.claude/`, `.agents/skills/`, `.vscode/`, `.idea/`, `.mcp.json`, `.gitmodules`, shell startup files) are refused too. `workbench/` has one exception (2027-01-02): a [task file that is read-only because of front matter errors](#/about/common/instructions) can have its front matter alone repaired with Edit. Only a file that is exactly as last committed is accepted, so git can bring it back and no card opens.
  - Which conversations: only a project conversation that writes and whose isolation really started. A read-only conversation writes nothing, and conversations outside the isolation (a computer that cannot start it, a Codex conversation that could not be isolated, Gemini), before the plan is approved, and central, debate and knowledge library conversations stay blocked as before. An isolated Codex conversation edits with its own tool inside its own isolation, as before.
  - A written file is claimed like a note, so another conversation cannot edit it with a write tool. With the Ask level, each file asks. Code files are not added to the conversation's changed files: edit review holds only notes changed through the app tools.
  - **A copy before overwriting**: when the text of the file to overwrite differs from the last commit (an untracked file, ignored data, an uncommitted change, text that was only `git add`ed), the app keeps that file as it is before the write. Copies live in this computer's app settings folder (`agent-chats/write-copies/<project>/`), so an isolated agent cannot change or delete them and nothing is left in the repository. They stay 30 days. A copy older than 30 days is not listed and is removed when the next copy is kept. If the copy cannot be kept, the write is refused. `GET /api/researches/:rid/write-copies` lists them and `POST …/write-copies/:id/restore` restores one; restoring keeps the current text as a copy too. On screen, the conversation's [Changes](#/about/agents/changes-pane) panel restores them (12/26). A file overwritten through the shell has no copy.
- **Writing notes** (12/26, spec 136): a project's main conversation and sub-conversations get the tools that write notes (`note_edit`, `note_new`) without a switch. What they write still goes through the permission level and edit review. When the user asks, they move a note with `note_move` and rename it with `note_rename` ([Moving notes](#/about/knowledge/moving-notes), 12/28).
  - A Read only conversation, and a conversation the app opened for one job (independent check, meaning check, proof review), does not get them.
  - Conversations of the knowledge library get the tools that write concept notes (`concept_edit`, `concept_new`). A project conversation only reads concept notes.
- **Tools for one kind of work** (12/26, spec 136): the machine verification tools (`verification_*`) go only to conversations of a project that has Lean code, check settings or a block handed over for verification. `study_chapter`, which reads study plans, and `study_problems_add`, which adds problems the user asked for, are there when the library has a study topic. Of these, only conversations of the knowledge library get `study_note_ready`, which gets a note for Knowledge ready inside Study. Research conversations do not get the tools that read old flows; see flows on the screen or with the tools of agents outside the app.
  - Central, debates, app fixes and agents outside the app keep the tools they had.
- **Leave as a record**: when a conversation the user opened themselves has something worth keeping, the agent drafts one line on what was asked, a few lines of conclusion and the places edited. It becomes a record only after the user edits it and presses Save.
- After a turn ends the agent stays open for 10 minutes, so it takes the next message at once. Stop ends only the current turn and keeps the agent open, so the next message carries on without rereading everything (background commands stop too).
- **Rewind**: rewinding one of the user's messages deletes it and everything after it and puts it back in the input box; send it again, edited, and the conversation continues from the context before it (Claude Code's rewind). An app fix also rewinds the files (including mockups in `mockups/`, which git ignores, 12/25) and commits in its work folder (what was there before stays in the work folder's git under `refs/rewound`); note edits in a research conversation stay in edit review.
- A conversation that ended on an error or a stop (an app restart included) continues in the same conversation with Continue, and messages sent while it ran but not read wait under "Sends next" and are read with it.
- **The whole command on a waiting card** (12/23): "Show all" on a [permission card](#/about/agents/permission-cards) that waits for an answer shows the command to its end. The stored card keeps only 300 characters, and that short text shows after the answer. "Run" cards do the same (12/26).
- **The earlier part of a long conversation** (12/26, approved by the user): a conversation shows its last 400 lines at once. When earlier lines are cut, the app saves them in a file beside the conversation, and "n earlier messages" at the top of the conversation opens them. The user cannot rewind to an opened line. Lines removed before this feature cannot be brought back, and only their number shows. Deleting the conversation deletes the saved part too. The earlier part appears only on the user's screen and does not go to an agent.
- **When a conversation cannot be saved** (12/26): if its file cannot be written to disk (a permission error, a full disk), the conversation goes on in memory, and its last line says "Could not save this conversation to disk" with the reason. The app writes again every 5 seconds, and the line goes away once it is saved. The app, other conversations and terminals do not stop. A conversation that cannot be written while the app starts is still in the list. If the app closes before the save, what came after is lost. Only handing work to another agent does not happen without a save.
- **Mac notifications**: when the app window is not in view and an agent finishes, waits for a permission or plan approval, or stops on an error, a Mac notification shows; clicking it opens that conversation. Turn it off with "Conversation alerts" in Settings › Notifications. It shows both in a browser tab and in the Mac app window (12/25 decision, through the window's notification plugin); in the Mac app window clicking it brings the window to the front. An older Mac app window without the plugin, and another computer's server screen shown in the Mac app window, show none. In the older window Settings › Notifications says to install the new build; in both, alerts come through the bell on the top bar, the counts on the rail and the sound if turned on.
- **App fixes**: choosing "Whole workbench: app fix" instead of a project in a new conversation opens a conversation that fixes the app itself (only on a Mac with the app repository). It edits files in a separate folder of the app repository and checks its own work there with commands (type check, tests, screen pictures). The full path is in [How agents fix the app](#/about/agents/app-fix).
  - Files changed by commands rather than the edit tool are also found in git diff when the turn ends and added to the changes. While the agent works, each edited file shows as its own line; when the turn ends they fold into one line under the answer, "└ n changed files ›" (12/26). Clicking it lists one line per file, and a file edited several times is merged into one line. A turn cut off without an answer (stopped, app restart or error) shows its steps and the notice together in one dashed bubble, and its changed files go under that bubble, not under the next answer (12/27). The icon before the notice is a yellow i (stop, restart or time limit) or a red exclamation mark (the process ended abnormally). The agent does not poll CI; it waits for the result.
  - When done, the app commits, pushes and opens a pull request. Each conversation has its own branch and pull request, so it pushes even while other pull requests are open; on a conflict with main the app tells that conversation to pull main and resolve it. An app fix does not edit a file that another app fix changed and whose pull request is not merged yet (they would collide).
  - The agent never pushes, opens or merges pull requests with git or gh, and never touches the live app service. GitHub CI runs once more and the agent fixes what it reports. When every check on the last commit is green, the agent merges its own pull request by squash with `app_merge` (11/19; not feedback conversations). The app refuses when CI is not green or there is a conflict with main.
  - An app fix only reads research projects. When another app is listed in this computer's `other-apps.yaml`, "<that app>: app fix" is also there and fixes that app the same way (11/20).
- **Run in the cloud** (12/27, mockup approved by the user; the reason is in the decisions of [Conversations running at once and the queue](#/about/agents/run-queue)): a new conversation that fixes the app can go to a cloud picked under "Where the chat runs". A queued conversation moves with "Run in the cloud" on its "Waiting" card. Conversations in the cloud do not count toward the conversations at once on this computer.
  - Only Claude takes work now. Codex is turned on after it is tested, and no way to hand work to Antigravity was found.
  - The app puts a command in the terminal, and the user's Enter opens an ordinary Claude cloud conversation (12/28, mockup approved by the user). The app reads the address of that conversation, and from then on the user continues it in the app. Before Enter, "See the text to send" shows everything that will be sent, and "Run on this computer" takes it back. It uses the limit of the default Claude Code login of this computer, and works only on the screen of the computer that runs the conversation.
  - Only the text the user wrote and fixed instructions are sent. Text with an email address, a key, a folder path or a research project name, and any attachment, is not sent, and the reason shows. Only a queued conversation the user opened directly can move.
  - The app watches the conversation's branch on GitHub. When the checks of its pull request end, the result is written in the conversation with a notification. If the checks take more than 30 minutes, the app first says that the pull request came, and writes the check result once more when they end. While it works, the cloud first opens a draft pull request and writes what is done, what is next and any question in the 「진행」 (progress) section of its description (12/28, mockup approved by the user). The app shows that section on the card as plain text, and a new question becomes the user's turn with one notification. The user answers by continuing in the app. When there is no pull request after 15 minutes, the card says that permission to push to GitHub (the Claude GitHub App) may be missing. "Open in the cloud" shows the full steps. "Do not take the result" does not stop the work in the cloud: stop it there.
  - "Check and merge" lets an agent on this computer take that branch, check the changed code and merge it through the same gate as other app fixes. The app merges only a commit that was checked on or pushed from this computer.
  - The text to send is deleted once the conversation opens, so running the same command again does not hand it over twice. If the app could not read the address, the user continues in the cloud, and the result still comes back as a pull request.
  - **Move a conversation already at work** (12/29, approved by the user): an app fix the user opened directly moves with "Move to the cloud" in its ⋯ menu. The agent on this computer stops and writes what is done and what is left, and the app pushes that with the code so far as the conversation's draft pull request. After the user's Enter, the cloud continues on the same branch. If the handover is missing or something private is found, nothing is pushed and the conversation stays on this computer. The work folder is kept, and "Check and merge" brings the cloud commits into it.
### Purpose
- Hand research work and app fixes to an agent next to the project, and get the results, without moving to a terminal outside the app.
### Intent
- One conversation is one task in one project. The agent edits only the picked projects and only reads elsewhere, and Central hands work outside the scope to the right conversation.
### Done when
- The user actually uses delegated conversations in their research.
- The user opens and continues conversations without leaving the project page.
- The user sees work outside the scope go through Central to the right conversation.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to hand research work to agents in a terminal outside the app.
### Keep
- A conversation edits only the picked projects. It only reads elsewhere.
- Notes are edited only through the app tools, and the conversation claims a note while it edits it.
- For app fixes, the app's fixed code pushes, opens pull requests and merges. A merge happens only when every CI check on the last commit is green and there is no conflict with main.
- Rewind first keeps a copy of the commits and uncommitted files it is about to undo.
- Only the text of a conversation the user picked on screen goes to a cloud. A conversation moved while at work also sends its code so far and the handover. The app never sends one by itself.
- The app merges a result from the cloud only after an agent on this computer checks it and it passes the merge gate.
### Decisions
- **Agent conversations live inside the app, with scope, claimed files and permission cards per project.** (2026-10-21)
  - Source: #229
- **An app fix only edits files in its work folder; the app and CI handle pull requests and tests.** (2026-10-22)
  - Source: #235
- **Agent conversations stay open as in Claude Code, with Stop and Rewind.** (2026-10-22)
  - Source: #246
- **What is worth keeping from a conversation the user opened becomes a draft with "Leave as a record", and the user saves it.** (2026-10-29)
  - Source: #307
- **The user talks to Central and agents from any page through the right sidebar.** (2026-11-16)
  - Source: #446
- **A new conversation picks several projects to edit, only reads elsewhere, and asks Central to mediate work outside its scope.** (2026-11-19)
  - Source: #471
- **An app fix merges its own pull request by squash with `app_merge` after CI passes.** (2026-11-19)
  - Source: #454
- **App fixes also fix another app on this computer the same way.** (2026-11-21)
  - Source: #556
- **Ask AskUserQuestion with a question card instead of a permission card, and return the picks as the tool's answer.** (2026-12-13)
  - Why: the permission card showed the questions and options in a code box with only Yes and No, so nothing could be picked.
  - Revisit when: Claude Code changes this tool's input or answer format.
  - Source: #1275, the user's feedback 12/10 09:52 and 12/13 go-ahead "option (a) looks good"
- **The result of a request to Central stays as one line in the conversation that asked, without waking it.** (2026-12-23)
  - Why: that conversation could not tell who took the work or whether it was finished. Waking it would spend one more turn per result.
  - Revisit when: the user often has to wake that conversation by hand so it goes on with the result.
  - Source: the user's feedback 12/18 23:22 and 12/23 go-ahead
