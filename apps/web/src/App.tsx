import { LIBRARY_RID, RESEARCH_TARGET, sameNoteFile, type UiSettings } from '@rw/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, subscribeEvents, type Chat, type RecordFile, type ResearchListItem, type ResearchSummary, type WorkbenchEvent } from './api'
import { useFeedbackNotify } from './feedbackNotify'
import { AGENT_OPEN, AgentPanel, CENTRAL_PAGE, ChatTab, useAgentNotify } from './AgentChats'
import { AppUpdateRail, appUpdateEvent } from './AppUpdate'
import { AgentSideBody, useTerminalAvailable } from './AgentSide'
import { FeedbackMode } from './FeedbackMode'
import { AskTextHost } from './askText'
import { TutorialHost } from './tutorialGuide'
import { ProjectConceptTab } from './ProjectConceptTab'
import { ConceptSidePanel } from './ConceptNotes'
import { ConceptRecordsPanel } from './ConceptRecords'
import { GLOBAL_PAGES, globalPageOf, PhoneTabs } from './globalPages'
import { RegisterDialog } from './RegisterDialog'
import { projectColor, setProjectColors } from './format'
import { HomePage } from './HomePage'
import { WorkPage } from './LogPage'
import { taskTitles } from './taskView'
import { ManuscriptPdfTab, PartTab } from './Manuscript'
import { AgentEditsPage, Lazy, MapPage, prefetchLazyPages, TaskReport } from './lazyPages'
import { NotesPage } from './NotesPage'
import { NOTE_KIND_LABEL } from './NewNote'
import { provesOf } from './notes'
import { StatementTab } from './StatementTab'
import { DocTab, MaterialsNav } from './Materials'
import { RepoFileTab } from './RepoFileTab'
import { commentsChanged, manuscriptTarget, OPEN_CONTEXT, targetOfTab } from './Comments'
import { figuresMaybeChanged } from './figureEmbed'
import { LibraryNote } from './Library'
import { QuickMemo } from './memo'
import { OPEN_RIGHT, rightHiddenNow, setRightMode, useRightMode, type RightMode } from './noteScreen'
import { RightRail } from './RightRail'
import { RecordsPanel } from './RecordsPanel'
import { recordPdfTab, recordRoute } from './recordsPanelHelpers'
import { NoteInfo, RightSidebar } from './RightSidebar'
import { TaskAgentPanel, TaskInfo, useFormat2Task } from './taskSide'
import { OutputsPage } from './OutputsPage'
import { OutputInfo } from './OutputInfo'
import { CHATS_PAGE, OUTPUTS_PAGE } from './agentChatGroups'
import { TopBar } from './TopBar'
import { crumbsOf, msKeyOfPdfTab, tabTitle } from './appCrumbs'
import { useAppKeys } from './appHooks'
import { SideResize, useSideWidth } from './sideWidth'
import { PageHeadingToc } from './pageToc'
import { OverviewPage } from './OverviewPage'
import { AgentsPage, ProjectInfoPage, StatusPage } from './ProjectInfoPage'
import { ChangesPage } from './ChangesPage'
import { FilesPage } from './FilesPage'
import { useProjectIssues } from './projectIssues'
import { RailProjects } from './RailProjects'
import { SearchOverlay } from './Search'
import { TopicPage } from './Topics'
import { invalidatePluginChange, PluginPage } from './plugins'
import { moveId, railProjects } from './projectProfile'
import { railDragImage, useRailSlide } from './railDrag'
import { setFeedbackNote } from './feedbackNote'
import type { ProfilePatch } from './ProjectProfileFields'
import { go, useRoute, type Route } from './router'
import { useProjectData } from './projectData'
import { batchInvalidation, invalidationKeys, qk, slowInvalidationKeys } from './queries'
import { recordWrites } from './useRecordActions'
import { noteOfRoute, ResearchNav } from './Sidebar'
import { usePhone, usePhoneCloses, useGlobalRight, useLeftSide, useStoredFlag } from './phoneLayout'
import { applyUi, cachedUi } from './ui'
import { useScreenLayout } from './useScreenLayout'
import { FLASH_EVENT, noteError, type FlashAction, type FlashMessage } from './flash'
import { useProjectRemove } from './projectRemove'
import { usePublishFailureFlash } from './RecordsPublish'
import { hasVisibleManuscriptEditor, homeShown, isSection, manuscriptPdfTab, retargetNoteTabs, showBeside, tabKey, useLayout, useWorkspaceDragging, Workspace, type Tab, type TabRenderContext, type WorkspaceOpenRequest } from './Workspace'
import { t } from './i18n'
import { CrashScreen } from './CrashScreen'
import { usePickToFeedback } from './elementPicker'
import { EmptyBox } from './parts/Empty'
import { Button, TextButton } from './parts/Button'
import { Toast } from './parts/Toast'

export type { FlashAction } from './flash'


export function App() {
  const route = useRoute()
  const regDraft = route.page === 'home' ? route.register : undefined // #/register?title=… 링크가 채워 여는 등록 창 (12/14 피드백 14:44)
  // 맥 알림 (창을 보고 있지 않을 때): 에이전트가 답을 마치거나 내 차례가 될 때, 피드백이 새로 확인 필요가 될 때
  useAgentNotify(); useFeedbackNotify()
  const rid = 'rid' in route ? route.rid : null
  /** 연구 하나에 속하지 않는 화면: 홈과 globalPages.tsx의 화면. 연구 사이드바가 필요 없다 */
  const globalPage = route.page === 'home' || !!globalPageOf(route.page)
  const [researches, setResearches] = useState<ResearchListItem[] | null>(null)
  // 프로젝트 색: 고른 색과 자동 색이 겹치지 않게 목록 전체로 정한다 (자식이 그리기 전에)
  useMemo(() => { if (researches) setProjectColors(researches) }, [researches])
  /** 아직 화면 캐시(queries.ts)로 옮기지 않은 화면이 다시 받는 신호. 파일 알림 · 저장 뒤에 오른다 */
  const [version, setVersion] = useState(0)
  const [search, setSearch] = useState(false)
  const closeSearch = useCallback(() => setSearch(false), [])
  // 다른 화면으로 가면(뒤로 가기 포함) 검색 창을 닫는다
  useEffect(() => setSearch(false), [route])
  const [dialog, setDialog] = useState<'register' | null>(null)
  const [ui, setUi] = useState<UiSettings>(cachedUi)
  /**
   * 화면에 제목(h1)이 따로 없으면 제목줄의 마지막 위치를 그 화면의 제목으로 알린다 (에이전트·화면 읽기 프로그램용, 보이는 모양은 그대로).
   * 화면이 자료를 읽어 와 제목을 늦게 그리기도 해서, 그려진 것을 보고 정한다
   */
  const [pageH1, setPageH1] = useState(false)
  // h1이 들어오거나 나갈 때만, 한 그림(frame)에 한 번 본다. 화면을 옮길 때도 본다(탭은 숨기기만 해서 노드가 바뀌지 않는다).
  // (10/5 리뷰: 노드가 바뀔 때마다 바로 크기를 재서 화면 하나 옮길 때 레이아웃을 네 번쯤 강제로 계산했다)
  useEffect(() => {
    let frame = 0
    const check = () => { frame = 0; setPageH1([...document.querySelectorAll('h1')].some((h) => !h.hasAttribute('role') && h.getClientRects().length > 0)) }
    const later = () => { if (!frame) frame = requestAnimationFrame(check) }
    const hasH1 = (n: Node) => n instanceof Element && (n.tagName === 'H1' || n.querySelector('h1') !== null)
    later()
    const mo = new MutationObserver((records) => { if (records.some((r) => [...r.addedNodes].some(hasH1) || [...r.removedNodes].some(hasH1))) later() })
    mo.observe(document.body, { childList: true, subtree: true })
    return () => { mo.disconnect(); cancelAnimationFrame(frame) }
  }, [route])
  const [error, setError] = useState<string | null>(null)
  const [layout, setLayout] = useLayout(rid)
  /** 에이전트 패널은 오른쪽 사이드바의 에이전트 칸이다 (10/22 안 A. 「작업 화면 아래」 자리는 11/28에 없앰) */
  const rightMode = useRightMode()
  const [recordOpenRequest, setRecordOpenRequest] = useState<WorkspaceOpenRequest | null>(null)
  const workspaceDragging = useWorkspaceDragging()
  // 프로젝트 밖 화면의 오른쪽 사이드바 (라이브러리 정보 등, globalPages.tsx의 right). 프로젝트의 것(layout.ctx)과 따로 기억한다
  const [globalRight, setGlobalRight, closeGlobalRight] = useGlobalRight(route.page === 'about'), globalRightHere = useRef(false), [agentSide, setAgentSide] = useStoredFlag('rw-agent-side', false), agentSideHere = useRef(false), agentColHere = useRef(false) // 아래 globalRightAble · agentSideAble
  // 질문을 남기면 답이 붙는 오른쪽 사이드바를 적기 갈래로 연다 (Comments.tsx의 OPEN_CONTEXT), 노트 머리줄의 말풍선 (noteScreen.ts의 OPEN_RIGHT). 지식 화면 등은 그 화면의 것 (11/5 19:50)
  useEffect(() => {
    const openCtx = () => setLayout((l) => (l.ctx ? l : { ...l, ctx: true })), open = () => { if (agentColHere.current) return; if (agentSideHere.current) setAgentSide(true); else if (globalRightHere.current) setGlobalRight(true); else openCtx() }
    const ask = () => { setRightMode('records'); open() }
    // 노트의 고른 글 메뉴 「에이전트에게」 (ChatComposer.tsx의 sendToAgent): 오른쪽 사이드바의 에이전트 칸을 연다
    const agent = () => { setRightMode('agent'); openCtx() }
    window.addEventListener(OPEN_CONTEXT, ask); window.addEventListener(OPEN_RIGHT, open); window.addEventListener(AGENT_OPEN, agent)
    return () => { window.removeEventListener(OPEN_CONTEXT, ask); window.removeEventListener(OPEN_RIGHT, open); window.removeEventListener(AGENT_OPEN, agent) }
  }, [setLayout, setGlobalRight, setAgentSide])
  const [sideOpen, setSideOpen, closeSides] = useLeftSide(route.page === 'agent')
  usePhoneCloses(usePhone(), JSON.stringify(route), () => { closeSides(); closeGlobalRight(); setAgentSide(false); setLayout((l) => (l.ctx ? { ...l, ctx: false } : l)) })
  const [quickMemo, setQuickMemo] = useState(false); const [feedback, setFeedback] = useState(false)
  // 대화 입력란의 화면 고르기에서 「피드백으로 남기기」를 고른 부위: 피드백 모드를 그 부위의 창으로 연다 (11/30 시안 2절 안 A)
  const [feedbackAt, clearFeedbackAt] = usePickToFeedback(() => setFeedback(true))
  const closeFeedback = useCallback(() => { setFeedback(false); clearFeedbackAt() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [toast, setToast] = useState<FlashMessage | null>(null); const toastTimer = useRef<number | undefined>(undefined)
  const flash = useCallback((message: string, action?: FlashAction, error?: boolean) => {
    setToast({ message, action, error }); if (error) noteError(message)
    window.clearTimeout(toastTimer.current)
    if (!error) toastTimer.current = window.setTimeout(() => setToast(null), action ? 8000 : 2200)
  }, []); useEffect(() => () => window.clearTimeout(toastTimer.current), [])
  useEffect(() => {
    const show = (event: Event) => { const { message, action, error } = (event as CustomEvent<FlashMessage>).detail; flash(message, action, error) }
    window.addEventListener(FLASH_EVENT, show)
    return () => window.removeEventListener(FLASH_EVENT, show)
  }, [flash])
  const bus = useMemo(() => new EventTarget(), [])
  const rapi = useMemo(() => (rid ? api.research(rid) : null), [rid])

  // ---------- 불러오기 ----------
  const [sandbox, setSandbox] = useState(false)
  // 목록은 화면 캐시(qk.researches)와 함께 둔다: 다른 화면이 그 키를 다시 받게 하면(다른 컴퓨터의 프로젝트 등록 등) 레일과 홈도 바뀐다 (10/22 맥미니 "등록을 눌렀는데 달라지는 것이 없어")
  const researchClient = useQueryClient()
  const researchList = useQuery({ queryKey: qk.researches, queryFn: () => api.researches() })
  useEffect(() => { if (researchList.data) { setResearches(researchList.data.researches); setSandbox(researchList.data.sandbox) } }, [researchList.data])
  useEffect(() => { if (researchList.error) setError(researchList.error.message) }, [researchList.error])
  const loadResearches = useCallback(() => api.researches().then((r) => { researchClient.setQueryData(qk.researches, r); setResearches(r.researches); setSandbox(r.sandbox); return r.researches }), [researchClient])
  useProjectRemove(loadResearches, route) // 목록에서 제거: 프로젝트 정보 아래 칸 (projectRemove.tsx)
  // 따로 받는 화면은 첫 화면이 뜬 뒤 한가할 때 미리 받아 둔다 (lazyPages.tsx)
  useEffect(() => { prefetchLazyPages() }, [])

  // 요약은 화면 캐시에 프로젝트마다 둔다 (키에 프로젝트가 들어 있어 늦게 온 앞 프로젝트의 요약이 새 화면에 들어가지 않는다)
  const client = useQueryClient()
  const summaryQuery = useQuery({ queryKey: qk.summary(rid ?? ''), queryFn: () => rapi!.summary(), enabled: !!rapi })
  const summary: ResearchSummary | null = rapi ? summaryQuery.data ?? null : null
  // 프로젝트를 옮기면 앞 프로젝트의 요약 오류 문장은 지우고, 새 프로젝트의 요약 오류(캐시에 있던 것도)를 보인다
  useEffect(() => { setError(summaryQuery.error?.message ?? null) }, [rid, summaryQuery.error])
  /** 저장한 뒤: 이 프로젝트의 자료와 라이브러리를 다시 받고, 옮기지 않은 화면도 다시 받게 한다 */
  const changed = useCallback(() => {
    if (rid) void client.invalidateQueries({ queryKey: qk.project(rid) })
    void client.invalidateQueries({ queryKey: qk.library })
    setVersion((v) => v + 1)
  }, [client, rid])
  // 파일 감시 알림은 몰려서 온다 (저장 한 번, 에이전트가 파일 여러 개를 한꺼번에 바꿀 때).
  // 화면 캐시는 알림이 바꾸는 자료만 잠깐(0.4초) 모아 한 번 다시 받는다. 옮기지 않은 화면은 version을 같은 식으로 모아 올린다
  const [invalidation, slowInvalidation] = useMemo(() => [batchInvalidation(client), batchInvalidation(client, 15_000)] as const, [client]) // 느린 쪽: 앱 고치기 대화 알림의 큰 피드백 자료를 15초 모아 (slowInvalidationKeys)
  useEffect(() => () => { invalidation.cancel(); slowInvalidation.cancel() }, [invalidation, slowInvalidation])
  const changeTimer = useRef<number | undefined>(undefined)
  const changedSoon = useCallback(() => {
    window.clearTimeout(changeTimer.current)
    changeTimer.current = window.setTimeout(() => setVersion((v) => v + 1), 400)
  }, [])
  useEffect(() => () => window.clearTimeout(changeTimer.current), [])
  const homeTimer = useRef<number | undefined>(undefined)
  const bumpHome = useCallback(() => {
    window.clearTimeout(homeTimer.current)
    homeTimer.current = window.setTimeout(() => setVersion((v) => v + 1), 400)
  }, [])
  const { library, libraryChanged, manuscripts, topics, notes, notesOf, notesChanged } = useProjectData(rid)
  // 주제를 바꿔 옮겨 간 노트(10/13 주제 폴더)를 옛 경로로 연 탭·주소는 지금 경로로 바꾼다
  const routeFile = route.page === 'part' && route.rid === rid ? route.file : null
  useEffect(() => {
    const own = notes
    if (!rid || notesOf !== rid || !own.length) return
    const files = new Set(own.map((n) => n.file))
    const moved = (file: string) => (files.has(file) ? undefined : own.find((n) => sameNoteFile(n.file, file))?.file)
    setLayout((l) => retargetNoteTabs(l, moved))
    const to = routeFile ? moved(routeFile) : undefined
    if (to) go({ page: 'part', rid, file: to })
  }, [notes, notesOf, routeFile, rid, setLayout])
  const issues = useProjectIssues(researches)
  // 기록을 저절로 올리다 실패하면 화면 아래 알림 (10/19 안 B)
  usePublishFailureFlash(rid)
  const msOfFile = (file: string) => manuscripts.find((m) => m.main === file || m.parts.some((p) => p.file === file)) ?? null
  const msKeyOfTab = (t: { ms?: string }) => msKeyOfPdfTab(t, manuscripts)
  // Document kind is display metadata; tab titles remain stable feedback targets.
  const kindOf = (tab: Tab): string | null => {
    if (tab.k === 'part' || tab.k === 'mspdf') {
      const ms = tab.k === 'part' ? msOfFile(tab.file) : manuscripts.find((m) => m.key === msKeyOfTab(tab))
      return ms ? NOTE_KIND_LABEL[ms.kind] : null
    }
    return tab.k === 'concept' ? t('개념노트', 'Concept note') : tab.k === 'paper' ? t('문헌노트', 'Literature note') : null
  }
  // 파일 변경 알림: 목록·개괄을 새로 읽는다. 연결은 한 번만 연다 (화면을 옮길 때마다 다시 열면 그 사이의 알림을 놓친다). 처리는 지금 화면의 것
  const onWorkbenchEvent = useRef<(e: WorkbenchEvent) => void>(() => undefined)
  onWorkbenchEvent.current = (e: WorkbenchEvent) => {
    // 에이전트가 쓰는 중인 글: 열린 대화에 그대로 붙인다 (다시 받지 않는다)
    if (e.type === 'agent-draft') { client.setQueryData<Chat>(qk.agentChat(e.id), (c) => (c?.state === 'running' ? { ...c, draft: e.text } : c)); return }
    if (appUpdateEvent(e)) return // 앱 업데이트 알림(화면을 바꿔 끼움 · 다시 시작 대기)은 AppUpdate.tsx가 다룬다
    if (e.type === 'plugins') { invalidatePluginChange(client); return } // 설정 › 기능 설치 · 제거 (plugins/index.tsx)
    figuresMaybeChanged()
    // 화면 캐시: 알림이 바꾸는 자료만 (어느 프로젝트의 것이든. 홈의 프로젝트별 자료도 이것으로 새로워진다)
    invalidation.add(invalidationKeys(e)); slowInvalidation.add(slowInvalidationKeys(e))
    // 공용 라이브러리(개념노트·그림·논문)는 어느 프로젝트의 것도 아니다: 지금 화면을 잠깐 모았다가 다시 읽는다
    if (e.type === 'library') {
      // 개념노트 · 논문 기록 파일(.workbench/comments/concept-<id>.md · paper-<키>.md)이 바뀌면 열린 기록 패널 · 본문 · PDF 칠도 다시 읽는다
      const record = e.part === 'records' && /^workbench\/comments\/((?:concept|paper)-[^/]+)\.md$/.exec(e.file)
      if (record) commentsChanged(LIBRARY_RID, record[1]!)
      bumpHome(); return
    }
    if (e.type === 'comments') commentsChanged(e.research, e.target)
    if (e.research === rid) changedSoon()
    if (e.type === 'research') void loadResearches()
  }
  // 다시 붙었을 때(서버 재시작·잠자기 뒤): 끊긴 동안 바뀐 것을 한 번 다시 읽는다
  const onReconnect = useRef<() => void>(() => undefined)
  onReconnect.current = () => { void loadResearches().then(() => setError(null), () => undefined); void client.invalidateQueries(); changedSoon(); bumpHome() }
  useEffect(() => subscribeEvents((e: WorkbenchEvent) => {
    bus.dispatchEvent(new CustomEvent('rw', { detail: e }))
    onWorkbenchEvent.current(e)
  }, () => onReconnect.current()), [bus])

  // 화면 설정: 정본은 서버의 config.yaml. 바꾸면 바로 입히고 서버에 저장한다
  useEffect(() => { api.settings().then((u) => { setUi(u); applyUi(u) }).catch(() => undefined) }, [])
  const changeUi = useCallback((patch: Partial<UiSettings>) => {
    setUi((prev) => { const next = { ...prev, ...patch }; applyUi(next); return next })
    api.saveSettings(patch).catch((e: Error) => flash(t(`설정을 저장하지 못했습니다 — ${e.message}`, `Could not save settings: ${e.message}`)))
  }, [flash])
  // 첫 화면 위젯 배치: 고친 화면 종류만 저장한다 (useScreenLayout.ts)
  const setScreenLayout = useScreenLayout(setUi, flash)
  /** 사이드바를 쓰는 전역 화면 (지식: 개념노트 목록) */
  const globalSide = globalPageOf(route.page)?.side
  const globalRightAble = globalRightHere.current = !!globalPageOf(route.page)?.right?.(route)
  // 오른쪽 사이드바가 없는 전역 화면은 그 자리에서 에이전트와 대화한다 (11/16 "모든 페이지에서 오른쪽 사이드바로", AgentSide.tsx). 에이전트 화면(새 대화 · 중앙)은 터미널만 (이 컴퓨터에서 연 화면, 11/19). 대화를 연 에이전트 화면은 대화 머리의 「>_」가 오른쪽 칸을 터미널로 바꾸고 「터미널에서 실행」도 그 칸이 받는다 (WorkAside.tsx의 useSideColumn, 11/19 B1)
  const terminalHere = useTerminalAvailable(), agentCol = agentColHere.current = route.page === 'agent' && !!route.id && ![CENTRAL_PAGE, OUTPUTS_PAGE, CHATS_PAGE].includes(route.id), agentSideAble = agentSideHere.current = globalPage && !globalRightAble && (route.page !== 'agent' || (terminalHere && !agentCol)), agentSideShown = agentSideAble && agentSide
  const showSide = (!globalPage && !!rid && sideOpen) || (!!globalSide && sideOpen)
  const rightOpenNow = globalPage ? (agentSideAble ? agentSide : globalRight) : layout.ctx, toggleRight = () => { if (agentSideAble) setAgentSide((v) => !v); else if (globalPage) setGlobalRight((v) => !v); else setLayout((l) => ({ ...l, ctx: !l.ctx })) }
  // 오른쪽 레일 (11/28): 버튼 하나가 오른쪽 사이드바의 칸 하나. 사이드바가 닫혀 있을 때 보일 칸은 화면 종류로 정한다(열려 있으면 사이드바가 알린다, noteScreen.ts의 useRightSlotsOwner)
  const rightAble = (!!rid && !globalPage) || globalRightAble || agentSideAble
  // 열린 것에 정보가 없으면(주제 · 프로젝트 첫 화면 · PDF 등) 정보 칸 버튼을 보이지 않는다 (11/28 틀 「빈 칸을 열어 두지 않는다」)
  const focusPane = layout.panes[layout.split ? layout.focus : 0], focusTab = homeShown(layout, route.page) ? undefined : focusPane?.tabs.find((x) => tabKey(x) === focusPane.active)
  const docTask = useFormat2Task(rid, focusTab?.k === 'task' ? focusTab.task : undefined)
  // 맡긴 일 보고서도 정보 칸이 있다 (11/30 8c, TaskInfo.tsx). 작업물 화면은 고른 작업물의 정보 (12/2 「작업물 · Outputs」)
  const outputsHere = homeShown(layout, route.page) && route.page === 'outputs'
  const infoHere = outputsHere || (focusTab?.k === 'part' ? notes.some((n) => n.file === focusTab.file) : focusTab?.k === 'task' || (focusTab?.k === 'concept' && library?.notes.find((n) => n.kind === 'concept' && n.id === focusTab.id)?.format === 'md'))
  const rightFallback: RightMode[] = agentSideAble ? ['agent'] : globalPage ? ['info', 'agent'] : infoHere ? ['agent', 'info', 'records'] : ['agent', 'records']
  const pickRight = (m: RightMode, on: boolean) => {
    if (on) { toggleRight(); return }
    setRightMode(m)
    if (!rightOpenNow) toggleRight()
  }
  const sideW = useSideWidth('left'), rightW = useSideWidth('right')

  // 상단바 단추와 ⌥⌘\가 같은 일: 열려 있어도 보일 칸이 없으면(논문 목록에서 고른 것이 없을 때) 에이전트 칸을 연다
  const pressRight = () => { if (rightOpenNow && rightHiddenNow()) setRightMode('agent'); else toggleRight() }
  const rightKey = useRef(pressRight)
  rightKey.current = pressRight
  useAppKeys({ dialog, quickMemo, feedback, search, rid, setSideOpen, setSearch, setQuickMemo, rightKey })

  // 레일의 프로젝트 버튼도 끌어서 순서를 바꾼다 (10/7 18:07). 홈 목록·카드와 같은 순서(설정)에 저장한다
  const [railDrag, setRailDrag] = useState<{ from: string | null; over: string | null }>({ from: null, over: null })
  // 10/7 18:07 피드백: 끄는 그림은 둥근 네모만, 끄는 동안 다른 버튼이 비켜나 놓일 자리를 보인다
  const railIds = railProjects(researches ?? [], rid).map((x) => x.id)
  const railShown = railDrag.from && railDrag.over ? moveId(railIds, railDrag.from, railDrag.over) : railIds
  const railBox = useRef<HTMLDivElement>(null)
  useRailSlide(railBox, railShown.join('\n'))

  if (error && !researches) return <div className="fatal">{t('서버에 연결하지 못했습니다', 'Could not connect to the server')}: {error}<p className="muted">{t('서버가 다시 켜지면 이 화면은 자동으로 돌아옵니다.', 'This screen comes back by itself when the server is up again.')}</p></div>

  const current = researches?.find((r) => r.id === rid)
  /** 지금 연 노트 (연구노트 · 계산 노트) */
  const openNote = noteOfRoute(route, notes)
  setFeedbackNote(openNote && current ? `${current.title} › ${openNote.title} (${openNote.file})` : undefined)
  const crumbs = crumbsOf({ current, rid, route, openNote, topics, library, msOfFile, summary, titles: taskTitles })
  const place = [...crumbs.map((c) => c.label), ...(openNote ? [openNote.title] : [])]

  // 브라우저 탭·기록에 지금 화면이 보이게 (에이전트가 어느 화면인지 제목으로 안다). 같은 값이면 브라우저가 무시한다
  // 앱으로 설치한 창(standalone)은 브라우저가 창 제목 앞에 앱 이름을 붙이므로 화면 이름만 둔다 (10/8 "Emergence Workbench - 홈 — Emergence Workbench")
  const standalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches
  document.title = place[0] === 'Emergence Workbench' ? 'Emergence Workbench'
    : standalone ? [...place].reverse().join(' ‹ ')
    : `${[...place].reverse().join(' ‹ ')} — Emergence Workbench`

  /** 왼쪽 띠의 화면 버튼 (globalPages.tsx) */
  const railDragProps = (id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent<HTMLElement>) => {
      e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id)
      railDragImage(e)
      setRailDrag({ from: id, over: null })
    },
    onDragEnd: () => setRailDrag({ from: null, over: null }),
    // 끄는 버튼 자신 위에서는 놓일 자리를 그대로 둔다 (자리가 바뀌며 앞뒤로 흔들리지 않게)
    onDragOver: (e: React.DragEvent) => { if (railDrag.from && id !== railDrag.from && railDrag.over !== id) setRailDrag({ ...railDrag, over: id }) },
  })
  const railDropProps = {
    onDragOver: (e: React.DragEvent) => { if (railDrag.from) e.preventDefault() },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      const { from, over } = railDrag
      setRailDrag({ from: null, over: null })
      if (!from || !over || from === over || !researches) return
      // 띠에 없는 프로젝트(멈춤 · 완료)의 자리는 그대로: 전체 순서에서 옮긴다
      const ids = moveId(researches.map((x) => x.id), from, over)
      const byId = new Map(researches.map((x) => [x.id, x]))
      setResearches(ids.map((x) => byId.get(x)!))
      api.setOrder(ids).then((r) => setResearches(r.researches)).catch((err: Error) => flash(t(`순서를 저장하지 못했습니다 — ${err.message}`, `Could not save the order: ${err.message}`)))
    },
  }
  const railOn = (g: (typeof GLOBAL_PAGES)[number]) => route.page === g.page || GLOBAL_PAGES.some((x) => x.page === route.page && x.under === g.page)
  const railPage = (g: (typeof GLOBAL_PAGES)[number]) => (
    <button key={g.page} className={`rail-btn tip-right${railOn(g) ? ' on' : ''}`} aria-current={railOn(g) ? 'page' : undefined} data-ui={g.label} data-tip={g.tip} aria-label={g.aria}
      onClick={() => go(g.railTo?.() ?? ({ page: g.page } as Route))}>{g.icon}{g.badge?.(version)}</button>
  )

  /** 프로젝트 성격 · 분야 · 진행 상태 (이 컴퓨터의 설정에만) */
  const setProfile = (patch: ProfilePatch, message: string): Promise<void> => {
    if (!rid) return Promise.resolve()
    return api.setProfile(rid, patch).then(() => loadResearches()).then(() => flash(message)).catch((e: Error) => { flash(e.message); throw e })
  }
  const manuscriptOfRecord = (target: string) => manuscripts.find((m) => manuscriptTarget(undefined, m.key).target === target)
  const firstPartOfRecord = (target: string) => manuscriptOfRecord(target)?.parts[0]?.file
  const openRecordPdf = (file: RecordFile) => {
    if (!rid) return false
    const destination = recordRoute(rid, file, firstPartOfRecord)
    const tab = recordPdfTab(file, (target) => manuscriptOfRecord(target)?.key)
    if (!destination || !tab) return false
    setRecordOpenRequest({ route: destination, tab })
    go(destination)
    return true
  }
  /** 작업 화면의 탭 하나를 그린다 */
  const renderTab = (t: Tab, context?: TabRenderContext) => {
    if (!rid || !summary || !rapi) return null
    switch (t.k) {
      case 'doc': return <DocTab rid={rid} name={t.name} rapi={rapi} />
      case 'file': return <RepoFileTab key={`${rid}/${t.path}`} rid={rid} path={t.path} />
      case 'part': return <PartTab key={`${rid}/${t.file}`} rid={rid} file={t.file} info={msOfFile(t.file)} rapi={rapi} summary={summary} bus={bus} onSaved={flash} library={library} onLibraryChanged={libraryChanged}
        row={notes.find((n) => n.file === t.file) ?? null} tocOwner={context?.focused ? tabKey(t) : null} onChanged={() => { changed(); notesChanged() }}
        onShowPdf={() => setLayout((l) => showBeside(l, manuscriptPdfTab(msOfFile(t.file)?.key ?? ''), tabKey(t)))} />
      case 'concept': return <ProjectConceptTab id={t.id} library={library} rid={rid} project={summary.research.title} tocOwner={context?.focused ? tabKey(t) : null} onChanged={libraryChanged} onSaved={flash} />
      case 'paper': return <LibraryNote key={`${t.k}/${t.id}`} kind={t.k} id={t.id} info={library} rid={rid} project={summary.research.title} onChanged={libraryChanged} onSaved={flash} />
      case 'mspdf': return <ManuscriptPdfTab key={msKeyOfTab(t)} rid={rid} info={manuscripts.find((m) => m.key === msKeyOfTab(t)) ?? null} rapi={rapi} onSaved={flash} version={version}
        active={context?.active ?? false} pairedEditor={hasVisibleManuscriptEditor(context?.visibleTabs ?? [], msKeyOfTab(t), (file) => msOfFile(file)?.key)} />
      // 옛 작업 탭(todo)은 기록 화면으로 합쳤다 (10/21): 남은 탭도 기록을 연다
      case 'todo': case 'records': return <WorkPage key="records" rid={rid} rapi={rapi} summary={summary} notes={notes} topics={topics} onSaved={flash} firstPartOf={firstPartOfRecord} onOpenPdf={openRecordPdf} version={version} />
      case 'log': return <WorkPage key="log" rid={rid} rapi={rapi} summary={summary} notes={notes} topics={topics} onSaved={flash} firstPartOf={firstPartOfRecord} onOpenPdf={openRecordPdf} focus="log" />
      case 'map': return <Lazy><MapPage key={rid} rid={rid} summary={summary} notes={notes} /></Lazy>
      // 플러그인의 페이지 (흐름, 설정 › 기능에서 제거하면 안내만)
      case 'problems': return <PluginPage name={t.k} rid={rid} route={route} kind={current?.kind} onSaved={flash} />
      case 'edits': return <Lazy><AgentEditsPage key={rid} rid={rid} selected={route.page === 'edits' ? route.key : undefined} version={version} onSaved={flash} /></Lazy>
      case 'chat': {
        // 대화 탭에는 다른 패널에서 보는 노트가 붙는다
        const at = layout.panes.findIndex((p) => p.tabs.some((x) => tabKey(x) === tabKey(t)))
        const n = at === -1 ? undefined : noteOfPane(1 - at)
        return <ChatTab key={t.chat} id={t.chat} auto={n && { kind: 'note', ref: n.file, label: n.title }} onSaved={flash} />
      }
      case 'task': return <Lazy><TaskReport key={`${rid}/${t.task}`} rid={rid} id={t.task} version={version} topics={topics} onSaved={flash} tocOwner={context?.focused ? tabKey(t) : null} /></Lazy>
      case 'topic': return <TopicPage key={t.tid} rid={rid} rapi={rapi} tid={t.tid} notes={notes} manuscripts={manuscripts} project={current?.title ?? summary.research.title} pc={projectColor(rid)}
        version={version} onChanged={() => { changed(); notesChanged() }} onSaved={flash} />
      case 'notes': case 'concepts': case 'papers': return <NotesPage key={t.k} show={t.k} rid={rid} rapi={rapi} summary={summary} notes={notes} manuscripts={manuscripts} library={library} onChanged={changed} onLibraryChanged={libraryChanged} onSaved={flash} />
      case 'statement': return <StatementTab key={`${rid}/${t.sid}`} rid={rid} sid={t.sid} rapi={rapi} summary={summary} notes={notes} bus={bus} onChanged={changed} />
      case 'agents': return <AgentsPage key="agents" rid={rid} rapi={rapi} version={version} />
      case 'status': return <StatusPage key="status" rid={rid} rapi={rapi} />
      case 'changes': return <ChangesPage key="changes" rid={rid} />
      // 저장소와 파일은 한 쪽이다(10/28 시안 1-2절). 예전 주소 #/…/files도 같은 쪽
      case 'outputs': return <OutputsPage key="outputs" rid={rid} />
      case 'repo': case 'files': return <FilesPage key="repo" rid={rid} rapi={rapi} root={summary.root} version={version} />
      case 'info': return (
        <ProjectInfoPage rid={rid} rapi={rapi} summary={summary} notes={notes} manuscripts={manuscripts}
          project={current} all={researches ?? []} onProfile={setProfile}
          onChanged={() => { changed(); void loadResearches() }} onSaved={flash} />
      )
      case 'overview': return (
        <OverviewPage rid={rid} rapi={rapi} summary={summary} notes={notes} project={current?.title ?? summary.research.title} pc={projectColor(rid)} anchor={route.page === 'overview' ? route.anchor : undefined}
          listed={current} all={researches ?? []} onProfile={setProfile} layout={ui.layouts?.project} onLayout={(next) => setScreenLayout('project', next)} wideLayout={ui.layouts?.projectWide} onWideLayout={(next) => setScreenLayout('projectWide', next)} layoutKnown={ui.layoutKnown}
          onChanged={() => { changed(); notesChanged() }} onSaved={flash} />
      )
    }
  }

  /** 지금 칸에서 보는 노트 (에이전트 입력란에 저절로 붙는다) */
  const noteOfPane = (i: number) => {
    const p = layout.panes[i]
    const t = homeShown(layout, route.page) && i === (layout.split ? layout.focus : 0) ? undefined : p?.tabs.find((x) => tabKey(x) === p.active)
    const row = t?.k === 'part' ? notes.find((n) => n.file === t.file) : undefined
    return row ? { file: row.file, title: row.title } : t?.k === 'part' ? { file: t.file, title: tabTitle(t, summary, manuscripts, library, topics) } : undefined
  }
  const agentNote = noteOfPane(layout.split ? layout.focus : 0)
  /** 나란히: 대화를 다른 칸의 탭으로 열고 패널은 닫는다 */
  const openChatBeside = (id: string) => {
    setLayout((l) => { const p = l.panes[l.split ? l.focus : 0]; return showBeside(l, { k: 'chat', chat: id }, p.active ?? '') })
    if (rightMode === 'agent') setRightMode('info')
  }
  const agentPanelOf = (key: string, recordTarget?: { target: string; title: string; source?: string }, r = rid) => r ? <AgentPanel key={key} rid={r} note={agentNote} onSaved={flash} onBeside={openChatBeside} terminal recordTarget={recordTarget} /> : null

  return (
    <div className={`shell${sandbox ? ' sandbox' : ''}`}>
      {sandbox && (
        <div className="sandbox-bar" role="note" data-ui="예제 모드 띠">
          {t('개발용 예제 모드 — 설정과 연구는 저장소 안 .sandbox/ 복사본입니다. 내 연구로 쓰려면 터미널에서 ', 'Sample mode for development: settings and projects are copies in .sandbox/ inside the repository. To use it for your own projects, run ')}<code>zsh scripts/install.sh</code>{t('을 한 번 하고 주소 :5174를 여세요.', ' once in the terminal and open port :5174.')}
        </div>
      )}
      <TopBar crumbs={crumbs} heading={!pageH1} home={route.page === 'home'} leftToggle={(!!rid && !globalPage) || !!globalSide} sideOpen={sideOpen} onSide={() => setSideOpen((v) => !v)}
        rightToggle={rightAble}
        rightOpen={rightOpenNow} onRight={pressRight} search={search} onSearch={() => setSearch(true)}
        feedback={feedback} onFeedback={() => { clearFeedbackAt(); setFeedback((v) => !v) }} />

      <div className={`body${showSide ? '' : ' no-side'}${agentSideShown ? ' with-agent' : ''}${rightAble ? ' with-rrail' : ''}`} style={{ '--side-w': `${sideW}px`, ...(rightW > 0 && { '--right-w': `${rightW}px` }) } as React.CSSProperties}>
        <nav className="rail" aria-label={t('공간', 'Spaces')} data-ui="왼쪽 띠">
          {GLOBAL_PAGES.filter((g) => g.rail === 'home').map(railPage)}<span className="rail-hr" />
          {researches && <RailProjects box={railBox} ids={railIds} order={railShown} researches={researches} rid={rid} issues={issues} dragging={railDrag.over ? railDrag.from : null}
            dragProps={railDragProps} dropProps={railDropProps} onOpen={(id) => go({ page: 'overview', rid: id })} onRegister={() => setDialog('register')} />}
          <span className="rail-hr" />
          {GLOBAL_PAGES.filter((g) => g.rail === 'top').map(railPage)}
          <span className="sp" />
          <AppUpdateRail />
          {GLOBAL_PAGES.filter((g) => g.rail === 'bottom').map(railPage)}
        </nav>
        <PhoneTabs route={route} />

        {showSide && <aside className="side" data-ui="사이드바">
          <SideResize edge="left" />
          {globalSide ? (
            <div className="side-scroll">{globalSide({ route, version, library, onLibraryChanged: libraryChanged, ui, onUi: changeUi, onLayout: setScreenLayout, onSaved: flash, rightOpen: globalRightAble && globalRight, sideOpen: showSide, onSide: () => setSideOpen(true) })}</div>
          ) : current && <>
            {/* 프로젝트 이름은 제목줄에만 둔다 (10/3 피드백: 중복 없애기) */}
            <div className="side-scroll project-side-scroll">
              {summary && rapi ? <ResearchNav rid={current.id} rapi={rapi} route={route} kind={current.kind} askCount={issues.records[current.id] ?? 0} taskCount={issues.tasks[current.id] ?? 0} confirmCount={issues.confirm[current.id] ?? 0} manuscripts={manuscripts} topics={topics} notes={notes}
                materials={rapi && <MaterialsNav rid={current.id} rapi={rapi} route={route} onSaved={flash} library={library} onLibraryChanged={libraryChanged} />} /> : <EmptyBox className="space-empty">{current.problem ?? (error ? t('프로젝트를 읽지 못했습니다.', 'Could not read the project.') : t('불러오는 중…', 'Loading…'))}</EmptyBox>}
            </div>
          </>}
        </aside>}

        <CrashScreen inside resetKey={location.hash}>{globalPageOf(route.page) ? (<>
          {globalPageOf(route.page)!.render({ route, version, library, onLibraryChanged: libraryChanged, ui, onUi: changeUi, onLayout: setScreenLayout, onSaved: flash, rightOpen: globalRightAble && globalRight, sideOpen: showSide, onSide: () => setSideOpen(true) })}
          {/* 그 화면 본문의 제목을 왼쪽 사이드바 목차로 (pageToc.tsx, 11/30) */}
          <PageHeadingToc />
        </>) : route.page === 'home' ? (
          researches ? <HomePage researches={researches} issues={issues.counts} judgeTasks={issues.tasks} agentEdits={issues.edits} askRecords={issues.records} flowTurns={issues.problems} reviewDocs={issues.reviews} layout={ui.layouts?.home} onLayout={(next) => setScreenLayout('home', next)} onReordered={(list) => setResearches(list)} onRegister={() => setDialog('register')} onSaved={flash} /> : <main className="stage full"><section className="pane"><div className="page-body"><p className="muted">{error ?? t('불러오는 중…', 'Loading…')}</p></div></section></main>
        ) : !rid || !summary || !rapi ? (
          <main className="stage full">
            <section className="pane">
              <div className="page-body">
                {researches?.length === 0
                  ? <>
                    <h1 className="h-title">Emergence Workbench</h1>
                    <p className="h-sub">{t('아래 「프로젝트 등록」에서 새로 만들거나, 쓰던 GitHub 저장소나 폴더를 가져와 시작하세요. 가져온 저장소는 옮기지 않고 그 안에 workbench/ 폴더만 만듭니다.', 'Start with Register project below: start a new one, or bring in a GitHub repository or folder you already have. A repository you bring in stays where it is; only a workbench/ folder is created inside it.')}</p>
                    <div><Button primary onClick={() => setDialog('register')}>{t('프로젝트 등록', 'Register project')}</Button></div>
                  </>
                  : <p className="muted">{error ? <>{error} · <TextButton href="#/">{t('홈으로 가기', 'Go to Home')}</TextButton></> : t('불러오는 중…', 'Loading…')}</p>}
              </div>
            </section>
          </main>
        ) : (
          <div className="ws-col"><Workspace kindOf={kindOf} rid={rid}
            ownPdfOf={(t) => { const m = t.k === 'part' ? msOfFile(t.file) : null; return m && m.kind !== 'paper' && m.main === (t as { file: string }).file ? manuscriptPdfTab(m.key) : null }} route={route} layout={layout} setLayout={setLayout} dragging={workspaceDragging}
            openRequest={recordOpenRequest} onOpened={() => setRecordOpenRequest(null)} onCloseFailed={flash}
            titleOf={(t) => tabTitle(t, summary, manuscripts, library, topics)}
            uiTitleOf={(t) => tabTitle(t, summary, manuscripts, library, topics, true)}
            renderTab={(t, c) => <CrashScreen inside>{renderTab(t, c)}</CrashScreen>}
            home={<CrashScreen inside resetKey={route.page}>{renderTab({ k: isSection(route.page) ? route.page : 'overview' })}</CrashScreen>}
            context={(() => {
              // 오른쪽 사이드바 (10/5 시안): 지금 칸에서 보고 있는 노트(편집이든 결과 PDF든)에 대해 정보 | 적기
              const p = layout.panes[layout.split ? layout.focus : 0]
              const t = homeShown(layout, route.page) ? undefined : p.tabs.find((x) => tabKey(x) === p.active)
              const tabName = (x: Tab) => tabTitle(x, summary, manuscripts, library, topics)
              // LaTeX 노트·원고의 코멘트는 그 원고 PDF에 남긴 것
              const ct = docTask ? null : targetOfTab(t, tabName) ?? (t?.k === 'part' && msOfFile(t.file) ? manuscriptTarget(msOfFile(t.file)!.name, msOfFile(t.file)!.key || undefined) : null)
              const row = t?.k === 'part' ? notes.find((n) => n.file === t.file) : undefined
              // 개념노트 탭이면 그 노트의 메모·연결 (2026-10-04 15:18 피드백: 오른쪽 사이드바에서)
              const cmd = t?.k === 'concept' && library?.notes.find((n) => n.kind === 'concept' && n.id === t.id)?.format === 'md' ? t.id : undefined
              const info = cmd ? <div className="cn-ctx"><ConceptSidePanel key={cmd} id={cmd} info={library} rid={rid} project={summary.research.title} slot onChanged={libraryChanged} onSaved={flash} /></div>
                : row ? <NoteInfo key={row.file} rid={rid} row={row} topics={topics} proves={provesOf({ statements: summary.statements, notes }, row.id)} projectKind={current?.kind ?? 'research'} version={version}
                  onChanged={() => { notesChanged(); changed() }} onSaved={flash} />
                  : outputsHere ? <OutputInfo key={rid} rid={rid} />
                  : t?.k === 'task' ? <TaskInfo key={t.task} rid={rid} id={t.task} project={current?.title ?? summary.research.title} topics={topics} />
                  : null
              // 개념노트의 기록은 라이브러리 기록 파일 (.workbench/comments/concept-<id>.md, 10/18): 프로젝트 기록과 같은 패널
              const agent = cmd ? agentPanelOf(LIBRARY_RID, undefined, LIBRARY_RID) : docTask ? <TaskAgentPanel rid={rid} chat={docTask.chat} onSaved={flash} /> : agentPanelOf(rid, ct ?? { target: 'project', title: summary.research.title })
              return <RightSidebar info={info} agent={agent} terminalRid={rid}
                records={cmd ? <ConceptRecordsPanel key={cmd} id={cmd} title={library?.notes.find((n) => n.kind === 'concept' && n.id === cmd)?.title ?? cmd} /> : <RecordsPanel key={`${rid}|${ct?.target ?? 'project'}`} rid={rid}
                  target={ct ?? { target: 'project', title: summary.research.title }}
                  firstPartOf={firstPartOfRecord} onOpenPdf={openRecordPdf} />} />
            })()} />
          </div>
        )}</CrashScreen>
        {agentSideShown && <aside className="agent-side" data-ui="에이전트 사이드바"><AgentSideBody onSaved={flash} terminalOnly={route.page === 'agent'} chatId={route.page === 'agent' ? route.id : undefined} /><SideResize edge="right" /></aside>}
        {rightAble && <RightRail fallback={rightFallback} open={rightOpenNow} onPick={pickRight} />}
      </div>

      {quickMemo && rapi && summary && (() => {
        const target = RESEARCH_TARGET
        const label = t('이 프로젝트', 'This project')
        return (
          <QuickMemo target={target} targetLabel={label} onClose={() => setQuickMemo(false)}
            onSave={async (kind, text, to) => {
              // 할 일의 정본은 기록 파일 (2026-10-16). 메모는 오늘 일지에
              if (kind === 'todo') {
                const place = { target: 'project', title: summary.research.title }
                await recordWrites(summary.id).add(place.target, { kind: '할 일', text, ...place })
              } else await rapi.addJournal(kind, text, to)
              changed()
              flash(kind === 'todo' ? t(`할 일 저장됨 — 기록 · ${label}`, `To-do saved to records · ${label}`) : t(`메모 저장됨 — 오늘 일지 · ${label}`, `Memo saved to today\'s journal · ${label}`))
            }} />
        )
      })()}
      {feedback && <FeedbackMode onClose={closeFeedback} onSaved={flash} initial={feedbackAt} />}
      {search && <SearchOverlay rid={rid} onClose={closeSearch} />}
      <AskTextHost />
      <TutorialHost />
      <Toast toast={toast} onClose={() => { window.clearTimeout(toastTimer.current); setToast(null) }} />
      {(dialog === 'register' || regDraft) && (
        <RegisterDialog sandbox={sandbox} all={researches ?? []} draft={regDraft} onClose={() => { setDialog(null); if (regDraft) go({ page: 'home' }) }} onRegistered={(id) => {
          setDialog(null)
          void loadResearches().then(() => go({ page: 'overview', rid: id }))
        }} />
      )}
    </div>
  )
}
