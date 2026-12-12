---
id: rules
card: feature
tier: core
status: done
definition: layout/project
component: 프로젝트 정보
title: { ko: 규칙, en: Rules }
goal:
  ko: 사용자는 에이전트가 이 저장소에서 먼저 읽는 규칙과 결정을 한 쪽에서 본다.
  en: The user sees on one page the rules and decisions that agents read first in this repository.
summary:
  ko: 「프로젝트 정보」의 규칙은 에이전트가 이 저장소에서 먼저 읽는 것(`AGENTS.md` · `CLAUDE.md`, `STATUS.md`의 규칙 절, 결정)을 읽기 전용으로 보입니다.
  en: Rules in "Project info" shows, read only, what agents read first in this repository (`AGENTS.md` · `CLAUDE.md`, the rule sections of `STATUS.md`, and decisions).
code:
  - apps/web/src/ProjectInfoPage.tsx
  - apps/server/src/routes/rules.ts
  - apps/server/src/mcpRuleDocs.ts
  - apps/server/src/agentRules.ts
mcp: [rules]
---
<!-- ko -->
- 규칙은 에이전트가 이 저장소에서 먼저 읽는 것입니다. 저장소의 `AGENTS.md` · `CLAUDE.md`, `STATUS.md`의 규칙 절(공통 규칙 포함), 그리고 결정(`workbench/decisions/`, 새것부터, 뒤집힌 결정은 흐리게)을 보입니다.
- 규칙 쪽은 읽기만 합니다. 고치려면 저장소의 파일을 고칩니다. 공통 규칙은 설정 › 에이전트 › 공통 규칙에서 고칩니다.
- 지식 라이브러리(에이전트가 쓰는 이름 `_library`)는 프로젝트가 아닙니다. 그래도 지식 화면의 대화가 규칙 · 현황을 물으면(`rules` · `project_status`), 라이브러리 폴더의 `AGENTS.md` · `CLAUDE.md`와 짧은 현황(무엇인지 · 쓸 도구 · 답할 질문과 지시)으로 답합니다(12/2).
### 목적
- 에이전트가 무엇을 읽고 일하는지 사용자가 같은 글로 확인하고 싶습니다.
### 의도
- 규칙의 정본은 저장소의 파일이고, 앱은 그것을 모아 보이기만 합니다.
### 종결 조건
- 사용자는 규칙 쪽을 실제 연구에 쓴다.
- 사용자는 에이전트가 읽는 규칙과 결정을 한 쪽에서 확인한다.
### 범위 밖
- 규칙 쪽에서 규칙을 고치지 않습니다. 고치려면 저장소의 파일을 고칩니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 규칙 쪽은 읽기 전용입니다.
- 에이전트가 읽는 규칙과 같은 글을 보입니다.
### 결정
- **지식 라이브러리의 대화가 규칙 · 현황을 물으면 라이브러리 폴더의 규칙과 짧은 현황으로 답한다. 그 전에는 「등록되지 않은 프로젝트」로 거절했다.** (2026-12-02)
  - 출처: #976
- **공통 규칙은 설정 › 에이전트 아래에서 고친다.** (2026-12-05)
  - 출처: #1044

<!-- en -->
- Rules is what agents read first in this repository. It shows the repository's `AGENTS.md` · `CLAUDE.md`, the rule sections of `STATUS.md` (including the common rules), and decisions (`workbench/decisions/`, newest first, reversed decisions faded).
- The Rules page is read only. To change the rules, edit the files in the repository. The common rules are edited in Settings › Agents › Common rules.
- The knowledge library (agents call it `_library`) is not a project. But when a conversation on the knowledge screen asks for rules or status (`rules` · `project_status`), the app answers with the library folder's `AGENTS.md` · `CLAUDE.md` and a short status (what it is, which tools to use, questions and instructions to answer) (12/2).
### Purpose
- The user wants to check, in the same text, what agents read before they work.
### Intent
- The source of the rules is the repository's files, and the app only gathers and shows them.
### Done when
- The user actually uses the Rules page in the user's research.
- The user checks the rules and decisions that agents read on one page.
### Out of scope
- The Rules page does not edit rules. To change them, edit the files in the repository.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- The Rules page is read only.
- It shows the same text of the rules that agents read.
### Decisions
- **When a conversation in the knowledge library asks for rules or status, answer with the library folder's rules and a short status. Before, it refused with "Project not registered".** (2026-12-02)
  - Source: #976
- **The common rules are edited under Settings › Agents.** (2026-12-05)
  - Source: #1044
