import { LIBRARY_RID, RESEARCH_TARGET, sameNoteFile, type UiSettings } from '@rw/core'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, subscribeEvents, type Chat, type RecordFile, type ResearchListItem, type ResearchSummary, type WorkbenchEvent } from './api'
import { useFeedbackNotify } from './feedbackNotify'
import { AGENT_OPEN, useAgentNotify } from './AgentChats'
import { AppUpdateRail, appUpdateEvent, catchUpApp } from './AppUpdate'
import { AgentSideBody, useTerminalAvailable } from './AgentSide'
import { FeedbackMode } from './FeedbackMode'
import { RecordBar } from './RecordBar'
import { AppPasswordHost } from './appPassword'
import { MergeHost } from './MergeHost'
import { PhoneFingerOffer } from './PhoneLinks'
import { AskTextHost, useCloseOnNavigate } from './askText'
import { retryFailedSaves } from './autosave'
import { AgentTour } from './AgentTour'
import { FirstQuestion, TutorialHost, useTutorialStep, finishTour } from './tutorialGuide'
import { GLOBAL_PAGES, globalPageOf, PhoneTabs } from './globalPages'
import { RegisterDialog } from './RegisterDialog'
import { setProjectColors } from './format'
import { HomePage } from './HomePage'
import { taskTitles } from './taskView'
import { useAbout, useAboutNames } from './aboutLazy'
import { prefetchLazyPages } from './lazyPages'
import { NOTE_KIND_LABEL } from './NewNote'
import { MaterialsNav } from './Materials'
import { commentsChanged, manuscriptTarget, OPEN_CONTEXT } from './Comments'
import { libraryRecordOf } from './commentStore'
import { figuresMaybeChanged } from './figureEmbed'
import { QuickMemo } from './memo'
import { NOTE_VIEWS, openRight, rightModeNow, setRightMode, type RightMode } from './noteScreen'
import { RightRail } from './RightRail'
import { recordPdfTab, recordRoute } from './recordsPanelHelpers'
import { useFormat2Task } from './taskSide'
import { useTaskScan } from './projectQueries'
import { TopBar } from './TopBar'
import { NewFeedbackSheet } from './FeedbackPhone'
import { PhoneBar } from './phone/PhoneBar'
import { PhoneHome } from './phone/PhoneHome'
import { crumbsOf, msKeyOfPdfTab, tabTitle } from './appCrumbs'
import { useAppKeys, useGuardedRoute } from './appHooks'
import { useChatSelection } from './chatSelection'
import { SideResize, useSideWidth } from './sideWidth'
import { PageHeadingToc } from './pageToc'
import { useProjectIssues } from './projectIssues'
import { RailProjects } from './RailProjects'
import { SearchOverlay } from './Search'
import { invalidatePluginChange } from './plugins'
import { setFeedbackNote } from './feedbackNote'
import type { ProfilePatch } from './ProjectProfileFields'
import { go, type Route } from './router'
import { useProjectData } from './projectData'
import { afterMade, useLibraryMain } from './projectMain'
import { batchInvalidation, fileNotice, invalidationKeys, qk, rareCall, slowInvalidationKeys } from './queries'
import { recordWrites } from './useRecordActions'
import { noteOfRoute, ResearchNav } from './Sidebar'
import { ChatRailPlace } from './chatRail'
import { usePhoneBack } from './phoneBack'
import { useNarrow, usePhone, usePhoneCloses, useLeftSide } from './phoneLayout'
import { studyChanged } from './studyData'
import { isChatRoute, setRightOpen, toggleRight, useRightOpen } from './rightSide'
import { ScreenInfoPane } from './ScreenInfo'
import { applyUi, cachedUi, UI_SAVED } from './ui'
import { useScreenLayout } from './useScreenLayout'
import { useFlashToast } from './useFlashToast'
import { usePageH1 } from './usePageH1'
import { useRailOrder } from './useRailOrder'
import { renderAppTab } from './appTabs'
import { renderRightPane } from './appRightPane'
import { hasNoteViews } from './topicOf'
import type { AutoDoc } from './ChatChips'
import { useOutputs } from './outputsView'
import { useProjectRemove } from './projectRemove'
import { usePublishFailureFlash } from './RecordsPublish'
import { homeShown, isSection, manuscriptPdfTab, retargetNoteTabs, showBeside, tabKey, useWorkspaceDragging, Workspace, type Tab, type TabRenderContext, type WorkspaceOpenRequest } from './Workspace'
import { useLayout } from './workspaceLayout'
import { t } from './i18n'
import { CrashScreen } from './CrashScreen'
import { usePickToFeedback } from './elementPicker'
import { EmptyBox } from './parts/Empty'
import { Button, TextButton } from './parts/Button'
import { Toast } from './parts/Toast'
import { useGuides } from './GuideFile'
import { isOperatingDoc, useOperatingDocs } from './operatingDocs'

export type { FlashAction } from './flash'


export function App() {
  const route = useGuardedRoute()
  const [practice, setPractice] = useState<string>()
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
  useCloseOnNavigate(dialog !== null, () => setDialog(null))
  const [ui, setUi] = useState<UiSettings>(cachedUi)
  const pageH1 = usePageH1(route)
  const [error, setError] = useState<string | null>(null)
  const [layout, setLayout] = useLayout(rid)
  /** 에이전트 패널은 오른쪽 사이드바의 에이전트 칸이다 (10/22 안 A. 「작업 화면 아래」 자리는 11/28에 없앰) */
  const [recordOpenRequest, setRecordOpenRequest] = useState<WorkspaceOpenRequest | null>(null)
  const workspaceDragging = useWorkspaceDragging()
  // 오른쪽 사이드바의 열림과 칸: 화면 종류마다 기억하는 상태 하나 (rightSide.ts, 12/27)
  const touring = useTutorialStep() === 'tour'
  const [folded, setFolded] = useState(false)
  useEffect(() => { if (!touring) setFolded(false) }, [touring])
  const normalRight = useRightOpen()
  const rightOpen = !touring && normalRight
  const togglePanel = touring ? () => setFolded(v => !v) : toggleRight
  // 질문을 남기면 답이 붙는 오른쪽 사이드바를 기록 칸으로 연다 (Comments.tsx의 OPEN_CONTEXT). 노트의 고른 글 메뉴 「에이전트에게」(ChatComposer.tsx의 sendToAgent)는 에이전트 칸
  useEffect(() => {
    const ask = () => openRight('records'), agent = () => openRight('agent')
    window.addEventListener(OPEN_CONTEXT, ask); window.addEventListener(AGENT_OPEN, agent)
    return () => { window.removeEventListener(OPEN_CONTEXT, ask); window.removeEventListener(AGENT_OPEN, agent) }
  }, [])
  const [sideOpen, setSideOpen, closeSides] = useLeftSide(route.page === 'agent')
  const phone = usePhone()
  usePhoneCloses(phone, JSON.stringify(route), () => { closeSides(); setRightOpen(false) })
  // 폰에서 본문을 덮는 목록과 오른쪽 칸도 뒤로 가기가 닫는다
  usePhoneBack(closeSides, { on: phone && sideOpen }); usePhoneBack(() => setRightOpen(false), { on: phone && rightOpen })
  const [quickMemo, setQuickMemo] = useState(false); const [feedback, setFeedback] = useState(false)
  // 대화 입력란의 화면 고르기에서 「피드백으로 남기기」를 고른 부위: 피드백 모드를 그 부위의 창으로 연다 (11/30 시안 2절 안 A)
  const [feedbackAt, clearFeedbackAt] = usePickToFeedback(() => setFeedback(true))
  const closeFeedback = useCallback(() => { setFeedback(false); clearFeedbackAt() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const { toast, flash, closeToast } = useFlashToast()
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
  const about = useAbout(route.page === 'about' && !!route.part)
  useAboutNames()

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
  // 대화 알림은 파일 변경이 아니다: version은 드물게(10초에 한 번, 마지막 알림 뒤 한 번은 꼭) 올린다 (queries.ts rareCall)
  const chatChanged = useMemo(() => rareCall(() => setVersion((v) => v + 1)), [])
  useEffect(() => () => chatChanged.cancel(), [chatChanged])
  const homeTimer = useRef<number | undefined>(undefined)
  const bumpHome = useCallback(() => {
    window.clearTimeout(homeTimer.current)
    homeTimer.current = window.setTimeout(() => setVersion((v) => v + 1), 400)
  }, [])
  const { library, libraryChanged, manuscripts, topics, notes, notesOf, notesChanged } = useProjectData(rid)
  useLibraryMain(route.page, !!library?.path) // 지식 · 논문 화면을 열면 지식 주 대화를 만들어 둔다 (12/25, projectMain.ts)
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
  // 작업물 탭의 이름과 입력란 첨부 (사이드바 작업물 줄과 같은 캐시)
  const outputs = useOutputs(rid ?? '', !!rid).data?.outputs
  // 규칙과 운영 문서의 탭 이름 (명세 158)
  useOperatingDocs(rid ?? '', !!rid); useGuides(rid ?? '', !!rid)
  const issues = useProjectIssues(researches)
  // 기록을 저절로 올리다 실패하면 화면 아래 알림 (10/19 안 B)
  usePublishFailureFlash(rid)
  const msOfFile = (file: string) => manuscripts.find((m) => m.main === file || m.parts.some((p) => p.file === file)) ?? null
  const msKeyOfTab = (t: { ms?: string }) => msKeyOfPdfTab(t, manuscripts)
  // Document kind is display metadata; tab titles remain stable feedback targets.
  const kindOf = (tab: Tab): string | null => {
    if (tab.k === 'part' || tab.k === 'mspdf') {
      const ms = tab.k === 'part' ? msOfFile(tab.file) : manuscripts.find((m) => m.key === msKeyOfTab(tab))
      return ms ? NOTE_KIND_LABEL[ms.kind] : tab.k === 'part' && isOperatingDoc(tab.file) ? t('운영', 'Operations') : null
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
    if (fileNotice(e)) figuresMaybeChanged() // 대화 · 터미널 세션 · 피드백 · 로그인 알림은 그림 파일을 바꾸지 않는다
    // 화면 캐시: 알림이 바꾸는 자료만 (어느 프로젝트의 것이든. 홈의 프로젝트별 자료도 이것으로 새로워진다)
    invalidation.add(invalidationKeys(e)); slowInvalidation.add(slowInvalidationKeys(e))
    // 공용 라이브러리(개념노트·그림·논문)는 어느 프로젝트의 것도 아니다: 지금 화면을 잠깐 모았다가 다시 읽는다
    if (e.type === 'library') {
      // 개념노트 · 논문 기록 파일(.workbench/comments/concept-<id>.md · paper-<키>.md)이 바뀌면 열린 기록 패널 · 본문 · PDF 칠도 다시 읽는다
      const record = e.part === 'records' && libraryRecordOf(e.file)
      if (record) commentsChanged(LIBRARY_RID, record)
      if (e.part === 'study') { studyChanged(); return }
      bumpHome(); return
    }
    if (e.type === 'comments') commentsChanged(e.research, e.target)
    // 대화가 도는 동안 항목마다 오는 알림으로 화면 전체를 다시 그리고 저장소 상태(git)를 다시 읽지 않게, 대화 알림은 드문 길로
    if (e.research === rid) { if (e.type === 'agent-chat') chatChanged(); else changedSoon() }
    if (e.type === 'research') void loadResearches()
  }
  // 다시 붙었을 때(서버 재시작·잠자기 뒤): 끊긴 동안 저장하지 못한 글을 먼저 다시 보내고, 끊긴 동안 바뀐 것을 한 번 다시 읽는다.
  // 다시 보내지 않으면 더 쓰지 않고 자리를 뜬 글이 디스크에는 옛 글로 남아, 에이전트가 옛 글을 읽는다
  const onReconnect = useRef<() => void>(() => undefined)
  onReconnect.current = () => { void retryFailedSaves(); void catchUpApp(); void loadResearches().then(() => setError(null), () => undefined); void client.invalidateQueries(); changedSoon(); bumpHome(); studyChanged() }
  useEffect(() => subscribeEvents((e: WorkbenchEvent) => {
    bus.dispatchEvent(new CustomEvent('rw', { detail: e }))
    onWorkbenchEvent.current(e)
  }, () => onReconnect.current()), [bus])

  // 화면 설정: 정본은 서버의 config.yaml. 바꾸면 바로 입히고 서버에 저장한다
  useEffect(() => {
    const load = () => { api.settings().then((u) => { setUi(u); applyUi(u) }).catch(() => undefined) }
    load()
    window.addEventListener(UI_SAVED, load)
    return () => window.removeEventListener(UI_SAVED, load)
  }, [])
  const changeUi = useCallback((patch: Partial<UiSettings>) => {
    setUi((prev) => { const next = { ...prev, ...patch }; applyUi(next); return next })
    api.saveSettings(patch).catch((e: Error) => flash(t(`설정을 저장하지 못했습니다 — ${e.message}`, `Could not save settings: ${e.message}`)))
  }, [flash])
  // 첫 화면 위젯 배치: 고친 화면 종류만 저장한다 (useScreenLayout.ts)
  const setScreenLayout = useScreenLayout(setUi, flash)
  /** 사이드바를 쓰는 전역 화면 (지식: 개념노트 목록) */
  const globalSide = globalPageOf(route.page)?.side
  const globalRightAble = !!globalPageOf(route.page)?.right?.(route)
  // 자기 오른쪽 사이드바가 없는 전역 화면은 창이 에이전트와 화면 정보를 둔다 (11/16 "모든 페이지에서 오른쪽 사이드바로", 12/27 정보도, AgentSide.tsx). 대화를 연 에이전트 화면은 자기 칸이 있어(WorkAside.tsx의 useSideColumn, 11/19 B1) 창은 레일의 자리와 상단바 단추만 준다 (chatRail.tsx). 폭 900px 이하에는 그 칸도 레일도 없다. 폰의 새 대화 화면은 예전 그대로 터미널이 될 때만
  const terminalHere = useTerminalAvailable(), agentCol = isChatRoute(route), agentSideAble = globalPage && !globalRightAble && !agentCol && (!phone || route.page !== 'agent' || terminalHere), agentSideShown = agentSideAble && rightOpen
  const chatRail = !useNarrow() && agentCol
  const showSide = (!globalPage && !!rid && sideOpen) || (!!globalSide && sideOpen)
  const rightAble = (!!rid && !globalPage) || globalRightAble || agentSideAble || chatRail
  const focusPane = layout.panes[layout.split ? layout.focus : 0], focusTab = homeShown(layout, route.page) ? undefined : focusPane?.tabs.find((x) => tabKey(x) === focusPane.active)
  // 작업 탭의 이름은 작업 목록에서 온다 (taskTitles). 목록이 오면 탭 줄을 다시 그린다: 폰은 사이드바가 목록을 읽지 않는다 (12/26)
  void useTaskScan(rid ?? '', !!rid && layout.panes.some((p) => p.tabs.some((x) => x.k === 'task'))).data
  const docTask = useFormat2Task(rid, focusTab?.k === 'task' ? focusTab.task : undefined)
  // 맡긴 일 보고서도 정보 칸이 있다 (11/30 8c, TaskInfo.tsx). 작업물 화면은 고른 작업물의 정보 (12/2 「작업물 · Outputs」)
  const outputsHere = homeShown(layout, route.page) && route.page === 'outputs'
  // 오른쪽 레일에서 에이전트 · 정보 말고 이 화면에 더 있는 칸 (사이드바가 닫혀 있을 때. 열려 있으면 사이드바가 알린다, noteScreen.ts의 useRightSlotsOwner)
  // 터미널은 그 폴더의 셸을 쓰는 화면에: 프로젝트(2027-01-01)와 에이전트 화면
  const rightFallback: RightMode[] = route.page === 'agent' ? (terminalHere && agentSideAble ? ['terminal'] : []) : globalPage ? [] : [...(route.page === 'records' && !focusTab ? [] : hasNoteViews(focusTab, { notes, library }) ? [...NOTE_VIEWS, 'records' as const] : docTask ? ['links' as const, 'records' as const] : ['records' as const]), ...(terminalHere ? ['terminal' as const] : [])]
  const sideW = useSideWidth('left'), rightW = useSideWidth('right')

  useChatSelection()
  useAppKeys({ dialog, quickMemo, feedback, search, rid, setSideOpen, setSearch, setQuickMemo })

  const { railBox, railIds, railShown, railDrag, railDragProps, railDropProps } = useRailOrder({ researches, setResearches, rid, flash })

  if (error && !researches) return <div className="fatal">{t('서버에 연결하지 못했습니다', 'Could not connect to the server')}: {error}<p className="muted">{t('서버가 다시 켜지면 이 화면은 자동으로 돌아옵니다.', 'This screen comes back by itself when the server is up again.')}</p></div>

  const current = researches?.find((r) => r.id === rid)
  /** 지금 연 노트 (연구노트 · 계산 노트) */
  const openNote = noteOfRoute(route, notes)
  setFeedbackNote(openNote && current ? `${current.title} › ${openNote.title} (${openNote.file})` : undefined)
  const crumbs = crumbsOf({ current, rid, route, openNote, topics, library, msOfFile, summary, titles: taskTitles, about: about.text })
  // 창 제목은 수식을 그릴 수 없으니 $ 표시만 뺀다
  const place = [...crumbs.map((c) => c.label), ...(openNote ? [openNote.title] : [])].map((s) => s.replace(/\$([^$]+)\$/g, '$1'))

  // 브라우저 탭·기록에 지금 화면이 보이게 (에이전트가 어느 화면인지 제목으로 안다). 같은 값이면 브라우저가 무시한다
  // 앱으로 설치한 창(standalone)은 브라우저가 창 제목 앞에 앱 이름을 붙이므로 화면 이름만 둔다 (10/8 "Emergence Workbench - 홈 — Emergence Workbench")
  const standalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone), (display-mode: window-controls-overlay)').matches
  document.title = place[0] === 'Emergence Workbench' ? 'Emergence Workbench'
    : standalone ? [...place].reverse().join(' ‹ ')
    : `${[...place].reverse().join(' ‹ ')} — Emergence Workbench`

  /** 왼쪽 띠의 화면 버튼 (globalPages.tsx) */
  const railOn = (g: (typeof GLOBAL_PAGES)[number]) => route.page === g.page || GLOBAL_PAGES.some((x) => x.page === route.page && x.under === g.page)
  const railPage = (g: (typeof GLOBAL_PAGES)[number]) => (
    <button key={g.page} className={`rail-btn tip-right${railOn(g) ? ' on' : ''}`} aria-current={railOn(g) ? 'page' : undefined} data-ui={g.label} data-tip={g.tip} aria-label={g.aria}
      onClick={() => go(g.railTo?.() ?? ({ page: g.page } as Route))}>{g.icon}{g.badge?.(version)}</button>
  )

  /** 프로젝트 유형 · 분야 · 진행 상태 (이 컴퓨터의 설정에만) */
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
  const renderTab = (t: Tab, context?: TabRenderContext) => renderAppTab(t, context, {
    rid, summary, rapi, route, version, bus, current, researches, ui, layout, setLayout, setScreenLayout, flash, changed, loadResearches, setProfile,
    msOfFile, msKeyOfTab, firstPartOfRecord, openRecordPdf, noteOfPane, library, libraryChanged, manuscripts, topics, notes, notesChanged,
  })

  /** 지금 칸에서 보는 노트 · 작업물 (에이전트 입력란에 저절로 붙는다) */
  const noteOfPane = (i: number): AutoDoc | undefined => {
    const p = layout.panes[i]
    const t = homeShown(layout, route.page) && i === (layout.split ? layout.focus : 0) ? undefined : p?.tabs.find((x) => tabKey(x) === p.active)
    const row = t?.k === 'part' ? notes.find((n) => n.file === t.file) : undefined
    const out = t?.k === 'output' ? outputs?.find((o) => o.id === t.id && !o.missing) : undefined
    if (out) return { kind: 'file', file: `${out.folder}${out.name}`, title: out.name }
    return row ? { file: row.file, title: row.title } : t?.k === 'part' ? { file: t.file, title: tabTitle(t, summary, manuscripts, library, topics) } : undefined
  }
  const agentNote = noteOfPane(layout.split ? layout.focus : 0)
  /** 나란히: 대화를 다른 칸의 탭으로 열고 패널은 닫는다 */
  const openChatBeside = (id: string) => {
    setLayout((l) => { const p = l.panes[l.split ? l.focus : 0]; return showBeside(l, { k: 'chat', chat: id }, p.active ?? '') })
    if (rightModeNow() === 'agent') setRightMode('info')
  }

  return (
    <div className={`shell${sandbox ? ' sandbox' : ''}`}>
      {sandbox && (
        <div className="sandbox-bar" role="note" data-ui="예제 모드 띠">
          {t('개발용 예제 모드 — 설정과 연구는 저장소 안 .sandbox/ 복사본입니다. 내 연구로 쓰려면 터미널에서 ', 'Sample mode for development: settings and projects are copies in .sandbox/ inside the repository. To use it for your own projects, run ')}<code>zsh scripts/install.sh</code>{t('을 한 번 하고 주소 :5174를 여세요.', ' once in the terminal and open port :5174.')}
        </div>
      )}
      {phone ? <PhoneBar route={route} crumbs={openNote ? [...crumbs, { label: openNote.title.replace(/\$([^$]+)\$/g, '$1') }] : crumbs} heading={!pageH1} left={(!!rid && !globalPage) || (!!globalSide && !(route.page === 'settings' && !route.part))} onLeft={() => setSideOpen(true)}
        doc={rid && !globalPage && agentNote ? { rid, doc: agentNote } : undefined} onRegister={() => setDialog('register')}
        right={touring || rightAble} onRight={togglePanel} onSearch={() => setSearch(true)} newFeedback={(close) => <NewFeedbackSheet onClose={close} />} /> : <TopBar crumbs={crumbs} heading={!pageH1} home={route.page === 'home'} leftToggle={(!!rid && !globalPage) || !!globalSide} sideOpen={sideOpen} onSide={() => setSideOpen((v) => !v)}
        rightToggle={touring || rightAble}
        rightOpen={touring ? !folded : rightOpen} onRight={togglePanel} search={search} onSearch={() => setSearch(true)}
        feedback={feedback} onFeedback={() => { clearFeedbackAt(); setFeedback((v) => !v) }} />}

      <div className={`body${showSide ? '' : ' no-side'}${(touring ? !folded : agentSideShown) ? ' with-agent' : ''}${!touring && rightAble ? ' with-rrail' : ''}`} style={{ '--side-w': `${sideW}px`, '--right-w': `${rightW}px` } as React.CSSProperties}>
        <nav className="rail" aria-label={t('공간', 'Spaces')} data-ui="왼쪽 띠">
          {GLOBAL_PAGES.filter((g) => g.rail === 'home').map(railPage)}<span className="rail-hr" />
          {researches && <RailProjects box={railBox} ids={railIds} order={railShown} researches={researches} rid={rid} issues={issues} dragging={railDrag.from} over={railDrag.over}
            dragProps={railDragProps} dropProps={railDropProps} onOpen={(id) => go({ page: 'overview', rid: id })} onRegister={() => setDialog('register')} />}
          <span className="rail-hr" />
          {GLOBAL_PAGES.filter((g) => g.rail === 'top').map(railPage)}
          <span className="rail-hr" />
          {GLOBAL_PAGES.filter((g) => g.rail === 'more').map(railPage)}
          <span className="sp" />
          <AppUpdateRail />
          {GLOBAL_PAGES.filter((g) => g.rail === 'bottom').map(railPage)}
        </nav>
        <PhoneTabs route={route} />

        {showSide && <aside className="side" data-ui="사이드바">
          <SideResize edge="left" />
          {globalSide ? (
            <div className="side-scroll">{globalSide({ route, version, library, onLibraryChanged: libraryChanged, ui, onUi: changeUi, onLayout: setScreenLayout, onSaved: flash, rightOpen: globalRightAble && rightOpen, sideOpen: showSide, onSide: () => setSideOpen(true) })}</div>
          ) : current && <>
            {/* 프로젝트 이름은 제목줄에만 둔다 (10/3 피드백: 중복 없애기) */}
            <div className="side-scroll project-side-scroll">
              {summary && rapi ? <ResearchNav rid={current.id} rapi={rapi} route={route} kind={current.kind} askCount={issues.records[current.id] ?? 0} taskCount={issues.tasks[current.id] ?? 0} confirmCount={issues.confirm[current.id] ?? 0} manuscripts={manuscripts} topics={topics} notes={notes} onChanged={() => { changed(); notesChanged() }} onSaved={flash}
                materials={rapi && <MaterialsNav rid={current.id} rapi={rapi} route={route} onSaved={flash} library={library} onLibraryChanged={libraryChanged} />} /> : <EmptyBox className="space-empty">{current.problem ?? (error ? t('프로젝트를 읽지 못했습니다.', 'Could not read the project.') : t('불러오는 중…', 'Loading…'))}</EmptyBox>}
            </div>
          </>}
        </aside>}

        <CrashScreen inside resetKey={location.hash}>{globalPageOf(route.page) ? (<>
          {globalPageOf(route.page)!.render({ route, version, library, onLibraryChanged: libraryChanged, ui, onUi: changeUi, onLayout: setScreenLayout, onSaved: flash, rightOpen: globalRightAble && rightOpen, sideOpen: showSide, onSide: () => setSideOpen(true) })}
          {/* 그 화면 본문의 제목을 왼쪽 사이드바 목차로 (pageToc.tsx, 11/30) */}
          <PageHeadingToc />
        </>) : route.page === 'home' ? (
          phone && !regDraft && researches?.length ? <PhoneHome onSaved={flash} /> : researches ? <HomePage researches={researches} issues={issues.counts} judgeTasks={issues.tasks} agentEdits={issues.edits} askRecords={issues.records} flowTurns={issues.problems} reviewDocs={issues.reviews} layout={ui.layouts?.home} onLayout={(next) => setScreenLayout('home', next)} onReordered={(list) => setResearches(list)} onRegister={() => setDialog('register')} onSaved={flash} /> : <main className="stage full"><section className="pane"><div className="page-body"><p className="muted">{error ?? t('불러오는 중…', 'Loading…')}</p></div></section></main>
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
            rightOpen={rightOpen} context={renderRightPane({ rid, summary, route, version, current, layout, docTask, outputsHere, agentNote, flash, changed,
              msOfFile, firstPartOfRecord, openRecordPdf, openChatBeside, library, libraryChanged, manuscripts, topics, notes, notesChanged })} />
          </div>
        )}</CrashScreen>
        {touring ? <aside className="agent-side tour-side" hidden={folded} data-ui="에이전트 사이드바">
          <AgentTour finish={finishTour} collapse={() => setFolded(true)} phone={phone} hasProject={!!researches?.length} />
          <SideResize edge="right" />
        </aside> : agentSideShown && <aside className="agent-side" data-ui="에이전트 사이드바"><AgentSideBody onSaved={flash} agentPage={route.page === 'agent'} chatId={route.page === 'agent' ? route.id : undefined}
          info={<ScreenInfoPane page={route.page} name={globalPageOf(route.page)?.name ?? t('홈', 'Home')} />} /><SideResize edge="right" /></aside>}
        {touring ? null : chatRail ? <ChatRailPlace /> : rightAble && <RightRail rid={globalPage ? null : rid} fallback={rightFallback} open={rightOpen} />}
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
      <RecordBar />
      <AskTextHost />
      <AppPasswordHost />
      <MergeHost />
      <PhoneFingerOffer />
      <TutorialHost />
      {practice && route.page === 'overview' && route.rid === practice && <FirstQuestion rid={practice} close={() => setPractice(undefined)} />}
      <Toast toast={toast} onClose={closeToast} />
      {(dialog === 'register' || regDraft) && (
        <RegisterDialog sandbox={sandbox} draft={regDraft} onClose={() => { setDialog(null); if (regDraft) go({ page: 'home' }) }} onRegistered={(id, how, context) => {
          setDialog(null)
          if (researches?.length === 0) setPractice(id)
          void loadResearches().then(() => afterMade(id, how, context))
        }} />
      )}
    </div>
  )
}
