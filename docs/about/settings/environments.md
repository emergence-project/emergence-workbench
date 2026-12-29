---
id: environments
card: feature
tier: core
status: active
definition: layout/settings
component: 설정
title: { ko: 환경, en: Environments }
goal:
  ko: 사용자는 격리된 대화가 묻지 않고 쓰는 폴더와 사이트, 대화가 쓰는 도구를 환경마다 보고 고친다.
  en: For each environment, the user sees and changes the folders and sites that isolated conversations use without asking, and the tools that conversations use.
summary:
  ko: 설정 › 에이전트 › 환경은 중앙 · 프로젝트와 라이브러리 · 앱 개발의 폴더, 네트워크, 도구를 정하는 쪽입니다. 환경을 누르면 앱이 정한 폴더와 내가 추가한 폴더가 보입니다. 폴더는 「읽기」나 「읽기와 수정」으로 추가하고, 추가할 수 없는 폴더는 이유를 보입니다. 네트워크는 「모든 사이트」나 「적은 사이트만」입니다. 도구는 터미널 출력 읽기와 MCP 서버를 켜고 끕니다. 에이전트는 필요한 폴더나 사이트를 카드로 청하고, 사용자가 답합니다.
  en: Settings › Agents › Environments sets the folders, the network and the tools of Central, Projects and library, and App development. Pressing an environment shows the folders set by the app and the folders you added. A folder is added as Read or as Read and edit, and a folder that cannot be added shows the reason. The network is All sites or Listed sites only. Tools turns reading the terminal and each MCP server on or off. An agent asks for a folder or site it needs with a card, and the user answers.
code: [apps/web/src/EnvFolders.tsx, apps/web/src/envNames.ts, apps/server/src/envFolderMerge.ts, apps/web/src/EnvNetwork.tsx, apps/web/src/EnvTools.tsx, apps/server/src/agentMcp.ts, apps/web/src/AgentEnvCard.tsx, apps/server/src/agentEnvAsk.ts, apps/server/src/envNet.ts, apps/server/src/envBlocked.ts, apps/server/src/mcpEnvAsk.ts, packages/core/src/contract/envAsk.ts, apps/server/src/routes/envFolders.ts, apps/server/src/envFolders.ts, apps/server/src/agentWallNotice.ts, packages/core/src/contract/envFolders.ts]
---
<!-- ko -->
- 환경은 셋입니다: 중앙, 프로젝트와 라이브러리, 앱 개발. 환경마다 떨어진 카드 하나입니다. 카드 위쪽은 그 환경의 색 바탕에 기호 · 이름 · 쓰는 대화이고, 아래 세 칸은 수정 · 읽기 · 네트워크입니다. 칸에는 추가한 폴더의 수와 쓰이지 않는 폴더의 수, 접속하는 사이트의 범위가 보입니다. 카드를 누르면 그 환경이 열립니다. 연 환경도 같은 색 이름표가 있는 틀 하나이고, 그 위에서 다른 환경으로 바로 옮깁니다. 주소는 `#/settings/agents/environments/<central · project · app>`입니다.
- **앱이 정한 폴더**는 접힌 한 줄입니다. 누르면 펴지고, 제거할 수 없습니다. 격리된 모든 대화가 등록한 프로젝트 · 라이브러리 · 앱 코드를 읽습니다. 실제 폴더는 대화마다 다릅니다. 도구 폴더(언어 · 꾸러미 · TeX)는 한 줄로만 보입니다.
- **내가 추가한 폴더**는 「추가」로 넣습니다. 다른 환경에 추가한 폴더는 메뉴에서 바로 고르고(「읽기」로 들어감), 새 폴더는 「폴더 고르기…」의 창에서 경로를 적거나 Finder에서 고릅니다.
  - 폴더 하나가 한 줄입니다. 쓰이지 않는 것, 읽기와 수정, 읽기의 차례이고 그 안에서 이름 차례입니다. 여덟 줄쯤에서 멈추고 안에서 스크롤합니다. 여덟을 넘으면 찾기 입력란이 생깁니다.
  - 상위 폴더가 같거나 더 넓은 접근으로 있으면 하위 폴더는 넣지 않고 「이미 포함됨: 상위 이름」을 알립니다. 상위 폴더를 추가하거나 접근을 넓히면 그 안의 폴더를 목록에서 합치고 몇 개인지 알립니다. 합쳐서 「읽기」 폴더를 수정할 수 있게 되면 이름을 보이고 먼저 확인받습니다. 상위가 「읽기」이고 하위가 「읽기와 수정」이면 둘 다 둡니다. 상위가 여럿이면 가장 가까운 것을 봅니다. 「읽기」를 골랐는데 그 상위가 「읽기와 수정」이면 「수정할 수 있음」도 알립니다. 상위의 「읽기와 수정」을 막던 「읽기」 폴더를 목록에서 제거할 때도 먼저 확인받습니다. 쓰이지 않는 폴더는 합치지 않습니다. 이미 있던 목록은 폴더를 추가하거나 바꿀 때만 정리합니다.
  - 접근은 「읽기」와 「읽기와 수정」입니다. 줄의 고르기로 바꿉니다. 중앙은 「읽기」만 됩니다.
  - 추가할 수 없는 폴더는 창에 이유가 보입니다. 무엇을 거절하는지는 [명령의 OS 격리](#/about/promises/command-sandbox)에 있습니다.
  - 추가한 뒤 없어지거나 쓸 수 없게 된 폴더는 「쓰이지 않음」과 이유가 줄에 보입니다. 안에 폴더가 너무 많아져 「읽기」로 낮춘 폴더도 이유가 보이고, 카드의 수를 셀 때 읽기 폴더로 셉니다.
  - 제거하면 목록에서만 빠지고 폴더는 그대로 있습니다.
- **네트워크**는 「모든 사이트」(처음 값)나 「적은 사이트만」입니다. 줄을 누르면 창이 열립니다.
  - 사이트 목록은 찾기와 추가가 한 입력란입니다. 쉼표 · 띄어쓰기 · 줄바꿈으로 여러 개를 붙여 넣을 수 있고, 주소를 붙이면 호스트만 남습니다. 여섯 줄쯤에서 스크롤합니다. 적어 두고 「추가」를 누르지 않은 사이트 이름은 목록의 어느 줄에도 걸리지 않을 때만 저장할 때 들어가고, 「저장」 옆에 그렇다고 보입니다. 찾던 글과 사이트 이름이 아닌 글은 들어가지 않습니다.
  - 「모든 사이트」면 전과 같습니다. 공개 사이트에는 묻지 않고 접속하고, 내부 네트워크는 한 번씩 묻습니다. 대화의 「웹 보기」를 끄면 사이트마다 묻습니다.
  - 「적은 사이트만」이면 목록에 없는 사이트는 묻지 않고 막고, 에이전트가 카드로 청합니다. `*.example.org`는 그 아래의 모든 이름입니다. 「패키지 관리자」를 켜면 언어와 TeX의 꾸러미를 받는 곳에도 접속합니다. 이 컴퓨터와 내부 네트워크는 목록에 넣지 못합니다.
  - 목록은 격리된 명령의 접속과 에이전트의 페이지 읽기에 듣습니다. 웹 검색과, 격리가 없는 대화의 셸 명령에는 듣지 않습니다.
  - 좁히면 쉬는 대화는 바로 닫고, 일하는 대화는 하던 차례와 뒤에서 도는 명령이 끝난 뒤 닫습니다.
- **도구**는 이 환경의 대화가 쓰는 도구입니다. 줄을 누르면 창이 열리고, 스위치를 누르면 바로 저장됩니다. 다음 지시부터 바뀝니다.
  - 앱 도구(노트 · 기록 · 작업)는 늘 켜져 있습니다.
  - 「터미널 출력 읽기」는 모든 환경에서 켜진 채로 시작합니다. 끄면 그 환경의 Claude · Codex · Antigravity 대화가 모두 [터미널](#/about/agents/terminal)의 출력을 읽지 못합니다. 전에 껐으면 모든 환경에서 꺼져 있습니다.
  - MCP 서버는 하나씩 켜고 끕니다. 중앙은 모두 꺼진 채로 시작합니다. Claude 대화에만 붙습니다. 서버를 더하고 제거하는 자리와 옛 값을 옮기는 규칙은 [대화가 쓰는 MCP 서버](#/about/reference/mcp-servers)에 있습니다.
  - 켠 서버가 위에 오고, 도구가 여덟을 넘으면 찾기 입력란이 생깁니다.
- **폴더 · 사이트 카드**: 에이전트가 폴더(읽기, 읽기와 수정)나 사이트를 이유와 함께 청하면 대화에 카드가 뜹니다. 에이전트는 기다리지 않고 다른 일을 이어 갑니다.
  - 「이 대화만」은 그 대화의 「늘 허락한 것」에 들어가고, 거기서 빼면 다음 차례부터 막힙니다. 「환경에 추가」는 이 쪽의 목록에 들어가고, 카드에 어느 환경인지 적혀 있습니다. 겹치는 폴더는 위와 같이 합치되, 수정할 수 있게 되는 「읽기」 폴더는 합치지 않고 둡니다. 「거절」하면 같은 것을 그 대화에서 다시 청하지 못합니다. 폴더는 그 안과 그것을 품은 폴더도 같습니다.
  - 답하면 대화가 다시 열리며 새 폴더와 사이트를 씁니다. 뒤에서 도는 명령이 있으면 끊지 않고 끝나기를 기다립니다. 그 뒤 앱이 「이제 열렸습니다」를 보내 대화를 다시 엽니다. 사용자가 멈추거나 보관한 대화는 열지 않습니다.
  - 답은 화면의 사용자만 합니다. 추가할 수 없는 폴더는 카드 없이 에이전트에게 이유를 돌려줍니다.
  - 에이전트는 넓은 개인 폴더를 청할 수 없습니다: 홈 바로 아래의 폴더(문서 · 데스크탑 · 다운로드 등), iCloud Drive와 다른 클라우드 폴더의 뿌리, 바깥 디스크의 뿌리. 더 안쪽 폴더를 청하라고 답합니다. 사용자는 이 쪽에서 직접 추가할 수 있습니다.
  - 카드는 폴더의 전체 경로를 줄이지 않고 보입니다. 다른 대화가 일을 이어받으면 답하지 않은 카드는 닫힙니다.
  - 사이트는 환경마다, 대화마다 200개까지입니다. 넘으면 카드나 창에 이유가 보입니다.
- **되풀이해 막힌 일**은 최근 30일에 두 번 이상 막힌 프로그램과 에이전트가 시도한 자리를 보입니다. 추천이 아닙니다. 폴더를 추가할지, 앱에 도구가 필요한지 볼 때 씁니다. 자리는 앱이 실제로 있다고 확인한 폴더나 사이트의 이름만 적고, 명령 글은 남기지 않습니다. 이 컴퓨터의 설정 폴더(`env-blocked.json`)에만 있습니다.
- 추가한 폴더는 열린 대화도 다음 지시부터 씁니다. 뒤에서 도는 명령이 있으면 그 명령이 끝난 뒤의 지시부터입니다. 제거하면 쉬는 대화는 바로 닫고, 일하는 대화는 하던 차례와 뒤에서 도는 명령이 끝난 뒤 닫습니다. 다음 차례부터 막힙니다.
- 격리가 걸리지 않는 환경은 이름표에 「격리 없음」이 보이고, 연 쪽에 폴더 목록이 쓰이지 않는다고 적습니다. 앱 개발은 [대화 기본 설정](#/about/settings/conversation-defaults)에서 격리를 켭니다.
- 지금은 맥에서 격리된 Claude · Codex 대화만 이 목록을 따릅니다. 대화마다 격리되었는지는 「이 대화」의 기본정보에 보입니다.
- 값은 이 컴퓨터의 설정 파일(`config.yaml`)에 있고 다른 컴퓨터와 맞추지 않습니다. 개인 저장소를 정해 두었으면 그 파일의 사본이 이 컴퓨터의 자리에 백업되므로, 폴더 경로도 비공개 개인 저장소에 올라갑니다. 연구 저장소에는 올라가지 않습니다.
### 목적
- 격리한 대화가 어느 폴더를 읽고 수정하는지 사용자가 알고 정할 수 있어야 합니다.
### 의도
- 앱이 정한 폴더와 사용자가 추가한 폴더를 한 목록에서 나눠 보이고, 셸과 파일 도구가 그 목록 하나를 씁니다.
### 종결 조건
- 사용자는 환경의 폴더를 실제 연구에 쓴다.
- 사용자가 폴더를 추가하면 그 환경의 대화가 다음 차례부터 묻지 않고 읽는다.
- 사용자가 추가할 수 없는 폴더를 고르면 이유를 본다.
### 범위 밖
- 프로젝트마다 다른 환경은 만들지 않습니다.
- 모델 · 노력 · 계정 · 권한은 환경에 두지 않습니다.
### 중단 조건
- 사용자가 폴더를 환경이 아니라 대화마다 정하는 편이 낫다고 판단할 때.
### 지킬 것
- 격리가 걸리지 않으면 그렇다고 보입니다. 쓰이지 않는 목록을 쓰이는 것처럼 보이지 않습니다.
- 에이전트의 도구로는 폴더와 사이트를 추가하지 못합니다. 카드로 청하기만 합니다.
- 에이전트는 환경의 도구를 켜거나 끄지 못합니다. 옛 값을 옮기거나 읽지 못할 때 도구가 늘어나지 않습니다.
### 결정
- **환경 셋의 폴더를 설정 › 에이전트 › 환경에서 정하고, 환경은 목록에서 하나씩 연다(사용자 「추천대로 승인」, 명세 138).** (2026-12-25)
  - 까닭: 폴더 목록이 길어질 수 있고 폰에서도 같은 모양이어야 한다. 환경 셋을 나란히 두는 안은 버렸다.
  - 다시 볼 때: 네트워크와 도구가 이 쪽에 들어온 뒤 한 쪽이 너무 길어지면.
  - 출처: `.agents/specs/138-environment-settings.md`.
- **환경 셋은 위아래로 떨어진 카드로 보이고, 환경마다 색을 넣는다(사용자 「위아래 카드 + 색」, 시안에서 고름).** (2026-12-25)
  - 까닭: 한 목록의 줄로 두니 밋밋하고, 개별 환경이라는 느낌이 오지 않았다.
  - 다시 볼 때: 환경이 셋보다 늘 때.
  - 출처: `.agents/specs/138-environment-settings.md`.
- **네트워크의 처음 값은 「모든 사이트」다(사용자 「묻지 않는다」, 명세 138 Q1).** (2026-12-25)
  - 까닭: 지금 자동 대화가 공개 사이트에 묻지 않고 접속한다. 격리는 어디로 가는지만 알고 무엇을 보내는지는 모른다.
  - 다시 볼 때: 보내면 안 되는 자료를 다루는 환경이 생기면.
  - 출처: `.agents/specs/138-environment-settings.md`.
- **환경마다 도구를 고르고, 중앙은 MCP 서버를 모두 끈 채로 시작한다(사용자가 그림을 보고 「추천대로 진행」, 명세 138).** (2026-12-26)
  - 까닭: 명세 138의 처음 값 표에서 중앙의 도구는 앱 도구와 터미널 읽기뿐이다. 필요하면 사용자가 켠다.
  - 다시 볼 때: 중앙에서 쓰는 MCP 서버를 매번 켜게 되면.
  - 출처: `.agents/specs/138-environment-settings.md`.
- **격리가 걸리고 환경의 폴더만 읽는 앱 고치기 대화(맥)는 올리기 · 합치기 낱말을 말하기만 하는 것이 분명한 줄을 거절하지 않는다.** (2026-12-26)
  - 까닭: 올리지 않는 명령까지 거절되어 에이전트가 명령을 다시 썼다. 낱말로 거절하지 않고 격리에 맡기는 안은 버렸다: 이 컴퓨터의 다른 폴더로 가는 푸시와 `git worktree`는 로그인 없이 되어 격리가 막는다는 근거가 없다. 중앙이 쓰는 닫힌 목록을 더 좁혀 쓰고, 커밋 글 한 꼴을 더했다. 동작은 [명령의 OS 격리](#/about/promises/command-sandbox)에 있다.
  - 다시 볼 때: 실행되는 명령이 말하기만 하는 줄로 읽혀 지나간 일이 생기면.
  - 출처: 앱 피드백 2026-12-26 14:05.

<!-- en -->
- There are three environments: Central, Projects and library, and App development. Each one is a separate card. The top of the card has the environment's color, its icon, its name and the conversations that use it; the three cells below are Edit, Read and Network. The cells show how many folders you added, how many are not used, and which sites are allowed. Pressing the card opens that environment. The open environment is one frame with the same colored label, and a switch above it moves straight to another environment. The address is `#/settings/agents/environments/<central · project · app>`.
- **Folders set by the app** are one folded row. Pressing it opens the list, and they cannot be removed. Every isolated conversation reads the registered projects, the library and the app code. The actual folder differs per conversation. Tool folders (languages, packages, TeX) are one row.
- **Folders added by you** go in with "Add". A folder already added to another environment can be picked from the menu (it goes in as Read), and "Choose a folder…" opens a dialog where you type a path or choose it in Finder.
  - Each folder is one row. The order is not used, Read and edit, then Read, by name inside each. The list stops at about eight rows and scrolls inside. With more than eight folders a find box appears.
  - If a parent folder is already listed with the same or wider access, the folder inside is not added and the page says "Already included in" and the parent's name. When you add a parent folder or widen its access, the folders inside it are merged and the page says how many. If merging would let a Read folder be edited, the page shows its name and asks first. If the parent is Read and the folder inside is Read and edit, both stay. With several parents, the nearest one counts. If you chose Read and that parent is Read and edit, the page also says "can be edited". Removing a Read folder that kept part of a Read and edit folder read-only asks first too. Folders that are not used are not merged. A list that already exists is tidied only when you add or change a folder.
  - Access is Read, or Read and edit. The selector in the row changes it. Central takes Read only.
  - A folder that cannot be added shows the reason in the dialog. What is refused is listed in [OS isolation for commands](#/about/promises/command-sandbox).
  - A folder that later disappears or becomes unusable shows "Not used" and the reason in its row. A folder lowered to Read because it now has too many folders inside also shows the reason, and the card counts it as a folder that is read.
  - Removing takes it off the list only; the folder itself is unchanged.
- **Network** is All sites (the first value) or Listed sites only. Pressing the row opens a dialog.
  - One box both finds and adds sites. You can paste several separated by commas, spaces or line breaks, and an address keeps only its host. The list scrolls after about six rows. A site name you typed without pressing Add is saved only if it matches no row, and a note beside Save says so. Text used to find a row, or that is not a site name, is not saved.
  - With All sites nothing changes: conversations connect to public sites without asking, and the local network asks each time. With Web off in a conversation, each site asks.
  - With Listed sites only, a site not on the list is blocked without asking, and the agent asks for it with a card. `*.example.org` means every name under it. "Package managers" also connects to the sites that serve language and TeX packages. This computer and the local network cannot be listed.
  - The list applies to connections of isolated commands and to the agent's page reading. It does not apply to web search or to shell commands of conversations without isolation.
  - When you narrow it, a resting conversation closes at once, and a working one closes after its current turn and its background commands end.
- **Tools** are the tools that conversations of this environment use. Pressing the row opens a dialog, and each switch saves at once. A change applies from the next message.
  - App tools (notes, records, tasks) are always on.
  - "Read the terminal" starts on in every environment. When it is off, no Claude, Codex or Antigravity conversation of that environment can read the output of the [terminal](#/about/agents/terminal). If you had turned it off before, it is off in every environment.
  - MCP servers are turned on or off one by one. Central starts with all of them off. They attach to Claude conversations only. Adding and removing servers, and how older values are read, are in [MCP servers conversations use](#/about/reference/mcp-servers).
  - Servers that are on come first, and with more than eight tools a find box appears.
- **Folder or site card**: when an agent asks for a folder (Read, or Read and edit) or a site with a reason, a card appears in the conversation. The agent does not wait and goes on with other work.
  - "This conversation only" goes into that conversation's always-allowed list; taking it out blocks it from the next turn. "Add to environment" goes into the list on this page, and the card says which environment. Overlapping folders are merged as above, except that a Read folder that would become editable stays as it is. After "Refuse", that conversation cannot ask for the same thing again; for a folder this includes folders inside it and folders that contain it.
  - After an answer the conversation reopens with the new folder or site. Background commands are not cut off: the app waits for them to end, then sends "Open now" to reopen the conversation. A conversation the user stopped or archived is not reopened.
  - Only the user answers, on the screen. A folder that cannot be added returns the reason to the agent without a card.
  - An agent cannot ask for a wide personal folder: a folder directly in your home (Documents, Desktop, Downloads and so on), the root of iCloud Drive or another cloud folder, or the root of an external disk. It is told to ask for a folder further inside. You can still add such a folder yourself on this page.
  - The card shows the full path of the folder. When another conversation takes over the work, unanswered cards are closed.
  - An environment and a conversation each take up to 200 sites. Past that, the card or the dialog says why.
- **Blocked repeatedly** shows programs and the places agents tried that were blocked two or more times in the last 30 days. These are not suggestions. Use it to decide whether to add a folder or whether the app needs a tool. A place is only a folder the app checked to exist, or the name of a site. The command text is not kept. It is only in this computer's settings folder (`env-blocked.json`).
- Open conversations use an added folder from the next message, or from the first message after their background commands end. When a folder is removed, a resting conversation closes at once, and a working one closes after its current turn and its background commands end. The folder is blocked from the next turn.
- An environment without isolation shows "Not isolated" on its label, and its page says the folder list is not used. For App development, isolation is turned on in [Conversation defaults](#/about/settings/conversation-defaults).
- For now only isolated Claude and Codex conversations on a Mac follow this list. Basic info in This conversation shows whether a conversation is isolated.
- The values are in this computer's settings file (`config.yaml`) and are not matched with other computers. If you set a personal repository, a copy of that file is backed up in this computer's place there, so the folder paths go to that private repository too. They are not pushed to a research repository.
### Purpose
- The user must be able to know and decide which folders an isolated conversation reads and edits.
### Intent
- Show the folders set by the app and the folders the user added in one list, and have the shell and the file tools use that one list.
### Done when
- The user actually uses the environment folders in their research.
- When the user adds a folder, conversations of that environment read it without asking from their next turn.
- When the user picks a folder that cannot be added, they see the reason.
### Out of scope
- There are no separate environments per project.
- Model, effort, account and permissions are not part of an environment.
### Stop when
- The user decides it is better to set folders per conversation instead of per environment.
### Keep
- When isolation is not active, say so. Never show an unused list as if it were in use.
- An agent's tools cannot add folders or sites. They only ask with a card.
- An agent cannot turn the tools of an environment on or off. Moving older values, or failing to read them, never adds a tool.
### Decisions
- **The folders of the three environments are set in Settings › Agents › Environments, and environments open one at a time from a list (user "approved as recommended", spec 138).** (2026-12-25)
  - Why: a folder list can grow long, and the phone needs the same shape. Showing the three environments side by side was dropped.
  - Revisit when: the page becomes too long after network and tools are added to it.
  - Source: `.agents/specs/138-environment-settings.md`.
- **The three environments are separate cards stacked vertically, each with its own color (user "stacked cards + color", chosen from a mockup).** (2026-12-25)
  - Why: as rows of one list they looked flat and did not feel like separate environments.
  - Revisit when: there are more than three environments.
  - Source: `.agents/specs/138-environment-settings.md`.
- **The first value of the network is All sites (user "do not ask", spec 138 Q1).** (2026-12-25)
  - Why: automatic conversations already connect to public sites without asking. Isolation knows where a command connects, not what it sends.
  - Revisit when: an environment handles material that must not be sent out.
  - Source: `.agents/specs/138-environment-settings.md`.
- **Each environment picks its tools, and Central starts with every MCP server off (user "go ahead as recommended" after seeing the mockup, spec 138).** (2026-12-26)
  - Why: in the table of first values in spec 138, Central has only the app tools and reading the terminal. The user turns on more when needed.
  - Revisit when: you keep turning on MCP servers for Central.
  - Source: `.agents/specs/138-environment-settings.md`.
- **An app-fixing conversation that is inside the isolation and reads only the environment's folders (Mac) does not refuse a line that clearly only mentions words for pushing or merging.** (2026-12-26)
  - Why: commands that push nothing were refused too, and agents wrote them again. Dropping the word check and leaving it to the isolation was rejected: a push to another folder on this computer and `git worktree` need no sign-in, so nothing shows that the isolation stops them. The closed list that the central conversation uses is narrowed further, and one form, a commit message, is added. How it behaves is in [OS isolation for commands](#/about/promises/command-sandbox).
  - Revisit when: a command that runs is read as a line that only mentions the words.
  - Source: app feedback 2026-12-26 14:05.
