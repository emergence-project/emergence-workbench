---
area: [자료, 화면]
goal: 없음
summary: "시안과 슬라이드는 늘 html 원본 하나로 고치고, PDF와 tex는 그 원본에서 내보내어, 형식이 바뀌어도 고치는 법이 같습니다."
---
# 169 시안과 슬라이드는 어떤 형식이든 같은 화면에서 고친다

## 1. 목표
사용자는 시안과 슬라이드를 어떤 형식으로 쓰든 같은 화면에서 만들고 고친다.

## 2. 배경
앱에서 글을 눌러 고치고 상자를 끌어 옮기는 것은, 글마다 주소가 있는 html에서만 된다. tex(beamer) 슬라이드는 원본 글만 고칠 수 있고, 주소가 없는 html 시안은 앱에서 고칠 수 없다. 그래서 형식에 따라 사용자가 하는 일이 달라진다.

## 3. 변경
- 시안과 슬라이드의 원본은 늘 html 하나다. PDF와 tex는 그 원본에서 만든 「내보낸 파일」이다.
- 슬라이드의 ⋯에 「내보내기」를 둔다. PDF는 앱이 인쇄 창으로 만들고, tex는 건넨 대화의 에이전트가 만든다.
- 앱에서 고칠 수 없는 시안과 슬라이드에도 「수정」을 보인다. 누르면 고칠 수 있는 판을 에이전트에게 부탁할지 묻는다.
- 에이전트가 고칠 수 없는 시안이나 슬라이드를 건네면, 앱이 그 자리에서 에이전트에게 알려 다시 만들게 한다.

## 4. 정할 것
- Q1. 설정의 「슬라이드」 줄을 뺄까?
  - 배경: 원본이 늘 html이면 이 줄에서 고를 것이 없다.
  - 선택: 뺀다 — tex는 「내보내기」에서 그때 만든다
  - 선택: 남긴다 — tex를 고르면 에이전트가 html 원본과 tex를 늘 함께 건넨다
  - 답: 2026-12-29 · 남긴다 (결정 카드 「승인하고 슬라이드 설정 남기기」)

## 5. 위험
에이전트가 만든 tex는 html과 배치가 똑같지 않을 수 있다. 고위험 파일과 잠긴 글은 고치지 않는다.

## 6. 확인할 것
슬라이드 하나를 고친 뒤 PDF와 tex로 내보내, 고친 글이 두 파일에 있는지 본다. 주소가 없는 옛 시안에서 「수정」을 눌러 본다.

## 7. 작업 계획
- PR 1: 고칠 수 없는 시안과 슬라이드
  - `output_add`의 답에 한 줄을 더한다. 종류가 시안이거나 이름과 내용이 슬라이드인데 주소가 없으면, 「사용자가 앱에서 고칠 수 없다. 주소를 넣어 같은 이름으로 다시 건네라」라고 적는다. 파일은 거절하지 않는다.
  - beamer인지는 `\documentclass`의 이름으로 본다.
  - 막대의 「수정」을 누르면 한 번 묻고, 건넨 대화로 부탁을 보낸다. 그 대화가 없으면 새 대화를 연다. 댓글을 보내는 길을 그대로 쓴다.
  - 새 파일은 원래 작업물의 새 판이 아니라 새 작업물이다. 형식이 다르고, 원래 파일을 지우지 않기 위해서다.
- PR 2: 내보내기
  - 「내보내기 › PDF」는 모든 장을 한 쪽씩 인쇄 창에 보낸다. 앱이 만드는 슬라이드에는 인쇄 모양이 이미 있다. 없는 파일에는 앱이 장마다 쪽을 나누는 모양을 더한다.
  - 「내보내기 › tex」는 지금 판의 번호와 함께 건넨 대화로 부탁한다. 받은 tex는 작업물로 남고, 설명에 어느 판에서 만들었는지 적힌다.
  - 설정과 프로젝트 수정의 「슬라이드」 줄은 남긴다. tex를 고르면 `output_add`의 설명이 고칠 수 있는 html 원본과 거기서 만든 tex를 함께 건네라고 적는다.

## 8. 완료 조건
- C1. 주소가 없는 시안을 건네면 `output_add`의 답에 고칠 수 없다는 말과 고치는 법이 있고, 주소가 있으면 없다. (시험)
- C2. beamer tex와 주소가 없는 시안의 막대에 「수정」이 있고, 누르면 묻고 나서 건넨 대화로 부탁이 간다. 취소하면 아무것도 보내지 않는다. (시험)
- C3. 보고서 같은 다른 html과 tex 문서의 막대는 지금과 같다. (시험)
- C4. 슬라이드 세 장을 PDF로 내보내면 세 쪽이고, 고친 글이 있다. (브라우저 시험)
- C5. tex로 내보내기를 누르면 지금 판의 번호가 든 부탁이 건넨 대화로 간다. (시험)
- C6. 설정이나 프로젝트에서 슬라이드를 tex로 고르면, `output_add`의 설명이 html 원본과 tex를 함께 건네라고 한다. (시험)
- C7. 사용자가 시안과 슬라이드를 같은 화면에서 고친다. (사용자 확인)
  - 해 보기: 새 대화에 시안과 슬라이드를 하나씩 부탁하고, 둘 다 「수정」에서 글을 바꾸고 상자를 옮긴다 · 화면 작업물 탭

## 9. 하지 않을 것
- 앱이 html을 tex로 직접 바꾸기. 배치가 자유로워 규칙으로 옮기기 어렵다.
- tex를 고친 것을 html로 되돌려 받기.
- pptx로 내보내기. 필요해지면 다시 본다.
- 그림(svg · tikz)과 보고서를 고치는 법을 바꾸기.

## 10. 건드릴 영역
- `apps/server/src/outputs.ts`, `apps/server/src/mcpOutputs.ts`, `apps/server/src/slideFrame.ts`, `apps/server/src/outputFrame.ts`, `apps/server/src/madeNote.ts`
- `apps/web/src/outputEdit.ts`, `apps/web/src/OutputEditor.tsx`, `apps/web/src/OutputTab.tsx`, `apps/web/src/OutputViewer.tsx`, `apps/web/src/SlideEditor.tsx`, `apps/web/src/OutputFormatSettings.tsx`, `apps/web/src/madeFormats.tsx`
- `packages/core/src/output-formats.ts`, `packages/core/src/ui-settings.ts`, `packages/core/src/contract/settings.ts`, `packages/core/src/contract/research.ts`
- 소개 `docs/about/project/outputs.md`, `docs/about/settings/output-formats.md`, `docs/repo-format.md`, `docs/guides/agent-mcp.md`

## 11. 참고
### 견준 방식
Marp는 원본 하나(Markdown)에서 HTML · PDF · PowerPoint를 만든다([Marp CLI](https://github.com/marp-team/marp-cli)). 원본 하나를 고치고 나머지는 내보내는 방식은 이 명세와 같다. 원본이 Markdown이 아니라 html인 것은, 앱에 이미 있는 편집 화면이 html을 고치고 상자의 자리도 html에만 있기 때문이다.

### 고르지 않은 안
- beamer를 컴파일한 PDF 위에서 바로 고치기: 형식을 그대로 두지만, PDF의 글자 자리를 tex의 줄로 되짚어야 하고 상자의 자리는 tex에 없다.
- Markdown을 원본으로 두기: 형식을 여럿 만들기 쉽지만, 상자를 끌어 옮길 수 없다.

### 미확인
- 가둔 틀 안의 슬라이드를 인쇄 창으로 보내는 것이 Chrome, Safari, 맥 앱에서 모두 되는지. PR 2에서 먼저 본다. 안 되면 만들기 전에 다시 묻는다.
- 에이전트가 만든 tex가 원본과 얼마나 비슷한지.

## 12. 승인
2026-12-29, 사용자: 「승인하고 슬라이드 설정 남기기」. 대화의 결정 카드 「시안과 슬라이드를 늘 html로 고치는 명세 169를 승인할까요?」에서 고른 답이다. 글 `e707720bda07` · 칸 `b7467c706c5f`
