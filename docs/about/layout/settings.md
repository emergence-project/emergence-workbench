---
id: settings
card: definition
tier: core
title: { ko: 앱 전체, en: The whole app }
summary:
  ko: 여러 연구를 한눈에 보고, 앱을 이 컴퓨터에서 운영하는 부분입니다. 홈 · 한 일 달력 · 계정 · 설정 · 동기화와 백업 · 업데이트 · 여러 기기 · 앱이 고쳐지는 길이 여기에 듭니다. 설정의 많은 부분은 컴퓨터마다 따로이고, 일부는 개인 저장소를 거쳐 맞춥니다.
  en: The part where the user sees all their research at a glance and run the app on this computer. Home, the activity calendar, the account, settings, sync and backup, updates, several devices and how the app gets fixed belong here. Much of the settings is per computer, and some is kept in step through the personal repository.
---
<!-- ko -->
- 앱 설정은 이 컴퓨터의 앱 설정 폴더 `~/.config/research-workspace/`의 `config.yaml`에 있습니다. 켠 기능 `plugins:`, 새 설치 표식 `firstRun`, 여러 기기로 쓰기 `multiDevice`도 여기에 있습니다. 사본은 개인 저장소의 `_settings/<컴퓨터>/`에 갑니다. 형식은 `docs/repo-format.md` §11입니다.
- 계정 · 여러 기기로 쓰기 · 백업 · 동기화가 무엇을 어느 저장소 · 서버로 보내고 로그인 열쇠를 어디에 두는지는 [저장소 · 서버 · 계정](#/about/building/repositories)에 한데 모았습니다.
### 목적
- 여러 연구를 한눈에 보고, 앱을 이 컴퓨터에서 운영합니다.
### 의도
- 사용자는 앱 자체도 쓰면서 고칩니다. 정본은 GitHub에 있고, 맥의 앱과 폴더는 그 사본입니다.
### 구성요소
- **홈과 프로젝트 목록** — 모든 프로젝트의 목록 · 카드, 홈 위젯, 시작 카드. 레일 맨 위의 홈에서 봅니다.
- **한 일 달력** — 한 주의 한 일 · 마감 · 일정과 어디에도 속하지 않는 메모. 홈의 위젯에서 봅니다.
- **내 차례** — 모든 프로젝트에서 사용자의 판단을 기다리는 것. 알림 종의 「모두 보기 ›」와 폰의 첫 화면에서 봅니다.
- **계정** — 앱에 로그인한 사용자와 그 작업 정보(이름 · 소속 · GitHub · 구글)의 연결. 레일 아래 계정 단추에서 봅니다.
- **설정** — 앱 기본정보와 화면 · 부품 모양처럼 앱 전체에 걸리는 값. 레일 맨 아래 톱니바퀴에서 봅니다. 목록은 네 묶음입니다: 일반(화면 · 알림 · 에이전트), 연구(확장 기능 · 문서 · 작업물 · 라이브러리), 저장과 기기(동기화 · 백업 · 저장 공간 · 여러 기기로 쓰기), 앱(앱 기본정보, 관리자 앱이면 관리자 · 개발자).
- **동기화와 백업** — 기록 · 피드백 올리기, 저장소 받기, `workbench/`와 앱 설정의 백업. 설정 › 동기화와 설정 › 백업에서 봅니다.
- **앱 업데이트** — 새 버전 받기, 쉴 때 다시 시작하기, 막힘 알림. 설정 › 앱 기본정보와 알림 종에서 봅니다.
- **여러 기기와 폰** — 서버 컴퓨터, 기기 목록, 폰에서 보기. 설정 › 여러 기기로 쓰기에서 봅니다.
- **앱 창** — 바탕화면 아이콘으로 여는 앱의 창. 바탕화면과 Dock에서 봅니다.
- **시작하기** — 처음 켠 사람을 첫 질문까지 안내하는 단계. 처음 켤 때와 설정 › 앱 기본정보에서 봅니다.
- **앱 문서** — 앱의 목표 · 명세 · 지침 · 기준 · 작업 기록과, 이 앱의 목적 · 동작 · 지킬 것 · 결정의 정본인 앱 소개. 레일의 앱 문서에서 봅니다.
- **앱이 고쳐지는 길** — 피드백 · 중앙 · 직접 대화가 앱을 고치고, 앱이 올리고 합치는 차례. 피드백 화면과 에이전트 화면에서 봅니다.
### 지킬 것
- 설정 화면의 켬 · 끔은 누르면 바로 적용되면 스위치이고, 「저장」을 눌러야 적용되는 창 안의 켬 · 끔만 체크 상자입니다.
- 설정 화면의 줄 설명은 한 줄입니다. 명령 줄과 동작 설명 같은 긴 글은 설정 화면이 아니라 이 소개에 둡니다.
- 계정에는 GitHub · 구글처럼 사용자의 작업 정보를 다루는 연결만 둡니다. 에이전트 계정은 설정 › 에이전트에서 다룹니다.
- 로그인 열쇠(GitHub · 구글)는 컴퓨터마다 따로 둡니다.
### 결정
- **계정을 설정의 한 부분이 아니라 레일 아래 계정 단추가 여는 한 페이지로 둔다.** (2026-11-19)
  - 출처: #470
- **화면은 왼쪽이 어디를, 오른쪽이 그것의 어느 면을 고르게 짠다. 왼쪽 레일과 왼쪽 사이드바는 장소를 골라 가운데를 바꾸고, 오른쪽 레일은 가운데에 열린 것의 면(에이전트 대화 · 정보 · 기록 · 수정 검토)을 골라 오른쪽 사이드바만 바꾼다. 두 레일은 모양이 같아도 단계가 다르다.** (2026-11-28)
  - 출처: #783
- **설정의 절을 「이름 + 한 줄 설명 + 값」 줄 카드 하나로 맞추고, 켬 · 끔을 모두 스위치로 한다(사용자 결정 「설정의 절 모양과 켬 · 끔 부품을 하나로」 안 A).** (2026-11-29)
- **계정에는 사용자의 작업 정보만 남기고, 에이전트 계정은 설정 › 에이전트로 옮긴다(사용자 결정).** (2026-12-01)
- **새 설치는 맥 한 대 혼자 쓰기로 시작하고, 여러 기기 칸은 설정 › 고급 › 여러 기기로 쓰기에 모은다.** (2026-12-02)
  - 출처: #979, 사용자 결정 「기본은 맥 한 대 혼자 쓰기」
- **「설정과 계정」 절을 앱 구성 › 앱 전체의 정의로 바꾼다(사용자 확정 목차).** (2026-12-07)
- **앱의 글을 레일의 「앱 문서」 한 화면에 모으고, 앱 소개를 그 안의 한 자리로 둔다(명세 133).** (2026-12-24)
  - 까닭: 목표 · 명세 · 지침 · 소개가 따로 있어 사용자가 앱이 어디로 가는지 한눈에 볼 수 없었다.
  - 다시 볼 때: 사용자가 이 화면 대신 파일을 바로 여는 일이 더 많을 때.
  - 출처: 명세 133, 사용자 승인
- **설정의 목록을 일반 · 연구 · 저장과 기기 · 앱 네 묶음으로 나누고, 항목 하나는 한 곳에만 둔다. 「기능」은 「확장 기능」, 「LaTeX」는 「문서」, 「라이브러리 관리」는 「라이브러리」로 부른다. 「고급」 묶음은 없앤다.** (2026-12-29)
  - 까닭: 항목 열몇 개가 한 줄로 이어지고 이름이 하는 일을 알리지 않아, 찾기 어려웠다.
  - 다시 볼 때: 한 묶음의 항목이 일곱을 넘을 때.
  - 출처: 명세 161, 사용자 결정 「구성부터 바꾸기」

<!-- en -->
- App settings are in `config.yaml` in this computer's app settings folder `~/.config/research-workspace/`. Which features are on (`plugins:`), the new-install mark `firstRun` and Use on several devices (`multiDevice`) are there too. A copy goes to `_settings/<computer>/` in the personal repository. Format: `docs/repo-format.md` §11.
- What the account, Use on several devices, backup and sync send to which repository or server, and where sign-in keys are kept, is gathered in [Repositories, servers and accounts](#/about/building/repositories).
### Purpose
- See all the user's research at a glance, and run the app on this computer.
### Intent
- The user uses the app and fixes it at the same time. The source of truth is on GitHub; the app and folders on the Mac are copies.
### Components
- **Home and project list** — the list and cards of all projects, the Home widgets and the start cards. Seen in Home at the top of the rail.
- **Activity calendar** — the week's work, deadlines and events, and memos that belong nowhere. Seen in the Home widgets.
- **Your turn** — what waits for the user's decision in all projects. Seen from "See all ›" in the notice bell and on the first phone screen.
- **Account** — the user, signed in, and the links to their work information (name, affiliation, GitHub, Google). Seen from the account button low on the rail.
- **Settings** — values for the whole app, such as About the app, Display and Component look. Seen from the gear at the bottom of the rail. The list has four groups: General (Display, Notifications, Agents), Research (Extensions, Documents, Outputs, Library), Storage and devices (Sync, Backup, Storage, Use on several devices) and App (About this app, and Admin and developer on an admin app).
- **Sync and backup** — pushing records and feedback, pulling repositories, and backing up `workbench/` and the app settings. Seen in Settings › Sync and Settings › Backup.
- **App updates** — getting new versions, restarting while idle, and the blocked-update notice. Seen in Settings › About the app and the notice bell.
- **Several devices and phone** — the server computer, the device list and On your phone. Seen in Settings › Use on several devices.
- **App window** — the window of the app the user opens from the desktop icon. Seen on the desktop and in the Dock.
- **Getting started** — the steps that guide a first user to a first question. Seen at first launch and in Settings › About the app.
- **App docs** — the app's goals, specs, guides, standards and work notes, and the About, the source of truth for its purpose, behavior, what to keep and decisions. Seen in App docs on the rail.
- **How the app gets fixed** — how feedback, Central and direct conversations fix the app, and how the app pushes and merges. Seen on the Feedback and Agents screens.
### Keep
- An on/off in Settings that applies when the user presses it is a switch. Only an on/off inside a dialog the user confirms with Save is a check box.
- A row description in Settings is one line. Long text, such as command lines and how things work, is in this About, not on the Settings screen.
- The account holds only links that handle the user's own work information, such as GitHub and Google. Agent accounts are in Settings › Agents.
- Sign-in keys (GitHub, Google) stay on each computer.
### Decisions
- **The account is one page opened by the account button low on the rail, not a part of Settings.** (2026-11-19)
  - Source: #470
- **The screen is laid out so that the left picks where and the right picks which view of it. The left rail and the left sidebar pick a place and change the middle; the right rail picks a view of what is open in the middle (agent conversation, Info, Records, Edit review) and changes only the right sidebar. The two rails look alike but sit at different levels.** (2026-11-28)
  - Source: #783
- **Every Settings section is one row card of "name + one-line description + value", and every on/off is a switch (user decision "one shape for Settings sections and on/off parts", option A).** (2026-11-29)
- **The account keeps only the user's work information, and agent accounts move to Settings › Agents (user decision).** (2026-12-01)
- **A new install starts as one computer on its own, and the several-device fields gather in Settings › Advanced › Use on several devices.** (2026-12-02)
  - Source: #979, user decision "by default one computer on its own"
- **The "Settings and account" section becomes the definition under App structure › The whole app (the table of contents the user settled).** (2026-12-07)
- **Gather the app's documents on one screen, App docs on the rail, with the About as one place in it (spec 133).** (2026-12-24)
  - Why: goals, specs, guides and the About were apart, so the user could not see at a glance where the app was going.
  - Revisit when: the user opens the files directly more often than this screen.
  - Source: spec 133, approved by the user
- **The settings list has four groups, General, Research, Storage and devices, and App, and each item is in one place only. Features is now Extensions, LaTeX is Documents and Library settings is Library. The Advanced group is gone.** (2026-12-29)
  - Why: over ten items ran in one list and their names did not say what they do, so they were hard to find.
  - Revisit when: when one group grows past seven items.
  - Source: spec 161, user decision
