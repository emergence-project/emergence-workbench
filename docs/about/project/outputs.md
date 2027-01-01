---
id: outputs
card: feature
tier: core
status: active
definition: layout/project
component: 작업물
title: { ko: 작업물, en: Outputs }
goal:
  ko: 사용자는 대화가 건넨 결과 · 데이터 · 그림 · 보고서 · 시안을 한곳에서 판 · 건넨 대화 · 사용처와 함께 보고 정리한다.
  en: The user sees the results, data, figures, reports and mockups that conversations handed over in one place, with their versions, the conversation that made them and where they are used as evidence, and tidies them.
summary:
  ko: 작업물은 노트와 원고를 뺀 파일입니다. 대화가 만든 계산 결과 · 데이터 · 그림 · 보고서 · 시안을 건네면 자료 › 작업물에 모이고, 판 · 건넨 대화 · 사용처가 함께 보입니다.
  en: Outputs are files other than notes and manuscripts. When a conversation hands over a computed result, data, a figure, a report or a mockup, it lands in Materials › Outputs with its versions, the conversation that made it, and where it is used as evidence.
code:
  - apps/web/src/OutputsPage.tsx
  - apps/web/src/OutputsInbox.tsx
  - apps/web/src/OutputChatCards.tsx
  - apps/web/src/OutputInfo.tsx
  - apps/web/src/OutputPreview.tsx
  - apps/web/src/OutputTab.tsx
  - apps/web/src/OutputBody.tsx
  - apps/web/src/OutputEditor.tsx
  - apps/web/src/OutputViewer.tsx
  - apps/web/src/TikzCanvas.tsx
  - apps/web/src/SvgCanvas.tsx
  - apps/web/src/outputLook.tsx
  - apps/web/src/outputText.ts
  - apps/web/src/svgEdit.ts
  - apps/server/src/svgFrame.ts
  - apps/web/src/SlideEditor.tsx
  - apps/web/src/slideEdit.ts
  - apps/server/src/slideFrame.ts
  - apps/server/src/slideStart.ts
  - apps/web/src/tikzDrawing.ts
  - packages/core/src/tikz-points.ts
  - apps/server/src/outputDrawing.ts
  - apps/web/src/outputEdit.ts
  - apps/web/src/outputMerge.ts
  - apps/web/src/OutputToNote.tsx
  - apps/web/src/noteInsert.ts
  - apps/web/src/outputComments.ts
  - apps/web/src/ViewComments.tsx
  - apps/web/src/viewSpots.ts
  - apps/web/src/viewZoom.ts
  - apps/web/src/MarkLayer.tsx
  - apps/web/src/styles/pill-bar.css
  - apps/web/src/outputTable.ts
  - apps/web/src/outputActions.tsx
  - apps/web/src/outputHand.tsx
  - apps/web/src/outputsView.ts
  - apps/web/src/outputGroups.ts
  - apps/web/src/OutputGroup.tsx
  - apps/web/src/styles/outputs.css
  - apps/web/src/styles/output-tab.css
  - apps/web/src/api/outputs.ts
  - apps/server/src/outputs.ts
  - apps/server/src/outputFile.ts
  - apps/server/src/outputUses.ts
  - packages/core/src/output-uses.ts
  - packages/core/src/output-mention.ts
  - apps/server/src/outputFrame.ts
  - apps/server/src/slidePrint.ts
  - apps/server/src/routes/outputs.ts
  - apps/server/src/mcpOutputs.ts
  - packages/core/src/contract/outputs.ts
mcp: [output_list, output_add]
---
<!-- ko -->
- 작업물은 노트와 원고를 뺀 파일입니다. 대화가 사용자에게 보라고 만든 계산 결과 · 데이터 · 그림 · 보고서 · 시안이 여기 모입니다. 에이전트가 대화 글에 경로만 남기지 않고 `output_add`로 건네면, 앱이 그 파일을 `workbench/outputs/<날짜>-<이름>/`에 두고 정보 파일 `output.yaml`을 씁니다. 저장소 안의 파일은 커밋 전이어도 원본을 제자리에 두고 복사하며, 임시 폴더의 파일은 옮깁니다.
- 작업물이 하나도 없으면 작업물 화면은 에이전트가 건넨 파일이 여기에 보인다고 가운데에 알리고, 그 아래에 「<저장소 폴더 이름> 저장소의 그림 n개 보기」 단추를 둡니다. 0인 수와 필터 · 정렬 · 선택 단추는 숨기고, 저장소에 그림이 없으면 단추도 숨깁니다. 단추를 누르면 저장소 화면이 그림이 가장 많은 폴더의 첫 그림을 엽니다. 그림 파일과 그림 폴더(figs · figures · images 등) 안의 PDF를 세고, 작업물 목록에 저절로 넣지는 않습니다.
- 작업물 화면은 개수 · 모든 판의 크기 · git 밖에 둔 수와 상태 요약을 보이고, 파일 · 데이터와 상태로 거르고 정렬하고 여럿을 고릅니다. 아직 보지 않은 것이 있으면 사이드바 줄에 그 수가 주황으로 붙습니다.
- 작업물 화면은 작업물을 자기를 쓰는 작업에 묶습니다. 묶음 머리는 작업 상태 점 · 제목 · 개수 · 상태와 「작업 열기」입니다. 어느 작업에도 적히지 않은 것은 「작업에 적히지 않음 · n개」 아래에 건넨 대화별로 모읍니다. 둘 이상의 작업이 쓰는 것은 「여러 작업이 함께 씀」 묶음에 한 번만 보이고, 카드에 「작업 n개」가 붙습니다. 그 작업들의 머리에는 「공통 n개」가 있어, 누르면 그 작업이 쓰는 카드로 내려가 잠깐 칠합니다. 공통 묶음의 것만 쓰는 작업의 머리에는 개수와 접기 화살표가 없습니다. 버리거나 멈춰 닫은 작업은 세지 않습니다. 정렬 메뉴의 「묶지 않음」을 고르면 한 격자로 보입니다.
- 작업물은 기다림이 먼저, 그다음 최근 판부터 놓입니다. 카드의 이름은 두 줄까지 보이고, 넘치면 가운데를 줄여 끝의 번호와 확장자가 보입니다. 미리보기는 그림 · 글 · 표 · 웹 쪽을 줄여 보이고, 판 수 · 「이 컴퓨터에만」 · 상태 · 형식(확장자) · 크기 · 건넨 대화 · 시각을 함께 보입니다.
- 카드를 한 번 누르면 작업물이 노트처럼 가운데 탭으로 열립니다. 키보드로는 Enter나 Space입니다. 화면을 옮기지 않고 정보만 보려면 카드 ⋯의 「정보 보기」를 누릅니다. 여는 것만으로 확인함이 되지는 않습니다. 뒤로 가면 필터 · 정렬 · 접은 묶음 · 스크롤이 그대로이고, 앱을 다시 열면 처음으로 돌아갑니다. 탭은 그림 · PDF · 표 · 글 · 웹 쪽을 전부 보이고, 사이드바와 옆 패널은 그대로 쓸 수 있습니다. 오른쪽 정보 패널은 그 작업물의 판과 근거를 보이고, 에이전트 입력란에는 그 파일이 저절로 붙습니다. 폰에서는 카드를 누르면 정보가 열리고, 탭은 ⋯의 「탭으로 열기」로 엽니다.
  - 탭 머리줄의 「2/5」와 ← → 단추, 키보드 ← →로 앞뒤 작업물을 같은 탭에서 엽니다. 차례는 작업물 화면에서 마지막으로 본 필터 · 정렬의 차례이고, 보관한 것은 뺍니다. 편집하거나 글을 쓰는 중에는 키보드로 넘기지 않습니다. 기다림이면 옆의 체크 단추로 확인함으로 표시하고, 표시해도 보던 작업물에 머물고 넘기는 차례도 그대로입니다.
  - 탭 머리줄의 알약 막대에는 「댓글」과 확대/축소가 있습니다. 좁아서 막대가 이름 옆에 다 들어가지 않으면, 막대만 선으로 나뉜 둘째 줄로 갑니다(12/28). 「댓글」을 켜고 고칠 곳을 고르면 그 옆에 입력 칸이 열립니다. 그림은 점이나 영역, 표는 칸 · 여러 칸 · 열(머리 행), 글은 고른 글입니다. PDF는 고른 글이나 빈 곳에서 끈 영역이고, 막대가 목차 · 쪽 · 찾기와 같은 줄에 있습니다. 웹 쪽은 한 곳을 고르지 못하고 전체에 대한 말만 보냅니다.
  - 「보내기」는 그 작업물을 건넨 대화로 위치와 말을 보냅니다. 그 대화가 없거나 보관했으면 새 대화를 엽니다. 「모으기」로 붙여 둔 댓글은 번호가 붙어 이 브라우저에만 남고, 다음 「보내기」에 한 번에 갑니다. 폰에서는 확대 단추가 없습니다.
  - 「댓글」을 켜지 않고 작업물의 글을 고르면 「대화에 첨부」가 뜹니다. 적은 말과 고른 글이 고른 대화의 입력란에 붙고, 보내지는 않습니다(12/26).
  - 오른쪽 정보 패널의 단추는 넷입니다. 「수정」은 가운데 탭을 수정 상태로 열고, 앱에서 고칠 수 있는 형식에만 있습니다. 그 작업물의 탭이 앞에 있으면 탭의 막대에 같은 단추가 있으므로 패널에는 「수정」이 없습니다. 「크게 보기」는 작업물을 화면 위에 크게 띄웁니다. 그 창의 막대에도 탭과 같은 「보기 · 수정 · 저장」이 있고, 저장하지 않고 닫거나 다른 것으로 넘기면 묻습니다. 대화에서 크게 연 작업물도 같습니다(12/27). 「댓글」도 탭과 같습니다: 고칠 곳을 골라 적으면 그 작업물을 건넨 대화로 가고, 탭에서 모은 댓글이 이 창에도 보입니다(12/28). 「폴더에서 보기」는 파일이 있는 폴더를 엽니다. 「다른 앱으로 열기」는 이 컴퓨터에서 그 형식에 연결된 앱(VSCode 등)으로 엽니다.
  - md · txt · tex · tikz · svg · csv · tsv의 막대에는 「보기」와 「수정」이 있습니다. 탭은 「보기」로 열리고(정보 패널의 「수정」으로 열 때만 「수정」), 「보기」에서는 손으로 내용이 바뀌지 않습니다. 「수정」에서 글은 원본을, 표는 칸을 눌러 바로 고칩니다. 표에서 고치지 않은 칸은 글자 하나까지 그대로입니다.
  - 「저장」을 누르면 고친 것이 한 번에 「나」의 새 판이 되고, 앞 판은 남습니다. 저장하지 않고 「보기」로 바꾸거나 탭을 닫으면 묻습니다. 저장하지 않은 수정은 앱을 새로 고쳐도 남습니다(12/30). 고치는 사이 새 판이 생겼으면 저장하지 않고 알리며, 고친 글은 그대로 둡니다. 「다시 읽기」를 누르면 묻고 새 판을 엽니다. 글 파일은 「비교해서 병합」으로 새 판과 고친 글을 견주어 곳마다 고르고 저장합니다(1/1).
  - tikz는 TeX로 그린 그림으로 봅니다. 「수정」에서는 원본 옆에 그림이 있고, 이름 붙인 자리의 동그라미를 끌면 원본에서 그 자리의 숫자 둘만 바뀌고 그림이 다시 그려집니다. 끌 수 있는 자리는 `\coordinate (이름) at (x,y);`처럼 숫자로 적은 것뿐입니다. 폰에서는 끌지 않고 원본만 고칩니다. 그리지 못하면 까닭과 원본 줄 번호를 알립니다.
  - svg의 「수정」에서는 원본 옆의 그림에서 레전드와 글을 끌어 옮기고, 글을 두 번 눌러 고칩니다. 화살표가 달린 주석은 글과 화살표가 함께 갑니다. 축의 눈금 글은 옮기면 값이 틀리므로 끌지 못합니다. 글이 도형으로 저장된 그림은 옮길 수만 있고, 앱이 그 까닭을 알립니다. 끈 것의 이름은 새 판에 한 줄로 남아, 에이전트가 그림을 만드는 코드에도 반영합니다. 그림은 가둔 틀 안에 있어 svg 속 스크립트는 돌지 않습니다.
  - 막대 끝의 ⋯에는 「노트에 넣기」 · 「판」 · 보관 · 폴더에서 보기 · 다른 앱으로 열기 · 삭제가 있습니다. 「노트에 넣기」는 옆 패널에서 편집하는 노트의 커서 자리에 넣고, 그런 노트가 없으면 고른 노트의 끝에 넣습니다. 그림과 PDF는 그림으로, 나머지는 작업물 이름으로 보입니다. 「판」에서 앞 판을 고르면 「앞 판을 보고 있습니다」가 보이고 수정은 막힙니다.
  - 노트에 적힌 작업물 이름을 눌러도 탭이 열립니다. 무엇을 작업물로 보는지는 쓰임을 세는 규칙과 같습니다([노트 화면](#/about/notes/note-screen)).
  - 「보기」에서 ⋯의 맨 위에는 그 형식의 보기가 있습니다. 표는 「정렬」과 「줄 찾기」, md · tex는 「목차」와 「찾기」, txt와 코드는 「찾기」, 그림은 「배경」, 웹 쪽은 「다시 불러오기」입니다. 모두 보기만 바꾸고 파일은 그대로입니다. 찾기는 ⌘F로도 엽니다. 목차는 노트처럼 왼쪽 사이드바에 보이고, 사이드바를 접었으면 ⋯에서 고릅니다. 정렬한 표에 단 댓글은 파일의 줄 번호로 갑니다.
  - 표는 머리 행과 첫 열이 붙어 있고, 앞 2,000줄 · 60열까지 그리며 뺀 수를 아래에 적습니다. 앱이 그리지 못하는 형식과 20MB가 넘는 표 · 글 · 웹 쪽은 「다른 앱으로 열기」만 보입니다.
  - 웹 쪽은 가둔 틀에서 스크립트까지 돌립니다. 쪽은 앱의 자료와 열쇠를 읽지 못하고, 바깥 주소의 그림 · 글꼴 · 자료를 불러오지 못하고, 다른 주소로 옮겨 가지 못합니다. 머리줄에 「바깥 연결 막음」이 보입니다.
  - 글마다 주소(`data-text-path`)가 있는 HTML 슬라이드의 막대에도 「보기」와 「수정」이 있습니다. 「수정」에서 글을 누르면 그 자리에서 고칩니다. 그때 막대에 「굵게」 · 크기 · 색이 나타납니다. 고른 글에, 고르지 않았으면 누른 글 전체에 듣습니다. 색은 이 슬라이드의 글이 이미 쓰는 것에서 고릅니다. 슬라이드의 스크립트가 원본과 다르게 그린 글(수식 · 쪽 번호)은 그 자리에서 고치지 않고 상자만 고릅니다. 고친 글 말고는 파일의 글자 하나까지 그대로이고, 저장은 막대의 「저장」으로만 합니다. 「보기」와 「수정」을 오가도 보던 장에 머뭅니다. 보고서로 건넨 웹 쪽에는 「수정」이 없습니다.
    - 글이나 그림을 누르면 상자에 테두리가 생기고, 테두리(그림은 안쪽도)를 끌면 옮겨집니다. 다른 상자나 장의 가운데와 줄이 맞으면 안내선이 보이며 붙습니다. 고른 상자는 화살표 키로 1px, ⇧와 함께 10px씩 옮깁니다. 파일에서는 그 상자의 `translate` 하나만 바뀝니다. 글을 고치는 중이 아닐 때 ⌫를 누르거나 「＋ 추가」의 「고른 상자 삭제」를 누르면 그 상자가 지워지고, 되돌리기로 돌아옵니다. 크기를 바꾸는 일은 대화에서 에이전트에게 말합니다.
    - 막대의 「＋ 추가」는 텍스트 상자와 새 슬라이드를 더하고, 보던 슬라이드를 복제하거나 삭제합니다. 더한 글에는 바로 커서가 놓이고, 되돌리기로 하나씩 돌아갑니다. 스크립트가 장을 만드는 파일에서는 꺼져 있습니다.
    - 슬라이드 아래의 줄에는 모든 장의 작은 그림이 있고, 누르면 그 장으로 갑니다. 「보기」와 「수정」, 「크게 보기」에 모두 있습니다. 작은 그림도 가둔 틀 안에서 스크립트 없이 그립니다.
    - 막대 ⋯의 「PDF로 내보내기」는 저장한 판을 장마다 한 쪽으로 펼쳐 인쇄 창을 엽니다. 맥 앱 창에서는 기본 브라우저에서 엽니다. 「에이전트에게 tex 부탁」은 건넨 대화로 부탁을 보냅니다. 저장하지 않은 고침이 있으면 먼저 묻습니다(명세 169).
  - HTML에서 고칠 글과 옮길 상자는 앱이 찾습니다. 에이전트가 글마다 주소를 붙이지 않아도 되고, 고치는 데 토큰이 들지 않습니다. 주소를 붙인 파일에서는 그 글만 고칩니다. 화면을 스크립트로 그리는 쪽에서는 글을 찾지 못하니 댓글로 고칩니다(명세 169).
  - 이름에 「슬라이드」나 「발표」가 든 HTML은 막대의 「수정」으로 고칩니다. 시안은 댓글이 기본이고, 막대 ⋯의 「직접 수정」으로 글을 고치고 상자를 옮깁니다(명세 169).
  - tex(beamer) 슬라이드의 「수정」은 HTML 판을 에이전트에게 부탁할지 묻습니다. 원래 파일은 그대로 남고, 그 창에서 원본 글도 고칠 수 있습니다(명세 169).
  - 작업물 화면의 「＋ 슬라이드 만들기」는 묻는 창 없이 빈 HTML 슬라이드를 만들고, 고치는 탭과 에이전트 칸을 바로 엽니다. 탭의 이름 칸이 골라져 있어 거기서 이름을 정합니다. 적지 않으면 「제목 없는 슬라이드」입니다. 만든 것은 「나」의 판 1이고 확인함입니다. 빈 글의 안내(「눌러서 제목 입력」)는 「수정」에서만 보입니다.
  - 슬라이드 카드 ⋯의 「사본 만들기」는 지금 판을 옮긴 새 작업물을 만들어 같은 식으로 엽니다. 앱에서 만든 작업물은 막대 ⋯의 「이름 바꾸기」로 이름을 바꿉니다. 노트나 작업이 가리키면 바꾸지 않습니다.
  - 앱에서 만든 작업물을 에이전트가 고치면 `output_add`의 `output`으로 같은 작업물의 새 판을 건넵니다. 저장하지 않은 것이 없으면 「수정」을 켠 채로도 새 판이 바로 보입니다. 다른 대화가 건넨 작업물에는 새 판을 붙이지 못합니다.
- 상태는 기다림(건넨 뒤 아직 보지 않음, 사용자 차례) · 확인함 · 쓰임 · 보관입니다. 쓰임은 파일에 적지 않고 근거에서 계산합니다. 노트 본문이나 흐름 시도의 근거 파일이 `workbench/outputs/<폴더>/<파일>`을 가리키면 쓰임이고, 근거에서 빼면 바로 돌아갑니다. 공용 그림으로 가져온 작업물은 그 그림을 넣은 노트도 쓰임으로 셉니다([작업물을 공용 그림으로 가져오기](#/about/project/outputs-to-library)). 파일 이름만 적은 것은 세지 않습니다.
- 작업의 `outputs:`와 실행 기록의 `out`이 가리키는 것은 정보 패널의 「사용처」에 작업으로 보입니다. 이것은 상태를 쓰임으로 바꾸지 않습니다. 사용자가 아직 보지 않았으면 기다림으로 남습니다.
- 같은 대화가 같은 이름을 다시 건네면 새 판이 되고 다시 기다림이 됩니다. 노트는 늘 지금 판을 보이므로, 노트가 쓰는 작업물이면 쓰임 대신 기다림으로 두고 카드와 정보 패널에 「노트 n개도 바뀜」을 보입니다. 정보 패널의 「사용처」에서 「바뀜」이 붙은 노트를 엽니다. 확인함으로 표시하면 알림이 사라지고 쓰임으로 돌아갑니다. 새 판이 온 뒤에 넣은 노트는 세지 않습니다. 폴더에서 직접 고쳐 저장하면 「나」의 새 판이 되고, 기다림이었으면 확인함으로 셉니다. 정보 패널에서 판마다 건넨 이 · 시각을 보고 예전 판을 엽니다.
- 10MB가 넘는 파일은 작업물 폴더의 `.gitignore` 한 줄로 git에서 빼고 이 컴퓨터에만 둡니다. 두 컴퓨터 합치기는 바꾸지 않았습니다.
- 에이전트 화면의 대화 목록에는 중앙 바로 아래 「작업물」 줄이 있습니다. 모든 프로젝트에서 기다림인 작업물이 있으면 그 수가 주황 「기다림 n」으로 붙습니다. 누르면 가운데에 받은편지함이 열립니다.
- 받은편지함은 모든 프로젝트의 기다림 작업물만 같은 카드로 보이고, 프로젝트 → 건넨 대화 두 단계로 묶습니다. 카드 하단줄에는 크기 대신 곳(프로젝트 이름)이 있습니다. 누르면 그 프로젝트의 가운데 탭으로 열리고, ⋯의 「정보 보기」는 받은편지함에 머문 채 오른쪽 정보 칸에 곳 · 판 · 근거를 엽니다.
  - 프로젝트 묶음의 머리는 이름 · 기다림 수 · 대화 수 · 전체 개수 · 크기와 그 프로젝트의 자료 › 작업물로 가는 링크입니다. 기다림이 있는 프로젝트가 먼저(가장 최근 판의 곳부터) 오고, 기다림이 없는 프로젝트는 접힌 머리 한 줄로 아래에 남습니다.
  - 대화 묶음은 지금 판을 건넨 대화(판의 건넨 이)마다 하나이고, 최근 판부터 놓입니다. 머리는 대화 이름 · 개수 · 최근 판 시각 · 「대화 열기」 · 「모두 확인함」입니다. 「모두 확인함」은 그 묶음의 기다림을 확인함으로 바꾸고, 알림의 되돌리기로 다시 기다림이 됩니다. 프로젝트 통째 확인은 두지 않습니다.
  - 처음에는 맨 위 프로젝트와 그 안 맨 위 대화만 펼칩니다. 접고 편 것은 이 브라우저에 기억합니다. 대화 묶음은 카드 4개까지 보이고, 넘치면 「n개 더 보기」입니다. 작업물을 열었다 뒤로 가면 더 펼친 것과 스크롤 자리가 그대로입니다.
- 대화가 `output_add`로 건넨 작업물은 그 차례의 답 말풍선 안에도 작은 카드로 보입니다. 이 대화가 건넸으므로 하단줄은 형식 · 크기 · 시각입니다. 누르면 이 대화를 옆에 둔 채 엽니다: 그 프로젝트의 사이드바에서는 가운데 탭으로, 그 밖에서는 크게([에이전트 답 읽기](#/about/agents/chat-replies)). 어느 차례에 건넸는지는 `output.yaml`의 판(건넨 대화 · 시각)에서 찾습니다.
- 상태를 바꾸고(확인함 · 보관 · 꺼내기) 지우는 것은 사용자만 합니다. 근거로 쓰이는 동안은 보관 · 삭제하지 않습니다. 진행 중인 작업이 가리키는 것도 같습니다. 끝난 작업이 가리키는 것은 보관할 수 있지만 지우지 않고, 버리거나 멈춘 작업만 가리키는 것은 지울 수 있습니다. 삭제는 무엇이 사라지고 무엇이 남는지 보이는 확인 창에서 누를 때만이고, 앱은 아무것도 저절로 지우지 않습니다. 보관한 지 30일이 넘고 쓰이지 않는 것은 「정리해도 될 것 n개」로 알리기만 합니다.
  - 여럿을 한 번에 보관 · 확인함 · 삭제할 때 서버가 하나를 거절해도 남은 것을 끝까지 합니다. 알림은 한 번이고, 된 수 · 안 된 수 · 첫 까닭을 적습니다. 작업물 화면에서 고른 것 가운데 안 된 것은 고른 채로 남습니다.
  - 여럿 선택 줄과 삭제 확인 창은 막는 까닭(근거 · 작업)을 가려 적습니다. 끝난 작업이 가리키는 것은 삭제하지 않는 수에만 듭니다.
- 목록을 다시 받다가 실패해도 받아 둔 카드는 그대로 보입니다. 작업물 화면과 받은편지함은 목록 위의 띠에 까닭과 「다시 읽기」를 보입니다. 받아 둔 목록이 없으면 그 자리에 까닭과 「다시 읽기」가 보입니다.
- 목록과 받은편지함은 쓰임을 셀 때 노트 목록이 읽어 둔 본문과 작업 폴더의 도장(이름 · 고친 때 · 크기)을 씁니다. 바뀐 것이 없으면 노트 · 작업 · 실행 기록을 다시 읽지 않습니다. 보관 · 삭제를 막는 판정은 늘 새로 읽습니다.
- 파일 형식은 `docs/repo-format.md` §17, 에이전트 도구는 `docs/guides/agent-mcp.md`입니다.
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
- **작업물은 파일(사람이 보는 결과)과 데이터(다시 계산에 쓰는 결과)로 나누고, 갈래와 형식은 앱이 확장자로 정한다(사용자 결정). 카드는 종류 대신 확장자를 보인다.** (2026-12-09)
  - 까닭: 옛 종류(그림 · 데이터 · 보고서 · 시안)는 형식과 목적이 섞여, 같은 pdf가 보고서도 그림도 됐다. 옛 `kind`는 읽기만 한다.
- **받은편지함을 프로젝트 → 건넨 대화 두 단계로 묶고, 아래 「곳마다 관리」 줄을 프로젝트 묶음의 머리로 합친다(사용자 결정, 12/20 시안 A2). 프로젝트의 자료 › 작업물 화면은 2026-12-23부터 작업별로 묶는다(아래 결정).** (2026-12-20)
  - 까닭: 대화 하나가 문제 하나를 맡아 작업물 수십 개를 건네면, 펼친 카드로는 어느 대화의 결과인지 보이지 않는다. 흐름 · 날짜로 묶으면 실제 기다림 80개가 모두 한 묶음이 됐다(근거로 쓰인 것이 없고, 모두 같은 날). 관리는 프로젝트마다 하고 받은편지함은 기다림만 모으는 것(12/8, 12/2 시안 F 안 A)은 그대로다. 앱 작업물(시안 · 앱 보고서)은 `output_add`가 프로젝트만 받아 빼 둔다.
  - 다시 볼 때: 작업물이 근거로 쓰여 흐름별로 보는 편이 낫거나, 프로젝트 화면에서도 대화별로 보고 싶을 때.
  - 출처: 12/20 시안 카드(사용자가 A2를 고름)
- **작업물을 가운데 탭으로 연다. 카드를 한 번 누르는 것이 그 길이다(12/23). 화면을 다 쓰는 「크게 보기」는 따로 만든다(사용자 결정).** (2026-12-22)
  - 까닭: 탭은 사이드바와 다른 일을 함께 보며 쓰는 자리이고, 크게 보기는 작업물만 놓고 일하는 자리다. 작업물은 내용을 봐야 확인할 수 있는데, 전에는 한 번 누르면 줄인 미리보기와 정보만 보였다.
  - 다시 볼 때: 「크게 보기」를 만들 때.
  - 출처: 사용자 결정(12/22 「중앙탭을 보이는 것은 사이드바 및 작업을 같이 하고 싶은 것」, 12/23 피드백 「클릭하면 중앙 화면으로 가는 것을 기본으로」)
- **작업물의 파일 주소는 스크립트를 막고, 탭의 웹 쪽만 가둔 틀에서 스크립트를 돌린다.** (2026-12-22)
  - 까닭: 에이전트가 만든 쪽은 끌고 눌러 봐야 쓸모가 있지만, 앱의 자료나 바깥에 닿으면 안 된다. 파일 주소도 전에는 공통 규칙이 덮어써 스크립트가 돌았다.
  - 다시 볼 때: 브라우저가 WebRTC를 막는 규칙을 받아들일 때. 지금은 쪽이 일부러 틀을 하나 더 만들어 WebRTC를 쓰면 바깥에 신호를 보낼 수 있다.
  - 출처: 작업물 탭을 만들며 브라우저에서 재 본 것
- **작업물에 단 댓글은 그 작업물을 건넨 대화로 간다. 「댓글」은 에이전트에게 보내는 말이고, 내 기록인 「코멘트」와 나눈다(사용자 승인, 명세 122).** (2026-12-22)
  - 까닭: 고칠 곳을 말로 설명하면 어긋난다. 만든 대화가 그 파일의 앞뒤를 안다.
  - 다시 볼 때: 건넨 대화가 너무 길어 새 대화가 낫다고 할 때.
  - 출처: 사용자 결정(12/22 「클로드 댓글처럼 영역을 지시하는 기능」)
- **작업물 탭의 tikz는 PDF로 그린다. dvisvgm을 쓰지 않는다.** (2026-12-22)
  - 까닭: 기본 TeX(BasicTeX)에는 dvisvgm이 없어 그림이 나오지 않는다. PDF는 TeX만 있으면 그리고, 이름 붙인 자리도 TeX가 적은 쪽 좌표에서 정확히 읽는다. 공용 그림은 노트와 옵시디언이 SVG를 쓰므로 그대로 둔다.
  - 다시 볼 때: 작업물 tikz를 노트에 그림으로 넣을 때.
  - 출처: 개발 중 확인(12/22, pdflatex · xelatex · lualatex에서 글자 자리와 견줌)
- **「보기/편집」은 편집 잠금이다. 탭의 편집은 저절로 저장하지 않고, 「저장」 한 번이 판 하나다(사용자 승인, 명세 122). HTML은 글마다 주소가 있는 슬라이드만, 원본 창 없이 보던 자리에서 고친다(사용자 결정, 12/27). 새 슬라이드는 묻는 창 없이 바로 고치는 탭으로 열어 거기서 이름을 정하고, 상자는 끌어 옮기고, 이전 · 이후 슬라이드의 줄은 아래에 둔다(사용자 결정, 12/28). 「글마다 주소가 있는 슬라이드만」은 12/29에 바뀌었다: 주소가 없어도 앱이 고칠 글과 상자를 찾고, 시안은 ⋯의 「직접 수정」으로 고친다(명세 169).** (2026-12-22)
  - 까닭: 보다가 실수로 고치지 않게 한다. 노트처럼 저절로 저장하면 판이 글자마다 쌓인다. 사람이 HTML 원본을 고치기는 어렵고, 주소가 있으면 앱이 그 글만 바꿀 수 있다. 슬라이드의 스크립트가 거짓 말을 보낼 수 있어, 틀에서는 글 · 색 · 크기 · 굵기 · 상자의 자리만 정해진 꼴로 받는다. 만들고 고치는 일의 대부분은 에이전트에게 말하고, 사용자는 상자를 옮기고 글을 다듬는다. 줄을 왼쪽에 두면 사이드바와 에이전트 칸 사이에서 슬라이드가 작아진다.
  - 다시 볼 때: 저장을 잊어 고친 것을 잃는 일이 있을 때. 주소가 없는 웹 쪽도 고치고 싶거나, 상자의 크기 · 장의 차례도 손으로 바꾸고 싶다고 할 때.
  - 출처: 사용자 결정(12/22 「보기/편집은 편집 제한의 의도」, 12/27 「개인적으로 html 수정창이 없어도 될 것 같긴해」와 시안 A, 12/28 「팝업창은 필요 없을 것 같은데..? 바로 창으로 가고, 거기서 파일명 정하고 시작하거나」 · 「하단이나 좌측에 이전/이후 슬라이드를 볼 수 있는 기능도 두자」와 시안 A)
- **저장소 안의 파일은 커밋 전이어도 옮기지 않고 복사한다(사용자 승인).** (2026-12-23)
  - 까닭: 옮기면 스크립트가 `data-space/`에 만든 결과가 제자리에서 사라져 재현 경로가 끊긴다. 원본을 가리키기만 하면 건넨 때의 내용이 남지 않는다.
  - 다시 볼 때: 작업물의 크기가 디스크에 부담이 될 때.
  - 출처: 사용자 승인(12/23, 에이전트 제안 「output_add」)
- **정보 패널의 「수정」은 가운데 탭을 수정 상태로 연다. 바깥 앱은 「다른 앱으로 열기」, 크게 보는 것은 「크게 보기」로 단추를 나누고, 탭의 「편집」도 「수정」이라 부른다(사용자 결정).** (2026-12-23)
  - 까닭: 앱에서 고치는 단추와 바깥 앱으로 여는 단추가 구별되지 않아, 앱에서 고치는 길을 찾지 못했다.
  - 다시 볼 때: 작업물만 놓고 일하는 큰 화면을 따로 만들 때.
  - 출처: 사용자 결정(12/23 피드백 「작업물 › 오른쪽 정보 패널 › 수정」)
- **작업물 화면은 작업별로 묶는다. 작업의 참조는 「사용처」에 보이지만 기다림을 지우지 않는다(사용자 승인, 명세 114).** (2026-12-23)
  - 까닭: 작업의 참조는 에이전트가 적는다. 노트의 근거와 같이 세면 사용자가 보지 않은 작업물이 기다림에서 사라지고, 버린 작업의 작업물도 정리하지 못한다. 어느 작업의 것인지는 저장하지 않고 작업에서 계산해 정본을 하나로 둔다.
  - 다시 볼 때: 확인할 작업물이 많아 기다림이 줄지 않을 때.
  - 출처: 사용자 승인(12/23 「승인, 시작」, 명세 114의 결정 5–8)

<!-- en -->
- Outputs are files other than notes and manuscripts. Computed results, data, figures, reports and mockups that a conversation made for the user to look at gather here. When an agent hands a file over with `output_add` instead of leaving only a path in the conversation, the app puts it in `workbench/outputs/<date>-<name>/` and writes the info file `output.yaml`. A file in the repository is copied and the original stays in place, even before it is committed. A file in the temporary folder is moved.
- When there are no outputs, the Outputs screen says in the middle that files agents hand over appear here, with the button "View n figures in <repository folder name>" below. The zero counts and the filter, sort and select buttons are hidden, and so is the button when the repository has no figures. The button opens the Repository screen on the first figure of the folder with the most figures. It counts picture files and the PDFs inside figure folders (figs, figures, images and so on), and never adds them to the outputs by itself.
- The Outputs screen shows the count, the size of all versions, how many are outside git and a state summary, and the user filters by file or data and by state, sorts, and selects several. When there are outputs the user has not looked at yet, their number shows in orange on the sidebar row.
- The Outputs screen groups outputs under the task that uses them. A group header shows the task's state dot, title, count and state, and "Open task". Outputs that no task lists are gathered by the conversation that handed them over, under "Not listed in a task · n". An output that two or more tasks use appears once, in the group "Shared by several tasks", and its card shows "n tasks". The headers of those tasks show "n shared", which scrolls to the cards that task uses and highlights them briefly. The header of a task that uses only shared outputs has no count and no fold arrow. Tasks closed as dropped or stopped are not counted. "No grouping" in the sort menu shows one grid.
- Outputs are ordered waiting first, then by the most recent version. A card shows its name in up to two lines, and a longer name is shortened in the middle so the number and extension at the end stay visible. The preview shows a picture, text, a table or a web page in small, together with the number of versions, "This computer only", the state, the format (file extension), the size, the conversation that handed it over and the time.
- One click on a card opens the output as a tab in the center, like a note. On the keyboard it is Enter or Space. To see only the info without leaving the screen, choose "Show info" in the card's ⋯ menu. Opening an output does not mark it checked. Going back keeps the filter, the sort, the folded groups and the scroll position until the app is opened again. The tab shows the whole picture, PDF, table, text or web page, while the sidebars and the other pane stay in use. The info panel on the right shows that output's versions and evidence, and the file is attached to the agent input by itself. On a phone, a tap on a card opens the info, and "Open in a tab" in ⋯ opens the tab.
  - "2/5" and the ← → buttons in the tab header, and the ← → keys, open the previous and next output in the same tab. The order is the one last seen on the Outputs screen, with its filter and sort, without archived outputs. The keys do nothing while the user edits or types. For a waiting output, the check button beside them marks it checked. The tab then stays on that output and the paging order does not change.
  - A pill bar in the tab's header row holds "Ask" and zoom. When it does not fit beside the name, only the bar moves to a second row, with a line between the rows (12/28). Turn on "Ask" and pick a place, and an input opens beside it. In a picture the place is a point or an area, in a table a cell, several cells or a column (from the header row), in text the selected words. In a PDF it is selected text or an area dragged from an empty spot, and the bar shares one row with the contents, page and search. A web page has no places to pick, so what you ask there is about the whole page.
  - "Send" sends the place and the words to the conversation that handed the output over. If that conversation is gone or archived, a new one opens. What you keep with "Collect" gets a number, stays in this browser only, and goes together with the next "Send". The phone has no zoom buttons.
  - With "Ask" off, selecting text in an output offers "Attach to chat". The user's words and the selected text attach to the input of the selected conversation, and nothing is sent (12/26).
  - The info panel on the right has four buttons. "Edit" opens the center tab ready to edit, and is there only for formats the app can edit. While that output's tab is in front, the panel has no "Edit", because the tab's bar has the same button. "View larger" shows the output large over the screen. The bar of that window has the same "View", "Edit" and "Save" as the tab, and it asks before the user closes it or moves to another item without saving. An output opened large from a conversation works the same way (12/27). "Show in folder" opens the folder that holds the file. "Open in another app" opens it in the app this computer uses for that format, such as VSCode.
  - For md, txt, tex, tikz, svg, csv and tsv the bar has "View" and "Edit". The tab opens in "View" (in "Edit" only from the info panel's "Edit"), where nothing changes by hand. In "Edit" the user changes the source of a text, or clicks a cell of a table and types. Cells the user did not change stay the same to the last character.
  - "Save" turns all edits at once into one new version by "Me", and earlier versions stay. Switching to "View" or closing the tab without saving asks first. Unsaved edits stay even after the app is reloaded (12/30). If a new version arrived meanwhile, the app does not save, says so, and keeps the user's text. "Read again" asks first, then opens the new version. For a text file, "Compare and merge" puts the new version and the edited text side by side, and the user picks for each place and saves (1/1).
  - A tikz output shows as the figure TeX draws. In "Edit" the figure sits beside the source. Dragging the circle of a named place changes only its two numbers in the source, and the figure is drawn again. Only places written with plain numbers, as in `\coordinate (name) at (x,y);`, can be dragged. On the phone the user edits only the source. When TeX fails, the app shows the reason and the source line.
  - In "Edit", an svg shows beside its source. The user drags the legend and the words, and double-clicks words to change them. A note with an arrow moves together with its arrow. Tick labels cannot be dragged, because a moved label would show a wrong value. Where the words were saved as shapes, they can be moved but not changed, and the app says why. The new version lists what was dragged, so an agent can put it into the plotting code too. The picture sits in a closed frame, so scripts inside the svg never run.
  - The ⋯ at the end of the bar holds "Add to a note", "Version", Archive, Show in folder, Open in another app and Delete. "Add to a note" puts the output at the cursor of the note being edited in the other pane, or at the end of a note the user picks. Pictures and PDFs show as a figure, the rest as the output's name. Picking an earlier version shows "You are looking at an earlier version" and turns editing off.
  - Clicking an output's name in a note opens the tab too. What counts as an output there is the same rule that counts uses ([Note screen](#/about/notes/note-screen)).
  - In "View", the top of ⋯ holds the views of that format: "Sort" and "Find rows" for a table, "Contents" and "Find" for md and tex, "Find" for txt and code, "Background" for a figure, and "Reload" for a web page. They change only what is shown, never the file. ⌘F also opens find. The contents appear in the left sidebar as for notes, or are picked from ⋯ when the sidebar is closed. A comment on a sorted table carries the row numbers of the file.
  - A table keeps its header row and first column in place, draws up to the first 2,000 rows and 60 columns, and says below how many it left out. Formats the app cannot draw, and tables, text and web pages over 20 MB, only offer "Open in another app".
  - A web page runs in a closed frame, scripts included. The page cannot read the app's data or key, cannot load pictures, fonts or data from outside, and cannot move to another address. The header says "Outside blocked".
  - HTML slides whose texts carry an address (`data-text-path`) also have "View" and "Edit" in the bar. In "Edit", clicking a text edits it in place. "Bold", the size and the color then appear in the bar. They apply to the selected words, or to the whole text when nothing is selected. The colors are the ones the deck's texts already use. A text that the deck's script draws differently from the source (a formula, a page number) is not edited in place; only its box is selected. Everything except the edited text stays the same to the last character, and only the bar's "Save" saves. Switching between "View" and "Edit" stays on the same slide. Web pages handed over as reports have no "Edit".
    - Clicking a text or a picture shows a border around its box, and dragging the border (for a picture, also its inside) moves it. When it lines up with another box or the middle of the slide, a guide line appears and it snaps. Arrow keys move the selected box by 1px, or 10px with ⇧. In the file only that box's `translate` changes. Pressing ⌫ while not typing in a text, or "Delete selected box" in "＋ Add", deletes the box, and Undo brings it back. To resize, the user tells the agent in a chat.
    - "＋ Add" in the bar adds a text box or a new slide, and duplicates or deletes the current slide. The cursor goes straight into the added text, and Undo steps back one at a time. It is off for files whose slides are made by a script.
    - The strip under the slide shows every slide in small, and clicking one goes to it. It is there in "View", "Edit" and "View large". The small pictures are also drawn in the closed frame, without scripts.
    - "Export to PDF" in the bar's ⋯ menu lays out the saved version one slide per page and opens the print window. In the Mac app window it opens in the default browser. "Ask the agent for tex" sends the request to the conversation that handed it over. Unsaved edits are asked about first (spec 169).
  - The app finds the texts to edit and the boxes to move in HTML. The agent does not need to give each text an address, and editing costs no tokens. In a file with addresses, only those texts are edited. In a page drawn by a script the app cannot find the texts, so use comments (spec 169).
  - HTML with "slides" or "deck" in its name is edited with "Edit" in the bar. Mockups are changed with comments by default. "Edit by hand" in the bar's ⋯ menu edits the words and moves the boxes (spec 169).
  - "Edit" on tex (beamer) slides asks whether to request an HTML version from the agent. The original file stays, and the same dialog can open the source (spec 169).
  - "＋ New slides" on the Outputs screen makes an empty HTML deck without asking anything first, and opens the tab ready to edit together with the agent panel. The name box in the tab is selected, so the user names it there; otherwise it is "Untitled slides". It is version 1 by "me" and checked. The hints in empty texts ("Click to add a title") show only in "Edit".
  - "Make a copy" in the ⋯ menu of a deck's card makes a new output from the current version and opens it the same way. An output made in the app is renamed with "Rename" in the bar's ⋯ menu, unless a note or a task points to it.
  - When an agent changes an output made in the app, it hands over the next version of the same output with `output` of `output_add`. If nothing is unsaved, the new version shows at once even in "Edit". A version cannot be added to an output of another conversation.
- The states are Waiting (handed over, not looked at yet: the user's turn), Checked, Used and Archived. Used is not written in the file; it is computed from the evidence. When a note body or a flow attempt's evidence files point to `workbench/outputs/<folder>/<file>`, it is Used, and when the user removes it from the evidence the state goes back at once. For an output imported as a shared figure, notes that embed that figure count as uses too ([Importing outputs as shared figures](#/about/project/outputs-to-library)). A file name alone does not count.
- What a task's `outputs:` or a run record's `out` points to appears as a task under "Used in" in the info panel. It does not turn the state into Used: an output the user has not looked at stays Waiting.
- Handing over the same name from the same conversation makes a new version and sets it back to Waiting. A note always shows the current version, so an output that a note uses stays Waiting instead of Used, and the card and the info panel show "n notes changed too". Open the notes marked "changed" from Used in, in the info panel. Marking the output checked clears the notice and returns it to Used. Notes that added the output after the new version came are not counted. Edit and save the file in its folder and it becomes a new version by "Me"; if it was Waiting, it counts as Checked. The info panel lists who handed over each version and when, and opens earlier versions.
- A file over 10 MB is kept out of git with one line in the output folder's `.gitignore` and stays on this computer only. Syncing between two computers is unchanged.
- In the agent screen's conversation list, an "Outputs" row sits right under Central. When outputs are waiting in any project, their number shows in orange as "Waiting n". Click it to open the inbox in the center.
- The inbox shows only the waiting outputs of every project, with the same cards, grouped in two levels: project, then the conversation that handed them over. The card's bottom row shows the place (the project name) instead of the size. Clicking a card opens it as a center tab in its project, and "Show info" in ⋯ stays in the inbox and opens the place, versions and evidence in the info panel on the right.
  - A project group's header shows the name, the waiting count, the number of conversations, the total number, the size and a link to that project's Materials › Outputs. Projects with waiting outputs come first (the one with the most recent version first); projects with nothing waiting stay below as one folded header row.
  - There is one conversation group per conversation that handed over the current version (the version's "by"), most recent version first. Its header shows the conversation name, the count, the time of the latest version, "Open conversation" and "Mark all checked". "Mark all checked" sets the group's waiting outputs to Checked, and Undo in the notice sets them back to Waiting. There is no way to check a whole project at once.
  - At first only the top project and its top conversation are open. This browser remembers what the user folded and opened. A conversation group shows up to 4 cards, then "Show n more". Going back after opening an output keeps what was shown and the scroll position.
- Outputs a conversation handed over with `output_add` also show as small cards inside that turn's answer bubble. As this conversation handed them over, the bottom row shows format, size and time. Click one to open it with this conversation beside it: as a tab in the center from that project's sidebar, large from anywhere else ([Reading agent answers](#/about/agents/chat-replies)). Which turn handed it over is found from the versions in `output.yaml` (the handing conversation and the time).
- Only the user changes the state (Checked, Archive, Unarchive) and deletes. Outputs used as evidence are not archived or deleted, and neither are outputs an open task points to. An output a finished task points to can be archived but not deleted, and one that only dropped or paused tasks point to can be deleted. Deleting happens only when the user presses it in a confirmation dialog that says what goes away and what stays, and the app never deletes anything on its own. Outputs archived over 30 days ago and not used are only listed as "n could be cleaned up".
  - When several are archived, marked checked or deleted at once and the server refuses one, the rest are still done. There is one notice, with how many were done, how many were not, and the first reason. On the Outputs screen the ones that were not done stay selected.
  - The selection bar and the delete dialog name the reason that blocks an output (evidence or a task). An output that a finished task points to counts only among those not deleted.
- If reloading the list fails, the cards already loaded stay. The Outputs screen and the inbox show the reason and "Reload" in a banner above the list. With no list loaded yet, the reason and "Reload" appear in its place.
- To count uses, the list and the inbox use the note bodies that the note list already read and a stamp of the task folder (names, modified times, sizes). When nothing changed they do not read notes, tasks or run records again. The check that blocks archiving and deleting always reads fresh.
- File format: `docs/repo-format.md` §17. Agent tools: `docs/guides/agent-mcp.md`.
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
- **Outputs are split into files (results a person looks at) and data (results reused in computation), and the app sets the group and the format from the file extension (user decision). Cards show the extension instead of the kind.** (2026-12-09)
  - Why: the old kinds (figure, data, report, mockup) mixed format and purpose, so the same pdf was a report or a figure. The old `kind` is only read.
- **Group the inbox in two levels, project then the conversation that handed the outputs over, and fold the "Manage per place" rows into the project group headers (user decision, 12/20 mockup A2). Since 2026-12-23 the project's Materials › Outputs screen groups by task (decision below).** (2026-12-20)
  - Why: when one conversation takes one problem and hands over dozens of outputs, a flat card grid does not show which conversation made what. Grouping by flow or by date put all 80 real waiting outputs in one group (none was used as evidence, and all were from the same day). Management still stays per project and the inbox still gathers only waiting outputs (12/8, 12/2 mockup F, option A). App outputs (mockups, app reports) are left out because `output_add` only takes projects.
  - Revisit when: outputs get used as evidence so that grouping by flow works better, or the user wants conversation groups on the project screen too.
  - Source: 12/20 mockup card (the user chose A2)
- **Outputs open as a tab in the center, and one click on the card is the way (12/23). A "large view" that uses the whole screen is built separately (user decision).** (2026-12-22)
  - Why: the tab is for looking at an output next to the sidebars and other work; the large view is for working on the output alone. An output has to be read to be checked, and one click used to show only a small preview and the info.
  - Revisit when: the large view is built.
  - Source: user decision (12/22, and 12/23 feedback)
- **An output's file address blocks scripts, and only the tab's web page runs scripts, in a closed frame.** (2026-12-22)
  - Why: a page an agent made is only useful when the user can drag and click it, but it must not reach the app's data or the outside. Before, a common rule overwrote the header and scripts ran on the file address too.
  - Revisit when: browsers accept a rule that blocks WebRTC. Until then, a page that builds one more frame on purpose to use WebRTC can still send a signal outside.
  - Source: measured in a browser while building the output tab
- **What you ask about an output goes to the conversation that handed it over. "Ask" is what you tell the agent, kept apart from the comments you record for yourself (user approval, spec 122).** (2026-12-22)
  - Why: describing the place in words goes wrong, and the conversation that made the file knows its background.
  - Revisit when: the handing conversation is too long and a new one is better.
  - Source: user decision (12/22)
- **The output tab draws tikz as a PDF, without dvisvgm.** (2026-12-22)
  - Why: a basic TeX (BasicTeX) has no dvisvgm, so no figure would appear. TeX alone makes a PDF, and the named places come exactly from the page positions TeX writes. Shared figures stay SVG, because notes and Obsidian use it.
  - Revisit when: a tikz output is put into a note as a figure.
  - Source: checked while building (12/22, against letter positions in pdflatex, xelatex and lualatex)
- **"View / Edit" is an edit lock. Editing in the tab does not save by itself, and one "Save" is one version (user approval, spec 122). For HTML, only slides whose texts carry an address are edited, in place and without a source window (user decision, 12/27). A new deck opens straight in the editing tab, with no dialog, and is named there; boxes are dragged; the strip of previous and next slides is at the bottom (user decision, 12/28). "Only slides whose texts carry an address" changed on 12/29: the app finds the texts and boxes to edit without addresses, and a mockup is edited with "Edit by hand" in ⋯ (spec 169).** (2026-12-22)
  - Why: nothing should change by accident while looking. Saving by itself, as notes do, would pile up versions. Editing HTML source is hard for a person, and with an address the app can replace just that text. The deck's own scripts could send made-up messages, so the app takes only text, color, size, weight and box positions from the frame, in fixed forms. Most of the making and changing is said to the agent, while the user moves boxes and polishes words. A strip on the left would make the slide small between the sidebar and the agent panel.
  - Revisit when: the user loses edits by forgetting to save, wants to edit web pages without addresses too, or wants to resize boxes or reorder slides by hand.
  - Source: user decision (12/22, 12/27 mockup option A, and 12/28 mockup option A)
- **A file in the repository is copied, not moved, even before it is committed (user approval).** (2026-12-23)
  - Why: moving took script results out of `data-space/` and broke the path that reproduces them. Only pointing to the original would not keep the content as it was handed over.
  - Revisit when: the size of outputs becomes a burden on the disk.
  - Source: user approval (12/23, agent suggestion "output_add")
- **"Edit" in the info panel opens the center tab ready to edit. Opening outside is "Open in another app" and looking large is "View larger", each its own button (user decision).** (2026-12-23)
  - Why: the button that edits in the app and the one that opens another app looked alike, so the user could not find how to edit in the app.
  - Revisit when: a large screen for working on one output is built.
  - Source: user decision (12/23 feedback)
- **The Outputs screen groups by task. A task's reference shows under "Used in" but does not clear Waiting (user approval, spec 114).** (2026-12-23)
  - Why: agents write a task's references. Counted like a note's evidence, they would take outputs the user has not seen out of Waiting, and outputs of dropped tasks could never be cleaned up. Which task an output belongs to is computed from the tasks, not stored, so there is one source of truth.
  - Revisit when: there are so many outputs to check that Waiting does not shrink.
  - Source: user approval (12/23, decisions 5–8 of spec 114)
