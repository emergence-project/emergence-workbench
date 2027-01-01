---
id: google
card: feature
tier: core
status: done
definition: layout/settings
component: 계정
title: { ko: 구글 연결, en: Google connection }
goal:
  ko: 사용자는 단추 하나로 구글에 연결해 자기 이름 · 사진을 채우고, 화면 설정과 프로젝트 목록을 구글 드라이브에 보관한다.
  en: The user connects Google with one button to fill their name and picture, and keeps their screen settings and project list in Google Drive.
summary:
  ko: 계정의 구글(선택)은 내려받은 앱에 든 공용 클라이언트로 「구글에 연결」 하나로 끝납니다. 연결하면 구글 계정의 이름 · 이메일 · 사진으로 빈 칸을 채우고, 화면 설정과 프로젝트 목록, 넣은 달력 주소를 드라이브의 앱 전용 공간에 보관합니다. 연구 파일 내용은 보내지 않고, 캘린더 권한은 묻지 않습니다.
  en: Google (optional) on the Account page takes one "Connect Google" with the shared client built into the downloaded app. Connecting fills empty fields from the user's Google name, email and picture, and keeps their screen settings, project list and added calendar addresses in the app's own space in Drive. It sends no research file contents and asks for no calendar access.
code: [apps/web/src/GoogleSettings.tsx, apps/server/src/google.ts, apps/server/src/googleProfile.ts, apps/server/src/routes/google.ts, apps/web/src/api/google.ts, apps/web/src/googleClient.ts]
---
<!-- ko -->
- 내려받은 앱에는 관리자가 등록한 공용 클라이언트(데스크톱 앱)가 들어 있어, 「구글에 연결」 하나로 끝납니다. 화면에는 공용 클라이언트가 있다는 것만 오고, ID · 비밀값은 오지 않습니다.
- 사용자의 Google Cloud에서 만든 클라이언트는 「고급 설정 · 직접 만든 클라이언트」에서 추가 · 바꾸기 · 제거합니다. 직접 만든 것이 있으면 그것이 먼저이고, 지금 연결은 로그인한 클라이언트로 그대로 돕니다. 연결 · 연결 끊기 · 클라이언트를 바꿀 때 [앱 비밀번호](#/about/settings/agent-accounts)를 넣습니다.
- 공용 클라이언트가 없는 앱(저장소에서 돌리는 앱 등)은 처음 한 번 클라이언트를 만듭니다. 단계마다 Google Cloud의 그 쪽으로 가는 링크가 있고, 받은 JSON 파일을 고르면 끝납니다.
- 연결할 때 구글 계정의 이름 · 이메일 · 사진으로 사용자의 이름과 네트워킹 「내 페이지」의 빈 칸을 채웁니다. 적어 둔 값은 그대로이고, 채운 것은 구글 줄에 한 줄로 보입니다.
- 화면 설정과 프로젝트 목록을 구글 드라이브의 앱 전용 공간에 보관합니다. 이 보관은 설정 › 백업의 「구글 드라이브」 절에서 봅니다(명세 161). 로그인은 계정 › 로그인에서 합니다. 연구 파일 내용은 구글에 보내지 않습니다.
- 사용자가 넣은 달력의 비공개 주소도 그 공간에 두어 사용자의 컴퓨터끼리 맞춥니다(2027-01-01). 설정과 다른 파일에 두고, 백업 절에는 보이지 않습니다.
- 계정 연결은 캘린더를 읽지 않습니다. 구글이 「민감하지 않은」 범위로 보는 권한만 묻습니다. 캘린더 일정은 [구글 캘린더 일정](#/about/home/google-calendar)에서 비공개 주소로 봅니다.
- 구글의 열쇠는 이 컴퓨터에만 둡니다.
### 목적
- 구글 연결에 Google Cloud 클라이언트를 손수 만들어야 하면, 처음 받은 사람이 연결을 포기합니다.
### 의도
- 공용 클라이언트로 단추 하나에 연결하고, 민감한 권한은 묻지 않으며, 연구 파일 내용은 구글에 보내지 않습니다.
### 종결 조건
- 사용자는 구글 연결을 실제 연구에 쓴다.
- 사용자는 「구글에 연결」 하나로 연결하고 사용자의 이름 · 사진이 채워진 것을 본다.
- 사용자가 적어 둔 값은 연결한 뒤에도 그대로다.
### 범위 밖
- 연구 파일 내용은 구글에 보내지 않습니다.
- 계정 연결로 캘린더를 읽지 않습니다.
### 중단 조건
- 사용자가 구글 연결 없이 쓰는 편이 낫다고 판단할 때.
### 지킬 것
- 공용 클라이언트의 ID · 비밀값은 화면에 오지 않습니다.
- 구글이 「민감하지 않은」 범위로 보는 권한만 묻습니다.
- 구글 정보는 빈 칸만 채웁니다. 적어 둔 값을 덮어쓰지 않습니다.
- 구글의 열쇠는 이 컴퓨터에만 둡니다.
### 결정
- **구글 로그인으로 사용자의 이름 · 이메일 · 사진을 채우고 네트워킹에 연구자로 등록한다.** (2026-10-22)
  - 출처: #242
- **구글 연결을 단추 하나로 한다. 설치판에 공용 구글 클라이언트를 넣고, 직접 만든 클라이언트는 고급 설정에 둔다.** (2026-11-30)
  - 출처: #867
- **구글 연결은 캘린더 권한을 묻지 않는다.** (2026-11-30)
  - 까닭: 공용 클라이언트를 구글 확인 없이 누구나 쓰게 하려고.
  - 출처: #869, 사용자 결정

<!-- en -->
- The downloaded app contains a shared client (a desktop app) registered by the administrator, so one "Connect Google" is enough. The screen learns only that a shared client exists; its ID and secret never reach the screen.
- A client the user made in their own Google Cloud is added, changed and removed under "Advanced settings · Your own client". When the user has their own client it comes first, and the current connection keeps running on the client it signed in with. Connecting, disconnecting and changing the client ask for the [app password](#/about/settings/agent-accounts).
- An app without a shared client (an app run from the repository, for example) makes a client once. Each step has a link to that page in Google Cloud, and choosing the downloaded JSON file finishes it.
- On connecting, the user's Google name, email and picture fill the empty fields of their name and "My page" in Networking. Values the user already wrote stay, and what was filled shows as one line in the Google row.
- The user's screen settings and project list are kept in the app's own space in Google Drive. This is seen in the Google Drive section of Settings › Backup (spec 161); signing in is in Account › Sign-ins. Research file contents are never sent to Google.
- The secret addresses of calendars the user added are kept in that space too, to sync the user's computers (2027-01-01). They are in files of their own, not in the settings file, and do not show in the Backup section.
- The account connection does not read the calendar. It asks only for scopes Google treats as "not sensitive". Calendar events are seen through a secret address in [Google Calendar events](#/about/home/google-calendar).
- The Google key stays on this computer.
### Purpose
- If connecting Google needs a Google Cloud client made by hand, a person who just got the app gives up on it.
### Intent
- Connect with one button through the shared client, ask for no sensitive scope, and send no research file contents to Google.
### Done when
- The user actually uses the Google connection in their research.
- The user connects with one "Connect Google" and sees their name and picture filled in.
- Values the user wrote stay the same after they connect.
### Out of scope
- Research file contents are not sent to Google.
- The account connection does not read the calendar.
### Stop when
- The user decides it is better to use the app without Google.
### Keep
- The shared client's ID and secret never reach the screen.
- Only scopes Google treats as "not sensitive" are asked for.
- Google information fills only empty fields. It never overwrites values the user wrote.
- The Google key stays on this computer.
### Decisions
- **Google sign-in fills the user's name, email and picture and adds them to Networking as a researcher.** (2026-10-22)
  - Source: #242
- **Google connects with one button: the installed app has a shared Google client, and the user's own client goes under advanced settings.** (2026-11-30)
  - Source: #867
- **The Google connection does not ask for calendar access.** (2026-11-30)
  - Why: so anyone can use the shared client without Google's review.
  - Source: #869, user decision
