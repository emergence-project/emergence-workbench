---
id: multi-device
card: feature
tier: core
status: done
definition: layout/settings
component: 여러 기기와 폰
title: { ko: 여러 기기로 쓰기 스위치, en: Use on several devices switch }
goal:
  ko: 맥 한 대로 쓰는 사용자는 여러 기기 항목을 보지 않고, 여러 기기로 쓰는 사용자는 스위치 하나로 서버 컴퓨터 · 기기 목록 · 폰에서 보기를 켠다.
  en: If the user uses one computer, they never see the several-device items; if they use several devices, one switch turns on the server computer, the device list and On your phone.
summary:
  ko: 설정 › 여러 기기로 쓰기의 스위치 하나가 서버 컴퓨터 · 기기 목록 · 다른 기기의 계정 · 폰에서 보기 · 대화 도는 곳을 켜고 끕니다. 꺼져 있으면 이 항목들이 어디에도 보이지 않고, 동기화는 그대로입니다. 새 설치는 꺼짐으로 시작합니다.
  en: One switch in Settings › Use on several devices turns the server computer, the device list, accounts on other devices, On your phone and where a chat runs on and off. Off, none of these show anywhere, and sync stays. A new install starts with it off.
code: [apps/web/src/MultiDeviceSettings.tsx, apps/web/src/ElsewhereProjects.tsx, apps/server/src/multiDevice.ts, apps/server/src/routes/multiDevice.ts]
---
<!-- ko -->
- **여러 기기로 쓰기**는 설정의 「저장과 기기」 묶음에 있는 쪽이고, 맨 위가 스위치 하나입니다(옛 이름 「기기 관리」, 명세 161 전에는 설정 › 고급의 첫 쪽). 이 컴퓨터의 `config.yaml` `multiDevice`에 남습니다.
- 켜면 서버 컴퓨터(대화 · 기기 알림을 맡음), 기기 목록, 다른 기기의 계정, 새 대화의 「대화 도는 곳」, 상단바 서버 표시, 이 쪽 아래의 「폰에서 보기」와 「다른 컴퓨터의 프로젝트」 절이 생깁니다.
- 다른 컴퓨터에서 쓰던 프로젝트가 이 컴퓨터에 없으면 **다른 컴퓨터의 프로젝트** 절에 모두 보이고, 프로젝트마다 받기와 「모두 받기」가 있습니다. GitHub 주소가 없는 것은 받을 수 없어 단추 대신 어느 컴퓨터에 있는지를 적습니다. 새로 생긴 것은 알림 종의 소식이 알리고, 누르면 이 절로 옵니다([시작 카드](#/about/home/start-cards)). 여러 기기로 쓰기가 켜져 있을 때만 보입니다. 각 컴퓨터가 백업 때 개인 저장소에 프로젝트 이름 · GitHub 주소를 올리고, 앱 설정은 컴퓨터마다 따로 둡니다.
- 꺼져 있으면 이것들이 설정 첫 화면 · 사이드바 · 에이전트 계정 · 계정 · 새 대화 · 상단바 어디에도 보이지 않습니다. 동기화는 그대로입니다.
- 새 설치는 꺼짐, 업데이트 전부터 쓰던 맥은 켜짐으로 시작합니다. 서버를 정해 두었거나 폰에서 보기가 켜져 있으면 끌 수 없습니다.
- 켜져 있으면 맥에서는 그 아래에 「전원에 연결되어 있으면 잠자지 않기」 스위치가 있습니다. 처음에는 켜져 있습니다(12/29).
- 로그인 열쇠는 컴퓨터마다 따로 둡니다.
- 서버 컴퓨터 · 기기 목록 · 로그아웃 · 대화가 도는 곳의 자세한 동작과 차례는 [여러 기기로 쓰기](#/about/procedures/several-devices)에 있습니다. 폰에서 보기는 [폰에서 보기](#/about/settings/phone)에 있습니다.
### 목적
- 맥 한 대로 쓰는 사람에게 서버 · 기기 · 폰 항목은 쓸 일이 없는데 화면 곳곳에서 보입니다.
### 의도
- 기본은 맥 한 대 혼자 쓰기로 두고, 여러 기기 항목은 스위치 하나를 켠 사람에게만 보입니다.
### 종결 조건
- 사용자는 여러 기기로 쓰기 스위치를 실제 연구에 쓴다.
- 새로 설치한 사용자는 여러 기기 항목을 어디에서도 보지 않는다.
- 사용자가 스위치를 켜면 서버 컴퓨터 · 기기 목록 · 폰에서 보기가 생긴다.
### 범위 밖
- 스위치를 꺼도 동기화는 끄지 않습니다.
### 중단 조건
- 사용자가 여러 기기 항목을 늘 보이는 편이 낫다고 판단할 때.
### 지킬 것
- 꺼져 있으면 여러 기기 항목이 어디에도 보이지 않습니다.
- 서버를 정해 두었거나 폰에서 보기가 켜져 있으면 끌 수 없습니다.
- 업데이트 전부터 쓰던 맥은 켜짐으로 시작합니다.
- 로그인 열쇠는 컴퓨터마다 따로 둡니다.
### 결정
- **서버를 설정 안으로 옮긴다: 레일 아이콘을 빼고 설정 › 서버 › 기기로 둔다.** (2026-11-20)
  - 출처: #526
- **새 설치는 맥 한 대 혼자 쓰기로 시작하고, 여러 기기 항목은 설정 › 고급 › 여러 기기로 쓰기에 모은다.** (2026-12-02)
  - 출처: #979, 사용자 결정 「기본은 맥 한 대 혼자 쓰기」
- **다른 컴퓨터의 프로젝트 절은 여러 기기로 쓰기가 켜져 있을 때만 보인다.** (2026-12-02)
  - 출처: #979

<!-- en -->
- **Use on several devices** is a page in the Storage and devices group of Settings with one switch at the top (formerly Devices; before spec 161, the first page of Settings › Advanced). It is kept in `multiDevice` in this computer's `config.yaml`.
- On, it adds the server computer (which runs conversations and device notices), the device list, accounts on other devices, a new chat's "Where the chat runs", the server mark in the top bar and the On your phone and Projects on your other computers sections lower on this page.
- When projects the user used on other computers are missing here, they all show in the **Projects on your other computers** section, with Download for each project and "Download all". One without a GitHub address cannot be downloaded, so its row names the computer that has it instead of a button. News in the notice bell announces new ones and opens this section ([Start card](#/about/home/start-cards)). It shows only while Use on several devices is on. Each computer puts its project names and GitHub addresses in the personal repository when it backs up, and the app settings stay per computer.
- Off, none of these appear anywhere: the first Settings page, the sidebar, agent accounts, the Account page, a new chat or the top bar. Sync stays.
- It starts off on a new install and on for a Mac used before the update. It cannot be turned off while a server is set or On your phone is on.
- When it is on, a Mac shows the "Stay awake on power" switch below it. It starts on (12/29).
- Sign-in keys stay on each computer.
- How the server computer, the device list, sign-out and where a chat runs work, and the steps, are in [Use on several devices](#/about/procedures/several-devices). On your phone is in [On your phone](#/about/settings/phone).
### Purpose
- A person who uses one computer never needs the server, device and phone items, yet they show all over the screens.
### Intent
- By default the app is one computer on its own, and the several-device items show only to people who turn one switch on.
### Done when
- The user actually uses the Use on several devices switch in their research.
- A person who installs the app new sees the several-device items nowhere.
- When the user turns the switch on, the server computer, the device list and On your phone appear.
### Out of scope
- Turning the switch off does not turn sync off.
### Stop when
- The user decides it is better to always show the several-device items.
### Keep
- When off, the several-device items show nowhere.
- It cannot be turned off while a server is set or On your phone is on.
- A Mac used before the update starts with it on.
- Sign-in keys stay on each computer.
### Decisions
- **The server moves into Settings: the rail icon goes, and it becomes Settings › Server › Devices.** (2026-11-20)
  - Source: #526
- **A new install starts as one computer on its own, and the several-device items gather in Settings › Advanced › Use on several devices.** (2026-12-02)
  - Source: #979, user decision "by default one computer on its own"
- **The Projects on your other computers section shows only while Use on several devices is on.** (2026-12-02)
  - Source: #979
