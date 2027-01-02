---
id: edits
card: feature
tier: core
status: done
definition: layout/common
component: 수정 검토
title: { ko: 수정 검토, en: Edit review }
goal:
  ko: 사용자는 에이전트가 노트에서 바꾼 문단을 뺀 글 · 넣은 글과 함께 보고, 승인하거나 댓글로 묻거나 거절한다.
  en: The user sees each paragraph an agent changed in a note with its removed and added text, and approves it, comments on it or rejects it.
summary:
  ko: 에이전트가 고친 곳을 노트마다 모아, 바뀐 문단과 그 이유를 나란히 보고 승인하거나 거절합니다. 사용자가 쓴 문단은 바로 바뀌지 않고 제안으로 남습니다.
  en: Collects what agents changed note by note. See each changed paragraph next to its reason, and approve or reject it. Paragraphs the user wrote are not changed directly; they stay as suggestions.
code:
  - apps/web/src/AgentEditsPage.tsx
  - apps/web/src/ReviewNote.tsx
  - apps/web/src/ReviewItemRow.tsx
  - apps/web/src/reviewList.ts
  - apps/web/src/reviewPlace.ts
  - apps/web/src/InlineEdits.tsx
  - apps/web/src/editRender.ts
  - apps/web/src/EditBundles.tsx
  - apps/server/src/agentEdits*.ts
  - apps/server/src/agentEditBundles.ts
  - apps/server/src/routes/agentEdits.ts
  - packages/core/src/contract/agentEdits.ts
  - packages/core/src/contract/conceptInfo.ts
  - apps/web/src/ConceptInfoDiff.tsx
  - apps/web/src/api/agentEdits.ts
  - apps/web/src/diffPaint.ts
  - apps/web/src/editNotes.ts
  - apps/web/src/editTalk.ts
  - apps/web/src/parts/Conversation.tsx
mcp: [note_edit, concept_edit, concept_new, edit_review_list]
was: [project/edits]
---
<!-- ko -->
- 「수정 검토」 화면은 이 프로젝트에서 정할 제안을 노트마다 모읍니다. 맨 위 한 줄이 노트와 제안의 수입니다. 노트마다 한 줄 머리(제목 · 주제 · 제안 수 · ⋯)가 있고, 처음에는 첫 노트만 펼칩니다. 한 노트를 다 정하면 다음 노트가 펼쳐집니다(12/28).
- 펼친 노트에는 노트 전체 글이 노트와 같은 모양으로 보이고, 바뀐 곳이 그 자리에 함께 있습니다(12/29, 명세 156). 뺀 글은 분홍 취소선, 넣은 글은 초록입니다. 문단 오른쪽에 에이전트 · 시각 · 이유 · 버튼이 있습니다. 화면이 좁으면 이유와 버튼이 문단 아래로 갑니다. 이유가 바로 위와 같으면 「위와 같은 이유」라고만 적고, 이유가 없으면 에이전트와 시각만 보입니다. 노트에서 자리를 찾은 문단의 절 · 식 · 그림 번호는 노트와 같습니다. 따로 떼어 그린 문단(오른쪽 사이드바, 대화의 제안 카드, 자리를 찾지 못한 문단)에는 그 번호를 달지 않습니다(12/28).
- 노트에서 자리를 찾지 못한 제안은 글의 끝에 모읍니다. 그 문단 위의 절 이름을 누르면 노트의 그 자리로 갑니다. 노트의 ⋯에 있는 「원문」은 노트 전체를 Markdown 원문으로 보입니다. LaTeX 노트는 처음부터 원문으로 보입니다. 바뀐 문단의 그림은 바로 보이고, PDF 그림은 파일 이름으로 보입니다.
- 이미 노트에 쓴 고침과 아직 넣지 않은 제안을 나누지 않습니다. 이미 쓴 것에는 「노트에 반영됨」 태그가 붙습니다. 노트의 제안이 모두 그러면 태그는 노트 머리에 한 번만 있습니다. 이 화면에는 「제안 n」 번호를 두지 않습니다. 제안이 본문의 제자리에 있어 이을 번호가 필요하지 않기 때문입니다.
- 제안이 둘 이상이면 펼친 노트의 머리에 「모두 승인」이 있습니다. 이 버튼은 화면에 보인 제안만 승인합니다. 화면을 연 뒤에 새로 왔거나 에이전트가 다시 쓴 제안은 승인하지 않고 남기며, 남은 수를 알립니다(12/29, 명세 156).
- 노트의 ⋯에는 이 노트를 고친 대화마다 대화 보기 · 기록 보기 · 모두 거절이 있습니다. 「모두 거절」은 그 대화의 변경사항을 모두 수정 전 글로 돌립니다. 사용자가 다시 고친 문단은 되돌리지 않고 남기며, 남은 수를 알립니다.
- 오른쪽 사이드바 · 기록 · 에이전트 대화에서는 제안을 묶음으로 보입니다. 한 묶음은 대화의 한 차례가 이 노트에서 고친 곳 모두입니다. 변경사항 하나가 제안 하나입니다(12/27).
- 노트들 아래에는 정본 후보가 있는 작업이 한 줄씩 있습니다. 펼치면 노트마다 [정본 후보 카드](#/about/knowledge/moving-notes)가 있고, 거기서 바로 답합니다. 후보가 없는 작업은 보이지 않습니다(12/29, 명세 156).
- 여러 차례가 고친 문단은 마지막으로 고친 차례의 묶음에만 나옵니다. 사용자가 다시 고친 문단은 그 문단을 쓴 차례의 묶음에 그대로 남습니다. 앱 안 대화가 아닌 곳에서 온 수정은 「대화 밖의 수정」, 차례를 적기 전의 수정은 「이전 수정」 한 묶음입니다.
- 오른쪽 사이드바의 「수정 검토」는 연 노트의 같은 제안을 같은 모양으로 보입니다([내 문단에 대한 제안](#/about/common/suggestions)). 기록과 에이전트 대화의 작은 검토는 묶음 머리에 대화 제목 · 차례 시각 · 제안 수 · 고친 까닭을 적습니다. 한 곳에서 승인하면 다른 곳에서도 사라집니다.
- 노트 이름은 그 노트를 엽니다. 검토를 기다리는 사이 노트를 다른 주제 폴더로 옮겨도 검토는 남고, 화면과 에이전트가 받는 목록은 노트의 지금 경로를 줍니다.
- 제안마다 버튼은 댓글 · 수정 · 거절 · 승인 차례입니다. 「댓글」로 왜 바꿨는지 묻거나 다시 고쳐 달라고 하면, 에이전트의 답이 이유 아래에 「ㄴ」로 이어집니다. 「거절」은 이 부분만 수정 전 글로 되돌립니다. 이미 쓴 고침의 「승인」은 파일을 바꾸지 않습니다. ↑ · ↓와 ⌘↵도 오른쪽 사이드바와 같습니다.
- 「수정」을 누르거나 바뀐 문단을 두 번 누르면 그 문단이 제자리에서 편집기가 됩니다. 「저장하고 승인」이나 ⌘↵로 넣습니다. 원문 보기 · LaTeX 노트 · 개념노트의 정보는 문단 아래 입력란에서 고칩니다.
- 「수정」과 「댓글」에 적던 글은 다른 변경사항을 승인하거나 다른 화면에 다녀와도 남습니다. 적는 사이 에이전트가 그 문단을 다시 바꾸면 그렇다는 말과 지금 글을 함께 보입니다. 그 변경사항이 이미 정해졌거나 어느 것인지 하나로 정해지지 않으면, 다른 곳에 붙이거나 지우지 않고 「적던 글이 남아 있습니다」로 보입니다. 그 글은 복사하거나 버립니다. 앱을 새로 열면 남지 않습니다.
- 에이전트가 적은 고친 이유 한 줄은 그 변경사항에 붙습니다. 묶음 전체를 왜 했는지는 대화 제목과 함께 ⋯ 메뉴에 있고, 변경사항의 이유와 같은 말은 뺍니다.
- 개념노트의 고침은 라이브러리 쪽 수정 검토(지식 첫 화면 점검의 「수정 검토」)에 있습니다. 「댓글」도 같고, 물은 것과 답은 라이브러리의 그 개념노트 기록에 남습니다(12/28). 지식 안의 화면이라 지식의 왼쪽 사이드바를 함께 보입니다. 프로젝트와 라이브러리의 수정 검토는 본문을 가운데에 둡니다(12/28).
- 에이전트가 개념노트의 정보(분류 · 다른 이름 · 관련 개념 · 출처)를 고치면 「정보」 변경사항 하나로 나옵니다. 바뀐 칸마다 전 · 후를 보이고, 「거절」은 정보만 되돌립니다. 분류 나무에 없는 분류는 앱이 받지 않습니다. 이미 있던 값을 지우거나 바꾸는 칸은 파일에 쓰지 않고 제안으로 남깁니다.
- 에이전트가 새 개념노트를 만들면(`concept_new`, 12/25) 제목을 파일 이름으로 쓰는 빈 틀이 생기고, 틀의 절(Definition · Examples · Applications)이 「에이전트가 새 개념노트를 빈 틀로 만들었습니다」라는 까닭과 함께 변경사항으로 나옵니다. 「거절」은 틀의 절만 빼고 제목 줄은 남깁니다(파일은 지우지 않음). 내용은 에이전트가 본문 수정으로 채워 같은 검토를 거칩니다. 같은 제목이나 다른 이름의 개념노트가 있으면(전각 같은 호환 글자도 같게 봄) 만들지 않고 그 노트를 알려 줍니다. 파일 이름이 메모(`.memo`로 끝남)나 `README`가 되는 제목은 받지 않습니다. 개념노트를 고칠 수 없는 대화에서는 만들기도 막힙니다.
- 사용자가 작업의 승인한 주장을 「노트에 반영」으로 넣은 문단도 여기서 검토합니다. 문단 아래 「출처 링크」 줄이 그 문단의 출처(작업 · 주장)를 보입니다. 앱은 이 줄을 노트 본문의 링크에서 셉니다.
- 사용자가 확인한 노트(확인한 뒤 본문이 바뀐 노트도)와 잠긴 노트는 에이전트가 고쳐도 파일이 그대로이고 모두 제안으로 남습니다(12/26, 명세 136 · 12/29, 명세 156). 문단 앞뒤의 빈칸이나 빈 줄만 바꾸는 고침은 쓰지도 않고 제안으로 두지도 않습니다(1/2). 잠긴 노트의 제안은 잠금을 푼 뒤 승인합니다. 그 전에 남은 「확인된 노트 수정 요청」은 지울 때까지 화면 맨 아래에 접은 한 줄로 있습니다.
- 에이전트가 작은 실수를 바로 고친 것은 여기에 오르지 않고 [버전 기록](#/about/notes/note-history)에 이유와 함께 보입니다. 커밋할 수 없는 폴더나 올리지 않은 고침이 섞인 노트에서는 여기에 오릅니다.
- 작업 노트(작업의 「노트와 작업물」)에서 에이전트가 자기 글을 고친 것도 여기에 오르지 않습니다(12/29, 명세 156). 바로 노트에 들어가고 [버전 기록](#/about/notes/note-history)에 남습니다. 앱이 커밋하지 못하면 여기에 오릅니다. 사용자의 문단과, 확인했거나 해결했거나 잠긴 작업 노트의 고침은 다른 노트처럼 제안으로 남습니다. [운영 문서](#/about/project/rules)도 같습니다(명세 158).
- [작업](#/about/common/instructions)의 글에서 사용자가 쓴 문단을 에이전트의 보고가 바꾸려 하면 여기에 제안으로 오릅니다(12/29, 명세 156). 작업 하나가 노트처럼 한 줄이고, 제목 옆에 「작업」이라고 적습니다. 같은 제안이 작업 문서의 그 절 아래에도 있습니다.
- 사용자가 쓴 문단을 에이전트가 고친 것은 바로 바뀌지 않고 제안으로 남습니다([내 문단에 대한 제안](#/about/common/suggestions)). 본문이 빈 연구노트에는 에이전트가 글을 바로 넣고, 「거절」하면 다시 빈 본문이 됩니다(12/28). 개념노트의 새 글은 바로 넣지 않고 성질마다 제안 하나로 남습니다([개념노트의 제안](#/about/f-library/suggestions)).
### 목적
- 에이전트가 노트를 고치면, 무엇을 왜 바꿨는지 사람이 확인해야 그 글을 믿고 쓸 수 있습니다.
### 의도
- 에이전트의 고침을 노트마다 모아 차례의 묶음과 문단으로 보고, 사람이 승인해야 검토가 끝납니다. 저절로 승인하지 않습니다.
### 종결 조건
- 사용자는 수정 검토를 실제 연구에 쓴다.
- 사용자는 에이전트가 고친 문단을 차례의 묶음으로 한 번에, 또는 하나씩 승인하거나 되돌린다.
- 사용자는 고친 까닭을 묻고 그 자리에서 답을 받는다.
### 범위 밖
- 개념노트의 고침은 라이브러리 쪽 수정 검토가 맡습니다.
### 중단 조건
- 사용자가 에이전트의 고침을 git diff로만 보는 편이 낫다고 판단할 때.
### 지킬 것
- 이미 노트에 쓴 고침의 「승인」은 파일을 바꾸지 않습니다. 「거절」은 그 부분이나 그 묶음만 수정 전 글로 돌립니다.
- 묶음을 거절해도 사용자가 다시 고친 문단은 지우지 않습니다.
- 접힌 노트와 접힌 묶음에는 「모두 승인」을 두지 않습니다. 네 곳(이 화면 · 오른쪽 사이드바 · 기록 · 에이전트 대화)이 같습니다.
- 사용자가 확인한 노트와 잠긴 노트는 에이전트가 바로 쓰지 않습니다. 작은 실수도 같습니다.
### 결정
- **요약 줄에 「에이전트가 적은 고친 까닭」 이름표를 달고, 변경사항의 이유와 겹치는 줄은 뺀다.** (2026-10-21)
  - 출처: #215
- **고친 이유는 변경사항 아래 표 폭 한 줄로 보인다.** (2026-10-31)
  - 출처: #351
- **에이전트가 적은 고친 까닭을 변경사항 표 안 첫 줄로 옮긴다.** (2026-11-23)
  - 출처: #645
- **노트 이름 옆 열기 아이콘을 뺀다. 상자 밖 화살표는 앱 밖으로 나갈 때만 쓴다.** (2026-11-30)
  - 출처: #865
- **변경사항을 대화의 한 차례마다 묶어 한 번에 승인하거나 되돌린다. 저절로 승인하지 않고, 「승인」은 묶음을 펼쳤을 때만 보인다.** (2026-12-23)
  - 까닭: 에이전트가 하룻밤에 고친 곳이 수백 건이면 문단 하나씩 승인해서는 다 볼 수 없습니다. 묶음은 읽을 글이 아니라 승인하는 횟수를 줄입니다. 접힌 묶음에 「승인」이 있으면 내용을 보지 않고 승인할 수 있습니다.
  - 다시 볼 때: 펼치기를 한 번 더 누르는 일이 검토를 늦춘다고 사용자가 느낄 때.
  - 출처: 피드백 2026-12-16 17:44
- **개념노트의 정보도 본문처럼 검토한다. 값을 더하는 것은 쓰고 검토하며, 있던 값을 지우거나 바꾸는 것은 제안으로 남긴다.** (2026-12-23)
  - 까닭: 에이전트가 정보를 고칠 도구가 없어 파일을 직접 고쳤고, 그 수정은 검토에 나오지 않았습니다.
  - 다시 볼 때: 정보의 제안이 너무 많이 쌓여 검토가 늦어진다고 사용자가 느낄 때.
  - 출처: 피드백 2026-12-23 13:01
- **아직 넣지 않은 제안과 이미 노트에 쓴 고침을 오른쪽 사이드바에서 한 목록의 「제안 n」으로 둔다. 노트 안에서는 제안마다 하나로 센다.** (2026-12-27)
  - 까닭: 사용자가 하는 판단(승인 · 거절)이 같다. 다른 것은 파일에 쓴 때뿐이라 「노트에 반영됨」 태그로 충분하다.
  - 다시 볼 때: 이미 노트에 쓴 것과 아직 넣지 않은 것을 사용자가 헷갈릴 때.
  - 출처: 피드백 2026-12-27 17:23, 사용자 결정
- **「수정 검토」의 수는 검토할 노트마다 하나로 센다. 프로젝트의 목차 · 레일 · 홈 카드 · 알림 종과 지식의 점검이 같다.** (2026-12-28)
  - 까닭: 제안마다 세면 노트 다섯 개가 181로 보였다. 한 노트의 제안을 모두 정해야 수가 1 준다.
  - 다시 볼 때: 한 노트에 정할 것이 얼마나 남았는지 밖에서 알 수 없어 사용자가 불편할 때.
  - 출처: 사용자 결정 「노트 단위로 카운트하자」. 2026-12-27의 「어디서나 제안마다 하나로 센다」를 바꿈
- **왼쪽 「수정 검토」 화면은 표 대신 오른쪽 사이드바와 같은 모양이다. 바뀐 문단을 한 번만 보이고 이유와 버튼을 옆에 둔다. 「모두 승인」은 차례마다 있는 묶음 머리에만 둔다.** (2026-12-28)
  - 까닭: 전 · 후 · 검토 세 칸의 표는 문단마다 거의 같은 글을 두 번 읽게 했고, 같은 제안이 두 화면에서 다른 모양이었다. 노트 하나를 통째로 승인하는 버튼은 여러 차례의 고침을 보지 않고 넘기게 한다.
  - 다시 볼 때: 크게 바뀐 문단을 전 · 후로 나란히 놓고 비교하고 싶다고 사용자가 느낄 때.
  - 출처: 피드백 2026-12-27 17:23, 사용자가 고른 시안. 2026-10-31과 2026-11-23의 표 안 자리를 바꿈
- **왼쪽 「수정 검토」의 펼친 노트는 전체 글과 바뀐 곳을 함께 보인다. 「모두 승인」은 노트 머리에 하나 두고, 화면에 보인 제안만 승인한다.** (2026-12-29)
  - 까닭: 바뀐 문단만 보면 앞뒤 글을 몰라 판단하기 어렵다. 전체 글이 보이므로 노트에서 한 번에 승인해도 보지 않은 고침이 넘어가지 않는다.
  - 다시 볼 때: 긴 노트에서 바뀐 곳을 찾기 어렵다고 사용자가 느낄 때.
  - 출처: 명세 156 C11, 사용자가 승인한 시안. 2026-12-28의 「바뀐 문단만」과 「묶음 머리에만」을 바꿈

<!-- en -->
- The "Edit review" screen collects, note by note, the suggestions to decide in this project. The first line gives the number of notes and suggestions. Each note has a one-line header (title, topic, number of suggestions, ⋯), and only the first note is open at first. When every suggestion in a note is decided, the next note opens (12/28).
- An open note shows its whole text in the look it has in the note, with the changes in their places (12/29, spec 156). Removed text is pink and struck through; added text is green. The agent, the time, the reason and the buttons stand to the right of the paragraph. On a narrow screen the reason and the buttons go below it. When the reason is the same as the one above, it says only "Same reason as above". When there is no reason, only the agent and the time show. A paragraph found in the note keeps the note's section, equation and figure numbers. A paragraph drawn on its own (right sidebar, suggestion card in a conversation, or a paragraph whose place was not found) has none of these numbers (12/28).
- Suggestions whose place was not found in the note stand at the end of the text. Click the section name above such a paragraph to go to that spot in the note. "Source" in the note's ⋯ shows the whole note as Markdown source. LaTeX notes always show as source. Pictures in a changed paragraph show in place; a PDF figure shows as its file name.
- Changes already in the note and suggestions not in it yet are not kept apart. Those already written have an "In the note" tag. When that is true of every suggestion in a note, the tag shows once on the note header. This screen has no "Suggestion n" numbers, because each suggestion already stands in its place in the text.
- When a note has two or more suggestions, the header of the open note has "Approve all". It approves only the suggestions shown on the screen. A suggestion that arrived, or that an agent rewrote, after the screen opened is not approved; it stays, and the app says how many it left (12/29, spec 156).
- The note's ⋯ has, for each conversation that changed this note, show the conversation, show the record and reject all. "Reject all" puts back the text from before for every change of that conversation. Paragraphs the user edited again are not reverted; the app says how many it left.
- The right sidebar, the records and the agent conversations show suggestions in groups. One group is everything that one turn of a conversation changed in this note. One change is one suggestion (12/27).
- Under the notes, each task that has canon candidates is one line. Unfold it to see a [canon candidate card](#/about/knowledge/moving-notes) for each note and answer there. Tasks without candidates do not show (12/29, spec 156).
- A paragraph that several turns changed appears only in the group of the last turn that changed it. A paragraph the user edited again stays in the group of the turn that wrote it. Changes that did not come from a conversation in the app are one group, "Edits from outside conversations". Changes from before the app recorded turns are one group, "Earlier edits".
- "Edit review" in the right sidebar shows the same suggestions of the open note in the same look ([Suggestions on your paragraphs](#/about/common/suggestions)). The small reviews in the records and the agent conversations name the conversation, the time of the turn, the number of suggestions and why the agent changed it in the group header. Approving in one place removes it from the others.
- A note name opens that note. When a note moves to another topic folder while its review waits, the review stays, and the screen and the list that agents read give the note's current path.
- The buttons of every suggestion are Comment, Edit, Reject and Approve, in this order. With "Comment" the user asks why it changed or asks for another change, and the agent's answer follows under the reason. "Reject" returns only this part to the text before the change. "Approve" on a change already in the note does not change the file. ↑, ↓ and ⌘↵ work as in the right sidebar.
- "Edit", or a double-click on a changed paragraph, turns that paragraph into an editor in place. "Save and approve" or ⌘↵ puts the text in. In the source view, in LaTeX notes and for the info of a concept note, the user edits in a box under the paragraph.
- Text being written in "Edit" and "Comment" stays when the user approves another change or visits another screen. If an agent changes that paragraph again meanwhile, the app says so and shows the current text. If the change was already decided, or the app cannot tell which one it was, the app does not attach the text elsewhere or delete it: it shows "Text you were writing … is kept", and the user copies or discards it. The text does not stay after the app is reopened.
- The one-line reason an agent wrote stays with that change. Why the whole group was made stands with the conversation title in the ⋯ menu, without the words already in the reasons of the changes.
- Changes to concept notes are in the edit review of the library ("Edit review" in the check of the knowledge home). "Comment" works the same there, and the question and the answer stay in the records of that concept note in the library (12/28). It is a screen inside Knowledge, so it shows the left sidebar of Knowledge. The edit review of a project and of the library both center their content (12/28).
- When an agent changes the info of a concept note (subjects, other names, related concepts, sources), it appears as one "Info" change. Each changed field shows its before and after, and "Reject" returns only the info. The app refuses a subject that is not in the subject tree. A field that removes or replaces values already there is not written to the file and stays as a suggestion.
- When an agent creates a new concept note (`concept_new`, 12/25), an empty template whose file name is the title appears, and the template's sections (Definition, Examples, Applications) show as changes with the reason "The agent created this concept note from the empty template". "Reject" removes only the template's sections and keeps the title line (the file is not deleted). The agent fills the content with body edits, which go through the same review. If a concept note with the same title or another name already exists, nothing is created and the app names that note (compatibility characters such as fullwidth letters count as the same). Titles whose file name would be a memo (ending in `.memo`) or `README` are refused. Conversations that cannot change concept notes cannot create them either.
- Paragraphs the user added with "Put in a note" from an approved claim of a task are reviewed here too. The "Source link" line under the paragraph shows where it came from (task · claim). The app reads it from the link in the note's text.
- In a note the user has reviewed (even if edited after the review) or locked, an agent's change leaves the file as it is and stays as a suggestion (12/26, spec 136; 12/29, spec 156). A change to only the spaces or blank lines around a paragraph is neither written nor kept as a suggestion (1/2). Unlock a locked note before approving. "Requests to edit reviewed notes" left from before stay as one folded line at the bottom of the screen until the user dismisses them.
- A small mistake an agent fixed at once does not come here. It shows in the [version history](#/about/notes/note-history) with its reason. It comes here when the folder cannot be committed or the note has edits not yet pushed.
- In a task note (the "Notes and outputs" of a task), an agent's edits of its own text do not come here either (12/29, spec 156). They go into the note at once and stay in the [version history](#/about/notes/note-history). They come here when the app cannot commit them. Edits of the user's paragraphs, and of a task note that is reviewed, solved or locked, stay as suggestions as in other notes. [Operating documents](#/about/project/rules) work the same way (spec 158).
- When an agent's report tries to change a paragraph the user wrote in a [task](#/about/common/instructions), the change comes here as a suggestion (12/29, spec 156). A task is one line like a note, with "Task" next to its title. The same suggestion also stands under that section in the task document.
- When an agent changes a paragraph the user wrote, the paragraph does not change at once. The change stays as a suggestion ([Suggestions on your paragraphs](#/about/common/suggestions)). An agent puts text directly into a research note whose body is empty, and "Reject" makes the body empty again (12/28). New text in a concept note is not put in directly; it stays as one suggestion per property ([Concept note suggestions](#/about/f-library/suggestions)).
### Purpose
- When an agent changes a note, a person must check what changed and why before trusting that text.
### Intent
- Collect the agent's changes note by note, show them by turn and by paragraph, and end the review only when a person approves. Nothing is approved on its own.
### Done when
- The user actually uses edit review in the user's research.
- The user approves or reverts the paragraphs an agent changed, a turn at once or one by one.
- The user asks why something changed and gets the answer in place.
### Out of scope
- The edit review of the library handles changes to concept notes.
### Stop when
- The user decides it is better to see agents' changes only as a git diff.
### Keep
- "Approve" on a change already in the note does not change the file. "Reject" returns only that part or that group to the text before the change.
- Rejecting a group does not remove a paragraph the user edited again.
- A folded note or group has no "Approve all". This is the same in all four places (this screen, the right sidebar, the records and the agent conversations).
- An agent does not write directly to a note the user has reviewed or locked. This includes small mistakes.
### Decisions
- **Label the summary row "Why the agent changed it", and drop rows that repeat the reasons of the changes.** (2026-10-21)
  - Source: #215
- **Show the reason as one line across the width under the change.** (2026-10-31)
  - Source: #351
- **Move the agent's reason for the change into the first row of the change table.** (2026-11-23)
  - Source: #645
- **Remove the open icon next to the note name. The arrow out of a box is only for leaving the app.** (2026-11-30)
  - Source: #865
- **Group the changes by turn of a conversation, and approve or revert a group at once. Nothing is approved on its own, and "Approve" appears only while the group is unfolded.** (2026-12-23)
  - Why: when an agent changes hundreds of places in one night, approving paragraph by paragraph cannot keep up. Groups reduce the number of approvals, not the text to read. With "Approve" on a folded group, the user could approve changes without seeing them.
  - Revisit when: the user finds that the extra click to unfold slows the review.
  - Source: feedback 2026-12-16 17:44
- **Review the info of a concept note like its body. Added values are written and then reviewed; removing or replacing values already there stays as a suggestion.** (2026-12-23)
  - Why: agents had no tool to change the info, so they changed the file directly and the change did not appear in the review.
  - Revisit when: the user finds that too many info suggestions pile up and slow the review.
  - Source: feedback 2026-12-23 13:01
- **Suggestions not in the note yet and changes already written into it are one list of "Suggestion n" in the right sidebar. Inside a note, each suggestion counts as one.** (2026-12-27)
  - Why: the user decides the same thing (approve or reject). Only the time of writing the file differs, and the "In the note" tag shows that.
  - Revisit when: the user confuses changes already in the note with those not in it yet.
  - Source: feedback 2026-12-27 17:23, the user's decision
- **The "Edit review" count is the number of notes to review. The project's contents list, the rail, the home card, the bell and the knowledge check all count this way.** (2026-12-28)
  - Why: counting each suggestion showed 181 for five notes. The count goes down by one only when every suggestion in a note is decided.
  - Revisit when: the user misses seeing from outside how much is left to decide in a note.
  - Source: the user's decision. It changes "each counts as one everywhere" of 2026-12-27
- **The "Edit review" screen on the left has the look of the right sidebar instead of tables. It shows each changed paragraph once with its reason and buttons beside it. "Approve all" stands only on the header of a group (one turn).** (2026-12-28)
  - Why: the table with before, after and review made the user read almost the same text twice, and the same suggestion looked different on two screens. A button that approves a whole note would pass the changes of several turns unseen.
  - Revisit when: the user wants to compare a heavily changed paragraph with its before and after side by side.
  - Source: feedback 2026-12-27 17:23, the mockup the user chose. It changes the places inside the table of 2026-10-31 and 2026-11-23
- **An open note in the "Edit review" screen on the left shows its whole text with the changes. "Approve all" stands once on the note header and approves only the suggestions shown on the screen.** (2026-12-29)
  - Why: a changed paragraph alone is hard to judge without the text around it. The whole text is on the screen, so approving a note at once does not pass a change unseen.
  - Revisit when: the user finds it hard to spot the changes in a long note.
  - Source: spec 156 C11, the mockup the user approved. It changes "only the changed paragraph" and "only on the group header" of 2026-12-28
