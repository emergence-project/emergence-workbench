---
id: google-calendar
card: feature
tier: core
status: done
definition: layout/settings
component: 한 일 달력
title: { ko: 구글 캘린더 일정, en: Google Calendar events }
goal:
  ko: 사용자는 구글 캘린더의 일정을 한 일 달력에 겹쳐 보고, 연구와 일정을 한 주 안에서 함께 본다.
  en: The user sees their Google Calendar events overlaid on the activity calendar, with their research and their schedule in one week.
summary:
  ko: 계정 › 구글 › 구글 캘린더에 달력마다 「iCal 형식의 비공개 주소」를 넣으면, 그 일정이 한 일 달력에 무채색으로 겹쳐 보입니다. 읽기만 하고, 주소는 이 컴퓨터의 보안 저장소에만 둡니다.
  en: When the user adds each calendar's "Secret address in iCal format" under Account › Google › Google Calendar, its events are overlaid in neutral gray on the activity calendar. It is read only, and the address stays only in this computer's secure storage.
code: [apps/server/src/calendarFeeds.ts, apps/server/src/ical.ts, apps/web/src/CalendarFeedSettings.tsx, apps/web/src/WeekCalendar.tsx]
---
<!-- ko -->
- 달력은 앱 자기 일정(한 일 · 마감)이 기본입니다. 구글 캘린더 일정은 계정 › 구글 › 구글 캘린더에 달력마다 「iCal 형식의 비공개 주소」를 넣은 사람에게만 무채색으로 겹쳐 보입니다(읽기만).
- 주소가 없으면 달력에 「구글 캘린더 연결」이 있고, 누르면 주소를 넣는 창이 열립니다. 주소는 구글 캘린더 › 설정 › 내 캘린더의 설정 › 달력 › 캘린더 통합에 있습니다. 학교 · 회사(Workspace) 계정은 관리자가 막았을 수 있습니다.
- 계정의 구글 캘린더 줄에서 달력마다 주소를 추가 · 이름 수정 · 제거합니다. 이름만 바꿀 수 있고 주소는 그대로입니다. 로그인하지 않아도 되고, 구글 연결 상태를 읽지 못해도 이 줄은 보입니다. 추가와 제거에는 [앱 비밀번호](#/about/settings/agent-accounts)를 넣습니다.
- 주소는 이 컴퓨터의 보안 저장소(맥 키체인)에만 두고, 화면에는 달력 이름과 호스트만 다시 보입니다.
- 반복 일정(아주 오래전에 시작한 것도) · 종일 일정 · 다른 시간대의 일정은 이 컴퓨터 시각으로 펼쳐 적습니다. 여러 날에 걸친 일정은 시작한 날에 시각과 끝나는 날(~10/29)을 함께 적고, 나머지 날에는 제목만 옅게 잇습니다.
- 받지 못한 달력이 있으면 달력에 그 이름과 「주소 확인」이 보입니다.
- 예전에는 구글 계정 연결(캘린더 읽기 권한)로 일정을 받았습니다. 그래서 계정은 연결했는데 주소가 없으면 달력과 계정의 구글 캘린더 줄에 「구글 캘린더는 이제 비공개 주소로 봅니다 · 주소 추가」가 보입니다.
### 목적
- 연구 일정과 수업 · 회의 일정이 따로 있으면 한 주를 계획하기 어렵습니다.
### 의도
- 구글 캘린더 일정을 한 일 달력에 읽기만으로 겹쳐 보이고, 구글 계정에 민감한 권한을 묻지 않습니다.
### 종결 조건
- 사용자는 구글 캘린더 일정을 실제 연구에 쓴다.
- 사용자는 비공개 주소를 넣고 한 일 달력에서 그 달력의 일정을 본다.
- 사용자는 반복 · 종일 · 여러 날 일정을 이 컴퓨터 시각으로 바르게 본다.
### 범위 밖
- 일정을 만들고 고치는 것은 구글 캘린더에서 합니다. 앱은 읽기만 합니다.
- 구글 계정 연결로 캘린더를 읽지 않습니다.
### 중단 조건
- 사용자가 구글 캘린더를 따로 보는 편이 낫다고 판단할 때.
### 지킬 것
- 주소는 이 컴퓨터의 보안 저장소에만 두고, 화면에는 이름과 호스트만 보입니다.
- 앱은 구글 캘린더를 읽기만 합니다.
- 구글 연결 상태를 읽지 못해도 구글 캘린더 줄은 보입니다.
- 구글 달력 일정은 선택 확장 후보로 적혀 있습니다([본체와 확장](#/about/ext/core-and-extensions)). 아직 끌 수 없습니다.
### 결정
- **여러 날 일정이 되풀이되던 것을 고친다.** (2026-10-27)
  - 출처: #269
- **구글 캘린더를 iCal 비공개 주소로 읽는다. 구글 연결은 캘린더 권한을 묻지 않는다.** (2026-11-30)
  - 까닭: 공용 클라이언트를 구글 확인 없이 누구나 쓰게 하려고 민감한 캘린더 권한을 뺐다.
  - 출처: #869, 사용자 결정
- **달력 이름을 고치고, 오래된 반복 일정도 펼치고, 구글 상태를 못 읽어도 달력 줄을 보인다.** (2026-11-30)
  - 출처: #870

<!-- en -->
- The calendar shows the app's own items (work done, deadlines) by default. Google Calendar events are overlaid in neutral gray (read only) only after the user adds each calendar's "Secret address in iCal format" under Account › Google › Google Calendar.
- Without an address, the calendar shows "Connect Google Calendar", which opens the window to add one. The address is in Google Calendar › Settings › Settings for my calendars › the calendar › Integrate calendar. For a school or work (Workspace) account an administrator may have turned it off.
- In the Google Calendar row on the Account page the user adds, renames and removes an address for each calendar. Only the name can change; the address stays. The user does not need to sign in, and the row shows even when the Google connection state cannot be read. Adding and removing ask for the [app password](#/about/settings/agent-accounts).
- The address stays only in this computer's secure storage (the Mac keychain); the screen shows only the calendar's name and host again.
- Repeating events (even ones that started long ago), all-day events and events in other time zones are expanded in this computer's time. An event that spans several days shows its time and end day (~10/29) on its first day, and only its title, faint, on the other days.
- If a calendar could not be loaded, the calendar shows its name and "Check address".
- Events used to come through the Google account connection (calendar read access). So if Google is connected but no address is added, the calendar and the Google Calendar row on the Account page show "Google Calendar now uses a secret address · Add address".
### Purpose
- When the user's research schedule and their classes and meetings are apart, it is hard to plan a week.
### Intent
- Overlay Google Calendar events on the activity calendar, read only, without asking the Google account for a sensitive scope.
### Done when
- The user actually uses Google Calendar events in their research.
- The user adds a secret address and sees that calendar's events on the activity calendar.
- The user sees repeating, all-day and multi-day events correctly in this computer's time.
### Out of scope
- The user creates and edits events in Google Calendar. The app only reads.
- The Google account connection does not read the calendar.
### Stop when
- The user decides it is better to look at Google Calendar on its own.
### Keep
- The address stays only in this computer's secure storage, and the screen shows only the name and host.
- The app only reads Google Calendar.
- The Google Calendar row shows even when the Google connection state cannot be read.
- Google Calendar events are listed as a candidate optional extension ([Core and extensions](#/about/ext/core-and-extensions)). The user cannot turn them off yet.
### Decisions
- **Fix events spanning several days that repeated.** (2026-10-27)
  - Source: #269
- **Google Calendar is read through its secret iCal address, and the Google connection does not ask for calendar access.** (2026-11-30)
  - Why: the sensitive calendar scope was dropped so anyone can use the shared client without Google's review.
  - Source: #869, user decision
- **Calendars can be renamed, old repeating events are expanded, and the calendar row shows even when the Google state cannot be read.** (2026-11-30)
  - Source: #870
