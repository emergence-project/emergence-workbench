/** 프로젝트 화면의 오른쪽 사이드바 (App.tsx에서 나눔): 지금 칸에서 보는 것에 맞춰 정보 · 에이전트 · 기록 칸을 고른다 */
import { LIBRARY_RID } from '@rw/core'
import type { ManuscriptInfo, RecordFile, ResearchListItem, ResearchSummary } from './api'
import { AgentPanel } from './AgentChats'
import { ConceptSidePanel } from './ConceptNotes'
import { ConceptRecordsPanel } from './ConceptRecords'
import { provesOf } from './notes'
import { libraryPaperTarget, manuscriptTarget, targetOfTab } from './Comments'
import { setRightSlot } from './noteScreen'
import { RecordsPanel } from './RecordsPanel'
import { NoteInfo, RightSidebar } from './RightSidebar'
import { TaskAgentPanel, TaskInfo, type useFormat2Task } from './taskSide'
import { OutputInfo } from './OutputInfo'
import type { AutoDoc } from './ChatChips'
import { tabTitle } from './appCrumbs'
import type { FlashAction } from './flash'
import type { useProjectData } from './projectData'
import type { Route } from './router'
import { phoneNow } from './phoneLayout'
import { ScreenInfo } from './ScreenInfo'
import type { Seen } from './sideChats'
import { hasNoteViews } from './topicOf'
import { homeShown, tabKey, type Tab } from './Workspace'
import { isSection, workspaceVisibility } from './workspaceTabs'
import type { useLayout } from './workspaceLayout'

/** 오른쪽 사이드바가 쓰는 App의 자료와 동작 */
export interface AppRightDeps extends Pick<ReturnType<typeof useProjectData>, 'library' | 'libraryChanged' | 'manuscripts' | 'topics' | 'notes' | 'notesChanged'> {
  rid: string
  summary: ResearchSummary
  route: Route
  version: number
  current: ResearchListItem | undefined
  layout: ReturnType<typeof useLayout>[0]
  docTask: ReturnType<typeof useFormat2Task>
  outputsHere: boolean
  agentNote: AutoDoc | undefined
  flash: (message: string, action?: FlashAction, error?: boolean) => void
  changed: () => void
  msOfFile: (file: string) => ManuscriptInfo | null
  firstPartOfRecord: (target: string) => string | undefined
  openRecordPdf: (file: RecordFile) => boolean
  openChatBeside: (id: string) => void
}

/** 문헌노트의 기록에는 원고 조각도 여는 PDF도 없다 */
const noPart = () => undefined
const noPdf = () => false

export function renderRightPane({ rid, summary, route, version, current, layout, docTask, outputsHere, agentNote, flash, changed, msOfFile, firstPartOfRecord, openRecordPdf, openChatBeside, library, libraryChanged, manuscripts, topics, notes, notesChanged }: AppRightDeps) {
  // 오른쪽 사이드바 (10/5 시안): 지금 칸에서 보고 있는 노트(편집이든 결과 PDF든)에 대해 정보 | 적기
  const p = layout.panes[layout.split ? layout.focus : 0]
  const t = homeShown(layout, route.page) ? undefined : p.tabs.find((x) => tabKey(x) === p.active)
  // 에이전트 칸의 목록은 보는 것과 관련된 대화가 먼저 (12/28)
  const seen: Seen | undefined = t?.k === 'concept' || t?.k === 'paper' ? { k: 'library' } : t?.k === 'output' ? { k: 'output', rid, id: t.id } : outputsHere ? { k: 'output', rid } : undefined
  const agentPanelOf = (key: string, recordTarget?: { target: string; title: string; source?: string }) => rid ? <AgentPanel key={key} rid={rid} note={agentNote} seen={seen} onSaved={flash} onBeside={openChatBeside} terminal recordTarget={recordTarget} /> : null
  const tabName = (x: Tab) => tabTitle(x, summary, manuscripts, library, topics)
  // LaTeX 노트·원고의 코멘트는 그 원고 PDF에 남긴 것
  const ct = docTask ? null : targetOfTab(t, tabName) ?? (t?.k === 'part' && msOfFile(t.file) ? manuscriptTarget(msOfFile(t.file)!.name, msOfFile(t.file)!.key || undefined) : null)
  const row = t?.k === 'part' ? notes.find((n) => n.file === t.file) : undefined
  // 개념노트 탭이면 그 노트의 메모·연결 (2026-10-04 15:18 피드백: 오른쪽 사이드바에서)
  const views = hasNoteViews(t, { notes, library })
  const cmd = t?.k === 'concept' && views ? t.id : undefined
  // Markdown 문헌노트 탭: 정보 · 링크는 그 화면(PaperNoteMd.tsx)이 자리에 그리고, 기록은 그 논문의 기록이다 (12/28)
  const paper = t?.k === 'paper' && views ? library?.notes.find((n) => n.kind === 'paper' && n.id === t.id) : undefined
  const info = cmd ? <div className="cn-ctx"><ConceptSidePanel key={cmd} id={cmd} info={library} rid={rid} project={summary.research.title} slot onChanged={libraryChanged} onSaved={flash} /></div>
    : row ? <NoteInfo key={row.file} rid={rid} row={row} topics={topics} proves={provesOf({ statements: summary.statements, notes }, row.id)} projectKind={current?.kind ?? 'research'} version={version}
      onChanged={() => { notesChanged(); changed() }} onSaved={flash} />
      : paper ? <div key={`paper/${paper.id}`} ref={setRightSlot} className="rs-slot" />
      : t?.k === 'output' ? <OutputInfo key={`${rid}/${t.id}`} rid={rid} id={t.id} />
      : outputsHere ? <OutputInfo key={rid} rid={rid} />
      : t?.k === 'task' ? <TaskInfo key={t.task} rid={rid} id={t.task} project={current?.title ?? summary.research.title} topics={topics} />
      // 문서가 없는 화면도 정보 칸이 있다 (12/27 사용자 결정, ScreenInfo.tsx). 폰은 바꾸지 않는다: 정보가 없으면 null
      : phoneNow() ? null : <ScreenInfo page={t ? t.k === 'mspdf' ? 'part' : t.k === 'chat' ? 'agent' : t.k : route.page} name={t ? tabName(t) : tabTitle({ k: isSection(route.page) ? route.page : 'overview' }, summary)} />
  // 개념노트의 기록은 라이브러리 기록 파일 (.workbench/comments/concept-<id>.md, 10/18): 프로젝트 기록과 같은 패널
  const agent = docTask ? <TaskAgentPanel rid={rid} task={docTask} onSaved={flash} onBeside={openChatBeside} recordTarget={{ target: 'project', title: summary.research.title }} /> : agentPanelOf(rid, cmd ? undefined : ct ?? { target: 'project', title: summary.research.title })
  // 가운데가 메모 · 할 일 · 질문 화면이면 오른쪽에 같은 목록을 또 두지 않는다 (12/26)
  const recordsWide = !cmd && !ct && route.page === 'records'
  // 두 패널이 보이면 누른 쪽이 이 사이드바의 주인이다: 머리줄이 그 문서의 이름을 붙인다 (12/28). 폰은 한 패널만 보인다
  const name = t && !phoneNow() && workspaceVisibility(layout, route.page).shown.length === 2 ? tabName(t) : undefined
  return <RightSidebar info={info} name={name} views={views || (docTask ? 'links' : false)} agent={agent} terminalRid={rid} ext={cmd ? { rid: LIBRARY_RID, file: cmd } : { rid, ...(t?.k === 'part' && { file: t.file }) }}
    records={recordsWide ? null : cmd ? <ConceptRecordsPanel key={cmd} id={cmd} title={library?.notes.find((n) => n.kind === 'concept' && n.id === cmd)?.title ?? cmd} />
      : paper ? <RecordsPanel key={`paper/${paper.id}`} rid={LIBRARY_RID} target={libraryPaperTarget(paper.id, `논문 ${paper.title}`)} firstPartOf={noPart} onOpenPdf={noPdf} /> : <RecordsPanel key={`${rid}|${ct?.target ?? 'project'}`} rid={rid}
      target={ct ?? { target: 'project', title: summary.research.title }}
      firstPartOf={firstPartOfRecord} onOpenPdf={openRecordPdf} />} />
}
