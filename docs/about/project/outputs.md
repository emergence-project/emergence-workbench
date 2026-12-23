---
id: outputs
card: feature
tier: core
status: active
definition: layout/project
component: 작업물
title: { ko: 작업물, en: Outputs }
goal:
  ko: 사용자는 대화가 건넨 결과 · 데이터 · 그림 · 보고서 · 시안을 한곳에서 판 · 건넨 대화 · 근거 사용처와 함께 보고 정리한다.
  en: The user sees the results, data, figures, reports and mockups that conversations handed over in one place, with their versions, the conversation that made them and where they are used as evidence, and tidies them.
summary:
  ko: 작업물은 노트와 원고를 뺀 파일입니다. 대화가 만든 계산 결과 · 데이터 · 그림 · 보고서 · 시안을 건네면 자료 › 작업물에 모이고, 판 · 건넨 대화 · 근거 사용처가 함께 보입니다.
  en: Outputs are files other than notes and manuscripts. When a conversation hands over a computed result, data, a figure, a report or a mockup, it lands in Materials › Outputs with its versions, the conversation that made it, and where it is used as evidence.
code:
  - apps/web/src/OutputsPage.tsx
  - apps/web/src/OutputsInbox.tsx
  - apps/web/src/OutputChatCards.tsx
  - apps/web/src/OutputInfo.tsx
  - apps/web/src/OutputPreview.tsx
  - apps/web/src/outputActions.tsx
  - apps/web/src/outputsView.ts
  - apps/web/src/styles/outputs.css
  - apps/web/src/api/outputs.ts
  - apps/server/src/outputs.ts
  - apps/server/src/outputUses.ts
  - apps/server/src/routes/outputs.ts
  - apps/server/src/mcpOutputs.ts
  - packages/core/src/contract/outputs.ts
mcp: [list_outputs, add_output]
---
<!-- ko -->
- 작업물은 노트와 원고를 뺀 파일입니다. 대화가 사용자에게 보라고 만든 계산 결과 · 데이터 · 그림 · 보고서 · 시안이 여기 모입니다. 에이전트가 대화 글에 경로만 남기지 않고 `add_output`으로 건네면, 앱이 그 파일을 `workbench/outputs/<날짜>-<이름>/`으로 옮기고(git이 추적하는 파일은 복사) 정보 파일 `output.yaml`을 씁니다.
- 작업물 화면은 개수 · 모든 판의 크기 · git 밖에 둔 수와 상태 요약을 보이고, 파일 · 데이터와 상태로 거르고 정렬하고 여럿을 고릅니다. 아직 보지 않은 것이 있으면 사이드바 줄에 그 수가 주황으로 붙습니다.
- 작업물은 기다림이 먼저, 그다음 최근 판부터 놓입니다. 미리보기는 그림 · 글 · 표 · 웹 쪽을 줄여 보이고, 판 수 · 「이 컴퓨터에만」 · 상태 · 형식(확장자) · 크기 · 건넨 대화 · 시각을 함께 보입니다. 누르면 오른쪽 정보 패널에 열립니다.
- 상태는 기다림(건넨 뒤 아직 보지 않음, 사용자 차례) · 확인함 · 쓰임 · 보관입니다. 쓰임은 파일에 적지 않고 근거에서 계산합니다. 노트 본문이나 흐름 시도의 근거 파일이 `workbench/outputs/<폴더>/<파일>`을 가리키면 쓰임이고, 근거에서 빼면 바로 돌아갑니다. 공용 그림으로 가져온 작업물은 그 그림을 넣은 노트도 쓰임으로 셉니다([작업물을 공용 그림으로 가져오기](#/about/project/outputs-to-library)).
- 같은 대화가 같은 이름을 다시 건네면 새 판이 되고 다시 기다림이 됩니다. 폴더에서 직접 고쳐 저장하면 「나」의 새 판이 되고, 기다림이었으면 확인함으로 셉니다. 정보 패널에서 판마다 건넨 이 · 시각을 보고 예전 판을 엽니다.
- 10MB가 넘는 파일은 작업물 폴더의 `.gitignore` 한 줄로 git에서 빼고 이 컴퓨터에만 둡니다. 두 컴퓨터 합치기는 바꾸지 않았습니다.
- 에이전트 화면의 대화 목록에는 중앙 바로 아래 「작업물」 줄이 있습니다. 모든 프로젝트에서 기다림인 작업물이 있으면 그 수가 주황 「기다림 n」으로 붙습니다. 누르면 가운데에 받은편지함이 열립니다.
- 받은편지함은 모든 프로젝트의 기다림 작업물만 같은 카드로 보이고, 프로젝트 → 건넨 대화 두 단계로 묶습니다. 카드 하단줄에는 크기 대신 곳(프로젝트 이름)이 있고, 누르면 오른쪽 정보 칸에 곳 · 판 · 근거가 열립니다.
  - 프로젝트 묶음의 머리는 이름 · 기다림 수 · 대화 수 · 전체 개수 · 크기와 그 프로젝트의 자료 › 작업물로 가는 링크입니다. 기다림이 있는 프로젝트가 먼저(가장 최근 판의 곳부터) 오고, 기다림이 없는 프로젝트는 접힌 머리 한 줄로 아래에 남습니다.
  - 대화 묶음은 지금 판을 건넨 대화(판의 건넨 이)마다 하나이고, 최근 판부터 놓입니다. 머리는 대화 이름 · 개수 · 최근 판 시각 · 「대화 열기」 · 「모두 확인함」입니다. 「모두 확인함」은 그 묶음의 기다림을 확인함으로 바꾸고, 알림의 되돌리기로 다시 기다림이 됩니다. 프로젝트 통째 확인은 두지 않습니다.
  - 처음에는 맨 위 프로젝트와 그 안 맨 위 대화만 펼칩니다. 접고 편 것은 이 브라우저에 기억합니다. 대화 묶음은 카드 4개까지 보이고, 넘치면 「n개 더 보기」입니다.
- 대화가 `add_output`으로 건넨 작업물은 그 차례의 답 말풍선 안에도 작은 카드로 보입니다. 이 대화가 건넸으므로 하단줄은 형식 · 크기 · 시각입니다. 누르면 그 프로젝트의 자료 › 작업물에서 그 작업물을 고르고 정보 칸을 엽니다. 어느 차례에 건넸는지는 `output.yaml`의 판(건넨 대화 · 시각)에서 찾습니다.
- 상태를 바꾸고(확인함 · 보관 · 꺼내기) 지우는 것은 사용자만 합니다. 근거로 쓰이는 동안은 보관 · 삭제하지 않습니다. 삭제는 무엇이 사라지고 무엇이 남는지 보이는 확인 창에서 누를 때만이고, 앱은 아무것도 저절로 지우지 않습니다. 보관한 지 30일이 넘고 쓰이지 않는 것은 「정리해도 될 것 n개」로 알리기만 합니다.
- 파일 형식은 `docs/repo-format.md` §17, 에이전트 도구는 `docs/agent-mcp.md`입니다.
### 목적
- 대화가 만든 결과 파일이 대화 글의 경로로만 남으면, 나중에 찾고 판을 구별하고 정리하기 어렵습니다.
### 의도
- 대화가 건넨 파일을 한곳에 모으고, 어디에 근거로 쓰였는지는 근거에서 계산해 두 곳이 어긋나지 않게 합니다.
### 종결 조건
- 사용자는 작업물을 실제 연구에 쓴다.
- 사용자는 에이전트 대화 목록의 「작업물」 받은 편지함과 대화 안 작업물 카드에서 작업물을 본다.
- 사용자는 근거로 쓰인 작업물이 「쓰임」으로 바뀌고, 근거에서 빼면 돌아가는 것을 본다.
### 범위 밖
- 노트와 원고는 작업물이 아닙니다.
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 쓰임은 파일에 적지 않고 근거에서 계산합니다. 흐름의 주장 상태처럼 근거가 정본입니다.
- 앱은 아무것도 저절로 지우지 않습니다. 근거로 쓰이는 동안은 보관 · 삭제하지 않습니다.
- 두 컴퓨터 합치기는 작업물 때문에 바꾸지 않습니다.
### 결정
- **대화가 건넨 결과 · 데이터 · 그림 · 보고서를 자료 › 작업물에서 판 · 근거와 함께 보고 정리한다.** (2026-12-02)
  - 까닭: 쓰임은 근거가 정본이라, 두 곳이 어긋나지 않게 계산한다.
  - 출처: #993
- **에이전트 대화 목록의 「작업물」 받은 편지함과 대화 안 작업물 카드는 다음 업데이트로 미룬다.** (2026-12-02)
  - 출처: #993
- **에이전트 대화 목록의 「작업물」 줄 · 받은편지함과 대화 안 작업물 카드를 만든다(12/2 시안 F 안 A).** (2026-12-08)
  - 까닭: 관리는 프로젝트마다 하고, 받은편지함은 기다림만 모아 사용자 차례를 한곳에서 본다. 앱 작업물(시안 · 앱 보고서)은 `add_output`이 프로젝트만 받아 빼 둔다.
- **작업물은 파일(사람이 보는 결과)과 데이터(다시 계산에 쓰는 결과)로 나누고, 갈래와 형식은 앱이 확장자로 정한다(사용자 결정). 카드는 종류 대신 확장자를 보인다.** (2026-12-09)
  - 까닭: 옛 종류(그림 · 데이터 · 보고서 · 시안)는 형식과 목적이 섞여, 같은 pdf가 보고서도 그림도 됐다. 옛 `kind`는 읽기만 한다.
- **작업물 화면 · 정보 패널 · 받은편지함에서 「라이브러리로 올리기」를 뺀다. 라이브러리가 그림 형식 작업물을 가져온다(사용자 결정, 「작업물을 공용 그림으로 가져오기」).** (2026-12-09)
- **받은편지함을 프로젝트 → 건넨 대화 두 단계로 묶고, 아래 「곳마다 관리」 줄을 프로젝트 묶음의 머리로 합친다(사용자 결정, 12/20 시안 A2). 프로젝트의 자료 › 작업물 화면은 묶지 않는다.** (2026-12-20)
  - 까닭: 대화 하나가 문제 하나를 맡아 작업물 수십 개를 건네면, 펼친 카드로는 어느 대화의 결과인지 보이지 않는다. 흐름 · 날짜로 묶으면 실제 기다림 80개가 모두 한 묶음이 됐다(근거로 쓰인 것이 없고, 모두 같은 날).
  - 다시 볼 때: 작업물이 근거로 쓰여 흐름별로 보는 편이 낫거나, 프로젝트 화면에서도 대화별로 보고 싶을 때.
  - 출처: 12/20 시안 카드(사용자가 A2를 고름)

<!-- en -->
- Outputs are files other than notes and manuscripts. Computed results, data, figures, reports and mockups that a conversation made for the user to look at gather here. When an agent hands a file over with `add_output` instead of leaving only a path in the conversation, the app moves it to `workbench/outputs/<date>-<name>/` (a git-tracked file is copied) and writes the info file `output.yaml`.
- The Outputs screen shows the count, the size of all versions, how many are outside git and a state summary, and the user filters by file or data and by state, sorts, and selects several. When there are outputs the user has not looked at yet, their number shows in orange on the sidebar row.
- Outputs are ordered waiting first, then by the most recent version. The preview shows a picture, text, a table or a web page in small, together with the number of versions, "This computer only", the state, the format (file extension), the size, the conversation that handed it over and the time. Click one to open it in the info panel on the right.
- The states are Waiting (handed over, not looked at yet: the user's turn), Checked, Used and Archived. Used is not written in the file; it is computed from the evidence. When a note body or a flow attempt's evidence files point to `workbench/outputs/<folder>/<file>`, it is Used, and when the user removes it from the evidence the state goes back at once. For an output imported as a shared figure, notes that embed that figure count as uses too ([Importing outputs as shared figures](#/about/project/outputs-to-library)).
- Handing over the same name from the same conversation makes a new version and sets it back to Waiting. Edit and save the file in its folder and it becomes a new version by "Me"; if it was Waiting, it counts as Checked. The info panel lists who handed over each version and when, and opens earlier versions.
- A file over 10 MB is kept out of git with one line in the output folder's `.gitignore` and stays on this computer only. Syncing between two computers is unchanged.
- In the agent screen's conversation list, an "Outputs" row sits right under Central. When outputs are waiting in any project, their number shows in orange as "Waiting n". Click it to open the inbox in the center.
- The inbox shows only the waiting outputs of every project, with the same cards, grouped in two levels: project, then the conversation that handed them over. The card's bottom row shows the place (the project name) instead of the size, and clicking a card opens its place, versions and evidence in the info panel on the right.
  - A project group's header shows the name, the waiting count, the number of conversations, the total number, the size and a link to that project's Materials › Outputs. Projects with waiting outputs come first (the one with the most recent version first); projects with nothing waiting stay below as one folded header row.
  - There is one conversation group per conversation that handed over the current version (the version's "by"), most recent version first. Its header shows the conversation name, the count, the time of the latest version, "Open conversation" and "Mark all checked". "Mark all checked" sets the group's waiting outputs to Checked, and Undo in the notice sets them back to Waiting. There is no way to check a whole project at once.
  - At first only the top project and its top conversation are open. This browser remembers what the user folded and opened. A conversation group shows up to 4 cards, then "Show n more".
- Outputs a conversation handed over with `add_output` also show as small cards inside that turn's answer bubble. As this conversation handed them over, the bottom row shows format, size and time. Click one to pick it in that project's Materials › Outputs and open the info panel. Which turn handed it over is found from the versions in `output.yaml` (the handing conversation and the time).
- Only the user changes the state (Checked, Archive, Unarchive) and deletes. Outputs used as evidence are not archived or deleted. Deleting happens only when the user presses it in a confirmation dialog that says what goes away and what stays, and the app never deletes anything on its own. Outputs archived over 30 days ago and not used are only listed as "n could be cleaned up".
- File format: `docs/repo-format.md` §17. Agent tools: `docs/agent-mcp.md`.
### Purpose
- When result files a conversation made stay only as paths in the conversation, it is hard later to find them, tell versions apart and tidy them.
### Intent
- Gather the files conversations hand over in one place, and compute where they are used from the evidence, so the two can never disagree.
### Done when
- The user actually uses outputs in the user's research.
- The user sees outputs in the Outputs inbox of the agent conversation list and in output cards inside conversations.
- The user sees an output turn Used when it is used as evidence, and turn back when it is removed from the evidence.
### Out of scope
- Notes and manuscripts are not outputs.
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- Used is not written in the file; it is computed from the evidence. As with the state of a flow's claims, the evidence is the source of truth.
- The app never deletes anything on its own. Outputs used as evidence are not archived or deleted.
- Syncing between two computers does not change because of outputs.
### Decisions
- **See and tidy the results, data, figures and reports conversations hand over in Materials › Outputs, with versions and evidence.** (2026-12-02)
  - Why: Used comes from the evidence as the source of truth, so it is computed and the two cannot disagree.
  - Source: #993
- **The Outputs inbox in the agent conversation list and output cards inside conversations wait for a later update.** (2026-12-02)
  - Source: #993
- **Build the "Outputs" row and inbox in the agent conversation list and the output cards inside conversations (12/2 mockup F, option A).** (2026-12-08)
  - Why: management stays per project, and the inbox gathers only waiting outputs so the user sees their turn in one place. App outputs (mockups, app reports) are left out because `add_output` only takes projects.
- **Outputs are split into files (results a person looks at) and data (results reused in computation), and the app sets the group and the format from the file extension (user decision). Cards show the extension instead of the kind.** (2026-12-09)
  - Why: the old kinds (figure, data, report, mockup) mixed format and purpose, so the same pdf was a report or a figure. The old `kind` is only read.
- **The Outputs screen, the Info panel and the inbox no longer have "Add to the library". The library imports figure outputs instead (user decision, see "Importing outputs as shared figures").** (2026-12-09)
- **Group the inbox in two levels, project then the conversation that handed the outputs over, and fold the "Manage per place" rows into the project group headers (user decision, 12/20 mockup A2). The project's Materials › Outputs screen stays ungrouped.** (2026-12-20)
  - Why: when one conversation takes one problem and hands over dozens of outputs, a flat card grid does not show which conversation made what. Grouping by flow or by date put all 80 real waiting outputs in one group (none was used as evidence, and all were from the same day).
  - Revisit when: outputs get used as evidence so that grouping by flow works better, or the user wants conversation groups on the project screen too.
  - Source: 12/20 mockup card (the user chose A2)
