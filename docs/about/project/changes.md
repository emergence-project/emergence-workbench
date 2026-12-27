---
id: changes
card: feature
tier: core
status: done
definition: layout/project
component: 프로젝트 정보
title: { ko: 변경사항, en: Changes }
goal:
  ko: 사용자는 마지막으로 본 뒤 프로젝트에서 바뀐 것과, 에이전트마다 그것을 받았는지를 한 목록에서 본다.
  en: The user sees in one list what changed in a project since they last looked, and whether each agent has fetched it.
summary:
  ko: 「프로젝트 정보」의 변경사항은 사용자가 마지막으로 본 뒤 바뀐 것을 노트 · 흐름 · 작업 · 기록 · 파일마다 한 줄로 묶고, 에이전트마다 받았는지 보입니다.
  en: Changes in "Project info" groups what changed since the user last looked, one line per note, flow, task, records or file, and shows whether each agent has fetched it.
code:
  - apps/web/src/ChangesPage.tsx
  - apps/server/src/changes.ts
  - apps/server/src/routes/changes.ts
  - apps/server/src/mcpChanges.ts
  - apps/web/src/api/changes.ts
mcp: [changes_since]
---
<!-- ko -->
- 변경사항은 사용자가 이 쪽을 마지막으로 연 뒤 이 프로젝트에서 바뀐 것입니다(10/27). 새 커밋(다른 컴퓨터에서 올린 것도 받은 뒤에는)과 이 컴퓨터에서 아직 커밋하지 않은 고침(「커밋 안 됨」)을 노트 · 흐름 · 작업 · 기록 · 파일 이름으로 한 줄씩 묶습니다.
- 줄마다 변경사항 · 작성자 · 작성일시(여러 날이면 「10/26 – 10/27」)와, 에이전트(Claude · Codex)가 그 목록을 받았는지를 보입니다. 에이전트가 MCP `changes_since`로 이 목록을 받았으면 받음, 아직이면 아직입니다.
- 기준은 사용자, 에이전트마다, Claude는 계정마다 따로이고, 받을 때마다 옮겨 갑니다. 처음에는 7일 전부터 보입니다.
- 다른 컴퓨터에서 커밋하지 않은 것은 보이지 않습니다. 그래서 맨 위 줄에 이 컴퓨터 이름을 적습니다.
- 쪽을 열면 사용자의 기준이 그때로 옮겨 홈 카드의 「변경사항 N」이 사라집니다. 쪽을 보는 동안에는 처음 연 기준으로 계속 보입니다.
- 이름을 바꾼 파일은 새 이름 한 줄로 보이고, 작업의 실행 기록은 그 작업의 줄에 모읍니다(실행 기록만 바뀌면 「고침」). 노트의 그림이나 흐름의 시도만 더하거나 지워도 그 노트 · 흐름은 「고침」입니다(12/27). 프로젝트 폴더가 git 저장소가 아니거나 git이 기록을 읽지 못하면 「변경사항이 없습니다」 대신 알 수 없다고 적고, 기준을 옮기지 않습니다.
- 이름을 누르면 그 노트 · 흐름 · 작업 · 기록 · 파일로 갑니다.
### 목적
- 다른 컴퓨터나 에이전트가 프로젝트에서 무엇을 바꿨는지, 사용자가 마지막으로 본 뒤를 기준으로 알고 싶습니다.
### 의도
- 사용자와 에이전트가 각자 마지막으로 본 때를 기준으로 같은 변경 목록을 받습니다.
### 종결 조건
- 사용자는 변경사항을 실제 연구에 쓴다.
- 사용자는 에이전트마다 변경 목록을 받았는지 본다.
### 범위 밖
- 다른 컴퓨터에서 커밋하지 않은 고침은 보이지 않습니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 기준은 사용자 · 에이전트 · Claude 계정마다 따로 둡니다.
- 쪽을 보는 동안에는 처음 연 기준으로 보입니다.
### 결정
- **프로젝트 정보에 변경사항을 둔다. 마지막으로 본 뒤 바뀐 것과 에이전트가 본 것을 보인다.** (2026-10-27)
  - 출처: #272

<!-- en -->
- Changes is what changed in this project since the user last opened this page (10/27). New commits (also from the other computer, once pulled) and edits on this computer not committed yet ("Not committed") are grouped one line each by note, flow, task, records or file name.
- Each line shows the change, the author, the time (a range such as "10/26 – 10/27" over several days), and whether each agent (Claude · Codex) has fetched the list. When an agent has fetched this list with MCP `changes_since` it shows fetched, and until then not yet.
- The user, each agent, and each Claude account have separate baselines, and a baseline moves on every fetch. The first look goes back 7 days.
- Uncommitted edits on another computer are not visible. So the top line names this computer.
- Opening the page moves the user's baseline to now, so "Changes N" on the Home card goes away. While the user looks at the page, it keeps showing the list from when the user opened it.
- A renamed file shows as one line under its new name, and a task's run record is grouped into the line of that task ("Edited" when only the run record changed). A note or flow also shows "Edited" when only its pictures or attempts were added or deleted (12/27). When the project folder is not a git repository, or git cannot read its history, the page says that changes are unknown, not that nothing changed, and the baseline does not move.
- Click a name to go to that note, flow, task, records or file.
### Purpose
- The user wants to know what another computer or an agent changed in a project since the user last looked.
### Intent
- The user and the agents each get the same list of changes, counted from when each of them last looked.
### Done when
- The user actually uses Changes in the user's research.
- The user sees whether each agent has fetched the list of changes.
### Out of scope
- Uncommitted edits on another computer are not visible.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Keep separate baselines for the user, each agent and each Claude account.
- While the user looks at the page, it shows the list from when the user opened it.
### Decisions
- **Add Changes to Project info. It shows what changed since the user last looked and what agents have seen.** (2026-10-27)
  - Source: #272
