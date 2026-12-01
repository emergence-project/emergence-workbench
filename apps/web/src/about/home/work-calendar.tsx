import { HomeMarksTable } from '../../aboutFigures'
import type { AboutSection } from '../types'

// 소개 › home › 한 일 달력. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '한 일 달력', prs: [192, 269, 470],
  figure: <HomeMarksTable />,
  items: [
    { text: <>한 주(일–토)를 보여 주고, ‹ · 이번 주 · ›로 주를 옮깁니다. 날짜 칸에는 일정(구글 캘린더 일정, 앞으로의 날의 할 일 마감 ⚑)과 그날의 수만 무채색으로 적습니다: 「한 일 7 · 피드백 11 · 기록 2」처럼 적고, 0인 종류는 적지 않습니다(12/1).</> },
    { text: <>날짜 칸을 누르면 달력 아래에 그날의 목록이 나옵니다(12/1). 처음에는 오늘이 펼쳐져 있고, 누른 날은 선택 표시가 되며, 같은 날을 다시 누르거나 주를 옮기면 접힙니다. 목록은 묶음 없이 시각 차례 하나이고, 종류는 무채색 태그입니다: 한 일(홈에 보이는 프로젝트의 일지에 남은 끝낸 할 일 · 메모 · 상태 바꿈, 그날 합쳐진 앱 업데이트) · 피드백(그날 남긴 것) · 기록(그날 쓴 메모 · 할 일 · 질문 · 지시, 프로젝트 이름과 함께) · 다시 볼 것(소개 › 실험에서 그날이 다시 볼 날인 줄). 한 일 줄의 기호(✓ 끝낸 할 일 · ⇄ 상태 바꿈 · 메모)는 기록 화면의 작업 일지 안 달력과 같습니다.</> },
    { text: <>이 목록은 보여 주기만 합니다. 줄을 누르면 원래 자리(그 프로젝트의 일지, 설정 › 업데이트 이력의 그 줄, 피드백 화면의 그 항목, 그 기록, 소개 › 실험의 그 줄)로 가고, 고치기와 저장은 그곳에서 합니다. 수와 목록은 서버가 보이는 주만 계산하고(GET /api/days), 새로 저장하는 파일은 없습니다. 업데이트는 앱 저장소가 있는 앱에서만, 피드백은 피드백 폴더가 있을 때만 셉니다.</> },
    { text: <>"브리핑 복사"는 이 주의 한 일을 연구별로 묶어 글로 복사합니다. 그 왼쪽 「마감 내보내기」는 홈에 보이는 프로젝트의 마감 있는 할 일을 모두 달력 파일(.ics, 마감마다 종일 일정)로 받습니다(11/30). 구글 캘린더 › 설정 › 가져오기 및 내보내기 › 가져오기에서 넣고, 마감이 바뀌면 다시 내보내 가져옵니다. 일정의 UID가 내보낼 때마다 같아서 받는 달력이 같은 일정으로 알아볼 수 있습니다. 파일은 이 컴퓨터에 받아지기만 하고 어디로도 보내지 않습니다. 마감이 하나도 없으면 흐립니다.</> },
    { text: <>달력은 앱 자기 일정(한 일 · 마감)이 기본입니다. 구글 캘린더 일정은 계정 › 구글 › 구글 캘린더에 달력마다 「iCal 형식의 비공개 주소」를 넣은 사람에게만 무채색으로 겹쳐 보입니다(읽기만, 11/30). 주소가 없으면 달력 아래에 「구글 캘린더 연결」이 있고, 누르면 주소를 넣는 창이 열립니다. 주소는 구글 캘린더 › 설정 › 내 캘린더의 설정 › 달력 › 캘린더 통합에 있고, 학교 · 회사(Workspace) 계정은 관리자가 막았을 수 있습니다. 주소는 이 컴퓨터의 보안 저장소(맥 키체인)에만 두고 화면에는 달력 이름과 호스트만 다시 보입니다. 달력 줄의 연필로 이름만 바꿀 수 있습니다(주소는 그대로). 반복 일정(아주 오래전에 시작한 것도) · 종일 일정 · 다른 시간대의 일정은 이 컴퓨터 시각으로 펼쳐 적습니다. 여러 날에 걸친 일정은 시작한 날에 시각과 끝나는 날(~10/29)을 함께 적고, 나머지 날에는 제목만 점선으로 옅게 잇습니다. 받지 못한 달력이 있으면 달력 아래에 그 이름과 「주소 확인」이 보입니다.</> },
    { text: <>예전에는 구글 계정 연결(캘린더 읽기 권한)로 일정을 받았습니다. 공용 클라이언트를 구글 확인 없이 누구나 쓰게 하려고 민감한 캘린더 권한을 뺐습니다(11/30 사용자 결정). 그래서 계정은 연결했는데 주소가 없으면 달력 아래와 계정의 구글 캘린더 줄에 「구글 캘린더는 이제 비공개 주소로 봅니다 · 주소 추가」가 보입니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Activity calendar',
  figure: <HomeMarksTable />,
  items: [
    { text: <>Shows one week (Sun to Sat); move between weeks with ‹ · This week · ›. A day cell shows only its events (Google Calendar events, and to-do deadlines ⚑ on future days) and that day's counts in neutral gray, such as "Done 7 · Feedback 11 · Records 2"; kinds with zero are left out (12/1).</> },
    { text: <>Click a day cell to open that day's list under the calendar (12/1). Today is open at first; the chosen day is marked as selected, and clicking the same day again or moving to another week closes it. The list is one list in time order with no groups, and each kind is a neutral tag: Done (finished to-dos, memos and status changes in the journals of the projects shown on Home, plus app updates merged that day) · Feedback (left that day) · Record (memos, to-dos, questions and instructions written that day, with the project name) · Revisit (rows in About › Experiments whose review day is that day). The symbols on Done rows (✓ finished to-do · ⇄ status change · memo) are the same as in the calendar inside the work journal on the Records screen.</> },
    { text: <>The list only shows things. Clicking a row goes to where it lives (the project's journal, that row in Settings › Update history, that item on the Feedback screen, that record, that row in About › Experiments), and you edit and save there. The server counts only the week on screen (GET /api/days), and nothing new is saved. Updates are counted only in an app with its app repository, and feedback only when there is a feedback folder.</> },
    { text: <>"Copy briefing" copies this week's work as text, grouped by project. To its left, "Export deadlines" downloads every to-do with a deadline in the projects shown on Home as a calendar file (.ics, one all-day event per deadline, 11/30). Add it in Google Calendar › Settings › Import & export › Import, and export again when deadlines change. Each event keeps the same UID on every export, so the receiving calendar can tell it is the same event. The file is only downloaded to this computer and sent nowhere. The button is dimmed when there are no deadlines.</> },
    { text: <>The calendar shows the app's own items (work done, deadlines) by default. Google Calendar events are overlaid in neutral gray (read only, 11/30) only after you add each calendar's "Secret address in iCal format" under Account › Google › Google Calendar. Without an address, "Connect Google Calendar" sits under the calendar and opens the window to add one. The address is in Google Calendar › Settings › Settings for my calendars › the calendar › Integrate calendar; for a school or work (Workspace) account an administrator may have turned it off. The address stays only in this computer's secure storage (the Mac keychain); the screen shows only the calendar's name and host again. The pencil on a calendar's row renames it (the address stays). Repeating events (even ones that started long ago), all-day events and events in other time zones are expanded in this computer's time. An event that spans several days shows its time and end day (~10/29) on its first day, and only its title, faint with a dashed edge, on the other days. If a calendar could not be loaded, its name and "Check address" show under the calendar.</> },
    { text: <>Events used to come through the Google account connection (calendar read access). To let anyone use the shared client without Google's review, that sensitive calendar access was dropped (user decision, 11/30). So if Google is connected but no address is added, "Google Calendar now uses a secret address · Add address" shows under the calendar and in the Google Calendar row on the Account page.</> },
  ],
}
