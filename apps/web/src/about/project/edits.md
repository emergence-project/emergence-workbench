---
id: edits
title: { ko: 수정 검토, en: Edit review }
summary:
  ko: 에이전트가 노트를 고친 곳을 문단마다 전 · 후로 보고 받아들이거나 되돌립니다. 내가 쓴 문단은 바로 바뀌지 않고 제안으로 남습니다.
  en: Review each paragraph an agent changed in a note, before and after, and accept or revert it. Paragraphs you wrote are not changed directly; they stay as suggestions.
code:
  - apps/web/src/AgentEditsPage.tsx
  - apps/web/src/NoteSuggestions.tsx
  - apps/server/src/agentEdits*.ts
  - apps/server/src/agentSuggest.ts
  - apps/server/src/routes/agentEdits.ts
  - packages/core/src/contract/agentEdits.ts
mcp: [edit_note, edit_concept, list_edit_reviews]
prs: [103, 137, 158, 181, 210, 215, 351, 445]
---
<!-- ko -->
- 왼쪽 사이드바 "수정 검토". 에이전트가 이 프로젝트의 노트를 고친 것을 노트마다 모아, 위 표에서 검토할 노트를 한 줄씩(노트 · 주제 · 에이전트 · 고친 때 · 변경사항) 보고, 줄을 누르면 아래 "이 노트에서 변경사항" 표에 그 노트의 변경사항(문단)마다 전 · 후가 펼쳐집니다. 노트 이름을 누르면 그 노트를 열고(11/30: 이름 옆 열기 아이콘을 뺌. 상자 밖 화살표는 앱 밖으로 나갈 때만 씁니다), 줄의 다른 곳을 누르면 아래 표가 그 노트로 바뀝니다. 변경사항의 화살표 아이콘은 노트를 열어 그 문단으로 갑니다. 바뀐 낱말에는 칠이 되고, 앞뒤 문단을 펼쳐 볼 수 있습니다. 개념노트의 고침은 라이브러리 쪽 수정 검토(지식 첫 화면 점검의 「수정 검토」 줄)에 있습니다.

- 변경사항마다 **승인**(받아들임, 파일은 그대로) · **묻기**(왜 바꿨는지 묻거나 다시 고쳐 달라고 함, 에이전트의 답이 그 자리에 붙음) · ⋯의 **수정** · **되돌리기**(이 부분만 수정 전 글로)를 합니다. 에이전트가 적은 고친 이유 한 줄은 그 변경사항 아래에 전 · 후 · 검토를 가로지르는 옅은 줄로 보입니다(10/31). 표 머리 바로 밑 첫 줄의 **에이전트가 적은 고친 까닭**은 이번 고침 묶음 전체를 왜 했는지입니다(변경사항의 이유와 같은 말은 빼고 보임).

- **내 문단에 대한 제안**: 에이전트가 앱(MCP · 수정 요청)을 거쳐 노트를 고칠 때, 내가 쓴 문단(git 기록에서 마지막으로 고친 이가 나인 문단, 아직 올리지 않은 글 포함)은 바로 바꾸지 않고 제안으로 남깁니다. 에이전트가 쓴 문단은 지금처럼 바로 고치고 이 표에 오릅니다. 제안은 노트 본문에서 그 문단 밑에 카드(에이전트 · 이유 · 바꿀 글과 바뀐 글)로, 이 화면 위 「내 문단에 대한 제안」에 모여 보입니다. 그 고침을 한 대화의 기록에서도 「고친 곳 검토 ›」를 펼치면 같은 카드가 보입니다(11/23). **받기**를 누르면 그때 파일에 들어가고(나의 커밋, 에이전트는 공동 작성자), **버리기**를 누르면 파일은 그대로입니다. **누가 쓴 문단인지 모를 때**(12/1): git 저장소가 아닌 폴더이거나 git 기록을 읽지 못하면 누가 쓴 문단인지 알 수 없으므로, 있던 문단은 모두 내 문단으로 보고 제안으로 남깁니다(그 전에는 모두 바로 고쳤습니다). 에이전트가 새로 넣는 문단은 바로 쓰이고, 에이전트가 쓴 뒤 아래 표에서 아직 승인을 기다리는 문단은 에이전트가 다시 고쳐도 바로 쓰입니다. 승인하거나 내가 다시 고친 문단은 내 문단이 됩니다. 예제 모드만 예전처럼 바로 고칩니다(예제 글은 내가 쓴 글이 아니어서). 개념노트도 같습니다(12/1 「개념노트 초안 검토」): 내가 쓴 개념노트 문단을 에이전트가 고치면(MCP `edit_concept`) 본문은 그대로이고, 개념노트 본문의 그 문단 밑과 지식의 수정 검토 위 「내 문단에 대한 제안」에 같은 카드가 보입니다. 지식 첫 화면 점검의 「수정 검토」 수와 레일 · 알림 종의 지식 수는 이 제안도 셉니다. 같은 문단에 다시 온 제안은 앞의 것을 갈음합니다. 카드는 바뀐 낱말만 겹쳐 칠하되, 새로 쓴 제안(바꿀 글과 새 글에 같은 낱말이 절반도 안 됨. 대충 적은 문단을 문장으로 다듬은 것)은 바꿀 글 전체를 줄 그어 위에, 새 글을 그 아래에 따로 보입니다(12/1, 노트의 카드도 같음. 그 전에는 첫 낱말부터 바뀐 제안에서 칠하기가 실패해 새 글만 보였습니다).

- 사용자가 확인한 노트는 에이전트가 쓰지 않고 "확인된 노트 수정 요청"으로 남깁니다. 그 대화에서 허락하면 에이전트가 다시 씁니다.

<!-- en -->
- "Edit review" in the left sidebar. The upper table lists the notes to review, one row each (note · topic · agent · edited · changes); click a row and the lower table, "Changes in this note", shows that note's changed places (paragraphs) with before and after. Clicking a note's name opens the note (11/30: the open icon next to the name is gone; the arrow-out-of-a-box is only for leaving the app), and clicking elsewhere in the row switches the lower table to that note. The arrow icon on a change opens the note at that paragraph. Changed words are painted, and you can expand the paragraphs around a change. Edits to concept notes are in the library's edit review (the "Edits to review" row under Check on the Knowledge home).

- For each change: **Approve** (accept; the file stays as is) · **Ask** (ask why, or ask for another edit; the agent's answer appears in place) · under ⋯, **Edit** · **Revert** (this part only, back to the text before). The one-line reason the agent gave sits under the change as a faint row across before · after · review (10/31). **Why the agent made these edits**, the first row under the table header, says why the whole batch was made (lines identical to a change's reason are left out).

- **Suggestions on your paragraphs**: when an agent edits a note through the app (MCP · edit request), paragraphs you wrote (the git history says you changed them last, including text not yet committed) are not changed directly but kept as suggestions. Paragraphs an agent wrote are still changed directly and listed in this table. A suggestion shows as a card under that paragraph in the note (agent · reason · old and new text) and is gathered in "Suggestions on your paragraphs" at the top of this screen. A record whose conversation made the edit also shows the card under "Review changes ›" (11/23). **Take** writes it into the file then (your commit, with the agent as co-author); **Discard** leaves the file as is. **When the app cannot tell who wrote a paragraph** (12/1): in a folder that is not a git repository, or when the git history cannot be read, every existing paragraph counts as yours and edits to it stay as suggestions (before, every edit was made directly). Paragraphs an agent adds are written at once, and a paragraph an agent wrote that still waits for approval in the table below can be edited again by an agent directly. Once you approve it or edit it yourself, it is yours. Only the sample mode still writes directly (the sample text is not yours). Concept notes work the same way (12/1, "Concept note draft review"): when an agent edits a concept-note paragraph you wrote (MCP `edit_concept`), the body stays as it is and the same card shows under that paragraph in the concept note and in "Suggestions on your paragraphs" at the top of the Knowledge edit review. The "Edits to review" count under Check on the Knowledge home, and the Knowledge count on the rail and in the notification bell, include these suggestions. A new suggestion for the same paragraph replaces the earlier one. A card paints only the changed words, but for a rewrite (fewer than half of the words in common between old and new text, as when a rough paragraph is turned into sentences) it shows the whole old text struck through on top and the new text below (12/1, note cards too; before, painting failed when the change started at the first word and only the new text showed).

- Agents do not write to notes you have confirmed; they leave an "edit request for a confirmed note" instead. If you allow it in that conversation, the agent writes again.
