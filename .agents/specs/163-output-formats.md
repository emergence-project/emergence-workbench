---
area: [자료, 화면]
goal: 없음
summary: "설정에 「작업물」 쪽을 두어, 에이전트가 만드는 보고서 · 표 · 그림 · 슬라이드의 형식을 앱 전체와 프로젝트마다 고릅니다."
---
# 163 작업물의 형식을 설정 한 쪽에서 관리한다

## 1. 목표
사용자는 보고서 · 표 · 그림 · 슬라이드를 어떤 형식으로 받을지 한 쪽에서 정한다.

## 2. 배경
지금은 에이전트가 형식을 그때그때 고르고, 사용자는 대화마다 형식을 다시 말해야 한다. 카드 ⋯의 「다른 앱으로 열기」는 tsv · json · h5 같은 자료 파일을 열지 못한다.

## 3. 변경
- 설정 › 연구의 「문서」 아래에 「작업물」 쪽을 더한다.
- 「에이전트가 만드는 형식」에서 보고서 · 표 · 그림 · 슬라이드의 형식을 고른다. 처음 값은 모두 「자동」이다.
- 자동이면 에이전트가 앱에서 보이는지, 앱에서 고칠 수 있는지, 용량, 관리하기 쉬운지를 보고 고른다.
- 슬라이드와 시안은 자동일 때 늘 앱의 같은 화면에서 고칠 수 있게 만든다.
- 만드는 형식 넷은 프로젝트마다 다르게 고를 수 있다. 프로젝트 수정 창에서 고르고, 처음 값은 「앱 설정을 따름」이다.
- 에이전트는 대화에서 한 말, 프로젝트의 지침, 프로젝트의 값, 앱 설정의 차례로 따른다.
- 작업물은 지금처럼 앱에서 열고, 다른 앱은 「다른 앱으로 열기」로 그때만 연다. 여는 곳을 고르는 설정은 두지 않는다.
- 다른 앱으로도 열지 못하는 형식의 탭에는 「폴더에서 보기」를 둔다.
- 다른 앱으로 열 수 있는 형식에 tikz · tsv · json · jsonl · h5 · hdf5 · nc · parquet · npz · npy · ipynb를 더한다. 코드 파일은 여는 순간 실행될 수 있어 넣지 않는다.

## 4. 정할 것
없음.

## 5. 위험
에이전트가 고른 형식을 따르지 않을 수 있다. 앱은 다른 형식의 파일도 그대로 받는다. 고위험 파일과 잠긴 글은 고치지 않는다.

## 6. 확인할 것
표를 csv로 정한 뒤 새 대화에 표를 부탁해 csv가 오는지 본다. 한 프로젝트에서만 tsv로 바꾸고 그 프로젝트의 대화에 다시 부탁해 본다.

## 7. 작업 계획
- PR 1: 「작업물」 쪽과 에이전트가 만드는 형식

에이전트가 만드는 형식의 선택은 다음과 같다. 첫 값은 모두 「자동」이다.

| 만드는 것 | 고를 수 있는 형식 |
| --- | --- |
| 보고서 | md · tex · html · pdf |
| 표 | csv · tsv |
| 그림 | svg · png · tikz · pdf |
| 슬라이드 | html · tex(beamer) |

- 보고서와 그림에서 pdf나 png를 고르면, 에이전트는 고칠 수 있는 원본도 작업물로 함께 건넨다.
- 자동일 때 보통 고르는 것: 보고서는 md(배치나 조작이 중요하면 html), 표는 csv, 그래프는 svg(점이 수천 개면 png와 그린 코드), 설명 그림과 LaTeX에 넣을 그림은 tikz, 슬라이드는 html.
- 명세 92의 tikz 규칙은 tikz 그림에만 쓴다. 그림의 원본을 늘 tikz로 하던 12/12 결정을 바꾼다.
- 시안은 화면 하나를 슬라이드 한 장으로 표시해, 슬라이드와 같은 화면에서 고친다.
- 고른 형식과 자동의 기준은 도구 `output_add`의 설명 앞부분에 넣는다. Claude Code가 긴 설명의 뒤를 자르기 때문이다([문서](https://code.claude.com/docs/en/mcp)). 2.1.295 앞의 판은 2,048자에서 자른다. 열려 있던 대화는 도구를 다시 연결할 때부터 새 값을 받는다.
- 앱은 다른 형식의 파일이 와도 거절하거나 바꾸지 않는다.
- 프로젝트의 값은 `workbench/research.yaml`의 `output-formats`에 적는다. 그 저장소를 쓰는 모든 컴퓨터가 같은 값을 읽는다. 서식을 고르는 `latex-template`과 같은 방식이다. 고르지 않은 칸은 적지 않는다.
- 앱의 값은 앱 설정 파일(`config.yaml`)의 새 칸에 둔다. 모르는 값은 처음 값으로 읽는다.
- 앱 밖의 에이전트는 켤 때 앱에 형식을 묻는다. 앱과 다르게 고른 프로젝트가 있으면 그 프로젝트의 형식도 함께 받는다.

## 8. 완료 조건
- [x] C1. 설정 › 연구에 「작업물」 쪽이 있고, 보고서 · 표 · 그림 · 슬라이드의 선택이 위 표와 같다. (시험 · 그림)
  - 근거: `apps/web/src/OutputFormatSettings.test.tsx`, 그림 `settings-formats`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [x] C2. 고른 값은 앱을 다시 켜도 남고, 설정 파일의 모르는 값은 처음 값으로 읽힌다. (시험)
  - 근거: `apps/server/src/app.test.ts`, `packages/core/src/output-formats.test.ts`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [x] C5. 새로 더한 형식 열하나가 다른 앱으로 열리고, py · js · ts · command는 거절된다. 링크가 가리키는 실제 파일의 형식도 지금처럼 본다. (시험)
  - 근거: `packages/core/src/output-formats.test.ts`, `apps/server/src/project.test.ts`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [x] C6. `output_add`의 설명 앞부분에 형식과 따르는 차례가 있고, 자동인 것에는 고르는 기준 넷이 있다. 고른 것에는 기준이 없다. (시험)
  - 근거: `apps/server/src/madeNote.test.ts`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [x] C7. 프로젝트에서 표를 tsv로, 앱에서 csv로 정하면 그 프로젝트의 대화는 tsv를, 다른 프로젝트의 대화는 csv를 받는다. 「앱 설정을 따름」으로 되돌리면 `research.yaml`에서 그 칸이 없어진다. (시험)
  - 근거: `apps/server/src/madeNote.test.ts`(앱을 띄워 대화 둘의 도구 설명과 `research.yaml`을 본다)
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [x] C8. 설정 찾기에서 「csv」 · 「html」 · 「형식」으로 이 쪽을 찾는다. (시험)
  - 근거: `apps/web/src/settingsSearch.test.ts`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- C9. 에이전트가 정한 형식으로 작업물을 건넨다. (사용자 확인)
  - 해 보기: 표를 csv로 정하고 새 대화에 작은 표를 부탁하면 csv 작업물이 온다 · 화면 #/settings/formats

## 9. 하지 않을 것
- 형식 바꾸기(예: md를 PDF로). 내보내기는 지금 자리에 둔다.
- 앱이 새로 그리거나 고치는 형식을 늘리기(xlsx · docx 등).
- 작업물을 누르면 열리는 곳을 형식마다 고르기. 카드 ⋯의 「다른 앱으로 열기」로 충분하다. 어느 앱이 열지는 이 컴퓨터의 기본 앱을 따른다.
- 코드를 만드는 형식에 넣기. 코드는 저장소의 제자리에 두는 파일이고, 어떤 언어로 쓸지는 프로젝트의 지침에 적는다.
- 노트북(ipynb)을 만드는 형식에 넣거나 앱에서 그리기. 다른 앱으로 여는 것만 한다. 노트북을 작업물로 자주 받게 되면 다시 본다.
- tex 슬라이드를 html 슬라이드처럼 끌어서 고치기. 형식이 바뀌어도 같은 화면에서 고치는 길은 새 명세에서 정한다.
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

셋 모두 기본값 하나와 그때만 다르게 하는 길을 둔다. 만드는 형식도 앱의 값 하나와, 프로젝트와 대화에서 다르게 하는 길을 둔다.

### 고르지 않은 안
- 설정 없이 대화마다 말하기: 새 화면이 없지만, 같은 말을 되풀이한다.
- 공통 규칙에 글로 적기: 고를 수 있는 형식이 보이지 않고, 프로젝트마다 다르게 하려면 글을 여러 곳에 적는다.
- 형식의 묶음마다 여는 곳을 고르기: 만들어 보였으나 줄이 아홉이고, 카드 ⋯에 같은 기능이 있어 뺐다.

### 시안과 다른 점
사용자가 승인한 설정 시안의 「작업물」 쪽을 따른다. 다른 점은 넷이다.
- 시안의 여는 곳을 두지 않는다.
- 코드(py · js · ts)는 다른 앱으로 열지 않는다. 맥에서 py 파일을 열면 연결된 앱에 따라 실행될 수 있다.
- 다른 앱으로 여는 형식을 늘린다. 지금 앱은 tikz · tsv · json · h5를 거절한다. 이것은 여는 형식을 문서 · 그림 · 글 · 웹 쪽으로 좁힌 12/22 결정을 바꾼다.
- 만드는 형식을 프로젝트마다 고를 수 있다. 같은 사람도 연구마다 받고 싶은 형식이 다르기 때문이다.

### 미확인
- 실제 Claude · Codex · Antigravity가 도구 설명의 형식을 얼마나 잘 따르는지. C9에서 본다.

## 12. 승인
2026-12-29, 사용자: 「승인하고 합치기」. 대화의 결정 카드 「처음 값을 「자동」으로 바꾼 명세 163을 승인하고 #2170을 합칠까요?」에서 고른 답이다. 글 `3f9a44fbf5ef` · 칸 `b6c8106e2612`

앞선 승인: 2026-12-29, 사용자: 「승인하고 만들기」. 대화의 결정 카드 「고친 작업물 형식 명세(163)를 승인하고 만들기 시작할까요?」에서 고른 답이다. 글 `42d7346f1f39` · 칸 `c45d969ad4ea`

고침: 2026-12-29 · 「여는 곳」을 빼고 「에이전트가 만드는 형식」만 남김. PR 둘을 하나로 묶음 · 사용자가 그림을 보고 「이거 굳이 이렇게 둘필요가 있어?」라고 묻고, 결정 카드에서 「여는 곳 빼기」를 골랐다
고침: 2026-12-29 · 처음 값 「에이전트에게 맡김」을 「자동」으로 바꾸고 고르는 기준 넷을 넣음 · 사용자: 「용량과 앱에서 볼 수 있는 거랑 그 다음에 관리하기 쉬운 것들, 편집하기 쉬운 것들, 이런 것들을 고려해서 그냥 할 수 있도록 에이전트가 고르는 것을 자동 모드로 그냥 기본값으로 하자.」 시안과 슬라이드를 고치는 법이 형식과 관계없이 같아야 한다는 말도 받아, 자동일 때의 구조를 같게 함
