---
id: project-list
card: feature
tier: core
status: done
definition: layout/settings
component: 홈과 프로젝트 목록
title: { ko: 프로젝트 목록, en: Project list }
goal:
  ko: 사용자는 모든 프로젝트를 한 목록에서 거르고, 어느 프로젝트에 확인할 것과 받을 것이 있는지 바로 안다.
  en: The user filters all their projects in one list and sees at once which projects have things to review or to pull.
summary:
  ko: 모든 프로젝트를 목록이나 카드로 보고, 진행 상태 · 유형으로 거르고, 확인할 것의 수를 보고, 진행 상태를 바꾸고, 끌어서 순서를 바꿉니다. 앱은 정한 간격마다 GitHub에서 받을 수 있는 것을 받고, 받지 못할 때만 알립니다.
  en: See every project as a list or as cards, filter by progress and type, see how much there is to review, change a project's progress status, and drag to reorder. At a set interval the app pulls from GitHub what it can, and speaks up only when it cannot.
code: [apps/web/src/HomePage.tsx, apps/web/src/HomeProjectCard.tsx, apps/web/src/homeData.ts, apps/web/src/RailProjects.tsx, apps/web/src/railDrag.ts]
was: [home/project-list-and-cards]
---
<!-- ko -->
- 프로젝트 목록은 **목록**(기본)과 **카드** 두 보기가 있고, 고른 보기를 기억합니다. 프로젝트를 누르면 그 프로젝트 첫 화면이 열립니다.
- 프로젝트마다 **유형**(처음에는 연구 · 업무, 유형 목록에서 더하고 이름을 고침), **분야**(개념노트 분류에서 고르는 태그 여러 개), **진행 상태**(진행 · 멈춤 · 완료)가 있습니다. 목록은 유형과 진행 상태로 거릅니다. 분야는 보이기만 합니다.
  - 홈 「프로젝트 목록」 위젯의 머리줄에서 거릅니다: 제목 옆 알약이 지금 고른 진행 상태와 그 수를 보이고, 누르면 다른 상태를 고릅니다. 유형은 오른쪽 필터 단추에서 고르고, 한 유형만 볼 때 단추에 불이 켜집니다. 목록과 카드는 머리줄의 ⋯에서 고릅니다.
  - 진행 상태는 줄이나 카드의 ⋯에서 바로 바꿉니다. 바꾸면 그 상태의 목록으로 옮겨 가고, 어디로 갔는지 알립니다.
  - 세 값은 프로젝트 첫 화면이나 정보 화면의 수정 창에서도 고르고, 이 컴퓨터의 설정에 남습니다. 개인 저장소 백업을 쓰면 다른 컴퓨터와 맞춰져 더 늦게 고친 쪽을 따릅니다. 예전 「업무」 태그는 유형 업무로, 나머지 태그는 분야로 읽습니다.
- **확인 필요**는 주황 수입니다. 목록에서는 이니셜 아이콘에, 카드에서는 이름 앞에 있습니다. 판단할 작업 · 에이전트 고침 · 에이전트가 물은 기록의 합이고, 레일의 수와 같습니다. 가리키면 내역이 나옵니다.
- **받지 못함**은 앱이 GitHub의 새 커밋을 저절로 받지 못할 때만 보입니다(12/28). 가리키면 까닭이 나오고, 누르면 설정 › 동기화가 열립니다.
  - 앱은 정한 간격(처음 10분, 설정 › 동기화)마다 GitHub를 확인해, 받을 수 있으면(빨리 감기만) 자동으로 받습니다. 진행 중인 프로젝트만 받습니다. 저절로 받을 수 있는 새 커밋은 홈에 표시하지 않습니다. 멈춤 · 완료인 프로젝트와, 받기를 수동으로 바꾼 앱에서는 설정 › 동기화에서 받습니다.
  - 받지 못하는 까닭은 셋입니다: 이 컴퓨터에도 올리지 않은 커밋이 있음, 이 컴퓨터의 변경과 같은 파일이 겹침, 폴더가 기본 브랜치에 있지 않음.
  - 폴더가 main 같은 기본 브랜치가 아닌 다른 브랜치(에이전트가 바꿔 둔 `claude/…` 등)에 있으면 새 커밋이 없어도 「받지 못함」이 뜨고, 자동으로 받기와 기록 올리기를 멈춥니다. 터미널에서 `git switch main`으로 돌려 놓으면 다시 됩니다.
- 그 프로젝트의 변경사항 쪽을 마지막으로 연 뒤 변경사항이 있으면, 카드에 최근 시각 대신 **변경사항 N**이 보입니다.
- 프로젝트를 끌어 순서를 바꿉니다. 목록 · 카드 · 레일이 같은 순서입니다.
### 목적
- 여러 연구를 함께 하면 어느 프로젝트에 사용자의 판단이 필요하고 어느 프로젝트가 GitHub보다 뒤처졌는지 놓칩니다.
### 의도
- 모든 프로젝트를 한 목록에 모아 유형과 진행 상태로 거르고, 확인할 것과 받을 것을 기호 하나로 봅니다.
### 종결 조건
- 사용자는 프로젝트 목록을 실제 연구에 쓴다.
- 사용자는 확인 필요의 수로 판단이 필요한 프로젝트를 바로 연다.
- 사용자는 다른 컴퓨터에서 올린 커밋을 손으로 받지 않아도 이 컴퓨터에서 본다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 프로젝트를 GitHub 화면이나 폴더에서 고르는 편이 낫다고 판단할 때.
### 지킬 것
- 자동으로 받기는 빨리 감기만 합니다. 합치기가 필요하면 받지 않고 까닭을 보입니다.
- 기본 브랜치가 아닌 폴더에서는 자동으로 받기와 기록 올리기를 멈춥니다. 그 브랜치로 올라간 기록은 다른 컴퓨터에서 보이지 않기 때문입니다.
- 확인 필요의 수는 레일의 수와 같습니다.
- 목록 · 카드 · 레일은 한 순서를 씁니다.
### 결정
- **저절로 도는 일(받기 · 올리기)은 진행 중인 프로젝트만 한다.** (2026-10-20)
  - 출처: #204
- **두 컴퓨터에서 쓸 때 main이 아닌 폴더를 알린다.** (2026-10-22)
- **저장소 쪽에서 버튼 하나로 동기화하고 main 브랜치로 돌린다.** (2026-10-28)
  - 출처: #282
- **소개 › 홈을 시작 카드 · 프로젝트 목록 · 등록과 제거 · 한 일 달력으로 나눈다.** (2026-11-30)
  - 출처: #814
- **프로젝트 카드를 카드 틀(여는 카드)로 맞춘다.** (2026-12-01)
  - 출처: #921, 「카드 통일」
- **홈에서 받기 단추(화살표)를 뺀다. 앱이 저절로 받지 못할 때만 「받지 못함」과 까닭을 보인다.** (2026-12-28)
  - 까닭: 진행 중인 프로젝트는 앱이 저절로 받고, 직접 받는 단추는 설정 › 저장소에 있다.
  - 다시 볼 때: 멈춤 · 완료인 프로젝트의 새 커밋을 홈에서 놓칠 때.
  - 출처: 사용자 결정 (12/28)
- **진행 상태는 줄 · 카드의 ⋯에서 바꾼다. 「상태」 칸과 기호 뜻을 없애고, 확인 필요는 수로 보인다.** (2026-12-28)
  - 까닭: 수정 창을 열지 않고 홈에서 바로 바꾸고, 「상태」 칸이 차지하던 폭을 프로젝트 이름에 쓴다.
  - 다시 볼 때: 여러 프로젝트의 상태를 한 번에 바꾸고 싶을 때.
  - 출처: 사용자 결정 (12/28)

<!-- en -->
- The project list has two views, **List** (default) and **Cards**, and it remembers the user's choice. Clicking a project opens its home screen.
- Each project has a **type** (Research and Work at first; more can be added and renamed in the type list), **fields** (several tags chosen from the concept note subjects) and a **progress status** (In progress · Paused · Done). The list filters by type and by progress status. Fields are only shown.
  - The header of the Project list widget on Home holds the filters. The pill next to the title shows the chosen progress status and its count; click it to choose another. The filter button on the right chooses the type and is lit while only one type is shown. List or Cards is chosen in ⋯ in the header.
  - The ⋯ on a row or a card changes the progress status directly. The project then moves to the list of that status, and a notice says where it went.
  - All three can also be chosen in the edit dialog on the project home screen or the info screen, and are kept in this computer's settings. With the personal repository backup they are matched across computers, and the later edit wins. An old "업무" (work) tag is read as type Work, and other tags are read as fields.
- **Needs review** is an orange count, on the initials square in the list and before the name on a card. It is the sum of tasks to decide, agent edits and agent questions; it is the same count as on the rail. Hover for the breakdown.
- **Not pulled** shows only when the app cannot pull new commits from GitHub on its own (12/28). Hover for the reason; click it to open Settings › Sync.
  - At the set interval (10 minutes at first, Settings › Sync) the app checks GitHub and pulls on its own when it can (fast-forward only). It pulls only active projects. Home shows no mark for new commits the app can pull on its own. For paused or finished projects, or when pulling is set to manual, pull in Settings › Sync.
  - There are three reasons for not pulling: this computer also has commits that are not pushed, the same files changed on this computer, or the folder is not on the default branch.
  - When the folder is on a branch other than the default one (such as a `claude/…` branch an agent switched to), "Not pulled" shows even without new commits, and automatic pulls and record pushes stop. Run `git switch main` in a terminal to resume.
- If anything changed since the user last opened that project's Changes page, the card shows **Changes N** in place of the last activity time.
- Drag a project to reorder. The list, the cards and the rail share the same order.
### Purpose
- When the user works on several projects, they miss which project needs their decision and which project is behind GitHub.
### Intent
- Gather all projects in one list, filter them by type and progress, and see what to review and what to pull with one mark.
### Done when
- The user actually uses the project list in their research.
- The user opens a project that needs a decision straight from its Needs review count.
- The user sees commits pushed from another computer on this computer without pulling them by hand.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to pick projects from the GitHub screens or the folders.
### Keep
- Automatic pulls are fast-forward only. When a merge is needed, the app does not pull and shows the reason.
- In a folder that is not on the default branch, automatic pulls and record pushes stop, because records pushed to that branch are not seen on the user's other computers.
- The Needs review count is the same as the rail count.
- The list, the cards and the rail use one order.
### Decisions
- **Background work (pulls and pushes) runs only for active projects.** (2026-10-20)
  - Source: #204
- **When the user uses two computers, the app tells them about a folder that is not on main.** (2026-10-22)
- **One button on the repository page syncs and switches back to the main branch.** (2026-10-28)
  - Source: #282
- **About › Home is split into start cards, project list, register and remove, and activity calendar.** (2026-11-30)
  - Source: #814
- **Project cards use the card frame (an opening card).** (2026-12-01)
  - Source: #921, "one card design"
- **The pull button (arrow) leaves Home. Home shows "Not pulled" with the reason only when the app cannot pull on its own.** (2026-12-28)
  - Why: the app pulls active projects on its own, and the button to pull by hand is in Settings › Repositories.
  - Revisit when: new commits of paused or finished projects are missed on Home.
  - Source: user decision (12/28)
- **The progress status is changed in ⋯ on a row or a card. The Status column and the legend are gone, and Needs review is a count.** (2026-12-28)
  - Why: the user changes it on Home without opening the edit dialog, and the width of the Status column goes to the project name.
  - Revisit when: the user wants to change the status of several projects at once.
  - Source: user decision (12/28)
