---
id: account-sync
card: feature
tier: core
status: done
definition: layout/settings
component: 계정
title: { ko: 설치판의 계정 동기화, en: Account sync for the installed app }
goal:
  ko: 설치 파일로 앱을 깐 사용자는 GitHub 로그인 하나로 여러 컴퓨터에서 같은 프로젝트 · 라이브러리 · 논문을 쓴다.
  en: If the user installed the app from an installer, one GitHub sign-in lets them use the same projects, library and papers on several computers.
summary:
  ko: 설치 파일로 깐 앱(윈도우 등)은 처음 켤 때 문서 폴더에 라이브러리와 논문 폴더를 만들고, 개인 저장소 대신 계정 동기화를 씁니다. GitHub로 로그인하면 이 컴퓨터의 프로젝트 · 라이브러리 · 논문 PDF를 사용자 계정의 비공개 저장소에 2분마다 올리고, 같은 계정의 다른 컴퓨터가 받습니다.
  en: An app installed from an installer (Windows and so on) creates the library and paper folders in the Documents folder at first launch, and uses account sync instead of a personal repository. After GitHub sign-in it pushes this computer's projects, library and paper PDFs to private repositories in the user's account every 2 minutes, and the user's other computers on the same account pull them.
code: [apps/web/src/AccountSyncRow.tsx, apps/server/src/accountSync.ts, apps/server/src/receiveInPlace.ts, apps/server/src/starter.ts, apps/web/src/AccountPage.tsx]
---
<!-- ko -->
- 설치 파일로 깐 앱(윈도우 등)은 처음 켤 때 문서 폴더의 EmergenceWorkbench 안에 공용 라이브러리와 논문 PDF 폴더를 만들고, 새 프로젝트도 그 안에 만듭니다.
- 새로 만든 라이브러리는 git 저장소로 시작하고, 첫 커밋에 틀의 파일을 담습니다. 이 컴퓨터에 git이 없으면 git 없이 만들고, 이미 있는 폴더는 git 저장소로 바꾸지 않습니다.
- git 이름이 비어 있으면 이 컴퓨터의 사용자 이름으로 적습니다(git 설정 파일은 고치지 않음). 그래서 커밋 이름 줄도 됨으로 보입니다.
- 설치판의 앱 기본정보에는 이 컴퓨터에 설치 줄이 없고, 앱 기본정보의 업데이트는 릴리스 쪽에서 새 설치 파일을 받으라고 안내합니다.
- 설치판에는 개인 저장소 줄 대신 **계정 동기화** 줄이 있습니다.
  - GitHub로 로그인하면 바로, 그다음은 2분마다 이 컴퓨터의 프로젝트(각 `workbench/`) · 공용 라이브러리 · 논문 PDF를 사용자 계정의 비공개 저장소에 올립니다. 저장소는 프로젝트마다 폴더 이름으로 하나, `emergence-workbench-library` · `-papers`, 설정과 프로젝트 목록을 두는 `-home`입니다.
  - 에이전트 대화의 글과 붙인 그림 · 파일(10MB 이하)은 10분마다 `-home`에 올립니다. 같은 계정으로 로그인한 새 컴퓨터는 보관함에서 그 대화를 읽고 이어 갑니다(무엇이 드는지는 [다른 컴퓨터의 대화](#/about/agents/other-computers)).
  - 같은 계정으로 로그인한 다른 컴퓨터는 처음 한 번 그 프로젝트를 모두 받아 등록하고, 라이브러리 · 논문 폴더는 그 자리에서 계정의 것으로 맞춥니다. 이 컴퓨터에서 고친 파일이 다르면 `이름.this-computer-날짜`로 옆에 남깁니다. 받는 사이에 저장한 글도 같습니다. 처음 받기나 올리기가 도중에 끊기면 다음에 처음부터 다시 합니다. 그 뒤 고친 것은 자동으로 받습니다.
  - 95MB가 넘는 파일은 GitHub가 받지 않아 이 컴퓨터에만 두고, 줄에 이름을 보입니다.
  - 논문 PDF를 두는 폴더가 클라우드(iCloud Drive, Google Drive 등)이면 논문은 빼고 맞춥니다. 그 폴더에 git 저장소를 만들지 않고, 다른 컴퓨터는 클라우드에서 받습니다(명세 172). GitHub에 이미 올라간 논문 저장소는 지우지 않습니다.
  - 설정 › 라이브러리에서 글을 「이 컴퓨터만」으로 고르면 라이브러리는 빼고 맞춥니다(`librarySync: off`).
  - 앱 설정 파일 `config.yaml`에 `librarySync: folder`를 적으면 라이브러리는 빼고 맞춥니다. 라이브러리를 iCloud Drive 같은 동기화 폴더에 둘 때 씁니다. 프로젝트 · 논문 · 설정은 그대로 맞춥니다. 이 값은 컴퓨터마다 따로이고, 화면에서 고르는 칸은 아직 없습니다.
  - 줄에는 마지막 동기화 때 · 한 일 · 오류와 「동기화하기」가 있습니다.
- 피드백은 계정 저장소가 아니라 앱 관리자에게 갑니다.
### 목적
- 설치 파일로 앱을 깐 사람은 개인 저장소나 터미널 없이 여러 컴퓨터를 맞추기 어렵습니다.
### 의도
- GitHub 로그인 하나로 사용자 계정의 비공개 저장소에 프로젝트 · 라이브러리 · 논문을 올리고, 같은 계정의 다른 컴퓨터가 받습니다.
### 종결 조건
- 사용자는 계정 동기화를 실제 연구에 쓴다.
- 사용자는 새 컴퓨터에서 같은 계정으로 로그인해 프로젝트 · 라이브러리 · 논문을 한 번에 받는다.
- 사용자가 두 컴퓨터에서 다르게 고친 파일은 덮어써지지 않고 옆에 남는다.
### 범위 밖
- 피드백은 계정 저장소에 올리지 않습니다. 앱 관리자에게 갑니다.
### 중단 조건
- 사용자가 설치판에서도 개인 저장소를 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 이미 있는 폴더는 git 저장소로 바꾸지 않습니다.
- git 설정 파일은 고치지 않습니다.
- 다르게 고친 파일은 덮어쓰지 않고 `이름.this-computer-날짜`로 옆에 남깁니다.
- 계정 저장소는 비공개입니다.
### 결정
- **윈도우 설치 파일로 계정 없이 시작한다.** (2026-11-08)
  - 출처: #378
- **설치판에서 GitHub로 로그인하면 같은 계정의 여러 컴퓨터가 같은 프로젝트 · 라이브러리 · 논문을 본다.** (2026-11-08)
  - 출처: #391
- **처음 만드는 라이브러리는 git 저장소로 시작한다.** (2026-12-01)
  - 까닭: 누가 쓴 문단인지 기록으로 가르려고.
- **git 아닌 라이브러리는 누를 때만 git 저장소로 시작하고, git 없는 맥에서 켤 때 남은 git 호출을 가린다.** (2026-12-01)
  - 출처: #919

<!-- en -->
- At first launch, an app installed from an installer (Windows and so on) creates the shared library and the paper PDF folder inside EmergenceWorkbench in the Documents folder, and creates new projects there too.
- A newly created library starts as a git repository, with the template files in its first commit. If this computer has no git, it is created without git, and an existing folder is never turned into a git repository.
- If the git name is empty, this computer's user name is used (the git settings file is not edited), so the commit name row shows as done too.
- On the installed app About the app has no Install on this computer row, and its Update tells the user to download a new installer from the releases page.
- Instead of the personal repository row, the installed app has an **Account sync** row, in Settings › Sync.
  - Right after GitHub sign-in, and every 2 minutes after that, it pushes this computer's projects (each `workbench/`), the shared library and the paper PDFs to private repositories in the user's account: one per project named after its folder, `emergence-workbench-library`, `-papers`, and `-home` for the settings and the project list.
  - The text of agent conversations, with attached pictures and files of 10 MB or less, goes to `-home` every 10 minutes. A new computer signed in to the same account reads those conversations in the archive and continues them (what goes up: [Conversations from your other computers](#/about/agents/other-computers)).
  - Another computer signed in to the same account downloads and registers all those projects once, and sets its library and paper folders to the account's copies in place. A file edited differently on this computer is kept beside it as `name.this-computer-date`. The same goes for text saved while it is being received. A first download or upload that was cut off starts over the next time. After that, changes are pulled automatically.
  - Files over 95 MB are not accepted by GitHub, so they stay on this computer and the row shows their names.
  - When the folder for paper PDFs is in a cloud (iCloud Drive, Google Drive and so on), papers are left out of the sync. No git repository is made in that folder, and other computers get the PDFs from the cloud (spec 172). A paper repository that is already on GitHub is not deleted.
  - When text is set to This computer only in Settings › Library, the library is left out of the sync (`librarySync: off`).
  - With `librarySync: folder` in the app settings file `config.yaml`, the library is left out of the sync. Use it when the library is in a synced folder such as iCloud Drive. Projects, papers and settings still sync. Each computer has its own value, and there is no control for it on screen yet.
  - The row shows the last sync time, what it did, errors, and "Sync now".
- Feedback goes to the app administrator, not to the account repositories.
### Purpose
- A person who installed the app from an installer finds it hard to keep several computers in step without a personal repository or a terminal.
### Intent
- With one GitHub sign-in, push projects, the library and papers to private repositories in the user's account, and let their other computers on the same account pull them.
### Done when
- The user actually uses account sync in their research.
- On a new computer the user signs in to the same account and gets their projects, library and papers in one step.
- A file edited differently on two computers is not overwritten; it stays beside the other.
### Out of scope
- Feedback is not pushed to the account repositories. It goes to the app administrator.
### Stop when
- The user decides it is better to use a personal repository on the installed app too.
### Keep
- An existing folder is never turned into a git repository.
- The git settings file is not edited.
- A file edited differently is not overwritten; it stays beside the other as `name.this-computer-date`.
- The account repositories are private.
### Decisions
- **Start from a Windows installer without an account.** (2026-11-08)
  - Source: #378
- **After GitHub sign-in on the installed app, the user's computers on the same account see the same projects, library and papers.** (2026-11-08)
  - Source: #391
- **A newly created library starts as a git repository.** (2026-12-01)
  - Why: to tell from the history who wrote which paragraph.
- **A library that is not git becomes a git repository only when the user clicks, and leftover git calls are hidden when the app starts on a Mac without git.** (2026-12-01)
  - Source: #919
