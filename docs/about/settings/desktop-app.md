---
id: desktop-app
card: feature
tier: core
status: done
definition: layout/settings
component: 앱 창
title: { ko: 앱으로 열기, en: Open as an app }
goal:
  ko: 사용자는 바탕화면 아이콘 하나로 앱을 자기 창에 열고, 창을 닫아도 서버와 에이전트 대화가 계속 돈다.
  en: The user opens the app in its own window from one desktop icon, and the server and agent conversations keep running when they close the window.
summary:
  ko: 바탕화면의 Emergence Workbench 아이콘으로 엽니다. 맥에 Rust가 있으면 크롬 대신 자기 창(Tauri)으로 열고, 창만 닫히고 서버는 계속 돕니다. 창 크기 · 자리와 마지막에 보던 화면을 기억합니다. Rust가 없으면 크롬의 전용 창으로 엽니다.
  en: Open it from the Emergence Workbench icon on the desktop. If the Mac has Rust, it opens in its own window (Tauri) instead of Chrome; closing the window leaves the server running. It remembers the window size and place and the last screen the user saw. Without Rust it opens in a dedicated Chrome window.
code: [apps/server/src/appKey.ts]
---
<!-- ko -->
- 바탕화면의 「Emergence Workbench」 아이콘으로 엽니다.
- 맥에 Rust가 있으면 설치가 이 앱을 크롬 대신 자기 창(Tauri)으로 만듭니다. 창만 닫히고 서버는 계속 돌며, 논문 · GitHub 같은 바깥 링크는 기본 브라우저로 엽니다.
- 창 크기 · 자리와 마지막에 보던 화면을 기억하고, 메뉴에서 설정(⌘,) · 업데이트 확인 · 새로 고침(⌘R)을 고릅니다.
- Rust가 없으면 크롬의 전용 창으로 엽니다.
### 목적
- 브라우저 탭으로 쓰면 앱이 다른 탭 사이에 묻히고, 탭을 닫으면 일하던 화면을 잃습니다.
### 의도
- 앱을 자기 창으로 열고, 창을 닫아도 서버는 계속 돌게 합니다.
### 종결 조건
- 사용자는 앱 창을 실제 연구에 쓴다.
- 사용자는 바탕화면 아이콘으로 앱을 열고, 다시 열면 마지막에 보던 화면이 뜬다.
- 사용자가 창을 닫아도 에이전트 대화가 계속 돈다.
### 범위 밖
- 정한 것이 아직 없습니다(12/7 바꿀 때 기록에서 찾지 못함).
### 중단 조건
- 사용자가 브라우저 탭으로 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 창을 닫아도 서버는 계속 돕니다.
- 바깥 링크는 기본 브라우저로 엽니다.
### 결정
- **크롬 대신 자기 창(Tauri)으로 연다.** (2026-10-30)
  - 출처: #328
- **맥 메뉴를 두고, 창 자리와 보던 화면을 기억한다.** (2026-10-30)
  - 출처: #329
- **Dock이 예전 크롬 창을 가리키면 새 창으로 돌린다.** (2026-10-30)
  - 출처: #333

<!-- en -->
- Open it from the "Emergence Workbench" icon on the desktop.
- If the Mac has Rust, the install makes this app its own window (Tauri) instead of Chrome. Closing the window leaves the server running, and outside links such as papers and GitHub open in the default browser.
- It remembers the window size and place and the last screen the user saw, and its menu has Settings (⌘,), Check for updates and Refresh (⌘R).
- Without Rust it opens in a dedicated Chrome window.
### Purpose
- As a browser tab the app gets lost among other tabs, and closing the tab loses the screen the user was working on.
### Intent
- Open the app in its own window, and keep the server running when the window closes.
### Done when
- The user actually uses the app window in their research.
- The user opens the app from the desktop icon, and when they open it again the last screen they saw shows.
- Agent conversations keep running when the user closes the window.
### Out of scope
- Nothing is set yet (no record found when this was converted on 12/7).
### Stop when
- The user decides it is better to use the app in a browser tab.
### Keep
- Closing the window leaves the server running.
- Outside links open in the default browser.
### Decisions
- **The app opens in its own window (Tauri) instead of Chrome.** (2026-10-30)
  - Source: #328
- **It gets a Mac menu and remembers the window place and the screen the user saw.** (2026-10-30)
  - Source: #329
- **If the Dock points at the old Chrome window, it is switched to the new window.** (2026-10-30)
  - Source: #333
