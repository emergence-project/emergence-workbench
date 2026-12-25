---
id: app-docs
card: feature
tier: core
status: active
definition: layout/settings
component: 앱 문서
was: [next/direction, next/not-yet, next/long-term, next/waiting]
title: { ko: 앱 문서, en: App docs }
goal:
  ko: 사용자는 앱의 목표 · 명세 · 지침 · 기준 · 소개 · 작업 기록을 한 화면에서 찾아 읽고, 어떤 글이 자기 승인을 기다리는지 알고, 그 자리에서 고치고 승인하고 답한다.
  en: The user finds and reads the app's goals, specs, guides, standards, About and work notes on one screen, knows which of them wait for approval, and edits, approves and answers there.
summary:
  ko: 앱을 만드는 글을 레일의 「앱 문서」 한 화면에서 봅니다. 글은 GitHub의 main에서 받은 것이고, 아직 합치지 않은 명세 · 목표의 초안도 함께 보입니다. 사용자가 고치거나 승인하거나 답하면 앱이 PR로 올립니다. 관리자 앱이 아니면 앱 소개만 보입니다.
  en: Shows the documents the app is built from on one screen, App docs on the rail. The documents come from main on GitHub, together with drafts of specs and goals that are not merged yet. When the user edits, approves or answers, the app opens a pull request. An app that is not the admin app shows only the About.
code:
  - apps/web/src/appdocs/*.ts
  - apps/web/src/appdocs/*.tsx
  - apps/web/src/parts/PathMenu.tsx
  - apps/web/src/styles/app-docs.css
  - apps/server/src/appDocs.ts
  - apps/server/src/appDocsWrite.ts
  - apps/server/src/appDocsJob.ts
  - apps/server/src/appDocsApproval.ts
  - apps/server/src/appDocsCheck.ts
  - apps/server/src/appDocsMarks.ts
  - apps/server/src/appDocsDone.ts
  - packages/core/src/doc-check.ts
  - apps/server/src/routes/appDocs.ts
  - packages/core/src/contract/appDocs.ts
  - packages/core/src/spec-doc.mjs
  - packages/core/src/spec-progress.mjs
  - packages/core/src/doc-edit.ts
  - packages/core/src/dev-status.mjs
  - packages/core/src/contract/devStatus.ts
  - apps/server/src/devStatus.ts
  - apps/server/src/devWork.mjs
  - apps/server/src/entrust.ts
  - apps/server/src/entrustPick.ts
  - apps/server/src/entrustText.ts
  - apps/server/src/agentEntrust.ts
  - apps/server/src/routes/entrust.ts
  - packages/core/src/contract/entrust.ts
---
<!-- ko -->
- 앱 문서는 레일 아래의 「앱 문서」와 설정 › 앱 기본정보의 「앱 문서」 줄에서 엽니다. 폰에서는 설정으로 들어갑니다.
- **왼쪽 목록**은 문서 홈 · 개발 현황과 두 묶음입니다: 「잠긴 글」(목표 · 결정 기록 · 에이전트 지침)과 「에이전트가 고치는 글」(명세 · 기준 · 앱 소개 · 작업 기록). 글이 늘어도 줄은 늘지 않습니다. 머리줄의 단추로 「모든 파일」을 고르면 main의 파일 전체가 나무로 보입니다.
- **문서 홈**은 사용자의 차례를 「승인할 글」 · 「막힌 PR」 · 「정할 것」 · 「확인 항목」 · 「내가 할 일」로 나눠 모읍니다. 레일 · 왼쪽 목록 · 알림 종 · 폰의 「차례」는 같은 목록(`docTurns`)에서 셉니다.
  - 「정할 것」은 물음마다 한 줄이고, 누르면 배경과 선택지를 한 장으로 보입니다. 선택지를 고르거나 다르게 적으면 물음 아래에 답이 적히고, 그 일을 맡은 대화에 한 번 전해집니다. 맡은 대화가 없으면 새 대화를 엽니다. 앱 밖 에이전트가 맡았으면 새 대화를 열지 않습니다.
  - 「확인 항목」은 명세마다 한 줄이고 수는 항목을 셉니다.
  - 「내가 할 일」은 「했음」을 누르면 할 일 파일에서 빠집니다.
  - 저장하지 않고 나간 글은 「고치다 만 글」에 보이고, 차례의 수에는 넣지 않습니다.
  - 옆에는 최근 바뀐 글이, 위에는 찾기 칸이 있습니다. 찾기는 제목 · 파일 이름 · 본문을 봅니다.
  - 제목 아래 설명 줄에 글을 GitHub에서 받은 때를 적습니다. 왼쪽 목록에는 적지 않습니다.
- **개발 현황**은 에이전트가 앱 개발을 시작할 때 읽는 글입니다. 앱이 명세 · PR · 대화 · 할 일에서 모아 채웁니다. 손으로 고치지 않습니다.
- **맡긴 명세**(12/25, 명세 137)는 개발 현황의 맨 위에 있습니다. 승인한 명세의 머리에서 「끝까지 맡기기」를 누르면 여기에 들어가고, 차례를 바꾸거나 뺄 수 있습니다. 명세마다 남은 조각의 수, 다음 조각이나 맡기지 못하는 이유, 고위험 파일, 다른 명세와 겹치는 파일이 보입니다.
  - 시작하기 전에 이번에 열릴 조각이 모두 이름으로 보입니다. 끝나는 때도 여기서 고릅니다. 처음 값은 「모두 마치면 끝」입니다. 「시각까지」를 고르면 적은 시각이 지난 뒤에 새 조각을 열지 않고 하던 조각만 마칩니다. 그 전에 모두 마치면 먼저 끝납니다.
  - 「시작」을 누르면 앱이 한 번에 조각 하나를 새 대화에 맡기고, 합쳐지면 다음 조각을 엽니다. 다음은 위에서부터 보아 맡길 수 있는 첫 명세의 조각입니다. 다음 조각은 「진행」에서 합친 PR도 열린 PR도 없는 첫 조각입니다. 앞 명세가 막히면 같은 파일을 고치지 않는 다음 명세로 갑니다. 시작한 뒤에 더해지거나 이름이 바뀐 조각은 열지 않고, 다시 시작할 때 맡습니다. 에이전트는 고르거나 시작하지 못합니다.
  - 승인 전 명세, 답이 없는 「정할 것」이 걸린 조각, 하고 있는 일과 파일이 겹치는 조각은 열지 않습니다. GitHub를 읽지 못하거나, main의 검사가 실패했거나, 쓸 수 있는 구독 계정이 없으면 새 조각을 열지 않고 기다립니다. 기다리는 동안에는 5분에서 15분마다 다시 봅니다. 24시간 동안 새 조각을 열지 못하면 보고를 내고 끝납니다.
  - 합치기의 규칙은 그대로입니다. 고위험 파일을 고친 조각은 독립 검토까지 하고, 합치기는 사용자가 합니다. 검토는 기본 계정으로 돕니다. 그 계정이 쓴 만큼 돈을 낼 수 있거나 확인되지 않으면 검토하지 않고 그 이유와 함께 합치기를 남깁니다.
  - 한 명세의 조각이 모두 합쳐지면, 조각을 만들지 않은 다른 에이전트가 완료 조건을 하나씩 확인합니다. 앱 문서의 완료 확인을 그대로 씁니다. 못 미친 조건과 근거가 적히지 않은 조건은 고치는 조각 「조건 수정」 하나로 묶어 맡기고, 합치면 다시 확인받습니다. 고치기는 두 번까지입니다. 그래도 남으면 조건마다의 이유와 함께 보고에 남깁니다. 고치는 조각에도 다른 조각과 같은 한도와 합치기 규칙이 걸립니다. 앱은 완료 조건의 글을 고치지 않고, 완료도 대신 누르지 않습니다. 「사용자 확인」 조건은 내 차례에 남습니다.
  - 실제 기기, 실제 계정, 사람의 눈이 필요해 「확인 못 함」으로 답한 조건은 고치려고 대화를 열지 않습니다. 이유와 함께 내 차례의 「확인 항목」으로 보냅니다.
  - 확인이 실패하거나 2시간 안에 끝나지 않으면 그 조건들을 「확인 전」으로 남기고 이유를 적습니다. 같은 글을 다시 확인시키지 않습니다. 그 명세의 확인이 한도가 풀리기를 기다린 시간은 2시간에 세지 않습니다. 확인은 한 번에 하나라, 다른 명세의 확인을 기다린 시간은 셉니다. 확인하는 대화의 계정이 도는 사이 돈을 낼 수 있게 되면 그 차례를 멈추고 이유와 함께 남깁니다.
  - 새 커밋이나 검사 결과 없이 3번 이어 가거나, 한 조각이 4시간 넘게 일하거나, 사용자의 답이 필요한 카드에서 10분 멈추면 그 조각을 남깁니다. 한 조각에 앱이 20번 말했거나, 연 뒤 24시간이 지나도(한도와 사용자를 기다린 시간은 뺌) 남깁니다. 맡은 대화의 계정이 돈을 낼 수 있게 되면 도는 차례도 멈추고 남깁니다. 그 명세의 승인이 취소되거나 바뀌어도 남깁니다. 조각을 남기면 나머지를 이어서 합니다. 조각 둘이 잇달아 막히면 모두 멈춥니다. 직접 합치거나 답할 것만 남으면 끝내지 않고 멈춰 기다립니다. 이유는 이 칸에, 합칠 PR은 문서 홈의 「기다리는 PR」에 보입니다. 합치거나 답하면 15분 안에 다음 조각을 엽니다. 기다리는 동안에는 에이전트에게 말하지 않고, 그 시간은 24시간에 세지 않습니다. 막힌 조각만 남으면 끝납니다.
  - 사용자가 맡은 대화에서 말하면 앱은 10분 동안 그 대화에 말하지 않습니다.
  - 「모두 멈추기」는 조각 맡기기와 이번에 연 대화의 이어 가기를 함께 끕니다. 앱이 다시 켜져도 꺼진 채입니다.
  - 한 장으로 보고합니다. 첫 줄은 「모두 마침」이나 「n개를 남기고 끝남」과 그 이유입니다. 그 아래는 합친 조각과 되돌리는 법, 남긴 조각과 이유, 에이전트가 정한 것, 멈춘 때, 쓴 한도. 도는 중에는 지금까지의 것이 보입니다. 끝난 보고는 읽을 때까지 문서 홈의 내 차례에 보입니다.
  - 차례는 하는 중 · 사용자 차례 · 시작할 수 있는 일 · 기다리는 일 · 최근 합친 것입니다. 갈래마다 다섯 줄과 전체 수를 보이고, 나머지는 펼칩니다.
  - 화면의 줄과 에이전트가 받는 글(`pnpm agent:dev-status`, 앱 고치기 대화의 도구 `dev_status`)의 줄은 같습니다. 만드는 함수가 하나입니다(`buildDevStatus`). 맨 아래에서 그 글을 그대로 볼 수 있습니다.
  - 「PR 없는 일」은 이 컴퓨터의 작업 폴더와 GitHub에 올린 브랜치에서 저절로 찾습니다. 커밋하지 않은 파일도 셉니다. main에 이미 들어간 일은 브랜치 이름이 아니라 내용으로 가려 뺍니다. 사흘 고치지 않은 일은 「멈춘 일」에 모읍니다. 다른 컴퓨터의 일은 브랜치를 올렸을 때부터 보입니다.
  - 「겹치는 파일」은 하는 일끼리, 그리고 main과 합쳐 보아 정말 부딪히는 것입니다. 같은 파일을 고쳐도 합쳐지면 보이지 않습니다. 나중에 시작한 쪽이 맞춥니다. 받지 못한 커밋이나 아직 만들지 않은 명세처럼 합쳐 볼 수 없는 것은 고칠 파일이 같으면 그렇다고 적습니다.
  - main과 부딪히는데 맡은 대화가 없는 PR은 「멈춘 PR」에 까닭과 함께 보입니다.
  - `pnpm agent:dev-status <명세 번호>`는 그 명세의 「건드릴 영역」이 하는 일과 겹치는지 알립니다. 시작을 막지는 않습니다. 승인한 뒤 바뀐 칸과, 대화에서 승인받은 때 승인 줄에 적을 커밋과 해시도 알립니다.
  - 열린 PR을 받지 못하면 승인한 명세와 이어받을 명세를 시작할 수 있는 일로 보이지 않고 「모름」과 까닭을 적습니다. 누가 맡았는지 모르기 때문입니다.
  - 앱이 꺼져 있으면 에이전트가 받는 글에서 대화에 관한 줄만 빠지고, 맨 위에 그렇게 적힙니다.
- **할 일**은 개발 현황에서 엽니다. 명세가 없는 일만 `.agents/todo.md`에 손으로 적습니다. 앞의 일이나 답을 기다리는 할 일은 시작할 수 있는 일에 나오지 않습니다. 같은 번호의 명세가 생기면 그 할 일은 보이지 않습니다. 화면에서 할 일을 더하고, 에이전트에게 맡길 수 있습니다. 정한 갈래 밖에 적어 읽지 못한 줄은 개발 현황과 할 일 화면의 맨 위에 알립니다.
- **명세와 목표**는 글마다 상자 하나이고, 상태 · 영역으로 거르고 차례를 바꿉니다. 영역은 글마다 하나에서 셋이고, 하나라도 맞으면 나옵니다. 영역의 이름과 뜻은 `docs/about/index.yaml`에 적습니다.
  - 상태는 글에 적힌 승인과 완료 조건에서 셉니다. 근거와 확인이 적힌 조건만 끝난 것으로 셉니다. `pnpm agent:dev-status`와 같은 함수(`readSpecDoc`)를 씁니다.
  - 합치지 않은 초안은 열린 PR과 이 컴퓨터의 작업 폴더에서 찾습니다. 다른 계정이 연 PR은 제목만 보입니다.
- **글 한 장**은 「내가 읽을 것」과 「에이전트가 읽을 것」으로 나눠 접고 폅니다. 정보 패널은 상태 · 영역 · 상위 목표 · 맡은 에이전트와 파일 · 고친 때를 보입니다.
- **승인한 명세**는 제목 아래, 「내가 읽을 것」 위에 구현의 진행을 보입니다.
  - 「진행」은 단위(PR)마다 기다림 · 구현 중 · 내 답을 기다림 · 합침을 보이고, 제목 옆에 `1/6`처럼 합친 수를 적습니다. 수는 PR에서 세고 글에 적지 않습니다. 명세 목록과 문서 홈에는 보이지 않습니다.
  - 맡은 브랜치가 승인한 칸이나 이미 있던 물음 · 판단을 바꾸면, 합치기 전에도 「진행」 옆에 PR 번호와 바뀐 칸의 이름을 보입니다. 브랜치가 갈라진 때의 글을 읽지 못하면 「견주지 못함」으로 보입니다.
  - 합친 PR은 제목이 그 명세를 말하거나, 그 명세 파일을 고쳤거나, 명세의 단위 줄에 번호가 적혀 있을 때 셉니다. 커밋의 본문만으로는 세지 않고, 제목과 본문이 다른 명세를 말하면 제목을 따릅니다. 그 명세를 말하지 않고 다른 명세를 새로 더한 합친 PR도 세지 않습니다.
  - 열린 PR이나 합친 PR이 단위를 적지 않았거나 명세에 없는 단위를 적었으면 어느 단위인지 짐작하지 않고 그렇다고 알립니다.
  - 구현 중인 단위의 것이 아닌 물음에 답하지 않았으면 「내 답을 기다림」을 「진행」 제목 옆에 한 번만 보입니다.
  - 명세가 다른 글과 부딪히면 에이전트가 앱 문서를 근거로 정하고 그 명세의 「판단」 칸에 적습니다. 화면은 「에이전트가 정한 것」으로 부딪힌 것 · 판단 · 근거 글의 링크를 보입니다. 링크가 없으면 없다고 적습니다.
  - 「다르게 정하기」로 바꾸면 사용자의 말이 그 판단 아래에 적히고, 맡은 대화가 한 번 받습니다. 맡은 앱 안 대화가 없으면 알림은 가지 않습니다. 아직 합치지 않은 판단은 그 대화에서 말합니다. 화면에서 정한 기록이 없는 「바꿈」 줄은 사용자의 말로 보이지 않고 기록이 없다고 적습니다. 기록은 사용자가 화면에서 저장하거나 되돌린 때만 만듭니다. 사용자가 거둔 말을 에이전트가 똑같이 다시 적어도 사용자의 말로 보이지 않습니다. 에이전트가 낸 글이 「바꿈」 줄을 더하거나 옮기거나 지우면 승인되지 않습니다. 앱에서 정한 말이 나중에 글에서 빠지면 어느 판단인지 알립니다.
  - 에이전트가 정하지 못한 것은 「정할 것」으로 제목 바로 아래에 보입니다. 맡은 대화가 아직 합치지 않은 물음도 문서 홈과 개발 현황에 한 번 보입니다.
- **고치기**는 글 머리의 연필로 합니다. 글마다 길이 셋 가운데 하나이고, 정보의 「내가 고칠 때」에 보입니다.
  - 직접: 목표와 결정 기록입니다. 노트와 같은 편집기가 읽던 자리에서 열립니다.
  - 말로 먼저: 명세 · 기준 · 에이전트 지침과 만 자가 넘는 글입니다. 바꿀 것을 말로 적으면 에이전트가 파일을 바꾸지 않고 고친 글과 여파를 보이고, 사용자가 「승인」을 눌러야 들어갑니다. 직접 고칠 수도 있습니다.
  - 읽기만: 완료한 명세 · 앱 소개 · 작업 기록과 앱이 모아 만드는 글입니다. 연필이 없습니다.
  - 잠긴 글을 직접 고치면 저장하기 전에 「여파 물어보기」를 권합니다. 묻지 않고도 저장됩니다.
  - 폰에서는 원문을 고치지 않고 모두 말로 맡깁니다.
- **저장**하면 앱이 그 글만 바꾼 PR을 엽니다. 검사가 통과하면 저절로 합칩니다. 고위험 영역의 글은 저절로 합치지 않고 「합치기 전 브리핑」으로 사용자의 차례가 됩니다. 「잠금」 스위치로 잠그는 PR만 예외입니다.
  - 그새 main의 글이 바뀌었으면 PR을 열지 않습니다. 새 글 위에 내가 바꾼 곳을 얹어 보입니다.
  - 검사가 떨어지거나 다른 PR과 부딪히면 「막힌 PR」로 보이고, 에이전트에게 맡기거나 다시 시도하거나 버립니다. 합치기 전에는 어느 때나 「버리기」가 있고, 버리면 쓴 글을 돌려줍니다. 속성까지 고친 글은 편집기 대신 「변경사항」으로 보입니다. 앱은 이레까지 PR을 살피고, 그래도 끝나지 않으면 그만 보고 알립니다.
  - 그 글을 고치고 있는 대화가 있으면 PR을 따로 열지 않고 그 대화에 전합니다. 대화가 글에 넣지 않으면 쓴 글을 돌려줍니다.
  - 앞에 저장한 것이 바뀐 main에 맞지 않으면 새로 누른 것을 적지 않고, 앞의 글을 돌려줍니다. 얹지 못한 줄은 고치다 만 글에 남습니다.
  - 합친 뒤 7일 동안 「되돌리기」가 있습니다. 되돌리면 앞의 글과 같아집니다. 잠긴 글을 합치면 알림 종에 소식이 하나 옵니다.
  - GitHub에 닿지 못하면 이 컴퓨터에 두었다가 연결된 뒤 한 번만 보냅니다.
- **승인**은 「내가 읽을 것」의 네 칸이 모두 있는 글에서 단추로 합니다. 명세는 쓰지 않은 에이전트가 자세한 글과 견준 뒤에만 단추가 나옵니다. 앱은 건드리는 고위험 · 잠긴 파일을 그 자리에 적습니다.
  - 견줌이 실패하면 앱이 쉬었다가 두 번까지 다시 하고, 그 뒤에는 「다시 시도」로 합니다. 결과가 글에 들어가지 못했으면 다시 묻지 않고 적기만 다시 합니다. 견준 뒤 글이 바뀌었거나 견준 글을 알 수 없으면 다시 견줍니다.
  - 바뀌는 곳은 원문 그대로 보입니다. 링크의 주소 · 들여쓰기 · 빈 줄이 바뀐 것도 보입니다.
  - 승인한 뒤 다섯 칸(내가 읽을 것 · 목표 · 완료 조건 · 하지 않을 것 · 건드릴 영역)이 바뀌면 다시 「승인 기다림」이 되고 바뀐 곳을 보입니다. 사용자가 화면에서 고친 것은 승인으로 적습니다. 앱이 연 PR을 합친 기록이 있을 때만 그렇게 세고, 에이전트가 적은 `고침:` 줄은 세지 않습니다.
  - 이미 바뀐 칸이 있거나 저장한 글에 다른 사람의 고침이 섞이면, 저장은 들어가지만 승인이 아닙니다. 「승인」을 따로 누릅니다.
  - 대화에서 말로 한 승인은 2026-12-25부터 그 승인 줄이 main에 들어온 글과 견줍니다. 그 앞의 승인은 견주지 않습니다.
  - 맡은 대화에는 승인이 main에 들어간 뒤에 알립니다.
  - 「승인 취소」는 정보의 속성에 있습니다. 취소한 명세의 PR은 앱이 합치지 않습니다.
  - 앱 밖 에이전트가 낸 초안은 단추로 승인하지 않고 그 에이전트에게 말합니다.
- **완료의 확인**은 명세의 맨 위 「확인 항목」에서 합니다. 「사용자 확인」을 붙인 조건이 여기와 내 차례에 함께 나옵니다.
  - 줄마다 해 보는 방법과 그 화면을 여는 단추가 있습니다. 명세에는 조건 아래에 `해 보기: 무엇을 하면 어떻게 되는지 · 화면 #/주소`로 적습니다. 방법이 없으면 「초안 받기」로 에이전트가 적고 「초안」이라고 보입니다.
  - 「확인함」을 누르면 그 줄에 `[x]`와 날짜가 적힙니다. 「아님」에는 무엇이 다른지를 꼭 적습니다. 적은 말은 그 줄에 남고 맡은 대화에 전해집니다. 맡은 대화가 없으면 새 대화를 엽니다. 앱 밖 에이전트가 맡았으면 글에만 남습니다. 「다시 고르기」로 고르기 전으로 되돌립니다.
  - 앱에서 누른 확인만 셉니다. 앱이 연 PR의 커밋에 누른 기록이 있어야 하고, 누른 뒤 조건의 글이 바뀌면 다시 확인합니다. 에이전트가 글에 적은 `확인함:`은 세지 않고, 세지 않는다고 그 줄에 알립니다. 누른 확인의 PR이 막히면 풀릴 때까지 세지 않습니다. 확인 대화가 어긋남을 찾으면 앞서 누른 확인도 거둡니다.
  - 누른 기록은 앱만 적습니다. 다른 PR을 올리는 대화가 그 제목이나 기록 줄을 적으면 `app_submit`이 거절합니다. 막힌 PR을 맡은 대화가 제목이나 설명을 바꿔도, 앱이 합칠 때 그 일의 기록만 다시 붙입니다. 앱 밖에서 여는 PR은 막지 못합니다.
  - 나머지 조건은 만들지 않은 에이전트가 확인합니다. 모든 조건에 근거가 붙고 열린 PR이 없으면 앱이 확인만 하는 대화를 엽니다. 조건 · 근거 · PR이 같으면 한 번만 엽니다. 어긋난 조건은 `[x]`를 지우고 맡은 대화에 알립니다.
  - 실제 기기, 실제 계정, 사람의 눈이 있어야 확인할 수 있는 조건에는 그 에이전트가 「확인 못 함」과 이유를 답합니다. 이유가 없으면 받지 않습니다. 이 조건은 「사용자 확인」 조건과 같은 자리에 이유와 함께 나오고, 사용자가 「확인함」을 눌러야 채워집니다. 「아님」을 누르면 고친 뒤 다시 확인합니다.
  - 「확인 못 함」은 앱이 연 PR의 커밋에도 기록합니다. 에이전트가 글에 「맞음」을 적거나 조건의 글이나 번호를 바꿔도 사용자의 확인을 거칩니다. 그 조건을 글에서 지우면 확인 항목에 「글에서 없어짐」으로 남고, 없애도 되면 「확인함」을 누릅니다. 앱이 연 확인이 바로 그 글의 조건에 새로 맞음이나 어긋남을 답하면 기록을 지웁니다. 같은 번호에 다른 조건을 적어 확인받아도 앞의 기록은 남습니다. 명세 파일의 이름을 바꿔도 기록이 따라갑니다. 조건의 글을 바꿔 다른 명세로 옮기고 원래 명세를 지우면 따라가지 않습니다. 앱이 이 기록을 읽지 못한 동안에는 어떤 명세도 「완료」로 보지 않고, 확인하는 대화도 열지 않습니다.
  - 확인하는 대화나 승인 전에 견주는 대화의 계정이 돈을 낼 수 있거나 확인되지 않으면 앱이 스스로 열지 않고 이유를 알립니다. 추가 사용량을 모르면 10분까지 새로 읽습니다. 그래도 몰라 열지 않은 확인은, 나중에 읽게 되면 같은 글에 한 번만 더 봅니다. 열지 않은 견줌은 10분씩 쉬며 두 번까지 다시 봅니다. 사용자가 누르면 엽니다.
  - 확인하는 대화가 사용량 한도에 걸리면 실패로 세지 않고, 한도가 풀리면 이어 갑니다. 앱이 다시 켜져도 이어 갑니다. 진척 없이 3번 되풀이하면 이유와 함께 실패로 남깁니다.
  - 그 확인이 실패하면 다시 열지 않고 내 차례의 「막힌 PR」 갈래에 한 번 알립니다. 명세에서 「다시 확인」을 누릅니다.
  - 모든 조건이 확인을 지나고 열린 PR이 없으면 앱이 「완료」로 보입니다. 완료한 명세의 「다시 열기」에서 모자란 조건을 고르면 그 확인을 지우고 「진행 중」으로 돌아옵니다. `archive/`에 있는 글은 꺼냅니다.
  - 근거 줄의 PR 번호와 파일은 링크입니다.
- **에이전트 지침**은 환경 넷마다 에이전트가 실제로 받는 글과, 규칙 · 스킬 · 디자인 원칙 · 배포와 관리, 지침을 다루는 법을 보입니다([지침이 전달되는 길](#/about/agents/agent-guides)). 화면마다 주소가 하나입니다(`#/docs/guides/<환경 · 묶음 · locks>`).
  - 소개에 같은 글이 있던 규칙과 스킬(머리말 `source:`)은 지침 글 하나로만 보입니다. 그 소개 글의 결정은 지침 글의 끝에 잇고, 옛 소개 주소는 그 글로 엽니다. 이 글들은 승인해야 바뀌므로 「확인 전」으로 세지 않습니다.
- **맡은 에이전트**는 열린 PR 설명의 `명세:` 줄에서 읽습니다. 앱 안 대화는 이름으로 보이고 누르면 그 대화가 열립니다. 앱 밖 에이전트는 「앱 밖」으로 보입니다. 바뀐 파일이 없는 초안 PR도 「진행 중」으로 셉니다.
  - 맡은 이가 없는 승인한 명세에는 「에이전트에게 맡기기」가 있고, 사흘 멈춘 명세에만 「이어받기」가 있습니다. 누가 맡았는지 모르면(GitHub에 닿지 않을 때) 둘 다 보이지 않습니다.
  - 글 옆의 「에이전트 대화」는 맡은 대화를 엽니다. 맡은 대화가 없으면 이 글을 붙인 새 대화의 입력란을 엽니다. 앱 밖이 맡았으면 그렇다고 알리고 PR로 잇습니다. 폰에서는 글 머리의 「대화」가 같은 일을 합니다.
- **자물쇠**는 에이전트가 사용자의 승인을 받아야 고칠 수 있는 글입니다. 잠긴 글 목록(`.agents/rules/development.md`)에서 읽고, 목록을 읽지 못하면 모두 잠긴 것으로 보입니다.
- **「잠금」 스위치**는 글의 「정보」에 있고, 글 하나를 잠그거나 풉니다. 앱 소개의 글에도 있습니다.
  - 누르면 앱이 잠긴 글 목록에 그 글을 넣거나 빼는 PR을 엽니다. 목록은 한 줄만 바뀝니다. 목록에서 만드는 Claude Code 설정(`.claude/settings.json`)도 함께 맞춥니다.
  - 잠그는 PR은 검사가 통과하면 자동으로 합쳐집니다. 푸는 PR은 앱이 합치지 않습니다. 사용자가 GitHub에서 직접 합칩니다.
  - 합쳐질 때까지 스위치는 그대로이고 「바뀌는 중」이 보입니다. 막히면 이유와 「다시 시도」가 보입니다. 다시 시도하면 앞의 PR을 닫고 지금의 목록에서 새로 엽니다.
  - 앱의 코드에 고정된 글과 폴더째 잠긴 글은 누를 수 없고, 이유가 옆에 있습니다.
  - 화면의 사용자만 누를 수 있습니다. 에이전트의 요청은 서버가 거절합니다.
- GitHub에 닿지 않으면 마지막으로 받은 글을 보이고, 까닭과 받은 때와 「다시 시도」를 함께 보입니다.
### 목적
- 앱을 만드는 글이 폴더마다 흩어져 있어, 사용자는 무엇이 승인됐고 무엇이 자기를 기다리는지 파일을 열어야 알았습니다.
### 의도
- 사용자와 에이전트가 같은 글을 봅니다. 화면은 파일을 읽어 보일 뿐, 따로 적는 목록을 두지 않습니다.
### 종결 조건
- 사용자는 앱 문서를 실제로 쓴다.
- 에이전트는 일을 시작할 때 개발 현황을 읽고, 이미 하는 일을 새로 시작하지 않는다.
- 사용자는 문서 홈에서 승인을 기다리는 글을 찾아 연다.
- 사용자는 명세 하나를 열어 남은 완료 조건을 본다.
- 사용자는 이 화면에서 글 하나를 고치거나 승인해 main에 들어간 것을 본다.
### 범위 밖
- 연구 프로젝트의 글. 그 글은 프로젝트 화면에서 봅니다.
### 중단 조건
- 사용자가 GitHub이나 편집기에서 읽는 것이 낫다고 판단할 때.
### 지킬 것
- 글의 정본은 GitHub의 main입니다. 작업 폴더의 고치는 중인 글은 초안으로만 보입니다.
- 왼쪽 목록 · 영역 · 묶음은 `docs/about/index.yaml` 한 곳에서 읽습니다. 화면 코드에 이름을 적지 않습니다.
- 관리자 앱이 아니면 앱 소개만 보입니다.
- 다른 계정의 PR에서 온 글은 본문을 보이지 않고 세지 않습니다.
- 저장 · 승인 · 답 · 확인 · 다시 열기 · 되돌리기는 화면의 사용자만 합니다. 에이전트의 요청은 거절합니다.
- PR 하나는 고친 글만 바꿉니다. 고치지 않은 줄과 머리말은 그대로 둡니다.
- 저장소에 대화의 링크와 이 컴퓨터의 경로를 적지 않습니다.
### 결정
- **글마다 「잠금」 스위치를 둔다. 잠그는 PR은 앱이 자동으로 합치고, 푸는 PR은 사용자가 GitHub에서 합친다(명세 133).** (2026-12-25)
  - 까닭: 글 하나를 잠그거나 풀려면 목록 화면에서 경로를 적어야 했다. 잠그기는 보호를 늘리기만 해 자동으로 합쳐도 되고, 풀기는 화면을 흉내 낸 스크립트가 보호를 풀지 못하게 사용자가 직접 합친다.
  - 다시 볼 때: 잠그는 PR이 자주 막히거나, 누르지 않은 잠금이 합쳐질 때.
  - 출처: 명세 133, 사용자 결정
- **완료는 앱이 정한다. 사용자 확인은 앱에서 누른 것만 세고, 나머지 조건은 만들지 않은 에이전트가 확인한다(명세 133).** (2026-12-25)
  - 까닭: 만든 에이전트가 스스로 완료라고 적으면 빠진 것을 사용자가 뒤늦게 찾는다. 글에 적힌 확인은 누가 적었는지 알 수 없다.
  - 다시 볼 때: 확인하는 대화가 어긋남을 자주 놓치거나, 토큰이 지나치게 들 때.
  - 출처: 명세 133, 사용자 승인
- **사용자가 화면에서 고치고 승인하고 답한 것은 앱이 PR로 만들고, 검사를 통과하면 합친다. 고위험 영역의 글은 저절로 합치지 않는다(명세 133).** (2026-12-24)
  - 까닭: 글 하나를 고치거나 승인하려면 대화를 열어 말로 해야 했다. 파일을 바로 바꾸면 검사와 기록을 건너뛴다.
  - 다시 볼 때: 막힌 PR이 자주 생겨 사용자가 손봐야 할 때.
  - 출처: 명세 133, 사용자 승인
- **앱의 글을 레일의 「앱 문서」 한 화면에 모으고, 앱 소개를 그 안의 한 자리로 둔다(명세 133).** (2026-12-24)
  - 까닭: 목표 · 명세 · 지침 · 소개가 따로 있어 사용자가 앱이 어디로 가는지 한눈에 볼 수 없었다.
  - 다시 볼 때: 사용자가 이 화면 대신 파일을 바로 여는 일이 더 많을 때.
  - 출처: 명세 133, 사용자 승인
- **개발 현황은 앱이 채우고, 손으로 적는 것은 할 일 파일 하나로 둔다. 저장소의 `STATUS.md`와 소개의 「앞으로」를 없앤다(명세 133).** (2026-12-24)
  - 까닭: 손으로 적은 `STATUS.md`에는 끝난 일과 이미 풀린 물음이 남아 있었다. 명세와 PR에 있는 것을 다시 적으면 낡는다.
  - 다시 볼 때: 앱이 모은 것이 실제와 어긋나는 일이 되풀이될 때.
  - 출처: 명세 133, 사용자 승인

<!-- en -->
- App docs opens from App docs low on the rail and from the App docs row in Settings › About the app. On the phone it opens through Settings.
- **The left list** holds Docs home, Development status and two groups: Locked (Goals, Decisions, Agent guides) and Agents edit (Specs, Standards, About this app, Work notes). More documents do not add rows. The header button All files shows every file of main as a tree.
- **Docs home** gathers what waits for the user in five groups: To approve, Stuck pull requests, To decide, To check and My to-dos. The rail, the left list, the notice bell and Your turn on the phone count from the same list (`docTurns`).
  - To decide has one row per question. A click shows its background and options on one page. The user picks an option or writes another answer. The answer is written under the question and goes once to the conversation that holds the work. With none, a new conversation opens. When an agent outside the app holds the work, no new conversation opens.
  - To check has one row per spec, and the number counts the items.
  - Done on My to-dos removes the row from the to-do file.
  - A document left without saving shows under Unfinished edits and is not counted in the user's turn.
  - Recently changed documents are beside it, and the search box is above. The search looks at titles, file names and text.
  - The line under the title tells when the documents were received from GitHub. The left list does not show it.
- **Development status** is the text agents read before they start app work. The app gathers it from specs, pull requests, conversations and to-dos. Nobody edits it by hand.
- **Entrusted specs** (12/25, spec 137) sits at the top of Development status. "Entrust to the end" at the head of an approved spec adds it here, and the user can reorder or remove it. Each spec shows how many parts are left, the next part or why none can be taken, its high-risk files, and the files it shares with other entrusted specs.
  - Before the start, every part that will be opened is listed by name. The user also chooses when to end. The default is "End when all is done". With "Until a time", no new part is opened after the time the user enters, and the current one is finished. It ends earlier when everything is finished.
  - "Start" makes the app give one part at a time to a new conversation, and open the next part when it is merged. Next comes a part of the first spec from the top that can be taken. The next part is the first one under Progress with neither a merged nor an open pull request. When a spec gets stuck, the app goes to the next spec that does not change the same files. A part added or renamed after the start is not opened until the user starts again. Agents cannot choose or start.
  - The app does not open specs that are not approved, parts with an unanswered question under To decide, or parts whose files overlap with work in progress. When GitHub cannot be read, the checks on main failed, or no subscription account can be used, it waits and opens no new part. While it waits, it looks again every 5 to 15 minutes. When no new part could be opened for 24 hours, it ends with a report.
  - The rules for merging stay the same. A part that changes high-risk files goes through an independent review, and the user merges it. The review runs on the default account. When that account may be billed by usage, or this cannot be confirmed, the part is not reviewed: the merge is left to the user with the reason.
  - When all parts of a spec are merged, another agent that did not build them checks its conditions one by one. This is the same completion check that App docs already has. Conditions that fall short, or that have no evidence written, go into one fixing part named "Condition fix", and they are checked again after it is merged. There are at most two fixes. What is still short goes into the report with the reason for each condition. The fixing part has the same limits and merge rules as other parts. The app never changes the text of a condition and never presses Done for the user. Conditions marked for the user stay under Your turn.
  - A condition that the other agent answered with "Could not check", because it needs a real device, a real account or a person's eyes, does not open a fixing part. It goes to To check under Your turn, with the reason.
  - When the check fails or does not finish within 2 hours, those conditions are left as "Not checked yet" with the reason. The same text is not checked again. Time the spec's own check spends waiting for a usage limit to reset does not count toward the 2 hours. Checks run one at a time, and time spent waiting for the check of another spec does count. When the account of the checking conversation may be billed from some point on, that turn is stopped and the reason is reported.
  - A part is left when it continues 3 times without a new commit or check result, works for more than 4 hours, or stays 10 minutes at a card that needs the user. It is also left after the app has spoken to it 20 times, or 24 hours after it was opened, not counting time spent waiting for a limit or the user. When the account of its conversation may be billed, the running turn is stopped and the part is left. It is left too when the approval of its spec is withdrawn or the spec changes. After a part is left, the rest goes on. When two parts in a row get stuck, everything stops. When only the user's merge or answer is missing, it waits instead of ending. The reason shows here, and the pull request to merge shows under Pull requests waited for on Docs home. After the merge or the answer, the next part opens within 15 minutes. While it waits, it says nothing to agents, and the time does not count toward the 24 hours. When only stuck parts are left, it ends.
  - After the user speaks in the conversation of a part, the app does not speak there for 10 minutes.
  - "Stop everything" turns off both giving out parts and continuing the conversations opened in this run. It stays off when the app restarts.
  - There is one report. Its first line says "All finished" or "Ended with n left", with the reason. Below are merged parts and how to undo them, parts left and why, what agents decided, pauses, and usage. While work runs, it shows the results so far. The finished report stays under your turn on Docs home until it is read.
  - The order is in progress, the user's turn, ready to start, waiting and recently merged. Each group shows five rows and the total, and the rest unfolds.
  - The rows on the screen and in the text agents receive (`pnpm agent:dev-status`, and the tool `dev_status` in app repair conversations) are the same. One function makes them (`buildDevStatus`). The bottom of the screen shows that text as it is.
  - Work without a PR is found by itself in the work folders of this computer and the branches on GitHub. Files not yet committed count too. Work already in main is left out by its content, not by its branch name. Work unchanged for three days goes to Stalled work. Work on another computer shows once its branch is pushed.
  - Overlapping files are real conflicts, found by test-merging the pieces of work with each other and with main. Two edits of one file that merge do not show. The work that started later adapts. What cannot be test-merged, such as a commit not received or a spec not built yet, is listed as the same file.
  - A PR that conflicts with main and has no conversation shows under Stalled PRs with the reason.
  - `pnpm agent:dev-status <spec number>` tells whether the areas a spec will touch overlap with work in progress. It does not stop the start. It also tells which sections changed after the approval, and the commit and hash to write in the approval line when the approval was given in a conversation.
  - When open pull requests could not be received, approved specs and specs to take over are not listed as ready to start. The group says "not known" and why, because the app does not know who holds them.
  - When the app is off, only the lines about conversations are missing from the text agents receive, and the top of the text says so.
- **To-dos** opens from Development status. Only work without a spec is written by hand, in `.agents/todo.md`. A to-do that waits for other work or for an answer is not listed as ready to start. When a spec with the same number appears, the to-do no longer shows. The user adds a to-do on the screen and can give one to an agent. Lines outside the known sections could not be read, and the top of Development status and To-dos says so.
- **Specs and goals** have one box per document. The user filters them by status and area and changes the order. A document has one to three areas and shows when any of them matches. The names and meanings of the areas are written in `docs/about/index.yaml`.
  - The status is counted from the approval and the done conditions written in the document. Only a condition with evidence and a check counts as done. The same function (`readSpecDoc`) serves `pnpm agent:dev-status`.
  - Unmerged drafts come from open PRs and the work folders on this computer. A PR opened by another account shows its title only.
- **One document** splits into "For me to read" and "For agents to read", each of which folds. The info panel shows status, areas, goal, agent, file and last change.
- **An approved spec** shows how its work is going under the title, above "For me to read".
  - Progress shows each unit (pull request) as waiting, in progress, waiting for your answer or merged, with the merged count beside the heading, such as `1/6`. The count comes from pull requests and is not written in the document. The spec list and Docs home do not show it.
  - When the branch working on the spec changes an approved section, or a question or decision that was already there, the pull request number and the section names show beside Progress before it is merged. When the text the branch started from cannot be read, it shows as not compared.
  - A merged pull request counts when its title names the spec, it changed the spec file, or a unit line in the spec has its number. The commit body alone does not count, and when the title and the body name different specs the title decides. A merged pull request that adds another spec without naming this one does not count either.
  - When an open or merged pull request names no unit, or a unit that is not in the spec, the app does not guess and says so.
  - When a question that belongs to no unit in progress has no answer yet, Waiting for your answer shows once, beside the Progress heading.
  - When a spec conflicts with another document, an agent decides from the app documents and writes it in the 판단 section of that spec. The screen shows what conflicted, the decision and links to the documents it rests on under Decided by agents. A missing link is shown as missing.
  - Decide differently writes the user's words under that decision, and the conversation in charge gets them once. With no conversation in the app in charge, no one is told. A decision that is not merged yet is changed in its conversation. A 바꿈 line with no record from this screen is not shown as the user's words; the screen says there is no record. A record is made only when the user saves or undoes on the screen. Words the user took back are not shown as the user's when an agent writes them again. Text from an agent that adds, moves or removes a 바꿈 line cannot be approved. When words decided in the app later go missing from the document, the screen names the decision.
  - What agents could not decide shows as To decide right under the title. A question a conversation has not merged yet also shows once on Docs home and in Development status.
- **Editing** starts from the pencil in the document header. Each document has one of three ways, shown in the info panel.
  - Direct: goals and decisions. The same editor as notes opens where the user was reading.
  - Words first: specs, standards, agent guides and documents over ten thousand characters. The user writes what to change, and an agent shows the rewritten text and its impact without changing files. It goes in only when the user presses Approve. Direct editing is also possible.
  - Read only: finished specs, the About, work notes and texts the app gathers. They have no pencil.
  - When the user edits a locked document directly, the app suggests Ask about impact before saving. Saving without asking also works.
  - On the phone the raw text is not edited. Every change is given in words.
- **Saving** opens a pull request that changes only that document. It is merged by itself when the checks pass. A document in a high-risk area is not merged by itself. It becomes the user's turn as a briefing before merging. Only a pull request that locks with the Lock switch is an exception.
  - When the text on main changed meanwhile, no pull request opens. The user's changes are shown on top of the new text.
  - When a check fails or another pull request conflicts, it shows as a stuck pull request. The user gives it to an agent, tries again or discards it. Until it is merged, Discard is always there, and it gives the text back. A change that includes properties is shown as Changes instead of opening the editor. The app watches a pull request for up to seven days, then stops and says so.
  - When a conversation is already editing the document, the app opens no other pull request and passes the change to that conversation. If the conversation does not put it in, the user gets the text back.
  - When an earlier save no longer fits the changed main, the app does not write the new action and gives the earlier text back. Lines that could not be placed stay in the unfinished edit.
  - Undo is there for 7 days after merging and makes the text the same as before. Merging a locked document leaves one news item on the notice bell.
  - When GitHub cannot be reached, the change stays on this computer and is sent once after the connection returns.
- **Approving** is a button on a document that has all four parts of "For me to read". For a spec, the button appears only after an agent that did not write it has compared it with the detailed text. The app lists the high-risk and locked files it touches there.
  - When a comparison fails, the app waits and tries again up to twice. After that the user presses Try again. When the result did not get into the document, the app writes it again without asking again. A document that changed after the comparison, or whose compared text is unknown, is compared again.
  - Changes are shown as raw text, so a changed link address, indentation or empty line is visible.
  - When one of the five sections ("For me to read", goal, done conditions, exclusions, areas touched) changes after approval, the document waits for approval again and shows what changed. A change the user made on the screen is recorded as approved. It counts only when the merge of the pull request the app opened shows it. A `고침:` line written by an agent does not count.
  - When a section had already changed, or someone else's change is mixed into the saved text, the save goes in but is not an approval. The user presses Approve separately.
  - From 2026-12-25 an approval given in a conversation is compared with the text at the main commit that brought in the approval line. Earlier approvals are not compared.
  - The conversation in charge is told after the approval is on main.
  - Cancel approval is in the properties of the info panel. The app does not merge pull requests of a cancelled spec.
  - A draft from an agent outside the app is not approved by button. The user tells that agent.
- **Checking completion** is done under To check at the top of a spec. Conditions marked 「사용자 확인」 (user check) appear there and in the user's turn.
  - Each row shows how to try it and a button that opens that screen. In the spec it is a line under the condition: `해 보기: what to do and what should happen · 화면 #/address`. When it is missing, Get a draft makes an agent write one, marked Draft.
  - Checked writes `[x]` and the date on that line. Not right needs a line on what is different. The words stay on that line and go to the conversation that holds the work. With none, a new conversation opens. When an agent outside the app holds the work, they stay in the document only. Choose again takes the choice back.
  - Only checks pressed in the app count. The commit of the pull request the app opened must hold the record. When the condition's text changes later, it is checked again. A `확인함:` line written by an agent does not count, and the row says so. While the pull request of a check is blocked, the check does not count. When the checking conversation finds that a condition does not hold, an earlier check of the user is withdrawn too.
  - Only the app writes the record of a check. `app_submit` refuses another pull request whose title or body has that title or record. When a conversation that took a blocked pull request changes its title or body, the app puts back only the records of that job as it merges. The app cannot stop pull requests opened outside the app.
  - The other conditions are checked by an agent that did not build them. When every condition has evidence and no pull request is open, the app opens a conversation that only checks. It opens once for the same conditions, evidence and pull requests. A condition that does not hold loses its `[x]`, and the conversation in charge is told.
  - When a condition can be checked only with a real device, a real account or a person's eyes, that agent answers "Could not check" with the reason. An answer without a reason is not accepted. The condition then shows in the same place as the conditions marked for the user, with the reason, and only the user's Checked button fulfills it. After Not right, it is fixed and checked again.
  - The app also records "Could not check" in the commit of the pull request it opens. The condition still needs the user's check when an agent writes that it holds, or changes its text or number. When the condition is removed from the text, it stays under To check as gone, and the user presses Checked if it may go. The record is removed when a new check opened by the app answers that this same text of the condition holds or does not hold. When another condition takes the same number and holds, the earlier record stays. The record follows the document when its file is renamed. It does not follow a condition that is reworded and moved to another spec when the first spec is deleted. While the app cannot read these records, no spec counts as done and no checking conversation opens.
  - When the account of the checking conversation, or of the conversation that compares a spec before approval, may be billed, or this is not known, the app does not open the check by itself and says why. When the extra usage is not known, the app reads it again for up to 10 minutes. A check that was not opened because it was still not known gets one more try for the same text once it can be read. A comparison that was not opened is tried again up to two times, 10 minutes apart. Both open when the user presses the button.
  - When the checking conversation hits a usage limit, it does not count as failed. It continues when the limit resets, also after the app restarts. After 3 tries without progress it is left as failed, with the reason.
  - When that check fails, it is not opened again. It shows once in the user's turn, in the Blocked pull requests group. The user presses Check again in the spec.
  - When every condition has passed and no pull request is open, the app shows the spec as Done. Open again on a finished spec asks which conditions fall short, removes their checks and returns it to In progress. A document in `archive/` is taken out.
  - Pull request numbers and files on evidence lines are links.
- **Agent guides** shows the texts agents really receive in each of four environments, then the rules, skills, design principles, release and administration, and how the guides are handled ([How guidance reaches agents](#/about/agents/agent-guides)). Each screen has one address (`#/docs/guides/<environment, bundle or locks>`).
  - A rule or skill that the About also carried (front matter `source:`) shows once, as the guide. The decisions of that About section follow at the end of the guide, and its old About address opens the guide. These texts change only with approval, so they are not counted as not reviewed.
- **The agent in charge** is read from the `명세:` line in the description of an open PR. A conversation in the app shows by name, and a click opens it. An agent outside the app shows as "Outside the app". A draft PR with no changed files also counts as In progress.
  - An approved spec that nobody holds has "Give to an agent". Only a spec stalled for three days has "Take over". When the app does not know who holds it (GitHub cannot be reached), neither shows.
  - "Agent conversation" beside a document opens the conversation that holds it. With none, it opens the input of a new conversation with the document attached. When an agent outside the app holds it, the panel says so and links to the PR. On the phone, Chat in the document header does the same.
- **A lock** marks a document an agent may edit only with the user's approval. It is read from the locked list (`.agents/rules/development.md`). If the list cannot be read, everything shows as locked.
- **The Lock switch** is in the Info of a document and locks or unlocks that one document. Documents of About this app have it too.
  - Pressing it opens a pull request that adds the document to the locked list or removes it. One line of the list changes. The Claude Code settings made from the list (`.claude/settings.json`) are updated with it.
  - A pull request that locks is merged by itself when the checks pass. The app does not merge a pull request that unlocks. The user merges it on GitHub.
  - Until the merge the switch stays as it is and shows Changing. When it is blocked, the reason and Try again are shown. Try again closes the earlier pull request and opens a new one from the list as it is now.
  - Documents fixed in the code of the app and documents in a locked folder cannot be switched, and the reason is next to the switch.
  - Only the user can press it, on the screen. The server refuses requests from agents.
- When GitHub cannot be reached, the screen shows the documents received last, with the reason, the time they were received and Try again.
### Purpose
- The documents the app is built from were spread over folders, so the user had to open files to learn what was approved and what was waiting.
### Intent
- The user and the agents see the same documents. The screen reads the files and keeps no list of its own.
### Done when
- The user actually uses App docs.
- An agent reads the development status before it starts and does not start work already in progress.
- The user finds and opens a document waiting for approval from Docs home.
- The user opens a spec and sees which done conditions remain.
- The user edits or approves a document on this screen and sees it reach main.
### Out of scope
- Documents of research projects. Those are on the project screens.
### Stop when
- The user decides it is better to read them on GitHub or in an editor.
### Keep
- The source of truth is main on GitHub. Text being edited in a work folder shows only as a draft.
- The left list, areas and bundles are read from one place, `docs/about/index.yaml`. Screen code holds no names.
- An app that is not the admin app shows only the About.
- Text from another account's PR is not shown and not counted.
- Only the user on the screen saves, approves, answers, checks, opens again and undoes. Requests from agents are refused.
- One pull request changes only the edited document. Other lines and the front matter stay as they are.
- Conversation links and paths of this computer are not written to the repository.
### Decisions
- **Each document has a Lock switch. The app merges a pull request that locks by itself, and the user merges one that unlocks on GitHub (spec 133).** (2026-12-25)
  - Why: to lock or unlock one document, the user had to type its path on the list screen. Locking only adds protection, so it can merge by itself. The user merges an unlock so that a script that imitates the screen cannot remove protection.
  - Revisit when: pull requests that lock are often blocked, or a lock the user did not press is merged.
  - Source: spec 133, decided by the user
- **The app decides when a spec is done. Only user checks pressed in the app count, and an agent that did not build it checks the other conditions (spec 133).** (2026-12-25)
  - Why: when the agent that built it also writes that it is done, the user finds what is missing later. A check written in the text does not show who wrote it.
  - Revisit when: the checking conversation often misses problems, or costs too many tokens.
  - Source: spec 133, approved by the user
- **The app turns what the user edits, approves and answers on the screen into a pull request and merges it when the checks pass. Documents in high-risk areas are not merged by themselves (spec 133).** (2026-12-24)
  - Why: editing or approving one document meant opening a conversation. Changing the file directly would skip the checks and the record.
  - Revisit when: stuck pull requests come up often and the user has to fix them.
  - Source: spec 133, approved by the user
- **Gather the app's documents on one screen, App docs on the rail, with the About as one place in it (spec 133).** (2026-12-24)
  - Why: goals, specs, guides and the About were apart, so the user could not see at a glance where the app was going.
  - Revisit when: the user opens the files directly more often than this screen.
  - Source: spec 133, approved by the user
- **The app fills the development status, and one to-do file is the only thing written by hand. `STATUS.md` of the repository and Ahead in the About are removed (spec 133).** (2026-12-24)
  - Why: the hand-written `STATUS.md` still held finished work and settled questions. Writing again what specs and PRs already hold goes stale.
  - Revisit when: what the app gathers differs from the facts again and again.
  - Source: spec 133, approved by the user
