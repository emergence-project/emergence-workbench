---
id: storage
card: feature
tier: core
status: active
definition: layout/settings
component: 설정
title: { ko: 저장 공간, en: Storage }
goal:
  ko: 사용자는 앱이 이 컴퓨터에 무엇을 얼마나 쌓았는지 한 화면에서 안다.
  en: The user sees on one screen what the app has built up on this computer and how big it is.
summary:
  ko: 설정 › 저장 공간은 앱이 쌓은 캐시 · 작업 폴더 · 대화 · 작업물의 이전 판 등의 개수와 크기, 그리고 전체 크기를 보입니다. 다시 만들 수 있는 것, 다시 만들지 못하는 것, 로그인 정보가 있어 지우지 않는 것으로 나눕니다. 정리하기와 앱 휴지통은 서버에만 있고, 화면의 단추는 아직 없습니다.
  en: Settings › Storage shows the number and size of the caches, work folders, conversations, earlier output versions and other files the app has built up, and their total. It separates what the app can make again, what it cannot, and account folders that are never deleted. Tidying and the app trash exist only in the server so far; the screen has no buttons for them yet.
code: [apps/server/src/storageUse.ts, apps/server/src/folderSizes.ts, apps/server/src/storageUnits.ts, apps/server/src/storageTidy.ts, apps/server/src/appTrash.ts, apps/server/src/inUse.ts, apps/server/src/chatShelf.ts, apps/server/src/realBelow.ts, apps/server/src/wipe.ts, apps/server/src/routes/storage.ts, packages/core/src/contract/storage.ts, apps/web/src/StorageSettings.tsx, apps/web/src/api/storage.ts]
---
<!-- ko -->
- 화면을 열 때 서버가 폴더를 훑어 셉니다. 세는 동안 아무 파일도 고치거나 지우지 않습니다.
- 맨 위에 **전체 크기**가 있습니다. 크기는 파일 크기의 합입니다. 작업 폴더의 꾸러미는 디스크에서 함께 쓰는 것이 많아, 실제로 차지하는 크기는 이보다 훨씬 작을 수 있습니다. 화면에도 그렇게 적습니다.
- **GitHub에 백업한 것**: 비공개 개인 저장소에 올린 에이전트 대화의 수와 크기, 백업 저장소 전체의 크기입니다([백업](#/about/settings/backup)). 이 컴퓨터의 전체 크기에는 넣지 않습니다. 너무 커서 올리지 않은 대화의 이름, 저장소가 1GB를 넘은 것, 올리지 못한 까닭도 여기에 보입니다. 백업을 쓰지 않으면 보이지 않습니다.
- **앱이 다시 만들 수 있는 것**: 노트 컴파일 결과(`workbench/.build/`), tikz 그림, 라이브러리 노트 컴파일 결과, 서식 미리보기, 쓰지 않는 개념노트 색인, 에이전트가 받은 꾸러미(Lean · 파이썬), 기계 검증의 작업 폴더. 지금 라이브러리의 색인과 검사 결과 기록은 세지 않습니다.
- **다시 만들지 못하는 것**: 앱 수정 대화의 작업 폴더, 에이전트 대화, 보관하며 압축한 대화(둘 다 긴 대화에서 잘려 따로 저장한 앞부분까지), 대화에 올린 파일, 남겨 둔 시안 그림, 서버 기록 파일, git에 올리지 않는 작업물의 이전 판, 노트 휴지통, 옮기고 남은 옛 기록 파일, 읽지 못한 수정 기록, 앱 휴지통. 지금 판의 작업물은 세지 않습니다.
- **로그인 정보가 있어 지우지 않는 것**: 더한 계정의 폴더(계정별 대화 원문). 계정을 더하지 않았으면 보이지 않습니다.
- 쌓인 것이 있는 줄만 큰 것부터 보입니다. 파일이 많은 묶음은 뒤에 세고, 다 셀 때까지 「세는 중…」으로 위에 보입니다.
- 세는 일은 서버의 작업 스레드가 합니다. 그동안 서버는 다른 요청에 답합니다.
- **정리하기**(명세 93, 지금은 서버만): 방식은 셋입니다.
  - 다시 만들 수 있는 것은 바로 지웁니다.
  - 다시 만들지 못하는 것 가운데 압축한 대화 · 작업물의 이전 판 · 노트 휴지통 · 옛 기록 파일 · 읽지 못한 수정 기록은 앱 휴지통(`~/.config/research-workspace/trash/`)에 15일 둡니다.
  - 마지막 글에서 90일이 지난 완료 기록은 `comments/archive/`로 옮기기만 합니다.
- 정리할 목록에는 쓰는 중인 것(컴파일 · 검사 중인 폴더, 열린 색인, 열린 대화의 꾸러미, 근거로 쓰이는 작업물)과 git에 오른 파일이 든 것이 없습니다. 쓰는 중인지 앱이 알 수 없는 것도 없습니다.
- 압축한 대화도 남은 일이 있으면 목록에 없습니다: 작업 폴더, 합치지 않은 PR, 클라우드에서 기다리는 결과, 도는 확정 카드, 저장하지 못한 것.
- 작업 폴더 · 열린 대화 · 대화에 올린 파일 · 시안 그림 · 서버 기록 파일 · 계정 폴더는 크기만 보이고 정리하지 않습니다.
- 목록을 본 뒤 바뀐 것이 있으면 아무것도 정리하지 않고 알립니다. 지우기 바로 전에도 쓰는 중인지 다시 봅니다.
- 앱 휴지통에서 되살리면 원래 자리로 돌아갑니다. 그 자리에 다른 파일이 있으면 되살리지 않고 알립니다. 15일이 지난 것은 휴지통 목록을 읽을 때 비웁니다.
### 목적
- 앱이 쌓은 파일은 여러 폴더에 흩어져 있어, 디스크를 무엇이 쓰는지 알기 어렵습니다.
### 의도
- 지울지 정하기 전에 무엇이 얼마나 쌓였는지 먼저 봅니다.
### 종결 조건
- 사용자는 이 화면을 실제로 쓴다.
- 사용자는 가장 크게 쌓인 것이 무엇인지 이 화면에서 안다.
### 범위 밖
- 노트 · 원고 · 개념노트 · 그림 · 일지 · 맡긴 일은 세지도 정리하지도 않습니다.
- 완료 기록은 보관으로 옮기기만 하고 지우지 않습니다.
- 정리하는 화면과 종의 권함은 명세 93의 PR 2에 남아 있습니다.
### 중단 조건
- 사용자가 크기만 보는 화면은 필요 없다고 판단할 때.
### 지킬 것
- 정리 · 되살리기 · 비우기는 사용자가 누를 때만 합니다. 에이전트의 요청은 거절합니다. 저절로 하는 것은 앱 휴지통의 15일 비우기뿐입니다.
- 계정 폴더에는 로그인 정보가 있습니다. 크기만 세고 파일을 열지 않으며, 정리할 목록에 넣지 않습니다.
- 앱이 새 폴더에 파일을 쌓게 하면 이 화면의 묶음에도 더합니다.
- 정리할 폴더에 쓰는 코드를 더하면, 쓰는 동안 `inUse.ts`로 잡습니다.
### 결정
- **다시 만들 수 있는 것과 만들지 못하는 것을 나눈다.** (2026-12-13)
  - 까닭: 다시 만들지 못하는 것은 지우면 되돌릴 수 없어, 함께 보이면 잘못 고르기 쉽습니다.
  - 다시 볼 때: 정리하는 화면을 만들 때.
  - 출처: 명세 93
- **다시 만들지 못하는 것은 앱 휴지통에 15일 둔다.** (2026-12-13)
  - 까닭: 사용자가 「앱 휴지통 15일」을 골랐습니다. 잘못 고른 것을 되살릴 수 있습니다.
  - 다시 볼 때: 15일이 짧거나 길다고 할 때.
  - 출처: 명세 93
- **백업한 대화의 수와 크기는 백업이 아니라 저장 공간에서 본다.** (2027-01-01)
  - 까닭: 사용자가 「백업에서는 설정만 관리하고, 저장공간에서 보는게 어때?」라고 했습니다.
  - 다시 볼 때: 백업이 되었는지 확인하려고 두 화면을 오가게 될 때.
  - 출처: 명세 186

<!-- en -->
- When the screen opens, the server walks the folders and counts. Counting changes and deletes no files.
- The **total size** is at the top. Sizes are the sum of file sizes. Packages in work folders mostly share space on the disk, so the space really used can be much smaller. The screen says so.
- **Backed up to GitHub**: the number and size of the agent conversations in the private personal repository, and the size of the whole backup repository ([Backup](#/about/settings/backup)). It is not part of the total size of this computer. The names of conversations too large to upload, a repository over 1 GB and the reason an upload failed show here too. Hidden when there is no backup.
- **The app can make again**: compiled notes (`workbench/.build/`), tikz pictures, compiled library notes, template previews, unused concept note indexes, packages agents downloaded (Lean, Python) and the work folder of machine verification. The index of the current library and the check results are not counted.
- **Cannot be made again**: work folders of app-fixing conversations, agent conversations and archived conversations kept compressed (both with the saved earlier part of long ones), files attached to conversations, kept mockup pictures, the server log, earlier versions of outputs that are not in git, the note trash, old record files left after a move, unreadable edit records, and the app trash. The current version of an output is not counted.
- **Holds sign-in details, never deleted**: the folders of added accounts (conversation files of each account). Hidden when no account was added.
- Only rows with something in them show, the largest first. Groups with many files are counted last and show 「Measuring…」 at the top until they are done.
- A worker thread of the server does the counting. The server answers other requests meanwhile.
- **Tidying** (spec 93, server only for now) works in three ways.
  - What the app can make again is deleted at once.
  - Of what cannot be made again, compressed conversations, earlier output versions, the note trash, old record files and unreadable edit records go to the app trash (`~/.config/research-workspace/trash/`) for 15 days.
  - Done records whose last message is more than 90 days old only move to `comments/archive/`.
- The list to tidy leaves out what is in use (folders being compiled or checked, open indexes, packages of open conversations, outputs used as evidence) and anything that holds a file tracked by git. It also leaves out what the app cannot tell is in use or not.
- A compressed conversation is also left out while something remains: a work folder, an unmerged pull request, a result awaited from the cloud, a running confirm card, or anything that could not be saved.
- Work folders, open conversations, files attached to conversations, mockup pictures, the server log and account folders show their size only and are not tidied.
- If something changed after the list was read, nothing is tidied and the app says so. Just before deleting, it checks again whether the item is in use.
- Restoring from the app trash puts things back in their original place. If another file is there, nothing is restored and the app says so. Items older than 15 days are emptied when the trash list is read.
### Purpose
- The files the app builds up are spread over many folders, so it is hard to know what uses the disk.
### Intent
- Before deciding what to delete, see what has built up and how much.
### Done when
- The user actually uses this screen.
- The user knows from this screen what has built up the most.
### Out of scope
- Notes, manuscripts, concept notes, figures, journals and delegated tasks are neither counted nor tidied.
- Done records are only archived, never deleted.
- The screen for tidying and the hint in the bell are left for PR 2 of spec 93.
### Stop when
- The user decides that a screen that only shows sizes is not needed.
### Keep
- Tidying, restoring and emptying happen only when the user presses. Requests from agents are refused. The only automatic step is emptying the app trash after 15 days.
- Account folders hold sign-in details. Only their size is counted, no file is opened, and they are never in the list to tidy.
- When the app starts to keep files in a new folder, add it to the groups of this screen.
- Code that writes to a folder that can be tidied holds it with `inUse.ts` while it writes.
### Decisions
- **What the app can make again is separate from what it cannot.** (2026-12-13)
  - Why: What cannot be made again is lost once deleted, so showing them together makes a wrong pick easy.
  - Revisit when: the screen for tidying is built.
  - Source: spec 93
- **What cannot be made again stays in the app trash for 15 days.** (2026-12-13)
  - Why: The user chose 「15 days in the app trash」. A wrong pick can be restored.
  - Revisit when: 15 days turns out too short or too long.
  - Source: spec 93
- **The number and size of backed-up conversations show in Storage, not in Backup.** (2027-01-01)
  - Why: the user asked to manage only settings in Backup and to look at this in Storage.
  - Revisit when: checking a backup makes the user go back and forth between the two screens.
  - Source: spec 186
