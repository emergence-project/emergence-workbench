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
  ko: 설정 › 저장 공간은 앱이 쌓은 캐시 · 컴파일 결과 · 보관한 대화 · 작업물의 이전 판의 개수와 크기를 보입니다. 다시 만들 수 있는 것과 다시 만들지 못하는 것으로 나눕니다. 지우기는 아직 없습니다.
  en: Settings › Storage shows the number and size of the caches, compiled files, archived conversations and earlier output versions the app has built up. It separates what the app can make again from what it cannot. There is no delete yet.
code: [apps/server/src/storageUse.ts, apps/server/src/routes/storage.ts, packages/core/src/contract/storage.ts, apps/web/src/StorageSettings.tsx, apps/web/src/api/storage.ts]
---
<!-- ko -->
- 화면을 열 때 서버가 폴더를 훑어 셉니다. 아무 파일도 고치거나 지우지 않습니다.
- **앱이 다시 만들 수 있는 것**: 노트 컴파일 결과(`workbench/.build/`), tikz 그림, 라이브러리 노트 컴파일 결과, 서식 미리보기, 쓰지 않는 개념노트 색인. 지금 라이브러리의 색인은 세지 않습니다.
- **다시 만들지 못하는 것**: 보관하며 압축한 에이전트 대화, git에 올리지 않는 작업물의 이전 판, 노트 휴지통, 옮기고 남은 옛 기록 파일, 읽지 못한 수정 기록. 지금 판의 작업물은 세지 않습니다.
- 쌓인 것이 있는 줄만 큰 것부터 보입니다.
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
### 결정
- **다시 만들 수 있는 것과 만들지 못하는 것을 나눈다.** (2026-12-13)
  - 까닭: 다시 만들지 못하는 것은 지우면 되돌릴 수 없어, 함께 보이면 잘못 고르기 쉽습니다.
  - 다시 볼 때: 지우기를 만들 때.
  - 출처: 명세 93

<!-- en -->
- When the screen opens, the server walks the folders and counts. It changes and deletes no files.
- **The app can make again**: compiled notes (`workbench/.build/`), tikz pictures, compiled library notes, template previews and unused concept note indexes. The index of the current library is not counted.
- **Cannot be made again**: archived agent conversations kept compressed, earlier versions of outputs that are not in git, the note trash, old record files left after a move, and unreadable edit records. The current version of an output is not counted.
- Only rows with something in them show, the largest first.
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
### Decisions
- **What the app can make again is separate from what it cannot.** (2026-12-13)
  - Why: What cannot be made again is lost once deleted, so showing them together makes a wrong pick easy.
  - Revisit when: deleting is built.
  - Source: spec 93
