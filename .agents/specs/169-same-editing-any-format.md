---
area: [자료, 화면]
goal: 없음
summary: "앱이 html에서 고칠 글과 상자를 찾아 토큰 없이 고치고, PDF와 tex는 그 원본에서 내보냅니다. 시안은 댓글이 기본입니다."
---
# 169 슬라이드는 어떤 형식이든 같은 화면에서 고친다

## 1. 목표
사용자는 슬라이드를 어떤 형식으로 쓰든 같은 화면에서 만들고 고친다. 시안은 댓글이 기본이고, 원할 때만 직접 고친다. 직접 고치는 데는 에이전트의 토큰이 들지 않는다.

## 2. 배경
앱에서 글을 눌러 고치고 상자를 끌어 옮기는 것은, 글마다 주소가 있는 html에서만 된다. tex(beamer) 슬라이드는 원본 글만 고칠 수 있고, 주소가 없는 html 시안은 앱에서 고칠 수 없다. 그래서 형식에 따라 사용자가 하는 일이 달라진다.

## 3. 변경
- 슬라이드의 원본은 늘 html 하나다. PDF와 tex는 그 원본에서 만든 「내보낸 파일」이다.
- 슬라이드의 ⋯에 「내보내기」를 둔다. PDF는 앱이 인쇄 창으로 만들고, tex는 건넨 대화의 에이전트가 만든다.
- 고칠 글과 옮길 상자는 앱이 html에서 찾는다. 에이전트는 주소를 붙이지 않는다.
- tex 슬라이드에도 「수정」을 보인다. 누르면 html 판을 에이전트에게 부탁할지 묻는다.
- 시안은 지금처럼 댓글로 고친다. 막대 ⋯의 「직접 수정」을 누를 때만 글을 고치고 상자를 옮긴다.

## 4. 정할 것
- Q1. 설정의 「슬라이드」 줄을 뺄까?
  - 배경: 원본이 늘 html이면 이 줄에서 고를 것이 없다.
  - 선택: 뺀다 — tex는 「내보내기」에서 그때 만든다
  - 선택: 남긴다 — tex를 고르면 에이전트가 html 원본과 tex를 늘 함께 건넨다
  - 답: 2026-12-29 · 남긴다 (결정 카드 「승인하고 슬라이드 설정 남기기」)

## 5. 위험
에이전트가 만든 tex는 html과 배치가 똑같지 않을 수 있다. 고위험 파일과 잠긴 글은 고치지 않는다.

## 6. 확인할 것
슬라이드 하나를 고친 뒤 PDF와 tex로 내보내, 고친 글이 두 파일에 있는지 본다. tex 슬라이드에서 「수정」을, 시안에서 「직접 수정」을 눌러 본다.

## 7. 작업 계획
- PR 1: 앱이 글을 찾아 고치기
  - 주소가 하나도 없는 html에서는, 글자를 바로 담고 안에 다른 상자가 없는 요소를 글로 본다. 파일에는 아무 표시도 남기지 않는다. 주소가 있는 파일은 지금처럼 그 글만 고친다.
  - 장은 머리에 적은 선택자로 찾고, 없으면 `.slide`와 `.slides > section`으로 찾는다. 장이 없으면 쪽 전체가 한 장이다.
  - 이름이 슬라이드인 html은 막대의 「수정」, 시안은 ⋯의 「직접 수정」으로 연다. 보고서로 건넨 html에는 없다.
  - beamer인지는 `\documentclass`의 이름으로 본다. 「수정」을 누르면 한 번 묻고, 건넨 대화로 부탁을 보낸다. 그 대화가 없으면 새 대화를 연다. 받은 html은 새 작업물이다.
- PR 2: 내보내기
  - 「내보내기 › PDF」는 모든 장을 한 쪽씩 인쇄 창에 보낸다. 앱이 만드는 슬라이드에는 인쇄 모양이 이미 있다. 없는 파일에는 앱이 장마다 쪽을 나누는 모양을 더한다.
  - 「내보내기 › tex」는 지금 판의 번호와 함께 건넨 대화로 부탁한다. 받은 tex는 작업물로 남고, 설명에 어느 판에서 만들었는지 적힌다.
  - 설정과 프로젝트 수정의 「슬라이드」 줄은 남긴다. tex를 고르면 `output_add`의 설명이 고칠 수 있는 html 원본과 거기서 만든 tex를 함께 건네라고 적는다.

## 8. 완료 조건
- [x] C1. 주소가 없는 html에서 앱이 글을 찾고, 고친 글과 옮긴 상자 말고는 파일이 한 글자도 바뀌지 않는다. (시험 · 브라우저 시험)
  - 근거: `apps/web/src/slideEdit.test.ts`, `scripts/shots/output-edits.mjs`의 `plain-page-edit`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [ ] C2. beamer tex의 막대에 「수정」이 있고, 누르면 묻고 나서 건넨 대화로 부탁이 간다. 취소하면 아무것도 보내지 않는다. (시험)
  - 근거: `apps/web/src/outputHand.test.tsx`, `scripts/shots/output-edits.mjs`의 `slides-export-and-remake`
  - 확인: 2026-12-29 · 어긋남 · 창 , 취소 , 부탁 한 번은 시험하지만, 부탁이 건넨 대화로 가는지는 근거의 어느 시험도 확인하지 않습니다. · 앱이 연 확인 대화
- [x] C3. 시안의 막대에는 「수정」이 없고 ⋯에 「직접 수정」이 있다. 보고서로 건넨 html에는 둘 다 없다. (시험 · 브라우저 시험)
  - 근거: `apps/web/src/outputHand.test.tsx`, `apps/server/src/slidePrint.test.ts`, `scripts/shots/output-edits.mjs`의 `plain-page-edit`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [x] C4. 슬라이드 세 장을 PDF로 내보내면 세 쪽이고, 고친 글이 있다. (브라우저 시험)
  - 근거: `scripts/shots/output-edits.mjs`의 `slides-export-and-remake`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- [ ] C5. tex로 내보내기를 누르면 지금 판의 번호가 든 부탁이 건넨 대화로 간다. (시험)
  - 근거: `apps/web/src/outputHand.test.tsx`
  - 확인: 2026-12-29 · 어긋남 · 근거 시험은 부탁 글과 메뉴 항목이 있는지만 보고, 항목을 눌러 부탁이 건넨 대화로 가는 것은 시험하지 않습니다. · 앱이 연 확인 대화
- [x] C6. 설정이나 프로젝트에서 슬라이드를 tex로 고르면, `output_add`의 설명이 html 원본과 tex를 함께 건네라고 한다. (시험)
  - 근거: `apps/server/src/madeNote.test.ts`
  - 확인: 2026-12-29 · 맞음 · 앱이 연 확인 대화
- C7. 사용자가 슬라이드와 시안을 같은 화면에서 고친다. (사용자 확인)
  - 해 보기: 새 대화에 시안과 슬라이드를 하나씩 부탁하고, 슬라이드는 「수정」에서 글을 바꾸고 상자를 옮기고, 시안은 ⋯의 「직접 수정」에서 글 하나를 고친다 · 화면 작업물 탭

## 9. 하지 않을 것
- 앱이 html을 tex로 직접 바꾸기. 배치가 자유로워 규칙으로 옮기기 어렵다.
- tex를 고친 것을 html로 되돌려 받기.
- pptx로 내보내기. 필요해지면 다시 본다.
- 화면을 스크립트로 그리는 쪽을 앱에서 고치기. 댓글로 고친다.
- 그림(svg · tikz)과 보고서를 고치는 법을 바꾸기.

## 10. 건드릴 영역
- `apps/server/src/outputs.ts`, `apps/server/src/mcpOutputs.ts`, `apps/server/src/slideFrame.ts`, `apps/server/src/outputFrame.ts`, `apps/server/src/madeNote.ts`, `apps/server/src/slidePrint.ts`, `apps/server/src/routes/outputs.ts`
- `apps/web/src/slideEdit.ts`, `apps/web/src/outputHand.tsx`, `apps/web/src/outputActions.tsx`, `apps/web/src/OutputInfo.tsx`, `apps/web/src/OutputBody.tsx`, `apps/web/src/outputEdit.ts`, `apps/web/src/OutputEditor.tsx`, `apps/web/src/OutputTab.tsx`, `apps/web/src/OutputViewer.tsx`, `apps/web/src/SlideEditor.tsx`, `apps/web/src/OutputFormatSettings.tsx`, `apps/web/src/madeFormats.tsx`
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
2026-12-29, 사용자: 「이대로 바꾸기」. 대화의 결정 카드 「명세 169를 「앱이 직접 찾아 고치기」로 바꿀까요?」에서 고른 답이다. 앞의 승인은 같은 날의 「승인하고 슬라이드 설정 남기기」다. 글 `3acce58d0337` · 칸 `49ec122556cc`
