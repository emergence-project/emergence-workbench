---
id: note-edit-review
card: feature
tier: core
status: done
definition: layout/project
component: 노트
title: { ko: 노트의 수정 검토, en: Edit review in a note }
goal:
  ko: 사용자는 에이전트가 노트에 낸 변경을 노트 안에서 하나씩 고치고 승인하며, 사용자의 문단은 승인하기 전에 파일에 쓰이지 않는다.
  en: The user edits and approves, one by one inside the note, the changes an agent made to it, and the user's paragraphs are not written to the file before they approve.
summary:
  ko: 오른쪽 사이드바의 수정 검토 패널은 이 노트에서 사용자를 기다리는 제안과 에이전트의 변경을 보입니다. 에이전트가 사용자의 문단을 고치면 제안으로 남고, 에이전트의 변경은 그 에이전트 이름으로 커밋합니다.
  en: The Edit review panel of the right sidebar shows the suggestions and agent changes in this note that wait for the user. An agent's edit to the user's paragraph stays a suggestion, and agent changes are committed under that agent's name.
code:
  - apps/web/src/ReviewPane.tsx
  - apps/web/src/NoteSuggestions.tsx
  - apps/web/src/claimLinks.ts
  - apps/web/src/ClaimSources.tsx
  - apps/server/src/agentCommit.ts
  - apps/server/src/exactCommit.ts
  - apps/server/src/writeLog.ts
  - apps/server/src/routes/agentFileCommits.ts
---
<!-- ko -->
- 수정 검토 패널은 이 노트에서 사용자를 기다리는 제안과 에이전트의 변경을 보입니다. 둘 다 한 목록의 「제안 n」이고, 이미 노트에 쓴 것에는 「노트에 반영됨」 태그가 붙습니다. 레일의 수정 검토 버튼이 제안의 수를 주황으로 보입니다.
- 이 패널이 열려 있으면 본문에 뺀 글과 넣은 글이 제자리에 보이고, 같은 번호의 태그로 패널과 이어집니다. 자세한 것은 [내 문단에 대한 제안](#/about/common/suggestions)에 있습니다.
- 대화의 한 차례에 낸 제안이 둘 이상이면 한 묶음입니다. 사용자는 펼친 묶음을 한 번에 승인하거나 거절하고, 제안마다 직접 고치고 승인하거나 거절합니다.
- 에이전트가 사용자의 문단을 고치면 앱은 파일에 쓰지 않고, 그 수정을 제안으로 남깁니다. 사용자가 「승인」을 누르면 앱이 파일에 씁니다. 누가 썼는지 모르는 문단도 사용자의 문단으로 봅니다. 자세한 것은 [수정 검토](#/about/f-common/edits)에 있습니다.
- 앱은 에이전트의 변경을 그 에이전트의 이름(Claude, Codex, Gemini)으로 git에 커밋하고 GitHub에 올립니다(11/10). 그래서 git 기록은 누가 쓴 줄인지 보입니다. 사용자가 커밋하지 않은 변경이 노트에 있거나 기본 브랜치가 아니면 앱은 그때 커밋하지 않습니다. 커밋에는 에이전트가 쓴 글만 들어갑니다. 커밋을 기다리는 사이 사용자가 같은 파일에 쓴 글은 커밋하지 않은 변경으로 남습니다.
- 에이전트가 앱으로 새로 만든 파일도 같은 길로 커밋해 올립니다(12/16): 새 노트, 작업물, 맡긴 일과 그 보고, 새 주제, 노트의 주제 바꾸기. 앱은 그 요청이 직접 쓴 파일만 커밋합니다. 요청 전부터 커밋하지 않은 파일과, 요청이 도는 사이 다른 사람이나 프로그램이 바꾼 파일은 그대로 둡니다. GitHub 원격이 없는 저장소는 커밋하지 않습니다.
- 노트의 글 뒤에 있는 출처 링크 「작업 제목 · C-05」는 그 글이 어느 주장에서 왔는지 보입니다. 누르면 그 작업의 그 주장으로 갑니다. 주장이 승인한 때와 달라졌으면 링크 옆에 주의 태그(재확인 필요 · 이전 버전의 주장 · 폐기된 주장 · 다른 주장으로 바뀜 · 출처 확인 불가 · 근거를 비교하지 못함)가 붙습니다. 태그는 노트 글과 내 차례 수를 바꾸지 않습니다.
- 왼쪽 사이드바의 「수정 검토」 화면은 묶음 머리에 고친 대화를 보입니다. 묶음을 나누기 전의 변경이 남은 노트는, 그 노트를 고친 대화가 기록의 질문이나 지시에서 왔는지 사용자가 연 대화에서 왔는지 한 줄씩 보입니다.
### 목적
- 에이전트가 노트를 고칠 때, 사용자의 글이 사용자 모르게 바뀌지 않아야 합니다.
### 의도
- 에이전트의 변경은 노트 안에서 사용자가 승인해야 쌓이고, git 기록에는 누가 쓴 줄인지 남습니다.
### 종결 조건
- 사용자는 노트의 수정 검토를 실제 연구에 쓴다.
- 사용자는 에이전트가 고친 자기 문단을 승인하기 전에는 파일에서 바뀌지 않은 것을 본다.
- 사용자는 git 기록에서 에이전트가 쓴 줄을 그 에이전트 이름으로 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 지킬 것
- 에이전트가 사용자의 문단을 고치면 승인 전에는 파일에 쓰지 않습니다. 누가 썼는지 모르는 문단도 사용자의 문단으로 봅니다.
- 사용자가 커밋하지 않은 변경이 있거나 기본 브랜치가 아니면 에이전트 이름으로 커밋하지 않습니다.
- 에이전트 요청이 쓰지 않은 파일과, 그 요청 전부터 커밋하지 않은 파일은 그 요청의 커밋에 섞지 않습니다.
### 결정
- **「노트에 적용」을 없애고, 에이전트의 변경은 수정 검토에서 승인한다.** (2026-10-28)
  - 출처: #308
- **에이전트가 앱으로 고친 노트는 에이전트 이름으로 커밋해 올린다.** (2026-11-10)
  - 출처: #419
- **에이전트가 앱으로 새로 만든 노트 · 작업물 · 맡긴 일 · 주제 파일도 바로 커밋해 올린다.** (2026-12-16) 「확정한 것만 정본에」가 지어지면 고치기와 함께 바뀐다.
- **수정 검토 패널을 오른쪽 사이드바에 두고, 제안을 그 패널에서 승인 · 거절한다.** (2026-12-01)
  - 출처: #925

<!-- en -->
- The Edit review panel shows the suggestions and the agent changes in this note that wait for the user. Both are "Suggestion n" in one list, and those already written into the note have an "In the note" tag. The Edit review button on the rail shows the number of suggestions in orange.
- While this panel is open, the body shows removed and added text in place, linked to the panel by tags with the same numbers. [Suggestions on your paragraphs](#/about/common/suggestions) gives the details.
- Two or more suggestions made in one turn of a conversation are one group. The user approves or rejects an unfolded group at once, or edits, approves or rejects each suggestion.
- When an agent edits the user's paragraph, the app does not write the file; it keeps the edit as a suggestion. When the user clicks "Approve", the app writes the file. A paragraph with an unknown author also counts as the user's. [Edit review](#/about/f-common/edits) gives the details.
- The app commits the changes of an agent to git under the name of that agent (Claude, Codex, Gemini) and pushes them to GitHub (11/10). So the git history shows who wrote each line. If the note has changes that the user has not committed, or if the branch is not the default branch, the app does not commit at that time. The commit holds only the text that the agent wrote. Text that the user writes to the same file while the commit waits stays an uncommitted change.
- Files an agent newly makes through the app are committed and pushed the same way (12/16): new notes, outputs, delegated tasks and their reports, new topics, and changes to a note's topics. The app commits only the files that the request itself wrote. It leaves files that were already uncommitted before the request, and files that another person or program changed while the request ran. Repositories with no GitHub remote are not committed.
- A source link "task title · C-05" after a text in the note shows which claim the text came from. Clicking it goes to that claim in that task. When the claim is no longer as it was approved, a caution tag appears next to the link (needs a recheck, earlier version of the claim, dropped claim, replaced by another claim, source not found, evidence not compared). The tag changes neither the note's text nor the number of the user's turns.
- The "Edit review" screen in the left sidebar shows the conversation that made the changes in the header of each group. For a note that still has changes from before the groups, it shows one line for each conversation that edited the note: whether it came from a question or instruction in the records, or from a conversation that the user opened.
### Purpose
- When an agent edits a note, the user's text must not change without the user's knowing.
### Intent
- An agent's changes build up only when the user approves them inside the note, and the git history keeps who wrote each line.
### Done when
- The user actually uses edit review in notes in the user's research.
- The user sees that the user's paragraph edited by an agent does not change in the file before the user approves.
- The user sees in the git history the lines an agent wrote, under that agent's name.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- Nothing is set yet (no record found when this was converted on 12/7).
### Keep
- When an agent edits the user's paragraph, do not write the file before the user approves. A paragraph with an unknown author also counts as the user's.
- Do not commit under an agent's name when the user has uncommitted changes or the branch is not the default branch.
- Do not mix files that an agent's request did not write, or files that were already uncommitted before the request, into that request's commit.
### Decisions
- **Remove "Apply to note"; approve agent changes in the edit review.** (2026-10-28)
  - Source: #308
- **A note an agent edited through the app is committed and pushed under the agent's name.** (2026-11-10)
  - Source: #419
- **Notes, outputs, delegated-task and topic files an agent newly makes through the app are also committed and pushed right away.** (2026-12-16) This changes together with edits once "only confirmed work goes into the canon" is built.
- **Put the Edit review panel in the right sidebar, and approve or reject suggestions there.** (2026-12-01)
  - Source: #925
