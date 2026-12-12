---
id: agent-tools
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 에이전트 도구와 연결, en: Agent tools and connections }
goal:
  ko: 사용자는 Claude 앱 · Claude Code · Codex가 이 앱의 도구를 쓰도록 「연결」 하나로 등록하고, 터미널 세션의 상태를 앱에서 본다.
  en: The user registers this app's tools with the Claude app, Claude Code and Codex with one Connect, and sees the state of terminal sessions in the app.
summary:
  ko: 이 앱을 부르는 에이전트 절은 에이전트마다 한 줄로 등록 여부와 마지막으로 부른 때를 보이고, 「연결」로 앱이 대신 등록합니다. 터미널 세션 절의 상태 알리기는 Claude Code · Codex의 사용자 설정에 앱의 훅 한 줄을 넣고 빼며, 최근 세션은 최근 12시간 것을 보입니다.
  en: The Agents that call this app section shows, one row per agent, whether it is registered and when it last called the app, and Connect registers it for the user. Status reports in the Terminal sessions section add or remove one hook line of the app in Claude Code's and Codex's user settings, and Recent sessions shows the last 12 hours.
code: [apps/web/src/AgentSettings.tsx, apps/web/src/AgentMcpTable.tsx, apps/web/src/AgentHooks.tsx, apps/server/src/mcpRegister.ts, apps/server/src/routes/agentMcp.ts, apps/server/src/agentHooks.ts, apps/server/src/routes/agentHooks.ts, apps/server/src/agentStatus.ts]
---
<!-- ko -->
- **이 앱을 부르는 에이전트** 절은 에이전트마다 한 줄입니다. 이 앱이 MCP 서버가 되어, 앱 밖 에이전트가 이 앱의 도구를 씁니다.
  - Claude 앱(데스크톱) · Claude Code · Codex는 이 앱을 MCP로 부르므로, 그 에이전트 설정에 등록됐는지와 마지막으로 앱을 부른 때를 따로 보입니다(Claude 앱은 등록만).
  - 등록 전이면 「연결」 하나로 앱이 대신 등록합니다(11/8). Claude 앱은 설정 파일(`claude_desktop_config.json`)에 이 앱 하나를 더하고(다른 서버 설정은 그대로, Claude 앱을 껐다 켜면 도구가 보임), Claude Code · Codex는 그 명령의 `mcp add`를 부릅니다.
  - 터미널에 칠 한 줄은 「명령 복사」로 복사합니다(11/29 전에는 줄에 명령을 적어 두었음).
  - 그 에이전트가 이 컴퓨터에 없으면 먼저 까는 명령을 보입니다. Codex는 PATH에 없어도 이 앱이 받은 것이나 ChatGPT 앱 안에 든 것을 씁니다.
  - 설치 파일로 깐 앱은 켤 때마다 주소가 바뀌어도, 등록한 입구가 그때의 앱을 찾아갑니다.
  - 등록과 부름은 다릅니다. 등록하기 전에 열어 둔 세션은 다시 열어야 부른 때가 적힙니다.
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
- 앱 밖 에이전트의 권한과 동작은 그 에이전트의 설정이 정합니다.
### 중단 조건
- 사용자가 등록을 각 에이전트의 명령으로만 하는 편이 낫다고 판단할 때.
### 지킬 것
- 「연결」은 이 앱 하나만 더하고, 다른 서버 설정은 그대로 둡니다.
- 상태 알리기를 끄면 앱이 넣은 줄만 빼고, 원래 있던 notify는 되돌립니다.
- 등록한 입구는 앱의 주소가 바뀌어도 그때의 앱을 찾아갑니다.
### 결정
- **등록 전이면 「연결」 하나로 앱이 대신 등록한다.** (2026-11-08)
- **터미널에 칠 명령은 줄에 적지 않고 「명령 복사」로 복사한다.** (2026-11-29)
- **상태 알리기를 Claude Code · Codex 둘 다에 거는 스위치 하나로 합친다.** (2026-12-01)

<!-- en -->
- The **Agents that call this app** section has one row per agent. This app acts as an MCP server, so agents outside the app use its tools.
  - The Claude app (desktop), Claude Code and Codex call this app over MCP, so each shows whether it is registered in that agent's settings and when it last called the app (the Claude app shows registration only).
  - Before registering, Connect registers it for the user (11/8). For the Claude app it adds one entry for this app to its settings file (`claude_desktop_config.json`; other entries stay, and the tools appear after the user quits and reopens the Claude app). For Claude Code and Codex it runs that command's `mcp add`.
  - The line to type in a terminal is copied with Copy command (before 11/29 the row spelled the command out).
  - When that agent is not on this computer, the install command comes first. Codex is also used from this app's download or from inside the ChatGPT app when it is not on PATH.
  - In the app installed from the installer the address changes on every start, and the registered entry still finds the running app.
  - Registering and calling differ: sessions opened before registering must be reopened before a call is recorded.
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
- The permissions and behavior of agents outside the app are set by those agents' own settings.
### Stop when
- The user decides it is better to register only with each agent's own command.
### Keep
- Connect adds only this app and leaves other server entries as they are.
- Turning off Status reports removes only the line the app added and restores an existing notify.
- The registered entry finds the running app even when the app's address changes.
### Decisions
- **Before registering, Connect registers the agent for the user.** (2026-11-08)
- **The command to type in a terminal is not written on the row; it is copied with Copy command.** (2026-11-29)
- **Status reports become one switch for both Claude Code and Codex.** (2026-12-01)
