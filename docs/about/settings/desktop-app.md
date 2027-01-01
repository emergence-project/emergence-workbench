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
code: [apps/server/src/appKey.ts, apps/server/src/appKeyPage.ts, apps/web/src/UnlinkedDialog.tsx]
---
<!-- ko -->
- 바탕화면의 「Emergence Workbench」 아이콘으로 엽니다.
- 맥에 Rust가 있으면 설치가 이 앱을 크롬 대신 자기 창(Tauri)으로 만듭니다. 창만 닫히고 서버는 계속 돌며, 논문 · GitHub 같은 바깥 링크는 기본 브라우저로 엽니다.
- 창 크기 · 자리와 마지막에 보던 화면을 기억하고, 메뉴에서 설정(⌘,) · 업데이트 확인 · 새로 고침(⌘R)을 고릅니다.
- 창을 보고 있지 않을 때 대화가 나를 기다리면 맥 알림을 띄웁니다(12/25, [설정 › 알림](#/about/settings/automatic-work)). 화면에는 Tauri 플러그인 명령을 열지 않고, 앱의 명령 둘(허락 상태 · 알림 띄우기)만 이 컴퓨터 앱 서버(127.0.0.1의 그 포트)의 앱 화면에서 받습니다. 같은 서버의 `/api/` 아래 파일을 연 창 · 다른 컴퓨터의 서버 화면 · 다른 포트는 거절하고, 글을 자르고 1초에 하나까지만 띄운 뒤 창이 알림 플러그인을 부릅니다. 2026-12-25 전에 만든 창은 맥 알림을 띄우지 못하니 `pnpm desktop:build`로 새로 만들거나 새 설치 파일로 다시 설치합니다.
- Rust가 없으면 크롬의 전용 창으로 엽니다.
- **앱 열쇠**: 서버는 설정 폴더에 열쇠 하나를 만들어 두고, 화면을 연 브라우저 · 창 · 폰에 줍니다. 보통은 나눠 주기만 하고, 열쇠가 없는 요청도 받습니다. 앱 고치기 대화의 OS 격리를 켜면([대화 기본 설정](#/about/settings/conversation-defaults)의 「격리 켜기」) 열쇠를 새로 만들고, 그때부터 열쇠가 있는 요청만 받습니다.
  - 이어지지 않은 브라우저는 앱 아이콘이나 `pnpm app:open`으로, 폰은 지문이나 앱 비밀번호, 또는 [폰에서 보기](#/about/settings/phone)의 QR로 잇습니다. QR과 `pnpm app:open`의 주소에는 열쇠 대신 한 번만 쓰는 번호가 들어갑니다. 크롬에 앱으로 설치한 창이 끊기면 `pnpm app:open:chrome`으로 잇습니다.
  - 쓰던 창의 열쇠가 듣지 않게 되면 「앱과 연결이 끊겼습니다」 창이 한 번 뜨고, 그 창에 맞는 다시 잇는 법을 알립니다. 적던 글은 뒤에 그대로 남습니다. 열쇠를 다시 받으면 저절로 닫힙니다.
  - 열쇠 없이 새로 열면 다시 잇는 법만 적은 쪽이 보입니다. 설치한 앱에서는 명령 대신 앱을 다시 열라고 알립니다.
  - 2026-12-22 전에 만든 맥 앱 창은 열쇠를 건네지 못합니다. 다시 열어도 이어지지 않으니 `pnpm desktop:build`로 새로 만들거나 `pnpm app:open:chrome`으로 크롬에서 엽니다.
  - 이 컴퓨터의 브라우저는 열쇠를 이 앱의 포트에만 묶인 저장소에 둡니다. 쿠키에는 화면과 그림 · PDF · 받기만 읽는 값을 둡니다. 받기에는 연결된 저장소의 파일과 원고 묶음도 듭니다. 쿠키는 같은 컴퓨터의 다른 포트에도 가기 때문입니다. 폰의 쿠키에는 앱의 열쇠가 아니라 그 폰만의 열쇠가 들어 있고, 인증서가 있는 폰 주소에만 갑니다.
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
- 열쇠를 요구할 때는 열쇠도 읽는 값도 없는 요청에 화면을 주지 않고, 열쇠는 열쇠를 가진 요청에만 줍니다.
### 결정
- **크롬 대신 자기 창(Tauri)으로 연다.** (2026-10-30)
  - 출처: #328
- **맥 메뉴를 두고, 창 자리와 보던 화면을 기억한다.** (2026-10-30)
  - 출처: #329
- **Dock이 예전 크롬 창을 가리키면 새 창으로 돌린다.** (2026-10-30)
  - 출처: #333
- **저장소에서 돌리는 앱도 열쇠를 쓴다. 폰도 처음 한 번 QR로 열쇠를 받는다.** (2026-12-22)
  - 까닭: 격리 안의 명령이 앱에 시켜 격리 밖의 일을 하는 길을 막는다. 폰은 요청에 붙은 이름과 계정만 보고 받아, 다른 프로그램이 폰인 척할 수 있었다. 쓰던 기기가 갑자기 막히지 않게 먼저 나눠 주고 나중에 요구한다.
  - 다시 볼 때: 이어진 브라우저가 열쇠를 자주 잃을 때.
  - 출처: 명세 58, 사용자 결정 「네, QR로 바꿔」

<!-- en -->
- Open it from the "Emergence Workbench" icon on the desktop.
- If the Mac has Rust, the install makes this app its own window (Tauri) instead of Chrome. Closing the window leaves the server running, and outside links such as papers and GitHub open in the default browser.
- It remembers the window size and place and the last screen the user saw, and its menu has Settings (⌘,), Check for updates and Refresh (⌘R).
- When the window is not in view and a conversation waits for the user, it shows a Mac notification (12/25, [Settings › Notifications](#/about/settings/automatic-work)). It opens no Tauri plugin command to any page; it takes only two app commands (permission state, show a notification) from the app page of this computer's app server (127.0.0.1 on its port). It refuses them from a window showing a file under `/api/` of the same server, from another computer's server screen and from other ports, clamps the text and shows at most one a second, and then the window calls the notification plugin. A window built before 2026-12-25 cannot show Mac notifications; rebuild it with `pnpm desktop:build` or reinstall from a new installer.
- Without Rust it opens in a dedicated Chrome window.
- **App key**: the server makes one key in its settings folder and gives it to each browser, window and phone that opens a screen. Normally it only hands the key out and still accepts requests without it. When the isolation of app-fixing conversations is turned on (Turn on isolation in [Conversation defaults](#/about/settings/conversation-defaults)), it makes a new key and from then on accepts only requests that carry it.
  - A browser that is not linked yet is linked with the app icon or `pnpm app:open`, and a phone with a fingerprint, the app password or the QR code in [On your phone](#/about/settings/phone). The QR code and the `pnpm app:open` address carry a one-time code instead of the key. If a window installed from Chrome loses the link, `pnpm app:open:chrome` restores it.
  - When the key of a window in use stops working, the dialog "Disconnected from the app" appears once and says how to reconnect that window. What the user was writing stays behind it. It closes by itself when the window gets the key again.
  - A window opened without the key shows a page that only says how to reconnect. In the downloaded app it says to open the app again instead of showing commands.
  - A Mac app window built before 2026-12-22 cannot hand over the key. Opening it again does not reconnect it, so rebuild it with `pnpm desktop:build` or open the app in Chrome with `pnpm app:open:chrome`.
  - A browser on this computer keeps the key in storage tied to this app's port. The cookie holds only a value that reads the screen, pictures, PDFs and downloads (downloads include files and manuscript bundles of connected repositories), because a cookie also goes to other ports on the same computer. The phone's cookie holds that phone's own key, not the app key, and goes only to the phone address, which has a certificate.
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
- While the key is required, a request with neither the key nor the read-only value gets no screen, and only a request that carries the key gets the key.
### Decisions
- **The app opens in its own window (Tauri) instead of Chrome.** (2026-10-30)
  - Source: #328
- **It gets a Mac menu and remembers the window place and the screen the user saw.** (2026-10-30)
  - Source: #329
- **If the Dock points at the old Chrome window, it is switched to the new window.** (2026-10-30)
  - Source: #333
- **The app run from the repository uses a key too, and a phone gets the key once by QR code.** (2026-12-22)
  - Why: it closes the path where a sandboxed command asks the app to act outside the sandbox. The app recognized a phone only by the name and account written on the request, so another program could pose as one. The key is handed out first and required later, so devices in use are not cut off suddenly.
  - Revisit when: linked browsers often lose the key.
  - Source: spec 58, user decision
