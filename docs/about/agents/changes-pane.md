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
  ko: 모든 대화의 오른쪽 사이드바는 같은 세 패널(이 대화 · 작업 현황 · 변경사항)이고, 패널 안의 내용만 대화 종류마다 다릅니다. 변경사항은 파일마다 접혀 있고, 펼친 파일의 고친 문단에 코멘트를 달아 한꺼번에 에이전트에게 보냅니다.
  en: Every conversation's right sidebar has the same three panels (This conversation, Work status, Changes); only their contents differ by kind of conversation. Changes are folded per file, and the user comments on changed paragraphs of an opened file and send the comments to the agent at once.
code:
  - apps/web/src/AgentChanges.tsx
  - apps/web/src/AgentOverwritten.tsx
  - apps/web/src/AgentSidePanes.tsx
  - apps/web/src/agentPaneTab.ts
  - apps/server/src/agentChanges.ts
  - apps/web/src/WorkAside.tsx
  - apps/web/src/WorkNote.tsx
  - apps/web/src/workNoteRows.ts
  - apps/server/src/agentWork.ts
  - apps/server/src/agentWorkChats.ts
  - apps/server/src/agentWorkText.ts
  - apps/server/src/mcpWork.ts
  - packages/core/src/contract/agentWork.ts
---
<!-- ko -->
- 노트를 고치면 대화에 한 줄(파일 · +n −n)이 남고, 그 대화의 「변경사항」 패널에 모입니다. 프로젝트 안의 대화에서는 노트 고침 줄의 「고친 곳 검토 ›」로 변경사항을 그 자리에 펼쳐 검토합니다.
- **같은 세 패널**(11/30): 모든 대화가 「이 대화」 · 「작업 현황」 · 「변경사항」 세 패널을 갖고, 패널 안만 대화 종류마다 다릅니다. 패널은 [오른쪽 레일](#/about/common/panes)에서 고르고, 켜진 단추를 다시 누르면 닫힙니다(12/27).
  - 작업 현황은 보통 대화가 내 차례(답할 카드) · 작업 목록 · 할 일 · 승인한 계획 · 관리하는 대화 · [백그라운드 일](#/about/agents/background-work), 중앙이 [내 차례 · 작업 목록 · 관리하는 대화](#/about/agents/central-conversation), 토론이 단계와 판정입니다. 관리하는 대화는 그 대화가 연 대화이고, 프로젝트의 주 대화는 제가 연 대화를 여기서 봅니다(12/23). 없는 절은 숨깁니다. 폰처럼 패널을 둘 자리가 없는 폭에서는 대화 머리의 단추가 작업 현황을 시트로 엽니다(12/24).
  - **작업 목록**(12/24, 명세 127. 12/25 「작업 설명」에서 이름을 바꿈): 그 대화가 직접 하는 일의 목록입니다. 에이전트가 도구 `work_note`로 적고, 앱은 요약을 만들려고 모델을 따로 부르지 않습니다.
    - 진행 중인 작업은 모두 보이고, 시작 전 작업은 사용자가 정한 차례의 첫 하나만 보입니다. 나머지 시작 전 작업은 「나머지 n개 ›」에 접고, 펼치면 끝나지 않은 작업이 모두 차례대로 보이고 단추는 「접기 ⌄」로 바뀝니다(12/26). 「정리 전 n개 더 ›」와 관리하는 대화의 「나머지 n개 ›」도 같습니다. 머리줄의 수는 끝나지 않은 작업 모두입니다.
    - 줄마다 제목 · 단계(진행 중 · 완료, 시작 전은 속이 빈 점) · 요청 요약 · 지금 하는 일이 있습니다. 줄을 누르면 그 작업이 나온 내 말(원문과 시각) · 바꿀 것 · 완료 조건 · 건드릴 영역 · 둔 곳이 펼쳐집니다. 요약이 맞는지는 사용자가 내 말과 견주어 봅니다. 앱은 뜻을 판정하지 않습니다. 내 말은 「n개 보기 ›」 한 줄로 접혀 있고, 누르면 원문이 모두 보입니다. 글 없이 첨부만 보낸 말은 여기서 빼고 세지 않습니다(12/26).
    - 원본은 하나입니다. 명세 · 작업 노트 · 피드백 · PR · 할 일이 있는 작업은 요약과 링크만 두고, 바꿀 것 · 완료 조건 · 건드릴 영역은 그 원본에 둡니다. 명세 · 할 일 · 피드백에서 시작한 대화는 앱이 첫 작업에 그 링크를 채웁니다. 명세 링크는 앱 문서에서 그 글을 엽니다.
    - 머리줄은 최신 검사 넷의 결과입니다. 하나라도 걸리면 「반영 전 n ›」(누르면 까닭), 없으면 「최신 · n분 전 확인」입니다. 앱은 화면을 읽을 때 검사합니다.
      1. 어느 작업에도 들지 않은 내 말. 원문 그대로 「정리 전」 줄로도 보입니다. 「응」 같은 말은 에이전트가 「작업 아님」으로 적습니다.
         - 「정리 전」 줄은 가장 새 말 셋만 보이고 나머지는 「정리 전 n개 더 ›」에 접습니다. 긴 말은 세 줄까지 보이고 누르면 다 펼칩니다.
         - 지금 도는 차례의 말은 「정리 전」으로 보이지만, 그 차례가 끝날 때까지 「반영 전」으로 세지 않습니다. 에이전트가 아직 읽지 않은 줄 선 말은 에이전트가 「아직 정리하지 않은 말 모두」로 가져가지 못합니다.
         - 앱이 쓴 글은 내 말로 세지 않습니다: 자동 알림 · 보고 부탁 · 이어 가기 · 「이어서 해 주세요」 · 다시 켠 뒤의 카드 답 · 주 대화의 첫 점검 · CI 실패 알림 · main 충돌 알림 · 피드백 다시 처리 글.
      2. 에이전트가 확인한 뒤에 명세나 작업 노트가 바뀐 작업.
      3. 적힌 단계와 그 대화의 PR 상태가 다른 작업(합쳐졌는데 완료가 아님, 완료인데 합쳐지지 않음, 시작 전인데 PR이 열림).
      4. 새 말에 답하거나 파일을 고치고도 설명을 확인하지 않고 끝난 차례.
    - 이 기능 전에 한 말은 세지 않습니다. 대화마다 이 기능을 처음 쓴 때부터 셉니다.
    - 걸린 것은 앱이 다음에 보내는 말 뒤에 짧은 목록으로 붙입니다. 이것 때문에 대화를 깨우지 않습니다. 도는 차례에 섞이거나 줄 서는 말에는 붙이지 않습니다.
    - 에이전트가 `work_note`를 한 번도 부르지 않은 대화에는 이 목록을 붙이지 않고, 화면의 「반영 전 n」으로만 보입니다. 펼친 까닭의 끝줄이 그렇게 말합니다(「앱이 자동으로 알리지 않으니, 정리해 달라고 직접 말해 주세요」). 이 기능 전에 세션을 연 대화는 여는 안내를 받지 못했으므로, 앱이 그 안내를 다음 말 뒤에 한 번 붙입니다.
    - 차례는 사용자가 정합니다: 시작 전 작업의 오른쪽 ↑ · ↓를 누르거나 제목을 끌어 옮깁니다(키보드는 ⌥↑ · ⌥↓). 진행 중인 작업 위로는 가지 않습니다. 에이전트는 그 차례를 바꾸지 못하고 다음 말에서 한 번 읽습니다. 끝난 작업은 「완료한 요청 n ›」으로 접습니다.
    - 진행 중인 작업은 점끼리 선으로 이어지고, 시작 전 작업은 한 칸 들여 「ㄴ」자 선으로 갈라집니다(12/26). 시작하면 앞으로 나옵니다.
    - 줄을 펼치면 보이는 「물어보기 ›」는 그 작업이나 그 말을 이 대화의 입력란에 붙입니다. 보내지는 않습니다.
    - 작업 목록은 대화 파일의 글 목록 밖에 있어 글이 400개를 넘어 잘려도 남습니다. 한 작업에 잇는 내 말은 마지막 30개만 두고, 뺀 말은 정리된 것으로 남깁니다. 다른 버전의 앱이 적어 읽지 못하는 목록은 덮어쓰지 않습니다.
    - 다른 컴퓨터에도 함께 갑니다. 원래 컴퓨터가 올릴 때 계산한 줄과 걸린 수를 그대로 보이고, 받는 컴퓨터는 다시 세지 않습니다. 다른 컴퓨터의 대화는 읽기만 합니다: 차례를 바꾸지 못하고 물어보기도 없습니다.
    - 앱이 일 하나만 시킨 대화(검산 · 검수 등) · 시안 대화 · 토론방에는 없습니다.
  - 변경사항은 보통 대화가 고친 파일과 그 아래 다른 에이전트의 검토, 중앙이 하위 대화가 바꾼 것(PR · +n −n, 누르면 그 대화)이고, 토론에는 없습니다.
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
- 모든 대화는 같은 세 패널을 씁니다. 대화 종류마다 패널을 더하지 않고, 패널 안의 내용만 바꿉니다.
- 승인 · 되돌리기는 수정 검토 한 곳에서 합니다. 변경사항 패널은 보고 코멘트를 보내는 곳입니다.
- 코멘트를 단 파일은 접지 않습니다.
### 결정
- **에이전트 창에 바뀐 곳 패널과 작업 상태 패널을 둔다.** (2026-10-21)
  - 출처: #232
- **기록의 대화 보기 · 고친 곳 검토를 페이지 이동 없이 오른쪽 사이드바에서 한다.** (2026-10-29)
  - 출처: #310
- **작업 상태 패널의 폭을 끌어 바꾼다.** (2026-11-19)
  - 출처: #478
- **변경사항은 파일마다 접어 두고 눌러서 펼친다.** (2026-11-24)
  - 까닭: 11/23 제안 「기본은 파일별로 접어 두자 · 일관되게」.
  - 출처: #673
- **모든 대화의 오른쪽 사이드바를 같은 세 패널(이 대화 · 작업 현황 · 변경사항)로 한다.** (2026-11-30)
  - 출처: #854
- **작업 현황을 내 차례와 관리하는 대화로 나누고, 관리하는 대화마다 요청 · 단계 · 지금을 보인다. 맡은 대화가 없는 피드백 질문은 피드백 화면에, 중앙이 맡기지 않은 대화의 비정상 종료는 대화 목록에만 둔다.** (2026-12-23)
  - 까닭: 피드백 「오른쪽 사이드바의 작업 현황이 제대로 작동하지 않는다 · 관리하는 에이전트의 소개와 진행 단계가 늘 최신이어야 한다」. 작업 현황은 그 대화에서 하는 일만 나타낸다.
  - 다시 볼 때: 사용자가 여기서 뺀 것(대화 없는 피드백 질문, 중앙이 맡기지 않은 대화의 비정상 종료)을 놓치면
  - 출처: 명세 127
- **작업 목록(옛 이름 작업 설명)을 대화 기록에 두고, 에이전트가 `work_note`로 적으며, 앱이 최신 검사 넷으로 「반영 전 n」을 보인다. 차례는 사용자가 정한다.** (2026-12-24)
  - 까닭: 12/3 결정 「대화별 체크리스트」와 12/23 피드백. 요청이 여럿인 대화에서 무엇을 어디까지 했는지가 대화 글에 묻혔다. 버린 안은 셋이다: 앱이 모델을 따로 불러 요약을 만든다(토큰이 들고 에이전트가 아는 것과 어긋난다), 작업 목록을 따로 파일로 둔다(대화와 함께 옮겨지지 않는다), 걸린 것이 생기면 대화를 깨운다(토큰이 든다). 알고 받아들인 것은 둘이다: 에이전트가 말을 잘못 이해한 채 이으면 「최신」으로 보이고, 에이전트가 `work_note`를 한 번도 부르지 않으면 앱은 알림을 붙이지 않는다.
  - 다시 볼 때: 「반영 전」이 오래 남는 대화가 많거나, 도구 호출에 드는 토큰이 부담이 될 때
  - 출처: 명세 127

- **작업 현황의 「작업 설명」을 「작업 목록」으로 부르고, 진행 중인 작업과 다음 시작 전 작업 하나만 보이며 나머지는 접는다.** (2026-12-25)
  - 까닭: 사용자 결정(12/25). 끝난 작업은 전처럼 「완료한 요청 n ›」에 접는다. 펼친 상태는 기억하지 않는다(「정리 전 n개 더 ›」와 같다).
  - 다시 볼 때: 다음에 할 일을 둘 이상 늘 보고 싶어 하면
  - 출처: 12/25 사용자 결정

- **작업 목록의 점을 선으로 잇고 시작 전 작업은 들여 쓰며, 그 자리에서 ↑ · ↓로 차례를 바꾼다. 관리하는 대화는 셋까지 보이고 나머지를 접으며, 줄 앞에 대상의 상자 아이콘을 둔다.** (2026-12-26)
  - 까닭: 함께 진행하는 것과 다음에 할 것을 글자 없이 나눠 본다. 관리하는 대화가 많으면 목록이 길어진다. 물어보기는 줄마다 두지 않고 펼친 줄에 둔다.
  - 다시 볼 때: 접힌 대화 때문에 사용자가 진행을 놓치면
  - 출처: 12/26 사용자 결정

- **작업 목록의 펼친 줄에서 「내 말」을 「n개 보기 ›」로 접는다.** (2026-12-26)
  - 까닭: 짧은 답이 여럿 이어지면 완료 조건을 밀어낸다. 요약과 견주어 볼 때만 편다.
  - 다시 볼 때: 접힌 탓에 잘못 이해한 요약을 사용자가 놓치면
  - 출처: 12/26 사용자 결정

<!-- en -->
- Editing a note leaves one line in the conversation (file · +n −n), and the edits gather in that conversation's Changes panel. In a conversation inside a project, "Review edits ›" on a note-edit line opens the changes in place for review.
- **The same three panels** (11/30): every conversation has This conversation, Work status and Changes; only the contents differ by kind of conversation. The user picks a panel on the [right rail](#/about/common/panes) and closes it by picking the lit button again (12/27).
  - Work status holds, for an ordinary conversation, Your turn (cards to answer), the work list, to-dos, the approved plan, managed conversations and [Background work](#/about/agents/background-work); for Central, [Your turn, the work list and Managed conversations](#/about/agents/central-conversation); for a debate, the steps and verdicts. Managed conversations are those this conversation opened, so a project's main conversation follows the ones it opened here (12/23). A section with nothing in it hides. Where there is no room for the panel, as on a phone, a button in the conversation header opens Work status as a sheet (12/24).
  - **Work list** (12/24, spec 127; renamed from Work description on 12/25): the list of what this conversation does itself. The agent writes it with the `work_note` tool, and the app calls no model to make a summary.
    - Every item in progress shows, and of the items not started only the first in the user's order. The other items not started fold under "n more ›"; opening it shows every unfinished item in order, and the button changes to "Hide ⌄" (12/26). "n more not sorted ›" and the "n more ›" of managed conversations work the same way. The count in the header covers every unfinished item.
    - Each row has a title, a stage (Working or Done; work that has not started shows a hollow dot), a summary of the request and what it does now. Clicking a row opens the messages it came from (the user's own words and the time), what changes, the done condition, the areas it touches and where the work is. The user compares the summary with their own words; the app does not judge the meaning. The user's words fold to one line, "Show n ›", and a click shows them all. A message sent with only an attachment and no text is left out here and not counted (12/26).
    - There is one source. A work item with a spec, task note, feedback item, pull request or to-do keeps only the summary and the links; what changes, the done condition and the areas stay in that source. When a conversation starts from a spec, a to-do or a feedback item, the app fills that link in the first work item. A spec link opens the document in App docs.
    - The header shows the result of four freshness checks: "n not reflected ›" when any of them finds something (click for the reasons), otherwise "Up to date · checked n min ago". The app checks when the screen is read.
      1. A message of the user that is in no work item. It also shows as a "Not sorted" row in the user's own words. The agent marks a message such as "yes" as not work.
         - Only the three newest "Not sorted" rows show; the rest fold under "n more not sorted ›". A long message shows three lines and opens in full when clicked.
         - A message of the turn that is running now shows as "Not sorted" but is not counted as "not reflected" until that turn ends. A queued message, which the agent has not read yet, is not taken when the agent links "every message not placed yet".
         - Text the app wrote is not counted as the user's message: automatic notices, report requests, resumes, "Please continue.", a card answer after a restart, the first check of a main conversation, the CI failure notice, the conflict-with-main notice, and the handle-this-feedback-again text.
      2. A work item whose spec or task note changed after the agent confirmed it.
      3. A work item whose written stage differs from the state of the conversation's pull request (merged but not done, done but not merged, not started but the pull request is open).
      4. A turn that answered a new message or edited a file and ended without confirming the description.
    - Messages from before this feature are not counted. Each conversation counts from when it first used the feature.
    - The app appends what the checks found as a short list after the next message it sends. It does not wake a conversation for it. A message that joins a running turn or waits in the queue gets no list.
    - A conversation whose agent never called `work_note` gets no list; it shows only as "n not reflected" on the screen, and the last line of the opened reasons says so ("The app does not remind it, so ask it to sort these yourself"). A conversation whose session was opened before this feature did not get the opening guide, so the app appends that guide once after the next message.
    - The user sets the order: press ↑ · ↓ at the right of work that has not started, or drag its title (keyboard: ⌥↑ · ⌥↓). It does not go above work in progress. The agent cannot change that order and reads it once with the next message. Finished work folds under "Finished requests n ›".
    - A line joins the dots of work in progress, and work that has not started is indented on a branch (12/26). When it starts, it moves out to the front.
    - "Ask ›" in an opened row attaches that work item or that message to this conversation's input. It does not send anything.
    - The list is kept in the conversation file outside the item list, so it survives the cut at 400 items. A work item keeps the last 30 messages linked to it; an older one is dropped and stays sorted. A list that another version of the app wrote and this one cannot read is not overwritten.
    - It goes to the other computer. The rows and the count are the ones the original computer worked out when it uploaded; the receiving computer does not count again. A conversation from another computer is read-only: its order cannot be changed and it has no Ask.
    - Conversations the app opened for one job (checks, screening and the like), mockup conversations and debate rooms do not have it.
  - Changes holds, for an ordinary conversation, the edited files with reviews by other agents below; for Central, what its sub-conversations changed (PR · +n −n, click to open that conversation); a debate has none.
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
- Every conversation uses the same three panels. Kinds of conversation do not add panels; they change only the contents.
- Approve and revert happen in one place, edit review. The Changes panel is for seeing and sending comments.
- A file with comments is never folded.
### Decisions
- **The agent window has a changes panel and a work status panel.** (2026-10-21)
  - Source: #232
- **Opening a record's conversation and reviewing edits happen in the right sidebar without leaving the page.** (2026-10-29)
  - Source: #310
- **Drag to change the width of the work status panel.** (2026-11-19)
  - Source: #478
- **Changes are folded per file and open on click.** (2026-11-24)
  - Why: the 11/23 proposal "fold per file by default, consistently".
  - Source: #673
- **Every conversation's right sidebar has the same three panels (This conversation, Work status, Changes).** (2026-11-30)
  - Source: #854
- **Work status splits into Your turn and Managed conversations, and each managed conversation shows its request, stage and what it does now. Feedback questions without a conversation stay on the Feedback screen, and crashes of conversations Central did not hand off stay in the conversation list.** (2026-12-23)
  - Why: feedback "Work status in the right sidebar does not work properly; the introduction and stage of each managed agent must always be current". Work status shows only the work of that conversation.
  - Revisit when: the user misses what was taken out of it (feedback questions with no conversation, crashes of conversations Central did not hand off)
  - Source: spec 127
- **The work list (formerly the work description) is kept in the conversation record, the agent writes it with `work_note`, and the app shows "n not reflected" from four freshness checks. The user sets the order.** (2026-12-24)
  - Why: the 12/3 decision "Per-conversation checklist" and the 12/23 feedback. In a conversation with several requests, what was done and how far was buried in the messages. Three options were dropped: the app calls a model to write the summary (it costs tokens and can differ from what the agent knows); the list lives in its own file (it would not travel with the conversation); the app wakes a conversation when a check finds something (it costs tokens). Two things are accepted: when the agent links a message it misunderstood, the row shows as up to date, and when the agent never calls `work_note`, the app appends no list.
  - Revisit when: many conversations stay "not reflected" for long, or the tokens for the tool call become a burden
  - Source: spec 127

- **Work status calls the work description the work list, shows the items in progress and the next item not started, and folds the rest.** (2026-12-25)
  - Why: user decision (12/25). Finished items still fold under "Finished requests n ›". The open state is not remembered (as with "n more not sorted ›").
  - Revisit when: the user wants to see more than one next item at all times
  - Source: 12/25 user decision

- **A line joins the dots of the work list, work not started is indented, and ↑ · ↓ on the row change the order. Managed conversations show up to three rows and fold the rest, with the box icon of their place in front.** (2026-12-26)
  - Why: the user tells work that runs side by side from what comes next without reading words. Many managed conversations made the list long. Ask is in the opened row, not on every row.
  - Revisit when: the user misses progress because a conversation is folded
  - Source: 12/26 user decision

- **In an opened work list row, "My words" folds to "Show n ›".** (2026-12-26)
  - Why: several short answers in a row push the done condition down. The user opens them only to compare them with the summary.
  - Revisit when: the user misses a misunderstood summary because the words are folded
  - Source: 12/26 user decision
