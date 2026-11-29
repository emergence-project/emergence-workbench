---
id: register-and-remove
title: { ko: 등록과 제거, en: Registering and removing }
summary:
  ko: 「＋ 프로젝트 등록」은 새로 만들기 · GitHub에서 · 이 컴퓨터 폴더 세 길이고, 「목록에서 제거」는 이 컴퓨터의 목록에서만 빼고 폴더와 저장소는 둡니다.
  en: Register project offers Start new, From GitHub and Folder on this computer; Remove from list only takes a project off this computer's list and keeps the folder and repository.
code: [apps/web/src/RegisterDialog.tsx, apps/web/src/projectRemove.tsx, apps/server/src/githubRepos.ts]
---
<!-- ko -->
- 카드 끝의 「＋ 프로젝트 등록」(또는 레일의 ＋)에는 세 길이 있습니다.
  - **새로 만들기**(처음 열면 이것)는 저장소 없이 시작합니다: 제목을 쓰고 만들 곳을 고르면 그 안에 제목 이름의 폴더를 만들고, git 저장소로 시작한 뒤(나중에 GitHub에 올릴 수 있게) workbench/를 만들어 등록합니다. GitHub 계정이 없어도 됩니다.
  - **GitHub에서**는 내 GitHub 저장소 목록에서 찾아 고르면 이 컴퓨터로 받아 온 뒤 등록합니다(이미 등록한 것은 「등록됨」).
  - **이 컴퓨터 폴더**는 폴더 경로를 넣거나 「Finder에서 고르기」로 맥의 폴더 고르기 창에서 고릅니다(고르면 바로 확인). 받을 폴더도 같은 버튼으로 고릅니다.
  - 등록 카드는 「진행」 목록에만 있습니다(새 프로젝트는 진행으로 등록됩니다).
- GitHub 목록은 계정에서 앱으로 로그인한 GitHub 계정(열쇠는 이 컴퓨터의 보안 저장소에만), 아니면 이 컴퓨터에 이미 있는 gh · 키체인 로그인으로 읽습니다. 목록이 안 보이면 안내 줄의 「계정」에서 「GitHub로 로그인」을 하거나 GitHub 주소를 붙여 넣습니다. 구글 계정은 저장소가 아니라 캘린더 · 드라이브에만 씁니다.
- 프로젝트를 목록에서 빼려면 그 프로젝트의 **프로젝트 정보** 맨 아래 **목록에서 제거**를 씁니다(11/9). 이 컴퓨터의 목록에서만 빼고 폴더와 GitHub 저장소는 그대로 둡니다. 알림의 **되돌리기**를 누르면 성격 · 분야 · 색 · 순서까지 그대로 돌아오고, 그 뒤에는 「프로젝트 등록」에서 그 폴더를 다시 등록합니다. 다른 컴퓨터의 목록은 바뀌지 않습니다.
<!-- en -->
- The "＋ Register project" at the end of the cards (or ＋ on the rail) offers three ways.
  - **Start new** (shown first) needs no repository: type a title and choose a location, and the app makes a folder named after the title there, starts it as a git repository (so it can go to GitHub later), creates workbench/ and registers it. No GitHub account is needed.
  - **From GitHub** lets you search and pick from your GitHub repositories; the app clones it to this computer and registers it (ones already registered show "Registered").
  - **Folder on this computer** takes a folder path, or press "Choose in Finder" to pick it in the Mac folder dialog (it is checked right away). The clone folder has the same button.
  - The register card shows only in the "In progress" list (new projects are registered as in progress).
- The GitHub list is read with the GitHub account signed in in the app on the Account page (the key stays only in this computer's secure store), or else with a gh or keychain login already on this computer. If the list does not show, follow "Account" in the hint line and press "Sign in with GitHub", or paste the GitHub address. The Google account is used only for Calendar and Drive, not for repositories.
- To take a project off the list, use **Remove from list** at the bottom of that project's **Project info** (11/9). It only takes the project off this computer's list; the folder and GitHub repository stay. **Undo** in the notice brings it back with its kind, fields, color and place; after that, register the folder again with Register project. Your other computers' lists do not change.
