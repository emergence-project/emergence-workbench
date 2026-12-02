---
id: outputs
title: { ko: 작업물, en: Outputs }
summary:
  ko: 작업물은 노트와 원고를 뺀 파일입니다. 대화가 만든 계산 결과 · 데이터 · 그림 · 보고서 · 시안을 건네면 자료 › 작업물에 정사각 카드로 모이고, 판 · 건넨 대화 · 근거로 쓰는 곳이 함께 보입니다.
  en: Outputs are files other than notes and manuscripts. When a conversation hands over a computed result, data, a figure, a report or a mockup, it lands in Materials › Outputs as a square card with its versions, the conversation that made it, and where it is used as evidence.
code:
  - apps/web/src/OutputsPage.tsx
  - apps/web/src/OutputInfo.tsx
  - apps/web/src/OutputPreview.tsx
  - apps/web/src/outputActions.tsx
  - apps/web/src/OutputPromote.tsx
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
- **작업물은 노트와 원고를 뺀 파일입니다.** 대화가 사용자에게 보라고 만든 계산 결과 · 데이터 · 그림 · 보고서 · 시안이 여기 모입니다. 대화 글에 경로만 남기지 않고, 에이전트가 `add_output`으로 건네면 앱이 그 파일을 `workbench/outputs/<날짜>-<이름>/`으로 옮기고(git이 추적하는 파일은 복사) 정보 파일 `output.yaml`을 씁니다. 노트와 원고는 작업물이 아닙니다.

- **어디서 보나.** 왼쪽 사이드바 자료 › 참고 자료 아래 **작업물** 줄과 그 화면. 아직 보지 않은 것이 있으면 줄 오른쪽에 주황 수가 붙습니다. 화면 맨 위에는 개수 · 모든 판의 크기 · git 밖에 둔 수, 그 아래 줄에 상태 요약(기다림만 주황)과 필터(종류 · 상태) · 정렬 · 여럿 고르기가 있습니다.

- **카드.** 정사각 여는 카드가 격자로 놓이고 기다림이 먼저, 그다음 최근 판부터입니다. 미리보기 칸에 그림 · 글 · 표 · 웹 쪽을 줄여 보이고, 칸 위에 판 수와 「이 컴퓨터에만」, 왼쪽 아래에 상태 태그(무채색) 하나가 있습니다. 아래 줄은 종류 · 크기 · 건넨 대화(에이전트 이름, 툴팁에 대화 이름) · 시각입니다. 카드를 누르면 오른쪽 정보 칸에 그 작업물이 열립니다.

- **상태.** 기다림(건넨 뒤 아직 보지 않음, 내 차례) · 확인함 · 쓰임 · 보관. **쓰임**은 파일에 적지 않고 근거에서 계산합니다: 노트 본문이나 흐름 시도의 근거 파일이 `workbench/outputs/<폴더>/<파일>`을 가리키면 쓰임이고, 근거에서 빼면 바로 돌아갑니다. 흐름의 주장 상태처럼 근거가 정본이라 두 곳이 어긋나지 않게 하려는 것입니다.

- **판.** 같은 대화가 같은 이름을 다시 건네면 새 판이 되고 다시 기다림이 됩니다. 폴더에서 직접 고쳐 저장하면 「나」의 새 판이 되고, 기다림이었으면 확인함으로 셉니다. 정보 칸에서 판마다 건넨 이 · 시각을 보고 예전 판을 엽니다.

- **큰 파일.** 10MB가 넘는 파일은 작업물 폴더의 `.gitignore` 한 줄로 git에서 빼고 이 컴퓨터에만 둡니다. 두 컴퓨터 합치기는 바꾸지 않았습니다.

- **보관과 삭제.** 상태를 바꾸고(확인함 · 보관 · 꺼내기) 지우는 것은 사용자만 합니다. 근거로 쓰이는 동안은 보관 · 삭제하지 않습니다. 삭제는 확인 창에서 무엇이 사라지고 무엇이 남는지 보고 누를 때만이고, 앱은 아무것도 저절로 지우지 않습니다. 보관한 지 30일이 넘고 쓰이지 않는 것은 「정리해도 될 것 n개」로 알리기만 합니다.

- **라이브러리로 올리기.** 갈 곳은 둘뿐입니다: **그림**(그림 파일만, 라이브러리 그림에 사본과 이름 · 설명)과 **지식**(그 이름의 개념노트 초안을 만들어 엽니다). 카드 ⋯ 메뉴나 정보 칸의 단추로 열고, 작업물은 그대로 남습니다. 기다림이었으면 확인함으로 셉니다.

- **아직 하지 않은 것.** 에이전트 대화 목록의 「작업물」 받은 편지함과 대화 안 작업물 카드는 다음 업데이트입니다. 라이브러리로 올린 사본은 「쓰임」으로 세지 않습니다.

- 파일 형식은 `docs/repo-format.md` §17, 에이전트 도구는 `docs/agent-mcp.md`입니다.

<!-- en -->
- **Outputs are files other than notes and manuscripts.** Computed results, data, figures, reports and mockups that a conversation made for you to look at gather here. Instead of leaving only a path in the conversation, the agent hands the file over with `add_output`: the app moves it to `workbench/outputs/<date>-<name>/` (a git-tracked file is copied) and writes `output.yaml`. Notes and manuscripts are not outputs.

- **Where.** The **Outputs** row under Materials › References in the left sidebar, and its screen. An orange number on the row counts outputs you have not looked at yet. At the top of the screen: the count, the size of all versions and how many are outside git; below it a state summary (only waiting is orange) with filter (kind, state), sort and select several.

- **Cards.** Square opening cards in a grid, waiting first, then the most recent version. The preview shows a picture, text, a table or a web page in small; on it the number of versions and "This computer only", and at the bottom left one state tag (no colour). The bottom row shows kind, size, the conversation that handed it over (agent name, the conversation title in the tooltip) and time. Click a card to open it in the info panel on the right.

- **States.** Waiting (handed over, not looked at yet: your turn) · Checked · Used · Archived. **Used** is not written in the file; it is computed from the evidence: when a note body or a flow attempt's files point to `workbench/outputs/<folder>/<file>`. Remove it from the evidence and the state goes back at once. As with the state of a flow's claims, the evidence is the source of truth, so the two can never disagree.

- **Versions.** Handing over the same name from the same conversation makes a new version and sets it back to waiting. Edit and save the file in its folder and it becomes a new version by you; if it was waiting it counts as checked. The info panel lists who handed over each version and when, and opens earlier versions.

- **Big files.** A file over 10 MB is kept out of git with one line in the output folder's `.gitignore` and stays on this computer only. Syncing between two computers is unchanged.

- **Archive and delete.** Only you change the state (checked, archive, unarchive) and delete. Outputs used as evidence are not archived or deleted. Deleting happens only when you press it in the confirmation dialog, which says what goes away and what stays; the app never deletes anything on its own. Outputs archived over 30 days ago and not used are only listed as "n could be cleaned up".

- **Add to the library.** There are only two places: **Figure** (image files only: a copy with a name and description in the library figures) and **Knowledge** (creates and opens a concept note draft with that name). Open it from the card's ⋯ menu or the button in the info panel; the output stays where it is, and if it was waiting it counts as checked.

- **Not yet.** The Outputs inbox in the agent conversation list and output cards inside conversations come in a later update. Copies added to the library are not counted as used.

- File format: `docs/repo-format.md` §17. Agent tools: `docs/agent-mcp.md`.
