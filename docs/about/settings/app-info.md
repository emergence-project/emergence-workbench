---
id: app-info
card: feature
tier: core
status: done
definition: layout/settings
component: 설정
title: { ko: 앱 기본정보, en: About the app }
goal:
  ko: 사용자는 지금 도는 앱의 버전 · 폴더 · 업데이트 이력을 한 자리에서 보고, 앱 코드를 고치는 작업 폴더를 실사용 앱 폴더와 나눈다.
  en: The user sees the running app's version, folders and update history in one place, and keeps the work folder where app code is edited apart from the live app folder.
summary:
  ko: 설정 › 앱 기본정보는 이름 · 지금 버전(업데이트 번호) · GitHub 정본 · 앱 폴더 · 작업 폴더 · 설정 파일 · 시작하기와 업데이트 이력을 보입니다. 작업 폴더를 적어 두면 중앙 대화와 앱 터미널이 거기서 시작합니다.
  en: Settings › About the app shows the name, the current version (update number), the GitHub source, the app folder, the work folder, the settings file, Getting started and the update history. With a work folder set, the central conversation and the app terminal start there.
code: [apps/web/src/SettingsPage.tsx, apps/web/src/InstallRow.tsx, apps/server/src/workFolder.ts, apps/server/src/routes/appFolders.ts, apps/server/src/routes/appVersion.ts, apps/server/src/routes/history.ts, apps/web/src/AppInfo.tsx]
---
<!-- ko -->
- 앱 기본정보는 이름, 지금 버전, GitHub 정본, 앱 폴더 · 작업 폴더, 설정 파일, 시작하기(다시 보기, [처음 켤 때](#/about/procedures/first-run))를 보입니다. 「앱 문서」 줄은 [앱 문서](#/about/settings/app-docs) 화면을 엽니다. 폰에서는 이 줄로 들어갑니다.
- **이 컴퓨터에 설치** 줄은 앱 아이콘 · Dock · 백그라운드 서비스가 있는지 봅니다. 빠진 것이 있으면 설치 명령 `zsh scripts/install.sh`와 「명령 복사」를 보입니다. 같은 명령이 Claude Code · Codex 등록도 하고, 된 것은 건너뜁니다. 터미널에 붙여 실행하면 할 일 목록을 먼저 보이고 묻습니다. Node 22는 nvm 등으로 깐 것도 찾고, pnpm은 Corepack으로 깝니다. 맥의 언어가 한국어가 아니면 영어로 알립니다.
- 버전은 업데이트 번호(#PR)와 날짜이고, 커밋은 툴팁에 있습니다. 커밋마다 세던 1.n 꼴 번호는 없습니다.
  - 설치 파일로 깐 앱은 「설치 파일로 깐 앱 · 만든 날 · 커밋」입니다. 릴리스로 낸 앱(build.json에 버전이 있음)은 앞에 릴리스 번호를 굵게 두고 날짜 · 커밋을 흐리게 보입니다(「0.4.0 · 설치 파일로 깐 앱 · 2026-12-14 · 2e8a68b」, 12/16). 시험 빌드는 번호가 없어 전과 같습니다.
- **앱 폴더**는 이 앱이 도는 git 저장소 폴더입니다. 자동 업데이트가 받는 곳이라 고치지 않습니다.
- **작업 폴더**는 이 컴퓨터에서 앱 코드를 고치는 폴더입니다. 실사용 앱을 아무도 고치지 않는 별도 clone에서 돌리는 맥에서 쓰고, 없어도 됩니다.
  - 작업 폴더는 절대 경로로 적고(이 컴퓨터의 `config.yaml` `workFolder`), 비우고 저장하면 지웁니다. 앱 폴더와 따로 받아 둔 git 저장소만 적을 수 있고, 앱은 그 폴더를 만들거나 옮기거나 지우지 않습니다.
  - 작업 폴더를 적어 두면 중앙 대화와 앱 터미널이 거기서 시작합니다(앱을 다시 켠 뒤). 적지 않았으면 「없음」이고 앱 폴더에서 시작합니다.
  - 적어 둔 폴더가 없어졌거나 git 저장소가 아니면 그 줄에 주황 점과 까닭(「폴더가 없습니다 · 앱 폴더에서 시작합니다」)이 보이고 앱 폴더로 물러섭니다.
  - 설치 파일로 깐 앱에는 앱 폴더 · 작업 폴더 줄이 없고, 예제 모드는 지어낸 앱 폴더를 보입니다. 맥 한 대를 옮기는 차례는 `docs/guides/mac-setup.ko.md` 「앱 폴더와 작업 폴더」에 있습니다.
- **업데이트 이력**은 업데이트 · 내용 · 소개 · 일시를 보입니다. 업데이트 칸은 PR 번호이고, PR 없이 올린 커밋만 커밋 글자입니다. 줄을 누르면 내용과 소개 전문이 펼쳐지고, 다시 누르면 접힙니다. PR 번호와 소개 링크는 그곳으로 갑니다.
- 업데이트 받기와 다시 시작은 [앱 업데이트](#/about/settings/updates)에 있습니다.
### 목적
- 지금 도는 앱이 어느 버전이고 어느 폴더에서 도는지 모르면, 앱을 고치거나 문제를 말할 때 어긋납니다.
### 의도
- 앱의 버전 · 폴더 · 이력을 한 자리에 모으고, 앱 코드를 고치는 폴더를 실사용 앱 폴더와 나눕니다.
### 종결 조건
- 사용자는 앱 기본정보를 실제 연구에 쓴다.
- 사용자는 업데이트 이력에서 한 업데이트의 내용과 소개 전문을 연다.
- 사용자가 작업 폴더를 적으면 중앙 대화와 앱 터미널이 그 폴더에서 시작한다.
### 범위 밖
- 앱은 작업 폴더를 만들거나 옮기거나 지우지 않습니다.
### 중단 조건
- 사용자가 버전과 폴더를 터미널에서 보는 편이 낫다고 판단할 때.
### 지킬 것
- 앱 폴더는 자동 업데이트가 받는 곳이라 고치지 않습니다.
- 작업 폴더는 앱 폴더와 따로 받아 둔 git 저장소만 받습니다.
- 작업 폴더가 없어지거나 git 저장소가 아니면 까닭을 보이고 앱 폴더로 물러섭니다.
- 버전은 업데이트 번호(#PR) 하나로 부릅니다.
### 결정
- **업데이트 이력을 한 줄 표로 두고, 줄을 누르면 전문을 보인다.** (2026-11-10)
  - 출처: #417
- **버전을 업데이트 번호(#PR) 하나로 통일하고 커밋마다 세던 1.n 번호를 없앤다.** (2026-12-01)
  - 출처: #906, 사용자 결정 「버전은 낱개 업데이트로」
- **실사용 앱 폴더와 작업 폴더를 나눌 수 있게 하고, 중앙 대화 · 앱 터미널이 작업 폴더에서 시작한다.** (2026-12-01)
  - 출처: #887
- **시작하기를 설정에서 다시 볼 수 있게 한다.** (2026-12-02)
  - 출처: #982

<!-- en -->
- About the app shows the name, the current version, the GitHub source, the app folder and the work folder, the settings file, and Getting started (Show again, [First launch](#/about/procedures/first-run)).
- **Install on this computer** (a row on this page) checks that the app icon, the Dock item and the background service are there. If something is missing, it shows the install command `zsh scripts/install.sh` and "Copy command". The same command also registers Claude Code and Codex, and skips what is done. Pasted into a terminal, it lists what it will do and asks first. It finds Node 22 installed with nvm and similar tools, and installs pnpm with Corepack. When the Mac's language is not Korean, it speaks English.
- The version is the update number (#PR) and its date; the commit is in the tooltip. There is no 1.n number counted per commit.
  - An app installed from an installer shows "Installed from an installer · build date · commit". A release build (build.json has a version) leads with the release number in bold and dims the date and commit ("0.4.0 · Installed from an installer · 2026-12-14 · 2e8a68b", 12/16). A test build has no number and looks as before.
- The **app folder** is the git repository folder this app runs from. Automatic updates pull into it, so do not edit it.
- The **work folder** is the folder where the user edits the app's code on this computer. Use it on a Mac that runs the live app from a separate clone that nobody edits. It is optional.
  - Write the work folder as an absolute path (`workFolder` in this computer's `config.yaml`); clearing it and saving removes it. Only a git repository cloned separately from the app folder is accepted, and the app never creates, moves or deletes that folder.
  - With a work folder set, the central conversation and the app terminal start there (after the app restarts). When none is set, it shows "None" and they start in the app folder.
  - If the folder is gone or is not a git repository, its row shows an orange dot and the reason ("Folder not found · starting in the app folder"), and the app falls back to the app folder.
  - An app installed from an installer has no app folder or work folder rows, and example mode shows a made-up app folder. The steps to move one computer are in `docs/guides/mac-setup.ko.md`, "App folder and work folder".
- The **update history** shows update, content, About and time. The update column is the PR number; only a commit pushed without a PR shows commit letters. Click a row to unfold its content and the full About text, and click again to fold it. PR numbers and About links go there.
- Getting updates and restarting are in [App updates](#/about/settings/updates). The App docs row opens [App docs](#/about/settings/app-docs); on the phone this row is the way in.
### Purpose
- If the user does not know which version runs and from which folder, things go wrong when they fix the app or report a problem.
### Intent
- Gather the app's version, folders and history in one place, and keep the folder where app code is edited apart from the live app folder.
### Done when
- The user actually uses About the app in their research.
- The user opens the content and full About text of an update in the update history.
- When the user sets a work folder, the central conversation and the app terminal start in it.
### Out of scope
- The app does not create, move or delete the work folder.
### Stop when
- The user decides it is better to read the version and folders in a terminal.
### Keep
- The app folder is where automatic updates pull, so do not edit it.
- The work folder accepts only a git repository cloned separately from the app folder.
- When the work folder is gone or is not a git repository, the app shows the reason and falls back to the app folder.
- The version is called by its update number (#PR) only.
### Decisions
- **The update history is a one-row table, and a row shows the full text when clicked.** (2026-11-10)
  - Source: #417
- **The version is the update number (#PR) only, and the 1.n number counted per commit is removed.** (2026-12-01)
  - Source: #906, user decision "versions as single updates"
- **The live app folder and the work folder can be separate, and the central conversation and the app terminal start in the work folder.** (2026-12-01)
  - Source: #887
- **Getting started can be shown again from Settings.** (2026-12-02)
  - Source: #982
