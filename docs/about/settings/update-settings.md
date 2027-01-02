---
id: update-settings
card: feature
tier: core
status: done
definition: layout/settings
component: 앱 업데이트
title: { ko: 업데이트 설정, en: Update settings }
goal:
  ko: 사용자는 새 버전을 받는 곳에서 확인하는 간격, 일하는 중에 바꾸는 간격, 에이전트를 이어 갈지를 고른다.
  en: Where the user gets a new version, they also choose how often to check, how often to switch while working, and whether agents keep running.
summary:
  ko: 설정 › 앱 기본정보의 업데이트 카드에서 새 버전을 자동으로 받을지, 일하는 중에 얼마나 자주 바꿀지, 앱을 업데이트해도 에이전트가 하던 일을 계속할지를 고릅니다. 바꾸면 바로 적용됩니다.
  en: In the update card of Settings › About this app you choose whether new versions are pulled automatically, how often to switch while working, and whether agents keep working through updates. Changes apply at once.
code: [apps/web/src/AppUpdate.tsx, apps/web/src/SyncSettings.tsx, apps/server/src/routes/settings.ts, packages/core/src/sync-settings.ts]
---
<!-- ko -->
- 설정 줄은 설정 › 앱 기본정보의 업데이트 카드에서 새 버전을 받는 줄 아래에 있습니다(1/1). 새 버전의 내용이나 막는 파일의 목록이 보이면 그 목록 다음입니다. 바꾸면 바로 적용됩니다.
- **앱 업데이트 확인**은 자동이면 고른 간격(10분 · 1시간 · 하루 · 직접)마다 새 버전이 있는지만 보고, 있을 때만 받아 빌드해 둡니다. 끄면 「알림만」입니다: 새 버전이 있으면 레일의 새 버전 버튼으로 알리기만 하고, 그 버튼이나 「업데이트하고 다시 시작」을 누를 때만 받습니다.
- 새로 깐 앱은 확인이 처음에 꺼져 있고, 그 전부터 쓰던 앱은 자동 그대로입니다. 한 번 바꾸면 고른 값을 따릅니다(설정 파일 `config.yaml`의 `sync:`. 새 설치 표식 `firstRun`은 고쳐 쓰지 않습니다).
- **일하는 중에 새 버전으로 바꾸기**(12/30)는 받아 둔 새 버전으로 앱을 다시 켜는 때를 고릅니다: 준비되면 바로 · 30분마다 · 45분마다(처음 값) · 1시간마다 · 3시간마다 · 쉴 때만. 앱을 쓰지 않고 일하는 에이전트도 없으면 무엇을 골랐든 바로 바꿉니다. 「쉴 때만」을 고르면 새 버전이 오래 늦어질 수 있다고 알립니다. 앱 업데이트 확인을 끄면 고를 수 없습니다. 값은 서버 컴퓨터에 하나입니다.
- **업데이트 중 작업 유지**는 [에이전트 백그라운드 실행기](#/about/agents/restart-continue)의 스위치입니다. 앱을 업데이트하거나 다시 시작해도 에이전트가 하던 일을 계속합니다. 손으로 업데이트해도 앱은 다시 켜지므로 앱 업데이트 확인을 꺼도 고를 수 있습니다. 쓸 수 없는 앱(윈도우 · 예제 모드 · 서비스로 돌지 않는 앱 · 설정 폴더의 경로가 너무 긴 앱)에서는 까닭을 보이고 잠급니다.
- 설치 파일로 깐 앱은 늘 알림만이라 앞의 두 줄이 없습니다.
### 목적
- 새 버전을 언제 받고 언제 바꿔도 되는지는 사람과 날마다 다릅니다.
### 의도
- 새 버전을 받는 곳에 그 설정을 함께 두어, 한곳에서 보고 고릅니다.
### 종결 조건
- 사용자는 업데이트 설정을 실제 연구에 쓴다.
- 사용자가 업데이트 확인을 끄면 새 버전을 알리기만 하고 받지 않는다.
### 범위 밖
- 새 버전을 받고 바꾸는 일 자체는 [앱 업데이트](#/about/settings/updates)가 다룹니다.
### 중단 조건
- 사용자가 간격을 앱이 정하는 편이 낫다고 판단할 때.
### 지킬 것
- 설정을 바꾸면 바로 적용됩니다.
- 새로 깐 앱은 앱 업데이트 확인이 꺼진 채로 시작하고, 그 전부터 쓰던 앱은 그대로입니다.
- 새 설치 표식 `firstRun`은 고쳐 쓰지 않습니다.
- 앱 업데이트 확인을 꺼도 「업데이트 중 작업 유지」는 고를 수 있습니다.
### 결정
- **새로 설치한 앱은 업데이트를 저절로 받지 않고 새 버전을 알리기만 한다.** (2026-12-02)
  - 출처: #1003, 공개 배포 결정. 동기화에서 옮김
- **일하는 중에 새 버전으로 바꾸는 간격은 사용자가 고르고, 쉬고 있으면 간격과 상관없이 바꾼다.** (2026-12-30)
  - 까닭: 일하는 중에 화면이 잠깐 끊겨도 되는 정도가 사람과 날마다 다르다.
  - 다시 볼 때: 고른 간격 때문에 새 버전이 며칠씩 늦어지는 일이 보일 때.
  - 출처: 명세 162 Q1, 사용자 결정. 동기화에서 옮김
- **업데이트의 설정은 동기화가 아니라 앱 기본정보의 업데이트 카드에 모은다.** (2027-01-01)
  - 까닭: 새 버전을 받는 곳과 그 설정이 한곳에 있다.
  - 다시 볼 때: 업데이트의 설정이 늘어 카드 하나에서 읽기 어려울 때.
  - 출처: 명세 162 PR 4의 시안, 사용자 결정

<!-- en -->
- The rows are in the update card of Settings › About this app, under the row that gets a new version (1/1). When a list of what the new version brings or of blocking files shows, they come after it. Changes apply at once.
- **Check for app updates**, when automatic, only checks for a new version at the chosen interval (10 minutes, 1 hour, 1 day or Custom), and pulls and builds only when there is one. When off, it is "notify only": a new version is shown by the new-version button on the rail, and it is pulled only when the user presses that button or "Update and restart".
- On a new install the check starts off; apps in use before stay automatic. Once the user changes it, their choice holds (`sync:` in the settings file `config.yaml`; the new-install mark `firstRun` is not rewritten).
- **Switch to a new version while working** (12/30) sets when the app restarts into a downloaded version: as soon as ready, every 30 minutes, every 45 minutes (the first value), every hour, every 3 hours, or only when idle. When the app is not in use and no agent is working, it switches at once whatever is chosen. With "Only when idle" the row warns that new versions may come much later. It cannot be chosen while the update check is off. There is one value, on the server computer.
- **Keep agents working through updates** is the switch of the [agent background runner](#/about/agents/restart-continue). Agents carry on with what they were doing when the user updates or restarts the app. Updating by hand also restarts the app, so it can be chosen while the update check is off. Where it cannot be used (Windows, sample mode, an app not running as a service, a settings folder whose path is too long), the row shows why and is locked.
- An app installed from an installer is always notify only, so it does not have the first two rows.
### Purpose
- When a new version may be pulled and applied differs by person and by day.
### Intent
- Keep these settings where the user gets a new version, so they see and choose them in one place.
### Done when
- The user actually uses the update settings in their research.
- When the user turns the update check off, the app only tells them about a new version and does not pull it.
### Out of scope
- Pulling and applying a new version itself belongs to [App updates](#/about/settings/updates).
### Stop when
- The user decides it is better for the app to set the intervals.
### Keep
- A change applies at once.
- A new install starts with the app update check off, and apps in use before stay as they were.
- The new-install mark `firstRun` is not rewritten.
- "Keep agents working through updates" can be chosen while the update check is off.
### Decisions
- **A new install does not pull updates by itself and only tells the user about a new version.** (2026-12-02)
  - Source: #1003, public release decision. Moved from Sync
- **The user chooses the interval for switching to a new version while working, and when idle the app switches regardless of it.** (2026-12-30)
  - Why: how often a short break in the screen is acceptable while working differs by person and by day.
  - Revisit when: the chosen interval keeps new versions away for days.
  - Source: spec 162 Q1, user decision. Moved from Sync
- **The update settings are in the update card of About this app, not in Sync.** (2027-01-01)
  - Why: getting a new version and its settings are then in one place.
  - Revisit when: the update settings grow too many to read in one card.
  - Source: the mockup of spec 162 PR 4, user decision
