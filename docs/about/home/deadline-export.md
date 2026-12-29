---
id: deadline-export
card: feature
tier: core
status: done
definition: layout/settings
component: 한 일 달력
title: { ko: 마감 내보내기, en: Export deadlines }
goal:
  ko: 사용자는 모든 프로젝트의 할 일 마감을 달력 파일 하나로 받아 구글 캘린더에 넣는다.
  en: The user downloads the to-do deadlines of all projects as one calendar file and adds it to Google Calendar.
summary:
  ko: 홈에 보이는 프로젝트의 마감 있는 할 일을 모두 달력 파일(.ics)로 받습니다. 구글 캘린더에서 가져오고, 마감이 바뀌면 다시 내보내 가져옵니다. 파일은 이 컴퓨터에 받아지기만 합니다.
  en: Downloads every to-do with a deadline in the projects shown on Home as a calendar file (.ics). Import it in Google Calendar, and export again when deadlines change. The file is only downloaded to this computer.
code: [apps/server/src/deadlinesIcs.ts, apps/server/src/routes/deadlines.ts, apps/web/src/WeekCalendar.tsx]
---
<!-- ko -->
- 「마감 내보내기」는 한 일 달력 머리줄의 ⋯에 있고, 홈에 보이는 프로젝트의 마감 있는 할 일을 모두 달력 파일(.ics)로 받습니다. 마감마다 종일 일정 하나입니다. 마감이 하나도 없으면 흐립니다.
- 구글 캘린더 › 설정 › 가져오기 및 내보내기 › 가져오기에서 넣고, 마감이 바뀌면 다시 내보내 가져옵니다.
- 일정의 UID가 내보낼 때마다 같아서, 받는 달력이 같은 일정으로 알아볼 수 있습니다.
- 파일은 이 컴퓨터에 받아지기만 하고 어디로도 보내지 않습니다.
### 목적
- 할 일의 마감이 앱 안에만 있으면 평소 쓰는 달력에서 보이지 않습니다.
### 의도
- 마감을 구글 캘린더에 바로 쓰지 않고, 파일로 내보내 사용자가 가져옵니다.
### 종결 조건
- 사용자는 마감 내보내기를 실제 연구에 쓴다.
- 사용자는 내보낸 파일을 구글 캘린더에 가져와 마감을 본다.
- 사용자가 다시 내보내 가져와도 같은 마감이 같은 일정으로 남는다.
### 범위 밖
- 할 일 마감을 구글 캘린더에 바로 쓰지 않습니다. 쓰기 권한은 민감한 권한입니다.
### 중단 조건
- 사용자가 마감을 앱 안에서만 보는 편이 낫다고 판단할 때.
### 지킬 것
- 파일은 이 컴퓨터에 받아지기만 하고 어디로도 보내지 않습니다.
- 일정의 UID는 내보낼 때마다 같습니다.
### 결정
- **할 일 마감을 달력 파일로 내보내고, 구글 캘린더에서 가져와 넣는다.** (2026-11-30)
  - 까닭: 구글 캘린더 쓰기 권한은 민감한 권한이다.
  - 출처: #872

<!-- en -->
- "Export deadlines", in ⋯ in the header of the activity calendar, downloads every to-do with a deadline in the projects shown on Home as a calendar file (.ics), one all-day event per deadline. The item is dimmed when there are no deadlines.
- Add it in Google Calendar › Settings › Import & export › Import, and export again when deadlines change.
- Each event keeps the same UID on every export, so the receiving calendar can tell it is the same event.
- The file is only downloaded to this computer and sent nowhere.
### Purpose
- When to-do deadlines live only in the app, they do not show in the calendar the user uses every day.
### Intent
- Do not write deadlines to Google Calendar directly. Export them as a file, and the user imports it.
### Done when
- The user actually uses Export deadlines in their research.
- The user imports the exported file in Google Calendar and sees the deadlines.
- When the user exports and imports again, the same deadline stays the same event.
### Out of scope
- To-do deadlines are not written to Google Calendar directly. Write access is a sensitive scope.
### Stop when
- The user decides it is better to see deadlines only inside the app.
### Keep
- The file is only downloaded to this computer and sent nowhere.
- Each event keeps the same UID on every export.
### Decisions
- **To-do deadlines are exported as a calendar file and imported in Google Calendar.** (2026-11-30)
  - Why: write access to Google Calendar is a sensitive scope.
  - Source: #872
