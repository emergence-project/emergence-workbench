---
id: mcp-servers
title: { ko: 대화가 쓰는 MCP 서버, en: MCP servers conversations use }
summary:
  ko: 앱 안 Claude 대화는 앱 도구에 더해, 대화가 도는 컴퓨터의 Claude Code에 등록된 MCP 서버를 씁니다. 설정 › 에이전트 › 에이전트 도구와 연결의 표에서 서버를 더하고 제거합니다. 어느 환경의 대화가 쓰는지는 설정 › 에이전트 › 환경의 「도구」에서 고릅니다.
  en: Claude conversations in the app use, besides the app tools, the MCP servers registered in Claude Code on the computer they run on. The table in Settings › Agents › Agent tools and connections adds and removes servers. Tools in Settings › Agents › Environments picks which environments use each.
code:
  - apps/server/src/agentMcp.ts
  - apps/server/src/routes/agentMcp.ts
  - apps/web/src/AgentMcpTable.tsx
  - apps/web/src/api/agentMcp.ts
was: [agents/mcp-servers]
---

<!-- ko -->
- **표 하나**(12/2, 시안 「에이전트 설정 탭 넷」 4절): 설정 › 에이전트 › 에이전트 도구와 연결의 「대화가 쓰는 도구」는 MCP 서버 | 어디서 도나 | 쓰는 환경 | 관리입니다. 맨 위 「앱 도구 (이 앱)」(노트 · 기록 · 흐름 · 맡긴 일)는 모든 대화가 쓰는 고정 줄이고, 그 아래가 대화가 도는 컴퓨터의 Claude Code 사용자 범위 MCP 서버(`~/.claude.json`)입니다. 「쓰는 환경」은 보이기만 하고, 고르는 자리는 [환경](#/about/settings/environments)의 「도구」 하나입니다.
- **어디서 도나**: 명령이면 명령의 첫 낱말(npx · uvx …)과 「명령」, 주소면 호스트와 「주소」. 열쇠는 이름만 보이고 값 · 명령의 인자 · 주소의 경로는 화면에 보내지 않습니다.
- **쓰는 환경**(명세 138): 서버마다 중앙 · 프로젝트와 라이브러리 · 앱 개발을 따로 켜고 끕니다. 새 서버의 처음 값은 프로젝트와 라이브러리 · 앱 개발은 켬, 중앙은 끔입니다. 토론 대화는 중앙을 따릅니다. 바꾸면 그 환경의 열린 대화는 다음 지시부터 새 값으로 열립니다. 하던 차례와 뒤에서 도는 명령은 끊지 않습니다. 값은 그 컴퓨터의 앱 설정 폴더 `agent-mcp.json`에 두고 다른 컴퓨터와 맞추지 않습니다. Claude 대화에만 붙습니다.
- **옛 값**: 전에 고른 「쓰는 대화」는 읽을 때 환경으로 옮깁니다. 「모든 대화」는 프로젝트와 라이브러리 · 앱 개발, 「프로젝트 대화」는 프로젝트와 라이브러리입니다. 대화 종류 하나만 골랐던 나머지(앱 고치기 · 피드백 · 하위 대화 등)는 환경 전체로 넓어지지 않게 꺼집니다. 쓰려면 환경에서 다시 켭니다. 값을 읽지 못하면 끕니다.
- **버전이 다른 서버**: 앞 버전의 서버는 환경을 모릅니다. 그 서버가 실제로 붙이는 환경을 보이고, 바꾸려 하면 서버를 업데이트하라고 알립니다.
- **더하기 · 제거**: 「＋ MCP 서버 추가」 창에서 이름, 명령(이 컴퓨터에서 띄움)이나 주소(HTTP), 열쇠(명령이면 환경 변수, 주소면 머리)를 넣습니다. 앱은 `~/.claude.json`을 직접 고치지 않고 `claude mcp add|remove --scope user`를 셸 없이 부릅니다. 그래서 터미널의 Claude Code에도 같은 서버가 생기고 빠집니다. 제거는 휴지통이고 확인을 받습니다. Claude Code가 없는 컴퓨터에서는 목록만 보입니다.
- **서버를 쓰는 맥**은 대화가 서버에서 돌므로 서버의 목록을 보이고 고칩니다(「대화가 도는 컴퓨터의 값」, 12/1). 서버에 닿지 않으면 그렇다고 보입니다.
- 서버의 도구는 판정이 모르는 도구라 어느 권한 단계에서든 처음 쓸 때 묻고, 대화에서 「늘 허락」하면 그 대화에서는 묻지 않습니다.
### 지킬 것
- 에이전트(MCP 입구의 `x-rw-agent`)는 서버를 더하거나 제거하거나 쓰는 환경을 바꾸지 못합니다(403): 자기에게 도구를 붙이는 길이 되지 않게.
- 열쇠 값은 앱이 받아 Claude Code에 넘기기만 하고 앱의 파일 · 응답 · 기록에 남기지 않습니다.
- API 경로는 `/api/mcp-servers`입니다. `/api/agent-mcp/<열쇠>`는 Codex · Gemini 대화가 쓰는 앱 MCP 입구라 앱 열쇠 없이 열려 있어, 그 아래에 설정 경로를 두지 않습니다.
### 결정
- **시안 「에이전트 설정 탭 넷」 4절: 대화가 쓰는 도구를 표 하나로(앱 도구 고정 줄 + MCP 서버 + 추가).** (2026-12-01)
- **사용자 「바깥 MCP 서버 표도 이어서」.** (2026-12-02)

<!-- en -->
- **One table** (12/2, mockup "Four agent settings tabs" §4): "Tools conversations use" in Settings › Agents › Agent tools and connections is MCP server | Runs | Environments | Manage. The top row "App tools (this app)" (notes, records, flows, tasks) is fixed and used by every conversation; below it are the user-scope MCP servers in Claude Code on the computer conversations run on (`~/.claude.json`). The Environments column only shows the choice; the one place to change it is Tools in [Environments](#/about/settings/environments).
- **Runs**: for a command, its first word (npx, uvx …) and "command"; for a URL, its host and "URL". Keys show by name only; values, command arguments and URL paths are not sent to the screen.
- **Environments** (spec 138): each server is turned on or off separately for Central, Projects and library, and App development. A new server starts on for Projects and library and App development, and off for Central. Debate conversations follow Central. After a change, open conversations of that environment reopen with the new value from the next message; a running turn and background commands are not cut off. The values live in that computer's app settings folder, `agent-mcp.json`, and are not matched with other computers. They attach to Claude conversations only.
- **Older values**: the kind of conversation chosen before is read as environments. "All conversations" becomes Projects and library and App development, and "Project conversations" becomes Projects and library. Any other single kind (app fixes, feedback, sub-conversations and so on) turns off, so that it does not widen to a whole environment. Turn it on again in Environments to use it. A value that cannot be read is off.
- **A server on another version**: an earlier version does not know environments. The app shows the environments that server really attaches to, and asks you to update the server when you try to change them.
- **Add and remove**: the "＋ Add MCP server" dialog takes a name, a command (started on this computer) or a URL (HTTP), and keys (environment variables for a command, headers for a URL). The app does not edit `~/.claude.json` itself; it calls `claude mcp add|remove --scope user` without a shell, so terminal Claude Code gains and loses the same server. Remove is the trash button and asks first. On a computer without Claude Code the list is read only.
- **A Mac that uses a server** shows and changes the server's list, since conversations run there ("values of the computer conversations run on", 12/1). When the server cannot be reached, it says so.
- The server's tools are tools the verdict does not know, so at any permission level they ask on first use; "Always" in a conversation stops asking there.
### Keep
- An agent (`x-rw-agent` from the MCP entry) cannot add or remove servers or change which environments use them (403), so it cannot attach tools to itself.
- Key values only pass through the app to Claude Code; they are not kept in the app's files, replies or records.
- The API path is `/api/mcp-servers`. `/api/agent-mcp/<key>` is the app MCP entry for Codex and Gemini conversations and is open without the app key, so no settings route lives under it.
### Decisions
- **mockup "Four agent settings tabs" §4: tools conversations use as one table (fixed app tools row + MCP servers + add).** (2026-12-01)
- **user "continue with the outside MCP server table".** (2026-12-02)
