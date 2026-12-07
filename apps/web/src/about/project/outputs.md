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
- 작업물 화면은 개수 · 모든 판의 크기 · git 밖에 둔 수와 상태 요약을 보이고, 종류 · 상태로 거르고 정렬하고 여럿을 고릅니다. 아직 보지 않은 것이 있으면 사이드바 줄에 그 수가 주황으로 붙습니다.
- 작업물은 기다림이 먼저, 그다음 최근 판부터 놓입니다. 미리보기는 그림 · 글 · 표 · 웹 쪽을 줄여 보이고, 판 수 · 「이 컴퓨터에만」 · 상태 · 종류 · 크기 · 건넨 대화 · 시각을 함께 보입니다. 누르면 오른쪽 정보 패널에 열립니다.
- 상태는 기다림(건넨 뒤 아직 보지 않음, 사용자 차례) · 확인함 · 쓰임 · 보관입니다. 쓰임은 파일에 적지 않고 근거에서 계산합니다. 노트 본문이나 흐름 시도의 근거 파일이 `workbench/outputs/<폴더>/<파일>`을 가리키면 쓰임이고, 근거에서 빼면 바로 돌아갑니다.
- 같은 대화가 같은 이름을 다시 건네면 새 판이 되고 다시 기다림이 됩니다. 폴더에서 직접 고쳐 저장하면 「나」의 새 판이 되고, 기다림이었으면 확인함으로 셉니다. 정보 패널에서 판마다 건넨 이 · 시각을 보고 예전 판을 엽니다.
- 10MB가 넘는 파일은 작업물 폴더의 `.gitignore` 한 줄로 git에서 빼고 이 컴퓨터에만 둡니다. 두 컴퓨터 합치기는 바꾸지 않았습니다.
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
- 2026-12-02 대화가 건넨 결과 · 데이터 · 그림 · 보고서를 자료 › 작업물에서 판 · 근거와 함께 보고 정리한다(#993). 까닭: 쓰임은 근거가 정본이라, 두 곳이 어긋나지 않게 계산한다.
- 2026-12-02 에이전트 대화 목록의 「작업물」 받은 편지함과 대화 안 작업물 카드는 다음 업데이트로 미룬다(#993).

<!-- en -->
- Outputs are files other than notes and manuscripts. Computed results, data, figures, reports and mockups that a conversation made for the user to look at gather here. When an agent hands a file over with `add_output` instead of leaving only a path in the conversation, the app moves it to `workbench/outputs/<date>-<name>/` (a git-tracked file is copied) and writes the info file `output.yaml`.
- The Outputs screen shows the count, the size of all versions, how many are outside git and a state summary, and the user filters by kind and state, sorts, and selects several. When there are outputs the user has not looked at yet, their number shows in orange on the sidebar row.
- Outputs are ordered waiting first, then by the most recent version. The preview shows a picture, text, a table or a web page in small, together with the number of versions, "This computer only", the state, the kind, the size, the conversation that handed it over and the time. Click one to open it in the info panel on the right.
- The states are Waiting (handed over, not looked at yet: the user's turn), Checked, Used and Archived. Used is not written in the file; it is computed from the evidence. When a note body or a flow attempt's evidence files point to `workbench/outputs/<folder>/<file>`, it is Used, and when the user removes it from the evidence the state goes back at once.
- Handing over the same name from the same conversation makes a new version and sets it back to Waiting. Edit and save the file in its folder and it becomes a new version by "Me"; if it was Waiting, it counts as Checked. The info panel lists who handed over each version and when, and opens earlier versions.
- A file over 10 MB is kept out of git with one line in the output folder's `.gitignore` and stays on this computer only. Syncing between two computers is unchanged.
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
- 2026-12-02 See and tidy the results, data, figures and reports conversations hand over in Materials › Outputs, with versions and evidence (#993). Reason: Used comes from the evidence as the source of truth, so it is computed and the two cannot disagree.
- 2026-12-02 The Outputs inbox in the agent conversation list and output cards inside conversations wait for a later update (#993).
