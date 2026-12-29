/** 작업 화면의 탭마다 그리는 화면 (App.tsx에서 나눔). 프로젝트 안에 새 탭을 더하면 Workspace.tsx의 Tab과 여기에 더한다 */
import type { UiSettings } from '@rw/core'
import { api, type ManuscriptInfo, type RecordFile, type ResearchListItem, type ResearchSummary } from './api'
import { ChatTab } from './AgentChats'
import { ProjectConceptTab } from './ProjectConceptTab'
import { projectColor } from './format'
import { WorkPage } from './LogPage'
import { TaskListPage } from './TaskListPage'
import { ProjectAgentPage } from './ProjectAgentPage'
import { ProjectChatsPage } from './AgentChatsPage'
import { ManuscriptPdfTab, PartTab } from './Manuscript'
import { AgentEditsPage, Lazy, MapPage, TaskReport } from './lazyPages'
import { NotesPage } from './NotesPage'
import { StatementTab } from './StatementTab'
import { DocTab } from './Materials'
import { FileTab } from './GuideFile'
import { PaperNote } from './Library'
import { OutputsPage } from './OutputsPage'
import { OutputTab } from './OutputTab'
import { docAttach, type AutoDoc } from './ChatChips'
import { OverviewPage } from './OverviewPage'
import { RulesAndOps } from './RulesAndOps'
import { ProjectInfoPage, StatusPage } from './ProjectInfoPage'
import { ChangesPage } from './ChangesPage'
import { FilesPage } from './FilesPage'
import { TopicPage } from './Topics'
import { PluginPage } from './plugins'
import type { FlashAction } from './flash'
import type { ProfilePatch } from './ProjectProfileFields'
import type { useProjectData } from './projectData'
import { setRightOpen } from './rightSide'
import type { Route } from './router'
import type { useScreenLayout } from './useScreenLayout'
import { hasVisibleManuscriptEditor, manuscriptPdfTab, showBeside, tabKey, type Tab, type TabRenderContext } from './Workspace'
import type { useLayout } from './workspaceLayout'

/** 탭이 쓰는 App의 자료와 동작 */
export interface AppTabDeps extends Pick<ReturnType<typeof useProjectData>, 'library' | 'libraryChanged' | 'manuscripts' | 'topics' | 'notes' | 'notesChanged'> {
  rid: string | null
  summary: ResearchSummary | null
  rapi: ReturnType<typeof api.research> | null
  route: Route
  version: number
  bus: EventTarget
  current: ResearchListItem | undefined
  researches: ResearchListItem[] | null
  ui: UiSettings
  layout: ReturnType<typeof useLayout>[0]
  setLayout: ReturnType<typeof useLayout>[1]
  setScreenLayout: ReturnType<typeof useScreenLayout>
  flash: (message: string, action?: FlashAction, error?: boolean) => void
  changed: () => void
  loadResearches: () => Promise<ResearchListItem[]>
  setProfile: (patch: ProfilePatch, message: string) => Promise<void>
  msOfFile: (file: string) => ManuscriptInfo | null
  msKeyOfTab: (t: { ms?: string }) => string
  firstPartOfRecord: (target: string) => string | undefined
  openRecordPdf: (file: RecordFile) => boolean
  noteOfPane: (i: number) => AutoDoc | undefined
}

/** 작업 화면의 탭 하나를 그린다 */
export function renderAppTab(t: Tab, context: TabRenderContext | undefined, { rid, summary, rapi, route, version, bus, current, researches, ui, layout, setLayout, setScreenLayout, flash, changed, loadResearches, setProfile, msOfFile, msKeyOfTab, firstPartOfRecord, openRecordPdf, noteOfPane, library, libraryChanged, manuscripts, topics, notes, notesChanged }: AppTabDeps) {
  if (!rid || !summary || !rapi) return null
  switch (t.k) {
    case 'doc': return <DocTab rid={rid} name={t.name} rapi={rapi} />
    case 'file': return <FileTab key={`${rid}/${t.path}`} rid={rid} path={t.path} />
    case 'part': return <PartTab key={`${rid}/${t.file}`} rid={rid} file={t.file} info={msOfFile(t.file)} rapi={rapi} summary={summary} bus={bus} onSaved={flash} library={library} onLibraryChanged={libraryChanged}
      row={notes.find((n) => n.file === t.file) ?? null} tocOwner={context?.focused ? tabKey(t) : null} onChanged={() => { changed(); notesChanged() }}
      onShowPdf={() => setLayout((l) => showBeside(l, manuscriptPdfTab(msOfFile(t.file)?.key ?? ''), tabKey(t)))} />
    case 'concept': return <ProjectConceptTab id={t.id} library={library} rid={rid} project={summary.research.title} tocOwner={context?.focused ? tabKey(t) : null} onChanged={libraryChanged} onSaved={flash} />
    case 'paper': return <PaperNote key={`${t.k}/${t.id}`} id={t.id} info={library} rid={rid} rapi={rapi} project={summary.research.title} tocOwner={context?.focused ? tabKey(t) : null} onChanged={libraryChanged} onSaved={flash} />
    case 'mspdf': return <ManuscriptPdfTab key={msKeyOfTab(t)} rid={rid} info={manuscripts.find((m) => m.key === msKeyOfTab(t)) ?? null} rapi={rapi} onSaved={flash} version={version}
      active={context?.active ?? false} pairedEditor={hasVisibleManuscriptEditor(context?.visibleTabs ?? [], msKeyOfTab(t), (file) => msOfFile(file)?.key)} />
    // 옛 작업 탭(todo) · 작업 일지(log) 주소는 기록 화면을 연다
    case 'agent-home': return <ProjectAgentPage key={rid} rid={rid} onFoldRight={() => setRightOpen(false)} />
    case 'agent-chats': return <ProjectChatsPage key={rid} rid={rid} />
    case 'tasks': return <TaskListPage key={rid} rid={rid} topics={topics} onSaved={flash} />
    case 'todo': case 'records': case 'log': return <WorkPage key="records" rid={rid} summary={summary} firstPartOf={firstPartOfRecord} onOpenPdf={openRecordPdf} />
    case 'map': return <Lazy><MapPage key={rid} rid={rid} summary={summary} notes={notes} /></Lazy>
    // 플러그인의 페이지 (흐름, 설정 › 기능에서 제거하면 안내만)
    case 'problems': case 'verification': return <PluginPage name={t.k} rid={rid} route={route} kind={current?.kind} onSaved={flash} />
    case 'edits': return <Lazy><AgentEditsPage key={rid} rid={rid} selected={route.page === 'edits' ? route.key : undefined} onSaved={flash} /></Lazy>
    case 'chat': {
      // 대화 탭에는 다른 패널에서 보는 노트가 붙는다
      const at = layout.panes.findIndex((p) => p.tabs.some((x) => tabKey(x) === tabKey(t)))
      const n = at === -1 ? undefined : noteOfPane(1 - at)
      return <ChatTab key={t.chat} id={t.chat} auto={n && docAttach(n)} shown={context?.active} onSaved={flash} />
    }
    case 'task': return <Lazy><TaskReport key={`${rid}/${t.task}`} rid={rid} id={t.task} version={version} topics={topics} onSaved={flash} tocOwner={context?.focused ? tabKey(t) : null} /></Lazy>
    case 'topic': return <TopicPage key={t.tid} rid={rid} rapi={rapi} tid={t.tid} notes={notes} manuscripts={manuscripts} project={current?.title ?? summary.research.title} pc={projectColor(rid)}
      version={version} onChanged={() => { changed(); notesChanged() }} onSaved={flash} />
    case 'notes': case 'concepts': case 'papers': return <NotesPage key={t.k} show={t.k} rid={rid} rapi={rapi} summary={summary} notes={notes} manuscripts={manuscripts} library={library} onChanged={changed} onLibraryChanged={libraryChanged} onSaved={flash} />
    case 'statement': return <StatementTab key={`${rid}/${t.sid}`} rid={rid} sid={t.sid} rapi={rapi} summary={summary} notes={notes} bus={bus} onChanged={changed} />
    case 'agents': return <RulesAndOps key="agents" rid={rid} rapi={rapi} version={version} />
    case 'status': return <StatusPage key="status" rid={rid} rapi={rapi} />
    case 'changes': return <ChangesPage key="changes" rid={rid} />
    // 저장소와 파일은 한 쪽이다(10/28 시안 1-2절). 예전 주소 #/…/files도 같은 쪽
    case 'outputs': return <OutputsPage key="outputs" rid={rid} />
    case 'output': return <OutputTab key={`${rid}/${t.id}`} rid={rid} id={t.id} focused={context?.focused ?? false} />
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
