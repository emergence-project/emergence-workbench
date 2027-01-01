---
id: moving-notes
card: feature
tier: core
status: active
definition: layout/library
component: 지식
title: { ko: 노트 옮기기, en: Moving notes }
goal:
  ko: 사용자는 노트를 다른 주제 · 프로젝트나 지식 라이브러리로 옮기고, 그 노트로 가던 링크와 노트에 든 그림이 그대로 이어지는 것을 본다.
  en: The user moves a note to another topic, another project or the knowledge library, and the links to it and the figures in it keep working.
summary:
  ko: 노트의 ⋯에서 「옮기기…」를 누르면 받는 곳을 고르는 창이 열립니다. 창은 고칠 링크 · 함께 옮기는 것 · 끊기는 링크를 먼저 보이고, 옮긴 뒤 알림에서 되돌립니다. 프로젝트 노트의 제목을 바꿀 때도 링크를 함께 고칩니다.
  en: "\"Move…\" in the ⋯ menu of a note opens a dialog to pick a place. It first shows the links it will change, what moves with the note and the links that break; the notice offers Undo. Renaming a project note updates its links too."
code:
  - apps/web/src/canon.tsx
  - apps/web/src/MoveFrame.tsx
  - apps/web/src/MoveNotes.tsx
  - apps/server/src/canon.ts
  - apps/web/src/MoveNote.tsx
  - apps/web/src/MoveText.tsx
  - apps/web/src/MoveTopic.tsx
  - apps/server/src/topicMove.ts
  - apps/server/src/noteMove.ts
  - apps/server/src/noteToDoc.ts
  - apps/server/src/noteMoveFiles.ts
  - apps/server/src/noteMovePictures.ts
  - apps/server/src/noteTitleLinks.ts
  - apps/server/src/noteWorld.ts
  - apps/server/src/fileChanges.ts
  - apps/server/src/routes/agentMoves.ts
  - apps/server/src/agentMoveLine.ts
  - apps/server/src/agentNoteMove.ts
  - apps/server/src/mcpNoteMove.ts
  - apps/web/src/AgentMoved.tsx
---
<!-- ko -->
- 개념노트와 프로젝트의 Markdown 노트는 머리줄 ⋯의 「옮기기…」로 옮깁니다. 앱은 고치던 글을 먼저 저장합니다.
- 창의 맨 위는 「지금 → 옮긴 뒤」입니다. 어디에 있는 개념노트나 연구노트가 어디의 무엇이 되는지 보입니다.
- 창의 왼쪽에서 받는 곳을 고릅니다. 프로젝트 노트를 옮길 때는 이 프로젝트의 작업과 지식 라이브러리가, 개념노트를 옮길 때는 프로젝트가 먼저 나옵니다. 프로젝트 아래에 주제가, 지식 라이브러리 아래에 분류가 있습니다. 이름으로 찾을 수 있습니다.
  - 작업을 고르면 노트가 그 작업의 「노트와 작업물」에 놓이고 주제에서 빠집니다(12/29, 명세 156). 작업은 다섯 개까지 보이고, 나머지와 닫은 작업은 이름으로 찾습니다. 작업 노트를 주제로 옮기면 「나온 작업」이 남습니다. 「주제 없음」이나 다른 프로젝트 · 라이브러리로 옮기면 작업에서 떨어집니다. 노트를 작업에 딸리게 하는 것은 사용자만 합니다.
  - 「운영 문서」의 폴더를 고르면 노트가 그 프로젝트의 [운영 문서](#/about/project/rules)가 됩니다(12/29, 명세 158). 창은 없어지는 확인(✓)과 「나온 작업」, 끊기는 링크, 휴지통에 남는 그림을 먼저 보입니다. 이 노트로 가던 링크는 고치지 않습니다. 닫지 않은 기록이 있으면 옮기지 않습니다. 남은 노트 폴더는 휴지통에 15일 둡니다. 이 일은 사용자만 합니다.
- 정본이 아닌 프로젝트 Markdown 노트를 이 프로젝트의 주제로 옮길 때는 버튼이 둘입니다(명세 156). 「옮기기」는 자리만 바꾸고, 「옮기고 확인함」은 「확인함」을 함께 적어 정본으로 만듭니다. 지금 있는 주제를 고르면 자리는 그대로이고 「확인함으로 표시」만 됩니다.
- 작업의 「노트와 작업물」에서 「정본으로 옮기기」를 누르면 같은 창이 이 프로젝트의 주제만 보이고, 버튼은 「옮기고 확인함」 하나입니다. 노트를 여럿 고를 때는 오른쪽 칸에서 옮길 노트를 고릅니다.
- 개념노트의 사본인 [공부 노트](#/about/knowledge/study)를 옮길 때는 원래 개념노트가 맨 위에 골라져 있습니다. 오른쪽에 바뀌는 글이 보이고, 버튼은 「반영하고 확인함」 하나입니다. 반영하면 없어지는 블록을 쓰는 노트는 「끊기는 링크」에 보입니다. 다른 곳으로는 옮기지 않습니다.
- 창의 오른쪽은 옮기기 전에 바뀌는 것을 보입니다: 링크를 고칠 노트, 함께 옮기는 그림과 기록, 끊기는 링크와 그 까닭.
- 개념노트를 프로젝트로 옮기면 연구노트가 되고, 프로젝트 노트를 라이브러리로 옮기면 개념노트가 됩니다.
- 링크의 보이는 글은 그대로이고 가리키는 곳만 바뀝니다. 같은 프로젝트의 노트끼리는 `[[이름]]`으로, 다른 프로젝트나 라이브러리에서 프로젝트 노트로는 앱 주소로 잇습니다.
- 다른 노트도 쓰는 그림은 복사하고, 이 노트만 쓰는 그림은 옮깁니다.
- 같은 프로젝트나 라이브러리 안에서 옮기면 주제나 분류만 바뀝니다.
- 프로젝트 노트의 제목을 바꾸면 그 프로젝트에서 옛 제목으로 적은 `[[링크]]`를 새 제목으로 고칩니다. 개념노트의 제목은 옛 이름이 다른 이름으로 남아 링크가 이어집니다.
- 이름이 같은 노트가 여럿이면 실제로 그 노트로 가던 링크만 고칩니다. 새 제목이 다른 노트와 같으면 하나뿐인 폴더 이름으로 잇습니다(`[[폴더 이름|제목]]`).
- 알림의 「되돌리기」는 옮긴 것과 고친 링크를 모두 되돌립니다. 그사이 바뀐 노트는 그대로 두고 이름을 알립니다. 옮긴 노트를 고쳤으면 되돌리지 않습니다. 앱을 다시 시작하면 「되돌리기」는 없어집니다.
- 작업과 기록의 글에 적은 링크는 고치지 않습니다. 버전 기록은 원래 저장소에 남습니다. 폰에는 이 메뉴가 없습니다.
- 에이전트에게 노트를 옮겨 달라고 하면 에이전트가 앱 도구 `note_move`로 옮깁니다. 화면의 「옮기기…」와 같은 일을 하고, 카드로 묻지 않습니다. 「묻기」 권한의 대화에서는 카드로 묻습니다.
  - 대화에 한 줄이 남습니다: 어디에서 어디로 옮겼는지, 링크를 고친 노트, 끊긴 링크. 그 줄의 「되돌리기」는 사용자만 누릅니다. 되돌리면 에이전트가 다음 차례에 압니다.
  - 되돌리기는 최근 100번, 모두 합쳐 300MB까지 남습니다. 앱을 다시 시작했거나 오래되어 기록이 없어지면 단추 대신 「되돌릴 기록이 남아 있지 않음」이 보입니다.
  - 주제나 노트 하나로 좁힌 대화는 옮길 곳도 그 범위 안이어야 옮깁니다.
  - 끊기는 링크가 있으면 에이전트는 옮기지 않고 먼저 알립니다. 사용자가 그래도 좋다고 하면 옮깁니다.
  - 프로젝트 대화는 고치기로 고른 프로젝트 사이에서만 옮깁니다. 지식 라이브러리의 노트를 옮기거나 라이브러리로 옮기는 일은 라이브러리의 대화가 합니다.
  - 같은 프로젝트나 라이브러리 안에서 옮긴 것은 에이전트 이름으로 커밋합니다. 그 노트에 커밋하지 않은 고침이 있으면 커밋하지 않습니다.
  - 다른 프로젝트나 라이브러리로 옮긴 것은 화면에서 옮길 때처럼 커밋하지 않고 남깁니다. 그래서 사용자의 문단은 옮긴 뒤에도 사용자의 것이고, 에이전트는 제안으로만 고칩니다.
  - 앱 밖의 에이전트에게는 이 도구가 없습니다. 옮긴 것을 보이고 되돌릴 대화가 없기 때문입니다.
- 에이전트에게 프로젝트 노트의 제목을 바꿔 달라고 하면 앱 도구 `note_rename`으로 바꿉니다. 화면에서 제목을 바꿀 때처럼 그 프로젝트의 링크도 함께 고치고 커밋하지 않습니다. 묻는 때와 이 도구를 받는 대화는 옮기기와 같습니다.
  - 대화에 옛 제목과 새 제목, 링크를 고친 노트가 한 줄로 남습니다. 사용자는 그 줄에서 되돌립니다.
  - 잠긴 노트, LaTeX 노트, 다른 노트의 제목이나 폴더 이름과 같은 제목이면 바꾸지 않습니다. 잠긴 노트의 링크가 끊기면 먼저 알리고, 사용자가 그래도 좋다고 하면 바꿉니다.
  - 개념노트의 제목은 라이브러리의 대화가 `concept_edit`로 바꿉니다. 옛 제목이 다른 이름으로 남고, 이 줄은 남지 않습니다.
- 주제 화면의 「주제 옮기기」(→)는 주제와 그 노트를 통째로 다른 프로젝트로 옮깁니다. 창은 노트 옮기기와 같은 모양입니다.
  - 프로젝트를 고르면 새 주제가 됩니다. 이름, 설명, 카드, 즐겨찾기와 주제에 단 기록도 함께 갑니다. 프로젝트 아래의 「…에 합치기」를 고르면 노트와 기록만 그 주제에 들어가고, 옮기는 주제의 이름, 설명, 카드는 없어집니다.
  - 이 주제가 주 주제인 노트가 함께 갑니다. 주 주제가 다른 노트와 이 주제의 작업은 원래 프로젝트에 남고, 창이 그 수와 이름을 보입니다.
  - 함께 옮기는 노트끼리의 `[[이름]]`은 그대로입니다. 나머지 링크, 그림, 기록은 노트 하나를 옮길 때와 같습니다.
  - 옮길 수 없는 노트가 하나라도 있으면 하나도 옮기지 않습니다. 창이 「먼저 풀어야 할 노트」와 까닭을 보입니다.
  - 「되돌리기」 한 번이면 주제와 노트가 모두 돌아갑니다. 그 뒤에 옮긴 노트나 두 프로젝트의 주제 목록이 바뀌었으면 되돌리지 않고 바뀐 것을 알립니다.
  - 에이전트에게는 이 도구가 없습니다.
- 읽지 못한 프로젝트가 있으면 그 프로젝트의 링크는 확인하지 못했다고 알립니다.
### 목적
- 노트를 손으로 옮기면 그 노트로 가던 링크와 그림이 끊기고, 어디가 끊겼는지 하나씩 찾아야 합니다.
### 의도
- 옮기기 전에 바뀌는 것을 모두 보이고, 한 번에 옮기고, 한 번에 되돌립니다.
### 종결 조건
- 사용자는 노트 옮기기를 실제 연구에 쓴다.
- 사용자는 개념노트를 연구 프로젝트로 옮기고, 링크와 그림이 이어지는 것을 본다.
- 사용자는 옮긴 노트를 「되돌리기」로 원래 자리로 돌린다.
### 범위 밖
- LaTeX 노트는 옮기지 않습니다.
- 원고의 장을 묶은 옛 주제는 옮기지 않습니다. 작업은 다른 프로젝트로 옮기지 않습니다.
### 중단 조건
- 사용자가 노트를 옮기지 않고 링크로만 잇는 편이 낫다고 판단할 때.
### 지킬 것
- 잠긴 노트는 옮기지 않고, 잠긴 노트의 글은 고치지 않습니다. 끊기는 링크로 알립니다.
- 메인 노트, 프로젝트 설명이 가리키는 노트, 검토하지 않은 에이전트 고침이 있는 노트는 옮기지 않습니다.
- 받는 곳에 같은 이름의 노트나 이름이 같은 다른 그림이 있으면 옮기지 않고 까닭을 알립니다.
- 창을 연 뒤 관계된 노트가 바뀌었으면 아무것도 옮기지 않고 바뀌는 것을 다시 보입니다.
- 도중에 실패하면 이미 바꾼 파일을 모두 되돌립니다.
- 에이전트는 사용자가 대화에서 부탁한 노트만 옮기거나 제목을 바꿉니다. 노트를 지우는 도구는 없습니다.
- 「읽기만」 대화는 노트를 옮기거나 제목을 바꾸지 못합니다. 대화는 고치지 않는 프로젝트에서 노트를 꺼내거나 그곳에 넣지 못합니다.
### 결정
- **노트를 옮기는 창은 「노트 옮기기」 하나다. 정본으로 옮기는 것도 이 창에서 「옮기고 확인함」으로 한다.** (2026-12-29)
  - 까닭: 두 창 모두 노트를 주제로 옮기고, 다른 점은 확인함을 함께 적는 것뿐이다. 「파일을 옮기는 카드는 이미 만든게 있는데 통일해봐」. 같은 날 정한 「정본은 따로 둔다」(명세 156 Q16)를 바꾼다.
  - 다시 볼 때: 읽지 않은 노트에 ✓가 붙었다는 말이 나올 때.
  - 출처: 사용자의 말 12/29 (카드의 「하나로 합치기」)
- **주제는 노트를 모두 옮길 수 있을 때만 통째로 옮긴다. 작업은 원래 프로젝트에 남긴다(시안 topic-move-a).** (2026-12-29)
  - 까닭: 옮길 수 있는 노트만 옮기면 주제가 두 프로젝트로 갈린다. 작업의 계산 코드는 그 저장소에 있다.
  - 다시 볼 때: 막힌 노트 때문에 주제를 옮기지 못한다는 말이나 작업도 함께 옮기고 싶다는 말이 나올 때.
  - 출처: 사용자의 말 12/29 (앱 고치기 대화의 「추천대로 진행」)
- **사용자가 부탁하면 에이전트가 카드 없이 노트를 옮기거나 제목을 바꾸고, 사용자는 대화에서 되돌린다.** (2026-12-28)
  - 까닭: 옮길 때마다 카드를 누르는 것보다 에이전트에게 맡기는 편이 편하다. 「에이전트가 파일관리 권한이 있는게 편할 것 같아.」 지우기는 넣지 않는다(11/20 사용자 결정).
  - 다시 볼 때: 부탁하지 않은 노트를 에이전트가 옮기거나 제목을 바꿨다는 말이 나올 때.
  - 출처: 사용자의 말 12/28 (중앙 대화), 제목 바꾸기는 12/29 앱 고치기 대화의 「진행하자」
- **옮기는 창은 두 칸이다: 왼쪽에서 프로젝트의 주제나 라이브러리의 분류를 고르고, 오른쪽에서 바뀌는 링크 · 그림을 곳마다 본다.** (2026-12-28)
  - 까닭: 고르는 칸 하나로는 프로젝트 · 노트 · 라이브러리가 구분되지 않았다. 「프로젝트에 대한 구분/노트별 구분 라이브러리 등등 고민을 더할게 많고, 디자인이 아쉬워.」
  - 다시 볼 때: 프로젝트와 주제가 많아져 왼쪽 목록에서 찾기 어렵다는 말이 나올 때.
  - 출처: 피드백 12/28 20:53 (시안에서 안 B를 진행)
- **노트를 옮기거나 프로젝트 노트의 제목을 바꾸면 앱이 프로젝트 노트의 링크도 고친다.** (2026-12-28)
  - 까닭: 앱은 전에 프로젝트 노트의 글을 고치지 않아, 제목을 바꾸면 링크가 끊겼다. 「제목이 바뀌어도 링크가 업데이트 되나?」
  - 다시 볼 때: 앱이 고치지 말아야 할 링크를 고쳤다는 말이 나올 때.
  - 출처: 피드백 12/28 20:53

<!-- en -->
- "Move…" in the ⋯ menu of the header row moves a concept note or a Markdown note of a project. The app saves your edits first.
- The top of the dialog shows "Now → After the move": which concept note or research note in which place becomes what, and where.
- Pick the place on the left of the dialog. The tasks of this project and the knowledge library come first for a project note, and projects come first for a concept note. Topics are under each project and subjects are under the knowledge library. You can find one by name.
  - Picking a task puts the note in the "Notes and outputs" of that task and removes it from its topics (12/29, spec 156). Up to five tasks show; find the rest and closed tasks by name. A task note moved to a topic keeps "From task". Moving it to "No topic", another project or the library takes it out of the task. Only the user puts a note in a task.
  - Picking a folder under "Operating documents" turns the note into an [operating document](#/about/project/rules) of that project (12/29, spec 158). The dialog first shows what is lost (the review ✓ and "From task"), the links that break, and the figures left in the trash. Links to this note are not changed. A note with open records does not move. The rest of the note folder stays in the trash for 15 days. Only the user can do this.
- When a project Markdown note that is not canonical goes to a topic of this project, the dialog has two buttons (spec 156). "Move" changes only the place. "Move and mark reviewed" also marks the note as reviewed, which makes it canonical. Pick the topic the note is already in, and the note stays there and is only marked as reviewed.
- "Move to canon" in the "Notes and outputs" of a task opens the same dialog with only the topics of this project and only the button "Move and mark reviewed". To move several notes, pick them on the right side.
- For a [study note](#/about/knowledge/study) that is a copy of a concept note, that concept note is picked at the top. The right side shows the text that changes, and the only button is "Apply and mark reviewed". Notes that use a block the new text no longer has show under "Links that break". The copy does not move anywhere else.
- The right side shows what changes before the move: the notes whose links change, the figures and records that move with the note, and the links that break, with the reason.
- A concept note moved to a project becomes a research note. A project note moved to the library becomes a concept note.
- The shown text of a link stays; only its target changes. Notes of the same project link by `[[name]]`; from another project or the library, a link to a project note uses the app address.
- A figure that other notes also use is copied. A figure that only this note uses is moved.
- A move inside the same project or the library changes only the topic or the subject.
- Renaming a project note changes the `[[links]]` that use the old title in that project to the new title. For a concept note the old title stays as an alias, so links keep working.
- When several notes share a name, only the links that really went to this note change. If the new title equals that of another note, the link uses the unique folder name (`[[folder name|title]]`).
- "Undo" in the notice takes back the move and the changed links. Notes that changed in the meantime stay as they are, and the app names them. If the moved note itself was edited, nothing is undone. Undo is gone after the app restarts.
- Links written in tasks and records are not changed. The version history stays in the original repository. The menu is not on the phone.
- When you ask an agent to move a note, it moves the note with the app tool `note_move`. This does the same as "Move…" on the screen and shows no card. A conversation with the "Ask" permission does ask with a card.
  - The conversation keeps one line: from where to where, the notes whose links changed, and the broken links. Only the user presses "Undo" on that line. The agent learns of it on its next turn.
  - Undo is kept for the last 100 moves, up to 300 MB in total. When the record is gone, because the app restarted or the move is old, the line shows "Can no longer be undone" instead of the button.
  - In a conversation limited to one topic or one note, the destination must also be inside that scope.
  - When links would break, the agent does not move the note and tells you first. It moves the note once you agree.
  - A project conversation moves notes only between the projects chosen for it to change. A conversation of the knowledge library moves notes out of or into the library.
  - A move inside the same project or the library is committed under the agent's name. If the note has edits you have not committed, the move is not committed.
  - A move to another project or the library is left uncommitted, as after a move on the screen. Your paragraphs therefore stay yours after the move, and an agent can only suggest changes to them.
  - Agents outside the app do not have this tool, because there is no conversation to show the move and undo it.
- When you ask an agent to rename a project note, it uses the app tool `note_rename`. As with a rename on the screen, the app also changes the links in that project and does not commit. The conversations that have this tool, and when it asks with a card, are the same as for a move.
  - The conversation keeps one line with the old title, the new title and the notes whose links changed. The user undoes the rename there.
  - A locked note, a LaTeX note, or a note whose new title equals the title or folder name of another note is not changed. When links in a locked note would break, the agent tells you first and renames the note once you agree.
  - A conversation of the knowledge library renames a concept note with `concept_edit`. The old title stays as an alias, and this line does not appear.
- "Move topic" (→) on the topic screen moves a topic with its notes to another project. The dialog looks like the one for a note.
  - Pick a project, and the topic becomes a new topic there. Its name, description, card, star and the records on the topic go along. Pick "Merge into …" under a project, and only the notes and records go into that topic; the name, description and card of the moved topic are dropped.
  - The notes whose main topic is this topic move. Notes with another main topic and the tasks of this topic stay in the original project, and the dialog shows their names and number.
  - `[[name]]` links between the moved notes stay as they are. The other links, figures and records work as in the move of one note.
  - If even one note cannot move, nothing moves. The dialog shows "Notes to clear first" with the reasons.
  - One "Undo" puts the topic and all its notes back. If a moved note or the topic list of either project changed afterwards, nothing is undone and the app names what changed.
  - Agents do not have this tool.
- If a project cannot be read, the app says that links in that project were not checked.
### Purpose
- Moving a note by hand breaks the links to it and its figures, and the user has to look for each broken place.
### Intent
- Show everything that changes before the move, move it in one step, and undo it in one step.
### Done when
- The user actually uses moving notes in the user's research.
- The user moves a concept note to a research project and sees that its links and figures keep working.
- The user puts a moved note back with "Undo".
### Out of scope
- LaTeX notes are not moved.
- An old topic that groups manuscript chapters is not moved. Tasks are not moved to another project.
### Stop when
- The user decides that linking to a note is better than moving it.
### Keep
- A locked note is not moved, and the text of a locked note is not changed. It shows as a link that breaks.
- The main note, a note that the project description links to, and a note with agent edits to review are not moved.
- If the destination has a note with the same name, or a different figure with the same name, the note is not moved and the dialog says why.
- If a related note changed after the dialog opened, nothing moves and the dialog shows the changes again.
- If a move fails midway, every file it changed is put back.
- An agent moves or renames only notes that the user asked for in the conversation. There is no tool that deletes a note.
- A read-only conversation cannot move or rename notes. A conversation cannot take a note out of, or put one into, a project it does not change.
### Decisions
- **"Move note" is the only dialog that moves notes. It also moves a note to the canon, with "Move and mark reviewed".** (2026-12-29)
  - Why: both dialogs moved a note to a topic, and the only difference was the review mark. "There is already a card for moving files, so make them one." This changes "keep the canon separate" from the same day (spec 156 Q16).
  - Revisit when: the user says that a note they have not read got a ✓.
  - Source: the user's words, 12/29 ("Merge into one" on the card)
- **A topic moves only when all its notes can move. Its tasks stay in the original project (mockup topic-move-a).** (2026-12-29)
  - Why: moving only some of the notes would split the topic between two projects. The code of a task is in that repository.
  - Revisit when: the user says that a blocked note keeps a topic from moving, or wants tasks to move too.
  - Source: the user's words, 12/29 ("go with your recommendation" in the app conversation)
- **When the user asks, an agent moves or renames a note without a card, and the user undoes it in the conversation.** (2026-12-28)
  - Why: leaving it to the agent is easier than pressing a card for each move. "It would be convenient if the agent had permission to manage files." Deleting is not included (user decision, 11/20).
  - Revisit when: the user says that an agent moved or renamed a note nobody asked it to change.
  - Source: the user's words, 12/28 (central conversation); renaming was approved on 12/29 in the app conversation
- **The move dialog has two columns: pick a project's topic or a library subject on the left, and see the links and figures that change, by place, on the right.** (2026-12-28)
  - Why: one pick list did not tell projects, notes and the library apart. "There is more to think about, like telling projects, notes and the library apart, and the design falls short."
  - Revisit when: projects and topics grow so many that the left list is hard to search.
  - Source: feedback 12/28 20:53 (option B of the mockups approved)
- **When a note moves or a project note gets a new title, the app also fixes the links in project notes.** (2026-12-28)
  - Why: the app did not change the text of project notes before, so a new title broke links. "If the title changes, do the links update?"
  - Revisit when: the app changed a link that it should have left alone.
  - Source: feedback 12/28 20:53
