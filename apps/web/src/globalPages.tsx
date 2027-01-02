import type { LayoutKind, UiSettings, WidgetPlace } from '@rw/core'
import type { ReactNode } from 'react'
import { AgentRailCount } from './AgentChats'
import { AgentSide } from './AgentChatList'
import { OUTPUTS_PAGE, OutputsInbox } from './OutputsInbox'
import { AgentChatsPage, CHATS_PAGE } from './AgentChatsPage'
import { AccountPage, AccountRailIcon, AccountSide } from './AccountPage'
import { ABOUT_INDEX } from './about/aboutIndex'
import { DocsRailCount, docsRailRoute } from './appdocs/DocsRail'
import type { LibraryInfo } from './api'
import { AboutPage, AgentEditsPage, DocsPage, DocsSide, Lazy } from './lazyPages'
import { KnowledgeList } from './KnowledgeList'
import { ConceptSide, StudyNotePage } from './ConceptNotes'
import { StudyPage, StudySide } from './Study'
import { StudyFilePage } from './StudyFile'
import { FeedbackRailCount, FeedbackTurnCount } from './FeedbackPage'
import { t } from './i18n'
import { Icon } from './icons'
import { KnowledgeMapPage, LibraryPage } from './Library'
import { FiguresHome, PapersHome } from './LibraryHome'
import { MemoPage } from './MemoPage'
import { isListRoute, type Route } from './router'
import { PapersPage, PapersSide } from './PapersPage'
import { PaperRead } from './PaperRead'
import { AgentRepoPage } from './ReposPage'
import { REPO_PAGE } from './agentChatGroups'
import { FiguresPage, FiguresSide, figureListFilter } from './FiguresPage'
import { NetworkPage, NetworkRailCount, NetworkSide } from './NetworkPage'
import { FiguresRailCount, LibraryRailCount } from './LibraryRailCounts'
import { SettingsSide } from './SettingsPage'
import { TutorialPage } from './Tutorial'
import { AgentScreen } from './phone/PhoneChats'
import { PhoneProjects } from './phone/PhoneProjects'
import { FeedbackScreen } from './FeedbackPhone'
import { PhoneManage, SettingsScreen } from './phone/PhoneManage'
import { PhoneBrowse } from './phone/PhoneBrowse'
import { PhoneTurns } from './phone/PhoneTurns'

export { PhoneTabs } from './phone/PhoneTabs'

/** 프로젝트에 속하지 않는 화면이 App에서 받는 것 */
export interface GlobalPageProps {
  route: Route
  version: number
  library: LibraryInfo | null
  onLibraryChanged(): void
  ui: UiSettings
  onUi(patch: Partial<UiSettings>): void
  /** 첫 화면 위젯 배치 바꾸기 (설정 ui.layouts의 그 화면 종류, undefined면 기본 배치로, 12/6) */
  onLayout(kind: LayoutKind, next: WidgetPlace[] | undefined): void
  onSaved(message: string): void
  /** 오른쪽 사이드바가 열렸는지 (right가 있는 화면만, 제목줄 단추 · ⌥⌘\로 여닫음) */
  rightOpen: boolean
  /** 왼쪽 사이드바가 보이는지와 여는 것 (에이전트 새 대화가 닫혀 있을 때 최근 대화를 보인다) */
  sideOpen: boolean
  onSide(): void
}

/** 앱 문서 · 앱 소개 · 피드백이 함께 쓰는 왼쪽 목록 */
const docsSide = (route: Route) => <Lazy><DocsSide route={route} feedbackCount={<FeedbackTurnCount />} /></Lazy>

/**
 * 프로젝트에 속하지 않는 화면 (홈 말고). 왼쪽 띠 버튼, 제목줄 위치 표시, 본문이 모두 이 목록에서 나온다.
 * 새 화면은 여기에 한 항목만 더한다 (Route·router.ts에 주소를 더하고, 스타일은 styles/에 자기 파일).
 * label은 data-ui(피드백 모드의 부위 이름)로도 쓰이니 바꾸면 피드백 기록과 어긋난다.
 */
export const GLOBAL_PAGES: {
  page: Route['page']
  label: string
  /** label을 화면 언어로 (label은 data-ui라 한국어 그대로) */
  name: string
  aria: string
  tip: string
  icon: ReactNode
  /** 왼쪽 띠의 어디인지: 'home' 홈 바로 아래, 'top' 프로젝트 버튼 아래(라이브러리), 'more' 그 아래 구분선 밑(네트워킹 · 공부, 12/29), 'bottom' 맨 아래. 'none'은 띠에 버튼 없이 under 화면 안의 페이지 */
  rail: 'home' | 'top' | 'more' | 'bottom' | 'none'
  /** 이 화면에 있을 때 띠에서 켜 둘 화면 (예: 지도는 지식 안) */
  under?: Route['page']
  render(p: GlobalPageProps): ReactNode
  /** 있으면 앱의 왼쪽 사이드바에 이것을 둔다 (사이드바 켜고 끄기도 따른다) */
  side?(p: GlobalPageProps): ReactNode
  /** 이 주소에서 오른쪽 사이드바가 있는지. 있으면 제목줄에 여닫는 단추가 생기고 render가 rightOpen을 받는다 */
  right?(route: Route): boolean
  /** 있으면 왼쪽 띠 버튼에 붙는 수·표시 */
  badge?(version: number): ReactNode
  /** 띠 버튼을 누를 때 갈 곳 (배지가 세는 것이 보이는 곳, 10/8 11:36). 없으면 그 화면 첫 쪽 */
  railTo?(): Route
}[] = [
  {
    page: 'library', label: '지식', name: t('지식', 'Knowledge'), aria: t('지식', 'Knowledge'), tip: t('지식 — 개념노트 라이브러리', 'Knowledge: concept note library'), icon: Icon.library, rail: 'top',
    side: (p) => <ConceptSide info={p.library} route={p.route} />,
    // 첫 화면의 라이브러리 정보, 목록의 분류 정보, 개념노트의 정보 | 기록 (10/10 노트 화면 틀)
    right: (r) => r.page === 'library',
    render: (p) => p.route.page === 'library' && isListRoute(p.route)
      ? <KnowledgeList info={p.library} filters={{ subjectPrefix: p.route.subjectPrefix, issue: p.route.issue, check: p.route.check, showEmpty: p.route.showEmpty, scope: p.route.scope }} rightOpen={p.rightOpen} onChanged={p.onLibraryChanged} onSaved={p.onSaved} />
      : <LibraryPage info={p.library} topic={p.route.page === 'library' ? p.route.topic : undefined} rightOpen={p.rightOpen} layout={p.ui.layouts?.knowledge} onLayout={(next) => p.onLayout('knowledge', next)} onChanged={p.onLibraryChanged} onSaved={p.onSaved} />,
    badge: () => <LibraryRailCount />,
  },
  // 지식 지도 (10/6: 지식 화면의 보기 단추에서 띠의 페이지로 자리만 옮김, requirements §8.1 "라이브러리 목록 화면 · 지도")
  {
    page: 'kmap', label: '지도', name: t('지도', 'Map'), aria: t('지식 지도', 'Knowledge map'), tip: t('지도 — 개념노트 사이의 링크', 'Map: links between concept notes'), icon: Icon.tree, rail: 'none', under: 'library',
    side: (p) => <ConceptSide info={p.library} route={p.route} />,
    right: (r) => r.page === 'kmap',
    render: (p) => <KnowledgeMapPage info={p.library} topic={p.route.page === 'kmap' ? p.route.topic : undefined} rightOpen={p.rightOpen} onSaved={p.onSaved} />,
  },
  // 논문 라이브러리 (10/5). 10/6 L2: 첫 화면(PapersHome)과 목록(PapersPage)
  { page: 'shelf', label: '논문', name: t('논문', 'Papers'), aria: t('논문', 'Papers'), tip: t('논문 — 라이브러리의 논문과 책, PDF', 'Papers: papers, books and PDFs in the library'), icon: Icon.papers, rail: 'top',
    side: (p) => <PapersSide filter={p.route.page === 'shelf' ? p.route.filter : undefined} list={isListRoute(p.route) || (p.route.page === 'shelf' && (!!p.route.open || !!p.route.read))} />,
    // 연 논문 · 넣기 전 논문의 정보 칸도 오른쪽 사이드바 (11/24: 상단바 단추로 여닫고 맨 위 아이콘 줄로 정보 · 에이전트). 목록에서 고른 논문의 정보도 (11/29)
    right: (r) => r.page === 'shelf',
    render: (p) => (p.route.page === 'shelf' && p.route.read
      ? <PaperRead id={p.route.read} rightOpen={p.rightOpen} onSaved={p.onSaved} />
      : p.route.page === 'shelf' && !p.route.open && !isListRoute(p.route)
      ? <PapersHome info={p.library} rightOpen={p.rightOpen} onSaved={p.onSaved} layout={p.ui.layouts?.papers} onLayout={(next) => p.onLayout('papers', next)} />
      : <PapersPage filter={p.route.page === 'shelf' ? p.route.filter : undefined} open={p.route.page === 'shelf' ? p.route.open : undefined} rightOpen={p.rightOpen} onSaved={p.onSaved} />) },
  // 그림 라이브러리 (10/5, 10/4 19:10 피드백 "반복해서 쓰는 그림을 공용 자산으로"). 10/6 L2: 첫 화면(FiguresHome)과 목록(FiguresPage)
  // 12/9 사용자 결정: 레일 이름 「그림」 → 「작업물」 (아이콘은 프로젝트 자료 › 작업물과 같게). 주소 #/figures · 저장 위치 figures/는 그대로
  { page: 'figures', label: '작업물', name: t('작업물', 'Outputs'), aria: t('작업물', 'Outputs'), tip: t('작업물 — 노트에서 함께 쓰는 그림과 프로젝트의 그림 작업물', 'Outputs: figures shared across notes and the figure outputs of projects'), icon: Icon.outputs, rail: 'top',
    side: (p) => <FiguresSide filter={p.route.page === 'figures' ? (p.route.open ? figureListFilter() : p.route.filter) : undefined} list={isListRoute(p.route) || (p.route.page === 'figures' && !!p.route.open)} />,
    // 첫 화면의 라이브러리 정보, 그림 보기의 그림 정보 (11/29). 목록에는 고른 것이 없어 정보 칸이 없다
    right: (r) => r.page === 'figures' && (!!r.open || !isListRoute(r)),
    render: (p) => (p.route.page === 'figures' && !p.route.open && !isListRoute(p.route)
      ? <FiguresHome info={p.library} rightOpen={p.rightOpen} onSaved={p.onSaved} layout={p.ui.layouts?.figures} onLayout={(next) => p.onLayout('figures', next)} />
      : <FiguresPage filter={p.route.page === 'figures' ? p.route.filter : undefined} open={p.route.page === 'figures' ? p.route.open : undefined} rightOpen={p.rightOpen} onSaved={p.onSaved} />),
    badge: () => <FiguresRailCount /> },
  // 저자와 소속을 설정에서 옮겨 왔다 (10/4 피드백). 사이드바에 사람, 사람마다 노트 참고 문헌의 논문
  { page: 'network', label: '네트워킹', name: t('네트워킹', 'Networking'), aria: t('네트워킹', 'Networking'), tip: t('네트워킹 — 저자와 소속, 공동 연구자들', 'Networking: authors, affiliations and collaborators'), icon: Icon.network, rail: 'more',
    side: (p) => <NetworkSide person={p.route.page === 'network' ? p.route.person : undefined} onSaved={p.onSaved} />,
    render: (p) => <NetworkPage person={p.route.page === 'network' ? p.route.person : undefined} onSaved={p.onSaved} />,
    badge: () => <NetworkRailCount /> },
  // 공부: 책 · 강의. 명세 181: 주제 목록과 주제 화면. 12/29 사용자 결정: 확장이 아니라 기본 기능이고, 레일의 라이브러리 아래에 네트워킹과 한 묶음 (그 전에는 지식 사이드바의 줄, 11/10)
  { page: 'study', label: '공부', name: t('공부', 'Study'), aria: t('공부', 'Study'), tip: t('공부 — 주제마다 목차와 노트', 'Study: the outline and notes of each topic'), icon: Icon.study, rail: 'more',
    side: (p) => <StudySide {...(p.route.page === 'study' && { book: p.route.book, list: p.route.list, draft: p.route.draft })} />,
    right: (r) => r.page === 'study' && (!!r.book || !!r.draft),
    // 공부 노트는 개념노트와 같은 화면으로 공부 안에서 연다 (명세 175)
    render: (p) => (p.route.page === 'study' && p.route.book && p.route.note
      ? <StudyNotePage key={p.route.note} id={p.route.note} study={p.route.book} info={p.library} rightOpen={p.rightOpen} onChanged={p.onLibraryChanged} onSaved={p.onSaved} />
      : p.route.page === 'study' && p.route.book && p.route.file
        ? <StudyFilePage key={`${p.route.book}/${p.route.file}`} book={p.route.book} file={p.route.file} rightOpen={p.rightOpen} onSaved={p.onSaved} />
      : <StudyPage {...(p.route.page === 'study' && { book: p.route.book, chapter: p.route.chapter, view: p.route.view, set: p.route.set, list: p.route.list, draft: p.route.draft })} rightOpen={p.rightOpen} onSaved={p.onSaved} />) },
  // 에이전트 대화 (10/21 사용자 결정 "프로젝트 관리 먼저"): 모든 프로젝트의 대화. 프로젝트 안에서는 오른쪽 사이드바의 에이전트 탭이 지금 프로젝트의 대화 (10/22 안 A).
  // 띠에서는 홈 바로 아래 (10/21 피드백 "중요한 거니까 위로" · 사용자 "홈 아래는 어때?")
  { page: 'agent', label: '에이전트', name: t('에이전트', 'Agents'), aria: t('에이전트 대화', 'Agent conversations'), tip: t('에이전트 — 프로젝트마다 맡긴 대화', 'Agents: conversations you handed work to, per project'), icon: Icon.sparkList, rail: 'home',
    side: (p) => <AgentSide id={p.route.page === 'agent' ? p.route.id : undefined} project={p.route.page === 'agent' ? p.route.project : undefined} />,
    // 작업물 받은편지함 (12/8, #/agent/outputs): 고른 작업물의 정보 칸이 오른쪽 사이드바
    right: (r) => r.page === 'agent' && r.id === OUTPUTS_PAGE,
    // 대화 목록 (12/16, #/agent/chats): 모든 대화를 고르고 보관 · 지우기. 고른 것이 없으니 오른쪽 칸이 없다
    render: (p) => (p.route.page === 'agent' && p.route.id === OUTPUTS_PAGE ? <OutputsInbox rightOpen={p.rightOpen} onSaved={p.onSaved} />
      : p.route.page === 'agent' && p.route.id === CHATS_PAGE ? <AgentChatsPage />
      // 저장소 (12/23, #/agent/repo/<프로젝트>): 레일의 저장소를 옮긴 곳. 모든 프로젝트의 표는 설정 › 저장소
      : p.route.page === 'agent' && p.route.id === REPO_PAGE ? <AgentRepoPage project={p.route.project} />
      : <AgentScreen id={p.route.page === 'agent' ? p.route.id : undefined} onSaved={p.onSaved} side={{ open: p.sideOpen, onOpen: p.onSide }} />),
    badge: () => <AgentRailCount /> },
  // 폰의 첫 화면 내 차례 (10/31 사용자 결정 "안 A · 내 차례 먼저"): 띠 버튼 없이 폰 아래 탭(phone/PhoneTabs.tsx)에서 연다
  { page: 'turns', label: '내 차례', name: t('내 차례', 'Your turn'), aria: t('내 차례', 'Your turn'), tip: t('내 차례 — 모든 프로젝트에서 나를 기다리는 것', 'Your turn: what is waiting for you in every project'), icon: Icon.flag, rail: 'none',
    render: (p) => <PhoneTurns place={p.route.page === 'turns' ? p.route.place : undefined} old={p.route.page === 'turns' && p.route.old} onSaved={p.onSaved} /> },
  // 폰의 관리와 둘러보기 (2027-01-02 사용자 승인): 띠 버튼 없이 아래 탭에서 연다
  { page: 'manage', label: '관리', name: t('관리', 'Manage'), aria: t('관리', 'Manage'), tip: t('관리 — 설정과 앱 수정', 'Manage: settings and app fixes'), icon: Icon.settings, rail: 'none',
    render: () => <PhoneManage /> },
  { page: 'shelves', label: '둘러보기', name: t('둘러보기', 'Browse'), aria: t('둘러보기', 'Browse'), tip: t('둘러보기 — 프로젝트 · 라이브러리 · 공부', 'Browse: projects, library and study'), icon: Icon.browse, rail: 'none',
    render: () => <PhoneBrowse /> },
  // 달력 · 메모 페이지 (12/26 「메모 페이지로 하자」, 12/28 달력 탭): 띠 버튼 없이 홈의 한 일 달력과 달력 메모의 제목에서 연다
  { page: 'memos', label: '메모', name: t('달력 · 메모', 'Calendar and memos'), aria: t('달력 · 메모', 'Calendar and memos'), tip: t('달력 · 메모 — 한 달의 일정 · 한 일과, 프로젝트에 속하지 않는 메모', 'Calendar and memos: a month of events and activity, and memos that belong to no project'), icon: Icon.memo, rail: 'none',
    render: (p) => p.route.page === 'memos' ? <MemoPage id={p.route.id} calendar={p.route.calendar} day={p.route.day} onSaved={p.onSaved} /> : null },
  // 폰의 프로젝트 화면 (10/31 2단계 "프로젝트와 노트 읽기"): 띠 버튼 없이 폰의 둘러보기에서 연다
  { page: 'projects', label: '프로젝트', name: t('프로젝트', 'Projects'), aria: t('프로젝트', 'Projects'), tip: t('프로젝트 — 주제 · 기록 · 흐름', 'Projects: topics, records and flows'), icon: Icon.research, rail: 'none',
    render: (p) => p.route.page === 'projects' ? <PhoneProjects rid={p.route.project} view={p.route.view} tid={p.route.tid} onSaved={p.onSaved} /> : null },
  { page: 'feedback', label: '피드백', name: t('피드백', 'Feedback'), aria: t('피드백 모아 보기', 'All feedback'), tip: t('피드백 모아 보기 — 반영 여부', 'All feedback and whether it was applied'), icon: Icon.feedback, rail: 'bottom', render: (p) => <FeedbackScreen focus={p.route.page === 'feedback' ? p.route.key : undefined} proposals={p.route.page === 'feedback' && p.route.proposals ? p.route.report ?? '' : undefined} onSaved={p.onSaved} />,
    // 앱 문서의 왼쪽 목록과 함께 연다 (12/26 명세 142: 피드백을 앱 문서로 조금씩 옮기는 첫 단계). 레일 단추는 그대로다
    side: (p) => docsSide(p.route),
    badge: () => <FeedbackRailCount /> },
  // 개념노트의 에이전트 고침 검토 (10/8): 띠 버튼 없이 지식 첫 화면 점검에서 연다. 연구노트의 고침은 프로젝트의 고침 검토 화면(10/14)
  { page: 'review', label: '고침 검토', name: t('수정 검토', 'Edit review'), aria: t('개념노트 수정 검토', 'Review concept note edits'), tip: t('개념노트 수정 검토', 'Review concept note edits'), icon: Icon.review, rail: 'none', under: 'library',
    side: (p) => <ConceptSide info={p.library} route={p.route} />,
    render: (p) => <Lazy><AgentEditsPage selected={p.route.page === 'review' ? p.route.key : undefined} onSaved={p.onSaved} /></Lazy> },
  // 시작하기 (12/2 공개 배포 준비): 띠 버튼 없이 새 설치의 첫 화면 · 설정 › 앱 기본정보의 「다시 보기」에서 연다
  { page: 'start', label: '시작하기', name: t('시작하기', 'First steps'), aria: t('시작하기', 'First steps'), tip: t('시작하기 — 로그인 · 둘러보기', 'First steps: sign-in and guided tour'), icon: Icon.play, rail: 'none',
    render: () => <TutorialPage /> },
  // 앱 문서 (명세 133): 앱 개발의 글을 한자리에서 읽는다. 앱 소개는 그 탭 하나이고, 소개의 글 한 장은 예전 주소(#/about/…) 그대로 연다. 왼쪽 목록은 둘이 같다
  { page: 'docs', label: '앱 문서', name: t('앱 문서', 'App docs'), aria: t('앱 문서', 'App docs'), tip: t('앱 문서 — 소개 · 할 일 · 명세 · 지침', 'App docs: about, to-dos, specs and guides'), icon: Icon.manuscript, rail: 'bottom',
    render: (p) => (p.route.page === 'docs' ? <Lazy><DocsPage route={p.route} rightOpen={p.rightOpen} onSaved={p.onSaved} /></Lazy> : null),
    right: (r) => r.page === 'docs' && (r.view === 'doc' || ABOUT_INDEX.tabs.some((x) => x.id === r.view && !!x.file)),
    side: (p) => docsSide(p.route),
    badge: () => <DocsRailCount />, railTo: docsRailRoute },
  { page: 'about', label: '소개', name: t('앱 소개', 'About'), aria: t('이 앱 소개', 'About'), tip: t('이 앱 소개', 'About'), icon: Icon.info, rail: 'none', under: 'docs',
    render: (p) => <Lazy>{p.route.page === 'about' && p.route.part ? <AboutPage part={p.route.part} anchor={p.route.anchor} rightOpen={p.rightOpen} onSaved={p.onSaved} /> : <DocsPage route={ABOUT_FIRST} rightOpen={p.rightOpen} onSaved={p.onSaved} />}</Lazy>,
    // 이력 · 수정은 앱의 오른쪽 사이드바 한 칸 (11/24 피드백: 에이전트 사이드바와 둘이 함께 열리던 것을 하나로)
    right: (r) => r.page === 'about' && !!r.part,
    side: (p) => docsSide(p.route) },
  // 계정 (11/19 사용자 "설정 톱니 위에 두고, 계정 페이지는 유일한 페이지로"): GitHub · 동기화 · 구글처럼 내 작업 정보를 한 페이지에서.
  // 에이전트 계정(Claude · Codex · 질문 답변용 키)은 설정 › 에이전트 › 계정 (12/1 사용자 결정), 여기에는 그리로 가는 줄 하나. 사이드바는 머리줄과 목차만 (목록 없음)
  { page: 'account', label: '계정', name: t('계정', 'Account'), aria: t('계정', 'Account'), tip: t('계정 — GitHub · 구글 연결', 'Account: GitHub and Google'), icon: <AccountRailIcon />, rail: 'bottom',
    side: () => <AccountSide />,
    render: (p) => <AccountPage onSaved={p.onSaved} /> },
  { page: 'settings', label: '설정', name: t('설정', 'Settings'), aria: t('설정', 'Settings'), tip: t('설정', 'Settings'), icon: Icon.settings, rail: 'bottom', side: (p) => <SettingsSide part={p.route.page === 'settings' ? p.route.part : undefined} item={p.route.page === 'settings' ? p.route.item : undefined} sub={p.route.page === 'settings' ? p.route.sub : undefined} />,
    render: (p) => <SettingsScreen ui={p.ui} onChange={p.onUi} part={p.route.page === 'settings' ? p.route.part : undefined} pr={p.route.page === 'settings' ? p.route.pr : undefined} item={p.route.page === 'settings' ? p.route.item : undefined} sub={p.route.page === 'settings' ? p.route.sub : undefined} onSaved={p.onSaved} /> },
]

/** #/about: 앱 소개의 첫 화면은 앱 문서의 탭이다 */
const ABOUT_FIRST = { page: 'docs', view: 'about' } as const

export const globalPageOf = (page: Route['page']) => GLOBAL_PAGES.find((g) => g.page === page)
