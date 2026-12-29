---
id: note-history
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 노트 버전 기록, en: Note version history }
goal:
  ko: 사용자는 Markdown 노트를 고친 커밋마다 누가 무엇을 바꿨는지 본문 위에 겹쳐 본다.
  en: For each commit that edited a Markdown note, the user sees over the body who changed what.
summary:
  ko: 버전 기록은 Markdown 노트를 고친 커밋을 이력 카드로 보이고, 고른 커밋(또는 두 커밋 사이)의 변경을 본문에 겹쳐 보입니다. 에이전트만 고친 글과 사용자가 고친 글을 색으로 가릅니다.
  en: The version history lists the commits that edited a Markdown note as history cards, and paints the changes of a selected commit (or between two commits) over the body. Text only an agent edited and text the user edited have different colors.
code:
  - apps/server/src/routes/noteRestore.ts
  - apps/web/src/NoteHistory.tsx
  - apps/web/src/historyPaint.ts
  - apps/server/src/fileHistory.ts
  - apps/server/src/agentSmallFix.ts
  - apps/web/src/api/history.ts
---
<!-- ko -->
- 버전 기록은 Markdown 노트를 고친 커밋을 보입니다. 사용자는 정보 패널의 「고친 때」를 눌러 버전 기록을 열고, 머리줄의 ×로 정보로 돌아갑니다(12/28). 개념노트와 문헌노트도 같습니다.
- 정보 패널은 커밋마다 이력 카드 하나를 최근 커밋부터 보입니다. 카드는 커밋 제목, 바뀐 절, 늘고 준 줄 수, 수정한 사람, 시각, 커밋 번호를 보입니다. 이력 카드는 소개 이력과 같은 카드입니다(12/1).
- 사용자가 커밋 하나를 고르면 앱이 그 커밋의 변경을 본문에 겹쳐 보입니다. 더한 글은 밑줄 바탕입니다. 에이전트만 고친 글은 옅은 파랑이고, 사용자가 고친 글과 함께 고친 글은 회색입니다. 지운 글은 줄을 그어 보입니다. 본문은 처음 바뀐 곳으로 내려갑니다(12/26).
- Shift를 누르고 커밋을 하나 더 고르면 두 커밋 사이의 변경을 모두 보입니다.
- 블록(정리 · 정의)의 ⋯ 메뉴에서 「버전 기록」을 고르면 그 블록을 고친 커밋만 보입니다. 카드는 그 블록에서 바뀐 글과 줄 수를 보입니다. 커밋을 고르면 본문이 그 블록으로 내려갑니다. 「노트 전체 보기」를 누르면 노트의 모든 커밋을 보입니다.
- 에이전트가 오타 · 띄어쓰기 · 깨진 링크 같은 작은 실수를 바로 고친 커밋(12/26, 명세 136)은 카드에 이유와 「되돌리기」를 보입니다. 되돌리면 그 문단만 고치기 전 글이 되고, 그 뒤에 바뀐 문단은 되돌리지 않고 알립니다. 지금 글에서 그 문단이 이미 고치기 전 글이면 「되돌림」을 보입니다. 올리지 않은 고침이 섞여 되돌리기를 커밋하지 못한 노트도 같습니다. 되돌리기는 사용자만 합니다.
- 작업 노트의 제목 아래 줄은 나온 작업과 고친 횟수를 보이고, 거기의 「버전 기록」도 이 기록을 엽니다(12/29, 명세 156).
- 작업 노트에서는 커밋을 고르고 「되돌리기」를 누르면 노트 전체가 그 커밋 때의 글로 돌아갑니다(12/29, 명세 156). 되돌린 것도 커밋으로 남으므로 다시 되돌릴 수 있습니다. 되돌리기는 사용자만 합니다. 올리지 않은 고침이 있으면 되돌리지 않고 알립니다. 잠긴 노트와 휴대폰에는 이 버튼이 없습니다.
- 앱은 이력을 git 기록에서만 읽습니다. 그래서 앱을 거치지 않고 파일을 고친 에이전트는 「나」로 보일 수 있습니다.
### 목적
- 에이전트와 함께 쓰는 노트에서 어느 글을 누가 언제 바꿨는지 알고 싶습니다.
### 의도
- 따로 기록을 두지 않고 git 기록을 읽어, 바뀐 글을 본문 위에서 봅니다.
### 종결 조건
- 사용자는 노트 버전 기록을 실제 연구에 쓴다.
- 사용자는 에이전트만 고친 글을 본문 위에서 가려 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 이력은 git 기록에서만 읽습니다. 따로 이력 파일을 쓰지 않습니다.
### 결정
- **노트 이력을 시계로 열고, 커밋을 고르면 바뀐 곳을 본문에 겹친다.** (2026-11-16)
  - 출처: #442
- **버전 기록은 「고친 때」를 눌러 열고, 시계 단추와 ⋯은 두지 않는다.** (2026-12-28)
  - 까닭: 날짜를 보고 「무엇이 바뀌었나」를 묻게 되므로 그 날짜가 여는 자리다. 노트의 이력은 버전 기록 하나면 된다.
  - 다시 볼 때: 「고친 때」가 눌리는 것인 줄 모를 때.
  - 출처: 피드백 2026-12-28 11:19, 사용자 대화
  - 바꾼 것: 2026-11-16 결정의 여는 방법(시계). 커밋을 고르면 본문에 겹치는 것은 그대로입니다.
- **노트 이력은 소개 이력과 같은 이력 카드를 쓴다.** (2026-12-01)
  - 출처: #913
- **작은 실수는 에이전트가 바로 고치고 버전 기록에 이유를 남긴다. 확인한 노트와 잠긴 노트는 늘 제안만 한다.** (2026-12-25)
  - 까닭: 오타와 분명한 실수까지 하나씩 승인하면 검토할 것이 쌓인다. 작은 실수인지는 에이전트가 고르고, 앱은 한 문단 안의 고침인지, 바뀐 글자가 30자까지인지(12/26 사용자 결정. 한 번에 보낸 고침을 문단마다 합쳐서 잰다, 12/27 사용자 결정)와 확인 · 잠금만 본다.
  - 다시 볼 때: 작은 고침이라며 뜻이 바뀐 것을 버전 기록에서 거듭 되돌릴 때.
  - 출처: 12/25 사용자 「추천대로 승인」 (명세 136 Q1)

<!-- en -->
- The version history shows the commits that edited a Markdown note. Click "Last changed" in the Info panel to open it, and × in the header to go back to Info (12/28). Concept notes and literature notes work the same way.
- The Info panel shows one history card for each commit, newest first. A card shows the commit title, the changed sections, the numbers of added and removed lines, the person who edited, the time and the commit number. History cards are the same cards as the About history (12/1).
- When the user selects one commit, the app paints the changes of that commit over the body. Added text has an underlined background. Text that only an agent edited is light blue, and text that the user edited, alone or with an agent, is grey. Deleted text shows with a line through it. The body scrolls to the first change (12/26).
- When the user holds Shift and selects one more commit, the app shows all changes between the two commits.
- "Version history" in the ⋯ menu of a block (theorem or definition) shows only the commits that changed that block. The cards show the changed text and line counts of the block. When the user selects a commit, the body scrolls to the block. "Show whole note" shows all commits of the note.
- A commit in which an agent fixed a small mistake at once, such as a typo, spacing or a broken link (12/26, spec 136), shows the reason and "Revert" on its card. Revert puts only that paragraph back to the text before the fix; a paragraph that changed after the fix is not reverted, and the card says so. When the paragraph in the current text is already back to the text before the fix, the card shows "Reverted", also in a note where the revert was not committed because of other unpushed edits. Only the user reverts.
- In a task note, the line under the title shows the task it came from and the number of edits, and its "Version history" opens this history too (12/29, spec 156).
- In a task note, select a commit and press "Restore" to put the whole note back to the text of that commit (12/29, spec 156). The restore is a commit too, so it can be undone the same way. Only the user restores. When the note has changes that are not published, the app does not restore and says so. A locked note and a phone do not have this button.
- The app reads the history only from git. So an agent that edited the file outside the app can show as "Me".
### Purpose
- In notes the user writes with agents, the user wants to know who changed which text and when.
### Intent
- Read the git history instead of keeping a separate record, and see the changed text over the body.
### Done when
- The user actually uses the note version history in the user's research.
- The user picks out, over the body, the text that only an agent edited.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- The history is read only from git. Do not write a separate history file.
### Decisions
- **Open the note history with the clock, and paint the changes of a selected commit over the body.** (2026-11-16)
  - Source: #442
- **"Last changed" opens the version history; there is no clock button and no ⋯.** (2026-12-28)
  - Why: the date is where the user asks what changed, so the date opens it. The version history is the only history a note needs.
  - Revisit when: users do not notice that "Last changed" can be clicked.
  - Source: feedback 2026-12-28 11:19, conversation with the user
  - Replaces: the way the 2026-11-16 decision opened it (the clock). Painting a selected commit over the body stays.
- **The note history uses the same history cards as the About history.** (2026-12-01)
  - Source: #913
- **An agent fixes a small mistake at once and leaves the reason in the version history. A reviewed or locked note only gets suggestions.** (2026-12-25)
  - Why: approving typos and clear mistakes one by one piles up reviews. The agent decides what is small; the app checks only that the fix stays inside one paragraph and changes at most 30 characters (user decision, 12/26; counted per paragraph over all the fixes sent together, user decision, 12/27), and that the note is not reviewed or locked.
  - Revisit when: the user keeps reverting "small" fixes that changed the meaning.
  - Source: the user, 12/25, "approved as recommended" (spec 136 Q1)
