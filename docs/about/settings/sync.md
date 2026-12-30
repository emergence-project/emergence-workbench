---
id: sync
card: feature
tier: core
status: done
definition: layout/settings
component: 동기화와 백업
title: { ko: 동기화, en: Sync }
goal:
  ko: 사용자는 기록 · 피드백 올리기, 저장소 받기, 앱 업데이트 확인을 항목마다 자동이나 수동으로 두고 간격을 고른다.
  en: The user sets pushing records and feedback, pulling repositories and checking for app updates to automatic or manual one by one, and chooses the intervals.
summary:
  ko: 설정 › 동기화에서 기록 · 피드백 올리기, 연구 저장소 · 라이브러리 받기, 앱 업데이트 확인을 항목마다 자동 스위치와 간격으로 고릅니다. 바꾸면 바로 적용됩니다. 새로 깐 앱은 앱 업데이트 확인이 처음에 꺼져(알림만) 있습니다.
  en: In Settings › Sync you set pushing records and feedback, pulling research repositories and the library, and checking for app updates, each with an Automatic switch and an interval. Changes apply at once. On a new install, the app update check starts off (notify only).
code: [apps/web/src/SyncSettings.tsx, apps/server/src/gitsync.ts, apps/server/src/routes/settings.ts, packages/core/src/sync-settings.ts]
---
<!-- ko -->
- 기록 · 피드백 올리기, 연구 저장소 · 라이브러리 받기, 앱 업데이트 확인을 항목마다 **자동** 스위치로 고릅니다. 끄면 수동입니다. 자동이면 간격 셋 가운데 하나나 **직접** 적은 값을 고릅니다: 올리기 30초 · 5분 · 30분 뒤, 받기 5 · 10 · 30분, 업데이트 10분 · 1시간 · 하루. 바꾸면 바로 적용됩니다.
- **올리기**는 기록이나 피드백을 쓰고 고른 시간이 지나면 올리고, 그 사이 더 쓰면 다시 셉니다. 수동이면 「지금 올리기」로만 올립니다. 안 올린 기록이 있으면 기록 탭에 「이 프로젝트의 안 올린 기록 n · 지금 올리기」가 보여, 자동이어도 바로 올릴 수 있습니다.
- **받기** 간격은 클라우드 에이전트의 답이 앱에 뜨는 간격입니다. 수동이면 프로젝트 정보 › 저장소의 「받기」로만 받습니다.
- **앱 업데이트 확인**은 자동이면 고른 간격마다 새 버전이 있는지만 보고, 있을 때만 받아 빌드해 둡니다. 언제 바꾸는지는 아래 줄이 정합니다. 수동이면 「알림만」입니다: 새 버전이 있으면 레일의 새 버전 버튼으로 알리기만 하고, 그 버튼이나 앱 기본정보의 「업데이트」를 누를 때만 받습니다. 줄 설명은 「자동이면 새 버전을 받아 둡니다. 끄면 알리기만 합니다.」입니다.
  - 새로 깐 앱은 이 항목이 처음에 꺼져(수동) 있고, 그 전부터 쓰던 앱은 자동 그대로입니다. 한 번 바꾸면 고른 값을 따릅니다(설정 파일 `config.yaml`의 `sync:`. 새 설치 표식 `firstRun`은 고쳐 쓰지 않습니다).
  - 설치 파일로 깐 앱에는 이 줄이 없고 늘 알림만입니다.
- **일하는 중에 새 버전으로 바꾸기**(12/30)는 받아 둔 새 버전으로 앱을 다시 켜는 때를 고릅니다: 준비되면 바로 · 30분마다 · 45분마다(처음 값) · 1시간마다 · 3시간마다 · 쉴 때만. 앱을 쓰지 않고 일하는 에이전트도 없으면 무엇을 골랐든 바로 바꿉니다. 「쉴 때만」을 고르면 새 버전이 오래 늦어질 수 있다고 알립니다. 앱 업데이트 확인을 끄면 고를 수 없습니다. 값은 서버 컴퓨터에 하나이고, 기다리는 규칙은 [앱 업데이트](#/about/settings/updates)에 있습니다.
- 관리자 앱이 아니면 피드백은 올리기 주기를 따르지 않고, 사용자가 「GitHub 이슈로 보내기」나 「피드백 파일로 보내기」를 누를 때만 관리자에게 갑니다([관리자 앱](#/about/settings/admin-app)).
### 목적
- 언제 올리고 받을지는 사람과 맥마다 다르고, 공개 배포에서는 앱이 저절로 바뀌는 것을 원하지 않는 사람도 있습니다.
### 의도
- 올리기 · 받기 · 업데이트 확인을 항목마다 자동과 수동, 간격으로 고르고, 새 설치는 앱을 저절로 바꾸지 않습니다.
### 종결 조건
- 사용자는 동기화 설정을 실제 연구에 쓴다.
- 사용자가 고른 간격대로 기록이 올라가고 저장소가 받아진다.
- 사용자가 업데이트 확인을 끄면 새 버전을 알리기만 하고 받지 않는다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 간격을 앱이 정하는 편이 낫다고 판단할 때.
### 지킬 것
- 설정을 바꾸면 바로 적용됩니다.
- 새로 깐 앱은 앱 업데이트 확인이 꺼진 채로 시작하고, 그 전부터 쓰던 앱은 그대로입니다.
- 새 설치 표식 `firstRun`은 고쳐 쓰지 않습니다.
- 관리자 앱이 아니면 피드백은 사용자가 「GitHub 이슈로 보내기」나 「피드백 파일로 보내기」를 누를 때만 관리자에게 갑니다.
### 결정
- **올리기 · 받기 · 업데이트를 수동 | 자동과 간격으로 고르고, 기록 위에 지금 올리기를 둔다.** (2026-10-19)
  - 출처: #184
- **피드백을 관리자에게 보내는 것은 사용자가 처음 한 번 누른 뒤에만 한다.** (2026-11-28)
  - 출처: #762
- **「수동 | 자동」 버튼을 자동 스위치로 바꾼다(설정의 켬 · 끔을 모두 스위치로).** (2026-11-29)
- **새로 설치한 앱은 업데이트를 저절로 받지 않고 새 버전을 알리기만 한다.** (2026-12-02)
  - 출처: #1003, 공개 배포 결정
- **일하는 중에 새 버전으로 바꾸는 간격은 사용자가 고르고, 쉬고 있으면 간격과 상관없이 바꾼다.** (2026-12-30)
  - 까닭: 일하는 중에 화면이 잠깐 끊겨도 되는 정도가 사람과 날마다 다르다.
  - 다시 볼 때: 고른 간격 때문에 새 버전이 며칠씩 늦어지는 일이 보일 때.
  - 출처: 명세 162 Q1, 사용자 결정

<!-- en -->
- Pushing records and feedback, pulling research repositories and the library, and checking for app updates each have an **Automatic** switch. Off means manual. When automatic, pick one of three intervals or a value the user types under **Custom**: push after 30 seconds · 5 minutes · 30 minutes, pull every 5 · 10 · 30 minutes, updates every 10 minutes · 1 hour · 1 day. Changes apply at once.
- **Push** pushes once the chosen time has passed after the user writes a record or feedback, and writing more in the meantime restarts the count. When manual, it pushes only with "Push now". When there are unpushed records, the Records tab shows "n unpushed records in this project · Push now", so the user can push at once even when automatic.
- The **pull** interval is how often answers from cloud agents show up in the app. When manual, it pulls only with "Pull" in Project info › Repository.
- **Checking for app updates**, when automatic, only checks for a new version at the chosen interval, and pulls and builds only when there is one. The row below sets when the app switches to it. When manual, it is "notify only": a new version is shown by the new-version button on the rail, and it is pulled only when the user presses that button or "Update" in About the app. The row description reads "When on, new versions are downloaded. When off, you are only notified."
  - On a new install this item starts off (manual); apps in use before stay automatic. Once the user changes it, their choice holds (`sync:` in the settings file `config.yaml`; the new-install mark `firstRun` is not rewritten).
  - An app installed from an installer has no such row and is always notify only.
- **Switch to a new version while working** (12/30) sets when the app restarts into a downloaded version: as soon as ready, every 30 minutes, every 45 minutes (the first value), every hour, every 3 hours, or only when idle. When the app is not in use and no agent is working, it switches at once whatever is chosen. With "Only when idle" the row warns that new versions may come much later. It cannot be chosen while the update check is off. There is one value, on the server computer, and the waiting rules are in [App updates](#/about/settings/updates).
- In an app that is not the admin app, feedback does not follow the push schedule; it goes to the administrator only when the user presses "Send as GitHub issue" or "Send feedback as file" ([Admin app](#/about/settings/admin-app)).
### Purpose
- When to push and pull differs by person and by Mac, and with a public release some people do not want the app to change by itself.
### Intent
- Choose automatic or manual and an interval for push, pull and update check one by one, and do not let a new install change the app by itself.
### Done when
- The user actually uses the Sync settings in their research.
- Records are pushed and repositories pulled at the intervals the user chose.
- When the user turns the update check off, the app only tells them about a new version and does not pull it.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better for the app to set the intervals.
### Keep
- A change applies at once.
- A new install starts with the app update check off, and apps in use before stay as they were.
- The new-install mark `firstRun` is not rewritten.
- In an app that is not the admin app, feedback goes to the administrator only when the user presses "Send as GitHub issue" or "Send feedback as file".
### Decisions
- **Push, pull and updates each get manual | automatic and an interval, with Push now above the records.** (2026-10-19)
  - Source: #184
- **Feedback is sent to the administrator only after the user presses the button the first time.** (2026-11-28)
  - Source: #762
- **The "Manual | Automatic" buttons become an Automatic switch (every on/off in Settings is a switch).** (2026-11-29)
- **A new install does not pull updates by itself and only tells the user about a new version.** (2026-12-02)
  - Source: #1003, public release decision
- **The user chooses the interval for switching to a new version while working, and when idle the app switches regardless of it.** (2026-12-30)
  - Why: how often a short break in the screen is acceptable while working differs by person and by day.
  - Revisit when: the chosen interval keeps new versions away for days.
  - Source: spec 162 Q1, user decision
