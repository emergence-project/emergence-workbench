---
id: suggestions
card: feature
tier: core
status: done
definition: layout/common
component: 수정 검토
title: { ko: 내 문단에 대한 제안, en: Suggestions on your paragraphs }
goal:
  ko: 사용자는 에이전트가 자신이 쓴 문단을 고치려 할 때 본문이 바뀌지 않은 채 제안으로 받고, 승인 · 거절 · 댓글로 정한다.
  en: When an agent tries to change a paragraph the user wrote, the user gets it as a suggestion while the text stays as it is, and decides with approve, reject or comment.
summary:
  ko: 에이전트가 앱을 거쳐 사용자가 쓴 문단을 고치면 본문은 그대로이고 제안으로 남습니다. 승인하면 그때 파일에 들어가고, 댓글은 사용자가 고른 대화가 받고 기록에도 남습니다. 처음 값은 그 노트를 만든 대화입니다. 노트와 개념노트가 같습니다.
  en: When an agent changes a paragraph the user wrote through the app, the text stays as it is and the change stays as a suggestion. It goes into the file only when the user approves it, and the user's comment goes to the conversation the user picks and is also kept in the records. At first that is the conversation that made the note. Notes and concept notes work the same.
code:
  - apps/web/src/NoteSuggestions.tsx
  - apps/web/src/BodyEdit.tsx
  - apps/web/src/SuggestionReview.tsx
  - apps/web/src/suggestionView.ts
  - apps/web/src/suggestionText.ts
  - apps/web/src/ReviewPane.tsx
  - apps/web/src/InlineEdits.tsx
  - apps/server/src/agentSuggest.ts
  - apps/server/src/agentSmallFix.ts
  - apps/server/src/agentSuggestChat.ts
  - apps/server/src/agentSuggestRevise.ts
  - apps/server/src/agentSuggestLanded.ts
  - apps/server/src/noteComments.ts
  - apps/server/src/routes/noteComments.ts
  - packages/core/src/note-tools.ts
  - packages/core/src/edit-talk.ts
  - packages/core/src/contract/commentMark.ts
  - apps/web/src/commentTo.ts
  - apps/web/src/commentSpot.ts
  - apps/web/src/CommentReceiver.tsx
  - apps/web/src/CommentSaid.tsx
was: [project/suggestions]
---
<!-- ko -->
- 에이전트가 앱(MCP · 수정 요청)을 거쳐 노트를 고칠 때, 사용자가 쓴 문단은 바로 바꾸지 않고 제안으로 남깁니다. 사용자가 쓴 문단은 git 기록에서 마지막으로 고친 이가 사용자인 문단이고, 아직 올리지 않은 글도 듭니다. 에이전트가 쓴 문단은 바로 고치고 수정 검토 표에 오릅니다.
- 작은 실수(오타 · 띄어쓰기 · 깨진 링크와 번호, 같은 노트의 다른 식이나 정의로 확인되는 부호 · 첨자 · 단위)는 사용자의 문단이어도 바로 고치고 [버전 기록](#/about/notes/note-history)에 이유를 남깁니다(12/26, 명세 136). 버전 기록이 없는 LaTeX 노트와 커밋하지 못한 고침은 이유와 함께 수정 검토에 오릅니다. 고친 뒤에도 사용자의 문단입니다. 작다고 한 고침이 한 문단을 넘으면 제안으로 남습니다. 바뀐 글자(지운 글자와 더한 글자의 합)는 한 번에 보낸 고침을 문단마다 합쳐서 재고, 30자를 넘으면 그 문단의 작은 고침이 모두 제안으로 남습니다(12/27).
- 사용자가 확인한 노트와 잠긴 노트에서는 새 문단과 작은 실수까지 모두 제안으로 남습니다. 확인한 뒤 본문이 바뀐 「확인 뒤 고침」 노트도 같고, 사용자가 「확인 전」으로 되돌리면 풀립니다(12/29, 명세 156). ✓가 붙은 노트에서 제안을 승인하면 ✓가 남고 확인한 날이 오늘로 바뀝니다. 「해결」한 프로젝트 노트도 이렇게 지킵니다. 잠긴 노트의 제안은 잠금을 푼 뒤 승인합니다. 새 문단의 제안은 앞 문단과 함께 보입니다.
- 오른쪽 레일의 「수정 검토」 패널은 그 문서에서 정할 것을 한 목록으로 보입니다. 아직 넣지 않은 제안과, 에이전트가 이미 노트에 쓴 고침이 모두 「제안 n」입니다. 이미 쓴 것에는 「노트에 반영됨」 태그가 붙습니다. 레일의 주황 수는 이 목록의 제안 수입니다.
- 이 패널이 열려 있는 동안 읽는 본문에 뺀 글(분홍 취소선)과 넣은 글(초록)이 제자리에 보이고, 그 뒤에 「제안 n」 태그가 붙습니다. 절반 넘게 바뀐 문단은 이전 문단과 새 문단을 위아래로 보입니다. 지운 문단은 있던 자리에 취소선으로 보입니다. 패널을 닫으면 본문에는 지금 파일의 글만 있습니다.
- 번호는 본문의 차례이고, 본문의 태그와 패널이 같습니다. 본문의 바뀐 글이나 태그를 누르면 패널의 그 제안으로 가고, 패널의 제안을 누르면 본문이 그 자리로 갑니다.
- 패널의 제안에는 바뀐 낱말만 보입니다. 절반 넘게 바뀐 문단은 이전 글과 새 글을 위아래로 끝까지 보입니다. 길어도 자르지 않습니다(12/28). 에이전트의 이유가 첫 댓글이고, 주고받은 말은 그 아래 「ㄴ」로 이어집니다. 끝의 「에이전트에게 답하기」에 묻거나 고칠 점을 적습니다. 본문에서 자리를 찾지 못한 제안은 그렇다고 적고 이전 글과 새 글을 모두 보입니다.
- 버튼은 어느 제안이나 댓글 · 수정 · 거절 · 승인 차례입니다. 「수정」은 새 글을 직접 고쳐 승인합니다. 이미 노트에 쓴 고침을 거절하면 그 부분이 수정 전 글로 돌아갑니다.
- 「에이전트에게 답하기」 칸에는 댓글을 받을 대화가 늘 보입니다(12/28). 처음 값은 이 노트를 만든 대화입니다. 그 대화가 없거나 지워졌으면 이 노트의 댓글로 연 대화, 그것도 없으면 주 대화가 받습니다. 주 대화가 일하는 중이거나 아직 열지 않았으면 새 대화가 받습니다. 만든 대화가 보관돼 있을 때도 같습니다. 만든 대화가 아닌 까닭은 칸 아래 한 줄로 보입니다. 앱은 12/28부터 새 노트를 만든 대화를 이 컴퓨터의 앱 설정 폴더에 적습니다. 그 전의 노트는 만든 대화가 없는 노트로 다룹니다.
- 받을 대화를 누르면 보관하지 않은 모든 대화에서 찾아 고릅니다. 「새 대화」를 고르면 모델도 고릅니다. 고른 것은 그 댓글 하나에만 쓰입니다. 앱 개발 대화처럼 다른 곳의 대화와 읽기만 하는 대화는 답만 하고 노트를 고치지 않습니다. 1시간 넘게 쉰 대화면 앞 내용을 다시 읽는다고 알리고, 앱이 받을 대화를 바꾸지는 않습니다.
- 받을 대화가 일하는 중이면 댓글은 그 차례가 끝날 때까지 기다립니다. 그동안 「기다리는 중」과 「새 대화로 바꾸기」가 보입니다. 바꾸면 그 댓글을 거두고 글을 입력란에 돌려놓습니다. 이미 노트에 쓴 제안에는 기다리는 동안에도 댓글을 더 쓸 수 있고, 그 대화가 함께 읽습니다.
- 답은 댓글 자리에 답한 대화의 이름과 함께 붙습니다. 이름을 누르면 오른쪽 에이전트 패널에서 그 대화의 이 댓글이 열립니다. 대화에서는 댓글 위에 노트와 제안 번호, 「수정 검토에서 보기」가 있습니다. 이미 정한 제안이면 「기록에서 보기」입니다. 댓글로 시작한 대화에는 「댓글」 태그가 붙습니다. 대화에서 이어 쓴 말은 댓글에 붙지 않습니다.
- 이미 노트에 쓴 제안에 단 댓글은 그 노트의 기록에 질문으로 남고, 받은 대화의 답이 이어집니다. 고쳐 달라는 말이면 에이전트가 글을 다시 고치고, 그 글도 「수정 검토」에 남습니다. 개념노트도 같고, 그때 기록은 라이브러리에 있습니다(12/28). 기록을 붙일 수 없는 글(`main.tex` 등)에는 「댓글」이 없습니다.
- 「수정」을 누르거나 본문의 바뀐 곳을 두 번 누르면 본문의 그 문단에 커서가 생겨 그 자리에서 고칩니다. 글자 모양과 자리는 읽을 때와 같고, 왼쪽 줄 하나가 고치는 문단을 알립니다. 수식과 인용은 커서가 들어갔을 때만 원문으로 보입니다. 패널의 그 제안에는 「본문에서 수정하는 중」이 보입니다. 본문에 자리가 없는 제안은 패널에서 고칩니다.
- 「저장하고 승인」이나 ⌘↵를 누르면 고친 글이 노트에 들어가고 제안이 끝납니다. 「취소」나 Esc를 누르면 파일과 제안이 그대로입니다. 다른 곳을 눌러도 저장하지 않고, 적던 글은 다른 패널에 다녀와도 남습니다. 고치는 사이 그 문단이 바뀌었으면 저장하지 않고 지금 글을 위에 보입니다. 그때는 「적은 글로 바꾸기」를 눌러야 바뀝니다.
- 에이전트가 댓글의 답을 쓰는 동안에도 직접 고친 글은 저장할 수 있습니다(12/28). 고치지 않은 제안의 「승인」과 「모두 승인」은 답이 끝날 때까지 막힙니다. 저장하면 제안이 끝나므로 답은 제안 아래가 아니라 대화에서 봅니다. 대화 없이 한 번짜리 실행이 쓴 답은 기록에 남습니다. 버튼 옆 한 줄이 어디서 보는지 알립니다. 그 뒤에 에이전트가 고친 문단을 또 고치려 하면 새 제안으로 옵니다.
- 한 차례에 낸 제안이 둘 이상이면 한 줄 머리로 묶습니다. 머리에는 접기, 수, ⋯(대화 보기 · 모두 거절), 「모두 승인」이 있습니다. 접은 묶음에는 「모두 승인」이 없습니다.
- 하나를 정하면 다음 제안으로 가고 본문도 그 자리로 갑니다. ↑ · ↓로 제안을 옮기고 ⌘↵로 승인합니다. 입력란 안에서는 이 단축키가 듣지 않습니다. 패널 머리줄의 「넓게 보기」는 왼쪽의 「수정 검토」 화면을 엽니다.
- 왼쪽의 「수정 검토」 화면은 여러 노트의 제안을 같은 모양으로 모읍니다([수정 검토](#/about/common/edits)). 번호 대신 절 이름이 있고, 바뀐 낱말 대신 바뀐 문단이 보입니다(12/28).
- 에이전트 대화에서는 제안이 판단 카드로 보입니다. 카드는 바꿀 글(−)과 새 글(+)을 붙인 상자 하나에 위아래로 보이고, 바뀐 낱말만 칠합니다. 절반 넘게 바뀐 문단은 바뀐 문장만 칠하고, 그대로 남은 문장이 없으면 줄 전체를 칠합니다. 카드는 에이전트 · 이유 · 시각도 적습니다.
- 카드의 「노트에서 이 자리로」는 본문의 그 문단으로 갑니다. 그 노트가 열려 있지 않으면 엽니다. 본문에 자리가 없는 정보의 제안에는 이 버튼이 없습니다.
- LaTeX 노트도 오른쪽 레일의 「수정 검토」 패널에서 같은 목록으로 정합니다. 바뀐 글은 LaTeX 원문 그대로 보이고, 본문(편집기)에는 표시를 두지 않습니다.
- 기록 패널에는 제안 카드를 두지 않습니다. 그 고침을 한 대화의 기록에서 「고친 곳 검토」를 펼치면 기다리는 제안의 수와 수정 검토로 가는 링크가 보입니다.
- 차례가 끝난 고침은 답 아래 「노트 n」의 링크로 노트를 열어 정합니다(12/28, [에이전트 답 읽기](#/about/agents/chat-replies)). 도는 차례의 노트 고침 줄과 작은 실수의 제안 줄은 그대로 대화에 있습니다.
- 에이전트 패널의 대화에서 그 노트 고침 줄의 「고친 곳 검토」를 펼치면, 그 대화가 진행 중(보관하지 않은 대화. 쉬는 대화도 포함)일 때 판단 카드가 보여 대화에서 바로 답합니다. 보관한 대화(다른 컴퓨터의 대화 포함)에서는 카드 대신 「제안 n개가 기다립니다. 수정 검토에서 보기 ›」 한 줄이 보이고, 누르면 그 노트를 열고 오른쪽 「수정 검토」 칸의 그 제안으로 갑니다.
- 「승인」을 누르면 그때 파일에 들어갑니다(사용자의 커밋, 에이전트는 공동 작성자). 「거절」은 제안만 없애고, 파일은 그대로이며 이력에 남지 않습니다.
- 여기부터는 에이전트 대화 안의 제안 카드에서 보낸 의견입니다. 「수정 검토」의 댓글은 위처럼 고른 대화가 받고, 맡을 시간의 한도가 없습니다(12/28).
- 카드의 「댓글」을 누르면 그 상자 아래 「ㄴ」로 달린 입력란이 열립니다(12/28, 전 이름 「의견 보내기」). 적어 보낸 의견은 그 제안을 만든 에이전트 대화로 갑니다. 입력란으로 보낸 말과 같은 길이라, 그 대화가 일하는 중이면 다음 차례에 읽고, 허락을 묻는 대화면 평소처럼 묻습니다.
- 그 대화는 30분 안에 의견을 맡아야 합니다. 맡는다는 것은 그 대화의 에이전트가 의견을 읽은 것입니다. 다음 차례를 기다리거나, 자리를 기다리는 차례에 실렸거나, 에이전트에게 넘겼지만 아직 읽지 않았으면 맡지 않은 것입니다. 맡았던 의견이 읽히지 않은 채 다음 차례로 돌아오면 맡음을 거두고 시간을 다시 봅니다. 맡기 전에는 카드에 「HH:MM까지 그 대화가 맡지 않으면 이 컴퓨터의 에이전트가 고칩니다」가 보입니다.
- 시간 안에 맡지 않으면 맡음이 풀립니다. 앱은 그 대화에서 의견만 거두고(함께 기다리던 다른 지시는 남음), 그 자리에 「정한 시간(30분) 안에 맡지 않아 이 의견을 거뒀습니다. 이 컴퓨터의 에이전트가 고칩니다」 한 줄을 남깁니다. 그리고 아래의 대화가 없을 때와 같은 길(질문 기록 + 이 컴퓨터의 한 번짜리 실행)로 넘깁니다. 그래서 그 의견은 기록에 보낼 때 남긴 메모와 이 질문 기록, 둘로 남습니다. 거두지 못하면(에이전트에게 넘겼지만 아직 읽지 않음) 한 번짜리 실행을 시작하지 않고 다시 기다립니다. 같은 제안을 두 에이전트가 함께 고치지 않게 하기 위해서입니다. 카드에는 「정한 시간 안에 의견을 맡지 않아 이 컴퓨터의 에이전트가 고칩니다」가 보입니다. 맡을 시간과 보낸 의견은 앱 설정 폴더에 남아, 앱을 다시 켜도 그 시간이 지나면 풀립니다.
- 맡기 전에 사용자가 그 대화에서 의견을 빼면(「다음에 보냄」에서 빼기 · 되돌리기) 다시 쓰기를 거두고 카드에 「의견을 대화에서 뺐습니다. 다시 보내 주세요」를 남깁니다. 한 번짜리 실행은 그 대화 자체가 없어졌을 때만 맡습니다.
- 같은 에이전트가 제 맥락에서 그 문단을 같은 도구(`note_edit` · `concept_edit`)로 다시 쓰면 같은 문단의 새 제안으로 바뀝니다. 카드의 글 · 이유 · 시각이 바뀌고, 쓴 에이전트는 그대로입니다.
- 다시 쓰는 동안 카드에 「다시 제안 중…」과 「대화 보기」가 보이고, 승인은 막히고 거절은 됩니다. 의견과 에이전트의 말은 그 대화에 있습니다.
- 작은 실수만 고친 것은 대화에 줄을 두지 않습니다. 제안으로 남았을 때만 노트 고침 줄이 보입니다.
- 대화로 보낸 의견은 그 노트(개념노트)의 기록에도 메모로 남습니다. 메모는 그 문단을 인용하고, 어느 제안에 대한 의견인지와 제안했던 글을 적습니다. 메모는 답을 기다리지 않아 다른 에이전트가 답하지 않습니다. 메모를 남기지 못해도 의견은 대화로 갑니다.
- 그 대화가 제안을 바꾸지 않고 차례를 끝내면 그렇다는 말과 「대화 보기」가 카드에 남고, 제안은 예전 글 그대로 기다립니다.
- 「다시 제안 중…」과 실패 까닭은 이 컴퓨터의 앱 설정 폴더에 남아, 앱을 다시 켜도 그대로 보입니다. 다시 켤 때 한 번짜리 실행이 고치던 제안에는 「앱을 다시 켜서 다시 제안이 멈췄습니다」가 남고, 대화에 맡긴 제안은 그 대화가 이미 끝났으면 「바꾸지 않고 끝남」이 남습니다.
- 제안을 만든 대화가 없으면(앱 밖에서 MCP로 붙은 에이전트의 제안, 12/1 전의 제안, 보관했거나 읽기만 하는 대화, 다른 컴퓨터의 대화) 그 문단을 인용한 질문 기록이 그 노트의 기록에 남고, 읽기만 하는 한 번짜리 실행(이 컴퓨터의 claude, 또는 설정의 API 키)이 고쳐 씁니다. 카드는 「이 제안을 만든 대화가 없어 이 컴퓨터의 에이전트가 고칩니다」와 「기록 보기」를 보입니다. 답에 새 글이 없거나 에이전트를 부르지 못하면 까닭이 카드와 기록에 남습니다.
- 어느 대화가 만든 제안인지는 제안과 함께 이 컴퓨터의 앱 설정 폴더에 적힙니다. 연구 저장소의 파일은 그대로입니다. 적다 만 의견은 다른 패널에 다녀와도 남습니다.
- 누가 쓴 문단인지 모를 때(git 저장소가 아닌 폴더이거나 git 기록을 읽지 못할 때), 있던 문단은 모두 사용자의 문단으로 보고 제안으로 남깁니다. 에이전트가 새로 넣는 문단은 바로 쓰이고, 에이전트가 쓴 뒤 아직 승인을 기다리는 문단은 에이전트가 다시 고쳐도 바로 쓰입니다.
- 승인하거나 사용자가 다시 고친 문단은 사용자의 문단이 됩니다. 예제 모드만 예전처럼 바로 고칩니다(예제 글은 사용자가 쓴 글이 아니어서).
- 개념노트도 같습니다. 다만 개념노트에서는 새 글도 성질마다 제안으로 남고 하나씩 펼쳐 읽습니다(12/28, [개념노트의 제안](#/about/f-library/suggestions)). 사용자가 쓴 개념노트 문단을 에이전트가 고치면(MCP `concept_edit`) 파일은 그대로이고, 같은 본문 표시 · 태그 · 「수정 검토」 패널이 있으며, 지식의 수정 검토에도 모입니다. 지식 첫 화면 점검의 「수정 검토」 수와 레일 · 알림 종의 지식 수는 이 제안이 있는 개념노트도 하나로 셉니다.
- 에이전트가 개념노트의 정보(분류 · 다른 이름 · 관련 개념 · 출처)에 이미 있던 값을 지우거나 바꾸려 하면, 칸마다 제안 하나로 남습니다. 카드는 「내가 적은 정보」라고 적고 그 칸의 전 · 후를 보입니다. 승인하면 그 칸만 바뀝니다.
- 같은 문단에 다시 온 제안은 앞의 것을 갈음합니다. 다만 새 문단을 넣는 제안은 다른 대화의 제안과 서로 갈음하지 않고 모두 남습니다. 본문에는 그 문단 뒤에 새 문단들이 저마다의 「제안 n」 태그와 함께 차례로 놓입니다. 모두 승인하면 연구노트에서는 나중에 승인한 문단이 앞에 놓입니다(개념노트는 쓴 차례, [개념노트의 제안](#/about/f-library/suggestions)). 앞 문단을 고치는 제안을 먼저 승인하면 남은 새 문단의 제안은 자리를 찾지 못해 승인되지 않습니다.
- 같은 대화가 같은 자리에 새 문단을 다시 제안하면 앞의 것을 갈음하고, 갈음했다고 그 에이전트에게 알립니다. 댓글을 받은 대화가 고쳐 쓴 제안은 다른 대화가 만든 것이어도 갈음합니다(12/28). 다시 쓰는 사이 옛 제안을 승인했으면, 뒤에 온 새 글은 노트에 들어간 그 문단을 바꾸는 제안이 됩니다. 같은 글이 두 번 들어가지 않습니다(12/28). 어느 대화인지 모르는 제안(앱 밖 에이전트)은 글까지 같을 때만 갈음합니다.
- 고칠 문단은 본문에서 글이 똑같은 자리로 찾고, 없으면 글 앞머리로 찾습니다. 찾지 못한 제안은 본문에 표시가 없고 패널에만 있습니다. 같은 절에 똑같은 문단이 여럿이면 앱이 몇째 문단의 제안인지 적어 두고, 본문의 표시와 승인이 그 문단에만 닿습니다. 그사이 똑같은 문단의 수가 달라졌으면 승인되지 않고 제안은 남습니다(1/2).
### 목적
- 에이전트가 사용자가 쓴 문단을 바로 바꾸면, 사용자의 글이 사용자가 모르는 사이에 달라집니다.
### 의도
- 사용자가 쓴 문단은 사용자가 승인해야 바뀝니다. 에이전트는 제안하고, 댓글은 그 글의 맥락을 아는 대화가 먼저 받습니다. 누가 답할지는 사용자가 늘 보고 바꿉니다.
### 종결 조건
- 사용자는 제안을 실제 연구의 노트와 개념노트에 쓴다.
- 사용자는 승인하기 전까지 사용자의 문단이 바뀌지 않는 것을 확인한다.
- 사용자는 의견을 보내고, 같은 에이전트가 다시 쓴 제안을 받는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 자신의 문단도 에이전트가 바로 고치고 수정 검토에서 되돌리는 편이 낫다고 판단할 때.
### 지킬 것
- 사용자가 쓴 문단은 승인하기 전에 파일이 바뀌지 않습니다. 누가 쓴 문단인지 모르면 사용자의 문단으로 봅니다.
- 「거절」은 파일을 바꾸지 않고 이력에 남지 않습니다.
- 「수정 검토」의 댓글은 화면에 보인 받을 대화로만 갑니다. 받을 대화는 사용자만 화면에서 고르고, 에이전트는 고르지 못합니다.
- 묻기만 한 댓글에는 답만 하고 노트를 고치지 않습니다.
- 대화 안의 제안 카드에서 보낸 의견은 그 제안을 만든 에이전트 대화로 갑니다. 아직 넣지 않은 제안의 의견은 기록에 답을 기다리지 않는 메모로만 남깁니다(대화가 없을 때의 질문 기록은 빼고).
- 제안을 만든 대화와 다시 제안 상태는 이 컴퓨터의 앱 설정 폴더에 적습니다. 연구 저장소의 파일은 바꾸지 않습니다.
### 결정
- **에이전트가 답을 쓰는 동안에도 사용자가 직접 고친 글은 저장한다. 고치지 않은 제안의 「승인」은 막는다.** (2026-12-28)
  - 까닭: 묻기만 한 댓글에도 저장이 막혀 답을 기다려야 했다. 직접 고친 글은 에이전트의 새 글과 상관없이 최종이다. 고치지 않은 제안은 곧 새 글로 바뀔 수 있다.
  - 다시 볼 때: 저장한 문단에 필요 없는 새 제안이 자주 올 때.
  - 출처: 피드백 2026-12-28 21:28, 사용자 결정
- **대화 안 제안 카드는 「−」 글과 「+」 글을 붙인 상자 하나에 두고 기호 칸을 세로 선으로 나누며, 댓글 입력란은 그 상자에 「ㄴ」로 단다.** (2026-12-28)
  - 까닭: 상자 없는 글에 「ㄴ」을 바로 붙이니 무엇에 다는 답인지 보이지 않았다. 쓴 이 · 이유 · 시각은 카드 틀대로 맨 아래에 남긴다.
  - 다시 볼 때: 긴 문단에서 상자가 좁아 읽기 어렵다고 사용자가 느낄 때.
  - 출처: 사용자가 고른 시안(안 C)
- **에이전트가 사용자의 문단을 고치면 바로 바꾸지 않고 제안으로 남긴다.** (2026-11-16)
  - 출처: #445
- **「수정 검토」 패널이 열려 있는 동안 본문에 이전 글과 바뀐 글을 제자리에 함께 보이고, 패널의 제안과 같은 번호로 잇는다.** (2026-12-27)
  - 까닭: 하이라이트와 태그만으로는 무엇이 바뀌는지 본문에서 알 수 없었다. 2026-12-01에는 문단 밑의 카드가 본문을 길게 해 하이라이트와 태그만 두었다. 카드 없이 바뀐 글만 두면 본문이 길어지지 않는다.
  - 다시 볼 때: 제안이 많은 노트에서 본문을 읽기 어렵다고 사용자가 느낄 때.
  - 출처: 피드백 2026-12-27 17:23, 사용자가 고른 시안 (2026-12-01의 결정은 #920)
- **「수정 검토」의 댓글은 사용자가 고른 대화가 받는다. 처음 값은 노트를 만든 대화이고, 없거나 지워졌으면 주 대화, 주 대화가 바쁘면 새 대화다. 만든 대화가 바쁘면 기다린다.** (2026-12-28)
  - 까닭: 누가 답하는지 보이지 않았고, 이미 쓴 고침의 댓글은 노트의 맥락이 없는 한 번짜리 실행이 답했다.
  - 다시 볼 때: 오래 쉰 대화가 댓글을 받아 앞 내용을 다시 읽는 비용이 크다고 사용자가 느낄 때.
  - 출처: 사용자 결정, 승인한 시안. 의견이 제안을 만든 대화로 간다는 결정(12/1 · 12/8)은 이제 대화 안의 제안 카드에만 쓰인다.
- **대화로 보낸 의견을 프로젝트 기록에도 메모 종류로 남긴다.** (2026-12-08)
  - 까닭: 의견이 대화에만 있어 기록에서 찾을 수 없었다. 메모는 답을 기다리지 않아 다른 에이전트가 답하지 않는다.
  - 출처: #928, 사용자 결정
- **제안의 의견은 그 제안을 만든 대화가 고친다. 그 대화가 정한 시간 안에 맡지 않으면 맡음이 풀려 이 컴퓨터의 한 번짜리 실행이 맡는다.** (2026-12-08)
  - 까닭: 일하는 중이거나 멈춘 대화에 간 의견이 끝없이 기다렸다. 중앙 대화는 노트를 고치지 못해 제안을 만들지 않는다. 다른 컴퓨터의 대화에 의견을 넘기는 길은 아직 없어 지금처럼 한 번짜리 실행이 맡는다.
  - 출처: #928, 사용자 결정
- **에이전트 대화의 노트 고침 줄은 진행 중인 대화에서만 제안 카드를 두고, 보관한 대화에서는 「수정 검토에서 보기 ›」 한 줄로 둔다. 「진행 중」은 보관하지 않은 대화다.** (2026-12-09)
  - 까닭: 끝난 대화에 남은 카드는 그 대화와 상관없이 정할 것이라 수정 검토에 모아 본다(12/8). 쉬는 대화는 이어 말할 수 있어 대화에서 바로 답하는 편이 낫다(12/9).
  - 출처: #925, 사용자 결정
  - 바꾼 것: 12/28부터 끝난 차례의 노트 고침 줄은 답 아래 「노트 n」으로 모이므로, 이 결정은 남은 노트 고침 줄에만 쓰인다.
- **맡을 시간은 늘 30분이다. 시간이 지나면 그 대화에서 의견을 거두고 거둔 까닭을 한 줄 남긴다. 거두지 못하면 한 번짜리 실행을 시작하지 않는다.** (2026-12-09)
  - 까닭: 제안마다 다른 시간을 정할 쓰임이 없었다. 대화와 한 번짜리 실행이 같은 제안을 두 번 고치지 않게 한다.
  - 출처: #928, 사용자 결정
- **다른 대화가 같은 문단 뒤에 낸 새 문단의 제안은 모두 남긴다.** (2026-12-27)
  - 까닭: 새 문단은 서로 다른 글인데, 나중 제안이 먼저 온 제안을 말없이 지웠다.
  - 다시 볼 때: 한 문단 뒤에 비슷한 제안이 자주 쌓일 때.
  - 출처: 피드백 「수정 검토 › 제안」, 사용자 결정

<!-- en -->
- When an agent changes a note through the app (MCP or a change request), a paragraph the user wrote does not change at once. The change stays as a suggestion. A paragraph the user wrote is one whose last editor in git history is the user, and text not yet pushed counts too. A paragraph an agent wrote changes at once and goes to the edit review table.
- A small mistake (a typo, spacing, a broken link or number, or a sign, index or unit that another equation or definition in the same note confirms) is fixed at once, also in a paragraph the user wrote, and the reason stays in the [version history](#/about/notes/note-history) (12/26, spec 136). In a LaTeX note, which has no version history, or when the fix could not be committed, it goes to edit review with its reason. The paragraph still counts as the user's. A "small" fix that goes beyond one paragraph stays as a suggestion. Changed characters (removed plus added) are counted per paragraph over all the fixes sent together; above 30, all small fixes in that paragraph stay as suggestions (12/27).
- In a note the user has reviewed or locked, every change stays as a suggestion, new paragraphs and small mistakes included. A note edited after the review is protected too, until the user sets it back to "Not reviewed" (12/29, spec 156). When the user approves a suggestion in a note with ✓, the ✓ stays and the review date becomes today. A "Solved" project note is protected in the same way. Unlock a locked note before approving. A suggestion for a new paragraph shows together with the paragraph before it.
- The "Edit review" panel of the right rail shows what to decide in that document as one list. Suggestions not in the note yet and changes an agent already wrote into the note are all "Suggestion n". Those already written have an "In the note" tag. The orange count on the rail is the number of suggestions in this list.
- While this panel is open, the reading view shows removed text (pink, struck through) and added text (green) in place, followed by a "Suggestion n" tag. When more than half of a paragraph changed, the old and the new paragraph stand one above the other. A deleted paragraph shows struck through where it was. When the panel closes, the body has only the text of the file.
- The numbers follow the order in the body and are the same on the tags and in the panel. Click changed text or a tag in the body to go to that suggestion in the panel, and click a suggestion in the panel to go to its place in the body.
- A suggestion in the panel shows only the changed words. When more than half of a paragraph changed, the old and the new text stand one above the other in full. Long text is not cut (12/28). The agent's reason is the first comment, and replies follow under it. The user asks or says what to change in "Answer the agent" at the end. A suggestion whose place was not found in the body says so and shows the old and the new text in full.
- Every suggestion has the same buttons in the same order: Comment, Edit, Reject, Approve. "Edit" lets the user change the new text and approve it. Rejecting a change already in the note puts back the text from before.
- The "Answer the agent" box always shows which conversation takes the comment (12/28). At first it is the conversation that made this note. If that one is missing or deleted, it is the conversation opened by a comment on this note, and then the main conversation. If the main conversation is busy or not open yet, a new conversation takes it. The same order holds when the conversation that made the note is archived. One line under the box says why it is not the conversation that made the note. From 12/28 the app writes which conversation made a new note in the app settings folder of this computer. Older notes count as notes without one.
- Pressing the receiving conversation finds and picks any conversation that is not archived. With "New conversation" the user also picks the model. The pick holds for that one comment only. A conversation from elsewhere, such as app development, and a conversation that only reads give an answer and do not change the note. If the conversation has been idle for over an hour, a line says that it reads its earlier content again. The app does not change the pick.
- If the receiving conversation is busy, the comment waits until its turn ends. Meanwhile "Waiting" and "Use a new conversation" are shown. That button withdraws the comment and puts its text back in the box. On a suggestion already in the note the user can write more comments while waiting, and the conversation reads them together.
- The answer appears under the comment with the name of the conversation that answered. Pressing the name opens this comment in that conversation in the agent panel on the right. In the conversation, a line above the comment has the note, the suggestion number and "Open in edit review". For a suggestion already decided it is "Open in records". A conversation started by a comment has the tag "Comment". What the user writes later in that conversation is not added under the comment.
- A comment on a suggestion already in the note stays as a question in the records of that note, and the answer of the receiving conversation follows it. If the comment asks for a change, the agent changes the text again, and that text also waits in "Edit review". Concept notes work the same, with the record in the library (12/28). Text that cannot hold records (such as `main.tex`) has no "Comment".
- "Edit", or a double-click on changed text in the body, puts the cursor in that paragraph of the body, and the user edits it in place. The text keeps the look and position it has when reading, and one line on the left marks the paragraph. Math and citations show their source only when the cursor is in them. The suggestion in the panel says "Editing in the note". A suggestion with no place in the body is edited in the panel.
- "Save and approve" or ⌘↵ puts the edited text into the note and closes the suggestion. "Cancel" or Esc leaves the file and the suggestion as they are. A click elsewhere saves nothing, and the text stays when the user visits another panel. If the paragraph changed meanwhile, nothing is saved and the current text shows above. Then only "Replace with my text" replaces it.
- While the agent writes its answer to a comment, the user can still save text the user edited (12/28). "Approve" on an unedited suggestion and "Approve all" stay blocked until the answer ends. Saving closes the suggestion, so the answer is in the conversation and not under the suggestion. An answer from a one-time run without a conversation stays in the records. One line beside the button says where to find it. If the agent then tries to change that paragraph again, the change comes as a new suggestion.
- Two or more suggestions made in one turn are grouped under a one-line header with fold, the count, ⋯ (show the conversation, reject all) and "Approve all". A folded group has no "Approve all".
- After one is decided, the next suggestion is selected and the body goes there. ↑ and ↓ move between suggestions and ⌘↵ approves. These keys do nothing inside a text box. "Wide view" in the panel header opens the "Edit review" screen of the left sidebar.
- The "Edit review" screen of the left sidebar collects the suggestions of many notes in the same look ([Edit review](#/about/common/edits)). It has the section name instead of the number, and the changed paragraph instead of only the changed words (12/28).
- In agent conversations a suggestion shows as a decision card. A card shows the text to replace (−) and the new text (+) one above the other in one joined box, and paints only the changed words. When more than half of the paragraph changed it paints only the changed sentences, and when no sentence stayed the same it paints the whole line. The card also names the agent, the reason and the time.
- "Go to this spot in the note" on a card goes to that paragraph in the body, and opens the note first when it is not open. The button is not there on a suggestion about note info, which has no place in the body.
- LaTeX notes have the same list in the "Edit review" panel of the right rail. Changed text shows as LaTeX source, and the body (the editor) has no marks.
- The Records panel has no suggestion cards. In the record of the conversation that made the change, "Review changes" shows how many suggestions wait and a link to edit review.
- Edits of a finished turn are decided in the note, opened from the "Notes n" links under the answer (12/28, [Reading agent answers](#/about/agents/chat-replies)). Note-edit rows of a running turn, and the row of a small fix that became a suggestion, stay in the conversation.
- In a conversation in the agent panel, "Review changes" on such a note-edit row shows the decision cards while that conversation is in progress (not archived, idle included), so the user answers right in the conversation. In an archived conversation (a conversation on another computer included) one line "Waiting: n suggestions. Open in edit review ›" replaces the cards, and it opens that note with the "Edit review" panel on the right at that suggestion.
- "Approve" puts the change into the file at that moment (the user's commit, with the agent as co-author). "Reject" removes only the suggestion. The file stays as it is, and nothing goes into the history.
- From here on: comments sent from the suggestion card inside an agent conversation. A comment in "Edit review" goes to the picked conversation as above and has no time limit (12/28).
- "Comment" on a card opens an input that hangs under that box with a branch line (12/28, before that "Send comment"). What the user writes there goes to the agent conversation that made the suggestion. It takes the same path as text sent from the input, so a conversation at work reads it on its next turn, and a conversation that asks permission asks as usual.
- That conversation must take the comment within 30 minutes. Taking means the agent of that conversation has read the comment. A comment that waits for the next turn, rides on a turn waiting for a slot, or was handed to the agent but not read yet is not taken. When a taken comment comes back to the next turn unread, the claim is undone and the time is checked again. Until it is taken, the card says "If it does not take the comment by HH:MM, an agent on this computer revises it".
- If the conversation does not take it in time, the claim is released. The app withdraws only the comment from that conversation (other waiting messages stay) and leaves one line in its place: "Withdrew this comment because it was not taken within the set time (30 minutes). An agent on this computer will revise the suggestion". It then hands the comment to the same path as when there is no conversation (below: a question record and a one-time run on this computer). So the comment is kept twice: as the memo written when it was sent and as this question record. If the app cannot withdraw it (handed to the agent but not read yet), it does not start the one-time run and waits again, so two agents never revise the same suggestion at once. The card says "did not take the comment in time, so an agent on this computer revises it". The time and the comment stay in the app settings folder, so the claim is released when the time passes even after the app restarts.
- When the user removes the comment from that conversation before it is taken (removing it from the queue or rewinding), the app stops the revision and the card says "The comment was removed from the conversation. Send it again". A one-time run takes the comment only when the conversation itself is gone.
- When the same agent rewrites that paragraph in its own context with the same tool (`note_edit` · `concept_edit`), the suggestion becomes a new suggestion for the same paragraph. The text, reason and time on the card change, and the agent stays the same.
- While it rewrites, the card shows "Suggesting again…" and "View conversation". Approve is blocked and Reject works. The comment and the agent's words are in that conversation.
- A conversation shows no row for an edit that only fixed small mistakes. The note-edit row shows only when the edit stayed as a suggestion.
- A comment sent to the conversation is also kept as a memo in the records of that note (or concept note). The memo quotes the paragraph and says which suggestion the comment is about and what text was suggested. A memo does not wait for an answer, so no other agent answers it. If the memo cannot be written, the comment still goes to the conversation.
- When that conversation ends its turn without changing the suggestion, the card says so with "View conversation", and the suggestion waits with its old text.
- "Suggesting again…" and the reasons for failures stay in the app settings folder of this computer, so they still show after the user restarts the app. A suggestion that a one-time run was rewriting when the app restarted says "The app restarted, so the new suggestion stopped". A suggestion given to a conversation that has already ended says "Ended without a change".
- When no conversation made the suggestion (a suggestion from an agent attached over MCP from outside the app, a suggestion from before 12/1, an archived or read-only conversation, a conversation on another computer), a question record that quotes the paragraph is left in the records of that note, and a read-only one-time run (claude on this computer, or the API key in the settings) rewrites it. The card shows "No conversation made this suggestion, so the agent on this computer rewrites it" and "View record". When the answer has no new text or the agent cannot be called, the reason stays on the card and in the record.
- Which conversation made a suggestion is written with the suggestion in the app settings folder of this computer. Files in the research repository stay as they are. A comment the user started stays when the user visits another panel and comes back.
- When the author of a paragraph is not known (a folder that is not a git repository, or git history that cannot be read), every existing paragraph counts as the user's and the change stays as a suggestion. A paragraph the agent adds is written at once, and a paragraph the agent wrote that still waits for approval is written at once when the agent changes it again.
- A paragraph the user approved or changed again becomes the user's. Only the sample mode changes paragraphs at once as before (the sample text is not text the user wrote).
- Concept notes work the same. But in a concept note new text also stays as one suggestion per property, opened one at a time, and approved text stands in the order it was written (12/28, [Concept note suggestions](#/about/f-library/suggestions)). When an agent changes a concept note paragraph the user wrote (MCP `concept_edit`), the file stays as it is. The concept note has the same marks in the body, tag and "Edit review" panel, and its suggestions also collect in the knowledge edit review. The "Edit review" count in the check of the knowledge home and the knowledge counts on the rail and the bell also count each concept note with such suggestions as one.
- When an agent tries to remove or replace values already in the info of a concept note (subjects, other names, related concepts, sources), each field stays as one suggestion. The card says "Your info" and shows the before and after of that field. Approving it changes only that field.
- A new suggestion for the same paragraph replaces the earlier one. But a suggestion that adds a new paragraph and a suggestion from another conversation do not replace each other: all of them stay. In the body the new paragraphs stand one after another after that paragraph, each with its own "Suggestion n" tag. When all are approved, the paragraph approved later stands first. When a suggestion that changes the paragraph before them is approved first, the remaining new-paragraph suggestions no longer find their place and cannot be approved.
- When the same conversation suggests a new paragraph at the same place again, it replaces the earlier one, and the app tells the agent so. When the conversation that got a comment rewrites the suggestion, it replaces that suggestion even if another conversation made it (12/28). A suggestion whose conversation is unknown (an agent outside the app) replaces only one with the same text.
- The paragraph to change is found where the body has exactly the same text, or else by its first words. A suggestion that is not found has no mark in the body and shows only in the panel.
### Purpose
- If an agent changes a paragraph the user wrote at once, the user's text changes without the user's knowing.
### Intent
- A paragraph the user wrote changes only when the user approves. The agent suggests, and the conversation that knows the text gets the comment first. The user always sees who answers and can change it.
### Done when
- The user actually uses suggestions on the notes and concept notes of the user's research.
- The user checks that the user's paragraph does not change before the user approves.
- The user sends a comment and gets a new suggestion written by the same agent.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better that agents change the user's paragraphs at once and the user reverts them in edit review.
### Keep
- The file does not change for a paragraph the user wrote before the user approves. When the author is not known, the paragraph counts as the user's.
- "Reject" does not change the file and leaves nothing in the history.
- A comment in "Edit review" goes only to the receiving conversation shown on the screen. Only the user picks it, on the screen; an agent cannot.
- A comment that only asks gets an answer, and the note is not changed.
- A comment from the suggestion card inside a conversation goes to the agent conversation that made the suggestion. A comment on a suggestion not yet in the note is kept in the records only as a memo that waits for no answer (apart from the question record used when there is no conversation).
- The conversation that made a suggestion and the state of a new suggestion are written in the app settings folder of this computer. Files in the research repository do not change.
### Decisions
- **While the agent writes its answer, text the user edited can be saved. "Approve" on an unedited suggestion stays blocked.** (2026-12-28)
  - Why: saving was blocked even after a comment that only asked, so the user had to wait for the answer. Text the user edited is final whatever the agent writes next. An unedited suggestion may soon get new text.
  - Revisit when: needless new suggestions often come for a saved paragraph.
  - Source: feedback 2026-12-28 21:28, the user's decision
- **The suggestion card in a conversation keeps the "−" and "+" text in one joined box with a line beside the signs, and the comment input hangs from that box with a branch line.** (2026-12-28)
  - Why: a branch line on text without a box did not show what the answer belongs to. The writer, reason and time stay at the bottom, as the card frame says.
  - Revisit when: the user finds the box too narrow to read a long paragraph.
  - Source: the mockup the user chose (option C)
- **When an agent changes the user's paragraph, do not change it at once; keep it as a suggestion.** (2026-11-16)
  - Source: #445
- **While the "Edit review" panel is open, the body shows the old and the changed text together in place, linked to the suggestions in the panel by the same numbers.** (2026-12-27)
  - Why: with only a highlight and a tag, the body did not tell what changes. On 2026-12-01 only a highlight and a tag were kept because a card under the paragraph made the body long. Changed text without a card does not.
  - Revisit when: the user finds the body hard to read in a note with many suggestions.
  - Source: feedback 2026-12-27 17:23, the mockup the user chose (the decision of 2026-12-01 is #920)
- **The conversation the user picks takes a comment in "Edit review". At first it is the one that made the note; if it is missing or deleted, the main conversation; if the main one is busy, a new one. If the one that made the note is busy, the comment waits.** (2026-12-28)
  - Why: the screen did not show who answers, and a one-time run without the context of the note answered comments on edits already made.
  - Revisit when: the user finds it costly that a long-idle conversation reads its earlier content again for a comment.
  - Source: the user's decision and the approved mockup. The decision that a comment goes to the conversation that made the suggestion (12/1, 12/8) now holds only for the suggestion card inside a conversation.
- **A comment sent to the conversation is also kept as a memo in the project records.** (2026-12-08)
  - Why: the comment was only in the conversation and could not be found in the records. A memo waits for no answer, so no other agent answers it.
  - Source: #928, the user's decision
- **The conversation that made a suggestion revises it after a comment. If it does not take the comment within the set time, the claim is released and a one-time run on this computer takes it.** (2026-12-08)
  - Why: a comment sent to a busy or stopped conversation waited without end. The central conversation cannot edit notes, so it makes no suggestions. There is no path yet to pass a comment to a conversation on another computer, so a one-time run takes it as before.
  - Source: #928, the user's decision
- **A note-edit row in an agent conversation shows suggestion cards only while that conversation is in progress; an archived conversation shows one line "Open in edit review ›". "In progress" means a conversation that is not archived.** (2026-12-09)
  - Why: cards left in an ended conversation are decisions that no longer depend on it, so they are gathered in edit review (12/8). An idle conversation can still be continued, so answering right there is better (12/9).
  - Source: #925, the user's decision
  - Replaces: from 12/28 the note-edit rows of a finished turn gather into "Notes n" under the answer, so this decision covers only the rows that remain.
- **The time to take a comment is always 30 minutes. When the time passes, the app withdraws the comment from that conversation and leaves one line saying why. If it cannot withdraw it, it does not start the one-time run.** (2026-12-09)
  - Why: there was no use for a different time per suggestion. The conversation and the one-time run must not revise the same suggestion twice.
  - Source: #928, the user's decision
- **New-paragraph suggestions that different conversations make after the same paragraph all stay.** (2026-12-27)
  - Why: the new paragraphs are different texts, but the later suggestion silently removed the earlier one.
  - Revisit when: similar suggestions often pile up after one paragraph.
  - Source: feedback "Edit review › Suggestions", the user's decision
