---
id: agent-settings
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 에이전트 설정, en: Agent settings }
was: [settings/parts]
goal:
  ko: 사용자는 에이전트에 관한 설정을 설정 › 에이전트 한곳의 하위 쪽 여섯에서 찾고 고친다.
  en: The user finds and changes every agent setting in six sub-pages under one place, Settings › Agents.
summary:
  ko: 설정 › 에이전트는 하위 쪽 여섯입니다(계정과 기기관리 · 대화 기본 설정 · 권한과 자동화 범위 · 도구와 연결 · 지침 · 스킬 · 훅 · 공통 규칙). 주소는 #/settings/agents/<하위>이고, 옛 주소는 맞는 하위 쪽으로 엽니다. 지침 · 스킬 · 훅 쪽은 에이전트가 환경마다 실제로 받는 글을 보입니다.
  en: Settings › Agents has six sub-pages (Accounts and devices, Conversation defaults, Permissions and automation, Tools and connections, Guidance skills and hooks, Common rules). The address is #/settings/agents/<sub>, and old addresses open the matching sub-page. The Guidance, skills, hooks page shows the texts agents really receive in each environment.
code: [apps/web/src/SettingsPage.tsx, apps/web/src/AgentSettings.tsx, apps/web/src/AgentGuideView.tsx, apps/web/src/router.ts, packages/core/src/agent-settings.ts]
---
<!-- ko -->
- 설정 › 에이전트는 하위 쪽 여섯입니다: [에이전트 계정과 기기관리](#/about/settings/agent-accounts) · [대화 기본 설정](#/about/settings/conversation-defaults) · [권한과 자동화 범위](#/about/settings/agent-permissions) · [에이전트 도구와 연결](#/about/settings/agent-tools) · 지침 · 스킬 · 훅 · [공통 규칙](#/about/settings/common-rules). 「에이전트」를 누르면 계정과 기기관리가 열립니다.
- 주소는 `#/settings/agents/<하위>`(accounts · conversation · permissions · tools · guides · rules)입니다.
  - 옛 주소 `#/settings/agents`는 계정과 기기관리로, 첫 판의 하위 connect는 도구와 연결로, auto는 권한과 자동화 범위로, 옛 `#/settings/rules`는 공통 규칙으로 엽니다.
- **지침 · 스킬 · 훅**(12/5, 옛 이름 「받는 지침」)은 환경 넷(중앙 · 프로젝트와 라이브러리 · 앱 개발 · 앱 밖 개발)마다 에이전트가 실제로 받는 글을 보입니다(12/24, 자세한 것은 [지침이 전달되는 길](#/about/agents/agent-guides)). 앱 문서에 「에이전트 지침」 탭이 생기면 이 화면은 그리로 옮기고, 여기에는 그 탭으로 가는 줄 하나만 남깁니다.
- 쪽마다 목차 단추는 그 쪽의 절 제목을 보입니다.
### 목적
- 에이전트에 관한 설정(계정 · 권한 · 기본값 · 도구 · 지침 · 규칙)은 많아서, 한 쪽에 두면 찾기 어렵습니다.
### 의도
- 에이전트 설정을 한 묶음 아래 하위 쪽으로 나누고, 옛 주소로도 같은 자리에 닿게 합니다.
### 종결 조건
- 사용자는 에이전트 설정의 하위 쪽을 실제 연구에 쓴다.
- 사용자가 옛 주소를 열면 맞는 하위 쪽이 열린다.
- 사용자는 지침 · 스킬 · 훅 쪽에서 대화 종류마다 무엇을 받는지 한 표로 본다.
### 범위 밖
- 하위 쪽 안의 값과 동작은 각 하위 쪽의 절이 다룹니다.
### 중단 조건
- 사용자가 에이전트 설정을 다시 한 쪽으로 모으는 편이 낫다고 판단할 때.
### 지킬 것
- 옛 주소(`#/settings/agents` · connect · auto · `#/settings/rules`)는 맞는 하위 쪽으로 엽니다.
- 지침 · 스킬 · 훅 표는 대화 종류마다 실제로 받는 것을 보입니다.
### 결정
- **설정 › 에이전트를 하위 쪽으로 나눈다(사용자 결정 「에이전트 탭의 하위 탭/목차에서 관리」). 같은 날 시안 「에이전트 설정 탭 넷」으로 다시 나눴다.** (2026-12-01)
- **「받는 지침」 쪽의 이름을 「지침 · 스킬 · 훅」으로 바꾸고, 공통 규칙을 에이전트 아래로 옮긴다.** (2026-12-05)

<!-- en -->
- Settings › Agents has six sub-pages: [Agent accounts and devices](#/about/settings/agent-accounts), [Conversation defaults](#/about/settings/conversation-defaults), [Permissions and automation](#/about/settings/agent-permissions), [Agent tools and connections](#/about/settings/agent-tools), Guidance, skills, hooks and [Common rules](#/about/settings/common-rules). Pressing "Agents" opens Agent accounts and devices.
- The address is `#/settings/agents/<sub>` (accounts · conversation · permissions · tools · guides · rules).
  - The old `#/settings/agents` opens Agent accounts and devices, the first version's connect and auto open Agent tools and connections and Permissions and automation, and the old `#/settings/rules` opens Common rules.
- **Guidance, skills, hooks** (12/5, formerly Guidance agents receive) shows the texts agents really receive in each of four environments: Central, projects and library, app development, and development outside the app (12/24, details in [How guidance reaches agents](#/about/agents/agent-guides)). When the app documents get an Agent guidance tab, this screen moves there and only one row that opens the tab stays here.
- On each page the Contents button lists that page's section titles.
### Purpose
- Agent settings (accounts, permissions, defaults, tools, guidance, rules) are many, and on one page they are hard to find.
### Intent
- Split the agent settings into sub-pages under one group, and keep old addresses leading to the same place.
### Done when
- The user actually uses the agent settings sub-pages in their research.
- When the user opens an old address, the matching sub-page opens.
- The user reads the texts agents receive in each environment, on the Guidance, skills, hooks page.
### Out of scope
- The values and behavior inside each sub-page belong to that sub-page's section.
### Stop when
- The user decides it is better to put the agent settings back on one page.
### Keep
- Old addresses (`#/settings/agents`, connect, auto, `#/settings/rules`) open the matching sub-page.
- The Guidance, skills, hooks page shows what each environment really receives.
### Decisions
- **Settings › Agents is split into sub-pages (user decision "manage them in sub-tabs of the Agents tab"). The same day they were split again by the mockup "four agent settings tabs".** (2026-12-01)
- **The "Guidance agents receive" page is renamed "Guidance, skills, hooks", and Common rules moves under Agents.** (2026-12-05)
