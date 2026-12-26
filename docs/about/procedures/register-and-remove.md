---
id: register-and-remove
title: { ko: 등록과 제거, en: Registering and removing }
summary:
  ko: 「＋ 프로젝트 등록」은 새로 만들기 · GitHub에서 · 이 컴퓨터 폴더 세 길이고, 「목록에서 제거」는 이 컴퓨터의 목록에서만 빼고 폴더와 저장소는 둡니다.
  en: Register project offers Start new, From GitHub and Folder on this computer; Remove from list only takes a project off this computer's list and keeps the folder and repository.
code: [apps/web/src/RegisterDialog.tsx, apps/web/src/projectRemove.tsx, apps/server/src/githubRepos.ts, apps/server/src/registry.ts, apps/server/src/registrySettings.ts, apps/web/src/api/register.ts, apps/server/src/clone.ts]
was: [home/register-and-remove]
---
<!-- ko -->
- 프로젝트 위젯 맨 아래의 「＋ 프로젝트 등록」(또는 레일의 ＋)에는 세 길이 있습니다. 목록 보기에서는 표의 마지막 줄, 카드 보기에서는 카드 아래 점선 한 줄이고, 프로젝트가 많아 위젯 안에서 내려도 그 자리에 고정입니다(12/6 사용자 결정 「등록 영역 위까지가 스크롤 영역」).
  - **새로 만들기**(처음 열면 이것)는 저장소 없이 시작합니다: 제목을 쓰고 만들 곳을 고르면 그 안에 제목 이름의 폴더를 만들고, git 저장소로 시작한 뒤(나중에 GitHub에 올릴 수 있게) workbench/를 만들어 등록합니다. GitHub 계정이 없어도 됩니다.
  - **GitHub에서**는 사용자의 GitHub 저장소 목록에서 찾아 고르면 이 컴퓨터로 받아 온 뒤 등록합니다(이미 등록한 것은 「등록됨」).
  - **이 컴퓨터 폴더**는 폴더 경로를 넣거나 「Finder에서 고르기」로 맥의 폴더 고르기 창에서 고릅니다(고르면 바로 확인). 받을 폴더도 같은 버튼으로 고릅니다.
  - 등록 카드는 「진행」 목록에만 있습니다(새 프로젝트는 진행으로 등록됩니다).
  - 시작하기의 ② 폴더 고르기(12/2)는 이 창을 「이 컴퓨터 폴더」로 열고 옆에 안내 카드를 띄웁니다. 그때는 workbench/ 만들기가 처음부터 켜져 있고, 이미 등록한 폴더를 고르면 「이 프로젝트로 하기」로 그 프로젝트를 씁니다(소개 › 홈 › 시작하기).
- GitHub 목록은 계정에서 앱으로 로그인한 GitHub 계정(열쇠는 이 컴퓨터의 보안 저장소에만), 아니면 이 컴퓨터에 이미 있는 gh · 키체인 로그인으로 읽습니다. 목록이 안 보이면 안내 줄의 「계정」에서 「GitHub로 로그인」을 하거나 GitHub 주소를 붙여 넣습니다. 구글 계정은 저장소가 아니라 캘린더 · 드라이브에만 씁니다.
- 프로젝트를 목록에서 빼려면 그 프로젝트의 **프로젝트 정보** 맨 아래 **목록에서 제거**를 씁니다(11/9). 이 컴퓨터의 목록에서만 빼고 폴더와 GitHub 저장소는 그대로 둡니다. 알림의 **되돌리기**를 누르면 성격 · 분야 · 색 · 순서까지 그대로 돌아옵니다. 뺀 줄은 이 컴퓨터의 앱 설정(config.yaml `removedResearches`)에 최근 10개까지 남아서(12/2), 알림이 사라지거나 앱을 다시 켠(자동 업데이트 포함) 뒤에도 「＋ 프로젝트 등록」 창의 첫 화면 맨 아래 **최근에 목록에서 뺀 프로젝트**에서 **되돌리기**로 같은 설정째 되돌리고 그 프로젝트를 엽니다. 뺀 것이 없으면 이 목록은 보이지 않습니다. 홈 카드보다 덜 눈에 띄는 등록 창 안에 둔 것은, 되돌리기가 필요한 때가 곧 그 폴더를 다시 등록하려는 때이기 때문입니다. 폴더를 찾을 수 없으면 줄에 「폴더 없음」이 붙고, 되돌리기는 까닭을 알리며 줄을 남깁니다(외장 디스크를 다시 꽂으면 됩니다). 같은 폴더를 「프로젝트 등록」으로 다시 등록하면 그 줄은 지워집니다. 연구 저장소의 파일은 바뀌지 않고, 다른 컴퓨터의 목록도 바뀌지 않습니다.
<!-- en -->
- The "＋ Register project" at the bottom of the Projects widget (or ＋ on the rail) offers three ways. In the list view it is the last row of the table, in the card view a dashed row under the cards, and it stays in place while the projects above it scroll inside the widget (12/6, user decision "scroll only above the register area").
  - **Start new** (shown first) needs no repository: type a title and choose a location, and the app makes a folder named after the title there, starts it as a git repository (so it can go to GitHub later), creates workbench/ and registers it. No GitHub account is needed.
  - **From GitHub** lets the user search and pick from their GitHub repositories; the app clones it to this computer and registers it (ones already registered show "Added").
  - **Folder on this computer** takes a folder path, or press "Choose in Finder" to pick it in the Mac folder dialog (it is checked right away). The clone folder has the same button.
  - The register card shows only in the "In progress" list (new projects are registered as in progress).
  - Choose a folder in First steps (12/2) opens this dialog on "Folder on this computer" with a guide card beside it. Creating workbench/ is then on from the start, and picking an already added folder uses that project with "Use this project" (About › Home › First steps).
- The GitHub list is read with the GitHub account signed in in the app on the Account page (the key stays only in this computer's secure store), or else with a gh or keychain login already on this computer. If the list does not show, follow "Account" in the hint line and press "Sign in with GitHub", or paste the GitHub address. The Google account is used only for Calendar and Drive, not for repositories.
- To take a project off the list, use **Remove from list** at the bottom of that project's **Project info** (11/9). It only takes the project off this computer's list; the folder and GitHub repository stay. **Undo** in the notice brings it back with its kind, fields, color and place. The removed entry stays in this computer's app settings (config.yaml `removedResearches`, the latest 10, 12/2), so even after the notice is gone or the app restarts (an automatic update included), **Undo** under **Recently removed from the list** at the bottom of the first step of the "＋ Register project" dialog brings it back with the same settings and opens it. The list does not show when nothing was removed. It sits inside the register dialog, less visible than the Home cards, because the user needs it exactly when they would register that folder again. If the folder cannot be found, the row says "Folder missing", and Undo tells the user why and keeps the row (plug the external disk back in). Registering the same folder again with Register project clears its row. No file in the project repository changes, and the user's other computers' lists do not change.
