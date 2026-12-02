---
id: chat-accounts
title: { ko: 대화가 도는 계정, en: Which account a conversation runs on }
summary:
  ko: Claude · Codex 계정을 여럿 더해 두고, 대화가 어느 계정으로 돌지는 한 규칙으로 정합니다. 그 대화에서 직접 고른 계정, 없으면 대화 종류별 계정, 그것도 없으면 이 컴퓨터. 지금 도는 계정은 입력란의 모델 단추에 늘 보입니다.
  en: Add several Claude and Codex accounts; one rule decides which account a conversation runs on. The account picked in that conversation, else the account for its kind, else this computer. The account in use always shows on the model button of the input box.
code:
  - apps/server/src/claudeAccounts.ts
  - apps/server/src/routes/claudeAccounts.ts
  - apps/web/src/ClaudeAccountsSettings.tsx
  - apps/web/src/AgentAccountTable.tsx
  - apps/web/src/AgentAccountAdd.tsx
  - apps/web/src/AgentAccountRoles.tsx
  - apps/web/src/AgentKindTable.tsx
  - packages/core/src/agent-kinds.ts
  - apps/web/src/AgentPick.tsx
---
<!-- ko -->
- **계정 더하기**(11/16): 설정 › 에이전트 › 에이전트 계정과 기기관리의 **기기별 계정** 표(줄 하나 = 한 기기의 계정 하나, 12/1 시안 「에이전트 설정 탭 넷」) 맨 아래 「＋ 계정 추가」 창에서 종류(Claude 구독 · Claude 콘솔 · Codex)와 이름을 넣으면 브라우저가 열리고, 그 계정으로 한 번 로그인하면 앱이 계정마다 따로 된 폴더에 로그인을 담아 다시 묻지 않습니다(코드가 보이면 그 줄에 넣습니다). 「이 컴퓨터」 줄은 이 컴퓨터의 Claude Code(터미널의 claude)에 로그인한 계정이고, 깔리지 않았으면 깔 명령을, 로그인이 없으면 로그인 방법을 보입니다.
  - **Codex 계정**도 같은 모양입니다(11/20): 브라우저에서 ChatGPT로 로그인하고(코드 없음), 계정마다 따로 된 폴더를 쓰며 이 컴퓨터 Codex의 설정(config.toml)을 복사해 둡니다. 「이 컴퓨터」 줄에는 「다른 계정으로」도 있습니다.
- **한 규칙**(12/1): 대화가 도는 계정은 차례를 열 때마다 이 차례로 정합니다.
  - ① 그 대화에서 **직접 고른 계정**(「이 컴퓨터」를 고른 것도)
  - ② 없으면 **대화 종류별 계정**(설정 › 에이전트 › 대화 기본 설정의 표. 중앙 · 프로젝트 대화 · 하위 대화 · 피드백 처리 · 앱 고치기 · 기록마다 하나, 고르지 않은 종류는 **기본 계정**. 다만 고르지 않은 하위 대화는 맡은 일(앱 고치기 · 프로젝트 대화)의 계정, 기록은 프로젝트 대화의 계정을 먼저 따릅니다: 12/1 전에 하위 · 기록 대화가 쓰던 계정 그대로. 대화의 종류는 시작 권한 · 모델과 같은 한 판별 `convKindOf`로 정합니다)
  - ③ 그것도 없으면 **이 컴퓨터**. 처음 추가한 계정은 중앙과 피드백 처리에 쓰고, 기본 계정은 처음에는 이 컴퓨터입니다. 기본 계정은 그 밖의 Claude 일(제목 짓기 · 묻기 등)도 씁니다.
- **고르지 않은 열린 대화는 설정을 따라갑니다**(12/1): 대화 종류별 계정을 바꾸면, 계정을 직접 고르지 않은 열린 대화가 **다음 차례부터** 그 계정으로 돕니다(쉬는 대화는 표시가 바로 바뀝니다). 도는 차례의 계정은 중간에 바뀌지 않고, 뒤에서 명령이 도는 대화는 그 명령이 끝난 뒤의 차례부터입니다. 계정이 바뀌면 그 대화의 기록 파일을 새 계정 폴더로 옮겨 앞 내용을 잇습니다.
- **지금 도는 계정**: 계정이 둘 이상이면 입력란의 모델 단추에 「Opus · Pro」처럼 계정 이름이 늘 붙습니다(좁은 패널 · 폰에서는 모델 이름이 숨고 로고 옆에 계정 이름만 남습니다). 「이 대화」 기본정보의 계정 칸에도 있습니다.
- **이 대화만 바꾸기**: 모델 메뉴 아래 **계정**의 맨 위 줄 「설정을 따름」(그 아래 흐린 글 「중앙 · Pro」)은 대화 종류별 계정을 따르는 것이고, 그 아래 계정을 누르면 이 대화에서 직접 고른 것입니다. 체크가 어느 쪽인지 보입니다. 직접 고른 대화는 설정을 바꿔도 그대로이고, 「설정을 따름」을 누르면 다시 따라갑니다. 계정이 달라지는 선택은 일하는 중에는 막습니다. 새 대화 · 중앙 시작도 같습니다: 고르지 않으면 그 종류의 계정으로 보이고 그 설정을 따릅니다.
- **설정의 줄**: 대화 종류별 설정 표의 **직접 고름** 칸에, 그 종류인데 다른 계정이나 시작 권한을 직접 골라 도는 열린(보관하지 않은) 대화 수가 「1개 ›」로 붙고 누르면 그 대화들이 링크로 펼쳐집니다. 종류 줄의 계정 고르기 맨 위 「기본을 따름」(하위는 「맡은 일을 따름」, 기록은 「프로젝트를 따름」)은 고른 것을 풉니다. 계정 줄에는 「쓰임: 기본 · 중앙」처럼 어디에 쓰이는지만 보입니다.
- **중앙 새로 시작**: 새 중앙은 옛 중앙에서 직접 고른 계정만 잇고, 아니면 중앙의 계정을 따릅니다.
- **지운 계정**: 계정을 빼면 그 계정을 쓰던 대화 종류는 기본 계정으로, 그 계정을 직접 골랐던 대화는 규칙의 다음 단계(대화 종류별 계정 → 이 컴퓨터)로 내려갑니다. 지운 계정 폴더에 있던 기록은 잇지 못해 새로 시작합니다.
- **한도**: 계정 줄마다 **5시간 · 이번 주 한도**를 얼마 썼는지 막대와 %로, 이번 주 한도가 다시 차는 시각과 함께 보입니다. 80%를 넘으면 막대가 주의 색(노랑)입니다. 값은 그 계정으로 마지막에 돈 대화가 남긴 것(Claude는 대화 중 받은 한도 알림과 `/usage` 자료, Codex는 기록 파일)이라, 한 번도 돌지 않았거나 읽지 못하면 「한도: 아직 모름」입니다. 한도가 차도 다른 계정으로 저절로 넘어가지 않습니다.
- **서버를 쓰는 맥 · 기기별 계정**(12/1 사용자 결정 「설정은 계정으로 로그인된 기기별 계정을 모아서 보고 다 같이 관리하는 중앙 통제실」): 대화는 대화가 도는 컴퓨터의 계정으로 돕니다. 서버로 정한 컴퓨터가 따로 있는 맥에서는 기기별 계정 표 맨 위가 **서버의 Claude · Codex 계정 줄**(한도 포함, 기기 칸에 「서버」)이고, 대화 종류별 계정도 서버에 적힙니다. 서버 줄에서 더한 계정은 휴지통으로 뺄 수 있고 서버가 바로 뺍니다(12/2). 더하기 · 로그인과 기기 기본 로그인은 「그 기기에서」입니다(로그인 브라우저가 서버에서 열리므로). 그 아래 **이 맥 줄**은 새 대화에서 「이 맥」을 고른 대화에만 쓰이고 여기서 더하고 로그인합니다. 서버에 닿지 않으면 이 맥 목록과 그 까닭이 보입니다. 맨 아래 **다른 기기 줄**은 이 앱을 쓰는 다른 컴퓨터마다 그곳의 Claude · Codex 계정과 5시간 · 이번 주 한도이고(기기가 서버에 1분마다 보내는 알림에 실음, 서버가 없으면 개인 저장소의 마지막 값이라 한도는 「아직 모름」), 꺼진 기기는 흐리게 보입니다.
- **다른 기기 계정 빼기**(12/2, 결정 5 「지금은 다른 기기 계정 빼기까지, 목표는 이 화면에서 로그인까지」): 다른 기기 줄에서 앱으로 더한 계정은 휴지통으로 뺍니다. 확인 창에 언제 빠지는지와 무엇이 남는지(대화 · 기록, 그 기기의 기본 계정)를 적습니다. 서버가 걸어 두고(서버를 다시 켜도 남음), 그 기기가 다음에 서버에 알릴 때(켜져 있으면 1분 안, 꺼져 있으면 켜진 뒤) 답으로 받아 그 계정을 로그아웃하고 로그인 폴더를 지웁니다. 그동안 줄에는 「빼는 중」이 보이고, 뺀 뒤의 알림에 그 계정이 없으면 서버가 표시를 지웁니다(답이 닿지 않아 계정이 그대로면 다시 보냅니다). 기기 기본 로그인은 그 기기의 터미널에서 바꾸므로 「그 기기에서」이고, 서버로 정한 컴퓨터가 없으면 걸어 둘 곳이 없어 휴지통이 보이지 않습니다. 다른 기기에 로그인하기는 아직 없습니다.
- 입력란의 계정 메뉴도 대화가 도는 컴퓨터의 계정만 보입니다. 새 대화에서 그 컴퓨터에 없는 계정을 고르면 전에는 조용히 대화 종류의 계정으로 돌았고, 지금은 「고른 계정이 없습니다」로 거절합니다.
### 지킬 것
- 대화의 계정을 정하는 곳은 `accountOf` 하나입니다. 대화를 만들 때 종류의 계정을 복사해 굳히지 않습니다(12/1 전에는 그래서 설정을 바꿔도 열린 대화가 옛 계정으로 돌았고, 화면은 적용된 것처럼 보였습니다).
- 에이전트를 여는 때에만 계정을 정합니다. 도는 차례의 환경은 바꾸지 않습니다.
- 「이 컴퓨터」로 돌 때는 설정 폴더를 못 박지 않습니다(`CLAUDE_CONFIG_DIR`을 기본 폴더로 적으면 Claude Code가 로그인을 다른 곳에서 찾습니다).
- 앱은 비밀번호 · 토큰을 읽거나 저장하지 않습니다. 계정 목록 응답에는 이름 · 요금제 · 한도 · 수만 싣습니다.
- 대화 파일의 `account`는 지금 도는(기록 파일이 있는) 계정이고 `accountBy`가 직접 고름(`pick`) · 종류를 따름(`kind`)입니다. `accountBy`가 없는 옛 대화는 계정이 비었거나 그 종류의 계정과 같으면 따르는 것으로, 다르면 직접 고른 것으로 봅니다(다른 계정을 저절로 바꾸지 않습니다).
- 계정의 한도는 기기 알림에만 싣고 개인 저장소의 device.yaml에는 적지 않습니다(한도가 바뀔 때마다 커밋이 생기지 않게). 이 칸을 모르는 옛 버전은 계약 검사 앞에서 버립니다(`knownOnly`).
- 다른 기기 계정 빼기는 계정의 번호(id)로 가리키고, 번호는 그 기기가 알린 계정에만 있습니다(번호를 모르는 옛 버전의 기기에는 휴지통이 보이지 않습니다). 빼기는 사람이 설정 화면에서만 합니다. 에이전트(`x-rw-agent`)는 막고, 서버로 가는 길은 기기 열쇠로만 엽니다.
### 결정
- 2026-12-01 시안 「에이전트 설정 탭 넷」 2절: 대화 종류별 설정을 표 하나로(계정 · 시작 권한 · 모델 · 노력 · 격리 · 직접 고름), 하위 대화 · 기록 줄을 더하고 종류 판별을 하나로.
- 2026-12-02 다른 기기 계정 빼기: 로그아웃과 같은 길(서버에 걸어 두고 그 기기의 다음 알림 답으로, 빠진 것을 볼 때까지 다시 보냄). 로그인은 목표로 남김.
- 2026-11-16 Claude 계정 여럿: 계정마다 한 번 로그인, 대화 종류마다 계정, 처음 더한 계정은 중앙 · 피드백에.
- 2026-11-20 Codex 계정도 같은 방식, 새 대화에서도 계정을 고름.
- 2026-12-01 더하기와 고르기를 설정 › 에이전트 › 계정 한 쪽에. 같은 날 시안 「에이전트 설정 탭 넷」으로 더하기는 계정과 기기관리의 표 하나, 고르기는 대화 기본 설정으로 다시 나눔.
- 2026-12-01 피드백 「대화 종류별 계정이 이미 열린 대화에 적용되지 않고 화면은 적용된 것처럼 보임」: 한 규칙(직접 고른 계정 → 대화 종류별 계정 → 이 컴퓨터), 고르지 않은 열린 대화는 다음 차례부터 따라감, 지금 도는 계정을 입력란에 늘 보임, 설정 줄에 직접 고른 대화 수.
- 2026-12-01 피드백 「에이전트 관리 방침을 고치는 방식이 너무 많다」: 대화가 도는 컴퓨터의 값을 쓰고 화면도 그 값을 보임. 서버를 쓰는 맥은 서버의 계정 · 한도와 대화 종류별 계정, 이 맥의 계정, 다른 기기의 계정을 한 쪽에(시안 E8eUvtr1hE7hxxUf9vXzQz 4절).
<!-- en -->
- **Adding accounts** (11/16): in the **Accounts per device** table of Settings › Agents › Agent accounts and devices (one row = one account on one device, 12/1 mockup "four agent settings tabs"), the ＋ Add account dialog at the bottom takes a kind (Claude subscription · Claude Console · Codex) and a name and opens the browser; sign in once and the app keeps that sign-in in a folder of its own, so it does not ask again (if the browser shows a code, enter it on that row). The This computer row is the account signed in to Claude Code on this computer (claude in the terminal); if it is not installed it shows the install command, and if nobody is signed in it shows how to sign in.
  - **Codex accounts** work the same way (11/20): sign in with ChatGPT in the browser (no code); each account has its own folder and gets a copy of this computer's Codex settings (config.toml). The This computer row also has "Switch account".
- **One rule** (12/1): each time a turn opens, the account a conversation runs on is decided in this order.
  - ① the account **picked in that conversation** (picking This computer counts)
  - ② else the **account per conversation kind** (the table in Settings › Agents › Conversation defaults: one each for Central, Project conversations, Sub-conversations, Feedback, App fixes and Records; a kind you did not choose uses the **Default account**, except that a sub-conversation first follows the account of its task (app or project) and Records first follows Project conversations, the accounts they used before 12/1. The kind is decided by `convKindOf`, the same function as for starting permission and model)
  - ③ else **this computer**. The first account you add is used for Central and Feedback, and the default account starts as this computer. The default account also runs other Claude work (titles, questions).
- **Open conversations you did not pick for follow the setting** (12/1): when you change the account of a kind, open conversations without a picked account run on it **from their next turn** (an idle conversation shows the change at once). A running turn never changes account mid-turn, and a conversation with a command still running in the background follows from the turn after that command ends. When the account changes, the conversation's record file is copied into the new account's folder so it carries on.
- **The account in use**: with two or more accounts, the model button of the input box always carries the account name, like "Opus · Pro" (a narrow panel or a phone hides the model name and keeps the account name next to the logo). It is also in the Account field of This conversation's basics.
- **Changing one conversation**: under **Account** in the model menu, the top row "Follow settings" (with a muted "Central · Pro" under it) means the conversation follows the account of its kind, and the accounts below it are a pick for this conversation only. The check mark shows which one applies. A picked conversation stays put when the setting changes; "Follow settings" makes it follow again. A choice that changes the account is refused while the conversation is working. A new conversation and starting Central work the same way: unpicked, they show the account of that kind and follow it.
- **The settings rows**: the **Picked** column of the table counts open (not archived) conversations of that kind that run on a different account or starting permission picked in the conversation ("1 ›"); clicking it lists them as links. "Default" at the top of a kind row's account picker ("Its task" for Sub-conversations, "Project" for Records) clears the pick. Account rows only show where each is used, like "Used for: Default · Central".
- **Starting Central fresh**: the new Central keeps the old one's account only if it was picked there; otherwise it follows Central's account.
- **Removed accounts**: removing an account moves the kinds that used it to the default account, and conversations that had picked it drop to the next step of the rule (the kind's account, then this computer). Records in the removed account's folder cannot be carried over, so those start a new session.
- **Limits**: each account row shows how much of the **5-hour and weekly limits** is used as a bar and %, with when the weekly limit resets; above 80% the bar turns the caution color (yellow). The values are what the last conversation on that account left (Claude: limit notices received during a conversation and `/usage` data; Codex: its record files), so an account that never ran, or whose values cannot be read, shows "Limits: not known yet". A full limit never switches a conversation to another account by itself.
- **A Mac that uses a server · accounts per device** (12/1 user decision "Settings should be a control room that gathers every device's signed-in accounts and manages them together"): a conversation runs on the accounts of the computer it runs on. On a Mac that uses another computer as the server, the top of the Accounts per device table is the **server's Claude and Codex rows** (with limits, "Server" in the Device cell), and the account per conversation kind is saved on the server. Accounts added on the server can be removed from a server row with the trash button, and the server removes them right away (12/2). Adding, signing in and the device's default sign-in stay "On that device" (the sign-in browser opens on the server). Below them, **this Mac's rows** are used only by conversations where "This Mac" was picked, and are added and signed in here. When the server is unreachable, this Mac's list shows with the reason. At the bottom, **other devices' rows** list every other computer using this app with its Claude and Codex accounts and 5-hour and weekly limits (carried in the report each device sends the server every minute; without a server it is the personal repository's last copy, so limits are "not known yet"); devices that are off are dimmed.
- **Removing accounts on other devices** (12/2, decision 5 "for now, removing accounts on other devices; the goal is signing in from this page"): an account added in the app on another device has a trash button in its row. The confirmation says when it goes and what stays (conversations, records, that device's default account). The server queues it (it survives a server restart), and the device takes it in the reply to its next check-in (within a minute when on, after it is back on otherwise), signs that account out and deletes its sign-in folder. Until then the row says "Removing"; when a later check-in no longer has the account, the server clears the mark (if the reply did not arrive and the account is still there, it is sent again). A device's default sign-in is changed in that device's terminal, so it stays "On that device", and without a computer set as the server there is nowhere to queue it, so no trash button shows. Signing in on another device is not there yet.
- The account menu of the input box also lists only the accounts of the computer the conversation runs on. Picking, in a new conversation, an account that computer does not have used to fall back to the account of the kind silently; now it is refused with "The picked account is not on this Mac".
### Keep
- `accountOf` is the one place that decides a conversation's account. The kind's account is not copied into a conversation when it is made (before 12/1 it was, so open conversations kept the old account after the setting changed while the screen looked as if it applied).
- The account is decided only when the agent opens. The environment of a running turn is never changed.
- Running on This computer never pins the settings folder (writing the default folder into `CLAUDE_CONFIG_DIR` makes Claude Code look for the sign-in elsewhere).
- The app never reads or stores passwords or tokens. The account list reply carries only names, plans, limits and counts.
- In a conversation file `account` is the account it runs on (where its record file is) and `accountBy` says picked (`pick`) or following the kind (`kind`). An older conversation without `accountBy` follows the kind if its account is empty or equals the kind's account, and counts as picked otherwise (a different account is never changed silently).
- Account limits travel only in device reports, never in the personal repository's device.yaml (so a limit change does not make a commit). Older versions that do not know the field drop it before the contract check (`knownOnly`).
- Removing an account on another device points at the account's id, which only accounts reported by that device carry (devices on older versions show no trash button). Only a person removes it, in Settings: agents (`x-rw-agent`) are refused, and the path to the server opens only with the device key.
### Decisions
- 2026-12-01 Mockup "four agent settings tabs" section 2: settings per conversation kind as one table (account, starting permission, model, effort, isolation, picked), with Sub-conversations and Records rows and one kind function.
- 2026-12-02 Removing accounts on other devices: the same path as sign-out (queued on the server, delivered in that device's next check-in reply, resent until the account is gone). Signing in there remains the goal.
- 2026-11-16 Several Claude accounts: one sign-in per account, an account per conversation kind, the first added account for Central and Feedback.
- 2026-11-20 Codex accounts the same way, and picking an account in a new conversation too.
- 2026-12-01 Adding and choosing on one page, Settings › Agents › Accounts. The same day the mockup "four agent settings tabs" split them again: adding is one table in Agent accounts and devices, choosing is in Conversation defaults.
- 2026-12-01 Feedback "the per-kind account did not apply to conversations already open, while the screen looked as if it did": one rule (picked account → account per kind → this computer), open conversations without a pick follow from the next turn, the account in use always shows in the input box, and the settings row counts conversations on a picked account.
- 2026-12-01 Feedback "too many ways to change how agents are managed": use the values of the computer the conversation runs on, and show those. A Mac that uses a server shows the server's accounts, limits and per-kind accounts, this Mac's accounts, and other devices' accounts on one page (mockup E8eUvtr1hE7hxxUf9vXzQz section 4).
