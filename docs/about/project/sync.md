---
id: sync
card: feature
tier: core
status: done
definition: layout/project
component: 저장소
title: { ko: 저장소와 동기화, en: Repositories and sync }
goal:
  ko: 사용자는 모든 프로젝트의 저장소가 GitHub와 같은지 한 곳에서 보고, 원고를 잃지 않는 조건에서 버튼 하나로 맞춘다.
  en: The user sees in one place whether every project's repository matches GitHub, and matches it with one button without losing their writing.
summary:
  ko: 모든 프로젝트의 저장소가 GitHub와 같은지 한 표로 보고 동기화합니다. 받기는 빨리 감기만 하고, 양쪽에 새 커밋이 있으면 서로 다른 파일일 때만 합칩니다.
  en: Shows in one table whether each project's repository matches GitHub, and syncs it. Pulling only fast-forwards, and when both sides have new commits it merges only when they changed different files.
code:
  - apps/web/src/ReposPage.tsx
  - apps/web/src/ProjectInfoPage.tsx
  - apps/web/src/SyncSettings.tsx
  - apps/server/src/gitsync.ts
  - apps/server/src/pathOccupant.ts
  - apps/server/src/gitSyncState.ts
  - apps/server/src/syncTiming.ts
  - apps/server/src/routes/sync.ts
  - apps/server/src/repoLock.ts
  - apps/server/src/gitSyncTestkit.ts
---
<!-- ko -->
- 에이전트 왼쪽 사이드바의 「저장소」 줄(12/23)은 프로젝트 하나의 브랜치와 GitHub와 같은지를 보입니다(「main · 같음」, 다르면 주황 「↓받을 수 ↑올릴 수」). 프로젝트는 고른 대상이고, 대상이 전체면 지금 연 대화의 프로젝트입니다. 누르면 그 저장소가 가운데에 열립니다. 정해진 프로젝트가 없으면 줄은 GitHub와 다른 프로젝트의 수를 보이고 설정 › 동기화를 엽니다.
- 설정 › 동기화의 「프로젝트 저장소」는 모든 프로젝트의 저장소를 한 표로 보입니다. 프로젝트마다 브랜치, GitHub와 같은지(받을 수 · 올릴 수), 커밋 안 한 변경, 언제 확인했는지를 보입니다. 긴 브랜치 이름은 …로 줄이고, 마우스를 올리면 전체를 보입니다. GitHub와 다른 프로젝트가 있으면 알림 종에 그 수가 뜹니다. 옛 주소 `#/repos`도 여기로 엽니다. 동기화하기는 이 표와 에이전트 › 저장소의 줄에만 있습니다.
- 동기화하기는 그때 GitHub를 확인하고(git fetch), GitHub에 새 커밋이 있으면 받고, 이 컴퓨터에만 있는 커밋이 있으면 올립니다.
  - 받기는 빨리 감기만 합니다. 커밋 안 한 변경이 새 커밋과 같은 파일을 고쳤으면 받지 않습니다.
  - 다만 겹친 파일의 지금 글이 모두 받을 커밋 가운데 하나에 그대로 있으면 받고, 그 파일은 GitHub의 최신 글이 됩니다(1/2). 글이 GitHub 이력에 있어 잃지 않습니다. 하나라도 없으면 아무것도 바꾸지 않고, GitHub에 없는 글이 있는 파일만 알립니다. 지운 파일, 이름을 바꾼 파일, 일부만 스테이징한 파일은 전처럼 겹침으로 봅니다.
  - 양쪽에 새 커밋이 다 있으면 동기화하기 대신 「합치기」를 합니다(11/5). 두 쪽이 서로 다른 파일만 고쳤으면 이 컴퓨터의 커밋을 GitHub 커밋 뒤로 옮겨(rebase) 올립니다. 같은 파일을 고쳤어도 지금 내용이 같으면 합치기 커밋으로 이어 올립니다(12/26). 합친 뒤 올리지 못한 합치기 커밋이 있을 때도 다시 합치기 커밋으로 잇습니다. 같은 파일을 다르게 고쳤거나 커밋 안 한 변경이 받아서 바뀔 파일에 있으면 아무것도 바꾸지 않고 그 파일을 알립니다. 양쪽이 고친 파일을 한쪽이 나중에 지우거나 되돌린 것도 다르게 고친 것으로 봅니다.
  - 다만 GitHub에서 그 파일을 바꾼 것이 모두 이 컴퓨터의 앱이 올린 것이고 이 컴퓨터가 그 뒤에 고치거나 뺐으면, 이 컴퓨터의 글을 먼저 올리고 합칩니다(12/28). 그래서 뺀 글이 되살아나지 않습니다. 앱은 올린 커밋을 이 컴퓨터의 git 폴더(`rw-pushed`)에 적어 두고, 그 글을 가져온 커밋이 지금 브랜치의 이력에 있을 때만 이 컴퓨터가 올린 것으로 봅니다. 글이 같아도 기록이 없으면(12/28 전에 올린 것, 다른 컴퓨터나 다른 작업 폴더가 올린 것) 덮지 않고 알립니다. 합친 뒤 올리지 못한 합치기 커밋이 있으면 전처럼 알리기만 합니다.
  - 라이브러리의 「합치기」는 설정 › 라이브러리의 Git 줄에 있고 조건은 같습니다([라이브러리 설정](#/about/settings/library-admin), 12/26).
  - 합치기 전 상태는 `refs/workbench/before-merge`에 남아 터미널에서 되돌릴 수 있습니다.
  - 커밋 안 한 변경은 커밋하지 않고 그대로 둡니다. 합치는 동안에도 치우지 않아, 그 사이에 쓴 글도 남습니다. 합치기가 그런 글을 덮게 되면 아무것도 바꾸지 않고 까닭을 알립니다.
- 홈에는 받기 단추가 없고, 앱이 저절로 받지 못할 때만 「받지 못함」과 까닭이 보입니다(12/28). 앱은 빨리 감기로 받을 수 있으면 자동으로 받습니다. 간격은 처음 10분이고, 설정 › 동기화의 「연구 저장소 · 라이브러리 받기」에서 바꾸거나 수동으로 끕니다. 자동으로 받는 것은 진행 중인 프로젝트뿐이고, 멈춤 · 완료인 프로젝트는 버튼으로만 받습니다.
- 프로젝트의 저장소 쪽은 폴더 · 브랜치 · GitHub와 같은지 · 커밋 안 한 변경 수와, 원격 주소 · 마지막 커밋 · 새 파일 수를 보입니다. GitHub와 다르면 설정 › 동기화로 가는 길을 보입니다.
- 폴더가 main이 아닌 브랜치(에이전트의 claude/… 등)에 있으면 「main 브랜치로 돌리기」가 있습니다. 커밋 안 한 변경이 없고 그 브랜치의 커밋이 모두 GitHub에 있을 때만 돌리고, 아니면 까닭을 적습니다. git이 무시하는 파일(.gitignore)을 main의 파일이 덮게 되면 돌리지 않고 그 파일을 알립니다(12/29).
- 표의 「앱」 묶음에는 앱 저장소(12/23)와 개인 저장소(피드백 · 처리 기록 · 공통 규칙, 11/9) 줄이 있습니다. 앱 저장소 줄은 상태만 보이고, 받기는 설정 › 앱 기본정보의 업데이트가 합니다. 피드백 화면은 이 저장소에서 받은 처리 기록을 보이므로, 받지 못하면 그 줄에 「받지 못함」과 까닭이 뜨고, 동기화하기는 남은 피드백을 올리고 바로 받습니다. 개인 저장소 줄은 커밋 수 대신 GitHub와 글이 다른 파일 수를 「다른 파일 2」처럼 보이고, 없으면 「같음」입니다(2027-01-02). 앱은 GitHub 위에 커밋을 따로 만들어 올리므로, 이 컴퓨터의 커밋 수는 글이 다 올라간 뒤에도 남습니다. 설치 파일로 깐 앱(두 저장소 모두 없음)에는 이 묶음이 없습니다.
- `workbench/` 폴더가 이 컴퓨터에만 있고 git에 한 번도 커밋되지 않았으면, 현황판과 현황에 「workbench/ 폴더가 아직 GitHub에 없습니다」가 보입니다(10/30). 그대로 두면 다른 컴퓨터와 클라우드의 에이전트가 노트 · 흐름 · 기록을 보지 못합니다.
  - 「커밋하고 올리기」는 `workbench/` 안의 파일만 커밋해 GitHub에 올립니다. 저장소의 다른 파일은 건드리지 않고, 앱이 자동으로 쓰는 `STATUS.md`와 컴파일 폴더는 `workbench/.gitignore`로 뺍니다. 올라가면 안내는 사라집니다.
  - 프로젝트를 등록할 때 폴더를 새로 만들었으면 등록 직후 현황판에서 바로 이 안내를 봅니다.
  - GitHub 주소(원격)가 없는 저장소(「새로 만들기」로 시작한 프로젝트 등)는 이 컴퓨터에서만 쓰는 것으로 보고 안내하지 않습니다.
### 목적
- 맥의 폴더는 GitHub의 사본이라, 두 컴퓨터와 클라우드의 에이전트가 같은 노트 · 기록을 보려면 GitHub와 맞춰야 합니다.
### 의도
- 모든 프로젝트의 동기화를 한 곳에서 하고, 원고를 덮어쓸 수 있는 경우에는 앱이 멈추고 알립니다.
### 종결 조건
- 사용자는 저장소 표와 동기화하기를 실제 연구에 쓴다.
- 사용자는 다른 컴퓨터에서 올린 커밋을 동기화하기 한 번으로 받는다.
- 사용자는 양쪽에 새 커밋이 있을 때 「합치기」로 올리고, 같은 파일이 걸리면 그 파일 목록을 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 같은 파일이 걸린 합치기를 앱이 대신 풀어야 한다는 요청이 생기면, 원고를 잃지 않는다는 원칙과 함께 다시 정합니다.
### 지킬 것
- 받기는 빨리 감기만 합니다. 양쪽이 같은 파일을 다르게 고쳤으면 아무것도 바꾸지 않고 알립니다.
- 커밋 안 한 변경은 커밋하지 않습니다.
- 합치기 전 상태를 `refs/workbench/before-merge`에 남깁니다.
- 프로젝트의 동기화하기는 저장소 표의 줄(에이전트 › 저장소, 설정 › 동기화)에만 둡니다. 라이브러리의 「합치기」 · 「올리기」만 라이브러리 설정의 Git 줄과 라이브러리 대화의 입력란 위에 둡니다(12/28).
### 결정
- **저장소 쪽에서 버튼 하나로 동기화하고 main 브랜치로 돌린다.** (2026-10-28)
  - 출처: #282
- **`workbench/`가 GitHub에 없으면 알리고 「커밋하고 올리기」를 둔다.** (2026-10-30)
  - 출처: #317
- **저장소를 레일로 옮겨 모든 프로젝트의 저장소를 한 표에서 본다.** (2026-10-31)
  - 출처: #348
- **양쪽에 새 커밋이 있으면 「합치기」를 한다.** (2026-11-05)
  - 출처: #376
- **저장소 표에 개인 저장소 줄을 두고, 피드백을 받지 못하면 까닭을 보인다.** (2026-11-09)
  - 출처: #411
- **프로젝트의 저장소는 에이전트 사이드바의 「저장소」 줄에서 보고, 모든 프로젝트의 표와 앱 저장소는 설정 › 저장소로 모은다. 레일에서는 뺀다.** (2026-12-23)
  - 까닭: 저장소는 그 프로젝트의 에이전트와 함께 보는 것이고, 줄에는 대화를 보는 중에도 상태가 보인다. 머리줄은 좁아 단추를 더하지 않는다.
  - 다시 볼 때: 사용자가 모든 프로젝트의 표를 날마다 열어 설정까지 가는 길이 길다고 말할 때.
  - 출처: 사용자 결정 시안 A
- **커밋 안 한 글이 받을 커밋에 이미 있으면 「동기화하기」와 자동 받기가 최신 글로 받는다. 단추는 더하지 않는다.** (2027-01-02)
  - 까닭: 글이 GitHub 이력에 있어 잃지 않으므로 사용자가 고를 것이 없고, 폰에서도 터미널 없이 풀린다.
  - 다시 볼 때: 사용자가 일부러 되돌려 둔 글이 받은 뒤 최신 글로 바뀌어 곤란했다고 말할 때.
  - 출처: 사용자 결정, 피드백 진행

<!-- en -->
- The "Repository" row in the left sidebar of Agents (12/23) shows one project's branch and whether it matches GitHub ("main · Same", or an orange "↓to pull ↑to push" when it differs). The project is the picked target; with All, it is the project of the open conversation. Clicking it opens that repository in the center. With no project to show, the row shows how many projects differ from GitHub and opens Settings › Sync.
- "Project repositories" in Settings › Sync shows the repositories of all projects in one table. For each project it shows the branch, whether it matches GitHub (commits to pull and to push), uncommitted changes, and when it was checked. A long branch name is shortened with …, and hovering shows all of it. When a project differs from GitHub, the bell shows that count. The old address `#/repos` opens here too. Sync is only on the rows of this table and of Agents › Repository.
- Sync checks GitHub right then (git fetch), pulls new commits from GitHub, and pushes commits that are only on this computer.
  - Pulling only fast-forwards. It does not pull when uncommitted changes touch the same files as the new commits.
  - But when the current text of every overlapping file is already in one of the commits to pull, it pulls, and those files become the latest text on GitHub (1/2). The text is in the GitHub history, so it is not lost. If even one is not there, nothing changes and only the files with text that is not on GitHub are named. Deleted, renamed and partly staged files still count as overlapping.
  - When both sides have new commits, "Merge" takes the place of Sync (11/5). If the two sides changed different files, it moves this computer's commits after the GitHub commits (rebase) and pushes. If they changed the same files but the contents are now the same, it joins the two sides with a merge commit and pushes (12/26). It also uses a merge commit when an earlier merge commit could not be pushed. If they changed the same file differently, or uncommitted changes touch files that the merge would change, nothing changes and those files are listed. A file that both sides changed and one side later deleted or put back also counts as changed differently.
  - But when every change to that file on GitHub was pushed by the app on this computer, and this computer edited or removed the text after that, the app first pushes this computer's text and then merges (12/28). So removed text does not come back. The app notes the commits it pushed in this computer's git folder (`rw-pushed`), and counts one as its own only when the commit the text came from is in the current branch's history. Without such a note (pushed before 12/28, or from another computer or work folder) it does not overwrite the file, even when the text is the same, and tells the user. With a merge commit that could not be pushed yet, the app only lists the files, as before.
  - "Merge" for the library is on the Git row of Settings › Library, under the same conditions ([Library settings](#/about/settings/library-admin), 12/26).
  - The state before merging stays in `refs/workbench/before-merge`, so a terminal can undo it.
  - Uncommitted changes are never committed; they stay as they are. Merging does not move them aside either, so text written meanwhile is kept. If merging would overwrite such text, nothing changes and the reason is shown.
- Home has no pull button; it shows "Not pulled" with the reason only when the app cannot pull on its own (12/28). The app pulls on its own when a fast-forward is possible. The interval starts at 10 minutes; change it or set it to manual under "Pull research repositories and the library" in Settings › Sync. Only active projects pull on their own; paused or finished projects pull only with the button.
- A project's Repository page shows the folder, the branch, whether it matches GitHub and the count of uncommitted changes, plus the remote address, the last commit and the new-file count. When it differs from GitHub, it shows the way to Settings › Sync.
- When the folder is on a branch other than main (an agent's claude/… branch, say), "Switch to main" is there. It switches only when there are no uncommitted changes and every commit on that branch is on GitHub; otherwise it says why.
- The "App" group of the table has rows for the app repository (12/23) and the personal repository (feedback, handling records, common rules, 11/9). The app repository row shows only the state; Update in Settings › About this app does the pulling. The feedback screen shows handling records pulled from this repository, so when a pull fails the row shows "Couldn't pull" with the reason, and Sync pushes remaining feedback and pulls right away. The personal repository row shows how many files differ from GitHub ("2 files differ") instead of a commit count, or "Same" when none do (2027-01-02). The app pushes with separate commits made on top of GitHub, so this computer's commit count stays even after all the text is on GitHub. An app installed from the installer (neither repository) has no such group.
- When the `workbench/` folder exists only on this computer and was never committed to git, the dashboard and Status show "workbench/ is not on GitHub yet" (10/30). Left as is, other computers and cloud agents cannot see the notes, flows or records.
  - "Commit and upload" commits only the files inside `workbench/` and pushes them to GitHub. Other files in the repository are left alone, and the app's own `STATUS.md` and compile folder are excluded through `workbench/.gitignore`. Once uploaded, the notice goes away.
  - If the user created the folder when the user added the project, the user sees this notice on the dashboard right after adding it.
  - A repository with no GitHub address (remote), such as a project made with "Start new", is taken as used on this computer only, and the notice does not show.
### Purpose
- The folder on the Mac is a copy of GitHub, so two computers and cloud agents see the same notes and records only when the folder matches GitHub.
### Intent
- Sync every project in one place, and let the app stop and tell the user when a step could overwrite the user's writing.
### Done when
- The user actually uses the repositories table and Sync in the user's research.
- The user pulls commits pushed from the user's other Mac with one Sync.
- When both sides have new commits, the user pushes with "Merge", and when the same files are involved the user sees the list of those files.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- If the user asks the app to resolve merges that touch the same files, decide again together with the principle that the user's writing is never lost.
### Keep
- Pulling only fast-forwards. When both sides changed the same file differently, nothing changes and the app tells the user.
- Uncommitted changes are never committed.
- Keep the state before merging in `refs/workbench/before-merge`.
- Sync for projects stays only on the rows of the repository tables (Agents › Repository and Settings › Sync). Only "Merge" and "Push" for the library are on the Git row of Library settings and above the input of library conversations (12/28).
### Decisions
- **Sync and switching back to main with one button on the Repository page.** (2026-10-28)
  - Source: #282
- **When `workbench/` is not on GitHub, tell the user and offer "Commit and upload".** (2026-10-30)
  - Source: #317
- **Repositories move to the rail, and the repositories of all projects show in one table.** (2026-10-31)
  - Source: #348
- **When both sides have new commits, "Merge".** (2026-11-05)
  - Source: #376
- **The repositories table has a row for the personal repository and shows why feedback could not be pulled.** (2026-11-09)
  - Source: #411
- **A project's repository is seen from the "Repository" row in the Agents sidebar; the table of all projects and the app repository gather in Settings › Repositories. The rail no longer has it.** (2026-12-23)
  - Why: a repository is seen together with that project's agents, and the row keeps the state in view while reading a conversation. The header row is narrow, so no button is added there.
  - Revisit when: the user opens the table of all projects every day and says the way through Settings is too long.
  - Source: user decision, mockup A
- **When uncommitted text is already in the commits to pull, Sync and automatic pulls take the latest text. No button is added.** (2027-01-02)
  - Why: the text is in the GitHub history and is not lost, so there is nothing for the user to choose, and it resolves on a phone without a terminal.
  - Revisit when: the user says text they had put back on purpose was replaced by the latest text after a pull.
  - Source: user decision, feedback proceed
