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
  ko: 설정 › 저장 공간은 앱이 쌓은 캐시 · 작업 폴더 · 대화 · 작업물의 이전 판 등의 개수와 크기, 그리고 전체 크기를 보입니다. 다시 만들 수 있는 것, 다시 만들지 못하는 것, 로그인 정보가 있어 지우지 않는 것으로 나눕니다. 지우기는 아직 없습니다.
  en: Settings › Storage shows the number and size of the caches, work folders, conversations, earlier output versions and other files the app has built up, and their total. It separates what the app can make again, what it cannot, and account folders that are never deleted. There is no delete yet.
code: [apps/server/src/storageUse.ts, apps/server/src/folderSizes.ts, apps/server/src/routes/storage.ts, packages/core/src/contract/storage.ts, apps/web/src/StorageSettings.tsx, apps/web/src/api/storage.ts]
---
<!-- ko -->
- 화면을 열 때 서버가 폴더를 훑어 셉니다. 아무 파일도 고치거나 지우지 않습니다.
- 맨 위에 **전체 크기**가 있습니다. 크기는 파일 크기의 합입니다. 작업 폴더의 꾸러미는 디스크에서 함께 쓰는 것이 많아, 실제로 차지하는 크기는 이보다 훨씬 작을 수 있습니다. 화면에도 그렇게 적습니다.
- **앱이 다시 만들 수 있는 것**: 노트 컴파일 결과(`workbench/.build/`), tikz 그림, 라이브러리 노트 컴파일 결과, 서식 미리보기, 쓰지 않는 개념노트 색인, 에이전트가 받은 꾸러미(Lean · 파이썬), 기계 검증의 작업 폴더. 지금 라이브러리의 색인과 검사 결과 기록은 세지 않습니다.
- **다시 만들지 못하는 것**: 앱 수정 대화의 작업 폴더, 에이전트 대화, 보관하며 압축한 대화(둘 다 긴 대화에서 잘려 따로 저장한 앞부분까지), 대화에 올린 파일, 남겨 둔 시안 그림, 서버 기록 파일, git에 올리지 않는 작업물의 이전 판, 노트 휴지통, 옮기고 남은 옛 기록 파일, 읽지 못한 수정 기록. 지금 판의 작업물은 세지 않습니다.
- **로그인 정보가 있어 지우지 않는 것**: 더한 계정의 폴더(계정별 대화 원문). 계정을 더하지 않았으면 보이지 않습니다.
- 쌓인 것이 있는 줄만 큰 것부터 보입니다. 파일이 많은 묶음은 뒤에 세고, 다 셀 때까지 「세는 중…」으로 위에 보입니다.
- 세는 일은 서버의 작업 스레드가 합니다. 그동안 서버는 다른 요청에 답합니다.
### 목적
- 앱이 쌓은 파일은 여러 폴더에 흩어져 있어, 디스크를 무엇이 쓰는지 알기 어렵습니다.
### 의도
- 지울지 정하기 전에 무엇이 얼마나 쌓였는지 먼저 봅니다.
### 종결 조건
- 사용자는 이 화면을 실제로 쓴다.
- 사용자는 가장 크게 쌓인 것이 무엇인지 이 화면에서 안다.
### 범위 밖
- 노트 · 원고 · 개념노트 · 그림 · 일지 · 기록 · 맡긴 일은 세지 않습니다.
- 지우기와 되살리기는 명세 93에 남아 있습니다.
### 중단 조건
- 사용자가 크기만 보는 화면은 필요 없다고 판단할 때.
### 지킬 것
- 이 화면은 읽기만 합니다.
- 계정 폴더에는 로그인 정보가 있습니다. 크기만 세고 파일을 열지 않습니다. 지우기를 만들어도 지울 대상에 넣지 않습니다.
- 앱이 새 폴더에 파일을 쌓게 하면 이 화면의 묶음에도 더합니다.
### 결정
- **다시 만들 수 있는 것과 만들지 못하는 것을 나눈다.** (2026-12-13)
  - 까닭: 다시 만들지 못하는 것은 지우면 되돌릴 수 없어, 함께 보이면 잘못 고르기 쉽습니다.
  - 다시 볼 때: 지우기를 만들 때.
  - 출처: 명세 93

<!-- en -->
- When the screen opens, the server walks the folders and counts. It changes and deletes no files.
- The **total size** is at the top. Sizes are the sum of file sizes. Packages in work folders mostly share space on the disk, so the space really used can be much smaller. The screen says so.
- **The app can make again**: compiled notes (`workbench/.build/`), tikz pictures, compiled library notes, template previews, unused concept note indexes, packages agents downloaded (Lean, Python) and the work folder of machine verification. The index of the current library and the check results are not counted.
- **Cannot be made again**: work folders of app-fixing conversations, agent conversations and archived conversations kept compressed (both with the saved earlier part of long ones), files attached to conversations, kept mockup pictures, the server log, earlier versions of outputs that are not in git, the note trash, old record files left after a move, and unreadable edit records. The current version of an output is not counted.
- **Holds sign-in details, never deleted**: the folders of added accounts (conversation files of each account). Hidden when no account was added.
- Only rows with something in them show, the largest first. Groups with many files are counted last and show 「Measuring…」 at the top until they are done.
- A worker thread of the server does the counting. The server answers other requests meanwhile.
### Purpose
- The files the app builds up are spread over many folders, so it is hard to know what uses the disk.
### Intent
- Before deciding what to delete, see what has built up and how much.
### Done when
- The user actually uses this screen.
- The user knows from this screen what has built up the most.
### Out of scope
- Notes, manuscripts, concept notes, figures, journals, records and delegated tasks are not counted.
- Deleting and restoring stay in spec 93.
### Stop when
- The user decides that a screen that only shows sizes is not needed.
### Keep
- This screen only reads.
- Account folders hold sign-in details. Only their size is counted and no file is opened. They never become a target when deleting is built.
- When the app starts to keep files in a new folder, add it to the groups of this screen.
### Decisions
- **What the app can make again is separate from what it cannot.** (2026-12-13)
  - Why: What cannot be made again is lost once deleted, so showing them together makes a wrong pick easy.
  - Revisit when: deleting is built.
  - Source: spec 93
