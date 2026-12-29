---
id: common-rules
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 공통 규칙, en: Common rules }
goal:
  ko: 사용자는 모든 연구 저장소의 에이전트가 먼저 읽는 규칙을 설정에서 읽고 고치며, 저장한 것이 확인이 된다.
  en: The user reads and edits, in Settings, the rules agents in every research repository read first, and saving counts as confirming them.
summary:
  ko: 설정 › 에이전트 › 공통 규칙은 개인 저장소의 rules/research.md입니다. 그 자리에서 원문을 고치고, 저장하면 승인함과 오늘 날짜가 되며 이 파일 하나만 개인 저장소에 올라갑니다. 그새 다른 곳에서 바뀌었으면 저장하지 않습니다.
  en: Settings › Agents › Common rules is rules/research.md in the personal repository. The user edits the source in place; saving marks it approved with today's date and pushes only this file to the personal repository. If it changed elsewhere in the meantime, it is not saved.
code: [apps/web/src/CommonRulesSettings.tsx, apps/server/src/routes/commonRules.ts, apps/server/src/agentRules.ts]
---
<!-- ko -->
- 공통 규칙은 모든 연구 저장소의 에이전트가 먼저 읽는 규칙입니다(개인 저장소의 `rules/research.md`). 12/5부터 설정 › 에이전트 아래에 있습니다.
- 왼쪽 사이드바의 목차가 그 절(시작할 때 · 내용 · 고칠 때 …)입니다.
- 연필을 누르면 그 자리에서 원문을 고칩니다. 저장하면 그것이 확인이라 상태가 「승인함」과 오늘 날짜가 되고, 이 파일 하나만 개인 저장소에 올라갑니다.
- 그새 다른 곳에서 바뀌었으면 저장하지 않고 「다시 읽기」를 보입니다.
- 각 프로젝트의 `STATUS.md`와 MCP `rules`는 다음에 다시 쓸 때 새 규칙을 싣습니다.
### 목적
- 모든 연구 저장소의 에이전트가 같은 규칙을 먼저 읽어야 하고, 그 규칙은 사용자가 확인한 것이어야 합니다.
### 의도
- 공통 규칙을 앱 안에서 읽고 고치며, 저장하는 것을 사용자의 확인으로 셉니다.
### 종결 조건
- 사용자는 공통 규칙을 실제 연구에 쓴다.
- 사용자가 고쳐 저장하면 상태가 승인함과 오늘 날짜가 된다.
- 사용자가 다른 곳에서 바뀐 규칙을 덮어쓰지 않는다.
### 범위 밖
- 한 연구 저장소에만 걸리는 규칙은 그 프로젝트의 [규칙](#/about/project/rules)이 다룹니다.
### 중단 조건
- 사용자가 공통 규칙을 개인 저장소에서만 고치는 편이 낫다고 판단할 때.
### 지킬 것
- 저장하면 이 파일 하나만 개인 저장소에 올라갑니다.
- 그새 다른 곳에서 바뀌었으면 저장하지 않습니다.
- 저장은 사용자의 확인이라, 상태가 승인함과 오늘 날짜가 됩니다.
- 저장은 화면의 사용자만 합니다. 에이전트 도구의 요청은 거절합니다. 에이전트는 「지침 제안」 카드로 내고, 사용자가 승인해야 들어갑니다.
### 결정
- **공통 규칙을 설정 › 에이전트 아래로 옮긴다. 옛 주소 `#/settings/rules`는 이 쪽으로 연다.** (2026-12-05)

<!-- en -->
- Common rules are the rules agents in every research repository read first (`rules/research.md` in the user's personal repository). Since 12/5 they are under Settings › Agents.
- The left sidebar's Contents view lists its sections (When starting, Content, When editing …).
- The pencil opens the source for editing in place. Saving counts as the user's confirmation, so the status becomes "Approved" with today's date, and only this file is pushed to the personal repository.
- If it changed elsewhere in the meantime, it is not saved and "Reload" appears.
- Each project's `STATUS.md` and the MCP `rules` tool carry the new rules the next time they are written.
### Purpose
- Agents in every research repository must read the same rules first, and those rules must be ones the user has confirmed.
### Intent
- Read and edit the common rules inside the app, and count saving as the user's confirmation.
### Done when
- The user actually uses Common rules in their research.
- When the user edits and saves, the status becomes approved with today's date.
- The user never overwrites rules that changed elsewhere.
### Out of scope
- Rules for one research repository only belong to that project's [Rules](#/about/project/rules).
### Stop when
- The user decides it is better to edit the common rules only in the personal repository.
### Keep
- Saving pushes only this file to the personal repository.
- If it changed elsewhere in the meantime, it is not saved.
- Saving is the user's confirmation, so the status becomes approved with today's date.
- Only the user saves, on the screen. A request from an agent tool is refused. An agent proposes a change with a guidance proposal card, and it goes in only when the user approves.
### Decisions
- **Common rules move under Settings › Agents. The old address `#/settings/rules` opens this page.** (2026-12-05)
