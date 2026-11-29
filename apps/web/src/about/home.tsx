import * as workCalendar from './home/work-calendar'
import { mdSection } from './md'
import type { AboutPart } from './types'

const start = mdSection('home/start-cards')
const list = mdSection('home/project-list')
const register = mdSection('home/register-and-remove')

// 소개 › 홈 (#/about/home). 한국어(ko)와 영어(en)는 같은 모양으로 함께 고친다. 절은 같은 이름 폴더에 절마다 파일 하나다.
// 절 넷: 시작 카드 · 프로젝트 목록 · 등록과 제거 · 한 일 달력 (11/30 사용자 결정 7 A, 「프로젝트 밖 화면」은 앱의 구성 › 전체 그림에 있어 지움).

export const ko: AboutPart = {
  id: 'home', title: '홈',
  sub: '모든 프로젝트를 한눈에 보는 화면입니다. 맨 위에 시작 카드(남은 준비 · 다른 컴퓨터의 프로젝트), 그 아래 프로젝트 목록, 맨 아래 이번 주에 한 일 달력이 있습니다.',
  open: [{ label: '홈 열기', to: { page: 'home' } }],
  sections: [start.ko, list.ko, register.ko, workCalendar.ko],
  left: ['할 일 마감을 구글 캘린더에 쓰기는 다음 단계입니다.', '구글 연결은 Google Cloud에서 만든 "데스크톱 앱" 클라이언트를 설정에 넣어야 시작됩니다 (사용자 차례).'],
}

export const en: AboutPart = {
  id: 'home', title: 'Home',
  sub: 'The screen that shows all projects at a glance. Start cards (steps left, projects on your other computers) are at the top, the project list below them, and a calendar of this week\'s work at the bottom.',
  open: [{ label: 'Open Home', to: { page: 'home' } }],
  sections: [start.en, list.en, register.en, workCalendar.en],
  left: ['Writing to-do deadlines to Google Calendar is a next step.', 'The Google connection starts only after a "Desktop app" client made in Google Cloud is entered in Settings (your turn).'],
}
