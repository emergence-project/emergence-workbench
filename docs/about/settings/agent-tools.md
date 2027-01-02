---
id: agent-tools
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 에이전트 도구와 연결, en: Agent tools and connections }
goal:
  ko: 사용자는 앱 밖 에이전트가 이 앱의 도구를 쓰도록 「연결」 하나로 등록하고, 읽고 고칠 범위를 회사마다 정하고 한 일을 이력에서 보며, 터미널 세션의 상태를 앱에서 본다.
  en: The user registers this app's tools with an outside agent with one Connect, decides per company what it may read and change, sees what it did in a history, and sees the state of terminal sessions in the app.
summary:
  ko: 이 앱을 부르는 에이전트 절은 맨 위의 전체 스위치와 회사마다 한 줄로 접속 · 읽기 · 쓰기 권한, 등록 여부, 이력을 보이고, 「연결」로 앱이 대신 등록합니다. 터미널 세션 절의 상태 알리기는 Claude Code · Codex의 사용자 설정에 앱의 훅 한 줄을 넣고 빼며, 최근 세션은 최근 12시간 것을 보입니다.
  en: The Agents that call this app section has one switch for all outside agents and a row per company with what it may read and change, its registration and its history, and Connect registers an agent for the user. Status reports in the Terminal sessions section add or remove one hook line of the app in Claude Code's and Codex's user settings, and Recent sessions shows the last 12 hours.
code: [apps/web/src/AgentSettings.tsx, apps/web/src/OutsideAgents.tsx, apps/web/src/AgentMcpTable.tsx, apps/web/src/AgentHooks.tsx, apps/server/src/mcpRegister.ts, apps/server/src/outsideAccess.ts, apps/server/src/outsideGuard.ts, apps/server/src/outsideLog.ts, apps/server/src/routes/outsideChats.ts, apps/server/src/routes/agentMcp.ts, apps/server/src/agentHooks.ts, apps/server/src/routes/agentHooks.ts, apps/server/src/agentStatus.ts]
---
<!-- ko -->
- **이 앱을 부르는 에이전트** 절에서는 앱 밖 에이전트의 접속과 권한을 정합니다. 이 앱이 MCP 서버가 되어, 앱 밖 에이전트가 이 앱의 도구를 씁니다.
  - 맨 위의 **앱 밖 에이전트의 접속**을 끄면 모든 회사를 막습니다(1/2). 켜면 회사별 권한이 그대로 돌아옵니다.
  - 그 아래에 회사마다 한 줄이 있습니다: Anthropic(Claude 앱 · Claude Code), OpenAI(Codex), Google(Antigravity), xAI(Grok), 그 밖의 에이전트. 줄을 누르면 권한 · 연결 · 이력이 펼쳐집니다.
  - 회사의 스위치를 끄면 이미 열려 있던 접속도 바로 막히고, 에이전트는 사용자가 막았다는 답을 받습니다. 등록은 지우지 않습니다. 앱 안 대화는 막히지 않습니다.
  - 어느 에이전트인지는 접속할 때 밝힌 이름으로 봅니다. Grok은 Claude Code의 등록도 읽어, 「연결」을 누르지 않아도 접속할 수 있습니다.
- **회사별 권한**은 프로젝트 읽기, 라이브러리 읽기, 대화 읽기, 쓰기, 중앙에 말하기를 따로 켜고 끕니다(1/2).
  - 처음 값: 전에 접속한 회사는 프로젝트와 라이브러리의 읽기와 쓰기가 켜져 있고, 새 회사는 그 둘의 읽기만 켜져 있습니다. 대화 읽기는 모두 꺼져 있습니다.
  - 쓰기는 읽기를 켠 곳에만 됩니다. 앱의 사용법과 피드백 도구는 접속만으로 씁니다.
  - **읽는 범위**를 「고른 프로젝트」로 바꾸면 고른 프로젝트와 그 대화만 읽습니다. 중앙과 앱 고치기의 대화, 하루 메모, 여러 프로젝트를 한꺼번에 보는 표는 「모든 프로젝트」일 때만 읽습니다.
  - 대화를 켜면 도구 `chat_list` · `chat_read`로 읽습니다. 글은 줄여서 주고 키 · 토큰 · 이메일은 가립니다. 다른 에이전트의 검토는 수만 주고, 다른 대화에서 연 토론은 주지 않습니다.
  - **중앙에 말하기**를 켜면 도구 `central_say`로 중앙에 글을 전합니다. 대화 읽기를 켜고 「모든 프로젝트」일 때만 켤 수 있고, 처음에는 모두 꺼져 있습니다. 중앙이 아닌 대화에는 말하지 못합니다([중앙 대화](#/about/agents/central-conversation)).
- **이력**은 그 회사의 에이전트가 무엇을 읽고 고쳤는지, 무엇이 막혔는지, 사용자가 권한을 언제 바꿨는지를 최근 것부터 보입니다(1/2).
  - 때 · 에이전트 · 도구 · 프로젝트 · 대상만 적고, 글의 내용과 찾은 말은 적지 않습니다. 「수정과 막힘」을 누르면 읽은 것을 빼고 봅니다.
  - 이 컴퓨터의 설정 폴더에만 두고, 커지면 오래된 것부터 지웁니다.
- **연결**은 에이전트마다 그 설정에 등록됐는지와 마지막으로 앱을 부른 때를 보입니다.
  - 등록 전이면 「연결」 하나로 앱이 대신 등록합니다(11/8). Claude 앱은 설정 파일(`claude_desktop_config.json`)에 이 앱 하나를 더하고(다른 서버 설정은 그대로, Claude 앱을 껐다 켜면 도구가 보임), Claude Code · Codex · Antigravity(`agy`) · Grok은 그 명령의 `mcp add`를 부릅니다.
  - 터미널에 칠 한 줄은 「명령 복사」로 복사합니다(11/29 전에는 줄에 명령을 적어 두었음).
  - 그 에이전트가 이 컴퓨터에 없으면 먼저 까는 명령을 보입니다. Codex는 PATH에 없어도 이 앱이 받은 것이나 ChatGPT 앱 안에 든 것을 씁니다.
  - 설치 파일로 깐 앱은 켤 때마다 주소가 바뀌어도, 등록한 입구가 그때의 앱을 찾아갑니다.
  - 등록과 부름은 다릅니다. 등록하기 전에 열어 둔 세션은 다시 열어야 부른 때가 적힙니다. 막기를 모르는 옛 버전 때 열어 둔 세션도 다시 열어야 막힙니다.
- **터미널 세션** 절의 **상태 알리기**(스위치 하나, 12/1 전에는 Claude Code · Codex 따로)를 켜면, 이 컴퓨터에 깔린 Claude Code · Codex 둘 다의 사용자 설정에 앱의 훅 한 줄을 넣습니다. 끄면 그 줄만 뺍니다([상태 알리기](#/about/agents/terminal-session-status)).
  - Claude Code는 `~/.claude/settings.json`의 훅으로 지시를 받을 때 · 허락이나 입력을 기다릴 때 · 차례를 마칠 때 알립니다.
  - Codex는 `~/.codex/config.toml`의 notify 한 줄로 차례를 마칠 때 알립니다. 원래 notify가 있으면 그것도 그대로 부르고, 끄면 되돌립니다.
- 앱 MCP를 부르지 않는 세션도 **최근 세션**에 최근 12시간 것이 보이고, 세션을 닫으면 빠집니다.
### 목적
- 앱 밖 에이전트가 이 앱의 도구를 쓰려면 그 에이전트 설정에 등록해야 하고, 사용자가 명령을 직접 치기는 번거롭습니다.
### 의도
- 등록과 상태 알리기를 앱이 대신 하고, 사용자의 다른 설정은 건드리지 않습니다.
### 종결 조건
- 사용자는 에이전트 도구와 연결을 실제 연구에 쓴다.
- 사용자가 「연결」을 누르면 그 에이전트가 이 앱의 도구를 쓴다.
- 사용자는 터미널에서 도는 세션의 상태를 앱에서 본다.
### 범위 밖
- 앱 밖 에이전트의 권한과 동작은 그 에이전트의 설정이 정합니다. 앱은 이 앱에서 무엇을 읽고 고칠지만 정합니다.
- 이름을 속이는 프로그램이나, 이 컴퓨터에서 앱 열쇠를 직접 읽는 프로그램은 막지 못합니다.
### 중단 조건
- 사용자가 등록을 각 에이전트의 명령으로만 하는 편이 낫다고 판단할 때.
### 지킬 것
- 「연결」은 이 앱 하나만 더하고, 다른 서버 설정은 그대로 둡니다.
- 상태 알리기를 끄면 앱이 넣은 줄만 빼고, 원래 있던 notify는 되돌립니다.
- 등록한 입구는 앱의 주소가 바뀌어도 그때의 앱을 찾아갑니다.
- 접속과 권한을 바꾸고 이력을 보는 것은 사용자가 설정 화면에서만 합니다. 에이전트의 도구로는 하지 못합니다.
- 권한을 적은 파일을 읽지 못하면 앱 밖 에이전트를 모두 막은 것으로 봅니다.
- 앱 밖 에이전트의 요청은 서버가 주소마다 필요한 권한을 정해 거르고, 정하지 않은 주소는 거절합니다.
- 대화의 키 · 토큰 · 이메일은 앱 밖 에이전트에게 보내기 전에 서버가 가립니다.
### 결정
- **등록 전이면 「연결」 하나로 앱이 대신 등록한다.** (2026-11-08)
- **터미널에 칠 명령은 줄에 적지 않고 「명령 복사」로 복사한다.** (2026-11-29)
- **상태 알리기를 Claude Code · Codex 둘 다에 거는 스위치 하나로 합친다.** (2026-12-01)
- **앱 밖 에이전트의 권한은 전체 스위치 아래에 회사마다 두고, 한 일을 이력으로 남긴다. Antigravity와 Grok도 목록에 더한다.** (2027-01-02)
  - 까닭: 같은 날 아침에 만든 에이전트마다 막는 스위치를 대신한다. 읽은 내용이 가는 곳이 회사다. 접속을 받은 에이전트는 모든 것을 읽고 고칠 수 있었고, 범위를 좁힐 방법도 이력도 없었다.
  - 다시 볼 때: 한 회사의 에이전트마다 다르게 열어야 하거나, 이름을 속이는 프로그램까지 막아야 할 때.
  - 출처: 명세 195
- **앱 밖 에이전트의 대화 읽기는 따로 켜고, 처음에는 끈다.** (2027-01-02)
  - 까닭: 앱 밖 에이전트가 대화를 읽지 못해, 사용자가 답을 복사해 옮기거나 에이전트가 화면을 조작해야 했다. 대화에는 연구 밖의 말도 들어 있다.
  - 다시 볼 때: 켠 뒤에 대화마다 가려야 할 일이 생길 때.
  - 출처: 명세 195
- **앱 밖 에이전트는 중앙에만 말하고, 그 말로 대화를 열거나 전하려면 사용자가 카드로 허락한다.** (2027-01-02)
  - 까닭: 앱 밖 에이전트가 앱의 대화에 일을 이어 주려면 화면을 조작해야 했다. 그 글은 사용자의 말이 아니어서, 중앙이 그대로 일을 벌이면 사용자가 모르는 일이 열린다.
  - 다시 볼 때: 허락 카드가 너무 잦아 사용자가 읽지 않고 누르게 될 때.
  - 출처: 명세 195

<!-- en -->
- The **Agents that call this app** section decides which outside agents may connect and what they may do. This app acts as an MCP server, so agents outside the app use its tools.
  - Turning off **Connections from outside agents** at the top blocks every company (1/2). Turning it on brings each company's permissions back.
  - Below it is a row per company: Anthropic (Claude app, Claude Code), OpenAI (Codex), Google (Antigravity), xAI (Grok) and Other agents. Pressing a row opens its permissions, connection and history.
  - Turning a company off also blocks connections already open, and the agent is told that the user blocked it. The registration is not removed. Conversations inside the app are never blocked.
  - The app tells agents apart by the name they give when they connect. Grok also reads Claude Code's registration, so it can connect without Connect.
- **Permissions by company** are separate switches for reading projects, the library and conversations, for writing, and for speaking to Central (1/2).
  - At first a company that has connected before keeps reading and writing projects and the library, and a new company only reads them. Reading conversations is off for all.
  - Writing works only where reading is on. The app guide and the feedback tools need only a connection.
  - With **Which projects** set to Chosen projects, the company reads only those projects and their conversations. Central's and the app's own conversations, day memos and tables across projects need All projects.
  - Conversations are read with the tools `chat_list` and `chat_read`. Text is shortened, and keys, tokens and emails are hidden. A review by another agent shows only its counts, and a debate opened from another conversation is not given.
  - With **Speak to Central** on, the agent gives Central a message with the tool `central_say`. It needs reading conversations on for All projects, and is off at first for all. The agent cannot speak in any other conversation ([Central conversation](#/about/agents/central-conversation)).
- **History** shows, newest first, what the company's agents read and changed, what was refused, and when the user changed a permission (1/2).
  - It keeps the time, agent, tool, project and target, never the text or the search words. Changes and refusals leaves out plain reads.
  - It stays in this computer's settings folder, and the oldest entries go when it grows.
- **Connection** shows per agent whether it is registered in its settings and when it last called the app.
  - Before registering, Connect registers it for the user (11/8). For the Claude app it adds one entry for this app to its settings file (`claude_desktop_config.json`; other entries stay, and the tools appear after the user quits and reopens the Claude app). For Claude Code, Codex, Antigravity (`agy`) and Grok it runs that command's `mcp add`.
  - The line to type in a terminal is copied with Copy command (before 11/29 the row spelled the command out).
  - When that agent is not on this computer, the install command comes first. Codex is also used from this app's download or from inside the ChatGPT app when it is not on PATH.
  - In the app installed from the installer the address changes on every start, and the registered entry still finds the running app.
  - Registering and calling differ: sessions opened before registering must be reopened before a call is recorded. Sessions opened under an older version that did not know blocking must also be reopened before they can be blocked.
- Turning on **Status reports** in the **Terminal sessions** section (one switch; before 12/1 separate Claude Code and Codex switches) adds one hook line of this app to the user settings of both Claude Code and Codex installed on this computer. Turning it off removes only that line ([Status reports](#/about/agents/terminal-session-status)).
  - Claude Code reports through hooks in `~/.claude/settings.json` when it gets an instruction, waits for permission or input, and finishes a turn.
  - Codex reports through one notify line in `~/.codex/config.toml` when it finishes a turn. An existing notify is still called, and it is restored when the user turns this off.
- Sessions that never call the app MCP still show under **Recent sessions** for the last 12 hours, and leave the list when they close.
### Purpose
- For an agent outside the app to use this app's tools, it has to be registered in that agent's settings, and typing the commands by hand is a chore.
### Intent
- The app does the registering and the status reports for the user, without touching the user's other settings.
### Done when
- The user actually uses Agent tools and connections in their research.
- When the user presses Connect, that agent uses this app's tools.
- The user sees in the app the state of sessions running in a terminal.
### Out of scope
- The permissions and behavior of agents outside the app are set by those agents' own settings. The app only decides what they may read and change in this app.
- A program that gives a false name, or that reads the app key on this computer itself, is not blocked.
### Stop when
- The user decides it is better to register only with each agent's own command.
### Keep
- Connect adds only this app and leaves other server entries as they are.
- Turning off Status reports removes only the line the app added and restores an existing notify.
- The registered entry finds the running app even when the app's address changes.
- Only the user changes connections and permissions and sees the history, on the settings screen. Agent tools cannot.
- When the permissions file cannot be read, every outside agent counts as blocked.
- The server decides per address which permission an outside agent's request needs, and refuses an address that is not on the list.
- The server hides keys, tokens and emails in a conversation before sending it to an outside agent.
### Decisions
- **Before registering, Connect registers the agent for the user.** (2026-11-08)
- **The command to type in a terminal is not written on the row; it is copied with Copy command.** (2026-11-29)
- **Status reports become one switch for both Claude Code and Codex.** (2026-12-01)
- **Outside agents' permissions are set per company under one switch for all, and what they do is kept in a history. Antigravity and Grok join the list.** (2027-01-02)
  - Why: this replaces the per-agent switch made the same morning. What an agent reads goes to its company. An agent that could connect could read and change everything, with no way to narrow it and no history.
  - Revisit when: agents of one company need different access, or programs that give a false name must be blocked too.
  - Source: spec 195
- **Reading conversations from outside is a separate permission, off at first.** (2027-01-02)
  - Why: outside agents could not read conversations, so the user copied answers over or the agent had to operate the screen. Conversations also hold things other than research.
  - Revisit when: single conversations have to be hidden after it is on.
  - Source: spec 195
- **Outside agents speak only to Central, and the user allows by card what Central opens or sends because of it.** (2027-01-02)
  - Why: to hand work to a conversation in the app, an outside agent had to operate the screen. Its message is not the user's words, so if Central simply acted on it, work the user does not know about would open.
  - Revisit when: the cards come so often that the user presses Allow without reading.
  - Source: spec 195
