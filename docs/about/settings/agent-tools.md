---
id: agent-tools
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 에이전트 도구와 연결, en: Agent tools and connections }
goal:
  ko: 사용자는 앱 밖 에이전트가 이 앱의 도구를 쓰도록 「연결」 하나로 등록하거나 스위치로 접속을 막고, 터미널 세션의 상태를 앱에서 본다.
  en: The user registers this app's tools with an outside agent with one Connect or blocks that agent with a switch, and sees the state of terminal sessions in the app.
summary:
  ko: 이 앱을 부르는 에이전트 절은 에이전트마다 한 줄로 등록 여부와 마지막으로 부른 때를 보이고, 「연결」로 앱이 대신 등록하며, 스위치로 그 에이전트의 접속을 막습니다. 터미널 세션 절의 상태 알리기는 Claude Code · Codex의 사용자 설정에 앱의 훅 한 줄을 넣고 빼며, 최근 세션은 최근 12시간 것을 보입니다.
  en: The Agents that call this app section shows, one row per agent, whether it is registered and when it last called the app, Connect registers it for the user, and a switch blocks that agent. Status reports in the Terminal sessions section add or remove one hook line of the app in Claude Code's and Codex's user settings, and Recent sessions shows the last 12 hours.
code: [apps/web/src/AgentSettings.tsx, apps/web/src/AgentMcpTable.tsx, apps/web/src/AgentHooks.tsx, apps/server/src/mcpRegister.ts, apps/server/src/outsideAccess.ts, apps/server/src/routes/outsideChats.ts, apps/server/src/routes/agentMcp.ts, apps/server/src/agentHooks.ts, apps/server/src/routes/agentHooks.ts, apps/server/src/agentStatus.ts]
---
<!-- ko -->
- **이 앱을 부르는 에이전트** 절은 에이전트마다 한 줄입니다. 이 앱이 MCP 서버가 되어, 앱 밖 에이전트가 이 앱의 도구를 씁니다.
  - Claude 앱(데스크톱) · Claude Code · Codex · Antigravity · Grok의 줄이 있습니다. 그 에이전트 설정에 등록됐는지와 마지막으로 앱을 부른 때를 따로 보입니다(1/2 전에는 Claude 앱이 부른 때를 Claude Code와 가르지 못했음).
  - 목록에 없는 이름으로 접속하는 에이전트는 「그 밖의 에이전트」 한 줄이 맡습니다.
  - **스위치를 끄면 그 에이전트의 접속을 막습니다**(1/2). 이미 열려 있던 접속도 바로 막혀 이 앱의 도구를 하나도 쓰지 못하고, 에이전트는 사용자가 막았다는 답을 받습니다. 다시 켜면 바로 씁니다. 등록은 지우지 않습니다.
  - 처음에는 모두 받습니다. 스위치는 등록했거나 부른 적이 있는 줄에 보입니다. 앱 안 대화는 막히지 않습니다.
  - 어느 에이전트인지는 접속할 때 밝힌 이름으로 봅니다. Grok은 Claude Code의 등록도 읽어, 「연결」을 누르지 않아도 접속할 수 있습니다.
- **대화 읽기** 스위치를 켜면 접속을 받는 앱 밖 에이전트가 앱의 대화 목록과 대화를 읽습니다(1/2, 도구 `chat_list` · `chat_read`). 처음에는 꺼져 있습니다.
  - 모든 프로젝트와 중앙의 대화를 읽습니다. 글은 줄여서 주고, 키 · 토큰 · 이메일은 가립니다. 다른 에이전트의 검토는 수만, 토론은 물음만 줍니다.
  - 읽은 내용은 그 에이전트를 만든 회사로 갑니다. 켠 뒤에도 에이전트는 대화에 말하지 못합니다.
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
- 앱 밖 에이전트의 권한과 동작은 그 에이전트의 설정이 정합니다. 앱은 접속을 받을지만 정합니다.
- 이름을 속이는 프로그램이나, 이 컴퓨터에서 앱 열쇠를 직접 읽는 프로그램은 막지 못합니다.
### 중단 조건
- 사용자가 등록을 각 에이전트의 명령으로만 하는 편이 낫다고 판단할 때.
### 지킬 것
- 「연결」은 이 앱 하나만 더하고, 다른 서버 설정은 그대로 둡니다.
- 상태 알리기를 끄면 앱이 넣은 줄만 빼고, 원래 있던 notify는 되돌립니다.
- 등록한 입구는 앱의 주소가 바뀌어도 그때의 앱을 찾아갑니다.
- 접속을 막고 푸는 것과 대화 읽기를 켜고 끄는 것은 사용자가 설정 화면에서만 합니다. 에이전트의 도구로는 하지 못합니다.
- 막은 것을 적은 파일을 읽지 못하면 앱 밖 에이전트를 모두 막은 것으로 보고, 대화 읽기는 꺼진 것으로 봅니다.
- 대화의 키 · 토큰 · 이메일은 앱 밖 에이전트에게 보내기 전에 서버가 가립니다.
### 결정
- **등록 전이면 「연결」 하나로 앱이 대신 등록한다.** (2026-11-08)
- **터미널에 칠 명령은 줄에 적지 않고 「명령 복사」로 복사한다.** (2026-11-29)
- **상태 알리기를 Claude Code · Codex 둘 다에 거는 스위치 하나로 합친다.** (2026-12-01)
- **앱 밖 에이전트의 접속을 에이전트마다 스위치로 막고, Antigravity와 Grok을 목록에 더한다.** (2027-01-02)
  - 까닭: 등록한 앱 밖 에이전트가 앱 안의 일을 방해할 때, 앱에서 막을 방법이 없었다.
  - 다시 볼 때: 이름을 속이거나 앱 열쇠를 직접 읽는 프로그램까지 막아야 할 때.
  - 출처: 명세 195
- **앱 밖 에이전트의 대화 읽기는 따로 켜는 스위치로 두고, 처음에는 끈다.** (2027-01-02)
  - 까닭: 앱 밖 에이전트가 대화를 읽지 못해, 사용자가 답을 복사해 옮기거나 에이전트가 화면을 조작해야 했다. 읽은 내용은 그 에이전트의 회사로 간다.
  - 다시 볼 때: 에이전트마다나 프로젝트마다 다르게 열어야 할 때.
  - 출처: 명세 195

<!-- en -->
- The **Agents that call this app** section has one row per agent. This app acts as an MCP server, so agents outside the app use its tools.
  - There are rows for the Claude app (desktop), Claude Code, Codex, Antigravity and Grok. Each shows whether it is registered in that agent's settings and when it last called the app (before 1/2 the Claude app's calls could not be told from Claude Code's).
  - One row, Other agents, covers agents that connect under a name not on the list.
  - **Turning a switch off blocks that agent** (1/2). Connections already open are blocked at once: the agent can use none of this app's tools and is told that the user blocked it. Turning the switch on again works at once. The registration is not removed.
  - All agents are allowed at first. The switch shows on rows that are registered or have called. Conversations inside the app are never blocked.
  - The app tells agents apart by the name they give when they connect. Grok also reads Claude Code's registration, so it can connect without Connect.
- Turning on **Read conversations** lets outside agents that may connect read the app's conversation list and conversations (1/2, tools `chat_list` and `chat_read`). It is off at first.
  - They read the conversations of every project and of Central. Text is shortened, and keys, tokens and emails are hidden. A review by another agent shows only its counts and a debate only its question.
  - What an agent reads goes to the company behind it. Even when this is on, the agent cannot speak in a conversation.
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
- The permissions and behavior of agents outside the app are set by those agents' own settings. The app only decides whether they may connect.
- A program that gives a false name, or that reads the app key on this computer itself, is not blocked.
### Stop when
- The user decides it is better to register only with each agent's own command.
### Keep
- Connect adds only this app and leaves other server entries as they are.
- Turning off Status reports removes only the line the app added and restores an existing notify.
- The registered entry finds the running app even when the app's address changes.
- Only the user blocks and unblocks agents and turns Read conversations on or off, on the settings screen. Agent tools cannot.
- When the file that lists blocked agents cannot be read, every outside agent counts as blocked and Read conversations counts as off.
- The server hides keys, tokens and emails in a conversation before sending it to an outside agent.
### Decisions
- **Before registering, Connect registers the agent for the user.** (2026-11-08)
- **The command to type in a terminal is not written on the row; it is copied with Copy command.** (2026-11-29)
- **Status reports become one switch for both Claude Code and Codex.** (2026-12-01)
- **Each outside agent can be blocked with a switch, and Antigravity and Grok join the list.** (2027-01-02)
  - Why: when a registered outside agent got in the way of work in the app, the app had no way to block it.
  - Revisit when: programs that give a false name or read the app key themselves must be blocked too.
  - Source: spec 195
- **Reading conversations from outside is a separate switch, off at first.** (2027-01-02)
  - Why: outside agents could not read conversations, so the user copied answers over or the agent had to operate the screen. What is read goes to the company behind the agent.
  - Revisit when: access has to differ by agent or by project.
  - Source: spec 195
