import * as homeWorkCalendar from './home/work-calendar'
import * as settingsParts from './settings/parts'
import * as agentsHowAgentsFixTheApp from './agents/how-agents-fix-the-app'
import { mdSection } from './md'
import type { AboutPart } from './types'

const homeProjectList = mdSection('home/project-list')
const homeStartCards = mdSection('home/start-cards')

// 소개 V2 › 앱 전체 기능 (#/about/f-app, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.

export const ko: AboutPart = {
  id: 'f-app', title: '앱 전체 기능',
  sub: '「앱 전체」에 속한 기능입니다. 구성요소: 홈과 프로젝트 목록 · 한 일 달력 · 설정 · 앱이 고쳐지는 길.',
  open: [{ label: '홈 열기', to: { page: 'home' } }, { label: '설정 열기', to: { page: 'settings' } }],
  sections: [homeProjectList.ko, homeStartCards.ko, homeWorkCalendar.ko, settingsParts.ko, agentsHowAgentsFixTheApp.ko],
  left: ['할 일 마감은 구글 캘린더에 바로 쓰지 않고 파일로 내보내 가져옵니다(쓰기 권한은 민감한 권한이라).', '구글 캘린더는 iCal 주소로 읽기만 합니다. 일정을 만들고 고치는 것은 구글 캘린더에서 합니다.'],
}

export const en: AboutPart = {
  id: 'f-app', title: 'Whole-app features',
  sub: 'Features that belong to The whole app. Components: Home and project list · Work calendar · Settings · How the app gets fixed.',
  open: [{ label: 'Open Home', to: { page: 'home' } }, { label: 'Open Settings', to: { page: 'settings' } }],
  sections: [homeProjectList.en, homeStartCards.en, homeWorkCalendar.en, settingsParts.en, agentsHowAgentsFixTheApp.en],
  left: ['To-do deadlines are not written to Google Calendar directly; they are exported as a file and imported (write access is a sensitive scope).', 'Google Calendar is read only, through its iCal address. Create and edit events in Google Calendar itself.'],
}
