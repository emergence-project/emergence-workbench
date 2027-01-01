---
id: changes-pane
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: 작업 현황과 변경사항 패널, en: Work status and Changes panels }
goal:
  ko: 사용자는 대화 옆에서 그 대화가 진행 중인 것과 고친 곳을 보고, 고친 문단에 코멘트를 달아 에이전트에게 돌려보낸다.
  en: The user sees, next to a conversation, what it is working on and what it changed, and sends comments on changed paragraphs back to the agent.
summary:
  ko: 모든 대화의 오른쪽 사이드바는 같은 패널(이 대화 · 작업 현황 · 변경사항)을 쓰고, 연구 프로젝트의 대화에는 링크와 기록이, 다른 에이전트가 검토할 수 있는 대화에는 검토가 더 있습니다. 변경사항은 파일마다 접혀 있고, 펼친 파일의 고친 문단에 코멘트를 달아 한꺼번에 에이전트에게 보냅니다.
  en: Every conversation's right sidebar has the same panels (This conversation, Work status, Changes), conversations of a research project also have Links and Records, and conversations another agent can review also have Review. Changes are folded per file, and the user comments on changed paragraphs of an opened file and send the comments to the agent at once.
code:
  - apps/web/src/AgentChanges.tsx
  - apps/web/src/AgentOverwritten.tsx
  - apps/web/src/AgentSidePanes.tsx
  - apps/web/src/ChatPanes.tsx
  - apps/web/src/ChatTools.tsx
  - apps/web/src/agentPaneTab.ts
  - apps/server/src/agentChanges.ts
  - apps/web/src/WorkAside.tsx
  - apps/web/src/WorkNote.tsx
  - apps/web/src/workNoteRows.ts
  - apps/web/src/workLines.ts
  - apps/server/src/agentWork.ts
  - apps/server/src/agentWorkChats.ts
  - apps/server/src/agentWorkText.ts
  - apps/server/src/mcpWork.ts
  - packages/core/src/contract/agentWork.ts
---
<!-- ko -->
- 노트를 고치면 그 대화의 「변경사항」 패널에 모입니다. 일하는 동안에는 대화에 한 줄(파일 · +n −n)씩 보이고, 프로젝트 안의 대화에서는 그 줄의 「고친 곳 검토 ›」로 변경사항을 그 자리에 펼칩니다. 차례가 끝나면 그 줄들은 답 아래 「노트 n」 한 줄로 모이고, 검토는 노트에서 합니다(12/28, [에이전트 답 읽기](#/about/agents/chat-replies)).
- **같은 패널**(11/30): 모든 대화가 「이 대화」 · 「작업 현황」 · 「변경사항」 패널을 갖고(토론에는 변경사항이 없습니다), 패널 안만 대화 종류마다 다릅니다. 연구 프로젝트의 대화에는 [링크 · 기록](#/about/agents/this-conversation)이, 지식의 대화에는 기록이 「이 대화」 다음에 있습니다(12/28). 다른 화면과 같은 에이전트 패널도 레일 맨 위에 있습니다(12/27). 패널은 [오른쪽 레일](#/about/common/panes)에서 고르고, 켜진 단추를 다시 누르면 닫힙니다(12/27).
  - 작업 현황은 보통 대화가 작업 목록(답할 것이 맨 위) · 관련 대화 · 할 일 · 승인한 계획 · [백그라운드 일](#/about/agents/background-work), 중앙이 [작업 목록](#/about/agents/central-conversation), 토론이 단계와 판정입니다. 없는 절은 숨깁니다.
  - **대화의 도구**(2027-01-01): 대화가 오른쪽 사이드바나 크게 보기 옆에 있으면 그 대화의 레일이 없습니다. 머리줄의 도구 단추(2×2 정사각형 넷)를 누르면 그 대화에 있는 패널이 아이콘과 이름으로 펼쳐집니다. 고르면 그 자리가 패널로 바뀝니다. ‹를 누르면 대화로 돌아오고, 보던 자리와 적던 글이 남아 있습니다. 패널의 머리줄에도 도구 단추가 있어 다른 패널로 바로 갑니다. 단추 옆 주황 수는 작업 현황과 기록의 「내 차례」를 더한 것입니다. 폰처럼 좁은 폭에서는 같은 도구가 시트로 열립니다. [터미널](#/about/agents/terminal)은 대화의 것이 아니라 도구에 없고 오른쪽 레일에 있습니다.
  - **대화의 머리줄**(2027-01-01): 오른쪽 사이드바에서 대화를 열면 머리줄은 한 줄입니다. ‹(대화 목록) · 프로젝트 표시 · 제목 · 해결 · 검토 · 도구 · ⋯의 차례입니다. 제목을 누르면 에이전트 화면에서 넓게 봅니다. 「노트 옆 패널에 나란히」와 「에이전트 화면에서 넓게 보기」는 ⋯ 안에 있습니다.
  - 레일의 작업 현황 단추에는 작업 목록의 제목 옆과 같은 주황 수(내 차례)가 붙습니다(2027-01-01). 패널을 닫거나 다른 패널을 보아도 보이고, 내 차례가 없으면 없습니다. 토론에는 내 차례가 없어 수도 없습니다.
  - **작업 목록**(12/24, 명세 127. 12/25 「작업 설명」에서 이름을 바꿈): 그 대화가 직접 하는 일과 다른 대화에 맡긴 일의 목록입니다(12/27). 에이전트가 도구 `work_note`로 적고, 앱은 요약을 만들려고 모델을 따로 부르지 않습니다.
    - **답할 것**(2027-01-01): 사용자의 답을 기다리는 작업이 목록의 맨 위에 있습니다. 전에 따로 있던 「내 차례」 절을 여기에 합쳤습니다. 제목 옆 주황 수는 맡긴 대화 가운데 사용자를 기다리는 것의 수입니다. 이 대화 자신의 답할 카드는 여러 장이어도 하나로 셉니다.
      - 셋까지 펴 보이고 나머지는 「답할 것 n개 더 ›」에 접습니다. n은 접힌 줄이 아니라 기다리는 대화의 수입니다. 허락 카드에 할 말을 적는 중인 줄은 급한 것이 새로 와도 접지 않습니다.
      - 허락은 그 줄의 카드에서 바로 답합니다. 계획 · 시안 · 물음은 「시안 고르기 ›」처럼 오른쪽 글자를 누르면 그 대화로 갑니다. 기다리는 대화가 여럿인 작업은 하나씩 차례로 보입니다.
      - 이 대화 자신의 카드는 「답하기 ↓」로 입력란 위의 카드로 갑니다. 직접 하는 작업이 하나면 그 작업의 줄에 있습니다. 없거나 여럿이면 맨 위의 「답할 카드 n개」 줄에 있고, 직접 하는 작업들은 「답 기다림」으로 보입니다.
      - 완료한 작업도 맡은 대화가 답을 기다리면 접힌 곳에서 나와 맨 위에 보입니다.
    - **순위**(2027-01-01): 작업마다 급함 · 보통 · 나중이 있습니다. 아래의 자리마다 그 안에서 급함 → 보통 → 나중의 차례로 놓입니다. 급한 작업은 제목이 굵고, 나중인 작업은 제목이 옅습니다. 보통은 표시가 없고, 순위가 없는 옛 작업과 앱이 만든 줄은 보통입니다.
      - 에이전트가 `work_note`의 `rank`로 정합니다. 사용자가 고르는 단추는 없습니다. 순위를 바꾸고 싶으면 에이전트에게 말합니다.
    - **자리**(2027-01-01): 위에서부터 내 차례 → 멈춤 → 진행 중 → 시작 전 → 정리 전입니다. 에이전트가 일하는 중이라 사용자가 할 것이 없는 작업은 급해도 사용자가 볼 것보다 아래입니다.
      - 시작 전은 에이전트가 작업으로 적었고 아직 손대지 않은 일입니다. 정리 전은 에이전트가 아직 어느 작업에도 넣지 않은 사용자의 말입니다.
      - 보이는 자리만 다르고, 저장된 순위와 차례는 그대로입니다.
      - 자리는 에이전트가 적은 글이 아니라 대화의 지금 상태로 앱이 정합니다. 답할 카드가 열리거나 오류 · 한도 · 정체로 멈추면 저절로 올라옵니다.
      - 차례만 끝난 대화의 작업은 「멈춤」으로 보이되, 10분 동안은 일하던 자리에 둡니다. 에이전트가 잠깐 쉬었다 이어 갈 때마다 줄이 오르내리지 않습니다. 검사 실패도 10분 동안 아무도 이어 고치지 않으면 올라옵니다.
      - 「반영 전」(맡은 대화가 모두 끝남)은 에이전트가 확인할 일이라 일하는 중의 자리에 있습니다.
      - 줄의 자리가 바뀌면 새 자리로 미끄러집니다. 기기에서 「동작 줄이기」를 켰으면 바로 바뀝니다.
      - 다른 컴퓨터에서는 순위대로 놓이지만 굵기와 옅기는 보이지 않습니다.
    - 시작한 작업은 모두 보이고, 시작 전 작업은 순위가 가장 높은 것 가운데 사용자가 정한 차례의 첫 하나만 보입니다. 나머지 시작 전 작업은 「나머지 n개 ›」에 접고, 펼치면 끝나지 않은 작업이 모두 차례대로 보이고 단추는 「접기 ⌄」로 바뀝니다(12/26). 「정리 전 n개 더 ›」도 같습니다. 머리줄의 수는 끝나지 않은 작업 모두입니다.
    - **상태는 앱이 정합니다**(12/27). 에이전트가 적은 단계가 아니라 그 일을 하는 대화의 지금 상태입니다.
      - 진행 중: 대화가 일하거나 PR 검사를 기다립니다. 쉬고 있어도 다시 깨어날 것이 정해져 있으면(확인 예약 · 뒤에서 도는 일 · 부탁의 답 · 다시 맡긴 대화) 진행 중입니다.
      - 내 차례(주황): 사용자의 답을 기다립니다.
      - 멈춤(노랑): 오류 · 사용량 한도 · 정체이거나, 차례만 끝나고 아무도 일하지 않습니다. 까닭은 「지금」 줄에 있습니다.
      - 시작 전(속이 빈 점): 아직 시작하지 않았거나 자리를 기다립니다. 자리를 기다리는 일은 여는 순서를 보이고 ↑ · ↓가 없습니다.
      - 완료: 에이전트가 완료로 적었고 맡은 대화도 다시 일하지 않습니다.
      - 직접 하는 일은 그 대화 자신의 상태를 따릅니다. 대화가 쉬면 「멈춤」입니다.
    - **맡은 대화**(12/27): 하나면 설명 줄 오른쪽 끝의 「대화 열기 ›」로 갑니다. 여럿이면 「●○● 대화 3개 · 1개 완료 ›」 상자 하나로 접혀 있고, 누르면 그 자리에서 대화마다 한 줄이 펴집니다. 급한 대화가 위, 끝난 대화가 아래입니다. 작업의 상태는 가장 급한 대화의 상태입니다.
      - 앱이 잇습니다: 에이전트가 대화를 열 때 작업을 주면(`chat_open`의 `work`) 그 작업에 이어집니다. 이미 열린 대화는 에이전트가 `work_note`의 `chats`로 잇습니다.
      - 작업에 잇지 않고 맡긴 대화도 앱이 한 줄로 보입니다. 한도로 다른 에이전트에 넘긴 일은 넘겨받은 대화로 이어집니다. 지운 대화는 링크 없이 「멈춤」입니다.
      - 맡은 대화가 모두 끝났는데 작업이 열려 있으면 줄이 「반영 전」이 됩니다. 남은 일이 있는지는 에이전트가 다음 차례에 보고 완료로 적습니다. 다른 조건을 기다리는 작업이면 단계나 「지금」을 적어 열어 둡니다. 그러면 줄은 시작 전이나 멈춤으로 기다리는 까닭을 보이고, 앱은 맡은 대화의 상태가 또 바뀔 때까지 다시 알리지 않습니다(12/28).
    - **대화의 역할마다 다릅니다**(12/27). 중앙은 연 대화를 모두 작업으로 보고, 앱이 연 피드백 대화는 「앱 피드백 처리」 한 줄로 모읍니다. 프로젝트의 주 대화는 제가 연 대화에 더해, 사용자나 중앙이 그 프로젝트에 연 대화도 할 일이 있으면 작업 목록에 보입니다.
    - **관련 대화**(12/27): 작업을 맡기지 않았지만 이어진 대화입니다. 답이 아직 오지 않은 부탁(「부탁함」 · 「부탁받음」)과, 주 대화에서는 할 일 없이 묻기만 하는 움직이는 대화가 보입니다. 없으면 절을 숨깁니다.
    - 줄마다 제목 · 상태 · 설명 한 줄(시작한 일은 지금 하는 일, 그 밖은 요청 요약)이 있습니다. 줄을 누르면 그 작업이 나온 「사용자 말」(원문과 시각) · 바꿀 것 · 완료 조건 · 건드릴 영역 · 둔 곳이 펼쳐집니다. 요약이 맞는지는 사용자가 그 말과 견주어 봅니다. 앱은 뜻을 판정하지 않습니다. 「사용자 말」은 「n개 보기 ›」 한 줄로 접혀 있고, 누르면 원문이 모두 보입니다. 글 없이 첨부만 보낸 말은 여기서 빼고 세지 않습니다(12/26).
    - 원본은 하나입니다. 명세 · 작업 노트 · 피드백 · PR · 할 일이 있는 작업은 요약과 링크만 두고, 바꿀 것 · 완료 조건 · 건드릴 영역은 그 원본에 둡니다. 명세 · 할 일 · 피드백에서 시작한 대화는 앱이 첫 작업에 그 링크를 채웁니다. 명세 링크는 앱 문서에서 그 글을 엽니다.
    - 머리줄은 최신 검사 다섯의 결과입니다. 하나라도 걸리면 「반영 전 n ›」(누르면 까닭), 없으면 「최신 · n분 전 확인」입니다. 앱은 화면을 읽을 때 검사합니다.
      1. 어느 작업에도 들지 않은 사용자 말. 원문 그대로 「정리 전」 줄로도 보입니다. 「응」 같은 말은 에이전트가 「작업 아님」으로 적습니다.
         - 「정리 전」 줄은 가장 새 말 셋만 보이고 나머지는 「정리 전 n개 더 ›」에 접습니다. 긴 말은 세 줄까지 보이고 누르면 다 펼칩니다.
         - 지금 도는 차례의 말은 「정리 전」으로 보이지만, 그 차례가 끝날 때까지 「반영 전」으로 세지 않습니다. 에이전트가 아직 읽지 않은 줄 선 말은 에이전트가 「아직 정리하지 않은 말 모두」로 가져가지 못합니다.
         - 앱이 쓴 글은 사용자 말로 세지 않습니다: 자동 알림 · 보고 부탁 · 이어 가기 · 「이어서 해 주세요」 · 다시 켠 뒤의 카드 답 · 주 대화의 첫 점검 · CI 실패 알림 · main 충돌 알림 · 피드백 다시 처리 글.
      2. 에이전트가 확인한 뒤에 명세나 작업 노트가 바뀐 작업.
      3. 적힌 단계와 그 대화의 PR 상태가 다른 작업(합쳐졌는데 완료가 아님, 완료인데 합쳐지지 않음, 시작 전인데 PR이 열림).
      4. 새 말에 답하거나 파일을 고치고도 설명을 확인하지 않고 끝난 차례.
      5. 적힌 단계와 맡은 대화의 상태가 다른 작업(모두 끝났는데 열려 있음, 완료인데 다시 일함, PR을 합치지 않고 닫음, 지움). 맡긴 작업에는 2와 3을 하지 않습니다(12/27).
    - 이 기능 전에 한 말은 세지 않습니다. 대화마다 이 기능을 처음 쓴 때부터 셉니다.
    - 걸린 것은 앱이 다음에 보내는 말 뒤에 짧은 목록으로 붙입니다. 이것 때문에 대화를 깨우지 않습니다. 도는 차례에 섞이거나 줄 서는 말에는 붙이지 않습니다.
    - 에이전트가 `work_note`를 한 번도 부르지 않은 대화에는 이 목록을 붙이지 않고, 화면의 「반영 전 n」으로만 보입니다. 펼친 까닭의 끝줄이 그렇게 말합니다(「앱이 자동으로 알리지 않으니, 정리해 달라고 직접 말해 주세요」). 이 기능 전에 세션을 연 대화는 여는 안내를 받지 못했으므로, 앱이 그 안내를 다음 말 뒤에 한 번 붙입니다.
    - 같은 순위 안의 차례는 사용자가 정합니다: 시작 전 작업의 오른쪽 ↑ · ↓를 누르거나 제목을 끌어 옮깁니다(키보드는 ⌥↑ · ⌥↓). 다른 순위의 작업과는 ↑ · ↓나 끌기로 자리를 바꾸지 못합니다. 내 차례와 시작 전처럼 자리가 다른 작업과도 바꾸지 못합니다. 에이전트는 그 차례를 바꾸지 못하고 다음 말에서 한 번 읽습니다. 끝난 작업은 「완료한 요청 n ›」으로 접습니다.
    - 줄의 점은 위에서 아래로 세로선 하나로 이어집니다. 볼 것(내 차례 · 멈춤) · 진행 중 · 시작 전 · 정리 전이 바뀌는 곳에서만 선이 작은 점으로 끊깁니다. 모든 줄이 같은 왼쪽에 있고, 시작 전과 정리 전은 오른쪽 글자로 알립니다(2027-01-01). 「ㄴ」자 선은 위 작업에 딸린 것에만 쓰기로 했고, 딸린 작업은 아직 없음입니다.
    - 줄을 펼치면 보이는 「물어보기 ›」는 그 작업이나 그 말을 이 대화의 입력란에 붙입니다. 앱이 만든 줄(작업에 잇지 않은 대화)에서는 그 대화의 입력란에 붙입니다. 보내지는 않습니다.
    - 카드 없이 글로만 묻고 차례를 끝낸 에이전트는 `work_note`의 `asks`로 그것을 적습니다. 그 대화는 사용자가 답할 때까지 내 차례입니다(12/27).
    - 작업 목록은 대화 파일의 글 목록 밖에 있어 글이 400개를 넘어 잘려도 남습니다. 한 작업에 잇는 사용자 말은 마지막 30개만 두고, 뺀 말은 정리된 것으로 남깁니다. 다른 버전의 앱이 적어 읽지 못하는 목록은 덮어쓰지 않습니다.
    - 다른 컴퓨터에도 함께 갑니다. 원래 컴퓨터가 올릴 때 계산한 줄과 걸린 수를 그대로 보이고, 받는 컴퓨터는 다시 세지 않습니다. 다른 컴퓨터의 대화는 읽기만 합니다: 차례를 바꾸지 못하고 물어보기도 없습니다. 맡겨서 아직 끝나지 않은 작업은 올리지 않습니다: 맡은 대화의 상태를 그쪽에서는 알 수 없습니다(12/27).
    - 앱이 일 하나만 시킨 대화(검산 · 검수 등) · 시안 대화 · 토론방에는 없습니다.
  - 변경사항은 보통 대화가 고친 파일, 중앙이 하위 대화가 바꾼 것(PR · +n −n, 누르면 그 대화)이고, 토론에는 없습니다.
  - **검토**(2027-01-01)는 레일에서 변경사항 바로 아래에 있고, [다른 에이전트의 검토](#/about/agents/cross-review)를 맡기고 지난 검토를 봅니다. 중앙과 토론, 다른 컴퓨터의 대화, 검토자가 없는 대화에는 없습니다.
  - 중앙은 패널을 따로 기억하고, 처음에는 작업 현황입니다. 「이 대화」 패널은 [그 절](#/about/agents/this-conversation)에 적었습니다.
- **파일마다 접기**(11/24): 변경사항은 처음에 파일마다 한 줄(파일 · +n −n)로 접혀 있고, 누르면 그 파일만 펼쳐집니다. 파일이 하나여도 같고, 「모두 펼치기」로 한꺼번에 엽니다. 펼친 파일은 그 대화에서 기억하고, 대화 줄의 「변경사항 보기」는 그 파일을 펼쳐 둡니다. 코멘트를 단 파일은 접히지 않습니다.
- 펼친 파일은 고친 문단마다 − · +를 보이고, 문단을 눌러 코멘트를 달아 「에이전트에게 보내기」로 한꺼번에 보냅니다. 적던 코멘트는 다른 패널이나 대화를 보고 와도 남습니다(12/26). 승인 · 되돌리기는 그 파일의 「수정 검토 ›」에서 합니다.
- **덮어쓴 파일**(12/26): 프로젝트 대화가 커밋하지 않은 파일을 덮어썼으면 파일마다 「복원」이 보입니다. 누르면 덮어쓰기 전 내용으로 바뀌고, 알림의 「되돌리기」나 목록의 「복원 전」 줄로 다시 돌아갑니다. 지금 내용이 이미 커밋에 있으면 사본을 남기지 않으므로 git으로 되돌립니다. 사본의 규칙은 [맡기는 대화](#/about/agents/agent-conversations)에 있습니다.
- 패널의 폭은 끌어서 바꾸고, 정한 폭은 다음에도 그대로입니다(11/19).
### 목적
- 대화를 따라 읽지 않고도 그 대화가 무엇을 하고 있고 무엇을 고쳤는지 봅니다.
### 의도
- 어느 대화를 열어도 패널의 자리와 이름이 같습니다. 고친 곳은 접힌 채 두었다가 볼 파일만 펼치고, 검토 의견은 문단에 달아 한 번에 돌려보냅니다.
### 종결 조건
- 사용자는 작업 현황과 변경사항 패널을 실제 연구에 쓴다.
- 사용자는 고친 문단에 코멘트를 달아 에이전트에게 한 번에 보낸다.
- 사용자는 중앙의 작업 현황에서 하위 대화의 진행을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 대화 종류마다 다른 패널이 낫다고 판단할 때.
### 지킬 것
- 모든 대화는 이 대화 · 작업 현황 · 변경사항을 같은 이름과 차례로 씁니다. 노트의 레일에도 있는 링크 · 기록(12/28)과 검토(2027-01-01)만 그것이 있는 대화에 더합니다. 그 밖에는 대화 종류마다 패널을 더하지 않고, 패널 안의 내용만 바꿉니다.
- 승인 · 되돌리기는 수정 검토 한 곳에서 합니다. 변경사항 패널은 보고 코멘트를 보내는 곳입니다.
- 코멘트를 단 파일은 접지 않습니다.
### 결정
- **기록의 대화 보기 · 고친 곳 검토를 페이지 이동 없이 오른쪽 사이드바에서 한다.** (2026-10-29)
  - 출처: #310
- **변경사항은 파일마다 접어 두고 눌러서 펼친다.** (2026-11-24)
  - 까닭: 11/23 제안 「기본은 파일별로 접어 두자 · 일관되게」.
  - 출처: #673
- **모든 대화의 오른쪽 사이드바를 같은 패널(이 대화 · 작업 현황 · 변경사항)로 한다. 연구 프로젝트의 대화에는 노트의 레일처럼 링크 · 기록을 더한다(2026-12-28에 바꿈). 변경사항 안에 넣었던 검토는 따로 단추로 둔다(2027-01-01에 바꿈). 대화가 오른쪽에 있으면 머리줄의 도구 단추로 같은 패널을 연다(2027-01-01에 더함).** (2026-11-30)
  - 까닭: 대화가 남기고 맡은 기록을 볼 자리가 없었다. 「이 대화」 안에 두면 기록이 쌓일 때 기본정보가 밀린다. 검토는 고친 곳 말고 요청과 마지막 답도 읽는데, 고친 파일이 많으면 목록 아래로 밀렸고 「변경사항」이라는 이름에 드러나지 않았다. 오른쪽에 있는 대화에서는 기본정보만 볼 수 있었다. 버린 안은 셋이다: 오른쪽 레일에 대화의 단추도 모은다(같은 아이콘이 둘씩 생긴다), 누른 곳에 따라 레일을 바꾼다(기준인 대화가 사라진다), 도구를 대화 아래에 늘 둔다(대화의 높이가 준다).
  - 다시 볼 때: 레일의 단추가 많아 고르기 어려울 때. 도구를 두 번 누르는 것이 번거롭다고 할 때
  - 출처: #854, 사용자 결정, 2027-01-01 피드백의 사용자 진행(시안 안 3)
- **작업 현황은 그 대화가 하거나 맡긴 일만 보이고, 일마다 요청 · 단계 · 지금을 보인다. 사용자를 기다리는 것도 작업 목록의 맨 위에 둔다(2027-01-01에 바꿈: 전에는 「내 차례」 절을 따로 두었다). 맡은 대화가 없는 피드백 질문은 피드백 화면에, 중앙이 맡기지 않은 대화의 비정상 종료는 대화 목록에만 둔다.** (2026-12-23)
  - 까닭: 피드백 「오른쪽 사이드바의 작업 현황이 제대로 작동하지 않는다 · 관리하는 에이전트의 소개와 진행 단계가 늘 최신이어야 한다」. 작업 현황은 그 대화에서 하는 일만 나타낸다. 「내 차례」 절을 합친 것은 사용자의 말 「내가 답할게 생기면 위로 올리는 거지. 그러면 내차례와 작업목록을 하나로 합칠 수 있을 것 같아」이다. 같은 일이 두 절에 보였다.
  - 다시 볼 때: 사용자가 여기서 뺀 것(대화 없는 피드백 질문, 중앙이 맡기지 않은 대화의 비정상 종료)을 놓치면
  - 출처: 명세 127
- **작업 목록(옛 이름 작업 설명)을 대화 기록에 두고, 에이전트가 `work_note`로 적으며, 앱이 최신 검사 넷으로 「반영 전 n」을 보인다. 차례는 사용자가 정한다(2027-01-01에 순위를 더함).** (2026-12-24)
  - 까닭: 12/3 결정 「대화별 체크리스트」와 12/23 피드백. 요청이 여럿인 대화에서 무엇을 어디까지 했는지가 대화 글에 묻혔다. 버린 안은 셋이다: 앱이 모델을 따로 불러 요약을 만든다(토큰이 들고 에이전트가 아는 것과 어긋난다), 작업 목록을 따로 파일로 둔다(대화와 함께 옮겨지지 않는다), 걸린 것이 생기면 대화를 깨운다(토큰이 든다). 알고 받아들인 것은 둘이다: 에이전트가 말을 잘못 이해한 채 이으면 「최신」으로 보이고, 에이전트가 `work_note`를 한 번도 부르지 않으면 앱은 알림을 붙이지 않는다.
  - 다시 볼 때: 「반영 전」이 오래 남는 대화가 많거나, 도구 호출에 드는 토큰이 부담이 될 때
  - 출처: 명세 127

- **작업 현황의 「작업 설명」을 「작업 목록」으로 부르고, 진행 중인 작업과 다음 시작 전 작업 하나만 보이며 나머지는 접는다.** (2026-12-25)
  - 까닭: 사용자 결정(12/25). 끝난 작업은 전처럼 「완료한 요청 n ›」에 접는다. 펼친 상태는 기억하지 않는다(「정리 전 n개 더 ›」와 같다).
  - 다시 볼 때: 다음에 할 일을 둘 이상 늘 보고 싶어 하면
  - 출처: 12/25 사용자 결정

- **작업 목록의 점을 세로선 하나로 잇고 묶음이 바뀌는 곳에서만 작은 점으로 끊는다(2027-01-01에 바꿈: 전에는 시작 전 작업을 「ㄴ」자로 들였다). 그 자리에서 ↑ · ↓로 차례를 바꾼다. 관리하는 대화는 셋까지 보이고 나머지를 접으며, 줄 앞에 대상의 상자 아이콘을 둔다.** (2026-12-26)
  - 까닭: 함께 진행하는 것과 다음에 할 것을 나눠 본다. 「ㄴ」자로 들인 시작 전 작업은 바로 위의 관계없는 작업에 딸린 것처럼 보였다(사용자의 말 「전혀 관계가 없어보이는데..?」). 그래서 「ㄴ」자는 딸린 것에만 쓴다. 「정리 전」도 같은 날 「ㄴ」자로 들였다가(#2400) 같은 까닭으로 왼쪽에 맞췄다. 버린 안은 둘이다: 묶음 사이에 가로 구분선을 긋는다, 「시작 전 n」 머리로 따로 묶는다. 관리하는 대화가 많으면 목록이 길어진다. 물어보기는 줄마다 두지 않고 펼친 줄에 둔다.
  - 다시 볼 때: 접힌 대화 때문에 사용자가 진행을 놓치면
  - 출처: 12/26 사용자 결정

- **작업 목록의 펼친 줄에서 「사용자 말」을 「n개 보기 ›」로 접는다.** (2026-12-26)
  - 까닭: 짧은 답이 여럿 이어지면 완료 조건을 밀어낸다. 요약과 견주어 볼 때만 편다. 이름은 「내 말」이었고, 사용자 피드백으로 바꿨다(2027-01-01). 「사용자 의견」은 작업 문서의 절 이름이라 쓰지 않는다.
  - 다시 볼 때: 접힌 탓에 잘못 이해한 요약을 사용자가 놓치면
  - 출처: 12/26 사용자 결정

- **맡긴 일도 작업 목록에 두고, 상태는 맡은 대화의 지금 상태로 앱이 정한다. 「관리하는 대화」 절을 없애고, 작업을 맡기지 않은 대화만 「관련 대화」에 둔다.** (2026-12-27)
  - 까닭: 사용자 피드백 「작업 목록에 진행 중이라 대화가 돌고 있겠지 했는데, 대화 목록에는 진행 중인 것이 없었다」. 에이전트가 적은 단계는 대화가 멈춰도 그대로 남았다. 그래서 맡긴 작업을 목록에서 빼던 것(12/24)과 대화 줄을 셋까지 보이던 것(12/26)을 바꿨다. 버린 안은 둘이다: 대화를 「ㄴ」자 선으로 작업에 매단다(시작 전 작업의 선과 헷갈린다), 단계를 에이전트가 더 자주 적게 한다(토큰이 들고 여전히 어긋난다).
  - 다시 볼 때: 「관련 대화」가 자주 길어지거나, 접힌 상자 때문에 멈춘 대화를 놓치면
  - 출처: 명세 127, 12/27 사용자 결정(시안 카드)

- **작업마다 순위(급함 · 보통 · 나중)를 두고 그 순서로 놓는다. 사용자의 답을 기다리는 작업이 맨 위이고, 에이전트가 일하는 중이라 사용자가 할 것이 없는 작업은 그 아래, 시작 전 작업은 그보다 아래다. 급한 작업은 제목만 굵게 한다. 순위는 에이전트가 정하고, 사용자가 고르는 단추는 두지 않는다.** (2027-01-01)
  - 까닭: 사용자의 말 「작업별로 우선 순위를 두고, 우선 순위대로 배치하고, 내가 답할게 생기면 위로 올리는 거지」와 「우선 순위 배치에서 에이전트가 명세대로 작업중이라 내가할게 없으면 목록에서 순위를 낮춰줘」. 답할 것이 많아 무엇을 먼저 볼지 알기 어려웠다. 버린 안은 넷이다: 순위 없이 차례만 바꾼다(급한 까닭이 보이지 않고, 새 작업이 끼어들면 정한 차례가 밀린다), 「급함」 태그, 상자에 넣은 「!」와 회색 배경(셋 다 과하다). 12/24에 급한 것을 위로 올리지 않은 까닭(「내 차례」 절에 따로 있다)은 그 절을 합치면서 사라졌다.
  - 다시 볼 때: 급한 작업이 많아져 순위로 나뉘지 않거나, 굵기만으로는 급한 것을 놓치거나, 10분을 기다려 올라오는 것이 늦다고 하면
  - 출처: 2027-01-01 사용자 결정(시안 카드)
  - 바꾼 것: 처음에는 사용자가 펼친 줄에서 순위를 바꾸고 에이전트는 그것을 덮지 못했다. 사용자의 말 「그러면 저 스위치를 지우자. 너가 순서를 조율해」로 없앴다. 순위는 에이전트가 정하므로 사용자가 만질 것이 아니다. 일하는 중인 작업도 처음에는 시작 전보다 아래였고, 사용자의 말 「진행 중이 시작전보다는 위에 있어야하지 않아?」로 위로 올렸다.

<!-- en -->
- Edits to a note gather in that conversation's Changes panel. While the agent works, each edit shows as one line in the conversation (file · +n −n), and in a conversation inside a project "Review changes ›" on that line opens the changes in place. When the turn ends, those lines gather into one "Notes n" line under the answer, and the review happens in the note (12/28, [Reading agent answers](#/about/agents/chat-replies)).
- **The same panels** (11/30): every conversation has This conversation, Work status and Changes (a debate has no Changes); only the contents differ by kind of conversation. After This conversation, conversations of a research project have [Links and Records](#/about/agents/this-conversation), and knowledge conversations have Records (12/28). The same agent panel as on other screens is at the top of the rail (12/27). The user picks a panel on the [right rail](#/about/common/panes) and closes it by picking the lit button again (12/27).
  - Work status holds, for an ordinary conversation, the work list (what waits for an answer on top), related conversations, to-dos, the approved plan and [Background work](#/about/agents/background-work); for Central, [the work list](#/about/agents/central-conversation); for a debate, the steps and verdicts. A section with nothing in it hides.
  - **Conversation tools** (2027-01-01): a conversation in the right sidebar or beside a large picture has no rail of its own. The tools button (four squares, 2×2) in its header opens the panels this conversation has, as icons with names. Picking one turns that place into the panel. ‹ goes back to the conversation, with the scroll position and the unsent text kept. The panel header has the tools button too, so the user goes straight to another panel. The orange count beside the button adds up Your turn in Work status and in Records. On a narrow width, as on a phone, the same tools open as a sheet. The [terminal](#/about/agents/terminal) does not belong to a conversation, so it is not among the tools but on the right rail.
  - **The header of a conversation** (2027-01-01): a conversation open in the right sidebar has one header line: ‹ (the conversation list), the project mark, the title, Resolve, Review, the tools and ⋯. Click the title to open the conversation wide on the agent screen. "Side by side with the note" and "Open wide in the agent page" are in ⋯.
  - The Work status button on the rail carries the same orange count (Your turn) as the title of the work list (2027-01-01). It stays visible when the panel is closed or another panel is open, and is absent when nothing waits for the user. A debate has no Your turn, so it has no count.
  - **Work list** (12/24, spec 127; renamed from Work description on 12/25): the list of what this conversation does itself and what it handed to other conversations (12/27). The agent writes it with the `work_note` tool, and the app calls no model to make a summary.
    - **To answer** (2027-01-01): items that wait for the user's answer are on top of the list. The Your turn section, which used to be separate, is merged here. The orange count next to the title is the number of conversations this one handed work to that wait for the user. This conversation's own cards count as one, however many there are.
      - Up to three show, and the rest fold under "n more to answer ›". n counts the conversations that wait, not the folded rows. A row whose permission card holds a note the user is typing does not fold when something more urgent arrives.
      - The user answers a permission on the card in its row. For a plan, a mockup or a question, the words on the right ("Choose mockup ›" and so on) open that conversation. An item with several waiting conversations shows them one after another.
      - This conversation's own cards have "Answer ↓", which goes to the card above the input. It is in the row of the item this conversation does itself when there is exactly one. With none or several, it is in a row of its own on top, "n cards to answer", and the items it does itself show "Waiting for an answer".
      - A finished item also comes out of the fold to the top when its conversation waits for an answer.
    - **Rank** (2027-01-01): every item is Urgent, Normal or Later. Within each place below, items go Urgent → Normal → Later. An urgent item has a bold title and a later one a pale title. Normal has no mark; older items without a rank and rows the app makes are Normal.
      - The agent sets it with `rank` of `work_note`. There is no control for the user; to change a rank, the user tells the agent.
    - **Place** (2027-01-01): from the top, Your turn → Stopped → Working → Not started → Not sorted. An item the agent is working on, with nothing for the user to do, is below what the user has to look at, even when it is urgent.
      - Not started is work the agent wrote down and has not touched yet. Not sorted is a message of the user that the agent has not put in any work item yet.
      - Only the place on the screen differs; the stored rank and order stay.
      - The app sets the place from the present state of the conversation, not from what the agent wrote. The item comes up by itself when a card opens, or when an error, the usage limit or a stall stops it.
      - When only the turn ended, the item says Stopped but keeps its working place for 10 minutes, so rows do not move up and down each time an agent pauses. Failed checks also bring it up when nobody works on them for 10 minutes.
      - "Not reflected" (all its conversations ended) is for the agent to check, so it stays in the working place.
      - A row slides to its new place when the order changes. With "Reduce motion" on the device it changes at once.
      - On another computer the rows are in rank order, but the bold and pale titles do not show.
    - Every started item shows, and of the items not started only the first in the user's order among those with the highest rank. The other items not started fold under "n more ›"; opening it shows every unfinished item in order, and the button changes to "Hide ⌄" (12/26). "n more not sorted ›" works the same way. The count in the header covers every unfinished item.
    - **The app sets the state** (12/27). It is the present state of the conversation that does the work, not the stage the agent wrote.
      - Working: the conversation works or waits for its pull request checks. An idle conversation that is set to wake again (a planned check, background work, the answer to a request, a conversation it handed work to) also counts as working.
      - Your turn (orange): it waits for the user's answer.
      - Stopped (yellow): an error, the usage limit or a stall, or the turn ended and nobody works on it. The reason is in the "now" line.
      - Not started (hollow dot): not started yet, or waiting for room. Work that waits for room shows its place in the queue and has no ↑ · ↓.
      - Done: the agent marked it done and its conversation is not working again.
      - Work the conversation does itself follows that conversation's own state: when it is idle, the item is Stopped.
    - **The conversations that do it** (12/27): with one, "Open conversation ›" is at the right end of the description line. Several fold into one box, "●○● 3 conversations · 1 done ›"; a click opens one line for each in place, urgent ones first and finished ones last. The item takes the state of its most urgent conversation.
      - The app links them: when the agent opens a conversation for an item (`work` of `chat_open`), it is linked to that item. The agent links a conversation that is already open with `chats` of `work_note`.
      - A conversation handed work without an item still shows as a row the app makes. Work passed to another agent at a usage limit follows the conversation that took it. A deleted conversation shows as Stopped without a link.
      - When all its conversations ended and the item is still open, the row says "Not reflected". The agent checks on its next turn whether anything is left and marks it done. When the item waits for something else, the agent keeps it open by writing its stage or "now". The row then shows Not started or Stopped with the reason, and the app does not list it again until the state of its conversations changes (12/28).
    - **It differs by the role of the conversation** (12/27). Central sees every conversation it opened as work, and the feedback conversations the app opened gather in one row, "App feedback". A project's main conversation shows the ones it opened, and also those the user or Central opened in that project when they have work to do.
    - **Related conversations** (12/27): conversations connected to this one without work handed over. It shows requests not answered yet ("Asked", "Asked of it") and, in a main conversation, active conversations that only ask questions. The section hides when it is empty.
    - Each row has a title, a state and one description line (what it does now for started work, otherwise the summary of the request). Clicking a row opens the messages it came from (the user's own words and the time), what changes, the done condition, the areas it touches and where the work is. The user compares the summary with their own words; the app does not judge the meaning. The user's words fold to one line, "Show n ›", and a click shows them all. A message sent with only an attachment and no text is left out here and not counted (12/26).
    - There is one source. A work item with a spec, task note, feedback item, pull request or to-do keeps only the summary and the links; what changes, the done condition and the areas stay in that source. When a conversation starts from a spec, a to-do or a feedback item, the app fills that link in the first work item. A spec link opens the document in App docs.
    - The header shows the result of five freshness checks: "n not reflected ›" when any of them finds something (click for the reasons), otherwise "Up to date · checked n min ago". The app checks when the screen is read.
      1. A message of the user that is in no work item. It also shows as a "Not sorted" row in the user's own words. The agent marks a message such as "yes" as not work.
         - Only the three newest "Not sorted" rows show; the rest fold under "n more not sorted ›". A long message shows three lines and opens in full when clicked.
         - A message of the turn that is running now shows as "Not sorted" but is not counted as "not reflected" until that turn ends. A queued message, which the agent has not read yet, is not taken when the agent links "every message not placed yet".
         - Text the app wrote is not counted as the user's message: automatic notices, report requests, resumes, "Please continue.", a card answer after a restart, the first check of a main conversation, the CI failure notice, the conflict-with-main notice, and the handle-this-feedback-again text.
      2. A work item whose spec or task note changed after the agent confirmed it.
      3. A work item whose written stage differs from the state of the conversation's pull request (merged but not done, done but not merged, not started but the pull request is open).
      4. A turn that answered a new message or edited a file and ended without confirming the description.
      5. A work item whose written stage differs from the state of its conversations (all ended but still open, done but working again, closed without merging the pull request, deleted). Checks 2 and 3 do not apply to work handed over (12/27).
    - Messages from before this feature are not counted. Each conversation counts from when it first used the feature.
    - The app appends what the checks found as a short list after the next message it sends. It does not wake a conversation for it. A message that joins a running turn or waits in the queue gets no list.
    - A conversation whose agent never called `work_note` gets no list; it shows only as "n not reflected" on the screen, and the last line of the opened reasons says so ("The app does not remind it, so ask it to sort these yourself"). A conversation whose session was opened before this feature did not get the opening guide, so the app appends that guide once after the next message.
    - The user sets the order within a rank: press ↑ · ↓ at the right of work that has not started, or drag its title (keyboard: ⌥↑ · ⌥↓). ↑ · ↓ and a drag do not swap it with an item of another rank. Items in different places, such as Your turn and Not started, do not swap either. The agent cannot change that order and reads it once with the next message. Finished work folds under "Finished requests n ›".
    - One vertical line joins the dots from top to bottom. It breaks with a small dot only where the group changes: to look at (Your turn and Stopped), Working, Not started, Not sorted. All rows start at the same left edge, and words on the right say Not started or Not sorted (2027-01-01). A branch line is only for what belongs to the item above; there are no such sub-items yet.
    - "Ask ›" in an opened row attaches that work item or that message to this conversation's input. In a row the app made (a conversation with no item) it goes to that conversation's input. It does not send anything.
    - An agent that asks in text only, without a card, and ends its turn marks this with `asks` of `work_note`. That conversation is the user's turn until they answer (12/27).
    - The list is kept in the conversation file outside the item list, so it survives the cut at 400 items. A work item keeps the last 30 messages linked to it; an older one is dropped and stays sorted. A list that another version of the app wrote and this one cannot read is not overwritten.
    - It goes to the other computer. The rows and the count are the ones the original computer worked out when it uploaded; the receiving computer does not count again. A conversation from another computer is read-only: its order cannot be changed and it has no Ask. Work handed over and not finished is not uploaded, because the other computer cannot know the state of its conversations (12/27).
    - Conversations the app opened for one job (checks, screening and the like), mockup conversations and debate rooms do not have it.
  - Changes holds, for an ordinary conversation, the edited files; for Central, what its sub-conversations changed (PR · +n −n, click to open that conversation); a debate has none.
  - **Review** (2027-01-01) is right below Changes on the rail. There the user asks for a [review by another agent](#/about/agents/cross-review) and sees past reviews. Central, debates, conversations from another computer and conversations with no reviewer do not have it.
  - Central remembers its panel separately and starts on Work status. The This conversation panel is described in [its section](#/about/agents/this-conversation).
- **Folded per file** (11/24): Changes start folded to one line per file (file · +n −n), and clicking one opens only that file. The same holds with one file, and "Expand all" opens them together. Opened files are remembered per conversation, and "See changes" on a conversation line opens that file. A file with comments stays open.
- An opened file shows − and + per changed paragraph; click a paragraph to comment, and "Send to agent" sends all comments at once. Comments not sent yet stay when the user looks at another panel or conversation and comes back (12/26). Approve and revert happen in "Edit review ›" for that file.
- **Overwritten files** (12/26): when a project conversation overwrote a file that was not committed, the panel shows "Restore" for each file. It brings back the text from before the overwrite; "Undo" on the notice or the "before restore" row goes back again. If the current text is already committed the app keeps no copy, so use git to go back. The rules for the copies are in [Conversations started from the app](#/about/agents/agent-conversations).
- Drag to change the width of the panel; the width stays next time (11/19).
### Purpose
- See what a conversation is doing and what it changed without reading through it.
### Intent
- Whatever conversation the user opens, the panels have the same place and names. Edits stay folded until the user opens the file they want, and review comments go on paragraphs and return in one send.
### Done when
- The user actually uses the Work status and Changes panels in their research.
- The user comments on changed paragraphs and send them to the agent at once.
- The user follows sub-conversations' progress in Central's Work status.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that different panels for each kind of conversation are better.
### Keep
- Every conversation uses This conversation, Work status and Changes with the same names and order. Only Links and Records, which the rail of a note also has (12/28), and Review (2027-01-01) are added where a conversation has them. Otherwise kinds of conversation do not add panels; they change only the contents.
- Approve and revert happen in one place, edit review. The Changes panel is for seeing and sending comments.
- A file with comments is never folded.
### Decisions
- **Opening a record's conversation and reviewing edits happen in the right sidebar without leaving the page.** (2026-10-29)
  - Source: #310
- **Changes are folded per file and open on click.** (2026-11-24)
  - Why: the 11/23 proposal "fold per file by default, consistently".
  - Source: #673
- **Every conversation's right sidebar has the same panels (This conversation, Work status, Changes). Conversations of a research project add Links and Records, as on the rail of a note (changed 2026-12-28). Review, which had been put inside Changes, has its own button (changed 2027-01-01). A conversation on the right opens the same panels with the tools button in its header (added 2027-01-01).** (2026-11-30)
  - Why: there was no place to see the records a conversation wrote or handles. Inside This conversation, records that pile up would push the basics down. A review reads the requests and the last answer, not only the edits; with many edited files it was pushed below the list, and the name "Changes" did not say that it held reviews. A conversation on the right could show only its basics. Three options were dropped: put the conversation's buttons on the right rail too (the same icons would appear twice), change the rail with the last place clicked (the conversation it stands for would disappear), and keep the tools below the conversation (it would lose height).
  - Revisit when: the rail has too many buttons to pick from, or pressing twice for a tool is a burden
  - Source: #854, user decision, the user's go-ahead on the 2027-01-01 feedback (mockup option 3)
- **Work status shows only the work this conversation does or handed over, each with its request, stage and what it does now. What waits for the user is on top of the work list (changed 2027-01-01: it used to have its own section, Your turn). Feedback questions without a conversation stay on the Feedback screen, and crashes of conversations Central did not hand off stay in the conversation list.** (2026-12-23)
  - Why: feedback "Work status in the right sidebar does not work properly; the introduction and stage of each managed agent must always be current". Work status shows only the work of that conversation. The Your turn section was merged after the user's words, "lift it when there is something for me to answer; then Your turn and the work list could become one". The same work showed in two sections.
  - Revisit when: the user misses what was taken out of it (feedback questions with no conversation, crashes of conversations Central did not hand off)
  - Source: spec 127
- **The work list (formerly the work description) is kept in the conversation record, the agent writes it with `work_note`, and the app shows "n not reflected" from four freshness checks. The user sets the order (ranks added 2027-01-01).** (2026-12-24)
  - Why: the 12/3 decision "Per-conversation checklist" and the 12/23 feedback. In a conversation with several requests, what was done and how far was buried in the messages. Three options were dropped: the app calls a model to write the summary (it costs tokens and can differ from what the agent knows); the list lives in its own file (it would not travel with the conversation); the app wakes a conversation when a check finds something (it costs tokens). Two things are accepted: when the agent links a message it misunderstood, the row shows as up to date, and when the agent never calls `work_note`, the app appends no list.
  - Revisit when: many conversations stay "not reflected" for long, or the tokens for the tool call become a burden
  - Source: spec 127

- **Work status calls the work description the work list, shows the items in progress and the next item not started, and folds the rest.** (2026-12-25)
  - Why: user decision (12/25). Finished items still fold under "Finished requests n ›". The open state is not remembered (as with "n more not sorted ›").
  - Revisit when: the user wants to see more than one next item at all times
  - Source: 12/25 user decision

- **One line joins the dots of the work list and breaks with a small dot only where the group changes (changed 2027-01-01: work not started used to be indented on a branch). ↑ · ↓ on the row change the order. Managed conversations show up to three rows and fold the rest, with the box icon of their place in front.** (2026-12-26)
  - Why: the user tells work that runs side by side from what comes next. Work not started, indented on a branch, looked as if it belonged to the unrelated item above it (the user's words, "it does not look related at all"), so a branch is only for what belongs to an item. Not sorted rows were also indented on a branch the same day (#2400) and moved back to the left edge for the same reason. Two options were dropped: a horizontal line between the groups, and a "Not started n" heading. Many managed conversations made the list long. Ask is in the opened row, not on every row.
  - Revisit when: the user misses progress because a conversation is folded
  - Source: 12/26 user decision

- **In an opened work list row, "Your words" folds to "Show n ›".** (2026-12-26)
  - Why: several short answers in a row push the done condition down. The user opens them only to compare them with the summary. The name was "My words" until user feedback changed it (2027-01-01). "Your comments" is a section of the task document, so it is not used here.
  - Revisit when: the user misses a misunderstood summary because the words are folded
  - Source: 12/26 user decision

- **Work handed over stays in the work list, and the app sets its state from the present state of the conversations that do it. The Managed conversations section is gone; only conversations without work handed over are under Related conversations.** (2026-12-27)
  - Why: user feedback, "the work list said in progress, so I thought a conversation was running, but none was in the conversation list". The stage an agent wrote stayed the same when the conversation stopped. This changes two earlier decisions: work handed over left the list (12/24), and conversation rows showed up to three (12/26). Two options were dropped: hang conversations on the item with a branch line (it looks like the line of work not started), and have the agent write the stage more often (it costs tokens and still drifts).
  - Revisit when: Related conversations often grows long, or the user misses a stopped conversation because the box is folded
  - Source: spec 127, 12/27 user decision (mockup card)

- **Every work item has a rank (Urgent, Normal, Later) and the list follows it. Items that wait for the user's answer are on top, and items an agent is working on, with nothing for the user to do, are below those, and the items not started are below them. An urgent item only gets a bold title. The agent sets the rank, and the user has no control for it.** (2027-01-01)
  - Why: the user's words, "give each work item a priority and place them in that order, and lift it when there is something for me to answer", and "in the ranking, when the agent is working to the spec and there is nothing for me to do, put it lower in the list". With many things to answer, it was hard to see what to look at first. Four options were dropped: change only the order, without ranks (the reason an item is on top does not show, and a new item pushes the user's order down), an "Urgent" tag, a boxed "!" and a grey background (all three too heavy). The 12/24 reason for not lifting urgent work (it has its own section, Your turn) went away when that section was merged.
  - Revisit when: so many items are urgent that the rank no longer separates them, or the user misses an urgent item because it is only bold, or 10 minutes is too long a wait before an item comes up
  - Source: 2027-01-01 user decision (mockup card)
  - Replaces: at first the user could change the rank in the opened row, and the agent could not replace it. It was removed after the user's words, "then let us remove that switch; you arrange the order". The agent sets the rank, so it is not something for the user to handle. Items being worked on were also below the items not started at first; they went above them after the user's words, "should work in progress not be above work not started?".
