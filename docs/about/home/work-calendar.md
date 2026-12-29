---
id: work-calendar
card: feature
tier: core
status: done
definition: layout/settings
component: 한 일 달력
title: { ko: 한 일 달력, en: Activity calendar }
figure: HomeMarksTable
goal:
  ko: 사용자는 한 주 동안 모든 프로젝트에서 한 일 · 피드백 · 기록을 날짜별로 보고, 그 주의 브리핑을 글로 복사한다.
  en: The user sees the work, feedback and records of all projects for a week, day by day, and copies that week's briefing as text.
summary:
  ko: 한 주를 보이고, 날짜마다 일정 · 마감과 그날의 수를 적습니다. 날짜를 누르면 그날의 한 일 · 피드백 · 기록 · 메모 · 다시 볼 것이 한 목록으로 나오고, 줄을 누르면 원래 자리로 갑니다. 브리핑 복사로 이 주의 한 일을 연구별로 복사합니다.
  en: Shows one week, with each day's events, deadlines and counts. Clicking a day lists that day's work, feedback, records, memos and items to revisit, and a row takes the user to where it lives. Copy briefing copies the week's work grouped by project.
code: [apps/web/src/WeekCalendar.tsx, apps/web/src/MonthCalendar.tsx, apps/web/src/calendarData.ts, apps/server/src/routes/days.ts, apps/server/src/dayDigest.ts, apps/web/src/DayList.tsx, apps/web/src/api/days.ts, apps/web/src/marks.tsx]
---
<!-- ko -->
- 달력은 한 주(일–토)를 보이고, 주를 옮길 수 있습니다. 날짜 칸에는 일정(구글 캘린더 일정, 앞으로의 날의 할 일 마감 ⚑)과 그날의 수만 무채색으로 적습니다. 「한 일 7 · 피드백 11 · 메모 2」처럼 적고, 0인 종류는 적지 않습니다.
- 날짜를 누르면 그날의 목록이 나옵니다. 처음에는 오늘이 펼쳐져 있고, 같은 날을 다시 누르거나 주를 옮기면 접힙니다. 목록은 묶음 없이 시각 차례 하나이고, 종류는 무채색 태그입니다.
  - **한 일** — 홈에 보이는 프로젝트의 일지에 남은 끝낸 할 일 · 메모 · 상태 바꿈, 그날 합쳐진 앱 업데이트. 기호는 ✓ 끝낸 할 일 · ⇄ 상태 바꿈 · 메모입니다.
  - **피드백** — 그날 남긴 피드백.
  - **기록** — 그날 쓴 메모 · 할 일 · 질문 · 지시. 프로젝트 이름과 함께 보입니다.
  - **메모** — 그날 쓴 달력 메모. 누르면 달력 · 메모 페이지의 그 메모가 열립니다.
  - **다시 볼 것** — 소개 › 실험에서 그날이 다시 볼 날인 줄.
- 이 목록은 보여 주기만 합니다. 줄을 누르면 원래 자리(그 프로젝트의 일지, 설정 › 업데이트 이력의 그 줄, 피드백 화면의 그 항목, 그 기록, 소개 › 실험의 그 줄)로 가고, 고치기와 저장은 그곳에서 합니다.
- 수와 목록은 서버가 보이는 기간(한 주나 한 달, 42일까지)만 계산하고(`GET /api/days`), 새로 저장하는 파일은 없습니다. 업데이트는 앱 저장소가 있는 앱에서만, 피드백은 피드백 폴더가 있을 때만 셉니다.
- 제목을 누르면 달력 · 메모 페이지의 달력 탭(`#/memos/calendar`)이 열립니다. 한 달을 보이고, 칸에는 일정 · 마감 · 메모 제목과 그날의 수를 적습니다. 한 칸의 줄이 셋을 넘으면 「외 n개」로 줄입니다. 날을 누르면 오른쪽에 일정과 마감까지 넣은 그날의 목록이 나옵니다. 위젯은 홈에서 거른 프로젝트만, 이 페이지는 등록한 모든 프로젝트를 담습니다(12/28).
- 머리줄의 ⋯에 브리핑 복사 · 마감 내보내기 · 구글 캘린더 주소가 있습니다. 「브리핑 복사」는 이 주의 한 일을 연구별로 묶어 글로 복사합니다. 기호의 뜻은 위젯 맨 아래 한 줄에 있습니다(12/28).
- 달력은 앱 자기 일정(한 일 · 마감)이 기본입니다. 구글 캘린더 일정은 비공개 주소를 넣은 사람에게만 겹쳐 보입니다([구글 캘린더 일정](#/about/home/google-calendar)).
### 목적
- 한 주 동안 여러 프로젝트에서 무엇을 했는지 모으려면 프로젝트마다 일지를 열어야 합니다.
### 의도
- 모든 프로젝트의 한 일 · 피드백 · 기록을 한 주 달력에 모아 날짜별로 보이고, 고치기는 원래 자리에서 합니다.
### 종결 조건
- 사용자는 한 일 달력을 실제 연구에 쓴다.
- 사용자는 날짜를 눌러 그날 모든 프로젝트에서 한 일을 한 목록으로 본다.
- 사용자는 브리핑 복사로 이 주의 한 일을 글로 옮긴다.
### 범위 밖
- 달력에서 한 일 · 기록을 고치거나 저장하지 않습니다. 고치기는 원래 자리에서 합니다.
### 중단 조건
- 사용자가 프로젝트마다 일지를 보는 편이 낫다고 판단할 때.
### 지킬 것
- 달력의 목록은 보여 주기만 합니다. 새로 저장하는 파일이 없습니다.
- 서버는 보이는 기간만 계산합니다.
- 날짜 칸의 수와 태그는 무채색입니다.
### 결정
- **날짜를 누르면 그날의 한 일 · 피드백 · 기록을 한 목록으로 본다.** (2026-12-01)
  - 출처: #912
- **날짜 칸에는 일정과 그날의 수만 무채색으로 적고, 0인 종류는 적지 않는다.** (2026-12-01)
- **제목을 누르면 한 달 달력을 크게 본다.** (2026-12-28)
  - 까닭: 한 주 위젯으로는 달 전체의 일정과 마감을 볼 수 없다.
  - 다시 볼 때: 한 달 달력을 열지 않고 주만 쓸 때.
  - 출처: 사용자 결정 (12/28)

<!-- en -->
- The calendar shows one week (Sun to Sat), and the user can move between weeks. A day cell shows only its events (Google Calendar events, and to-do deadlines ⚑ on future days) and that day's counts in neutral gray, such as "Done 7 · Feedback 11 · Memos 2". Kinds with zero are left out.
- Click a day to open that day's list. Today is open at first; clicking the same day again or moving to another week closes it. The list is one list in time order with no groups, and each kind is a neutral tag.
  - **Done** — finished to-dos, memos and status changes in the journals of the projects shown on Home, plus app updates merged that day. The symbols are ✓ finished to-do, ⇄ status change and memo.
  - **Feedback** — feedback left that day.
  - **Record** — memos, to-dos, questions and instructions written that day, shown with the project name.
  - **Memo** — a calendar memo written that day. Clicking it opens that memo on the calendar and memos page.
  - **Revisit** — rows in About › Experiments whose review day is that day.
- The list only shows things. Clicking a row goes to where it lives (the project's journal, that row in Settings › Update history, that item on the Feedback screen, that record, that row in About › Experiments), and the user edits and saves there.
- The server counts only the days on screen (a week or a month, up to 42 days; `GET /api/days`), and nothing new is saved. Updates are counted only in an app with its app repository, and feedback only when there is a feedback folder.
- Clicking the title opens the Calendar tab of the calendar and memos page (`#/memos/calendar`). It shows a month, and a cell shows events, deadlines, memo titles and the day's counts. When a cell has more than three lines, the rest becomes "n more". Clicking a day shows its list on the right, with events and deadlines too. The widget holds only the projects filtered on Home; this page holds every registered project (12/28).
- The ⋯ in the header holds Copy briefing, Export deadlines and Google Calendar addresses. "Copy briefing" copies this week's work as text, grouped by project. One line at the bottom of the widget says what the symbols mean (12/28).
- The calendar shows the app's own items (work done, deadlines) by default. Google Calendar events are overlaid only for people who added a secret address ([Google Calendar events](#/about/home/google-calendar)).
### Purpose
- To gather what the user did in several projects over a week, they have to open each project's journal.
### Intent
- Gather the work, feedback and records of all projects in one week calendar, day by day, and do the editing where each item lives.
### Done when
- The user actually uses the activity calendar in their research.
- The user clicks a day and sees in one list what they did in all projects that day.
- The user copies the week's work as text with Copy briefing.
### Out of scope
- The calendar does not edit or save work or records. Editing happens where each item lives.
### Stop when
- The user decides it is better to read each project's journal.
### Keep
- The calendar's list only shows things. It saves no new files.
- The server counts only the days on screen.
- Counts and tags in day cells are neutral gray.
### Decisions
- **Clicking a day shows that day's work, feedback and records in one list.** (2026-12-01)
  - Source: #912
- **A day cell shows only its events and that day's counts in neutral gray, and kinds with zero are left out.** (2026-12-01)
- **Clicking the title opens a month calendar.** (2026-12-28)
  - Why: the week widget cannot show the events and deadlines of a whole month.
  - Revisit when: the user keeps to the week and does not open the month.
  - Source: user decision (12/28)
