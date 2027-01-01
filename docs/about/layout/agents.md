---
id: agents
card: definition
tier: core
title: { ko: 에이전트와 함께 일하기, en: Working with agents }
summary:
  ko: 코딩 에이전트(Claude · Codex · Gemini)에게 연구 일과 앱 고치기를 맡기고 결과를 받습니다. 에이전트는 앱의 안전 규칙을 거쳐서만 연구 파일에 닿고, 낸 것은 사람이 승인해야 쌓입니다.
  en: The user hands research work and app fixes to coding agents (Claude, Codex, Gemini) and get the results. Agents reach research files only through the app's safety rules, and what they produce is kept only after a person approves it.
---
<!-- ko -->
- 대화 기록은 연구 저장소가 아니라 이 컴퓨터의 앱 설정 폴더 `agent-chats/`에 있습니다. 다른 컴퓨터와는 개인 저장소의 `_chats/<컴퓨터>/`에 올린 줄인 사본으로 나누고, 그 사본은 읽기만 합니다. 형식은 `docs/repo-format.md` §11입니다.
- 명령이 무엇에 닿는지와 중앙이 무엇을 사용자에게 남기는지는 원칙 쪽의 [명령의 OS 격리](#/about/promises/command-sandbox)와 [중앙이 하는 것과 남기는 것](#/about/agents/central-rules)에 있습니다.
### 목적
- 에이전트에게 연구 일과 앱 고치기를 맡기고 결과를 받습니다.
### 의도
- 에이전트는 안전 규칙(권한 판정 · OS 격리 · 잡은 파일)을 거쳐서만 연구 파일에 닿고, 에이전트가 낸 것은 사람이 승인해야 쌓입니다.
### 구성요소
- **맡기는 대화** — 프로젝트 하나에 일 하나를 맡기는 대화. 레일 › 에이전트와 프로젝트의 오른쪽 사이드바 › 에이전트에서 봅니다.
- **중앙 대화** — 맥에 하나인, 프로젝트를 가리지 않는 대화. 하위 대화를 열어 일을 나누고 겹침을 중재합니다. 에이전트 목록 맨 위에서 봅니다.
- **작업물 받은편지함** — 모든 프로젝트에서 대화가 건네고 아직 보지 않은 작업물. 에이전트 목록의 중앙 바로 아래 「작업물」 줄에서 봅니다([작업물](#/about/project/outputs)).
- **권한** — 대화마다 에이전트가 묻지 않고 할 일과 허락 카드. 입력란의 권한 고르기와 「이 대화」 패널의 「이 대화의 권한」에서 봅니다.
- **터미널** — 이 컴퓨터의 셸. 오른쪽 레일의 맨 끝 단추로 엽니다.
- **백그라운드 일** — 하위 에이전트와 뒤에서 도는 명령 · 모니터. 대화의 「작업 현황」 패널에서 봅니다.
- **대화가 도는 계정** — 대화를 돌리는 Claude · Codex 계정과 그 한도. 설정 › 에이전트에서 봅니다.
- **앱 밖의 연결** — 앱 밖의 에이전트가 앱을 읽고 고치는 길(MCP · 지침 · 상태 알리기). 화면 밖에 있고, 설정 › 에이전트 › 에이전트 도구와 연결에서 봅니다.
### 지킬 것
- 에이전트는 노트를 앱 도구로만 고치고, 고친 것은 수정 검토에 오릅니다. 파일을 바로 덮어쓰지 않습니다.
- 결과를 만든 에이전트는 자기 결과를 승인하지 않습니다. 승인은 사용자가 합니다.
- 대화 기록은 연구 저장소에 넣지 않습니다.
- 단체방 · 토론은 선택 확장(실험)이고 새 설치에서 꺼져 있습니다. 그 밖의 구성요소는 본체입니다.
### 결정
- **에이전트 대화를 앱 안에 두고, 프로젝트마다 범위 · 잡은 파일 · 허락 카드를 단다.** (2026-10-21)
  - 출처: #229
- **맥에 하나인 중앙 대화가 하위 대화를 열어 일을 맡긴다.** (2026-11-16)
  - 출처: #443
- **대화 기록은 개인 저장소에 줄인 사본으로 올리고, 다른 컴퓨터에서는 읽기만 한다.** (2026-11-20)
  - 출처: #525
- **단체방 · 토론은 실험이라 새 설치에서 꺼 둔다.** (2026-12-02)
  - 출처: #974

<!-- en -->
- Conversation records live in this computer's app settings folder, `agent-chats/`, not in the research repository. Other computers get a shortened copy in `_chats/<computer>/` of the personal repository, and that copy is read-only. Format: `docs/repo-format.md` §11.
- What commands can reach, and what Central leaves to the user, are in the Principles sections [OS isolation for commands](#/about/promises/command-sandbox) and [What Central does and leaves](#/about/agents/central-rules).
### Purpose
- Hand research work and app fixes to agents and get the results.
### Intent
- Agents reach research files only through the safety rules (permission checks, OS isolation, claimed files), and what an agent produces is kept only after a person approves it.
### Components
- **Delegated conversations** — a conversation that hands one task in one project to an agent. Seen in Rail › Agents and in a project's right sidebar › Agent.
- **Central conversation** — one conversation per Mac, across projects. It opens sub-conversations to share out work and mediates overlaps. Seen at the top of the agent list.
- **Outputs inbox** — outputs that conversations in any project handed over and the user has not looked at yet. Seen in the "Outputs" row right under Central in the agent list ([Outputs](#/about/project/outputs)).
- **Permissions** — what an agent may do without asking in each conversation, and the permission cards. Seen in the permission picker of the input box and in "This conversation's permissions" in the This conversation panel.
- **Terminal** — this computer's shell. Opened with the last button of the right rail.
- **Background work** — sub-agents and commands or monitors that run in the background. Seen in the Work status panel of a conversation.
- **Conversation accounts** — the Claude and Codex accounts that run conversations, and their limits. Seen in Settings › Agents.
- **Outside connections** — the ways agents outside the app read and edit through it (MCP, guides, status reports). Not on a screen; seen in Settings › Agents › Agent tools and connections.
### Keep
- Agents edit notes only through the app tools, and the edits go to edit review. They do not overwrite files directly.
- The agent that made a result does not approve it. The user approves it.
- Conversation records do not go into the research repository.
- Group room and debate are an optional extension (an experiment) and are off on a new install. The other components are core.
### Decisions
- **Agent conversations live inside the app, with scope, claimed files and permission cards per project.** (2026-10-21)
  - Source: #229
- **One central conversation per Mac opens sub-conversations and hands work to them.** (2026-11-16)
  - Source: #443
- **Conversation records go to the personal repository as a shortened copy, read-only on other computers.** (2026-11-20)
  - Source: #525
- **Group room and debate are an experiment, so they are off on a new install.** (2026-12-02)
  - Source: #974
