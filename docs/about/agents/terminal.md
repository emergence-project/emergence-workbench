---
id: terminal
card: feature
tier: core
status: active
definition: layout/agents
component: 터미널
title: { ko: 터미널, en: Terminal }
goal:
  ko: 사용자는 에이전트 대화 옆에서 그 프로젝트 폴더의 셸을 열어, 대화의 명령을 확인하고 돌리고 출력을 대화에 붙인다.
  en: The user opens a shell in the project folder next to the agent conversation, checks and runs the conversation's commands, and attaches output to the conversation.
summary:
  ko: 오른쪽 레일에서 이 컴퓨터의 셸을 엽니다. 보고 있는 프로젝트의 폴더에서 열리고, 대화 답의 셸 명령 블록은 「터미널에서 실행」으로 넣기만 해 사용자가 확인하고 Enter를 누릅니다. 고른 출력은 대화에 붙입니다.
  en: The user opens this computer's shell from the right rail. It opens in the folder of the project the user is looking at; "Run in terminal" on a shell block in an answer only puts the command in, and the user checks it and press Enter. Selected output can be attached to the conversation.
code:
  - apps/server/src/terminal.ts
  - apps/web/src/TerminalPane.tsx
  - apps/web/src/api/terminal.ts
  - apps/server/src/routes/terminal.ts
  - apps/server/src/terminalFar.ts
  - apps/server/src/terminalRun.ts
  - apps/server/src/mcpTerminal.ts
---
<!-- ko -->
- **터미널**은 이 컴퓨터의 셸입니다(11/19). 에이전트 화면(12/27)과 프로젝트 화면(2027-01-01)에서 [오른쪽 레일](#/about/common/panes)의 터미널 단추로 여닫습니다. 대화의 코드 블록 「터미널에서 실행」도 터미널을 엽니다. 셸은 대화가 아니라 프로젝트의 것이어서, 다른 대화를 열어도 같은 셸입니다. 그래서 대화의 머리줄과 도구에는 터미널이 없습니다. 레일에 단추가 없는 화면(홈 · 라이브러리 등)에서는 「터미널에서 실행」으로만 엽니다.
- **열리는 폴더**: 보고 있는 프로젝트의 저장소 폴더에서 열립니다. 중앙과 프로젝트 밖 화면은 앱 저장소(설정 › 앱 기본정보에 작업 폴더를 적어 둔 맥에서는 그 작업 폴더, 12/1. 그 폴더가 없어졌거나 git 저장소가 아니면 앱 저장소), 에이전트 화면은 연 대화의 프로젝트 폴더이고, 폴더를 못 찾으면(내려받은 앱의 중앙 등) 홈 폴더입니다.
- **머리줄**(12/13): 터미널 머리줄에 「이 컴퓨터 · 폴더 이름」을 적어, 이 셸이 어느 컴퓨터의 어느 폴더에서 도는지 보입니다. 에이전트 대화가 다른 컴퓨터(서버 맥)에서 돌게 맞춰 두었으면 「에이전트: 그 컴퓨터」도 함께 적어, 대화와 터미널이 다른 곳에서 돈다는 것을 알립니다.
- **셸은 화면을 떠나도 살아 있습니다**(12/27): 터미널을 가리거나, 다른 화면으로 가거나, 앱 화면을 새로 고쳐도 셸과 그 안의 명령은 계속 돕니다. 다시 열면 그 프로젝트에서 마지막에 본 셸에 지난 출력과 함께 이어집니다. 셸은 `exit`, 「이 터미널 끝내기」, 앱이 다시 켜질 때 끝납니다. 명령이 도는 셸이 있으면 앱은 저절로 다시 켜지지 않고 명령이 끝나기를 기다립니다. 사용자가 「업데이트」를 누르면 기다리지 않습니다. 12시간 동안 출력이 없는 명령과 다른 기기에 들어간 셸은 기다리지 않습니다.
- **열린 터미널**(12/27): 머리줄의 「이 컴퓨터 · 폴더 이름」을 누르면 이 컴퓨터에 열린 터미널이 모두 나옵니다(폴더, 도는 프로그램, 연 때). 골라서 이어 보고, 「새 터미널」로 하나 더 열고, 「이 터미널 끝내기」로 끝냅니다. 프로그램이 돌고 있으면 끝내기 전에 묻습니다. 여덟 개까지 엽니다.
- **다른 기기의 터미널**(12/27): 앱을 쓰는 다른 컴퓨터가 있으면 같은 목록의 「새 터미널을 열 기기」에서 켜져 있는 기기를 고릅니다. 이 컴퓨터의 터미널에서 ssh로 그 기기에 들어갑니다. 주소는 Tailscale이 아는 같은 계정의 기기에서 찾고, 없으면 기기 이름으로 짐작합니다. 그 맥의 「원격 로그인」이 켜져 있어야 하고, 로그인은 ssh가 터미널에서 묻습니다. 계정 이름은 그 기기의 앱이 알린 것을 쓰므로 두 맥의 계정 이름이 달라도 됩니다(2027-01-02). `~/.ssh/config`에 그 기기의 `User`를 정해 두었으면 그것을 씁니다. 그 맥이 비밀번호 로그인을 받지 않으면 이 컴퓨터의 ssh 공개 열쇠를 그 계정에 미리 넣어 두어야 합니다. 들어가지 못하면 까닭을 둘로 나누어 알립니다. 닿지 못했거나 끊겼으면 「원격 로그인」을, 로그인이 거절됐으면 계정 이름과 ssh 열쇠를 보라고 합니다. 머리줄에 「기기 이름 · ssh」가 보입니다. 에이전트는 이 출력도 그 기기의 이름과 함께 읽습니다(1/1).
- 사용자가 직접 치는 창이라 중앙 · 에이전트의 권한은 그대로입니다.
- **대화에 붙이기**: 출력을 고르고 「대화에 붙이기」를 누르면 그 프로젝트의 에이전트 입력란에 붙습니다.
- **에이전트가 읽기**(12/14): 앱 안 대화의 에이전트는 그 프로젝트 터미널의 최근 출력(500줄까지 담아 둔 것 가운데 고른 줄 수)을 묻지 않고 읽습니다(MCP `terminal_read`). 열쇠 · 토큰 · 이메일 꼴은 가려서 받고, 대화 과정에 「터미널 출력 n줄 읽음 · 가린 줄 m」이 남습니다. 중앙 대화도 중앙 화면에서 연 터미널을 같은 방식으로 읽습니다(12/25). 대화가 서버 맥에서 돌고 터미널은 다른 맥에서 열었어도 읽습니다(12/31). 서버는 에이전트가 읽을 때만 이어진 맥에 묻고, 그 맥이 출력을 가려서 보냅니다. 서버는 받은 출력을 따로 저장하지 않습니다. 여러 컴퓨터에 그 프로젝트의 터미널이 있으면 사용자가 마지막에 쓴 것을 읽고, 대화 과정에 그 컴퓨터의 이름을 남깁니다. 설정 › 에이전트 › 환경의 「도구」에서 환경마다 끕니다. 서버와 터미널을 연 맥 가운데 한쪽에서 끄면 그 맥의 출력을 읽지 않습니다.
- **명령이 끝나면 대화가 결과를 읽기**(1/1): 대화 답의 「터미널에서 실행」으로 넣은 명령이 끝나면, 그 대화가 결과(끝의 80줄까지)를 받고 바로 이어서 일합니다. 사용자는 Enter만 누릅니다. 터미널 머리줄에 「끝나면 보냄」, 보낸 뒤에는 「결과 보냄」이 보입니다. 대화에는 「명령이 끝나 터미널 출력 n줄 읽음」이 남고, 「결과」를 누르면 출력의 끝부분이 펼쳐집니다. 터미널이 다른 맥에 있으면 그 맥이 가린 출력을 서버로 보냅니다. 사용자가 직접 친 명령의 결과는 보내지 않습니다. Enter 전에 Ctrl-C나 Ctrl-U로 지워도 보내지 않습니다. 앱은 셸이 다시 입력을 기다리는지로 끝을 알아보므로, 명령이 성공했는지는 에이전트가 출력을 읽고 판단합니다. ssh로 들어간 터미널은 명령 전의 프롬프트가 다시 나오는지로 봅니다. 프롬프트가 바뀌면 보내지 못합니다. 끄는 곳은 위의 「에이전트가 읽기」와 같습니다.
- 폰 등 다른 기기에서 연 화면에는 터미널이 없고, 서버도 그 기기에서 오는 셸 요청을 막습니다.
- **터미널에서 실행**: 대화 답의 코드 블록에는 「복사」가 붙고, 셸 명령 블록(sh · bash · zsh · console · 언어 표시 없음)에는 「터미널에서 실행」도 붙습니다. 명령을 터미널에 넣기만 하므로, 확인하고 Enter를 눌러야 실행됩니다. 여러 줄은 셸이 붙여 넣기 모드를 켰을 때만 넣고, 아니면 복사만 합니다.
- **클라우드에 맡긴 대화의 명령**(12/28)도 같은 식으로 넣기만 합니다. 명령은 시작과 끝에 화면에 보이지 않는 표시를 찍습니다. 앱은 셸의 출력에서 두 표시 사이에 나온 클라우드 대화의 주소만 찾아 [그 대화](#/about/agents/agent-conversations)에 잇습니다. 사용자가 터미널에서 직접 연 클라우드 대화는 잇지 않습니다.
- 이미 열린 셸은 다른 대화 · 프로젝트로 옮겨도 그대로 두고 cd를 붙이지 않습니다(직접 옮긴 폴더를 바꾸지 않으려고). 셸이 연 폴더가 지금 대화의 것과 다르면 터미널 위에 그 폴더를 알리니, 확인하고 Enter를 누르거나 exit 뒤 「새 세션」으로 지금 폴더에서 새로 엽니다.
### 목적
- 에이전트가 낸 명령을 앱 밖 터미널로 옮기지 않고, 대화 옆에서 확인하고 돌립니다.
### 의도
- 터미널은 사용자가 직접 치는 창이라 앱은 명령을 넣기만 하고 실행은 사용자가 Enter로 합니다. 사용자가 옮긴 폴더는 앱이 바꾸지 않습니다.
### 종결 조건
- 사용자는 터미널을 실제 연구에 쓴다.
- 사용자는 대화 답의 셸 명령을 「터미널에서 실행」으로 넣고 확인한 뒤 돌린다.
- 사용자는 터미널 출력을 골라 대화에 붙인다.
### 범위 밖
- 폰 등 다른 기기에서 셸을 여는 것. 서버가 그 기기의 셸 요청을 막습니다.
### 중단 조건
- 사용자가 앱 밖의 터미널 앱만 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 「터미널에서 실행」은 명령을 넣기만 합니다. 실행은 사용자가 Enter로 합니다.
- 이미 열린 셸에 cd를 붙이지 않습니다.
- 화면이 없어졌다고 셸을 끄지 않습니다. 끝내는 것은 사용자가 합니다.
- 셸 요청은 이 컴퓨터에서 연 화면에서만 받습니다.
- 터미널은 중앙 · 에이전트의 권한을 바꾸지 않습니다.
- 에이전트는 터미널을 읽기만 하고 치지 않습니다. 읽은 출력은 가려서 주고, 읽은 기록을 대화에 남깁니다.
### 결정
- **오른쪽 사이드바에 이 컴퓨터의 터미널을 두고, 대화 코드 블록에 복사 · 터미널에서 실행을 붙인다.** (2026-11-19)
  - 출처: #453
- **터미널은 홈 대신 보고 있는 프로젝트 폴더, 중앙이면 앱 저장소에서 연다.** (2026-11-19)
  - 출처: #459
- **터미널은 오른쪽 레일 맨 아래의 단추로 연다. 대화의 머리줄과 도구에는 두지 않는다.** (2027-01-01)
  - 까닭: 셸은 프로젝트 폴더의 것이라 대화를 바꿔도 그대로다. 대화의 도구 안에 두면 그 대화만의 터미널로 읽힌다. 대화와는 「터미널에서 실행」 · 「대화에 붙이기」 · 에이전트의 읽기로 잇는다.
  - 다시 볼 때: 대화와 터미널을 나란히 보고 싶을 때, 또는 레일의 단추가 많아 고르기 어려울 때.
  - 출처: 2027-01-01 사용자 결정(시안 head-rail)
  - 바꾼 것: 2026-11-23 「상단바의 터미널 아이콘을 빼고, 터미널은 에이전트 대화 창 안에서 연다」(#658). 상단바에 두지 않는 것은 그대로입니다.
- **실사용 앱 폴더와 작업 폴더를 나눌 수 있고, 중앙의 터미널은 작업 폴더에서 연다.** (2026-12-01)
  - 출처: #887
- **셸은 화면을 떠나도 살려 두고, 머리줄의 목록에서 다시 찾는다. 다른 기기는 앱 서버가 셸 요청을 받게 여는 대신 이 컴퓨터에서 ssh로 들어간다.** (2026-12-27)
  - 까닭: 셸이 화면에 묶여 있어, 화면을 떠나면 돌리던 명령과 출력이 사라졌다. 앱 서버가 다른 기기의 셸 요청을 받으면 그 기기를 앱의 열쇠만으로 조종할 수 있게 된다.
  - 다시 볼 때: 앱이 다시 켜져도 셸을 이어야 할 때, 또는 ssh를 켤 수 없는 기기에서 터미널이 필요할 때.
  - 출처: 피드백 12/27 16:53
- **서버에서 도는 에이전트도 사용자가 다른 맥에서 연 터미널을 바로 읽는다.** (2026-12-31)
  - 까닭: 대화는 서버 맥에서 돌고 사용자는 맥북에서 터미널을 쓰므로, 출력을 골라 붙여야만 에이전트가 볼 수 있었다.
  - 다시 볼 때: 이어진 맥이 답하지 않아 읽지 못하는 일이 잦을 때.
  - 출처: 피드백 12/31 22:11
- **「터미널에서 실행」으로 넣은 명령이 끝나면 그 대화가 결과를 읽고 이어서 한다. ssh로 들어간 터미널도 기기 이름과 함께 읽는다.** (2027-01-01)
  - 까닭: 대화가 명령이 끝난 것을 몰라, 사용자가 출력을 붙이거나 「했어」라고 알려야 했다. 명령마다 대화가 한 차례 더 도는 값은 사용자가 알고 골랐다.
  - 다시 볼 때: 보낸 결과가 필요 없던 일이 잦을 때, 또는 ssh 프롬프트가 바뀌어 끝을 놓치는 일이 잦을 때.
  - 출처: 피드백 1/1 13:38

<!-- en -->
- The **terminal** is this computer's shell (11/19). On the agent screen (12/27) and on project screens (2027-01-01), the terminal button of the [right rail](#/about/common/panes) opens and closes it. "Run in terminal" on a code block in a conversation opens it too. The shell belongs to the project, not to a conversation, so another conversation shows the same shell. That is why the header and the tools of a conversation have no terminal. Screens without the button on the rail (Home, the library and so on) open it only with "Run in terminal".
- **Where it opens**: in the repository folder of the project the user is looking at. Central and pages outside projects use the app repository (on a Mac with a work folder set in Settings › About this app, that work folder, 12/1; if that folder is gone or not a git repository, the app repository), the agent page uses the open conversation's project folder, and when no folder is found (Central in the downloaded app, for example) the home folder.
- **Header** (12/13): the terminal header shows "this computer · folder name", so the user sees which computer and folder the shell runs in. When agent conversations are set to run on another computer (the server Mac), it also shows "Agents: that computer", so the user knows the conversation and the terminal run in different places.
- **The shell stays alive when the user leaves the screen** (12/27): hiding the terminal, moving to another screen or reloading the app page keeps the shell and its commands running. Opening the terminal again returns to the shell last viewed in that project, with its earlier output. A shell ends with `exit`, with "End this terminal", or when the app restarts. While a command is running in a shell, the app does not restart by itself and waits for it to finish. It does not wait when the user presses "Update", for a command with no output for 12 hours, or for a shell on another device.
- **Open terminals** (12/27): pressing "this computer · folder name" in the header lists every terminal open on this computer (folder, running program, when it was opened). Pick one to return to it, open another with "New terminal", or end the current one with "End this terminal". If a program is running, the app asks before ending it. Up to eight can be open.
- **A terminal on another device** (12/27): when other computers use the app, the same list has "Open a new terminal on", where the user picks a device that is on. The terminal on this computer enters that device over ssh. The address comes from Tailscale devices of the same account, or is guessed from the device name when none is found. Remote Login must be on on that Mac, and ssh asks for the login in the terminal. The account name is the one the app on that device reported, so the two Macs can have different account names (2027-01-02). A `User` set for that device in `~/.ssh/config` is used instead. When that Mac does not accept passwords, this computer's ssh public key must already be in that account. When the login does not work, the terminal tells two causes apart: for no connection or a lost one it points to Remote Login, and for a refused login to the account name and the ssh key. The header shows "device name · ssh". Agents read this output too, with the name of that device (1/1).
- The terminal is a window the user types in themselves, so Central's and the agents' permissions do not change.
- **Attach to chat**: select output and press "Attach to chat" to attach it to that project's agent input box.
- **Agents read it** (12/14): an agent in an in-app conversation reads the latest output of that project's terminal (a chosen number of lines from the last 500 kept) without asking (MCP `terminal_read`). Keys, tokens and emails come masked, and the conversation's process shows "Read n terminal lines · m masked". The central conversation reads the terminal opened on the central screen the same way (12/25). It also works when the conversation runs on the server Mac and the terminal is open on another Mac (12/31). The server asks the connected Macs only when an agent reads, and that Mac masks the output before sending it. The server does not store the output it receives separately. When several computers have a terminal for the project, the agent reads the one the user used last, and the conversation's process names that computer. Turn it off per environment under Tools in Settings › Agents › Environments. Turning it off on either the server or the Mac with the terminal stops that Mac's output from being read.
- **The conversation reads the result when a command ends** (1/1): when a command put in with "Run in terminal" from an answer ends, that conversation receives the result (up to the last 80 lines) and continues right away. The user only presses Enter. The terminal header shows "Sends when done", then "Result sent". The conversation keeps "the command ended, read n terminal lines", and "Result" opens the end of the output. When the terminal is on another Mac, that Mac masks the output and sends it to the server. Results of commands the user types themselves are not sent, nor of a command cleared with Ctrl-C or Ctrl-U before Enter. The app sees the end from the shell waiting for input again, so the agent judges from the output whether the command succeeded. For a terminal over ssh, the app looks for the prompt that was there before the command; when the prompt changes, the result is not sent. Turn it off in the same place as "Agents read it" above.
- Pages opened on a phone or another device have no terminal, and the server blocks shell requests from that device.
- **Run in terminal**: code blocks in answers get Copy, and shell blocks (sh, bash, zsh, console or no language) also get "Run in terminal". It only puts the command in the terminal; it runs only after the user checks it and presses Enter. Several lines are put in only when the shell has paste mode on; otherwise they are only copied.
- **The command of a conversation handed to a cloud** (12/28) is put in the same way and never run by the app. The command prints a mark that the screen does not show at its start and at its end. In the shell output, the app looks only for the address of a cloud conversation between the two marks and links it to [that conversation](#/about/agents/agent-conversations). It does not link a cloud conversation that the user opens in the terminal themselves.
- A shell that is already open stays as it is when the user moves to another conversation or project, with no cd added (so a folder the user moved to themselves is not changed). When the shell's folder differs from the current conversation's, the terminal says so above it; check and press Enter, or exit and open a new session in the current folder.
### Purpose
- Check and run the commands an agent gives next to the conversation, without moving to a terminal outside the app.
### Intent
- The terminal is a window the user types in, so the app only puts commands in and the user runs them with Enter. The app does not change a folder the user moved to.
### Done when
- The user actually uses the terminal in their research.
- The user puts a shell command from an answer in with "Run in terminal", check it and run it.
- The user selects terminal output and attach it to the conversation.
### Out of scope
- Opening a shell from a phone or another device. The server blocks shell requests from that device.
### Stop when
- The user decides it is better to use only the terminal app outside this app.
### Keep
- "Run in terminal" only puts the command in. The user runs it with Enter.
- No cd is added to a shell that is already open.
- A shell is not ended because its screen went away. The user ends it.
- Shell requests are accepted only from pages opened on this computer.
- The terminal does not change Central's or the agents' permissions.
- Agents only read the terminal and never type in it. Output they read comes masked, and the read is recorded in the conversation.
### Decisions
- **This computer's terminal sits in the right sidebar, and conversation code blocks get Copy and Run in terminal.** (2026-11-19)
  - Source: #453
- **The terminal opens in the project the user is looking at instead of home, and in the app repository for Central.** (2026-11-19)
  - Source: #459
- **The terminal opens with the last button of the right rail. The header and the tools of a conversation do not have it.** (2027-01-01)
  - Why: the shell belongs to the project folder and stays the same when the user changes conversations. Among the tools of a conversation it reads as the terminal of that conversation only. "Run in terminal", "Attach to chat" and the agent's reading connect it to the conversation.
  - Revisit when: the user wants to see the conversation and the terminal side by side, or the rail has too many buttons to choose from.
  - Source: user decision 2027-01-01 (mockup head-rail)
  - Replaces: the 2026-11-23 decision "The terminal icon leaves the top bar; the terminal opens inside the agent conversation window" (#658). It still has no button in the top bar.
- **The live app folder and the work folder can be separate, and Central's terminal opens in the work folder.** (2026-12-01)
  - Source: #887
- **The shell stays alive when the user leaves the screen and is found again in the header's list. Another device is entered over ssh from this computer, instead of opening the app server to shell requests.** (2026-12-27)
  - Why: the shell was tied to the screen, so leaving the screen lost the running command and its output. If the app server took shell requests from other devices, the app's key alone would be enough to control that computer.
  - Revisit when: shells must survive an app restart, or a terminal is needed on a device where ssh cannot be turned on.
  - Source: feedback 12/27 16:53
- **An agent that runs on the server also reads the terminal the user opened on another Mac right away.** (2026-12-31)
  - Why: conversations run on the server Mac while the user works in the terminal on a MacBook, so the agent saw output only when the user selected and attached it.
  - Revisit when: the connected Mac often does not answer, so the terminal cannot be read.
  - Source: feedback 12/31 22:11
- **When a command put in with "Run in terminal" ends, its conversation reads the result and continues. A terminal over ssh is read too, with the device name.** (2027-01-01)
  - Why: the conversation did not know that the command had ended, so the user had to attach the output or say "done". The user chose this knowing that each command costs one more turn.
  - Revisit when: results are often sent that were not needed, or a changed ssh prompt often hides the end.
  - Source: feedback 1/1 13:38
