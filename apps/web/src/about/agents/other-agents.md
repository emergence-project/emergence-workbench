---
id: other-agents
card: feature
tier: core
status: active
definition: layout/agents
component: 맡기는 대화
title: { ko: Codex · Gemini 대화, en: Codex and Gemini conversations }
goal:
  ko: 사용자는 Claude 말고 Codex · Gemini에게도 같은 안전 규칙 아래에서 노트 일을 맡긴다.
  en: The user hands note work to Codex and Gemini as well as Claude, under the same safety rules.
summary:
  ko: 새 대화를 맡을 에이전트로 Claude · Codex · Gemini를 고릅니다. Codex · Gemini는 이 컴퓨터에 깐 CLI를 공통 규약(ACP)으로 띄워 그 로그인을 쓰고, 허락 카드 · 범위 · 잡은 파일 · 수정 검토 · 앱 도구는 Claude와 같습니다.
  en: The user picks Claude, Codex or Gemini to handle a new conversation. Codex and Gemini run the CLI installed on this computer through the common protocol (ACP) with its sign-in, and permission cards, scope, claimed files, edit review and app tools are the same as for Claude.
code:
  - apps/server/src/agentAcp.ts
  - apps/server/src/codexAcp.ts
  - apps/server/src/codexCli.ts
  - apps/web/src/agentLogos.tsx
  - apps/web/src/ChatGptConnect.tsx
  - apps/server/src/agentMcpHttp.ts
---
<!-- ko -->
- 대화를 맡을 에이전트는 새 대화의 모델 메뉴에서 Claude · Codex · Gemini 중 하나를 고릅니다(10/30). 대화에는 그 에이전트의 로고와 이름이 붙고(11/9), 시작한 대화는 그 에이전트로 고정됩니다(세션이 에이전트마다 따로라서, 다른 에이전트는 새 대화에서).
- Codex와 Gemini는 이 컴퓨터에 깐 CLI를 에디터 공통 규약(ACP)으로 띄워 그 로그인을 그대로 씁니다: Gemini는 `gemini --acp`, Codex는 공개 연결부 `codex-acp`입니다.
- **Codex는 앱이 맡습니다**: 설정 › 에이전트 › 에이전트 계정과 기기관리의 Codex 「기기 기본 로그인」에서 「ChatGPT로 연결」만 하면 Node · npm 없이 Codex가 ChatGPT 계정으로 노트를 읽고 만들고 고칩니다. 설치 파일로 깐 앱은 연결부를 앱에 넣어 두었고, 저장소에서 도는 앱(맥)은 처음 Codex 대화를 열 때 같은 판을 받아 둡니다(11/8). 질문에 답하는 Codex와 같은 codex · 같은 로그인을 씁니다.
- 새 대화는 고른 에이전트가 이 컴퓨터에 없으면, 깔리고 로그인한 에이전트 가운데 첫째로 시작합니다. 깔리지 않은 에이전트는 메뉴에 「설치 안 됨」으로 보이고, 깔 명령(Gemini)과 「ChatGPT로 연결」(Codex)은 설정 › 에이전트에 있습니다.
- 노트 만들기는 앱 도구 `new_note`로 빈 노트를 만든 뒤 내용을 노트 고치기로 채워, 고친 문단은 수정 검토에 올라갑니다.
- 허락 카드 · 범위 · 잡은 파일 · 수정 검토 · 앱 도구는 Claude와 같습니다. 앱 도구(노트 고치기 등)는 에이전트가 묻지 않고 불러도 앱이 같은 규칙으로 판단합니다.
- Codex의 연구 대화는 읽기 전용 샌드박스에서 돌아, 파일을 쓰거나 네트워크를 쓰려면 허락을 묻습니다. 앱이 명령 하나를 막으면 Codex는 그 명령만 건너뛰고 이어 가고, 차례를 통째로 멈추려 하면 앱이 막은 까닭을 알려 이어 가게 합니다(11/9).
- 「이 대화」의 모델 칸은 그 에이전트가 알려 준 모델 이름입니다. Codex가 모델 이름에 붙여 보내는 노력은 앱이 떼어 따로 보이고, 입력란에서도 노력으로 고릅니다(11/9).
- 「계획」 권한 · 되돌리기 · 탐색 하위 에이전트 · 뒤에서 도는 명령은 Claude만 됩니다(Codex · Gemini에서는 메뉴에 없음).
- 에이전트 이름은 어디서나 Codex이고, ChatGPT는 로그인하는 계정 이름입니다.
### 목적
- 한 회사의 에이전트에만 매이지 않고, 일에 맞는 에이전트에게 맡깁니다.
### 의도
- 에이전트가 달라도 안전 규칙과 결과가 쌓이는 길(허락 카드 · 범위 · 수정 검토 · 앱 도구)은 같습니다. 앱은 각 에이전트의 CLI와 로그인을 그대로 씁니다.
### 종결 조건
- 사용자는 Codex · Gemini 대화를 실제 연구에 쓴다.
- 사용자는 Node · npm을 깔지 않고 「ChatGPT로 연결」만으로 Codex 대화를 연다.
- 사용자는 Codex 대화의 노트 고침이 Claude와 같은 수정 검토로 오는 것을 본다.
### 범위 밖
- 시작한 대화의 에이전트를 바꾸는 것. 세션이 에이전트마다 따로라서, 다른 에이전트는 새 대화에서 엽니다.
### 중단 조건
- 사용자가 Claude 한 에이전트만 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 앱 도구는 에이전트가 묻지 않고 불러도 앱이 같은 규칙으로 판단합니다.
- Codex의 연구 대화는 읽기 전용 샌드박스에서 돌고, 쓰기 · 네트워크는 허락을 묻습니다.
- 메뉴는 그 에이전트가 되는 것만 보입니다(계획 · 되돌리기 · 탐색 하위 에이전트 · 뒤에서 도는 명령은 Claude만).
### 결정
- **에이전트 대화에 Codex · Gemini를 공통 규약(ACP)으로 잇는다(#338, 사용자 결정 「둘 다, 공통 규약(ACP)으로」).** (2026-10-31)
- **설치판에서도 Codex에게 노트 만들기 · 고치기를 맡긴다.** (2026-11-08)
  - 출처: #389
- **맥에서도 「ChatGPT로 연결」 하나로 Codex 대화까지 쓴다.** (2026-11-08)
  - 출처: #396
- **Codex 대화의 모델 칸이 Opus로 보이던 것과, 막힌 명령 하나로 차례가 취소되던 것을 고친다.** (2026-11-09)
  - 출처: #399

<!-- en -->
- In a new conversation, pick the agent from Claude, Codex and Gemini in the model menu (10/30). The conversation carries that agent's logo and name (11/9), and once started it stays with that agent (each agent has its own session; use a new conversation for another agent).
- Codex and Gemini run the CLI installed on this computer through the editors' common protocol (ACP) and use its sign-in as it is: Gemini with `gemini --acp`, Codex with the public adapter `codex-acp`.
- **The app takes care of Codex**: "Connect with ChatGPT" in Codex's "device default sign-in" in Settings › Agents › Agent accounts and devices is enough for Codex to read, create and edit notes with the user's ChatGPT account, with no Node or npm. The installed app carries the adapter, and the app running from the repository (Mac) downloads the same version when it opens the first Codex conversation (11/8). It uses the same codex and sign-in as the Codex that answers questions.
- If the chosen agent is not on this computer, a new conversation starts with the first agent that is installed and signed in. Agents that are not installed show as "Not installed" in the menu; the install command (Gemini) and "Connect with ChatGPT" (Codex) are in Settings › Agents.
- Creating a note makes an empty note with the app tool `new_note`, then fills it with note edits, so the changed paragraphs go to edit review.
- Permission cards, scope, claimed files, edit review and app tools are the same as for Claude. When an agent calls an app tool (such as editing a note) without asking, the app still judges it by the same rules.
- Codex research conversations run in a read-only sandbox and ask before writing files or using the network. When the app blocks one command, Codex skips only that command and goes on; when it tries to cancel the whole turn, the app tells it why the command was blocked so it goes on (11/9).
- The model field of This conversation shows the model name the agent reports. The effort Codex attaches to the model name is split off and shown separately, and the user also picks it as effort in the input box (11/9).
- The Plan permission, rewind, the search sub-agent and background commands work only with Claude (the menus of Codex and Gemini do not have them).
- The agent is called Codex everywhere; ChatGPT is the name of the account the user signs in with.
### Purpose
- Hand work to the agent that suits it, without being tied to one company's agent.
### Intent
- Whatever the agent, the safety rules and the path results take (permission cards, scope, edit review, app tools) stay the same. The app uses each agent's own CLI and sign-in.
### Done when
- The user actually uses Codex and Gemini conversations in their research.
- The user opens a Codex conversation with "Connect with ChatGPT" alone, without installing Node or npm.
- The user sees a Codex conversation's note edits arrive in the same edit review as Claude's.
### Out of scope
- Switching the agent of a started conversation. Each agent has its own session, so another agent opens in a new conversation.
### Stop when
- The user decides it is better to use Claude alone.
### Keep
- When an agent calls an app tool without asking, the app still judges it by the same rules.
- Codex research conversations run in a read-only sandbox, and writing or network use asks for permission.
- Menus show only what that agent can do (Plan, rewind, the search sub-agent and background commands are Claude only).
### Decisions
- **Codex and Gemini join agent conversations through the common protocol (ACP) (#338, user decision "both, through the common protocol (ACP)").** (2026-10-31)
- **Codex creates and edits notes in the installed app too.** (2026-11-08)
  - Source: #389
- **On a Mac too, "Connect with ChatGPT" alone is enough for Codex conversations.** (2026-11-08)
  - Source: #396
- **Fix the model field of Codex conversations showing Opus, and a single blocked command cancelling the turn.** (2026-11-09)
  - Source: #399
