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
code: [apps/server/src/backup.ts, apps/server/src/chatBackup.ts, apps/server/src/backupCopy.ts, apps/server/src/backupPause.ts, apps/server/src/routes/backup.ts, apps/web/src/BackupSettings.tsx, apps/web/src/PersonalRepoRow.tsx, apps/web/src/api/backup.ts]
---
<!-- ko -->
- 맥에만 있는 각 프로젝트의 `workbench/`를 한 시간마다 비공개 저장소에 올립니다. 설정에는 마지막 결과와 맞추는 저장소 · 간격만 보입니다.
- **개인 저장소** — 피드백 · 설정 백업을 올릴 비공개 저장소입니다. 사용자의 비공개 저장소 목록에서 고르거나, 이름 하나로 새 비공개 저장소를 만들거나(앱에서 GitHub로 로그인했으면 그 계정에), 주소를 적습니다. 공개 저장소는 받지 않습니다. 개인 저장소는 앱이 켜질 때 받으므로, 정하면 앱이 바로 다시 시작해 받아 오고 화면도 새로 읽습니다(서비스로 돌 때. 일하는 에이전트 대화가 있으면 다시 시작하지 않고 그렇다고 적음). 설정 폴더에 이미 받아 둔 사본이 있으면 그것을 쓰고, 그 전에 이 컴퓨터에만 남긴 피드백도 그리로 옮깁니다.
- **구글 드라이브** 절에서는 화면 설정과 프로젝트 목록을 드라이브에 보관합니다([구글 연결](#/about/settings/google)).
- 연구 저장소에 올라가지 않는 `workbench/`와 앱 설정(구글 열쇠 빼고)은 개인 저장소가 정본입니다. 그래서 이 컴퓨터에서 고친 것은 올리고, GitHub에서 고친 것은 받습니다.
- 양쪽에서 다르게 고친 파일은 이 컴퓨터 것을 두고, GitHub 것을 옆에 `이름.github-날짜`로 받아 둡니다. 그 파일 이름을 설정에 보입니다.
- 맞춘 적이 있는 프로젝트의 `workbench/`에서 파일이 한꺼번에 많이 없어지면 지운 것으로 보지 않습니다. 지난번에 맞춘 파일 가운데 그대로 남은 것이 하나도 없거나, 없어진 것이 4개를 넘고 절반도 넘을 때입니다. 옮기거나 이름만 바꾼 파일은 세지 않습니다. 그 프로젝트만 멈추고 설정에 알리며, 파일이 돌아오면 이어서 맞춥니다. 정말 지운 것이면 개인 저장소에서도 지웁니다. 몇 개를 지운 것은 양쪽에서 지워집니다.
- GitHub에서 프로젝트가 통째로 없어졌으면 이 컴퓨터 것을 다시 올립니다. 지난번 맞춘 기록이 없으면 내용이 다른 파일은 둘 다 남깁니다.
- **에이전트 대화**의 글도 함께 올립니다. 보관한 대화와 긴 대화의 앞부분, 물음 · 계획 · 시안 카드에 한 답까지 들고, 붙인 그림과 파일은 10MB 이하인 것만 듭니다. 그 안에 든 비밀 값은 가리지 못합니다(무엇이 드는지는 [다른 컴퓨터의 대화](#/about/agents/other-computers)).
  - 열쇠 · 토큰 · 달력 주소는 가려서 올립니다. 정해진 꼴만 알아보므로 말로 적은 비밀번호는 그대로 올라갑니다. 이 컴퓨터의 대화는 바꾸지 않습니다.
  - 이 컴퓨터에 대화가 없다는 것만으로 백업에서 지우지 않습니다. 사용자가 지운 대화는 백업에 남기고 다른 컴퓨터의 목록에서만 숨깁니다.
  - 95MB가 넘는 대화는 올리지 않고, 전에 올린 것을 둡니다.
  - 올린 대화의 수와 크기는 설정 › [저장 공간](#/about/settings/storage)에서 봅니다.
- 설치판은 GitHub로 로그인하면 계정 저장소에 10분마다 올립니다(설정과 이 컴퓨터의 프로젝트 목록 · 에이전트 대화, [설치판의 계정 동기화](#/about/settings/account-sync)).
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
- **앱 명세의 물음과 답, 「아님」의 이유, 다르게 정한 말은 개인 저장소에 두고, 공개 명세에는 정한 결과만 적는다. 이미 공개된 것은 옮기지 않는다.** (2026-12-31)
  - 까닭: 앱 저장소가 공개라 정하는 동안의 토의가 그대로 보였다. 명세의 목표 · 변경 · 계획은 일을 맡고 승인을 견주는 데 필요해 공개로 둔다. 옛 물음을 빼면 승인한 명세 14개의 승인이 풀리고, 그 글은 git 이력에 남아 숨겨지지 않는다.
  - 다시 볼 때: 앱 밖 에이전트가 물음의 원문을 공개 글이나 PR에 되풀이해 적을 때.
  - 출처: 피드백 2026-12-31 10:17(안 A)
- **대화의 글을 빠짐없이 개인 저장소에 올린다. 붙인 파일은 10MB 이하만 올린다. 지운 대화는 백업에 남기고 목록에서만 숨긴다.** (2027-01-01)
  - 까닭: 맥이 망가져도 지난 대화를 읽으려고. 전에는 지운 대화가 백업에서도 빠졌고, 대화가 없는 새 컴퓨터가 같은 이름을 쓰면 백업이 비었다.
  - 다시 볼 때: 백업 저장소가 1GB를 넘을 때.
  - 출처: 명세 186

<!-- en -->
- Every hour, each project's `workbench/` that exists only on the Mac goes to a private repository. Settings shows only the last result, the repository it syncs with and the interval.
- **Personal repository** — the private repository where feedback and settings backups go. Pick one from the user's private repositories, create a new private one from a name (on the account the user signed in with in the app, if any), or write its address. Public repositories are not accepted. The app pulls the personal repository when it starts, so after the user sets one the app restarts right away, pulls it and reloads the screen (when it runs as a service; if agent conversations are working, it does not restart and says so). If the settings folder already has a copy, that copy is used, and feedback kept only on this computer before then moves there.
- The **Google Drive** section keeps the screen settings and project list in Drive ([Google connection](#/about/settings/google)).
- For the `workbench/` folders that are not pushed to research repositories and for the app settings (except the Google key), the personal repository is the source of truth. So changes on this computer are pushed, and changes made on GitHub are pulled.
- A file changed differently on both sides keeps this computer's copy, and GitHub's copy is saved beside it as `name.github-date`. Settings shows those file names.
- When many files disappear at once from the `workbench/` of a project that has synced before, they are not taken as deleted. That is when no file from the last sync is left unchanged, or when more than 4 files and more than half are gone. Moved or renamed files do not count. Only that project stops, Settings says so, and syncing continues once the files are back. If they were meant to be deleted, delete them in the personal repository too. Deleting a few files deletes them on both sides.
- When the whole project is gone on GitHub, this computer's copy is pushed again. When there is no record of the last sync, a file that differs is kept in both versions.
- The text of **agent conversations** goes up too: archived conversations, the earlier part of long ones, and the answers on question, plan and mockup cards. Attached pictures and files go up when they are 10 MB or less; secret values inside them cannot be masked (what is included: [Conversations from your other computers](#/about/agents/other-computers)).
  - Keys, tokens and calendar addresses are masked first. Only known forms are recognized, so a password written in plain words goes up as it is. The conversations on this computer are not changed.
  - A conversation is not removed from the backup only because this computer does not have it. A conversation the user deletes stays in the backup and is hidden only from the lists of other computers.
  - A conversation over 95 MB is not pushed, and the copy pushed earlier stays.
  - The number and size of the conversations pushed show in Settings › [Storage](#/about/settings/storage).
- The installed app, once signed in to GitHub, pushes to the account repository every 10 minutes (the settings, this computer's project list and its agent conversations, [Account sync for the installed app](#/about/settings/account-sync)).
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
- **The questions and answers of the app's specs, the reasons of Not right and the words of Decide differently stay in the personal repository, and the public spec has only the result. What is already public is not moved.** (2026-12-31)
  - Why: the app repository is public, so the discussion behind a decision was open to everyone. The goal, change and plan of a spec stay public, because taking on the work and comparing the approval need them. Taking the old questions out would undo the approval of 14 approved specs, and their text would still be in the git history.
  - Revisit when: agents outside the app keep writing full questions in public documents or pull requests.
  - Source: feedback 2026-12-31 10:17 (option A)
- **The whole text of conversations goes to the personal repository. Attached files go up only when they are 10 MB or less. A deleted conversation stays in the backup and is hidden only from lists.** (2027-01-01)
  - Why: to read earlier conversations even when the Mac breaks. Before, a deleted conversation also left the backup, and a new computer with the same name and no conversations emptied it.
  - Revisit when: the backup repository passes 1 GB.
  - Source: spec 186
