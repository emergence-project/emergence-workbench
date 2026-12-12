---
id: admin-app
card: feature
tier: core
status: done
definition: layout/settings
component: 앱이 고쳐지는 길
title: { ko: 관리자 앱과 그 밖의 앱, en: Admin app and other apps }
goal:
  ko: 피드백을 관리자에게 보내기만 하는 사용자는 관리자만 쓰는 항목을 보지 않고, 피드백은 자기가 한 번 보내기를 누른 뒤에만 관리자에게 간다.
  en: If the user only sends feedback to the administrator, they never see the items only the administrator uses, and their feedback goes to the administrator only after they press send once.
summary:
  ko: 피드백을 직접 받아 처리하는 앱(개인 저장소가 있는 관리자의 맥)만 관리자 앱입니다. 그 밖의 앱에서는 앱 수정 대화 · 맡기기 · 앱 피드백 설정 · 앱 업데이트 확인 같은 관리자 항목이 보이지 않고, 피드백은 「관리자에게 보내기」를 한 번 누른 뒤로 관리자에게 갑니다.
  en: Only the app that receives and handles feedback itself (the administrator's Mac with the personal repository) is the admin app. Other apps do not show admin items such as app-fix conversations, delegating, app feedback settings and the app update check, and their feedback goes to the administrator after "Send to administrator" is pressed once.
code: [apps/server/src/feedbackRelay.ts, apps/web/src/SyncSettings.tsx, apps/web/src/AgentAutoSettings.tsx, apps/web/src/admin.ts]
---
<!-- ko -->
- 피드백을 직접 받아 처리하는 앱(개인 저장소가 있는 관리자의 맥)만 관리자 앱입니다.
- 피드백을 관리자에게 보내는 앱(설치 파일로 깐 앱 등)에서는 관리자만 쓰는 항목이 보이지 않습니다: 에이전트의 「앱 수정」 대화, 피드백의 「에이전트에게 맡기기」, 설정 › 에이전트의 앱 피드백 · 피드백 알림, 설정 › 동기화의 앱 업데이트 확인(앱 사본이 아닐 때).
- 그 밖의 앱에서 동기화의 첫 줄은 「기록 올리기」입니다. 피드백은 피드백 화면의 **관리자에게 보내기**를 한 번 누른 뒤로 올리기 주기를 따라 관리자에게 갑니다. 수동이면 그 버튼으로만 갑니다.
### 목적
- 앱을 내려받아 쓰는 사람에게 앱을 고치고 합치는 항목은 쓸 수 없는데도 보여 헷갈리게 합니다.
### 의도
- 피드백을 받아 고치는 앱 하나만 관리자 앱으로 두고, 그 밖의 앱은 피드백을 보내기만 합니다.
### 종결 조건
- 사용자는 관리자 앱과 그 밖의 앱의 구분을 실제 연구에 쓴다.
- 관리자 앱이 아닌 앱의 사용자는 앱 수정 대화와 앱 피드백 설정을 보지 않는다.
- 관리자 앱이 아닌 앱의 피드백은 사용자가 보내기를 누른 뒤에만 관리자에게 간다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 모든 앱이 앱을 고칠 수 있는 편이 낫다고 판단할 때.
### 지킬 것
- 관리자 앱이 아니면 피드백은 사용자가 「관리자에게 보내기」를 처음 한 번 누른 뒤에만 관리자에게 갑니다.
- 관리자 앱이 아니면 관리자만 쓰는 항목을 보이지 않습니다.
### 결정
- **다른 사람의 피드백을 관리자가 앱에서 바로 받거나 파일로 주고받는다.** (2026-11-08)
  - 출처: #380
- **피드백을 직접 받아 처리하는 앱만 관리자 앱으로 한다.** (2026-11-13)
- **관리자 앱이 아니면 관리자 기능(앱 수정 · 피드백 알림 · 앱 업데이트 확인)을 감춘다.** (2026-11-14)
  - 출처: #436
- **피드백은 「관리자에게 보내기」를 한 번 누른 뒤로 올리기 주기를 따른다.** (2026-11-27)
- **피드백을 관리자에게 보내는 것은 사용자가 처음 한 번 누른 뒤에만 하고, 개인정보 안내도 사실대로 적는다.** (2026-11-28)
  - 출처: #762

<!-- en -->
- Only the app that receives and handles feedback itself (the administrator's Mac with the personal repository) is the admin app.
- In an app that sends feedback to the administrator (an app installed from an installer, for example), the items only the administrator uses are hidden: the agents' "Fix the app" conversation, "Delegate to an agent" in feedback, App feedback and feedback notices in Settings › Agents, and the app update check in Settings › Sync (when it is not a copy of the app).
- In those other apps the first Sync row is "Push records". Feedback goes to the administrator on that schedule after the user presses **Send to administrator** on the Feedback screen once. When manual, it goes only with that button.
### Purpose
- For people who download and use the app, the items that fix and merge the app cannot be used, yet they show and confuse.
### Intent
- Only the one app that receives and fixes feedback is the admin app, and other apps only send feedback.
### Done when
- The user actually uses the split between the admin app and other apps in their research.
- A person using an app that is not the admin app does not see app-fix conversations or the app feedback settings.
- Feedback from an app that is not the admin app goes to the administrator only after the user presses send.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better that every app can fix the app.
### Keep
- In an app that is not the admin app, feedback goes to the administrator only after the user presses "Send to administrator" the first time.
- An app that is not the admin app does not show the items only the administrator uses.
### Decisions
- **The administrator gets other people's feedback straight from the app or by exchanging files.** (2026-11-08)
  - Source: #380
- **Only the app that receives and handles feedback itself is the admin app.** (2026-11-13)
- **An app that is not the admin app hides the admin features (app fixes, feedback notices, app update check).** (2026-11-14)
  - Source: #436
- **Feedback follows the push schedule after "Send to administrator" is pressed once.** (2026-11-27)
- **Feedback is sent to the administrator only after the user presses the button the first time, and the privacy note says what really happens.** (2026-11-28)
  - Source: #762
