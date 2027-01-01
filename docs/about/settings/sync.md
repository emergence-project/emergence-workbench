---
id: sync
card: feature
tier: core
status: done
definition: layout/settings
component: 동기화와 백업
title: { ko: 동기화, en: Sync }
goal:
  ko: 사용자는 기록 · 피드백 올리기와 저장소 받기를 항목마다 자동이나 수동으로 두고 간격을 고른다.
  en: The user sets pushing records and feedback and pulling repositories to automatic or manual one by one, and chooses the intervals.
summary:
  ko: 설정 › 동기화에서 기록 · 피드백 올리기, 연구 저장소 · 라이브러리 받기를 항목마다 자동 스위치와 간격으로 고릅니다. 바꾸면 바로 적용됩니다. 앱 업데이트의 설정은 앱 기본정보에 있습니다.
  en: In Settings › Sync you set pushing records and feedback, and pulling research repositories and the library, each with an Automatic switch and an interval. Changes apply at once. The app update settings are in About this app.
code: [apps/web/src/SyncSettings.tsx, apps/server/src/gitsync.ts, apps/server/src/routes/settings.ts, packages/core/src/sync-settings.ts]
---
<!-- ko -->
- 기록 · 피드백 올리기, 연구 저장소 · 라이브러리 받기를 항목마다 **자동** 스위치로 고릅니다. 끄면 수동입니다. 자동이면 스위치 옆의 알약에서 간격 셋 가운데 하나나 **직접 정하기**를 고릅니다. 직접 정하면 알약 앞에 수와 단위를 적는 칸이 보입니다: 올리기 30초 · 5분 · 30분 뒤, 받기 5 · 10 · 30분. 바꾸면 바로 적용됩니다.
- **올리기**는 기록이나 피드백을 쓰고 고른 시간이 지나면 올리고, 그 사이 더 쓰면 다시 셉니다. 수동이면 「지금 올리기」로만 올립니다. 안 올린 기록이 있으면 기록 탭에 「이 프로젝트의 안 올린 기록 n · 지금 올리기」가 보여, 자동이어도 바로 올릴 수 있습니다.
- **받기** 간격은 클라우드 에이전트의 답이 앱에 뜨는 간격입니다. 수동이면 프로젝트 정보 › 저장소의 「받기」로만 받습니다.
- 앱 업데이트 확인과 새 버전으로 바꾸는 간격은 설정 › 앱 기본정보에 있습니다(1/1, [업데이트 설정](#/about/settings/update-settings)).
- 관리자 앱이 아니면 피드백은 올리기 주기를 따르지 않고, 사용자가 「GitHub 이슈로 보내기」나 「피드백 파일로 보내기」를 누를 때만 관리자에게 갑니다([관리자 앱](#/about/settings/admin-app)).
### 목적
- 언제 올리고 받을지는 사람과 맥마다 다릅니다.
### 의도
- 올리기와 받기를 항목마다 자동과 수동, 간격으로 고릅니다.
### 종결 조건
- 사용자는 동기화 설정을 실제 연구에 쓴다.
- 사용자가 고른 간격대로 기록이 올라가고 저장소가 받아진다.
### 범위 밖
- 앱 업데이트를 받고 바꾸는 때는 앱 업데이트가 다룹니다.
### 중단 조건
- 사용자가 간격을 앱이 정하는 편이 낫다고 판단할 때.
### 지킬 것
- 설정을 바꾸면 바로 적용됩니다.
- 관리자 앱이 아니면 피드백은 사용자가 「GitHub 이슈로 보내기」나 「피드백 파일로 보내기」를 누를 때만 관리자에게 갑니다.
### 결정
- **올리기 · 받기 · 업데이트를 수동 | 자동과 간격으로 고르고, 기록 위에 지금 올리기를 둔다.** (2026-10-19)
  - 출처: #184
- **피드백을 관리자에게 보내는 것은 사용자가 처음 한 번 누른 뒤에만 한다.** (2026-11-28)
  - 출처: #762
- **「수동 | 자동」 버튼을 자동 스위치로 바꾼다(설정의 켬 · 끔을 모두 스위치로).** (2026-11-29)
- **동기화와 업데이트의 간격은 붙은 버튼 대신 알약 하나의 메뉴에서 고른다.** (2027-01-01)
  - 까닭: 사용자가 보기에 알약이 더 깔끔하다.
  - 다시 볼 때: 간격을 자주 바꿔 메뉴를 여는 일이 번거로울 때.
  - 출처: 명세 162 PR 4의 시안, 사용자 결정

<!-- en -->
- Pushing records and feedback, and pulling research repositories and the library, each have an **Automatic** switch. Off means manual. When automatic, the pill next to the switch offers three intervals and **Custom**. With Custom, a number and a unit to fill in show before the pill: push after 30 seconds · 5 minutes · 30 minutes, pull every 5 · 10 · 30 minutes. Changes apply at once.
- **Push** pushes once the chosen time has passed after the user writes a record or feedback, and writing more in the meantime restarts the count. When manual, it pushes only with "Push now". When there are unpushed records, the Records tab shows "n unpushed records in this project · Push now", so the user can push at once even when automatic.
- The **pull** interval is how often answers from cloud agents show up in the app. When manual, it pulls only with "Pull" in Project info › Repository.
- The app update check and the interval for switching to a new version are in Settings › About this app (1/1, [Update settings](#/about/settings/update-settings)).
- In an app that is not the admin app, feedback does not follow the push schedule; it goes to the administrator only when the user presses "Send as GitHub issue" or "Send feedback as file" ([Admin app](#/about/settings/admin-app)).
### Purpose
- When to push and pull differs by person and by Mac.
### Intent
- Choose automatic or manual and an interval for push and pull one by one.
### Done when
- The user actually uses the Sync settings in their research.
- Records are pushed and repositories pulled at the intervals the user chose.
### Out of scope
- When app updates are pulled and applied belongs to App updates.
### Stop when
- The user decides it is better for the app to set the intervals.
### Keep
- A change applies at once.
- In an app that is not the admin app, feedback goes to the administrator only when the user presses "Send as GitHub issue" or "Send feedback as file".
### Decisions
- **Push, pull and updates each get manual | automatic and an interval, with Push now above the records.** (2026-10-19)
  - Source: #184
- **Feedback is sent to the administrator only after the user presses the button the first time.** (2026-11-28)
  - Source: #762
- **The "Manual | Automatic" buttons become an Automatic switch (every on/off in Settings is a switch).** (2026-11-29)
- **The intervals of Sync and updates are chosen from the menu of one pill instead of joined buttons.** (2027-01-01)
  - Why: the user finds the pill cleaner.
  - Revisit when: intervals change often enough that opening a menu is a bother.
  - Source: the mockup of spec 162 PR 4, user decision
