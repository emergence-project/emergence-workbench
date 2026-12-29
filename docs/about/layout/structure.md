---
id: structure
kind: reference
title: { ko: 전체 그림, en: The whole picture }
summary:
  ko: 앱은 프로젝트 · 라이브러리 · 에이전트 · 네트워킹 · 피드백 · 설정과 계정으로 짜여 있고, 한 창은 상단바 · 레일 · 왼쪽 사이드바 · 주 패널과 옆 패널 · 오른쪽 사이드바 · 오른쪽 레일로 나뉩니다.
  en: The app is made of projects, the library, agents, networking, feedback, and settings and account; one window is split into the top bar, rail, left sidebar, main and side panes, right sidebar and right rail.
figure: [DocMapFigure, ScreenAreasFigure]
was: [layout/areas]
---
<!-- ko -->
- **구성요소** — 아래 절마다 하나씩, 정의 · 하위 요소 · 저장 위치 · 자세한 설명이 있는 쪽을 적습니다.
  - 프로젝트에 속하는 것: [프로젝트](#/about/layout/project)
  - 모든 프로젝트가 함께 쓰는 것: [라이브러리](#/about/layout/library) · [에이전트](#/about/layout/agents) · [네트워킹](#/about/layout/networking) · [피드백](#/about/ext/feedback)
  - 사용자의 것: [설정과 계정](#/about/layout/settings)
  - 어디서나 쓰는 표시: [상태와 차례](#/about/layout/status)
- **창의 영역** — 둘째 그림은 프로젝트 화면의 구조입니다. 영역을 누르면 그 화면의 설명으로 갑니다. 왼쪽은 **어디**를, 오른쪽은 그것의 **어느 면**을 고릅니다(11/28).
  - 왼쪽 레일과 왼쪽 사이드바는 장소를 골라 가운데(주 패널 · 옆 패널)를 바꿉니다. 홈은 상단바 왼쪽 끝에 있습니다.
  - 오른쪽 레일은 가운데에 열린 것의 면을 골라 오른쪽 사이드바만 바꿉니다. 구분선 위의 에이전트 대화 · 정보는 모든 화면에 있고, 아래의 단추(기록 · 수정 검토 등)는 연 것에 따라 달라집니다(12/27). 위젯이 있는 첫 화면에서는 맨 아래에 「배치 고치기」가 있습니다.
  - 두 패널 단추는 탭 바 오른쪽 끝에 있고, 프로젝트 화면에만 있습니다.
  - 사이드바는 어느 화면에서나(에이전트 화면의 두 패널 포함) 맨 위가 머리줄 하나입니다: 왼쪽에 지금 장소나 패널의 이름(상단바에 이미 있으면 아이콘), 오른쪽에 다른 패널을 여는 보기 단추와 행동 단추(11/28 · 11/29). 왼쪽 사이드바는 어디서나 목록 · 목차 두 보기 단추를 늘 두고, 그 화면에 목차가 없으면 목차 단추가 흐립니다(11/30). 두 머리줄, 탭 바, 가운데 화면 맨 위 머리줄(소개 · 지식 목록 · 연 논문 · 피드백 등)는 높이가 같아(36px) 아래 선이 한 줄입니다(11/30). 목록을 담은 패널은 그 아래 둘째 줄(수 · 필터 · 정렬 · 선택)과 묶음 없는 목록 하나입니다.
  - 지식 · 논문 · 그림 · 네트워킹의 왼쪽 사이드바는 같은 차례입니다: 맨 위가 첫 화면 · 전체 보기 줄(네트워킹은 「모든 사람」)이고, 지식 · 논문 · 작업물은 첫 화면 · 목록(종류는 그 아래) · 분류 · 프로젝트의 차례와 이름이 같습니다(12/29). 찾기 입력란은 사이드바가 아니라 본문 맨 위에 둡니다(11/29).
  - 홈 · 에이전트 · 지식 · 논문 · 그림 · 네트워킹 · 공부 · 피드백 · 소개 · 설정 · 계정은 프로젝트 밖 화면이고, 이 가운데 에이전트 · 지식 · 논문 · 그림 · 네트워킹 · 공부 · 소개 · 설정 · 계정은 자기 왼쪽 사이드바가 있습니다.
- 화면마다의 모양(간격 · 배치 · 부품)은 [화면 기준](#/about/design)에서 다룹니다.

<!-- en -->
- **Components**: each section below takes one, with its definition, parts, where it is stored, and the part of this About that explains it in detail.
  - Inside a project: [Projects](#/about/layout/project)
  - Shared by all projects: [Library](#/about/layout/library) · [Agents](#/about/layout/agents) · [Networking](#/about/layout/networking) · [Feedback](#/about/ext/feedback)
  - The user's own: [Settings and account](#/about/layout/settings)
  - Marks used everywhere: [Status and turns](#/about/layout/status)
- **Window areas**: the second picture is the layout of the project screen; click an area to go to that screen's description. The left picks **where**, the right picks **which side** of it (11/28).
  - The left rail and left sidebar pick a place and change the middle (main pane and side pane). Home is at the left end of the top bar.
  - The right rail picks a view of what is open in the middle and changes only the right sidebar. The agent conversation and Info, above the divider, are on every screen; the buttons below it (Records, Edit review and so on) depend on what is open (12/27). Home screens with widgets have "Edit layout" at the bottom.
  - The Two panes button is at the right end of the tab bar, on project screens only.
  - Every sidebar, on any screen (the two panels of the Agents screen included), starts with one header row: the name of the current place or panel on the left (an icon when the top bar already shows the name), and on the right the view buttons that open the other panels and the action buttons (11/28 · 11/29). Every left sidebar always has the two view buttons, list and Contents, and Contents is faded when the screen has no outline (11/30). Both sidebar header rows, the tab bar and the header row at the top of the middle screen (About, the knowledge list, an open paper, Feedback and so on) are the same height (36px), so their bottom lines meet (11/30). A panel that holds a list has a second row below it (count · filter · sort · select) and one list without groups.
  - The left sidebars of Knowledge, Papers, Figures and Networking follow the same order: the top row is the home and see-all row ("All people" in Networking), and Knowledge, Papers and Outputs share the same order and names: home, list (kinds below it), subjects, projects (12/29). The search box is at the top of the page, not in the sidebar (11/29).
  - Home, Agents, Knowledge, Papers, Figures, Networking, Study, Feedback, About, Settings and Account are screens outside projects; of these, Agents, Knowledge, Papers, Figures, Networking, Study, About, Settings and Account have their own left sidebar.
- How each screen looks (spacing, layout, components) is covered in [Screen standards](#/about/design).
