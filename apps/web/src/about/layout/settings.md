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
  - **계정** (레일 아래 계정 단추. 설정 안에는 없습니다) — 앱에 로그인한 나. 이름 · 소속과 GitHub · 구글처럼 내 작업 정보를 이어 둡니다. 왼쪽 사이드바는 머리줄 「계정」과 목차(시작 준비 · 다른 컴퓨터의 프로젝트 · 연결)이고, 연결 절 맨 아래 「에이전트 계정」 줄이 설정 › 에이전트 › 계정으로 갑니다(12/1).
  - **에이전트** (설정 › 에이전트) — 하위 쪽 넷(12/1): 연결(MCP · 질문에 답할 AI) · 계정(Claude · Codex 계정, 대화 종류별 계정, 질문 답변용 키) · 권한(대화를 맡는 에이전트, 자동 검토) · 자동으로 하는 일(맥에서 하는 일 · 앱 피드백 · 상태 알리기 · 중앙 메모 · 알림). 왼쪽 목록의 「에이전트」 아래에 들여 쓴 하위 줄로 고릅니다.
  - **기기 관리** (설정 › 기기 관리) — 앱을 쓰는 컴퓨터들과 대화 · 기기 알림을 맡는 서버. 로그인 열쇠는 컴퓨터마다 따로 둡니다.
  - **기능** (설정 › 기능) — 끌 수 있는 기능(지금은 흐름)을 이 컴퓨터에서 켜고 끕니다. 줄을 누르면 그 기능의 설명과 상태를 봅니다. 꺼도 연구 파일은 남습니다.
  - **백업 · 동기화** (설정 › 백업, 설정 › 동기화) — 백업은 정해진 간격으로 저절로 하고(결과와 「지금 맞추기」만 보임), 동기화에서 기록 · 피드백 올리기, 저장소 받기, 앱 업데이트 확인의 간격을 고릅니다.
  - **업데이트** (설정 › 앱 기본정보) — 새 버전 받기와 업데이트 이력.
- **모양** (11/29) — 설정의 절은 모두 줄 카드 하나이고, 줄마다 「이름 + 한 줄 설명 + 오른쪽 값」입니다. 누르면 바로 적용되는 켬 · 끔은 모두 스위치이고, 「저장」을 눌러야 적용되는 창 안의 켬 · 끔만 체크 상자입니다. 명령 줄 · 동작 설명 같은 긴 글은 설정 화면이 아니라 [설정](#/about/settings) 쪽에 있습니다.
- **저장 위치** — 이 컴퓨터의 앱 설정 폴더 `~/.config/research-workspace/`의 `config.yaml`(켠 기능 `plugins:` 포함). 사본은 개인 저장소 `_settings/<컴퓨터>/`. 형식은 `docs/repo-format.md` §11.
- **자세히** — [설정](#/about/settings)

<!-- en -->
- **Definition**: your own things. The account opens from the account button below the rail, settings from the gear at the bottom of the rail.
- **Parts**
  - **Account** (the account button low on the rail; not inside Settings): you, signed in. Your name and affiliation and your own work information such as GitHub and Google are linked here. The left sidebar has the "Account" header and Contents (Getting started · Projects on your other computers · Connections), and the "Agent accounts" row at the bottom of Connections goes to Settings › Agents › Accounts (12/1).
  - **Agents** (Settings › Agents): four sub-pages (12/1): Connections (MCP, AI for questions) · Accounts (Claude and Codex accounts, account per conversation kind, keys for answering questions) · Permissions (agents for conversations, automatic review) · Automatic work (On this Mac, app feedback, status reports, central memo, notifications). Pick one from the indented rows under "Agents" in the left list.
  - **Devices** (Settings › Devices): the computers you use the app on, and the server that runs conversations and device notices. Sign-in keys stay on each computer.
  - **Features** (Settings › Features): turn features that can be turned off (now Flow) on or off on this computer. Open a row for its description and status. Turning one off leaves research files in place.
  - **Backup · sync** (Settings › Backup, Sync): backup runs by itself at a fixed interval (only its result and Sync now show), and Sync sets how often records and feedback are pushed, repositories are pulled and app updates are checked.
  - **Updates** (Settings › About the app): getting new versions, and the update history.
- **Shape** (11/29): every Settings section is one row card, and each row is a name, a one-line description and its value on the right. Every on/off that applies when you press it is a switch; only on/offs inside a dialog you confirm with Save are check boxes. Long text such as command lines and how things work is not on the Settings screen but in [Settings](#/about/settings) here in About.
- **Where it is stored**: this computer's app settings folder `~/.config/research-workspace/`, in `config.yaml` (including which features are on, `plugins:`). A copy goes to `_settings/<computer>/` in the personal repository. Format: `docs/repo-format.md` §11.
- **In detail**: [Settings](#/about/settings)
