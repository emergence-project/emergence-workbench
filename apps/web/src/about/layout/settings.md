---
id: settings
kind: reference
title: { ko: 설정과 계정, en: Settings and account }
summary:
  ko: 앱에 로그인한 나와 앱 전체의 설정입니다. 설정의 많은 부분은 컴퓨터마다 따로이고, 일부는 개인 저장소를 거쳐 맞춥니다.
  en: You, signed in, and the settings for the whole app. Much of it is per computer, and some is kept in step through the personal repository.
---
<!-- ko -->
- **정의** — 나의 것. 계정은 레일 아래 계정 단추, 설정은 레일 맨 아래 톱니바퀴에서 엽니다.
- **하위 요소**
  - **계정** (레일 아래 계정 단추. 설정 안에는 없습니다) — 앱에 로그인한 나. 이름 · 소속과 GitHub · 구글처럼 내 작업 정보를 이어 둡니다. 왼쪽 사이드바는 머리줄 「계정」과 목차(시작 준비 · 다른 컴퓨터의 프로젝트 · 연결)이고, 연결 절 맨 아래 「에이전트 계정」 줄이 설정 › 에이전트 › 에이전트 계정과 기기관리으로 갑니다(12/1).
  - **에이전트** (설정 › 에이전트) — 하위 쪽 넷(12/1 시안 「에이전트 설정 탭 넷」): 에이전트 계정과 기기관리(기기별 계정 표 · API 키) · 대화 기본 설정(정하는 차례 · 대화 종류별 설정 · 중앙) · 권한과 자동화 범위(에이전트 · 자동으로 하는 일 · 알림) · 에이전트 도구와 연결(이 앱을 부르는 에이전트 · 터미널 세션). 왼쪽 목록의 「에이전트」 아래에 들여 쓴 하위 줄로 고릅니다.
  - **기기 관리** (설정 › 기기 관리) — 앱을 쓰는 컴퓨터들과 대화 · 기기 알림을 맡는 서버. 로그인 열쇠는 컴퓨터마다 따로 둡니다.
  - **기능** (설정 › 기능) — 끌 수 있는 기능(지금은 흐름 · 에이전트 제안)을 이 컴퓨터에서 켜고 끕니다. 줄을 누르면 그 기능의 설명과 상태를 봅니다. 꺼도 연구 파일은 남습니다. 새 설치에서는 둘 다 처음에 꺼져 있습니다(12/2, [본체와 확장](#/about/building/core-and-extensions)).
  - **백업 · 동기화** (설정 › 백업, 설정 › 동기화) — 백업은 정해진 간격으로 저절로 하고(결과와 「지금 맞추기」만 보임), 동기화에서 기록 · 피드백 올리기, 저장소 받기, 앱 업데이트 확인의 간격을 고릅니다.
  - **업데이트** (설정 › 앱 기본정보) — 새 버전 받기와 업데이트 이력.
  - **혼자 쓰기와 고급 설정** (12/2 사용자 결정, 만들 것) — 새로 설치하면 이 맥 한 대로 혼자 쓰는 모드로 시작하고, 서버 Mac · Tailscale · 다른 기기 계정 · 기기 관리는 설정 › 고급 › 「여러 기기로 쓰기」에 모아, 켜기 전에는 레일 · 사이드바 · 설정 첫 화면 · 에이전트 새 대화 줄에 보이지 않게 합니다. 이미 서버 · 기기 설정이 있는 맥은 업데이트 뒤 「여러 기기로 쓰기」가 켜진 채로 지금처럼 돕니다. 아직 만들지 않았습니다: 지금은 기기 관리가 설정 목록에 그대로 있고, 쓰지 않으면(서버를 정하지 않으면) 맥 한 대로 모든 기본 기능이 돕니다.
- **모양** (11/29) — 설정의 절은 모두 줄 카드 하나이고, 줄마다 「이름 + 한 줄 설명 + 오른쪽 값」입니다. 누르면 바로 적용되는 켬 · 끔은 모두 스위치이고, 「저장」을 눌러야 적용되는 창 안의 켬 · 끔만 체크 상자입니다. 명령 줄 · 동작 설명 같은 긴 글은 설정 화면이 아니라 [설정](#/about/settings) 쪽에 있습니다.
- **저장 위치** — 이 컴퓨터의 앱 설정 폴더 `~/.config/research-workspace/`의 `config.yaml`(켠 기능 `plugins:`, 새 설치 표식 `firstRun` 포함). 사본은 개인 저장소 `_settings/<컴퓨터>/`. 형식은 `docs/repo-format.md` §11.
- **자세히** — [설정](#/about/settings)

<!-- en -->
- **Definition**: your own things. The account opens from the account button below the rail, settings from the gear at the bottom of the rail.
- **Parts**
  - **Account** (the account button low on the rail; not inside Settings): you, signed in. Your name and affiliation and your own work information such as GitHub and Google are linked here. The left sidebar has the "Account" header and Contents (Getting started · Projects on your other computers · Connections), and the "Agent accounts" row at the bottom of Connections goes to Settings › Agents › Agent accounts and devices (12/1).
  - **Agents** (Settings › Agents): four sub-pages (12/1 mockup "four agent settings tabs"): Agent accounts and devices (the accounts-per-device table, API keys) · Conversation defaults (which value wins, settings per conversation kind, Central) · Permissions and automation (agents, automatic work, notifications) · Agent tools and connections (agents that call this app, terminal sessions). Pick one from the indented rows under "Agents" in the left list.
  - **Devices** (Settings › Devices): the computers you use the app on, and the server that runs conversations and device notices. Sign-in keys stay on each computer.
  - **Features** (Settings › Features): turn features that can be turned off (now Flow and Agent proposals) on or off on this computer. Open a row for its description and status. Turning one off leaves research files in place. On a new install both start turned off (12/2, [Core and extensions](#/about/building/core-and-extensions)).
  - **Backup · sync** (Settings › Backup, Sync): backup runs by itself at a fixed interval (only its result and Sync now show), and Sync sets how often records and feedback are pushed, repositories are pulled and app updates are checked.
  - **Updates** (Settings › About the app): getting new versions, and the update history.
  - **Single-Mac use and advanced settings** (user decision 12/2, to be built): a new install starts in a mode for one person on this one Mac, and the server Mac, Tailscale, accounts on other devices and device management move together under Settings › Advanced › "Use on several devices", hidden from the rail, sidebars, the first Settings page and the agents' new-conversation row until it is turned on. A Mac that already has server or device settings keeps working as now, with "Use on several devices" on after the update. Not built yet: Devices is still in the Settings list today, and as long as you leave it alone (no server chosen) every basic feature runs on one Mac.
- **Shape** (11/29): every Settings section is one row card, and each row is a name, a one-line description and its value on the right. Every on/off that applies when you press it is a switch; only on/offs inside a dialog you confirm with Save are check boxes. Long text such as command lines and how things work is not on the Settings screen but in [Settings](#/about/settings) here in About.
- **Where it is stored**: this computer's app settings folder `~/.config/research-workspace/`, in `config.yaml` (including which features are on, `plugins:`, and the new-install mark `firstRun`). A copy goes to `_settings/<computer>/` in the personal repository. Format: `docs/repo-format.md` §11.
- **In detail**: [Settings](#/about/settings)
