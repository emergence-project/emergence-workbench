---
id: status
card: feature
tier: core
status: done
definition: layout/project
component: 프로젝트 정보
title: { ko: 현황, en: Status }
goal:
  ko: 사용자는 에이전트가 읽는 것과 같은 프로젝트 현황(자기 차례 · 작업 · 노트 상태 · 최근 기록)을 한 쪽에서 본다.
  en: The user sees on one page the same project status that agents read (their turn, tasks, note states, recent journal).
summary:
  ko: 「프로젝트 정보」의 현황은 에이전트가 `STATUS.md`와 MCP로 읽는 것과 같은 내용을 칸으로 나눠 보입니다. 맨 위에 동기화 상태가 있습니다.
  en: Status in "Project info" shows, in sections, the same content agents read in `STATUS.md` and over MCP. The sync state is at the top.
code:
  - apps/web/src/ProjectInfoPage.tsx
  - apps/web/src/statusBody.ts
  - apps/server/src/agentStatus.ts
mcp: [project_status]
---
<!-- ko -->
- 현황 맨 위는 동기화 줄입니다(10/28). GitHub와 같은지, 커밋 안 한 변경 수, 언제 확인했는지를 보이고, 설정 › 저장소로 가는 길이 있습니다(12/23).
- 그 아래는 에이전트가 `STATUS.md`와 MCP로 읽는 것과 같은 내용을 칸으로 나눈 것입니다.
  - 내 차례: 판단을 기다리는 작업 · 에이전트가 물은 기록입니다. 수는 결정 필요 · 확인만으로 나뉘고, 완료 조건을 통과한 작업은 「확인만」 줄로 그 자리에서 승인합니다(11/23). 머리의 「확인만 모두 승인」은 확인만 작업을 한꺼번에 승인합니다(12/27).
  - 작업 수, 주제마다 노트 상태별 수, 최근 7일 기록입니다.
  - 줄을 누르면 그 작업 · 흐름 · 기록이나 주제로 갑니다.
- 「원문 보기」는 `STATUS.md`의 글을 보입니다. 그 가운데 규칙 절(공통 규칙 · 폴더와 편집 규칙 · 프로젝트 규칙)은 여기서 빼고 규칙 쪽에 보입니다.
- 원문의 목표 아래에는 「기본 소개」 줄(성격 · 분야 · 진행 상태 · 시작일)이 있고, 에이전트도 MCP의 현황 요약에서 이 줄을 읽습니다(12/23). `STATUS.md` 파일에는 쓰지 않습니다. 성격 · 분야 · 진행 상태는 컴퓨터마다의 설정이라, 파일에 쓰면 두 컴퓨터가 파일을 번갈아 바꾸기 때문입니다.
- 진행 중인 흐름이 있으면 원문에 「흐름」 절(흐름마다 질문 · 시도 수와 한도 · 다음 후보)이 함께 실리고, 흐름은 읽기만 한다는 안내가 붙습니다.
- 현황의 「내 차례」 수는 사이드바 기록 줄의 수와 같습니다(11/21).
### 목적
- 사용자와 에이전트가 같은 프로젝트 현황을 보아야, 누가 무엇을 할 차례인지 어긋나지 않습니다.
### 의도
- 에이전트가 읽는 `STATUS.md`와 같은 내용을 사용자도 칸으로 나누어 보고, 그 자리에서 다음 일로 갑니다.
### 종결 조건
- 사용자는 현황을 실제 연구에 쓴다.
- 사용자는 확인만 남은 작업을 현황에서 바로 승인한다.
- 사용자는 현황의 내 차례 수와 사이드바 기록 줄의 수가 같은 것을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 현황은 에이전트가 `STATUS.md`와 MCP로 읽는 것과 같은 내용입니다. 한쪽만 바꾸지 않습니다.
- 내 차례 수는 사이드바 기록 줄의 수와 같은 계산을 씁니다.
### 결정
- **현황 맨 위에 동기화 상태를 둔다.** (2026-10-28)
  - 출처: #296
- **동기화하기는 저장소 표로 옮기고, 현황에는 그리로 가는 길만 둔다.** (2026-10-31)
  - 출처: #348. 표는 12/23에 레일에서 설정 › 저장소로 옮겼다.
- **현황의 「내 차례」가 사이드바 기록 줄의 수와 같게 한다.** (2026-11-21)
  - 출처: #605
- **내 차례를 결정 필요 · 확인만 두 묶음으로 나누고, 확인만은 그 자리에서 승인한다.** (2026-11-23)
  - 출처: #670

<!-- en -->
- The top of Status is the sync line (10/28). It shows whether the project matches GitHub, the count of uncommitted changes and when it was checked, with a way to Settings › Repositories (12/23).
- Below it, Status splits into sections the same content that agents read in `STATUS.md` and over MCP.
  - Your turn: tasks waiting for the user's decision and records agents asked. The count splits into needs a decision and confirm only, and a task that passed its done condition is a "Confirm only" row that the user approves right there (11/23). "Approve all confirm-only" in the heading approves all confirm-only tasks at once (12/27).
  - The task count, note counts by status for each topic, and the last 7 days of journal.
  - Click a row to go to that task, flow, record or topic.
- "Show the text agents read" shows the `STATUS.md` text. Its rule sections (common rules, folder and editing rules, project rules) are left out here and shown on the Rules page.
- Under the goal, this text has a basic intro line (kind, fields, progress status, start date), and agents read the same line in the status summary over MCP (12/23). It is not written to the `STATUS.md` file. Kind, fields and progress status are settings of each computer, so two computers would keep changing the file in turn.
- When a flow is open, the text also carries a "Flow" section (per flow: the question, attempts used and the limit, the next candidate), with a note that flows are read-only.
- The "Your turn" count of Status is the same as the count on the Records row of the sidebar (11/21).
### Purpose
- The user and the agents must see the same project status, so that whose turn it is never differs.
### Intent
- The user sees the same content as the `STATUS.md` that agents read, in sections, and goes to the next piece of work from there.
### Done when
- The user actually uses Status in the user's research.
- The user approves a confirm-only task right in Status.
- The user sees that the Your turn count in Status is the same as the count on the Records row of the sidebar.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Status is the same content that agents read in `STATUS.md` and over MCP. Do not change only one side.
- The Your turn count uses the same calculation as the count on the Records row of the sidebar.
### Decisions
- **Put the sync state at the top of Status.** (2026-10-28)
  - Source: #296
- **Sync moves to the repositories table, and Status keeps only a way there.** (2026-10-31)
  - Source: #348. The table moved from the rail to Settings › Repositories on 12/23.
- **The "Your turn" of Status matches the count on the Records row of the sidebar.** (2026-11-21)
  - Source: #605
- **Split Your turn into needs a decision and confirm only, and approve confirm-only items right there.** (2026-11-23)
  - Source: #670
