---
id: session-status
card: feature
tier: core
status: active
definition: layout/agents
component: 앱 밖의 연결
title: { ko: 상태 알리기, en: Status reports }
goal:
  ko: 사용자는 터미널에서 도는 Claude Code · Codex가 일하는 중인지, 자신을 기다리는지 앱에서 본다.
  en: The user sees in the app whether Claude Code or Codex running in a terminal is working or waiting for them.
summary:
  ko: 설정에서 켜면 터미널의 Claude Code · Codex가 일하는 중 · 나를 기다림 · 차례 끝남을 앱에 알리고, 「터미널 세션」에 프로젝트 이름과 함께 보입니다. 켜고 끌 때 앱은 설정 파일에 자기 줄 하나만 넣고 뺍니다.
  en: When turned on in Settings, Claude Code and Codex in a terminal tell the app when they are working, waiting for the user or done with a turn, and they show under "Terminal sessions" with the project name. Turning it on or off adds or removes only the app's own line in their settings files.
code:
  - apps/server/src/agentStatus.ts
  - apps/server/src/agentHooks.ts
  - apps/web/src/AgentHooks.tsx
  - apps/web/src/api/agentHooks.ts
  - apps/server/src/routes/agentHooks.ts
---
<!-- ko -->
- **상태 알리기**(10/30): 설정 › 에이전트 › 에이전트 도구와 연결에서 켜면 터미널에서 도는 Claude Code · Codex가 일하는 중 · 나를 기다림 · 차례 끝남을 앱에 알립니다.
- **터미널 세션**: 앱 MCP를 부르지 않는 세션도 그 아래 「터미널 세션」에 프로젝트 이름과 함께 보이고(최근 12시간), 허락을 기다리면 그 말도 보입니다.
- 켜면 앱이 `~/.claude/settings.json`의 훅과 `~/.codex/config.toml`의 notify에 한 줄씩 넣고, 끄면 그 줄만 뺍니다. Codex에 원래 notify가 있으면 그것도 함께 부르고, 끄면 되돌립니다.
- 앱 안 대화는 여기에 오지 않습니다.
### 목적
- 앱 밖 터미널에서 맡긴 에이전트가 사용자를 기다리는지 앱에서 알아봅니다.
### 의도
- 사용자의 설정 파일에는 앱의 줄 하나만 넣고 빼며, 원래 있던 설정은 그대로 둡니다.
### 종결 조건
- 사용자는 상태 알리기를 켜고 실제 연구에 쓴다.
- 사용자는 터미널 세션이 사용자를 기다릴 때 앱에서 알아본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 터미널 세션을 앱에서 볼 필요가 없다고 판단할 때.
### 지킬 것
- 켜고 끌 때 설정 파일에는 앱의 줄만 넣고 뺍니다.
- Codex의 원래 notify는 함께 부르고, 끄면 되돌립니다.
- 앱 안 대화는 터미널 세션에 넣지 않습니다.
### 결정
- **설정 › 에이전트에서 켜면 터미널의 Claude Code · Codex가 앱에 상태를 알린다.** (2026-10-30)
  - 출처: #322
- **Codex에 원래 notify가 있어도 함께 넣는다.** (2026-11-08)
  - 까닭: 사용자의 기존 설정을 지우지 않으려고.
  - 출처: #324
- **「밖에서 도는 에이전트」를 「터미널 세션」으로 부른다.** (2026-11-20)
  - 출처: #508

<!-- en -->
- **Status reports** (10/30): turn them on in Settings › Agents › Agent tools and connections, and Claude Code · Codex running in a terminal tell the app when they are working, waiting for the user, or done with a turn.
- **Terminal sessions**: sessions that never call the app MCP show under "Terminal sessions" with the project name (last 12 hours), along with what they are waiting for.
- Turning it on adds one line each to the hooks in `~/.claude/settings.json` and the notify in `~/.codex/config.toml`; turning it off removes only those lines. An existing Codex notify is still called, and restored when turned off.
- Conversations inside the app do not show here.
### Purpose
- See in the app whether an agent the user left running in a terminal outside the app is waiting for them.
### Intent
- Only the app's own line is added to and removed from the user's settings files, and what was there stays.
### Done when
- The user turns status reports on and actually uses them in their research.
- The user notices in the app when a terminal session is waiting for them.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides they do not need to see terminal sessions in the app.
### Keep
- Turning it on or off adds or removes only the app's line in the settings files.
- An existing Codex notify is still called, and restored when turned off.
- Conversations inside the app are not listed as terminal sessions.
### Decisions
- **When turned on in Settings › Agents, Claude Code · Codex in a terminal report their status to the app.** (2026-10-30)
  - Source: #322
- **It is added even when Codex already has a notify.** (2026-11-08)
  - Why: so the user's existing setting is not erased.
  - Source: #324
- **"Agents running outside" is renamed "Terminal sessions".** (2026-11-20)
  - Source: #508
