/** 상단바의 위치 표시 (App.tsx에서 나눔) */
import { isTaskNote } from '@rw/core'
import { t } from './i18n'
import { ABOUT_INDEX } from './about/aboutIndex'
import { sectionAnchor } from './about/places'
import type { AboutText } from './aboutLazy'
import { aboutPath } from './appdocs/model'
import { GLOBAL_PAGES } from './globalPages'
import { LOOSE_NOTES_LABEL, LOOSE_NOTES_UI, LOOSE_TOPIC_ID } from './noteKinds'
import { chatTitles } from './AgentChats'
import { taskTitles } from './taskView'
import { shortLabel } from './notes'
import { isOperatingDoc, docTitle } from './operatingDocs'
import { outputName } from './outputsView'
import type { noteOfRoute } from './Sidebar'
import type { Route } from './router'
import type { Crumb } from './TopBar'
import type { LibraryInfo, ManuscriptInfo, ResearchSummary, Topic } from './api'
import type { Tab } from './Workspace'
import type { useProjectData } from './projectData'

export const PAGE_LABEL: Partial<Record<Route['page'], string>> = {
  home: t('홈', 'Home'), overview: t('첫 화면', 'Start'), info: t('프로젝트 정보', 'Project info'), 'agent-home': t('에이전트', 'Agent'), 'agent-chats': t('대화 목록', 'Conversations'), agents: t('규칙과 운영', 'Rules and operations'), status: t('현황', 'Status'), changes: t('변경사항', 'Changes'), repo: t('저장소', 'Repository'), files: t('파일', 'Files'), notes: t('원고', 'Manuscript'), concepts: t('개념노트', 'Concept notes'), papers: t('문헌노트', 'Literature notes'), todo: t('기록', 'Records'), records: t('기록', 'Records'), tasks: t('작업', 'Tasks'), log: t('기록', 'Records'), map: t('지도', 'Map'), edits: t('수정 검토', 'Edit review'), problems: t('흐름', 'Flow'), verification: t('기계 검증', 'Machine verification'), outputs: t('작업물', 'Outputs'),
  ...Object.fromEntries(GLOBAL_PAGES.map((g) => [g.page, g.name])),
}

/**
 * 제목줄의 위치 표시 (10/5 시안 "상단바" 1번 나): 노트는 "프로젝트 › 주 주제"까지, 이름마다 그 화면으로.
 * 노트 이름은 탭 · 나무 · 본문 제목이 보이고, 파일 경로는 오른쪽 사이드바 맨 아래에 있다
 */
export function crumbsOf({ current, rid, route, openNote, topics, library, msOfFile, summary, titles, about }: {
  current?: { title: string; path: string }
  rid?: string | null
  route: Route
  openNote: ReturnType<typeof noteOfRoute>
  topics: ReturnType<typeof useProjectData>['topics']
  library: ReturnType<typeof useProjectData>['library']
  msOfFile(file: string): ManuscriptInfo | null
  summary: ResearchSummary | null
  titles: typeof taskTitles
  /** 소개 글 (따로 받는다: 받기 전에는 쪽 이름을 적지 않는다) */
  about?: AboutText
}): Crumb[] {
return current && rid
  ? [{ label: current.title, to: { page: 'overview' as const, rid }, title: t(`${current.path} — 첫 화면으로`, `${current.path}: go to the start page`) }, ...(openNote ? ((): Crumb[] => {
      const topic = topics.find((x) => x.id === openNote.topics[0])
      // 작업 노트는 주제가 아니라 그 작업 아래다 (명세 156)
      if (isTaskNote(openNote)) return [{ label: t('작업', 'Tasks'), to: { page: 'tasks' as const, rid } }, { label: titles.get(openNote.task) ?? openNote.task, to: { page: 'task' as const, rid, task: openNote.task }, title: t('작업 화면으로', 'Go to the task') }]
      return [topic ? { label: topic.title, to: { page: 'topic' as const, rid, tid: topic.id }, title: t('주제 화면으로', 'Go to the topic') } : { label: LOOSE_NOTES_LABEL, to: { page: 'topic' as const, rid, tid: LOOSE_TOPIC_ID }, title: t('주제 없는 노트 — 모아 보는 화면으로', 'Notes without a topic: open their page') }]
    })()
    : route.page === 'doc' ? [{ label: t('자료', 'Materials') }, { label: route.name }]
    : route.page === 'file' ? docTitle(route.path) ? [{ label: PAGE_LABEL.agents!, to: { page: 'agents' as const, rid } }, { label: docTitle(route.path)! }] : [{ label: t('파일', 'File') }, { label: route.path }]
      : route.page === 'concept' || route.page === 'paper' ? [{ label: route.page === 'concept' ? t('개념노트', 'Concept note') : t('문헌노트', 'Literature note') }, { label: library?.notes.find((n) => n.kind === route.page && n.id === route.id)?.title ?? route.id }]
      : route.page === 'task' ? [{ label: t('작업', 'Tasks'), to: { page: 'tasks' as const, rid } }, { label: titles.get(route.task) ?? route.task }]
      : route.page === 'output' ? [{ label: outputName(rid, route.id) }]
      : route.page === 'topic' ? [{ label: route.tid === LOOSE_TOPIC_ID ? LOOSE_NOTES_LABEL : topics.find((x) => x.id === route.tid)?.title ?? route.tid }]
      : route.page === 'part' ? ((): Crumb[] => {
        if (isOperatingDoc(route.file)) return [{ label: PAGE_LABEL.agents!, to: { page: 'agents' as const, rid } }, { label: docTitle(route.file) ?? route.file.split('/').pop()! }]
        const ms = msOfFile(route.file)
        const chapter = ms?.parts.find((p) => p.file === route.file && !p.line)?.title
        // 원고의 장: 원고 › 장 (파일 경로는 쓰지 않는다)
        return [{ label: ms?.name ?? t('원고', 'Manuscript'), ...(ms && { to: { page: 'part' as const, rid, file: ms.main } }) }, ...(chapter ? [{ label: chapter }] : [])]
      })()
      : route.page === 'statement' ? [{ label: t('진술', 'Statement') }, { label: (() => { const x = summary?.statements.find((y) => y.id === route.sid); return x ? shortLabel(x) : route.sid })() }]
        : [{ label: PAGE_LABEL[route.page] ?? t('첫 화면', 'Start') }])]
  : route.page === 'kmap' || route.page === 'review' ? [{ label: PAGE_LABEL.library!, to: { page: 'library' as const } }, { label: PAGE_LABEL[route.page]! }]
  : route.page === 'about' && route.part ? [{ label: PAGE_LABEL.docs!, to: { page: 'docs' as const } }, ...(about ? aboutCrumb(about, route.part, route.anchor) : [])]
  : route.page === 'about' ? [{ label: PAGE_LABEL.docs! }]
  : [{ label: PAGE_LABEL[route.page] ?? 'Emergence Workbench' }]
}

/** 소개의 쪽 이름. 앱 문서의 다른 탭(에이전트 지침 · 기준)이 맡은 글이면 쪽 이름이 그 자리와 달라 적지 않는다 (명세 133) */
function aboutCrumb({ aboutRoute, partOf }: AboutText, partIn: string, anchorIn: string | undefined): Crumb[] {
  const { part, anchor } = aboutRoute(partIn, anchorIn), p = partOf(part), key = (p.sections?.find((s, i) => sectionAnchor(s, i) === anchor) ?? p.sections?.[0])?.key
  return key && ABOUT_INDEX.tabs.some((x) => x.groups?.some((g) => g.items.includes(aboutPath(key)))) ? [] : [{ label: p.title }]
}

/** 원고 PDF 탭의 key. 예전에 연 탭은 key ''(이름순 첫 연구노트)일 수 있다: 적은 원고가 없으면 그 노트(목록 첫째)로 읽는다 (10/5 경로 key) */
export function msKeyOfPdfTab(t: { ms?: string }, manuscripts: ManuscriptInfo[]): string {
  const k = t.ms ?? ''
  return k === '' && !manuscripts.some((m) => m.key === '') && manuscripts[0] ? manuscripts[0].key : k
}

export function tabTitle(tab: Tab, summary: ResearchSummary | null, manuscripts: ManuscriptInfo[] = [], library: LibraryInfo | null = null, topics: Topic[] = [], ko = false): string {
  // ko: 피드백 부위 이름(data-ui-item)으로 쓸 한국어 이름
  const L = (k: string, e: string) => (ko ? k : t(k, e))
  switch (tab.k) {
    case 'overview': return L('첫 화면', 'Start')
    case 'todo':
    case 'records': return L('기록', 'Records')
    case 'tasks': return L('작업', 'Tasks')
    case 'agent-home': return L('에이전트', 'Agent')
    case 'agent-chats': return L('대화 목록', 'Conversations')
    case 'info': return L('프로젝트 정보', 'Project info')
    case 'agents': return L('규칙과 운영', 'Rules and operations')
    case 'status': return L('현황', 'Status')
    case 'changes': return L('변경사항', 'Changes')
    case 'repo': return L('저장소', 'Repository')
    case 'files': return L('저장소', 'Repository')
    case 'log': return L('기록', 'Records')
    case 'map': return L('지도', 'Map')
    case 'notes': return L('원고', 'Manuscript')
    case 'concepts': return L('개념노트', 'Concept notes')
    case 'papers': return L('문헌노트', 'Literature notes')
    case 'edits': return L('수정 검토', 'Edit review')
    case 'problems': return L('흐름', 'Flow')
    case 'verification': return L('기계 검증', 'Machine verification')
    case 'outputs': return L('작업물', 'Outputs')
    case 'statement': { const x = summary?.statements.find((y) => y.id === tab.sid); return x ? shortLabel(x) : tab.sid }
    case 'doc': return tab.name
    case 'file': return docTitle(tab.path) ?? tab.path.split('/').pop()!
    case 'task': return taskTitles.get(tab.task) ?? tab.task
    case 'output': return outputName(summary?.id ?? '', tab.id)
    case 'chat': return chatTitles.get(tab.chat) ?? L('대화', 'Conversation')
    case 'topic': return tab.tid === LOOSE_TOPIC_ID ? (ko ? LOOSE_NOTES_UI : LOOSE_NOTES_LABEL) : topics.find((x) => x.id === tab.tid)?.title ?? tab.tid
    case 'part': return manuscripts.flatMap((m) => m.parts).find((p) => p.file === tab.file && !p.line)?.title ?? manuscripts.find((m) => m.main === tab.file)?.name ?? docTitle(tab.file) ?? tab.file.split('/').pop()!
    case 'mspdf': { const m = manuscripts.find((x) => x.key === msKeyOfPdfTab(tab, manuscripts)); return `${L('원고 PDF', 'Manuscript PDF')}${m ? ` · ${m.name}` : ''}` }
    case 'concept': case 'paper': return library?.notes.find((n) => n.kind === tab.k && n.id === tab.id)?.title ?? tab.id
  }
}
