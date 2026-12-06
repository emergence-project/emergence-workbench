import * as workCalendar from './home/work-calendar'
import { mdSection } from './md'
import type { AboutPart } from './types'

const start = mdSection('home/start-cards')
const firstRun = mdSection('home/first-run')
const list = mdSection('home/project-list')
const register = mdSection('home/register-and-remove')

// 소개 › 홈 (#/about/home). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.
// 절 다섯: 시작하기 · 시작 카드 · 프로젝트 목록 · 등록과 제거 · 한 일 달력 (11/30 사용자 결정 7 A, 「프로젝트 밖 화면」은 앱의 구성 › 전체 그림에 있어 지움. 시작하기는 12/2).

export const ko: AboutPart = {
  id: 'home', title: '홈',
  sub: '모든 프로젝트를 한눈에 보는 화면입니다. 맨 위에 시작 카드(남은 준비 · 다른 컴퓨터의 프로젝트, 있을 때만), 그 아래 위젯 격자(기본은 프로젝트 목록과 이번 주에 한 일 달력, 배치 고치기로 달력 메모 · 답할 것 · 최근 노트를 더함)가 있습니다.',
  open: [{ label: '홈 열기', to: { page: 'home' } }],
  sections: [firstRun.ko, start.ko, list.ko, register.ko, workCalendar.ko],
  left: ['할 일 마감은 구글 캘린더에 바로 쓰지 않고 파일로 내보내 가져옵니다(쓰기 권한은 민감한 권한이라).', '구글 캘린더는 iCal 주소로 읽기만 합니다. 일정을 만들고 고치는 것은 구글 캘린더에서 합니다.'],
}

export const en: AboutPart = {
  id: 'home', title: 'Home',
  sub: 'The screen that shows all projects at a glance. Start cards (steps left, projects on your other computers, only when there are any) are at the top, and a widget grid below them (by default the project list and a calendar of this week\'s work; Edit layout adds Memos, To answer and Recent notes).',
  open: [{ label: 'Open Home', to: { page: 'home' } }],
  sections: [firstRun.en, start.en, list.en, register.en, workCalendar.en],
  left: ['To-do deadlines are not written to Google Calendar directly; they are exported as a file and imported (write access is a sensitive scope).', 'Google Calendar is read only, through its iCal address. Create and edit events in Google Calendar itself.'],
}
