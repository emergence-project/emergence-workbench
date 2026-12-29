---
area: [자료, 화면]
goal: 없음
summary: "설정에 「작업물」 쪽을 두어, 에이전트가 만드는 형식과 작업물이 열리는 곳을 형식마다 고릅니다."
---
# 163 작업물의 형식을 설정 한 쪽에서 관리한다

## 1. 목표
사용자는 보고서 · 표 · 그림 · 슬라이드를 어떤 형식으로 받을지, 받은 작업물이 어디에서 열릴지 한 쪽에서 정한다.

## 2. 배경
지금은 에이전트가 형식을 그때그때 고르고, 사용자는 대화마다 형식을 다시 말해야 한다. 작업물을 누르면 늘 앱에서 열린다. 다른 앱에서 일하는 형식도 연 뒤에 단추를 한 번 더 눌러야 한다. 앱이 형식마다 무엇을 할 수 있는지 보이는 곳도 없다.

## 3. 변경
- 설정 › 연구의 「문서」 아래에 「작업물」 쪽을 더한다.
- 「에이전트가 만드는 형식」에서 보고서 · 표 · 그림 · 슬라이드의 형식을 고른다. 처음 값은 모두 「에이전트에게 맡김」이고, 지금과 같다.
- 만드는 형식 넷은 프로젝트마다 다르게 고를 수 있다. 프로젝트 수정 창에서 고르고, 처음 값은 「앱 설정을 따름」이다.
- 에이전트는 대화에서 한 말, 프로젝트의 지침, 프로젝트의 값, 앱 설정의 차례로 따른다.
- 「여는 곳」에서 형식의 묶음마다 「앱에서 열기」와 「다른 앱으로 열기」를 고른다. 처음 값은 「앱에서 열기」다.
- 「다른 앱으로 열기」는 앱이 도는 컴퓨터에서만 듣는다. 폰과 다른 기기에서는 늘 앱에서 연다.
- 다른 앱으로 열 수 있는 형식에 tikz · tsv · json · jsonl · h5 · hdf5 · nc · parquet · npz · npy · ipynb를 더한다. 코드 파일은 여는 순간 실행될 수 있어 넣지 않는다.

## 4. 정할 것
없음.

## 5. 위험
웹 쪽을 다른 앱으로 열면 브라우저가 열고, 앱이 하던 바깥 연결 막기가 없다. 그 줄에 이 말을 적는다. 고위험 파일과 잠긴 글은 고치지 않는다.

## 6. 확인할 것
표를 csv로 정한 뒤 새 대화에 표를 부탁해 csv가 오는지 본다. 표를 「다른 앱으로 열기」로 바꾼 뒤 카드를 눌러 본다.

## 7. 작업 계획
- PR 1: 「작업물」 쪽과 여는 곳
- PR 2: 에이전트가 만드는 형식

PR 1은 설정의 쪽, 값의 저장, 카드 누르기, 다른 앱으로 여는 형식의 목록을 맡는다. PR 2는 앱과 프로젝트의 형식 고르기와 에이전트에게 알리는 글을 맡는다. 「에이전트가 만드는 형식」은 PR 2에서 화면에 나온다.

에이전트가 만드는 형식의 선택은 다음과 같다. 첫 값은 모두 「에이전트에게 맡김」이다.

| 만드는 것 | 고를 수 있는 형식 |
| --- | --- |
| 보고서 | md · tex · html · pdf |
| 표 | csv · tsv |
| 그림 | svg · png · tikz · pdf |
| 슬라이드 | html · tex(beamer) |

- 보고서와 그림에서 pdf나 png를 고르면, 에이전트는 고칠 수 있는 원본도 작업물로 함께 건넨다.
- 그림이 「에이전트에게 맡김」이면 명세 92의 규칙(tikz 원본으로 건넴)을 그대로 쓴다.
- 고른 형식은 도구 `output_add`의 설명에 한 줄로 넣는다. 맡긴 것에는 줄을 넣지 않는다. 열려 있던 대화는 도구를 다시 연결할 때부터 새 값을 받는다.
- 앱은 다른 형식의 파일이 와도 거절하거나 바꾸지 않는다.
- 프로젝트의 값은 `workbench/research.yaml`의 `output-formats`에 적는다. 그 저장소를 쓰는 모든 컴퓨터가 같은 값을 읽는다. 서식을 고르는 `latex-template`과 같은 방식이다. 고르지 않은 칸은 적지 않는다.

여는 곳의 줄은 다음과 같다.

| 묶음 | 형식 | 앱이 하는 일 | 고르기 |
| --- | --- | --- | --- |
| 글 | md · txt | 보고 고친다 | 있음 |
| LaTeX | tex · tikz | 보고 고친다. 서식과 명령어는 「문서」에서 정한다 | 있음 |
| 표 | csv · tsv | 표로 보고 칸을 고친다 | 있음 |
| 웹 쪽 | html · htm | 바깥 연결을 막고 연다. 슬라이드는 글과 배치도 고친다 | 있음 |
| 그림 | svg · png · jpg · jpeg · gif · webp | 본다. svg는 글과 레전드도 고친다 | 있음 |
| PDF | pdf | 보고 댓글을 단다 | 있음 |
| 자료 | json · jsonl · bib | 글로 본다 | 있음 |
| 코드와 기록 | py · js · ts · log | 글로 본다 | 앱에서만 |
| 나머지 | xlsx · docx · ipynb · h5 등 | 그리지 못한다 | 다른 앱에서만 |

- 「나머지」는 지금처럼 탭이 열리고, 탭에 「다른 앱으로 열기」가 보인다. 다른 앱으로도 열지 못하는 형식에는 「폴더에서 보기」가 보인다.
- 「다른 앱으로 열기」로 정한 형식도 카드 ⋯의 「탭으로 열기」로 앱에서 연다.
- 이 설정은 작업물 화면 · 받은편지함 · 대화의 카드 · 노트의 작업물 이름을 누를 때 듣는다. 앱 안의 「수정」과 「크게 보기」는 바꾸지 않는다.
- 값은 앱 설정 파일(`config.yaml`)의 새 칸에 둔다. 다른 화면 설정처럼 컴퓨터마다 따로다. 모르는 값은 처음 값으로 읽는다.
- 형식의 묶음은 코드 한 곳에 적고, 설정 쪽과 누르기가 함께 읽는다.

## 8. 완료 조건
- [x] C1. 설정 › 연구에 「작업물」 쪽이 있고, 「여는 곳」의 줄이 위 표와 같다. (시험 · 그림)
  - 근거: `apps/web/src/OutputFormatSettings.test.tsx`, 그림 `scripts/shots/output-open.mjs`의 `settings.png`
- [x] C2. 고른 값은 앱을 다시 켜도 남고, 설정 파일의 모르는 값은 처음 값으로 읽힌다. (시험)
  - 근거: `apps/server/src/app.test.ts`(서버 둘로 저장 · 모르는 값), `scripts/shots/output-open.mjs`의 `opens-in-another-app`(다시 불러오기)
- [x] C3. 표를 「다른 앱으로 열기」로 정하면 네 자리(작업물 화면 · 받은편지함 · 대화의 카드 · 노트의 이름)에서 누를 때 csv가 다른 앱으로 열리고, 탭은 열리지 않는다. 상태는 기다림 그대로다. (시험)
  - 근거: `scripts/shots/output-open.mjs`의 `opens-in-another-app`(네 자리와 상태), `apps/web/src/OutputTab.test.tsx`
- [x] C4. 폰과 다른 기기의 브라우저에서는 같은 설정에서도 앱의 탭이 열린다. (시험)
  - 근거: `scripts/shots/output-open.mjs`의 `another-device-opens-in-app`, `apps/web/src/OutputTab.test.tsx`(폰)
- [x] C5. 새로 더한 형식 열하나가 다른 앱으로 열리고, py · js · ts · command는 거절된다. 링크가 가리키는 실제 파일의 형식도 지금처럼 본다. (시험)
  - 근거: `packages/core/src/output-formats.test.ts`, `apps/server/src/project.test.ts`
- [x] C6. 형식을 고르면 `output_add`의 설명에 그 형식과 따르는 차례가 있다. 모두 맡겼으면 설명이 지금과 같다. (시험)
  - 근거: `apps/server/src/madeNote.test.ts`
- [x] C7. 프로젝트에서 표를 tsv로, 앱에서 csv로 정하면 그 프로젝트의 대화는 tsv를, 다른 프로젝트의 대화는 csv를 받는다. 「앱 설정을 따름」으로 되돌리면 `research.yaml`에서 그 칸이 없어진다. (시험)
  - 근거: `apps/server/src/madeNote.test.ts`(앱을 띄워 대화 둘의 도구 설명과 `research.yaml`을 본다)
- [x] C8. 설정 찾기에서 「csv」 · 「html」 · 「형식」으로 이 쪽을 찾는다. (시험)
  - 근거: `apps/web/src/settingsSearch.test.ts`
- C9. 에이전트가 정한 형식으로 작업물을 건넨다. (사용자 확인)
  - 해 보기: 표를 csv로 정하고 새 대화에 작은 표를 부탁하면 csv 작업물이 온다 · 화면 #/settings/formats
- C10. 정한 앱에서 작업물이 열린다. (사용자 확인)
  - 해 보기: 표를 「다른 앱으로 열기」로 바꾸고 csv 카드를 누르면 이 컴퓨터의 표 앱이 연다 · 화면 #/settings/formats

## 9. 하지 않을 것
- 형식 바꾸기(예: md를 PDF로). 내보내기는 지금 자리에 둔다.
- 앱이 새로 그리거나 고치는 형식을 늘리기(xlsx · docx 등).
- 형식마다 어느 앱으로 열지 앱 안에서 고르기. 이 컴퓨터의 기본 앱을 따른다.
- 코드를 만드는 형식에 넣기. 코드는 저장소의 제자리에 두는 파일이고, 어떤 언어로 쓸지는 프로젝트의 지침에 적는다.
- 노트북(ipynb)을 만드는 형식에 넣거나 앱에서 그리기. 다른 앱으로 여는 것만 한다. 노트북을 작업물로 자주 받게 되면 다시 본다.
- 여는 곳을 프로젝트마다 다르게 두기. 어느 앱이 있는지는 컴퓨터에 달려 있다.
- 저장소 파일 목록에서 여는 파일과, 노트 · 원고의 형식.
- 라이브러리 보관 방식과, 에이전트 제안을 나누기. 뒤에 하나씩 명세를 쓴다.

## 10. 건드릴 영역
- `packages/core/src/output-formats.ts` (새 파일), `packages/core/src/app-openable.ts`, `packages/core/src/contract/settings.ts`
- `apps/server/src/registryConfig.ts`, `apps/server/src/registrySettings.ts`, `apps/server/src/routes/settings.ts`, `apps/server/src/mcp.ts`, `apps/server/src/mcpOutputs.ts`, `apps/server/src/mcpTasks.ts`, `apps/server/src/routes/agentChats.ts`, `apps/server/src/workbench.ts`, `apps/server/src/researchYaml.ts`, `apps/server/src/routes/project.ts`, `apps/server/src/agentCheck.ts`
- `apps/web/src/SettingsPage.tsx`, `apps/web/src/OutputFormatSettings.tsx` (새 파일), `apps/web/src/settingsSearch.ts`, `apps/web/src/outputActions.tsx`, `apps/web/src/OutputBody.tsx`, `apps/web/src/OutputChatCards.tsx`, `apps/web/src/chatOpen.tsx`, `apps/web/src/MarkdownNote.tsx`, `apps/web/src/ProjectEditDialog.tsx`, `apps/web/src/projectEdit.ts`
- 소개 `docs/about/`의 작업물 · 프로젝트 정보 절과 설정의 새 절, `docs/guides/agent-mcp.md`, `docs/repo-format.md`

## 11. 참고
### 견준 방식
- VS Code의 `workbench.editorAssociations`는 파일 이름의 꼴마다 여는 편집기를 적는다([예](https://www.github.com/microsoft/vscode/issues/138040)). 확장이 더한 편집기는 기본으로 쓰거나 사용자가 골라 쓰게 한다([문서](https://code.visualstudio.com/api/extension-guides/custom-editors)).
- JupyterLab은 형식마다 기본 보기를 바꾸는 설정 `defaultViewers`([설정의 꼴](https://home.chpc.utah.edu/~u0424091/Python/build/schemas/@jupyterlab/docmanager-extension/plugin.json))와, 한 번만 다르게 여는 메뉴 「Open With」([문서](https://jupyterlab.readthedocs.io/en/4.1.x/user/file_formats.html))를 함께 둔다.
- Quarto는 만드는 형식을 문서 · 폴더 · 프로젝트의 차례로 따른다([문서](https://quarto.org/docs/projects/quarto-projects.html)).

셋 모두 기본값 하나와 그때만 다르게 하는 길을 둔다. 이 명세도 같다. 확장자마다 줄을 두지 않고 묶음마다 둔 것은 앱이 묶음마다 같은 일을 하기 때문이다.

### 고르지 않은 안
- 설정 없이 대화마다 말하기: 새 화면이 없지만, 같은 말을 되풀이한다.
- 공통 규칙에 글로 적기: 에이전트의 형식은 정해지지만, 여는 곳은 정하지 못한다.
- 확장자마다 앱을 고르기: 자유롭지만 줄이 서른 개 가까이 된다. 앱을 고르는 일은 운영체제가 이미 한다.

### 시안과 다른 점
사용자가 승인한 설정 시안의 「작업물」 쪽을 따른다. 다른 점은 넷이다.
- 「자료와 코드」 한 줄을 둘로 나누고, 코드는 앱에서만 연다. 맥에서 py 파일을 열면 연결된 앱에 따라 실행될 수 있다.
- 「다른 앱으로 열기」가 앱이 도는 컴퓨터에서만 듣는다. 지금의 단추는 서버 컴퓨터에서 앱을 연다.
- 다른 앱으로 여는 형식을 늘린다. 지금 앱은 tikz · tsv · json · h5를 거절해서, 시안의 줄이 그대로는 듣지 않는다. 이것은 여는 형식을 문서 · 그림 · 글 · 웹 쪽으로 좁힌 12/22 결정을 바꾼다.
- 만드는 형식을 프로젝트마다 고를 수 있다. 같은 사람도 연구마다 받고 싶은 형식이 다르기 때문이다.

### 미확인
- 실제 Claude · Codex · Antigravity가 도구 설명의 형식을 얼마나 잘 따르는지. C9에서 본다.
- 리눅스에서는 앱이 다른 앱으로 여는 길이 없다. 그 컴퓨터에서는 고르기를 보이지 않고 앱에서 연다.

## 12. 승인
2026-12-29, 사용자: 「승인하고 만들기」. 대화의 결정 카드 「고친 작업물 형식 명세(163)를 승인하고 만들기 시작할까요?」에서 고른 답이다. 글 `42d7346f1f39` · 칸 `c45d969ad4ea`
