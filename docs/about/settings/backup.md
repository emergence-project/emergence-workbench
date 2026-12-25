---
id: backup
card: feature
tier: core
status: done
definition: layout/settings
component: 동기화와 백업
title: { ko: 백업, en: Backup }
goal:
  ko: 사용자는 맥에만 있는 workbench/와 앱 설정을 따로 챙기지 않아도 개인 저장소에 한 시간마다 남긴다.
  en: The workbench/ folders and app settings that exist only on the user's Mac go to their personal repository every hour without the user looking after them.
summary:
  ko: 맥에만 있는 각 프로젝트의 workbench/와 앱 설정을 한 시간마다 비공개 개인 저장소에 올리고, GitHub에서 고친 것은 받습니다. 양쪽에서 다르게 고친 파일은 이 컴퓨터 것을 두고 GitHub 것을 옆에 받아 둡니다.
  en: Every hour, each project's workbench/ that exists only on the Mac and the app settings go to the private personal repository, and changes made on GitHub come back. A file changed differently on both sides keeps this computer's copy and gets GitHub's beside it.
code: [apps/server/src/backup.ts, apps/server/src/backupCopy.ts, apps/server/src/backupPause.ts, apps/server/src/routes/backup.ts, apps/web/src/BackupSettings.tsx, apps/web/src/api/backup.ts]
---
<!-- ko -->
- 맥에만 있는 각 프로젝트의 `workbench/`를 한 시간마다 비공개 저장소에 올립니다. 설정에는 마지막 결과와 맞추는 저장소 · 간격만 보입니다.
- 개인 저장소를 정하지 않았으면 그렇다고 알리고 정할 곳(계정 › 시작 준비)을 가리킵니다. 개인 저장소를 정한 뒤에는 다음에 앱을 다시 시작할 때부터 맞춥니다.
- 연구 저장소에 올라가지 않는 `workbench/`와 앱 설정(구글 열쇠 빼고)은 개인 저장소가 정본입니다. 그래서 이 컴퓨터에서 고친 것은 올리고, GitHub에서 고친 것은 받습니다.
- 양쪽에서 다르게 고친 파일은 이 컴퓨터 것을 두고, GitHub 것을 옆에 `이름.github-날짜`로 받아 둡니다. 그 파일 이름을 설정에 보입니다.
- 맞춘 적이 있는 프로젝트의 `workbench/`에서 파일이 한꺼번에 많이 없어지면 지운 것으로 보지 않습니다. 지난번에 맞춘 파일 가운데 그대로 남은 것이 하나도 없거나, 없어진 것이 4개를 넘고 절반도 넘을 때입니다. 옮기거나 이름만 바꾼 파일은 세지 않습니다. 그 프로젝트만 멈추고 설정에 알리며, 파일이 돌아오면 이어서 맞춥니다. 정말 지운 것이면 개인 저장소에서도 지웁니다. 몇 개를 지운 것은 양쪽에서 지워집니다.
- GitHub에서 프로젝트가 통째로 없어졌으면 이 컴퓨터 것을 다시 올립니다. 지난번 맞춘 기록이 없으면 내용이 다른 파일은 둘 다 남깁니다.
- 설치판은 GitHub로 로그인하면 계정 저장소에 10분마다 올립니다(설정과 이 컴퓨터의 프로젝트 목록, [설치판의 계정 동기화](#/about/settings/account-sync)).
- 개발용 예제 모드에서는 백업하지 않습니다.
### 목적
- 연구 저장소에 올리지 않는 `workbench/`와 앱 설정은 맥이 망가지면 함께 사라집니다.
### 의도
- 맥에만 있는 것을 비공개 개인 저장소에 저절로 올려 두고, 다른 곳에서 고친 것은 덮어쓰지 않고 옆에 받아 둡니다.
### 종결 조건
- 사용자는 백업을 실제 연구에 쓴다.
- 사용자는 새 맥에서 개인 저장소로 `workbench/`와 앱 설정을 되찾는다.
- 사용자가 두 곳에서 다르게 고친 파일은 둘 다 남는다.
### 범위 밖
- 구글 열쇠는 백업하지 않습니다.
### 중단 조건
- 사용자가 `workbench/`를 연구 저장소에 함께 올리는 편이 낫다고 판단할 때.
### 지킬 것
- 개인 저장소는 비공개입니다. 공개된 개인 저장소에는 올리지 않습니다.
- 양쪽에서 다르게 고친 파일은 덮어쓰지 않고 `이름.github-날짜`로 옆에 받습니다.
- 구글 열쇠는 올리지 않습니다.
- 개발용 예제 모드에서는 백업하지 않습니다.
### 결정
- **공개된 개인 저장소에는 올리지 않는다.** (2026-10-19)
  - 출처: #189
- **개인 저장소 백업에서 앱 설정을 컴퓨터마다 따로 둔다.** (2026-10-22)
  - 까닭: 다른 컴퓨터의 프로젝트 목록을 지우지 않으려고.
  - 출처: #234

<!-- en -->
- Every hour, each project's `workbench/` that exists only on the Mac goes to a private repository. Settings shows only the last result, the repository it syncs with and the interval.
- If no personal repository is set, Backup says so and points to where to set it (Account › Getting started). Once one is set, syncing starts from the next app restart.
- For the `workbench/` folders that are not pushed to research repositories and for the app settings (except the Google key), the personal repository is the source of truth. So changes on this computer are pushed, and changes made on GitHub are pulled.
- A file changed differently on both sides keeps this computer's copy, and GitHub's copy is saved beside it as `name.github-date`. Settings shows those file names.
- When many files disappear at once from the `workbench/` of a project that has synced before, they are not taken as deleted. That is when no file from the last sync is left unchanged, or when more than 4 files and more than half are gone. Moved or renamed files do not count. Only that project stops, Settings says so, and syncing continues once the files are back. If they were meant to be deleted, delete them in the personal repository too. Deleting a few files deletes them on both sides.
- When the whole project is gone on GitHub, this computer's copy is pushed again. When there is no record of the last sync, a file that differs is kept in both versions.
- The installed app, once signed in to GitHub, pushes to the account repository every 10 minutes (the settings and this computer's project list, [Account sync for the installed app](#/about/settings/account-sync)).
- Development example mode does not back up.
### Purpose
- The `workbench/` folders and app settings that are not pushed to research repositories are lost along with the Mac.
### Intent
- Push what exists only on the Mac to the private personal repository on its own, and keep changes made elsewhere beside it instead of overwriting.
### Done when
- The user actually uses the backup in their research.
- On a new Mac the user gets `workbench/` and the app settings back from the personal repository.
- When a file is changed differently in two places, both copies remain.
### Out of scope
- The Google key is not backed up.
### Stop when
- The user decides it is better to push `workbench/` to the research repository as well.
### Keep
- The personal repository is private. Nothing is pushed to a personal repository that is public.
- A file changed differently on both sides is not overwritten; GitHub's copy is saved beside it as `name.github-date`.
- The Google key is not pushed.
- Development example mode does not back up.
### Decisions
- **Nothing is pushed to a personal repository that is public.** (2026-10-19)
  - Source: #189
- **The personal repository backup keeps app settings per computer.** (2026-10-22)
  - Why: so that the project list of the other computers is not erased.
  - Source: #234
