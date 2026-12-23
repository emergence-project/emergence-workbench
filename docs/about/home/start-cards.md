---
id: start-cards
card: feature
tier: core
status: done
definition: layout/settings
component: 홈과 프로젝트 목록
title: { ko: 시작 카드, en: Start card }
goal:
  ko: 사용자는 홈에서 남은 시작 준비를 보고, 다른 컴퓨터에 새로 생긴 프로젝트를 알림으로 알아 한 번에 받아 등록한다.
  en: On Home the user sees the setup steps left, and learns from a notice about new projects on their other computers, which they download and register in one step.
summary:
  ko: 계정의 꼭 할 것이 남았으면 홈 맨 위에 「시작 준비」 카드가 보입니다. 다른 컴퓨터에 이 컴퓨터로 받을 수 있는 새 프로젝트가 생기면 홈이 아니라 알림 종의 새 소식으로 알리고, 누르면 계정의 「다른 컴퓨터의 프로젝트」에서 받습니다(설정 › 고급 › 여러 기기로 쓰기가 켜져 있을 때만).
  en: While required account steps are left, a "Getting started" card shows at the top of Home. A new project on another computer that can be downloaded here is announced as news in the notice bell, not on Home; a click opens "Projects on your other computers" in Account to download it (only while Settings › Advanced › Use on several devices is on).
code: [apps/web/src/SetupChecklist.tsx, apps/web/src/ElsewhereProjects.tsx, apps/web/src/elsewhereNews.ts, apps/server/src/accountSync.ts]
---
<!-- ko -->
- **시작 준비** 카드는 위젯이 아니라 홈 위젯 격자 위의 알림입니다. 계정의 꼭 할 것(커밋에 적힐 이름 · 사용자의 이름과 소속 · AI 연결 · 첫 프로젝트)이 남았을 때만 보이고, 남은 것을 적고 그 화면으로 갑니다.
- **다른 컴퓨터의 새 프로젝트**는 [알림 종](#/about/common/notices)의 새 소식 한 줄로 알립니다. 이 컴퓨터에 없고 GitHub 주소가 있어 받거나 등록할 수 있는 것만 알립니다. 하나면 컴퓨터와 프로젝트 이름을, 여럿이면 한 줄에 수와 이름들을 적습니다.
  - 읽은 프로젝트는 다시 알리지 않습니다. 예전 홈 카드를 ×로 닫아 둔 프로젝트도 읽은 것으로 봅니다.
  - GitHub 주소가 없는 프로젝트는 눌러도 할 일이 없어 알리지 않습니다. 그 컴퓨터에서 GitHub에 올리면 그때 알립니다.
- 소식을 누르면 계정의 **다른 컴퓨터의 프로젝트** 절로 갑니다. 이 컴퓨터에 없는 프로젝트가 모두 있고, 몇 개는 등록만 하면 되고 몇 개는 받아야 하는지 적습니다. 프로젝트마다 받기(받을 곳에 이미 있으면 등록)와 모두 등록 · 받기가 있고, 받을 것이 없으면 모두 받기 단추가 없습니다. GitHub 주소가 없는 줄은 어느 컴퓨터에 있는지와 받을 수 있게 하는 방법을 적습니다. 등록하면 바로 레일과 목록에 나옵니다. 하나가 안 되면 그 줄에 이유를 적고 나머지는 계속합니다.
  - 저장소에 `workbench/`를 올리지 않는 프로젝트는 개인 저장소 백업의 것을 가져오고, 백업에도 없으면 새로 만들지 않고 알립니다.
  - 목록은 각 컴퓨터가 개인 저장소에 올린 것입니다. 등록할 때 그 컴퓨터의 성격 · 분야 · 진행 상태 · 레일에 보이기 · 색도 가져옵니다. 그 뒤에도 한쪽에서 고치면 맞추기(설정 › 백업, 한 시간마다) 뒤 다른 컴퓨터가 더 늦게 고친 쪽을 따릅니다. 그래서 한 컴퓨터에서 완료로 바꾼 프로젝트가 다른 컴퓨터에서 진행으로 남지 않습니다.
- 여러 기기로 쓰기가 꺼진 맥(새 설치의 기본)에는 이 소식도, 계정의 그 절도, 시작 준비의 「다른 컴퓨터의 프로젝트」 안내도 없습니다.
### 목적
- 앱을 처음 받은 사람과 새 컴퓨터를 들인 사람은 무엇이 남았고 어느 프로젝트를 받아야 하는지 모릅니다.
### 의도
- 홈 맨 위에는 남은 시작 준비만 두고, 다른 컴퓨터에 새로 생긴 프로젝트는 할 수 있는 일이 있을 때만 소식으로 알려 계정에서 한 번에 받아 등록합니다.
### 종결 조건
- 사용자는 시작 카드를 실제 연구에 쓴다.
- 사용자는 새 컴퓨터에서 다른 컴퓨터의 프로젝트를 한 번에 받아 등록한다.
- 사용자가 한 컴퓨터에서 완료로 바꾼 프로젝트는 다른 컴퓨터에서도 완료로 보인다.
### 범위 밖
- 프로젝트를 GitHub에 올리는 일은 하지 않습니다. 그 프로젝트가 있는 컴퓨터에서 사용자가 올립니다.
### 중단 조건
- 사용자가 새 컴퓨터의 프로젝트를 손으로 받아 등록하는 편이 낫다고 판단할 때.
### 지킬 것
- 시작 준비 카드와 새 프로젝트 소식은 보일 것이 있을 때만 나옵니다.
- 눌러도 할 일이 없는 프로젝트는 소식으로 알리지 않습니다.
- 백업에도 없는 `workbench/`는 새로 만들지 않고 알립니다.
- 한 프로젝트가 실패해도 나머지는 계속 받습니다.
- 프로젝트 값(성격 · 분야 · 진행 상태 · 레일에 보이기 · 색)은 더 늦게 고친 컴퓨터를 따릅니다.
### 결정
- **새 컴퓨터에서 다른 컴퓨터의 프로젝트를 목록으로 보이고 받는다. 앱 설정은 컴퓨터마다 따로 둔다.** (2026-10-22)
  - 까닭: 다른 컴퓨터의 프로젝트 목록을 지우지 않으려고.
  - 출처: #236, #234
- **두 카드를 카드 틀의 알림 카드로 맞춘다.** (2026-12-01)
  - 출처: #921, 「카드 통일」
- **여러 기기로 쓰기가 꺼진 맥에는 다른 컴퓨터의 프로젝트 카드를 두지 않는다.** (2026-12-02)
  - 출처: #979
- **두 카드는 위젯이 아니라 홈 위젯 격자 위의 알림으로 둔다.** (2026-12-06)
  - 출처: #1065
- **다른 컴퓨터의 프로젝트 카드를 홈에서 빼고, 받을 수 있는 새 프로젝트만 알림 종의 새 소식으로 알린다.** (2026-12-23)
  - 까닭: 받을 수 없는 프로젝트 하나 때문에 홈에 「모두 받기 (0)」 카드가 남았다. 눌러서 할 일이 있는 것만 알린다.
  - 다시 볼 때: 읽은 소식의 프로젝트를 나중에 받으려다 못 찾는 일이 잦을 때.
  - 출처: 피드백, 사용자 결정

<!-- en -->
- The **Getting started** card is a notice above the Home widget grid, not a widget. It shows only while required steps on the Account page are left (name on commits · the user's name and affiliation · AI connection · first project). It lists what is left and opens that screen.
- **New projects on other computers** are announced as one news line in the [notice bell](#/about/common/notices). Only projects that are missing here and have a GitHub address, so that the user can download or register them, are announced. One project shows its computer and name; several share one line with the count and the names.
  - A project the user read about is not announced again. Projects on the earlier Home card that the user closed with × count as read.
  - A project without a GitHub address is not announced, because a click would lead to nothing to do. It is announced once it is put on GitHub from its computer.
- A click on the news opens the **Projects on your other computers** section in Account. It lists every project missing here and says how many only need registering and how many need downloading. There is Download for each project (Register when the folder is already there) and Register and download all; with nothing to download there is no such button. A row without a GitHub address says which computer has the project and how to make it downloadable. Registered projects appear on the rail and in the list right away. If one fails, its row says why and the rest continue.
  - For projects whose repository does not hold `workbench/`, it is taken from the personal repository backup. If the backup has none either, nothing is created and the row says so.
  - Each computer puts its list in the user's personal repository. Registering also brings that computer's kind, fields, progress status, rail visibility and color. Later changes on either side are followed after a sync (Settings › Backup, hourly): the computer that changed it last wins. So a project marked done on one computer does not stay active on another.
- On a Mac with Use on several devices off (the default on a new install) there is no such news, no such section in Account and no "Projects on your other computers" hint in Getting started.
### Purpose
- A person who just got the app, or who set up a new computer, does not know what is left and which projects to download.
### Intent
- Keep only the setup steps left at the top of Home. Announce new projects on other computers as news only when there is something to do, and download and register them in one step in Account.
### Done when
- The user actually uses the start card in their research.
- On a new computer the user downloads and registers the projects from their other computers in one step.
- A project the user marks done on one computer shows as done on their other computers.
### Out of scope
- The app does not put a project on GitHub. The user does that on the computer that has it.
### Stop when
- The user decides it is better to download and register projects on a new computer by hand.
### Keep
- The Getting started card and the new-project news show only when there is something to show.
- A project with nothing to do on a click is not announced.
- A `workbench/` that the backup does not have either is not created; the app says so.
- When one project fails, the rest still download.
- Project values (kind, fields, progress status, rail visibility, color) follow the computer that changed them last.
### Decisions
- **A new computer lists and downloads the projects from the user's other computers. App settings are kept per computer.** (2026-10-22)
  - Why: so that the project list of the other computers is not erased.
  - Source: #236, #234
- **Both cards use the card frame as notice cards.** (2026-12-01)
  - Source: #921, "one card design"
- **A Mac with Use on several devices off has no card for projects on other computers.** (2026-12-02)
  - Source: #979
- **The two cards are notices above the Home widget grid, not widgets.** (2026-12-06)
  - Source: #1065
- **The card for projects on other computers leaves Home, and only new projects that can be downloaded are announced as news in the notice bell.** (2026-12-23)
  - Why: one project that could not be downloaded kept a "Download all (0)" card on Home. Only what the user can act on is announced.
  - Revisit when: users often fail to find a project later after reading its news.
  - Source: feedback, the user's decision
