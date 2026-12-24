---
id: mcp-servers
title: { ko: 대화가 쓰는 MCP 서버, en: MCP servers conversations use }
summary:
  ko: 앱 안 Claude 대화는 앱 도구에 더해, 대화가 도는 컴퓨터의 Claude Code에 등록된 MCP 서버를 씁니다. 설정 › 에이전트 › 에이전트 도구와 연결의 표에서 서버를 더하고 제거하고, 서버마다 쓰는 대화 종류를 고릅니다.
  en: Claude conversations in the app use, besides the app tools, the MCP servers registered in Claude Code on the computer they run on. The table in Settings › Agents › Agent tools and connections adds and removes servers and picks which kinds of conversation use each.
code:
  - apps/server/src/agentMcp.ts
  - apps/server/src/routes/agentMcp.ts
  - apps/web/src/AgentMcpTable.tsx
  - apps/web/src/api/agentMcp.ts
was: [agents/mcp-servers]
---

<!-- ko -->
- **표 하나**(12/2, 시안 「에이전트 설정 탭 넷」 4절): 설정 › 에이전트 › 에이전트 도구와 연결의 「대화가 쓰는 도구」는 MCP 서버 | 어디서 도나 | 쓰는 대화 | 관리입니다. 맨 위 「앱 도구 (이 앱)」(노트 · 기록 · 흐름 · 맡긴 일)는 모든 대화가 쓰는 고정 줄이고, 그 아래가 대화가 도는 컴퓨터의 Claude Code 사용자 범위 MCP 서버(`~/.claude.json`)입니다. 앱 대화는 10/27부터 이 서버들을 모두 붙여 왔고, 이제 서버마다 고를 수 있습니다.
- **어디서 도나**: 명령이면 명령의 첫 낱말(npx · uvx …)과 「명령」, 주소면 호스트와 「주소」. 열쇠는 이름만 보이고 값 · 명령의 인자 · 주소의 경로는 화면에 보내지 않습니다.
- **쓰는 대화**: 모든 대화(처음 값) · 대화 종류 하나 · 쓰지 않음. 하위 대화는 맡은 일(앱 고치기 · 프로젝트 대화)로, 기록은 프로젝트 대화로 고른 서버도 씁니다. 바꾸면 다음 차례부터 먹습니다(도는 차례는 그대로). 값은 그 컴퓨터의 앱 설정 폴더 `agent-mcp.json`에 둡니다. Claude 대화에만 붙고 Codex · Gemini 대화는 앱 도구만 씁니다.
- **더하기 · 제거**: 「＋ MCP 서버 추가」 창에서 이름, 명령(이 컴퓨터에서 띄움)이나 주소(HTTP), 열쇠(명령이면 환경 변수, 주소면 머리), 쓰는 대화를 넣습니다. 앱은 `~/.claude.json`을 직접 고치지 않고 `claude mcp add|remove --scope user`를 셸 없이 부릅니다. 그래서 터미널의 Claude Code에도 같은 서버가 생기고 빠집니다. 제거는 휴지통이고 확인을 받습니다. Claude Code가 없는 컴퓨터에서는 목록만 보입니다.
- **서버를 쓰는 맥**은 대화가 서버에서 돌므로 서버의 목록을 보이고 고칩니다(「대화가 도는 컴퓨터의 값」, 12/1). 서버에 닿지 않으면 그렇다고 보입니다.
- 서버의 도구는 판정이 모르는 도구라 어느 권한 단계에서든 처음 쓸 때 묻고, 대화에서 「늘 허락」하면 그 대화에서는 묻지 않습니다.
### 지킬 것
- 에이전트(MCP 입구의 `x-rw-agent`)는 서버를 더하거나 제거하거나 쓰는 대화를 바꾸지 못합니다(403): 자기에게 도구를 붙이는 길이 되지 않게.
- 열쇠 값은 앱이 받아 Claude Code에 넘기기만 하고 앱의 파일 · 응답 · 기록에 남기지 않습니다.
- API 경로는 `/api/mcp-servers`입니다. `/api/agent-mcp/<열쇠>`는 Codex · Gemini 대화가 쓰는 앱 MCP 입구라 앱 열쇠 없이 열려 있어, 그 아래에 설정 경로를 두지 않습니다.
### 결정
- **시안 「에이전트 설정 탭 넷」 4절: 대화가 쓰는 도구를 표 하나로(앱 도구 고정 줄 + MCP 서버 + 추가).** (2026-12-01)
- **사용자 「바깥 MCP 서버 표도 이어서」.** (2026-12-02)

<!-- en -->
- **One table** (12/2, mockup "Four agent settings tabs" §4): "Tools conversations use" in Settings › Agents › Agent tools and connections is MCP server | Runs | Used by | Manage. The top row "App tools (this app)" (notes, records, flows, tasks) is fixed and used by every conversation; below it are the user-scope MCP servers in Claude Code on the computer conversations run on (`~/.claude.json`). App conversations have attached all of them since 10/27; now each can be chosen.
- **Runs**: for a command, its first word (npx, uvx …) and "command"; for a URL, its host and "URL". Keys show by name only; values, command arguments and URL paths are not sent to the screen.
- **Used by**: all conversations (default), one kind, or not used. Sub-conversations also use servers chosen for their work (app fixes or project conversations), and records those chosen for project conversations. A change applies from the next turn (a running turn keeps its tools). The values live in that computer's app settings folder, `agent-mcp.json`. They attach to Claude conversations only; Codex and Gemini conversations use the app tools.
- **Add and remove**: the "＋ Add MCP server" dialog takes a name, a command (started on this computer) or a URL (HTTP), keys (environment variables for a command, headers for a URL), and who uses it. The app does not edit `~/.claude.json` itself; it calls `claude mcp add|remove --scope user` without a shell, so terminal Claude Code gains and loses the same server. Remove is the trash button and asks first. On a computer without Claude Code the list is read only.
- **A Mac that uses a server** shows and changes the server's list, since conversations run there ("values of the computer conversations run on", 12/1). When the server cannot be reached, it says so.
- The server's tools are tools the verdict does not know, so at any permission level they ask on first use; "Always" in a conversation stops asking there.
### Keep
- An agent (`x-rw-agent` from the MCP entry) cannot add or remove servers or change who uses them (403), so it cannot attach tools to itself.
- Key values only pass through the app to Claude Code; they are not kept in the app's files, replies or records.
- The API path is `/api/mcp-servers`. `/api/agent-mcp/<key>` is the app MCP entry for Codex and Gemini conversations and is open without the app key, so no settings route lives under it.
### Decisions
- **mockup "Four agent settings tabs" §4: tools conversations use as one table (fixed app tools row + MCP servers + add).** (2026-12-01)
- **user "continue with the outside MCP server table".** (2026-12-02)
