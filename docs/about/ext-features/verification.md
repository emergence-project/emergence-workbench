---
id: verification
card: feature
tier: optional
status: active
definition: ext/verification
title: { ko: 기계 검증, en: Machine verification }
goal:
  ko: 사용자는 프로젝트의 정리와 정의를 한 화면에서 보고, 지금 자기가 볼 것부터 연다.
  en: The user sees the project's theorems and definitions on one screen and opens what needs them first.
summary:
  ko: 왼쪽 목차 「확장 › 기계 검증」이 여는 화면입니다. 노트의 블록(Theorem · Lemma · Proposition · Corollary · Definition)을 상태와 함께 표로 모읍니다. 열면 할 일만 보입니다.
  en: The screen that "Extensions › Machine verification" in the left sidebar opens. It lists the blocks in notes (Theorem, Lemma, Proposition, Corollary, Definition) with their status. It opens on the to-dos only.
code:
  - apps/web/src/plugins/verification/*.ts
  - apps/web/src/BlockMarks.tsx
  - apps/web/src/plugins/verification/*.tsx
  - apps/server/src/plugins/verification/*.ts
  - packages/core/src/plugins/verification/*.ts
  - packages/core/src/contract/verification.ts
  - apps/web/src/api/verification.ts
  - apps/web/src/styles/verification.css
  - apps/server/src/templates.ts
was: [project/verification]
---
<!-- ko -->
- **열면 할 일만 보입니다.** 할 일은 「판정 대기」 · 「다시 확인」 · 「반례 있음」입니다. 왼쪽 목차의 주황 수도 이 셋의 수입니다. 상태를 「모두」로 바꾸면 프로젝트의 블록이 빠짐없이 나옵니다.
- **찾기와 고르기:** 제목 · 내용 · 태그 · 조건 · Lean 이름으로 찾고, 종류 · 태그 · 상태로 고릅니다. 태그와 이름이 같은 개념노트가 있으면 그 노트의 다른 이름으로도 찾습니다.
  - 칸이 좁으면 고르기 상자는 줄지 않고, 이름과 상자가 함께 다음 줄로 넘어갑니다. 고른 값이 늘 다 보입니다(1/2).
- **범위:** 처음에는 이 프로젝트의 블록만 보입니다. 「모두」로 바꾸면 다른 프로젝트의 블록도 보이고, 프로젝트 이름이 붙습니다. 다른 프로젝트의 줄을 누르면 그 프로젝트로 가서 세부정보를 엽니다.
- **정렬:** 표의 머리를 누르면 그 열로 정렬하고, 한 번 더 누르면 거꾸로입니다. 태그가 여럿이면 첫 태그로 정렬합니다. 처음에는 바뀐 날이 가까운 것부터입니다.
- **묶기:** 노트나 태그로 묶고, 묶음을 접습니다. 묶음마다 블록의 수와 할 일의 수를 보입니다. 태그가 여럿인 블록은 태그마다 나오지만, 머리줄의 수에는 한 번만 셉니다.
- **사용처:** 그 블록을 참조하거나 끼워 넣은 곳의 수입니다. 이 수로도 정렬합니다.
- **보관함:** 더 쓰지 않는 블록은 세부정보의 「보관함에 넣기」로 목록에서 숨깁니다. 노트의 글, 코드, 기록은 그대로입니다. 상태를 「보관함」으로 바꾸면 보이고, 언제든 복원합니다. 보관한 블록에 할 일이 생기면 목록에 다시 나옵니다.
- **줄을 누르면** 오른쪽 「기계 검증」 칸에 그 블록의 세부정보가 열립니다. 표와 고른 줄은 그대로 남습니다.
- **오른쪽 레일의 버튼:** 프로젝트 화면에서 본체 아이콘 아래 구분선 밑에 있고, 주황 수는 프로젝트의 할 일입니다. 칸에는 보기가 둘 있습니다.
  - 목록: 연 노트의 블록을 한 줄씩, 할 일부터 보입니다. 노트를 열지 않았으면 프로젝트의 할 일입니다.
  - 세부정보: 블록의 글, 주장과 근거, 태그, 참조한 블록과 그 상태입니다. 노트의 블록 ⋯ 메뉴의 「세부정보」도 이것을 엽니다. 「노트에서 보기」는 원래 블록으로, 「작업에서 보기」는 그 주장의 작업으로 갑니다.
- **맡기기:** 세부정보의 「맡기기」는 작업 하나와 새 대화 하나를 만듭니다. 이 블록이 그 작업의 주장 C-01이 되고, 노트의 블록에 이름표가 붙습니다. 창에서 덧붙일 말을 적고 에이전트 · 모델을 고릅니다. 대화는 반례부터 찾고 나서 근거를 보고하고, 정의는 답을 아는 예에서 확인합니다.
  - 단추는 맡긴 적이 없거나 폐기한 블록, 맡은 작업을 닫아 이어 갈 곳이 없는 블록에만 있습니다. 열린 작업의 주장은 의견을 보내 이어 갑니다.
  - 작업 형식 2를 켜지 않은 프로젝트에서는 단추 대신 까닭을 보입니다.
- **수치 계산과 기호 계산의 결과:** 주장의 근거와 작업의 실행 기록에 결과와 근거의 세기가 함께 보입니다. 에이전트가 보고한 값이고, 어느 것도 증명이 아닙니다.
  - 수치 계산: 「반례 없음 · 표본」은 고른 값에서만, 「반례 없음 · 범위 전체」는 적힌 범위에서 빠짐없이 본 것입니다. 「반례 있음」에는 그 값이 붙습니다.
  - 기호 계산: 「식 확인됨」에는 쓴 조건이 붙습니다. 「식이 다름」은 두 식이 다른 값을 찾은 때만 쓰고, 도구가 가리지 못했으면 「확인 못 함」입니다.
- **Lean 증명:** 세부정보의 「Lean 증명」은 그 블록의 이름표가 붙은 Lean 문장과 마지막 검사의 결과를 보입니다. 「증명됨」은 앱이 돌린 검사에서만 나옵니다.
  - 「증명됨」은 보이는 Lean 문장이 참이라는 뜻입니다. 블록의 글과 같은 뜻인지는 말해 주지 않습니다. 「조건부」는 아직 증명하지 않은 가정이 남은 것이고, 「문장만」은 증명이 없는 것입니다.
  - Lean 코드가 바뀌면 「다시 확인」이 붙습니다. 검사가 오류로 끝나면 앞의 결과를 그대로 두고 오류를 보입니다.
- **뜻 점검:** 검증한 것이 블록의 글과 같은 뜻인지 봅니다. 세부정보의 「점검 맡기기」를 누르면 새 대화가 Lean 문장과 계산 코드를 읽어 「검증한 식」으로 옮기고, 블록의 글과 견줍니다. 그 대화는 점검 결과만 적을 수 있고, 보고를 마치면 저절로 보관됩니다.
  - 검증한 대화는 자기 일을 점검하지 못합니다. 새 대화에는 블록의 글, 정의, Lean 문장, 계산의 명령과 결과만 주고, 검증한 대화의 설명은 주지 않습니다.
  - 결과는 「일치」나 「다름」이고, 다르면 갈리는 점을 짧은 물음으로 보입니다. 블록의 글, Lean 문장, 계산이 바뀌면 「다시 확인」이 붙습니다. 승인한 블록에서 「다름」이 나오면 블록도 「다시 확인」이 됩니다.
  - 「검증한 식」도 에이전트가 옮긴 글입니다. 바로 위의 Lean 문장이 검사한 코드 그대로입니다.
- **막힌 길과 쓴 정리:** 에이전트는 실패한 방법과 까닭을 주장에 적습니다. 근거로 확인한 실패와 근거 없이 그만둔 것을 나눠 보입니다. 막힌 길을 적어도 주장의 상태는 바뀌지 않습니다. 다른 정리를 쓰면 그 조건이 여기서 성립하는지 하나씩 적고, 성립하지 않는 조건이 있는 정리는 근거로 받지 않습니다.
- **시작 자료:** 블록을 맡기면 앱이 쓰는 정의, 쓸 만한 정리와 그 조건, 막힌 길, 아직 증명하지 않은 가정을 골라 새 대화에 줍니다. 참조와 태그로만 고르고 증명은 넣지 않습니다.
- **먼저 찾기:** 에이전트는 검증하기 전에 모든 프로젝트의 블록과, 이 컴퓨터에 받아 둔 Mathlib의 선언을 찾습니다. 맞는 것이 있으면 베끼지 않고 링크하고 조건을 여기서 확인합니다. 없으면 무엇으로 찾았는지 작업의 과정에 적습니다. 찾는 글은 이 컴퓨터 밖으로 나가지 않습니다.
- **검사 설정:** 표 머리줄의 「검사 설정」에서 검증 코드 폴더를 만들고, 검사 명령을 허락하고, 검사를 시작하고 멈춥니다. 허락은 사용자만 하고, 프로젝트와 컴퓨터마다 한 번입니다.
  - 명령이나 그 도구 파일이 바뀌면 무엇이 바뀌었는지 보이고 다시 묻습니다. 그때까지 돌지 않습니다.
  - 검사는 한 번에 하나만 돕니다. 저장소가 아니라 앱 설정 폴더의 사본에서 돌아, 도는 동안 저장소를 고쳐도 섞이지 않습니다. 인터넷이 없고, 빌드 결과와 임시 파일만 쓸 수 있습니다. 사용자의 파일은 사본과 깔린 Lean밖에 읽지 못합니다. 확장을 끄면 돌던 검사도 멈춥니다. 지금은 맥에서만 돕니다.
  - Lean 라이브러리(Mathlib 등)는 「검사 설정」에서 크기를 보고 「받기」를 누를 때만 받습니다. 받기 전에는 검사하지 않습니다. 꺼진 「검사」 · 「받기」 단추를 가리키면 꺼진 까닭을 보입니다. 받는 프로그램은 인터넷(https)을 쓰지만 사용자의 파일과 앱 설정은 읽지 못하고, 127.0.0.1의 다른 프로그램에 붙지 못합니다. 받을 때 프로젝트의 파일은 쓰지 않습니다. 그 판의 Lean이 없으면 함께 받습니다. elan은 미리 깔려 있어야 합니다.
  - Lean과 라이브러리의 판이 모두 같은 프로젝트는 한 벌을 함께 씁니다. 검사에는 그 복제본을 주어, 한 프로젝트의 검사가 다른 프로젝트의 라이브러리를 바꾸지 못합니다. 복제본은 디스크를 거의 더 쓰지 않지만, 처음 만들 때 1분쯤 걸립니다. 「삭제」는 함께 쓰는 한 벌을 지우고, 다시 받을 수 있습니다.
  - **수정 권한:** 스위치를 켜면 앱 수정 대화가 이 프로젝트의 검사 명령 파일, Lean 코드, 검사 도구를 파일 도구로 고칩니다. 기본은 꺼짐이고 사용자만 켜며, 켤 때 보인 폴더까지만 됩니다. 앱 수정 대화의 격리가 켜진 컴퓨터에서만 듣습니다. 확장을 끄거나 프로젝트를 빼면 막히고, 되돌리면 다시 듣습니다. 바뀐 명령이나 도구는 다시 허락해야 돕니다.
- **라이브러리의 블록:** 여러 연구가 쓰는 정의와 정리는 개념노트에 블록으로 둡니다. 개념노트에서도 상태를 보고, 맡기고, 판정합니다. 프로젝트의 노트에 끼워 넣거나 참조하면 글과 상태가 원래 블록과 같습니다. 세부정보의 「쓰는 노트」는 그 블록을 쓰는 프로젝트의 노트를 모두 보입니다.
  - 작업과 판정은 라이브러리에, 계산과 Lean 코드는 사용자가 「검증 코드를 둘 프로젝트」로 고른 저장소 하나에 둡니다. 고르기 전에는 맡기지 못합니다. 「검사 설정」에서 바꿉니다.
  - 「검사 설정」은 이 프로젝트의 Lean과 mathlib의 버전이 그 저장소와 같은지 보입니다. 다르면 그 코드를 불러 쓸 수 없습니다.
- **라이브러리에 올리기:** 승인한 블록의 세부정보에 이 단추가 있습니다. 개념노트를 고르면 블록을 그 노트의 끝으로 옮기고, 원래 자리에는 끼워 넣습니다.
  - 참조하는 블록이 라이브러리에 없으면 함께 옮길 것을 보입니다. 그 가운데 판정이 끝나지 않은 것이 있으면 올리지 못합니다.
  - 새 대화가 코드를 옮기고 다시 검사합니다. 사용자가 라이브러리에서 다시 승인하기 전까지 「승인」이 아닙니다.
- **쓰는 블록을 지울 때:** 노트를 지우기 전에 그 노트의 블록을 쓰는 노트를 보입니다. 편집하다 블록을 지웠으면 편집을 마칠 때 알립니다.
- **판정:** 세부정보의 주장 카드에서 승인하거나 의견을 보냅니다. 멈춤과 폐기는 카드의 ⋯에 있습니다. 카드는 작업 문서의 것과 같아서, 어느 쪽에서 판정해도 두 곳에 같이 보입니다. 닫은 작업과 작업 형식 2를 켜지 않은 프로젝트에서는 읽기만 합니다.
- **견주어 보기:** 「다시 확인」인 블록을 열면 승인한 때의 글과 지금 글을 겹쳐 보입니다. 지운 말에는 줄을 긋고 더한 말에는 밑줄을 칩니다. 「변경사항」 대신 「지금 글」이나 「승인한 글」만 볼 수도 있습니다. 참조한 블록이 바뀌었으면 「참조」의 그 카드 아래에 같은 꼴로 보입니다. 승인한 글은 그 노트의 git 이력에서 찾으므로, 커밋한 적이 없는 글이면 찾지 못했다고 알립니다.
- **노트의 블록 띠:** 제목 띠의 ⋯ 앞에 상태가 보이고, 누르면 세부정보가 열립니다. 끼워 넣은 블록에는 원래 블록의 상태가 보입니다. 「검증 전」인 블록에는 두지 않습니다.
- **상태는 저장하지 않습니다.** 블록의 이름표(`rw-claim`)를 가리키는 작업의 주장에서 읽을 때마다 계산합니다. 가리키는 주장이 여럿이면 나중 작업의 나중 주장을 봅니다.
  - 주장이 없으면 「검증 전」, 근거가 아직 없으면 「검증 중」, 근거가 왔고 판정이 없으면 「판정 대기」, 부정 결과면 「반례 있음」입니다.
  - 판정한 뒤에는 「승인」 · 「고칠 것」 · 「멈춤」이고, 부정 결과를 승인하면 「성립하지 않음」입니다. 승인한 뒤 주장이나 근거가 바뀌면 「다시 확인」입니다.
  - 블록의 글이 바뀌거나, 참조한 블록과 거기서 정의로 이어지는 블록의 글이 바뀌어도 「다시 확인」입니다. 무엇이 바뀌었는지는 주장 카드가 알립니다. 제목 · 태그 · 색 · 빈칸만 바꾸거나 참조 줄만 고친 것은 세지 않고, 글을 되돌리면 승인으로 돌아옵니다.
- **바뀐 날**은 그 블록의 줄을 마지막으로 고친 커밋과 주장의 판정 · 보고 가운데 나중 날입니다. 커밋하지 않은 줄은 파일을 고친 때입니다.
### 목적
- 정리와 정의는 여러 노트에 흩어져 있어, 무엇을 확인했고 무엇이 남았는지 한눈에 보기 어렵습니다.
### 의도
- 사용자의 판정이 필요한 것부터 보이고, 상태는 늘 노트와 작업의 지금 내용에서 나옵니다.
### 종결 조건
- 사용자가 이 화면을 실제 연구에 쓴다.
- 사용자는 할 일에서 정리를 열어 판정까지 마친다.
### 범위 밖
- 문헌노트에는 블록을 두지 않습니다. 논문의 정리는 개념노트에 인용과 함께 둡니다.
### 중단 조건
- 사용자가 노트의 블록 띠만으로 상태를 충분히 볼 때.
### 지킬 것
- 목록과 상태를 따로 저장하지 않습니다.
- 「모두」는 프로젝트의 블록을 빠뜨리지 않습니다.
- 계산 · Lean · 판정을 하나로 합친 「검증됨」을 쓰지 않습니다.
- 허락하지 않았거나 허락한 뒤 바뀐 검사 명령은 돌리지 않습니다.
- 「증명됨」은 이 컴퓨터의 앱이 돌린 검사의 결과에서만 보입니다.
### 결정
- **열면 할 일만 보이고, 나머지는 상태를 「모두」로 바꾸어 본다.** (2026-12-22)
  - 까닭: 사용자가 지금 볼 것이 먼저 보입니다. 버린 안은 처음부터 모두 보이는 것입니다.
  - 다시 볼 때: 사용자가 열 때마다 「모두」로 바꿀 때.
  - 출처: 명세 123
- **세부정보는 오른쪽 레일에 새로 둔 칸에 보인다. 사용자 결정 「정보페이지 말고, 새로 버튼을 두는게 좋지 않을까?」.** (2026-12-22)
  - 까닭: 끄면 버튼과 칸만 빠지고 본체의 정보 칸은 그대로입니다. 버린 안은 「정보」 칸에 절을 더하는 것입니다.
  - 다시 볼 때: 버튼을 내는 확장이 여럿이 되어 레일이 길어질 때.
  - 출처: 명세 123
- **계산 결과에는 근거의 세기를 늘 붙인다. 사용자 결정 「모두 넣어서 수치·기호 구분 시작」.** (2026-12-23)
  - 까닭: 표본 몇 개와 범위 전체를 본 결과가 같은 말로 보이면 판정이 어긋납니다. 버린 안은 「반례 없음」만 보이고 방법은 실행 기록에만 두는 것입니다.
  - 다시 볼 때: 에이전트가 「범위 전체」를 잘못 적는 일이 나올 때.
  - 출처: 명세 123
- **검사 명령은 저장소에, 허락은 이 컴퓨터의 앱 설정 폴더에 둔다. 사용자 결정 「검사 명령 시작」.** (2026-12-23)
  - 까닭: 에이전트는 저장소를 고칠 수 있지만 설정 폴더에는 닿지 못합니다. 버린 안은 허락도 저장소에 두는 것입니다.
  - 다시 볼 때: 컴퓨터마다 허락하는 것이 번거로울 때.
  - 출처: 명세 123
- **결과 파일이 앱이 적은 것과 다르면 결과를 보이지 않는다.** (2026-12-23)
  - 까닭: 파일을 고쳐 「증명됨」을 만들 수 없습니다. 버린 안은 저장소의 결과를 그대로 믿는 것입니다. 대신 다른 컴퓨터에서는 다시 검사해야 합니다.
  - 다시 볼 때: 컴퓨터를 옮길 때마다 다시 검사하는 것이 번거로울 때.
  - 출처: 명세 123
- **판정은 작업 문서의 주장 카드를 그대로 써서 한다.** (2026-12-22)
  - 까닭: 판정의 규칙(본 근거의 지문, 의견 전달)이 한 곳에만 있습니다. 버린 안은 이 칸에 판정 단추를 따로 만드는 것입니다.
  - 다시 볼 때: 이 칸에만 필요한 판정 정보가 많아져 카드가 어긋날 때.
  - 출처: 명세 123
- **견주어 보기는 한 글에 바뀐 곳을 겹친다. 사용자 결정 「겹쳐 보기」.** (2026-12-23)
  - 까닭: 바뀐 곳이 바로 보이고 노트의 버전 기록과 읽는 법이 같습니다. 버린 안은 승인한 글과 지금 글을 위아래로 두는 것입니다.
  - 다시 볼 때: 글이 많이 바뀌어 겹친 글을 읽기 어려운 일이 잦을 때.
  - 출처: 명세 123
- **승인한 때의 글은 저장하지 않고 git 이력에서 찾는다.** (2026-12-23)
  - 까닭: 노트의 글을 두 곳에 두지 않습니다. 지문의 해시와 같은 글만 고르므로 다른 때의 글을 보이지 않습니다. 버린 안은 판정에 글을 함께 적는 것입니다.
  - 다시 볼 때: 커밋하지 않은 글을 승인해 찾지 못하는 일이 잦을 때.
  - 출처: 명세 123
- **참조한 정리가 증명에 쓰는 정리는 「다시 확인」에서 따라가지 않는다.** (2026-12-23)
  - 까닭: 정리의 문장은 증명에 쓴 다른 정리가 바뀌어도 그대로지만, 정의가 바뀌면 문장의 뜻이 바뀝니다. 버린 안은 참조를 끝까지 따라가는 것입니다. 바탕의 정리 하나를 고치면 상관없는 정리까지 다시 확인하게 됩니다.
  - 다시 볼 때: 바탕의 정리가 틀린 것을 고쳤는데 그것에 기댄 정리를 놓쳤을 때.
  - 출처: 명세 123
- **블록 하나를 맡기면 작업 하나와 새 대화 하나가 생긴다.** (2026-12-22)
  - 까닭: 형식 2는 대화 하나에 작업 하나이고, 본체의 「작업 추가」와 같은 길을 씁니다. 버린 안은 블록 여럿을 한 작업에 모으는 것입니다.
  - 다시 볼 때: 서로 기대는 블록을 한꺼번에 맡길 일이 잦을 때.
  - 출처: 명세 123

<!-- en -->
- **It opens on the to-dos only.** A to-do is "Awaiting verdict", "Check again" or "Counterexample". The orange number in the left sidebar counts the same three. Set the status to "All" to see every block in the project.
- **Scope:** at first only this project's blocks are listed. "All" lists the blocks of every project, with the project's name. Clicking a row of another project goes to that project and opens the details there.
- **Find and filter:** find by title, text, tag, condition or Lean name, and filter by kind, tag and status. When a concept note has the same name as a tag, its aliases also find the block.
  - When the pane is narrow, the filter boxes do not shrink. Each name and its box move to the next line together, so the selected value stays readable (1/2).
- **Sort:** click a table header to sort by that column, and click again to reverse. Blocks with several tags sort by the first one. The list starts with the most recently changed.
- **Group:** group by note or tag, and fold a group. Each group shows its blocks and to-dos. A block with several tags appears under each of them, but the number in the header counts it once.
- **Used** is how many places reference or embed the block. You can sort by it.
- **Archive:** "Archive" in the details hides a block you no longer use from the lists. The note, the code and the records stay as they are. Set the status to "Archive" to see archived blocks and restore them at any time. An archived block that gets a to-do comes back to the list.
- **Clicking a row** opens that block's details in the "Machine verification" pane on the right. The table and the chosen row stay.
- **The right rail button** sits below the divider under the core icons on project screens. Its orange number is the project's to-dos. The pane has two views.
  - List: the blocks of the open note, one per line, to-dos first. With no note open, it is the project's to-dos.
  - Details: the block's text, the claim and its evidence, tags, and the referenced blocks with their status. "Details" in a block's ⋯ menu opens it too. "Show in the note" goes to the block, and "Open in the task" goes to the claim's task.
- **Hand over:** "Hand over" in the details creates one task and one new conversation. The block becomes claim C-01 of that task, and the block in the note gets a label. In the dialog, add a note and choose the agent and model. The conversation looks for a counterexample first and then reports evidence; a definition is checked on examples with known answers.
  - The button is only on blocks never handed over or dropped, and on blocks whose task was closed with nowhere to continue. A claim of an open task continues by sending a comment.
  - A project that has not turned on task format 2 shows the reason instead of the button.
- **Numerical and symbolic results:** a claim's evidence and the task's run log show each result with how strong it is. The agent reports them, and none of them is a proof.
  - Numerical: "No counterexample · Sample" covers only the chosen values, and "No counterexample · Whole range" covers the stated range with nothing left out. "Counterexample" comes with its values.
  - Symbolic: "Formula holds" comes with the conditions used. "Formula differs" is only for a value where the two sides were found to differ; when the tool could not tell, it is "Undecided".
- **Lean proof:** "Lean proof" in the details shows the Lean statement carrying the block's label and the result of the last check. "Proved" comes only from a check that the app ran.
  - "Proved" means the Lean statement shown is true. It does not say that the statement means the same as the block. "Conditional" rests on hypotheses not proved yet, and "Statement only" has no proof.
  - When the Lean code changes, "Recheck" appears. When a check ends in an error, the earlier result stays and the error is shown.
- **Meaning check:** tells whether what was verified means the same as the block. "Have it checked" in the details opens a new conversation that reads the Lean statement and the computation code, writes them as "What was verified", and compares that with the block. That conversation can write only the result of the check, and it is archived by itself once it has reported.
  - The conversation that did the verification cannot check its own work. The new one gets only the block's text, the definitions, the Lean statement, and the commands and results of the computations, not the earlier explanation.
  - The result is "Same" or "Different", and differences are shown as short questions. When the block's text, the Lean statement or the computation changes, "Recheck" appears. "Different" on an approved block also turns the block to "Check again".
  - "What was verified" is itself written by an agent. The Lean statement just above it is the checked code as it is.
- **Tried methods and theorems used:** the agent writes each method that failed, and why, in the claim. Failures confirmed by evidence are shown apart from methods given up without evidence, and neither changes the claim's status. For each theorem it uses, the agent checks every condition here, and a theorem with a condition that does not hold is not accepted as evidence.
- **Starting material:** when a block is handed over, the app gives the new conversation the definitions it uses, results that may help with their conditions, methods already tried, and hypotheses not proved yet. They are chosen by references and tags only, without proofs.
- **Search first:** before verifying, the agent searches the blocks of every project and the declarations of the Mathlib copy on this computer. It links a match instead of copying it and checks its conditions here. If nothing matches, it writes in the task what it searched for. The search text does not leave this computer.
- **Check settings:** "Check settings" in the table's header makes the verification folder, approves the check command, and starts and stops a check. Only the user approves, once per project and computer.
  - When the command or one of its tool files changes, the app shows what changed and asks again. It does not run until then.
  - One check runs at a time. It runs on a copy in the app's settings folder, not in the repository, so edits made meanwhile do not mix in. It runs without internet access, writing only build output and temporary files. Of your files it can read only the copy and the installed Lean. Turning the extension off stops a running check. For now it runs on macOS only.
  - A Lean library (such as Mathlib) is downloaded only when you press "Download" in Check settings after seeing its size. No check runs before that. Pointing at a disabled "Check" or "Download" button shows why it is disabled. The downloader uses the internet (https only) but cannot read your files or the app's settings, or connect to other programs at 127.0.0.1. If that version of Lean is missing, it is downloaded too. elan must already be installed.
  - Projects whose Lean and library versions all match share one copy. Each check gets a clone of it, so one project's check cannot change another project's library. A clone takes almost no extra disk, but making it the first time takes about a minute. "Delete" removes the shared copy, which can be downloaded again.
  - **Editing:** when the switch is on, app conversations may edit this project's check command file, Lean code and check tools with their file tools. It is off by default, only the user turns it on, and it covers the folders shown at that moment. It works only on a computer where app conversations are sandboxed. Turning the extension off or removing the project suspends it, and undoing that resumes it. A changed command or tool still needs approval again.
- **Library blocks:** definitions and theorems that several studies use live as blocks in concept notes. You see their status, hand them over and judge them there. A project note that embeds or references one shows the same text and status. "Used in" in the details lists every project note that uses the block.
  - Tasks and verdicts stay in the library. Calculations and Lean code stay in the one repository you choose as "Project that keeps the code". Until you choose it, library blocks cannot be handed over. Change it in "Check settings".
  - "Check settings" shows whether this project uses the same Lean and mathlib versions as that repository. If they differ, its code cannot be imported.
- **Move to the library:** the details of an approved block have this button. Choose a concept note: the block moves to the end of that note and is embedded where it was.
  - Referenced blocks missing from the library are shown and move along. If one of them still needs a verdict, nothing moves.
  - A new conversation moves the code and checks it again. The block is not "Approved" until you approve it again in the library.
- **Deleting a block in use:** before a note is deleted, you see the notes that use its blocks. If you delete a block while editing, you are told when you finish editing.
- **Verdict:** approve or send a comment on the claim card in the details. Pause and drop are in the card's ⋯. It is the same card as in the task document, so a verdict given in either place shows in both. Closed tasks, and projects that have not turned on task format 2, are read-only.
- **Compare:** opening a "Check again" block lays the approved text over the current one, with removed words struck through and added words underlined. "Now" and "Approved" show one text alone. When a referenced block changed, the same view appears under its card in "References". The approved text comes from the note's git history, so text that was never committed is reported as not found.
- **The block's bar in a note** shows the status before the ⋯, and clicking it opens the details. An embedded block shows the status of the original. A "Not checked" block shows nothing.
- **Status is not stored.** It is worked out on every read from the task claim that points to the block's label (`rw-claim`). When several claims point to it, the later claim of the later task counts.
  - With no claim the block is "Not checked"; with a claim that has no evidence yet, "Checking"; with evidence and no verdict, "Awaiting verdict"; with a negative result, "Counterexample".
  - After a verdict it is "Approved", "Needs changes" or "Paused", and an approved negative result is "Does not hold". When the claim or its evidence changes after approval, it is "Check again".
  - It is also "Check again" when the text of the block changes, or the text of a block it references or of a definition reached from there. The claim card says what changed. Changing only the title, tags, color, spacing or the reference line does not count, and restoring the text brings back "Approved".
- **Changed** is the later of the last commit that touched the block's lines and the claim's verdict or report. For lines not committed yet, it is when the file was edited.
### Purpose
- Theorems and definitions are spread over many notes, so it is hard to see what has been checked and what is left.
### Intent
- What needs the user's verdict comes first, and every status comes from what the notes and tasks say now.
### Done when
- The user uses this screen in real research.
- The user opens a theorem from the to-dos and finishes its verdict.
### Out of scope
- Literature notes hold no blocks. A theorem from a paper lives in a concept note with its citation.
### Stop when
- The block bar in the note alone shows the user enough of the status.
### Keep
- The list and the statuses are not stored anywhere.
- "All" never leaves out a block of the project.
- There is no single "verified" that merges computation, Lean and the verdict.
- A check command that is not approved, or changed since, never runs.
- "Proved" appears only from a check that this computer's app ran.
### Decisions
- **It opens on the to-dos only, and the rest appears when the status is set to "All".** (2026-12-22)
  - Why: what the user should look at now comes first. The rejected option was showing everything from the start.
  - Revisit when: the user switches to "All" every time.
  - Source: spec 123
- **Details appear in a new pane of the right rail. The user's decision "wouldn't a new button be better than the Info page?".** (2026-12-22)
  - Why: turning it off removes only the button and the pane, and the core Info pane stays as it is. The rejected option was adding a section to Info.
  - Revisit when: several extensions add buttons and the rail gets long.
  - Source: spec 123
- **A calculation's result always shows how strong it is. The user's decision: include all three marks.** (2026-12-23)
  - Why: when a few samples and a whole range read the same, the verdict goes wrong. The rejected option was showing only "No counterexample" and keeping the method in the run log.
  - Revisit when: agents report "Whole range" wrongly.
  - Source: spec 123
- **The check command is kept in the repository, and its approval in this computer's app settings folder. The user's decision: start the check command.** (2026-12-23)
  - Why: agents can edit the repository but cannot reach the settings folder. The rejected option was keeping the approval in the repository too.
  - Revisit when: approving on each computer is a burden.
  - Source: spec 123
- **A result file that differs from what the app wrote is not shown.** (2026-12-23)
  - Why: editing the file cannot make "Proved". The rejected option was trusting the result in the repository. In return, another computer has to check again.
  - Revisit when: checking again after moving between computers is a burden.
  - Source: spec 123
- **Verdicts use the claim card of the task document as it is.** (2026-12-22)
  - Why: the rules of a verdict (the fingerprint of the evidence seen, delivery of comments) stay in one place. The rejected option was separate verdict buttons in this pane.
  - Revisit when: this pane needs verdict information of its own and the card no longer fits.
  - Source: spec 123
- **Compare lays the changes over one text. The user's decision: overlay.** (2026-12-23)
  - Why: the changes stand out at once, and it reads like the version history of a note. The rejected option was the approved and current texts one above the other.
  - Revisit when: texts often change so much that the overlay is hard to read.
  - Source: spec 123
- **The approved text is not stored; it is found in the git history.** (2026-12-23)
  - Why: the text of a note is not kept in two places, and only text matching the recorded hash is used, so text from another time is never shown. The rejected option was saving the text with the verdict.
  - Revisit when: approved text is often not found because it was not committed.
  - Source: spec 123
- **"Check again" does not follow the theorems that a referenced theorem uses in its proof.** (2026-12-23)
  - Why: a theorem's statement stays the same when another theorem used in its proof changes, but its meaning changes when a definition does. The rejected option was following references to the end, which would reopen unrelated theorems whenever one basic theorem is edited.
  - Revisit when: a wrong basic theorem is fixed and a theorem resting on it is missed.
  - Source: spec 123
- **Handing over one block creates one task and one new conversation.** (2026-12-22)
  - Why: format 2 keeps one task per conversation, and it uses the same path as the core "Add task". The rejected option was gathering several blocks in one task.
  - Revisit when: the user often hands over blocks that depend on each other together.
  - Source: spec 123
