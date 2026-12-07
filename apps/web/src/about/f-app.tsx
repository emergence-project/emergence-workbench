import { mdSection } from './md'
import type { AboutPart } from './types'

const homeProjectList = mdSection('home/project-list')
const homeHomeWidgets = mdSection('home/home-widgets')
const homeStartCards = mdSection('home/start-cards')
const homeWorkCalendar = mdSection('home/work-calendar')
const homeCalendarMemos = mdSection('home/calendar-memos')
const homeDeadlineExport = mdSection('home/deadline-export')
const homeGoogleCalendar = mdSection('home/google-calendar')
const settingsAccount = mdSection('settings/account')
const settingsGoogle = mdSection('settings/google')
const settingsAccountSync = mdSection('settings/account-sync')
const settingsAppInfo = mdSection('settings/app-info')
const settingsDisplay = mdSection('settings/display')
const settingsPartLook = mdSection('settings/part-look')
const settingsPlugins = mdSection('settings/plugins')
const settingsAgentSettings = mdSection('settings/agent-settings')
const settingsAgentAccounts = mdSection('settings/agent-accounts')
const settingsConversationDefaults = mdSection('settings/conversation-defaults')
const settingsAgentPermissions = mdSection('settings/agent-permissions')
const settingsAutomaticWork = mdSection('settings/automatic-work')
const settingsAgentTools = mdSection('settings/agent-tools')
const settingsCommonRules = mdSection('settings/common-rules')
const settingsLibraryAdmin = mdSection('settings/library-admin')
const settingsLatex = mdSection('settings/latex')
const settingsSync = mdSection('settings/sync')
const settingsBackup = mdSection('settings/backup')
const settingsUpdates = mdSection('settings/updates')
const settingsMultiDevice = mdSection('settings/multi-device')
const settingsPhone = mdSection('settings/phone')
const settingsDesktopApp = mdSection('settings/desktop-app')
const settingsAdminApp = mdSection('settings/admin-app')
const agentsHowAgentsFixTheApp = mdSection('agents/how-agents-fix-the-app')

// 소개 V2 › 앱 전체 기능 (#/about/f-app, 12/7 사용자 확정 목차). 절 파일은 옮기지 않고 이 쪽이 모은다: 주소는 목차에서 찾는다 (aboutPlaceOf). 옛 주소는 about/v1-anchors.json이 잇는다.
// 차례는 정의 layout/settings의 구성요소 차례. 설정 › 에이전트의 하위 쪽 절은 설정 쪽의 하위 쪽 차례로 둔다 (12/7 settings/parts에서 옮김).

const cards = [
  homeProjectList, homeHomeWidgets, homeStartCards,
  homeWorkCalendar, homeCalendarMemos, homeDeadlineExport, homeGoogleCalendar,
  settingsAccount, settingsGoogle, settingsAccountSync,
  settingsAppInfo, settingsDisplay, settingsPartLook, settingsPlugins,
  settingsAgentSettings, settingsAgentAccounts, settingsConversationDefaults, settingsAgentPermissions, settingsAutomaticWork, settingsAgentTools, settingsCommonRules,
  settingsLibraryAdmin, settingsLatex,
  settingsSync, settingsBackup,
  settingsUpdates,
  settingsMultiDevice, settingsPhone,
  settingsDesktopApp,
  settingsAdminApp, agentsHowAgentsFixTheApp,
]

export const ko: AboutPart = {
  id: 'f-app', title: '앱 전체 기능',
  sub: '「앱 전체」에 속한 기능입니다. 구성요소: 홈과 프로젝트 목록 · 한 일 달력 · 계정 · 설정 · 동기화와 백업 · 앱 업데이트 · 여러 기기와 폰 · 앱 창 · 앱이 고쳐지는 길.',
  open: [{ label: '홈 열기', to: { page: 'home' } }, { label: '설정 열기', to: { page: 'settings' } }],
  sections: cards.map((s) => s.ko),
  left: ['할 일 마감은 구글 캘린더에 바로 쓰지 않고 파일로 내보내 가져옵니다(쓰기 권한은 민감한 권한이라).', '구글 캘린더는 iCal 주소로 읽기만 합니다. 일정을 만들고 고치는 것은 구글 캘린더에서 합니다.'],
}

export const en: AboutPart = {
  id: 'f-app', title: 'Whole-app features',
  sub: 'Features that belong to The whole app. Components: Home and project list · Activity calendar · Account · Settings · Sync and backup · App updates · Several devices and phone · App window · How the app gets fixed.',
  open: [{ label: 'Open Home', to: { page: 'home' } }, { label: 'Open Settings', to: { page: 'settings' } }],
  sections: cards.map((s) => s.en),
  left: ['To-do deadlines are not written to Google Calendar directly; they are exported as a file and imported (write access is a sensitive scope).', 'Google Calendar is read only, through its iCal address. Create and edit events in Google Calendar itself.'],
}
