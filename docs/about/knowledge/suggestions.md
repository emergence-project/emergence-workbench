---
id: suggestions
card: feature
tier: core
status: done
definition: layout/library
component: 지식
title: { ko: 내 문단에 대한 제안, en: Suggestions on your paragraphs }
goal:
  ko: 사용자는 에이전트가 자신이 쓴 개념노트 문단을 고치려 할 때 그 고침을 제안으로 받아 승인하거나 거절한다.
  en: When an agent tries to change a concept note paragraph that the user wrote, the user receives the change as a suggestion and approves or rejects it.
summary:
  ko: 에이전트가 사용자가 쓴 문단을 고치려 하면 파일은 그대로이고 제안이 남습니다. 승인한 문단만 파일에 들어갑니다. 누가 쓴 문단인지는 라이브러리의 git 기록으로 봅니다.
  en: When an agent tries to change a paragraph the user wrote, the file stays as it is and a suggestion is kept. Only a paragraph that the user approves goes into the file. The library's git history tells who wrote a paragraph.
code:
  - apps/server/src/agentSuggest.ts
  - apps/server/src/agentSuggestParts.ts
  - packages/core/src/concept-parts.ts
  - apps/server/src/agentSuggestChat.ts
  - apps/server/src/agentSuggestRevise.ts
  - apps/server/src/agentCommit.ts
  - apps/server/src/libraryGitStart.ts
  - apps/server/src/libraryGitPlan.ts
  - apps/web/src/NoteSuggestions.tsx
  - apps/web/src/SuggestionReview.tsx
  - apps/web/src/suggestionText.ts
  - apps/web/src/suggestionView.ts
  - apps/web/src/LibraryGitRow.tsx
---
<!-- ko -->
- 에이전트가 개념노트에 새로 쓰는 글은 확인하지 않은 노트와 빈 노트에서도 바로 들어가지 않고 제안으로 남습니다(12/28). 성질 하나의 이름 · 설명 · 식 · 증명이 제안 하나이고, 정의와 예도 저마다 하나입니다. 나누는 자리는 제목 줄, 성질의 번호, 굵은 이름입니다. 「에이전트에게 초안 맡기기」로 쓴 초안과 `concept_new`의 빈 틀은 지금처럼 바로 들어갑니다.
- 기다리는 제안이 둘 이상이면 「수정 검토」 패널은 보고 있는 제안 하나만 펼칩니다. 나머지는 번호와 이름 한 줄이고, 본문에는 태그만 있습니다. 접힌 줄이나 태그를 누르면 그것이 펼쳐집니다. 하나를 승인하거나 거절하면 다음 제안이 펼쳐집니다. 접힌 제안이 있는 묶음에는 「모두 승인」이 없습니다.
- 어떤 차례로 승인해도 본문에는 에이전트가 쓴 차례로 놓입니다. 빈 틀의 자리(글 없는 번호와 빈 증명)는 그 자리에 글이 들어가면 없어집니다. 붙을 자리의 문단을 그사이 고쳤으면 그 절의 끝에 붙입니다.
- 같은 대화가 같은 이름의 성질을 다시 보내면 앞의 제안을 갈음합니다. 이름이 다르면 나눠 보내도 모두 남습니다.
- 사용자의 문단은 라이브러리 git 기록에서 마지막으로 고친 이가 사용자인 문단입니다. 아직 올리지 않은 글도 사용자의 문단입니다.
- 에이전트가 사용자의 문단을 고치려 하면 파일은 그대로입니다. 오른쪽 레일의 「수정 검토」 패널을 열면 읽기 화면에 뺀 글과 넣은 글이 제자리에 보이고 뒤에 「제안 n」 태그가 붙습니다. 바뀐 곳을 두 번 누르거나 「수정」을 누르면 그 문단을 본문에서 바로 고칩니다. 패널을 닫았거나 노트 전체를 고치는 중에는 제안 표시가 보이지 않습니다.
- 작은 실수는 바로 고치고 버전 기록에 남깁니다. 확인한 노트와 잠긴 노트는 모두 제안으로 남습니다(12/26, 명세 136). 노트의 제안과 같습니다.
- 패널은 이 노트의 제안을 본문과 같은 번호의 한 목록으로 보입니다. 본문의 바뀐 글이나 태그를 누르면 패널의 그 제안으로, 패널의 제안을 누르면 본문의 그 자리로 갑니다. 연구노트의 제안과 같은 부품입니다.
- 「승인」한 문단만 파일에 들어갑니다(사용자의 커밋, 에이전트는 공동 작성자). 「거절」은 파일을 그대로 둡니다. 그사이 그 문단을 고쳤으면 승인되지 않고 제안은 남습니다.
- 대화 안 제안 카드의 「댓글」은 적은 글을 그 제안을 만든 에이전트 대화로 보내고, 이 개념노트의 기록에도 메모로 남깁니다(답을 기다리지 않음). 그 에이전트가 같은 문단의 새 제안으로 바꿉니다. 바꾸지 못하면 까닭이 카드에 남고 제안은 그대로입니다.
- 그 대화가 없으면(앱 밖 에이전트의 제안 등) 의견은 그 문단을 인용한 질문 기록으로 이 노트의 기록에 남고, 이 컴퓨터의 에이전트가 한 번 고쳐 씁니다.
- 그 대화가 30분 안에 의견을 맡지 않으면 앱이 그 대화에서 의견을 거두고 같은 길로 넘깁니다. 거두지 못하면 넘기지 않고 기다립니다. 노트의 제안과 같습니다.
- 에이전트가 쓴 문단의 고침은 바로 쓰이고 수정 검토에 오릅니다. 파일에 커밋하지 않은 고침이 있으면 git 기록은 커밋하지 않은 줄을 모두 내 것으로 봅니다. 그래도 에이전트가 쓴 뒤 수정 검토에서 승인을 기다리고, 사용자가 그 뒤 손대지 않은 문단은 에이전트 문단으로 알아 바로 고칩니다.
- 라이브러리가 git 저장소가 아니거나 git 기록을 읽지 못하면, 앱은 있던 문단을 모두 사용자의 문단으로 보고 제안으로 올립니다. 그때도 에이전트가 쓴 뒤 승인을 기다리는 문단의 고침은 바로 쓰입니다.
- 설치 파일로 깐 앱이 처음 켤 때 만드는 라이브러리는 git 저장소로 시작합니다(틀의 파일을 담은 첫 커밋). 이 컴퓨터에 git이 없으면 git 없이 만듭니다. 이미 있는 폴더는 앱이 git 저장소로 바꾸지 않습니다.
- git 저장소가 아닌 라이브러리는 설정 › 라이브러리 관리의 Git 줄에 「에이전트가 있던 문단을 고치면 제안으로 옵니다」를 보입니다. 사용자는 그 줄의 「git 저장소로 시작」으로 직접 git 저장소로 바꿉니다. 첫 커밋은 PDF와 1MB가 넘는 파일을 뺍니다.
- 제안은 이 컴퓨터의 앱 설정 폴더에만 있어 다른 컴퓨터에는 보이지 않습니다.
### 목적
- 에이전트가 사용자가 쓴 정의를 바로 고치면, 사용자의 글이 사용자의 판단 없이 바뀝니다.
### 의도
- 사용자의 문단은 사용자가 승인해야 바뀝니다. 에이전트가 쓴 문단은 지금처럼 바로 고치고 수정 검토로 봅니다.
### 종결 조건
- 사용자는 개념노트의 제안을 실제 연구에 쓴다.
- 사용자는 제안 하나를 승인해 그 문단이 사용자의 커밋으로 파일에 들어간 것을 본다.
- 사용자는 의견을 보내 같은 에이전트의 새 제안을 받는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 에이전트의 고침을 모두 바로 쓰고 수정 검토로만 보는 편이 낫다고 판단할 때.
### 지킬 것
- 사용자 문단의 고침은 승인 전에는 파일에 들어가지 않습니다.
- 누가 쓴 문단인지 알 수 없으면 사용자의 문단으로 봅니다.
- 이미 있는 폴더는 앱이 git 저장소로 바꾸지 않습니다. 사용자가 누를 때만 바꿉니다.
### 결정
- **개념노트의 새 글은 확인하지 않은 노트에서도 성질마다 제안 하나로 두고, 하나씩 펼쳐 읽고 승인한다.** (2026-12-28)
  - 까닭: 한 번에 나오는 글이 많아 읽으면서 물을 수 없었다. 성질 넷이 문단마다 나뉘어 제안 11개로 보이기도 했다. 같은 날의 「본문이 빈 개념노트에는 바로 넣는다」를 바꿈. 연구노트는 그대로 둔다.
  - 다시 볼 때: 성질을 하나씩 승인하는 일이 번거롭다고 사용자가 느낄 때.
  - 출처: 피드백 2026-12-28 15:38, 사용자가 승인한 시안
- **개념노트에서도 사용자가 쓴 문단을 에이전트가 고치면 본문은 그대로 두고 제안으로 남긴다.** (2026-12-01)
  - 출처: 「개념노트 초안 검토」, #888
- **누가 쓴 문단인지 모르면 에이전트의 고침을 제안으로 남기고, 처음 만드는 라이브러리는 git 저장소로 시작한다.** (2026-12-01)
  - 출처: #904
- **에이전트가 방금 쓴 자기 문단은 커밋 전에도 바로 고친다.** (2026-12-01)
  - 출처: #908
- **「수정 검토」 패널이 열려 있는 동안 본문에 이전 글과 바뀐 글을 제자리에 함께 보인다.** (2026-12-27)
  - 까닭: 하이라이트와 태그만으로는 무엇이 바뀌는지 본문에서 알 수 없었다. 2026-12-01에는 문단 밑의 카드가 본문을 길게 해 하이라이트와 태그만 두었다(#920).
  - 다시 볼 때: 제안이 많은 노트에서 본문을 읽기 어렵다고 사용자가 느낄 때.
  - 출처: 피드백 2026-12-27 17:23, 사용자가 고른 시안
- **git이 아닌 라이브러리는 사용자가 누를 때만 git 저장소로 시작한다.** (2026-12-01)
  - 출처: #919
- **제안을 「수정 검토」 패널에서 승인 · 거절하고(받기 · 버리기에서 이름을 바꿈), 의견을 보내면 에이전트가 다시 제안한다.** (2026-12-01)
  - 출처: #925
- **제안에 보낸 의견은 그 제안을 만든 에이전트 대화로 간다.** (2026-12-01)
  - 출처: #928
- **대화로 보낸 의견을 기록에도 메모 종류로 남긴다.** (2026-12-08)
  - 출처: #928, 사용자 결정
- **그 대화가 30분 안에 의견을 맡지 않으면 의견을 거두어 이 컴퓨터의 한 번짜리 실행이 맡는다. 거두지 못하면 한 번짜리 실행을 시작하지 않는다.** (2026-12-09)
  - 출처: #928, 사용자 결정

<!-- en -->
- New text an agent writes in a concept note does not go in at once, not even in an unreviewed or empty note; it stays as suggestions (12/28). One property (its name, statement, equations and proof) is one suggestion, and so is each definition and example. The text is divided at headings, property numbers and bold names. A draft from "Delegate a draft to an agent" and the empty template of `concept_new` still go in at once.
- When two or more suggestions wait, the "Edit review" panel opens only the one the user is looking at. The others are one line with the number and name, and the body has only their tags. Pressing a folded line or a tag opens it. After one is approved or rejected, the next one opens. A group with folded suggestions has no "Approve all".
- Whatever the user approves first, the text stands in the order the agent wrote it. The empty slots of the template (a number without text, an empty proof) go away when text goes in there. If the paragraph it attaches to changed meanwhile, it goes to the end of that section.
- When the same conversation sends a property with the same name again, it replaces the earlier suggestion. With different names all of them stay, also when sent separately.
- The user's paragraph is a paragraph that, in the library's git history, the user changed last. Text that is not committed yet is also the user's.
- When an agent tries to change the user's paragraph, the file stays as it is. When the "Edit review" pane of the right rail is open, the reading view shows removed and added text in place, followed by a "Suggestion n" tag. A double-click on changed text, or "Edit", lets the user edit that paragraph right in the body. The marks are hidden when the pane is closed and while the user edits the whole note.
- Small mistakes are fixed at once and stay in the version history. In a reviewed or locked note every change stays as a suggestion (12/26, spec 136). This works as for note suggestions.
- The pane shows this note's suggestions as one list with the same numbers as the body. Click changed text or a tag in the body to go to that suggestion in the pane, and click a suggestion in the pane to go to its place in the body. It is the same part that research notes use.
- Only a paragraph that the user approves with "Approve" goes into the file (the user's commit, with the agent as co-author). "Reject" leaves the file as it is. If the user changed the paragraph in the meantime, it is not approved and the suggestion stays.
- "Comment" on a suggestion card in a conversation sends what the user writes to the agent conversation that made the suggestion, and also keeps it as a memo in this concept note's records (it waits for no answer). That agent replaces the suggestion with a new one for the same paragraph. If it cannot, the reason stays on the card and the suggestion stays.
- When there is no such conversation (for example, a suggestion from an agent outside the app), the comment is kept as a question record that quotes the paragraph in this note's records, and an agent on this computer revises it once.
- When that conversation does not take the comment within 30 minutes, the app withdraws the comment from that conversation and sends it the same way. If it cannot withdraw it, it does not send it and waits. This works as for note suggestions.
- Edits to a paragraph that an agent wrote are written at once and go to edit review. When the file has uncommitted edits, git history counts every uncommitted line as the user's. But a paragraph that an agent wrote, that still waits for approval in edit review, and that the user did not touch since, is known as the agent's and is edited at once.
- If the library is not a git repository, or its git history cannot be read, the app counts every existing paragraph as the user's and makes edits to it into suggestions. Even then, edits to a paragraph that an agent wrote and that waits for approval are written at once.
- The library that an installed app makes on first launch starts as a git repository (a first commit with the template files). On a computer without git, it is made without git. The app never turns an existing folder into a git repository.
- For a library that is not a git repository, the Git row in Settings › Library says "Agent edits to existing paragraphs come as suggestions". "Start Git repository" in that row lets the user make it a git repository themselves. The first commit leaves out PDFs and files over 1 MB.
- Suggestions are only in this computer's app settings folder, so other computers do not show them.
### Purpose
- When an agent changes a definition that the user wrote at once, the user's text changes without the user's judgment.
### Intent
- The user's paragraph changes only when the user approves it. A paragraph that an agent wrote is still edited at once and is seen in edit review.
### Done when
- The user actually uses concept note suggestions in the user's research.
- The user approves a suggestion and sees that the paragraph went into the file as the user's commit.
- The user sends a comment and gets a new suggestion from the same agent.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides that it is better to write all agent edits at once and see them only in edit review.
### Keep
- An edit to the user's paragraph does not go into the file before the user approves it.
- When the app cannot tell who wrote a paragraph, the paragraph counts as the user's.
- The app never turns an existing folder into a git repository. It does so only when the user clicks.
### Decisions
- **New text in a concept note stays as one suggestion per property, also in an unreviewed note, and the user opens, reads and approves them one at a time.** (2026-12-28)
  - Why: too much text came at once to read and ask about. Four properties could show as 11 suggestions, one per paragraph. This changes the decision of the same day that text goes directly into an empty concept note. Research notes stay as they are.
  - Revisit when: the user finds approving properties one by one a burden.
  - Source: feedback 2026-12-28 15:38, the mockup the user approved
- **In concept notes too, when an agent changes a paragraph the user wrote, the body stays and a suggestion is kept.** (2026-12-01)
  - Source: "Concept note draft review", #888
- **When the writer of a paragraph is unknown, agent edits stay as suggestions, and a new library starts as a git repository.** (2026-12-01)
  - Source: #904
- **An agent edits its own paragraph at once, even before a commit.** (2026-12-01)
  - Source: #908
- **While the "Edit review" pane is open, the body shows the old and the changed text together in place.** (2026-12-27)
  - Why: with only a highlight and a tag, the body did not tell what changes. On 2026-12-01 only those were kept because a card under the paragraph made the note longer (#920).
  - Revisit when: the user finds the body hard to read in a note with many suggestions.
  - Source: feedback 2026-12-27 17:23, the mockup the user chose
- **A library that is not a git repository starts as one only when the user clicks.** (2026-12-01)
  - Source: #919
- **The user approves or rejects suggestions in the "Edit review" pane (renamed from Take and Discard), and a comment makes the agent suggest again.** (2026-12-01)
  - Source: #925
- **A comment on a suggestion goes to the agent conversation that made the suggestion.** (2026-12-01)
  - Source: #928
- **A comment sent to the conversation is also kept as a memo in the records.** (2026-12-08)
  - Source: #928, the user's decision
- **If that conversation does not take the comment within 30 minutes, the app withdraws it and a one-time run on this computer takes it. If the app cannot withdraw it, it does not start the one-time run.** (2026-12-09)
  - Source: #928, the user's decision
