---
id: rules
card: feature
tier: core
status: done
definition: layout/project
component: 프로젝트 정보
title: { ko: 규칙, en: Rules }
goal:
  ko: 사용자는 에이전트가 이 저장소에서 읽는 규칙과 결정을 한 쪽에서 보고, 지침 파일을 고치고 잠근다.
  en: The user sees on one page the rules and decisions that agents read in this repository, and edits and locks the guidance files.
summary:
  ko: 「프로젝트 정보」의 규칙은 에이전트가 이 저장소에서 읽는 것(`AGENTS.md` · `CLAUDE.md`, `workbench/rules/`, `STATUS.md`의 규칙 절, 결정)을 보입니다. 사용자는 지침 파일을 탭으로 열어 고치고 잠급니다.
  en: Rules in "Project info" shows what agents read in this repository (`AGENTS.md` · `CLAUDE.md`, `workbench/rules/`, the rule sections of `STATUS.md`, and decisions). The user opens a guidance file in a tab to edit and lock it.
code:
  - apps/web/src/ProjectInfoPage.tsx
  - apps/web/src/GuideFile.tsx
  - apps/server/src/guideFiles.ts
  - apps/server/src/routes/rules.ts
  - apps/server/src/mcpRuleDocs.ts
  - apps/server/src/agentRules.ts
mcp: [rules]
---
<!-- ko -->
- 규칙은 에이전트가 이 저장소에서 읽는 것입니다. 저장소의 `AGENTS.md` · `CLAUDE.md`, `STATUS.md`의 규칙 절(공통 규칙 포함), 프로젝트 규칙(`workbench/rules/`), 그리고 결정(`workbench/decisions/`, 새것부터, 뒤집힌 결정은 흐리게)을 보입니다.
- 왼쪽 목록의 「규칙」을 누르면 그 아래에 지침 파일(`AGENTS.md` · `CLAUDE.md` · `workbench/rules/`의 파일)이 펼쳐집니다. 파일을 누르면 가운데 탭으로 엽니다(12/23).
- 지침 파일의 탭에서 연필을 누르면 원문을 고칩니다. 머리말은 보이지 않고 그대로 남습니다. 그 사이 바깥에서 파일이 바뀌었으면 저장하지 않고 알립니다. 저장하지 않은 글은 앱을 새로 고치기 전까지 남습니다.
- 「잠그기」를 켜면 파일 머리말에 `locked: true`를 적고, 풀기 전에는 앱에서 고치지 않습니다. 고치기와 잠금은 사용자만 합니다. 에이전트의 요청은 거절합니다.
- 잠금은 아직 셸 명령과 앱 밖 에이전트의 쓰기를 미리 막지 못합니다. 바뀐 것은 `agent:check`가 알립니다.
- 공통 규칙은 설정 › 에이전트 › 공통 규칙에서 고칩니다. 「규칙」 아래의 「공통 규칙」 줄이 그리로 갑니다.
- 지식 라이브러리(에이전트가 쓰는 이름 `_library`)는 프로젝트가 아닙니다. 그래도 지식 화면의 대화가 규칙 · 현황을 물으면(`rules` · `project_status`), 라이브러리 폴더의 `AGENTS.md` · `CLAUDE.md`와 짧은 현황(무엇인지 · 쓸 도구 · 답할 질문과 지시)으로 답합니다(12/2).
### 목적
- 에이전트가 무엇을 읽고 일하는지 사용자가 같은 글로 확인하고, 그 자리에서 고치고 싶습니다.
### 의도
- 규칙의 정본은 저장소의 파일입니다. 앱은 그것을 모아 보이고, 고친 글을 그 파일에 바로 씁니다.
### 종결 조건
- 사용자는 규칙 쪽을 실제 연구에 쓴다.
- 사용자는 에이전트가 읽는 규칙과 결정을 한 쪽에서 확인한다.
### 범위 밖
- 결정과 `STATUS.md`의 규칙 절은 고치지 않습니다. 결정을 뒤집을 때는 새 결정을 씁니다.
- 지침 파일을 만들거나 옮기거나 지우지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 지침 파일을 고치고 잠그는 것은 사용자만 합니다.
- 바깥에서 바뀐 지침 파일을 덮어쓰지 않습니다.
- 에이전트가 읽는 규칙과 같은 글을 보입니다.
### 결정
- **지식 라이브러리의 대화가 규칙 · 현황을 물으면 라이브러리 폴더의 규칙과 짧은 현황으로 답한다. 그 전에는 「등록되지 않은 프로젝트」로 거절했다.** (2026-12-02)
  - 출처: #976
- **공통 규칙은 설정 › 에이전트 아래에서 고친다.** (2026-12-05)
  - 출처: #1044
- **규칙 쪽에서 지침 파일을 고치고 잠근다. 그 전에는 읽기 전용이었다. 잠금은 앱 저장소의 보호 목록이 아니라 노트와 같은 `locked: true`로 한다.** (2026-12-23)
  - 까닭: 사용자가 지침을 앱에서 고치고 싶어 했다. 보호 목록은 앱을 고치는 대화에만 듣고, `locked: true`는 노트와 `agent:check`가 이미 쓴다.
  - 다시 볼 때: 잠근 지침이 앱 밖에서 자주 바뀔 때.
  - 출처: 피드백 12/13 19:34, 명세 126

<!-- en -->
- Rules is what agents read in this repository. It shows the repository's `AGENTS.md` · `CLAUDE.md`, the rule sections of `STATUS.md` (including the common rules), project rules (`workbench/rules/`), and decisions (`workbench/decisions/`, newest first, reversed decisions faded).
- Clicking "Rules" in the left list opens the guidance files under it (`AGENTS.md`, `CLAUDE.md` and the files in `workbench/rules/`). Clicking a file opens it in a center tab (12/23).
- The pencil in a guidance file's tab edits the source. The front matter is not shown and stays as it is. If the file changed elsewhere in the meantime, the app does not save and says so. Unsaved text stays until the app is reloaded.
- "Lock" writes `locked: true` in the front matter, and the app does not edit the file until it is unlocked. Only the user edits and locks. Requests from agents are refused.
- The lock does not yet stop writes by shell commands or by agents outside the app beforehand. `agent:check` reports such changes.
- The common rules are edited in Settings › Agents › Common rules. The "Common rules" row under "Rules" goes there.
- The knowledge library (agents call it `_library`) is not a project. But when a conversation on the knowledge screen asks for rules or status (`rules` · `project_status`), the app answers with the library folder's `AGENTS.md` · `CLAUDE.md` and a short status (what it is, which tools to use, questions and instructions to answer) (12/2).
### Purpose
- The user wants to check, in the same text, what agents read before they work, and to edit it right there.
### Intent
- The source of the rules is the repository's files. The app gathers and shows them, and writes edits straight to those files.
### Done when
- The user actually uses the Rules page in the user's research.
- The user checks the rules and decisions that agents read on one page.
### Out of scope
- Decisions and the rule sections of `STATUS.md` are not edited here. To reverse a decision, write a new one.
- The app does not create, move or delete guidance files.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Only the user edits and locks guidance files.
- A guidance file changed elsewhere is not overwritten.
- It shows the same text of the rules that agents read.
### Decisions
- **When a conversation in the knowledge library asks for rules or status, answer with the library folder's rules and a short status. Before, it refused with "Project not registered".** (2026-12-02)
  - Source: #976
- **The common rules are edited under Settings › Agents.** (2026-12-05)
  - Source: #1044
- **Guidance files are edited and locked from the Rules page. Before, it was read only. The lock is `locked: true`, the same as for notes, not the app repository's protected list.** (2026-12-23)
  - Why: the user wanted to edit guidance in the app. The protected list only applies to conversations that change the app, while notes and `agent:check` already use `locked: true`.
  - Revisit when: locked guidance often changes outside the app.
  - Source: feedback 12/13 19:34, spec 126
