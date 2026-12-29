---
id: record-storage
card: feature
tier: core
status: done
definition: layout/common
component: 기록
title: { ko: 기록 올리기와 보관, en: Pushing and archiving records }
goal:
  ko: 사용자는 남긴 기록을 따로 올리지 않아도 클라우드의 에이전트가 읽게 하고, 오래된 완료 기록은 지우지 않고 보관으로 옮긴다.
  en: Cloud agents read the records the user leaves without the user pushing them, and the user moves old done records to the archive without deleting them.
summary:
  ko: 프로젝트 기록은 쓰고 30초쯤 뒤 이 컴퓨터가 GitHub에 올립니다. 90일이 지난 완료 기록은 사용자가 보관으로 옮기고, 기록이 수천 개여도 앱은 바뀐 파일만 다시 읽습니다.
  en: This computer pushes project records to GitHub about 30 seconds after the user writes them. The user moves done records older than 90 days to the archive, and the app reads again only changed files even with thousands of records.
code:
  - apps/web/src/RecordsPublish.tsx
  - apps/web/src/RecordArchive.tsx
  - apps/server/src/routes/recordsPublish.ts
  - apps/server/src/routes/recordArchive.ts
  - apps/server/src/recordArchive.ts
  - apps/server/src/commentJournal.ts
  - apps/server/src/recordSearch.ts
  - apps/server/src/pathsync.ts
was: [project/record-storage]
---
<!-- ko -->
- 프로젝트 기록(`workbench/comments/`)은 쓰고 30초쯤 뒤 이 컴퓨터가 GitHub에 자동으로 올립니다. 앱은 그 폴더만 커밋하고 푸시합니다. 그래서 클라우드의 에이전트도 읽고 답하고, 그 답은 자동으로 받기로 돌아옵니다.
- 올리지 못하면 작은 알림이 뜨고, 기록 화면에 그 까닭 한 줄과 「다시 올리기」가 보입니다. 이 안내는 앱을 다시 켜도 남습니다. 새로 쓰지 않아도 앱이 10분마다 다시 올려 봅니다(진행 중인 프로젝트만).
- 올린 글을 다시 빼거나 파일을 지우거나 옮긴 것도 올립니다. 그래서 GitHub에 뺀 글이나 옛 파일이 남지 않습니다. 그사이 다른 곳에서 그 파일을 고쳤으면 그 고침을 두고 합치고, 합치지 못하거나 GitHub의 글을 어디서 올렸는지 가릴 수 없으면 그 파일만 빼고 나머지를 올린 뒤, 어느 파일이 남았는지 알립니다(12/28).
- 다른 곳의 고침과 합쳐 올린 뒤 합치기 전의 옛 글이 이 컴퓨터에 다시 저장되면, 그 파일은 올리지 않고 알립니다. 그래서 다른 곳의 고침이 GitHub에서 알림 없이 빠지지 않습니다. 이 확인은 올린 뒤 이 컴퓨터의 브랜치를 옮기지 못했을 때(기록 밖의 올리지 않은 커밋이 있을 때) 합니다. 그 고침의 줄을 일부러 모두 빼거나 바꾼 것과는 가릴 수 없어, 그때도 터미널에서 git pull --no-rebase로 합친 뒤 다시 빼야 올라갑니다. 답이 달린 기록을 통째로 빼거나 보관으로 옮긴 것은 그대로 올라갑니다. 옛 글에서 다른 곳이 바꾼 바로 그 줄을 고쳐 저장한 것은 합친 글을 보고 고친 것과 가릴 수 없어 그대로 올립니다. 알려진 한계가 둘 더 있습니다. 다른 곳이 고친 자리가 여럿일 때 하나라도 남아 있으면, 나머지가 지워진 것을 알리지 않습니다. 다른 곳이 더한 줄이 바로 옆 줄과 함께 지워지면, 기록을 일부러 지운 것으로 보고 올립니다(12/29).
- 일지는 GitHub에서도 바뀌었으면 항목 단위로 합칩니다.
- 완료한 기록은 「보관 n」에서 정리합니다. 쓴 지(답이 있으면 마지막 답에서) 90일이 지난 완료 기록이 있으면 「옮길 수 있는 기록 n」이 보이고, 「보관으로 옮기기」는 이 프로젝트의 그런 기록을 보관 파일(`workbench/comments/archive/`)로 옮깁니다. 지우지 않습니다.
- 옮긴 기록은 목록 · 수 · 에이전트가 읽는 기록에서 빠집니다. 「보관 n」을 펼치면 읽을 수 있고, 「꺼내기」로 하나씩, 옮긴 직후에는 알림의 「되돌리기」로 한꺼번에 되돌립니다.
- 앱은 기록을 저절로 보관으로 옮기지 않습니다. 한 프로젝트의 완료 기록이 200개를 넘으면 알림 종이 소식으로 알립니다. 할 일과 그 할 일에 대해 물은 기록은 함께 옮겨집니다.
- 서버는 읽은 기록 파일을 기억해 두고 바뀐 파일만 다시 읽습니다. 그래서 기록 목록 · 알림 종 · 에이전트 읽기가 기록 수천 개에서도 빠릅니다(예제 5,000개: 기록 목록 56 ms → 8 ms).
- 인용 자리는 기록 파일과 그 노트가 모두 그대로일 때만 기억한 것을 씁니다. 막 바뀐 파일(3초 안)은 늘 다시 읽어, 쓰고 바로 읽어도 지난 글이 나오지 않습니다. 고치기의 해시 검사는 늘 파일을 바로 읽습니다.
- 이 기억은 앱의 메모리에만 있어 연구 저장소에 아무것도 더하지 않고, 앱을 다시 켜면 처음부터 만듭니다. 크기도 정해져 있습니다: 등록한 프로젝트와 지식 라이브러리의 기록 파일만(등록을 풀면 버림), 쓰는 기록 파일 · 보관 파일 각각 가장 최근에 읽은 5,000개까지.
- 기록의 글 · 인용 · 답은 전역 검색으로도 찾고, 보관한 기록은 검색의 「보관 포함」으로 찾습니다.
### 목적
- 기록이 이 컴퓨터에만 있으면 클라우드의 에이전트가 읽고 답하지 못하고, 기록이 쌓이면 목록과 에이전트 읽기가 느려집니다.
### 의도
- 기록은 쓰는 즉시 GitHub로 가고, 오래된 완료 기록은 사용자가 지우지 않고 보관으로 옮겨 가볍게 둡니다.
### 종결 조건
- 사용자는 기록 올리기와 보관을 실제 연구에 쓴다.
- 사용자는 기록을 남기고 따로 올리지 않아도 클라우드의 에이전트가 답한 것을 받는다.
- 사용자는 보관으로 옮긴 기록을 「꺼내기」로 되돌린다.
### 범위 밖
- 앱은 기록을 저절로 보관으로 옮기지 않습니다.
### 중단 조건
- 사용자가 기록을 이 컴퓨터에만 두는 편이 낫다고 판단할 때.
### 지킬 것
- 자동 올리기는 `workbench/comments/`만 커밋하고 푸시합니다.
- 보관은 지우지 않고 옮깁니다. 앱은 저절로 옮기지 않습니다.
- 기록 파일이 정본입니다. 서버의 기억은 지우면 다시 만들 수 있는 것이고, 연구 저장소에 아무것도 더하지 않습니다.
- 막 바뀐 파일과 고치기의 해시 검사는 늘 파일을 바로 읽습니다.
### 결정
- **오래된 완료 기록을 보관으로 옮기고 꺼낸다.** (2026-11-23)
  - 출처: #634
- **기록이 많아져도 정본은 기록 파일이고, 서버는 바뀐 파일만 다시 읽는다. 전역 검색이 기록과 보관한 기록도 찾는다.** (2026-11-29)
  - 출처: #808, 사용자 결정

<!-- en -->
- This computer pushes project records (`workbench/comments/`) to GitHub by itself about 30 seconds after the user writes them. The app commits and pushes only that folder. So agents in the cloud can read and answer them too, and their answers come back with automatic pulls.
- If a push fails, a small notice appears, and the Records screen shows the reason in one line and "Push again". This stays after the user restarts the app. The app also tries again every 10 minutes without a new write (active projects only).
- The app also pushes text the user or an agent took out again, and files they deleted or moved. So GitHub does not keep the removed text or the old file. If the file changed elsewhere in the meantime, the app keeps that change and merges. If it cannot merge, or cannot tell where the text on GitHub was pushed from, it leaves out only that file, pushes the rest and names the file that is left (12/28).
- When older text from before a merge with an edit made elsewhere is saved again on this computer after the push, the app does not push that file and tells the user. So the other edit does not leave GitHub without a notice. The app checks this when it could not move this computer's branch after the push (there are unpushed commits outside the records). It cannot tell this from removing or replacing every line of that edit on purpose, so then too the text must be removed again after merging with git pull --no-rebase in a terminal. A record removed or archived together with its answer is still pushed. When old text is saved with an edit to the very line that was changed elsewhere, the app cannot tell it from an edit made after the merge, and pushes it. There are two more known limits. When several places were changed elsewhere and one of them is still there, the app does not report that the others were erased. When a line added elsewhere is erased together with the line next to it, the app takes it as a record removed on purpose and pushes it (12/29).
- When the journal also changed on GitHub, it is merged entry by entry.
- Tidy done records in "Archive n". If there are done records written (or last answered) more than 90 days ago, "n ready to move" shows, and "Move to archive" moves those records of this project to archive files (`workbench/comments/archive/`). Nothing is deleted.
- Moved records leave the list, the counts and what agents read. Open "Archive n" to read them. "Take out" returns one, and right after a move "Undo" in the notice returns them all.
- The app never moves records to the archive by itself. When a project has more than 200 done records, the bell tells the user as news. A to-do and the records asked about it move together.
- The server remembers the record files it has read and reads again only the ones that changed. So the record list, the bell and agent reads stay fast with thousands of records (a 5,000-record sample: record list 56 ms → 8 ms).
- Quote positions are reused only while both the record file and its note are unchanged. A file changed in the last 3 seconds is always read again, so reading right after a write never shows the old text. The hash check of an edit always reads the file itself.
- This memory lives only in the app, adds nothing to the research repository, and is built again when the app restarts. Its size is limited: only record files of registered projects and the knowledge library (dropped when a project is unregistered), and at most the 5,000 most recently read record files and 5,000 archive files.
- The global search also finds the text, quotes and answers of records, and "Include archived" in the search finds archived records.
### Purpose
- If records stay only on this computer, agents in the cloud cannot read and answer them. When records pile up, the list and agent reads become slow.
### Intent
- Records go to GitHub as soon as the user writes them, and the user moves old done records to the archive, without deleting them, to keep things light.
### Done when
- The user actually uses record push and archives in the user's research.
- The user leaves a record without pushing it themselves and gets the answer from an agent in the cloud.
- The user returns an archived record with "Take out".
### Out of scope
- The app does not move records to the archive by itself.
### Stop when
- The user decides it is better to keep records only on this computer.
### Keep
- The automatic push commits and pushes only `workbench/comments/`.
- The archive moves records and does not delete them. The app does not move them by itself.
- The record files are the source of truth. The server's memory can be rebuilt when deleted, and it adds nothing to the research repository.
- A file changed just now and the hash check of an edit are always read from the file itself.
### Decisions
- **Move old done records to the archive, and take them out again.** (2026-11-23)
  - Source: #634
- **When records grow, the record files stay the source of truth, and the server reads again only changed files. The global search also finds records and archived records.** (2026-11-29)
  - Source: #808, the user's decision
