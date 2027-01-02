import { SUBJECTS_CHANGED } from './SubjectPicker'
import { subjectsApi, type SubjectCount } from './api/subjects'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import { qk } from './queries'
import { conceptsApi, knowledgeApi, topicKey, type ConceptMd, type ConceptRow, type ConceptSources, type KnowledgeInfo, type KnowledgeTopic, type LibraryInfo } from './api'
import { ConceptEditor } from './ConceptEditor'
import { Icon } from './icons'
import { type RenderOptions } from './ObsidianMarkdown'
import { BLOCK_CHANGED, labelOther, type OtherBlocks } from './BlockMenu'
import { freshReveal, msKey, useSession } from './blockSession'
import { openBlock, useProjectBlocks } from './noteBlocks'
import { usePluginBlockMark, usePluginOpenBlock, usePluginRailModes } from './plugins'
import { usePhone } from './phoneLayout'
import { go, parseRoute, ROUTE_AGAIN, type Route } from './router'
import { ConceptRecords, ConceptRecordsPanel, setShownConcept } from './ConceptRecords'
import { onOutside, reread } from './autosave'
import type { Draft } from './autosaveDraft'
import { DraftOffer } from './DraftOffer'
import { useSaverMerge } from './textMerge'
import { useNoteEdit } from './noteEdit'
import { noteGone } from './noteGone'
import { topicAddress } from './topicOf'
import { NoteScreen } from './NoteScreenFrame'
import { RightSidebar } from './RightSidebar'
import { AgentPanel } from './AgentChats'
import { findBlock, LIBRARY_RID } from '@rw/core'
import { NOTE_VIEWS, openCite, useRightMode, useRightSlotsOwner, type RightMode } from './noteScreen'
import { showKnowledgeList } from './knowledgeListState'
import { subjectTree, type SubjNode } from './knowledgeSubjects'
import { isListRoute } from './router'
import { followEmbed, useNoteSections } from './MarkdownNote'
import { ConceptSuggestions } from './NoteSuggestions'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { useReviewTargetOwner } from './suggestionView'
import { SideResize } from './sideWidth'
import { t } from './i18n'
export { sourceUrl, citeLabel, ConceptSidePanel } from './ConceptNoteSide'
import { type DocState, ConceptCites, ConceptDocInfo, citeLabel, ConceptSidePanel, conceptFile } from './ConceptNoteSide'
import { NoteCitesPortal, useCitesInView } from './NoteCites'
import { EmptyBox } from './parts/Empty'
import { NoteMarkdown } from './NoteMarkdown'
import { NoteTitleInput } from './NoteToolbar'
import { NewTopicDialog } from './StudyDialogs'
import { studyChanged, useStudyKeeps } from './studyData'
import { KeepBar } from './StudyKeep'
import { reloadMenuItem, renameMenuItem, useDocTools } from './docTools'
import { useScreenBar } from './phone/screen'
import { ReviewMark } from './noteInfoParts'
import { NoteHistoryBody, openBlockHistory, pickedFor, useNoteHistory } from './NoteHistory'
import { dropNoteTitle } from './noteNumbers'
import { TextButton } from './parts/Button'
import { ConceptTitle, afterConceptRename } from './ConceptTitle'
import { scrollToSection, sectionOf } from './conceptSection'
import { useConceptRender } from './conceptRender'
import { readingAt, readingBox } from './recordMarks'
import { LibrarySide } from './LibrarySide'
import { noteRoute, StudyNoteMark, useStudyAddress } from './studyNote'
import { SideLabel, SideRow } from './parts/SideRow'
import type { MoreItem } from './parts/MoreMenu'

/**
 * 개념노트 (2026-10-04 재설계, shared-library/concepts/*.md).
 * - 왼쪽 사이드바: 분류 나무와 찾기, 미완성·확인함 거르기. 아직 옮기지 않은 Study 노트는 맨 아래 따로.
 * - 가운데: 읽기 화면. 사람이 누르는 것은 "확인함" 하나와 고치기 잠금. 미완성은 앱이 본문을 보고 붙인다.
 * 지식 화면(Library.tsx)과 프로젝트 탭이 함께 쓴다.
 */

// 색인과 기호 모음은 사이드바와 본문이 함께 쓰므로 한 번만 읽는다 (라이브러리가 바뀌면 info가 새로 온다)
let indexCache: { info: LibraryInfo | null; p: Promise<KnowledgeInfo> } | null = null
export function loadKnowledge(info: LibraryInfo | null): Promise<KnowledgeInfo> {
  if (indexCache?.info === info) return indexCache.p
  const mine = { info, p: knowledgeApi.index() }
  indexCache = mine
  // 읽지 못한 답은 기억하지 않는다: 다음에 여는 화면이 다시 읽는다
  mine.p.catch(() => { if (indexCache === mine) indexCache = null })
  return mine.p
}
export function useKnowledge(info: LibraryInfo | null): { data: KnowledgeInfo | null; error: string | null } {
  const [data, setData] = useState<KnowledgeInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let live = true
    loadKnowledge(info).then((d) => { if (live) { setData(d); setError(null) } }).catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [info])
  return { data, error }
}

export { forgetConceptMacros } from './conceptMacros'

const isUnfinished = (t: KnowledgeTopic) => !!t.concept && (t.concept.format === 'md' ? (t.concept.unfinished?.length ?? 0) > 0 : t.concept.empty)
const isChecked = (t: KnowledgeTopic) => !!t.concept && (t.concept.format === 'md' ? t.concept.checked === 'ok' : t.concept.status === 'reviewed')

export function conceptCounts(topics: KnowledgeTopic[]) {
  const notes = topics.filter((t) => t.concept)
  return { notes: notes.length, unfinished: notes.filter(isUnfinished).length, checked: notes.filter(isChecked).length, studyOnly: topics.filter((t) => !t.concept && t.study).length }
}

/** 분류만 보이는 나무. 이름은 목록을 거르고, 꺾쇠는 하위 분류를 여닫는다. */
function SubjectGroups({ nodes, depth = 0, reveal }: { nodes: SubjNode[]; depth?: number; reveal?: string }) {
  const [shown, setShown] = useState(8)
  const selected = nodes.findIndex((n) => reveal !== undefined && (reveal === n.path || reveal.startsWith(`${n.path}${n.model === 'ids' ? '/' : ' › '}`)))
  const visible = nodes.slice(0, shown)
  if (selected >= shown) visible.push(nodes[selected]!)
  const count = visible.length
  return <>
    {visible.map((node) => <SubjectGroup key={node.path} node={node} depth={depth} reveal={reveal} />)}
    {nodes.length > count && <TextButton sm className="cn-more" onClick={() => setShown(shown + 8)}>{t(`${nodes.length - count}개 더`, `${nodes.length - count} more`)}</TextButton>}
  </>
}

function SubjectGroup({ node, depth, reveal }: { node: SubjNode; depth: number; reveal?: string }) {
  const inside = reveal !== undefined && (reveal === node.path || reveal.startsWith(`${node.path}${node.model === 'ids' ? '/' : ' › '}`))
  const [open, setOpen] = useState(inside)
  useEffect(() => { if (inside) setOpen(true) }, [inside])
  return (
    <details className={`side-grp cn-subj${depth ? ' cn-subj-in' : ''}`} open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={inside ? 'on' : ''}>
        <span className={`chev${node.kids.length ? '' : ' kl-no-chevron'}`} aria-hidden>›</span>
        <button className="label kl-subject-name" data-ui="분류 줄" data-ui-item={node.path} title={node.path || t('분류 없음', 'No subject')}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); showKnowledgeList({ subjectPrefix: node.path }) }}>{node.name}</button>
        <span className="n">{node.count}</span>
      </summary>
      {open && node.kids.length > 0 && <div className="side-grp-body"><SubjectGroups nodes={node.kids} depth={depth + 1} reveal={reveal} /></div>}
    </details>
  )
}

/**
 * 왼쪽 사이드바 (2026-10-04, 노트가 수만 개여도; 10/6 라이브러리 첫 화면).
 * 맨 위 줄 "지식 라이브러리"(첫 화면), 목록 · 지도 · 프로젝트(프로젝트 공통지식, 명세 165) 줄, 그 아래 접힌 분류 나무(노트 줄 없이 이름으로 목록 거르기).
 * 찾기는 제목줄 검색이, 최근 노트 · 점검 · 통계는 첫 화면이 맡는다. 목록은 서버 색인(SQLite)에서 한 쪽씩 받는다.
 * 아직 옮기지 않은 Study 노트와 옛 LaTeX 노트는 맨 아래 따로. 지도 화면에서 노트를 고르면 지도의 초점이 된다.
 */
export function ConceptSide({ info, route }: { info: LibraryInfo | null; route: Route }) {
  const { data } = useKnowledge(info)
  const [subjects, setSubjects] = useState<SubjectCount[] | null>(null)
  const [noteCount, setNoteCount] = useState(0)
  const [sharedCount, setSharedCount] = useState(0)
  const [classifiedTotal, setClassifiedTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [subjectRevision, setSubjectRevision] = useState(0)
  useEffect(() => { const refresh = () => setSubjectRevision((n) => n + 1); window.addEventListener(SUBJECTS_CHANGED, refresh); return () => window.removeEventListener(SUBJECTS_CHANGED, refresh) }, [])
  const onMap = route.page === 'kmap'
  const onShared = route.page === 'library' && isListRoute(route) && route.scope === 'shared', onList = isListRoute(route) && !onShared
  const sel = route.page === 'library' || route.page === 'kmap' ? route.topic : undefined
  useEffect(() => {
    let live = true
    conceptsApi.subjects({}).then((s) => { if (live) { setSubjects(s); setError(null) } }).catch((e: Error) => { if (live) setError(e.message) })
    conceptsApi.list({ limit: 1 }).then((r) => { if (live) setClassifiedTotal(r.total) }).catch(() => {})
    conceptsApi.list({ showEmpty: true, limit: 1 }).then((r) => { if (live) setNoteCount(r.total) }).catch(() => {})
    conceptsApi.list({ scope: 'shared', showEmpty: true, limit: 1 }).then((r) => { if (live) setSharedCount(r.total) }).catch(() => {})
    return () => { live = false }
  }, [info, subjectRevision])
  const [current, setCurrent] = useState<ConceptRow | null>(null)
  useEffect(() => {
    let live = true
    if (sel) conceptsApi.rows([sel]).then((r) => { if (live) setCurrent(r[0] ?? null) }).catch(() => {})
    else setCurrent(null)
    return () => { live = false }
  }, [sel, info, subjectRevision])
  // 빈 노트를 열어도 현재 분류 경로는 0개로 남겨 펼쳐 보인다.
  const idModel = subjects?.some((s) => s.model === 'ids')
  const tree = useMemo(() => subjectTree(!idModel && current && !subjects?.some((s) => s.subject === current.subject)
    ? [...(subjects ?? []), { subject: current.subject, count: 0 }] : subjects ?? []), [subjects, current, idModel])
  const total = idModel ? classifiedTotal : (subjects ?? []).reduce((s, x) => s + x.count, 0)
  const to = (t: KnowledgeTopic): Route => (onMap ? { page: 'kmap', topic: t.key } : { page: 'library', topic: topicAddress(t) })
  const here = (t: KnowledgeTopic) => sel === t.key || sel === topicAddress(t)
  const studyOnly = (data?.topics ?? []).filter((t) => !t.concept && t.study)
  const legacy = (data?.topics ?? []).filter((t) => t.concept && t.concept.format !== 'md')
  const studyRow = (t: KnowledgeTopic) => (
    <SideRow key={t.key} className="cn-row cn-study" on={here(t)} label={t.title} data-ui="개념노트 줄" data-ui-item={t.title} onClick={() => go(to(t))} />
  )

  return (
    <LibrarySide title={t('지식', 'Knowledge')} ui="개념노트 목록"
      home={{ key: 'home', icon: Icon.library, label: t('지식 라이브러리', 'Knowledge library'), on: route.page === 'library' && !sel && !isListRoute(route), ui: '지식 라이브러리 줄', title: t('최근 노트 · 점검 · 통계', 'Recent notes · Checks · Stats'), go: () => go({ page: 'library' }) }}
      list={{ key: 'list', label: t('목록', 'List'), n: noteCount, on: onList, ui: '목록 줄', go: () => showKnowledgeList() }}
      views={[{ key: 'map', icon: Icon.tree, label: t('지도', 'Map'), on: onMap && !sel, ui: '지도 줄', title: t('개념노트 사이의 링크', 'Links between concept notes'), go: () => go({ page: 'kmap' }) },
        { key: 'shared', icon: Icon.repo, label: t('프로젝트', 'Projects'), n: sharedCount, on: onShared, ui: '프로젝트 공통지식 줄', title: t('프로젝트 공통지식: 조건이 맞는 여러 프로젝트가 함께 쓰는 지식', 'Shared project knowledge: used by several projects under the same conditions'), go: () => showKnowledgeList({ scope: 'shared' }) }]}
      subjects={<>
        {error && <EmptyBox className="space-empty">{t('목록을 읽지 못했습니다', 'Could not read the list')}: {error}</EmptyBox>}
        {!subjects && !error && <div className="cn-loading">{t('목록을 모으는 중…', 'Gathering the list…')}</div>}
        {subjects && total === 0 && <EmptyBox className="space-empty">{noteCount ? t('빈 노트를 뺀 분류가 없습니다.', 'No subjects yet. Empty notes are hidden.') : t('개념노트가 아직 없습니다. 첫 화면의 "개념노트 만들기"로 더합니다.', 'No concept notes yet. Add one with "New concept note" on the first screen.')}</EmptyBox>}
        {subjects && total > 0 && <SideLabel n={total}>{t('분류', 'Subjects')}</SideLabel>}
        <SubjectGroups nodes={tree} reveal={(idModel ? current?.subjects?.[0] : current?.subject) ?? (route.page === 'library' && route.list ? route.subjectPrefix : undefined)} />
      </>}
      old={(legacy.length > 0 || studyOnly.length > 0) && <>
        <SideLabel title={t('아직 지금의 개념노트로 옮기지 않은 노트', 'Notes not yet moved to the current concept note format')}>{t('옮기기 전', 'Not moved yet')}</SideLabel>
        {legacy.length > 0 && (
          <details className="side-grp" open={!!sel && legacy.some(here)}>
            <summary title={t('옛 형식(.tex) 개념노트 — Markdown으로 옮기기 전', 'Old format (.tex) concept notes, not yet moved to Markdown')}><span className="chev">›</span><span className="label">{t('LaTeX 개념노트', 'LaTeX concept notes')}</span><span className="n">{legacy.length}</span></summary>
            <div className="side-grp-body">{legacy.map(studyRow)}</div>
          </details>
        )}
        {studyOnly.length > 0 && (
          <details className="side-grp" open={!!sel && studyOnly.some(here)}>
            <summary title={t('Study(Obsidian)에만 있고 아직 개념노트로 옮기지 않은 노트 — 읽기만', 'Notes only in Study (Obsidian), not yet moved to concept notes. Read only')}><span className="chev">›</span><span className="label">{t('Study 노트', 'Study notes')}</span><span className="n">{studyOnly.length}</span></summary>
            <div className="side-grp-body">{studyOnly.map(studyRow)}</div>
          </details>
        )}
      </>} />
  )
}

/**
 * 개념노트 하나 읽기 · 고치기 (노트 화면 틀, 10/10): 연구노트와 같은 머리줄 · 저장 흐름을 쓴다.
 * 머리줄 왼쪽: 확인함 · 잠김. 오른쪽: 저장 상태 · 연필 · ⋯. 고치는 동안 저절로 저장하고 "편집 완료"(Esc)로 마친다.
 * 잠긴 노트에서 연필을 누르면 고치는 동안만 잠금을 풀고, 편집 완료 때 다시 잠근다. 잠그기는 문서 정보의 체크.
 * 제목 아래: 다른 이름 · 분류 · 쓰는 곳 · 미완성인 이유.
 * rid를 주면 (프로젝트 탭) 그 프로젝트 전체를 이 개념에 잇거나 끊을 수 있고, 본문의 [[링크]]도 프로젝트 탭으로 연다.
 */
const CONCEPT_SLOTS: RightMode[] = ['info', ...NOTE_VIEWS, 'records', 'agent']

export function ConceptNoteView({ id, study, info, rid, project, side = 'inline', rightOpen = true, tocOwner = null, onChanged, onSaved }: {
  id: string; info: LibraryInfo | null; rid?: string; project?: string
  /** 이 공부 안에서 열었다 (명세 175) */
  study?: string
  /** 정보 · 기록을 어디에: 노트 오른쪽의 오른쪽 사이드바(inline, 지식 화면), 또는 앱의 오른쪽 사이드바(external, 프로젝트 탭) */
  side?: 'inline' | 'external'
  /** 지식 화면에서 오른쪽 사이드바를 열었는지 (상단바 단추) */
  rightOpen?: boolean
  /** 이 노트가 지금 칸에 보이면 그 탭 key: 절(##)을 왼쪽 사이드바 맨 아래 목차에 알린다 (10/7 15:54) */
  tocOwner?: string | null
  onChanged(): void; onSaved(msg: string): void
}) {
  const [note, setNote] = useState<ConceptMd | null>(null)
  // 오른쪽 사이드바 기록이 붙은 곳을 절 이름으로 적게 본문을 알린다
  useEffect(() => { if (note) setShownConcept(note) }, [note])
  const scroller = useRef<HTMLDivElement>(null)
  /** 읽는 본문: 제안 카드를 그 문단 밑에 끼운다 */
  const bodyEl = useRef<HTMLDivElement>(null)
  const [error, setError] = useState<string | null>(null)
  const phone = usePhone()
  const [busy, setBusy] = useState(false)
  useScreenBar(phone && note ? { talk: { rid: LIBRARY_RID, name: t('이 노트', 'This note'), doc: { file: conceptFile(id), title: note.meta.title } } } : null)
  /** 고치기를 연 때의 본문 (편집기의 처음 글)과 읽던 자리 (편집기를 열 자리) */
  const [initial, setInitial] = useState(''), [at, setAt] = useState(0)
  /** 저장이 끝날 때마다 하나씩: 저장 전에 시작한 읽기는 바깥 변경으로 보지 않는다 */
  const writes = useRef(0)
  const edit = useNoteEdit(`concept/${id}`, {
    mtime: note?.mtime,
    write: async (body, hash) => {
      const next = await conceptsApi.save(id, body, hash)
      writes.current++
      setNote(next)
      return next.hash
    },
    onLeft: (draft) => afterEdit(draft),
  })
  const { saver, state: save, editing, notice, setNotice } = edit
  useNoteSections(scroller, editing ? null : tocOwner, note?.body ?? '', '.cn-body .ob-md h2, .cn-body .ob-md h3')
  // 인용 목록을 그리고 본문에 보이는 인용을 알리는 노트: 지식 화면은 옆 칸이 열려 있을 때, 프로젝트 탭은 지금 보이는 탭일 때
  const citesActive = side === 'inline' ? rightOpen : !!tocOwner
  useCitesInView(scroller, citesActive && !editing)
  // [[노트#절]]로 왔으면 그 절로 (명세 83). 절은 주소에 있어 뒤로 가기도 그 절로 간다. 같은 노트 · 같은 절은 한 번만 (저장하며 다시 읽어도 그대로)
  const sectionDone = useRef<string | null>(null)
  const loaded = !!note
  useEffect(() => {
    if (!loaded || editing) return
    const toSection = () => {
      const r = parseRoute(location.hash)
      const sec = (r.page === 'concept' && r.id === id) || (r.page === 'library' && r.topic === id) || (r.page === 'study' && r.note === id) ? r.section : undefined
      if (!sec || sectionDone.current === `${id}#${sec}`) return
      sectionDone.current = `${id}#${sec}`
      requestAnimationFrame(() => { if (bodyEl.current) scrollToSection(bodyEl.current, sec) })
    }
    toSection()
    const again = () => { sectionDone.current = null; toSection() }
    window.addEventListener('hashchange', again)
    window.addEventListener(ROUTE_AGAIN, again)
    return () => { window.removeEventListener('hashchange', again); window.removeEventListener(ROUTE_AGAIN, again) }
  }, [id, loaded, editing])
  useStudyAddress(id, study, note?.meta.studyNote, !rid && loaded)
  const render = useConceptRender()
  // 사이드바를 닫아 두어도 오른쪽 레일이 이 화면의 칸(정보 · 기록 · 에이전트)을 보인다
  const exts = usePluginRailModes(side === 'inline')
  useRightSlotsOwner(side === 'inline' ? [...CONCEPT_SLOTS, ...exts] : null)
  // 수정 검토 칸이 볼 문서 (12/1): 고른 칸에 보이는 노트만 알린다 (목차와 같게)
  const reviewDoc = useMemo(() => (tocOwner ? { scope: LIBRARY_SCOPE, concept: id } : null), [tocOwner, id])
  useReviewTargetOwner(reviewDoc)
  // 버전 기록에서 커밋을 고르면 본문 대신 그 버전과 바뀐 곳 (프로젝트 노트와 같은 부품)
  const history = useNoteHistory()
  const { data } = useKnowledge(info)
  const [srcs, setSrcs] = useState<ConceptSources | null>(null)
  /** 화면이 가진 노트를 바꾼다 (읽기 · 머리말 고치기). 고치는 중이 아니면 저장기도 그 글로 */
  const adopt = useCallback((n: ConceptMd) => { setNote(n); setError(null); if (saver.state === 'saved' && !saver.pending) saver.load(n.body, n.hash) }, [saver])
  // 늦게 온 읽기는 버린다. 고치는 중에 바깥에서 바뀌면 편집기를 내리지 않는다: 저장하지 않은 고침이 있으면 저장을 멈추고(onOutside), 없으면 편집기의 글을 바꾼다
  const reads = useRef(0)
  const editingRef = useRef(editing)
  editingRef.current = editing
  /** 열린 편집기의 본문을 바깥에서 바뀐 글로 바꾼다 */
  const replace = useRef<((body: string) => void) | null>(null)
  const reload = useCallback(() => {
    const n0 = ++reads.current
    const w0 = writes.current
    conceptsApi.sources(id).then((s) => { if (n0 === reads.current) setSrcs(s) }).catch(() => { if (n0 === reads.current) setSrcs(null) })
    return conceptsApi.read(id).then((n) => {
      if (n0 !== reads.current) return
      // 읽는 사이 이 화면이 저장했거나 저장하는 중이면 그 저장의 결과가 더 새것이다 (저장이 끝나면 라이브러리 알림으로 다시 읽는다)
      if (w0 !== writes.current || saver.state === 'saving') return
      onOutside(saver, n.hash, {
        gone: () => undefined,
        reload: () => {
          if (!editingRef.current) return adopt(n)
          const changed = n.body !== saver.text
          // 화면을 먼저 그려, 그사이 적은 글이 옛 글 위에 놓이지 않게 한다
          flushSync(() => { adopt(n); setInitial(n.body) })
          replace.current?.(n.body)
          if (changed) setNotice(t('바깥(에이전트나 다른 편집기)에서 바뀐 내용을 불러왔습니다.', 'Loaded changes made outside (by an agent or another editor).'))
        },
      })
    }, (e: Error) => {
      if (n0 !== reads.current) return
      if (editingRef.current) setNotice(t(`이 노트를 다시 읽지 못했습니다. 바깥에서 지웠거나 옮겼을 수 있습니다. 고친 글을 복사해 두세요. (${e.message})`, `Could not read this note again. It may have been deleted or moved outside the app. Copy your edits. (${e.message})`))
      else setError(e.message)
    })
  }, [id, saver, adopt, setNotice])
  // 본문 인용 [@키]는 [1]로: 그 노트에서 처음 나온 순서 (서버가 본문 인용 → 머리말 sources 순으로 준다)
  const options = useMemo<RenderOptions>(() => ({ ...render, cite: (k: string) => { const i = srcs?.sources.findIndex((x) => x.key === k) ?? -1; return i >= 0 ? String(i + 1) : '?' },
    citeTitle: (k: string) => { const e = srcs?.sources.find((x) => x.key === k); return e && !e.missing ? `${citeLabel(e)} · ${e.title ?? k}` : t(`${k} (references.bib에 없음)`, `${k} (not in references.bib)`) } }), [render, srcs])
  // 블록 (명세 123): 끼워 넣기 · 참조 · 이름표 · 확장의 상태가 연구노트와 같다
  const blocks = useProjectBlocks(LIBRARY_RID)
  const block = useCallback((ref: string) => blocks && findBlock(blocks, ref, id), [blocks, id])
  const readOptions = useMemo<RenderOptions>(() => ({ ...options, block }), [options, block])
  const others = useMemo((): OtherBlocks | undefined => blocks && { doc: id, blocks, label: labelOther }, [blocks, id])
  const openRef = (ref: string) => { const b = block(ref); if (b) openBlock(LIBRARY_RID, b) }
  const openDetail = usePluginOpenBlock(), Mark = usePluginBlockMark()
  const reveal = useSession(msKey(LIBRARY_RID, id)).reveal, above = (note?.bodyLine ?? 1) - 1
  const found = useMemo(() => freshReveal(reveal, id, above), [reveal, id, above])
  // 라이브러리가 바뀌면(info) 다시 읽는다 — 바깥(에이전트·다른 편집기)에서 고친 것도 보이게
  useEffect(() => { void reload() }, [reload, info])

  // 잠금 · 이름 바꾸기 · Finder · 지우기는 프로젝트 마크다운 노트와 같은 문서 도구 (명세 70, docTools.tsx)
  const [studying, setStudying] = useState(false)
  const toStudy: MoreItem = { label: t('공부 주제로 만들기', 'Make it a study topic'), ui: '공부 주제로 만들기', onClick: () => setStudying(true) }
  // 에이전트가 지식에 넣으려고 마련한 노트 (명세 175 PR 4). 옮기면 서버가 그 줄을 닫으므로 다시 받는다
  const keep = useStudyKeeps(!!study).find((x) => x.card.note?.id === id), client = useQueryClient()
  const tools = useDocTools({ rid: LIBRARY_RID, doc: note ? id : null, stamp: note?.hash, onSaved,
    onChanged: () => { onChanged(); void reload(); if (keep) void client.invalidateQueries({ queryKey: qk.studyTalks }) },
    beforeRemove: edit.finishForDelete,
    onGone: () => (rid ? noteGone(rid, { k: 'concept', id }) : go(study ? { page: 'study', book: study } : { page: 'library' })),
    onBack: (doc) => go(rid ? { page: 'concept', rid, id: doc } : noteRoute(doc, study)) })
  // 고치기를 마치면 읽던 스크롤 자리로 (정보 칸을 연 배치는 스크롤하던 본문 칸이 새로 그려진다)
  const readTop = useRef(0)
  useLayoutEffect(() => {
    const box = !editing && readTop.current ? readingBox(scroller.current, bodyEl.current) : null
    if (box) box.scrollTop = readTop.current
  }, [editing])
  const startEdit = async () => {
    if (!note || busy || tools.busy) return
    readTop.current = readingBox(scroller.current, bodyEl.current)?.scrollTop ?? 0
    const place = readingAt(scroller.current, bodyEl.current, note.body, note.body.length - dropNoteTitle(note.body, note.meta.title).length)
    // 잠긴 노트는 고치는 동안만 푼다. 풀면 파일이 바뀌므로 다시 읽은 글로 시작한다
    if (!await tools.beginEdit()) return
    const n = note.meta.locked ? await conceptsApi.read(id).catch((e: Error) => { onSaved(e.message); return null }) : note
    if (!n) return
    if (n !== note) adopt(n)
    saver.load(n.body, n.hash)
    setInitial(n.body)
    setAt(place && place + n.body.length - dropNoteTitle(n.body, n.meta.title).length)
    edit.start(n.meta.title, true)
  }
  /** 이름 바꾸기는 머리줄 제목과 도구줄 이름 칸이 한 길(docs/head)로. 바꿨으면 옛 이름은 별칭이라 알리고 옛 링크 바꾸기를 둔다 (명세 58 · 70) */
  const renameTo = async (next: string | null): Promise<boolean> => {
    const old = note?.meta.title
    const aliases = note?.meta.aliases ?? []
    if (!await tools.rename(next)) return false
    if (old) void afterConceptRename(id, old, { aliases, onRenamed: (n) => { onChanged(); adopt(n) } })
    return true
  }
  /** 고치기를 마친 뒤 (편집 완료, 고치던 채로 떠남): 고친 이름을 저장하고, 잠시 푼 잠금을 다시 건다 */
  const afterEdit = async (draft: string | null) => {
    onChanged()
    await renameTo(draft)
    await tools.endEdit()
  }
  const finish = () => edit.finish(afterEdit)
  /** 읽기 화면의 블록 ⋯ 메뉴 (명세 123): 지금 글을 고쳐 바로 저장한다. 바깥에서 바뀌었으면 저장기가 멈춘다 */
  const onBlock = (change: (src: string) => string | null) => {
    const next = change(saver.text)
    if (next === null) return setNotice(BLOCK_CHANGED())
    saver.edit(next)
    setNote((n) => n && { ...n, body: next })
    void edit.saveNow()
  }
  const merge = useSaverMerge(saver, save, { rid: LIBRARY_RID, path: conceptFile(id), title: note?.meta.title ?? id, chip: { kind: 'concept' },
    read: () => conceptsApi.read(id).then((n) => ({ text: n.body, hash: n.hash })), show: (body) => { flushSync(() => setInitial(body)); replace.current?.(body) } })
  const discardAndReload = () => void reread(saver, () => conceptsApi.read(id), (n) => {
    edit.setEditing(false)
    edit.setTitleDraft(null)
    saver.load(n.body, n.hash)
    adopt(n)
    setNotice(t('파일을 다시 읽었습니다. 이 화면에서 저장하지 않은 고침은 버렸습니다.', 'Reloaded the file. Unsaved edits on this screen were discarded.'))
    void tools.endEdit() // 편집기를 닫으므로 편집 완료처럼 잠시 푼 잠금을 다시 건다
  }, { discard: true }).catch((e: Error) => setNotice(e.message))
  const restoreDraft = async (d: Draft) => {
    if (busy || tools.busy || !await tools.beginEdit()) return
    saver.restore(d)
    setInitial(d.text)
    setAt(0)
    edit.start(note?.meta.title ?? '', true)
  }
  // 다른 노트로 가면 고치기를 끝낸다 (고치던 것은 저장기가 내려가며 저장한다)
  useEffect(() => { edit.setEditing(false); setNotice(null) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  /** 본문의 [[링크]]를 누르면 그 개념으로(프로젝트 탭이면 프로젝트 안에서), [@인용]을 누르면 출처로 */
  const follow = (e: React.MouseEvent) => {
    if (followEmbed(e, openRef)) return
    // [1]을 누르면 오른쪽 「인용한 논문」 칸을 열고 그 논문을 고른다 (문헌은 거기서 연다)
    const cite = (e.target as HTMLElement).closest('.ob-cite')?.getAttribute('data-keys')?.split(' ')[0]
    if (cite) { e.preventDefault(); openCite(cite); return }
    const link = (e.target as HTMLElement).closest('.ob-link')?.getAttribute('title')
    const target = link?.replace(/#.*$/, '').split('/').pop()
    const section = sectionOf(link)
    // [[#절]]은 이 노트 안의 절로 (명세 83)
    if (!target) { if (section) go(rid ? { page: 'concept', rid, id, section } : noteRoute(id, study, section)); return }
    // 개념노트는 색인에서 찾고, 없으면 아직 옮기지 않은 Study 노트에서 (Study 노트는 지식 화면에만 있다). [[노트#절]]은 그 절로 (명세 83)
    void conceptsApi.resolve(target).then((r) => {
      if (r) return go(rid ? { page: 'concept', rid, id: r.id, ...(section && { section }) } : { page: 'library', topic: r.id, ...(section && { section }) })
      const k = topicKey(target)
      const hit = data?.topics.find((t) => t.names.includes(k))
      if (hit) go({ page: 'library', topic: topicAddress(hit) })
      // 아직 없는 노트: 그 이름의 화면으로 (11/30 결정 2 B)
      else go(rid ? { page: 'concept', rid, id: target } : { page: 'library', topic: target })
    }).catch(() => {})
  }

  if (error) return <div className="ws-doc"><section className="pane"><div className="page-body"><p className="muted">{error}</p></div></section></div>
  if (!note) return <div className="ws-doc"><section className="pane"><EmptyBox center>{t('읽는 중…', 'Loading…')}</EmptyBox></section></div>
  const m = note.meta
  const setSubjects = async (ids: string[]) => {
    setBusy(true)
    try { adopt(await subjectsApi.concept(id, ids, note.hash)); onChanged(); onSaved(t('분류를 고쳤습니다', 'Subjects updated')) }
    catch (e) { await reload(); throw e } finally { setBusy(false) }
  }
  const setShared = async (shared: boolean) => {
    setBusy(true)
    try { adopt(await conceptsApi.setScope(id, shared, note.hash)); onChanged(); onSaved(t('지식 종류를 고쳤습니다', 'Kind of knowledge updated')) }
    catch (e) { await reload(); onSaved((e as Error).message) } finally { setBusy(false) }
  }
  const doc: DocState = { note, onSubjects: setSubjects, onShared: (on) => void setShared(on), busy: busy || editing || tools.busy, onReview: (c) => void tools.setReview(c), onLock: (on: boolean) => void tools.setLocked(on),
    summary: tools.doc?.summary, onSummary: tools.setSummary }
  // 머리줄 상태 칸: 확인 표시와 잠김 (프로젝트 노트와 같은 부품, 명세 70 ④)
  const status = <>{m.studyNote ? <StudyNoteMark id={id} study={m.studyNote} of={m.studyOf?.id} title={m.title} /> : <ReviewMark review={note.checked} />}{tools.lockTag}</>
  const shownBody = dropNoteTitle(note.body, m.title)
  return (
    <NoteScreen ui="개념노트" className={`cn-doc${side === 'inline' && rightOpen ? ' cn-with-side' : ''}`} notice={notice} onCloseNotice={() => setNotice(null)}
      conflict={{ merge, text: () => saver.text }} banner={<DraftOffer saver={saver} hidden={editing} onRestore={restoreDraft} />}
      // 프로젝트 탭: 문서 정보는 앱 오른쪽 사이드바 "정보" 맨 위에 (ConceptSidePanel의 slot)
      tocOwner={side === 'external' ? tocOwner : null} side={side === 'external' && <ConceptDocInfo id={id} doc={doc} />}
      toolbar={{
        title: editing ? <NoteTitleInput title={m.title} draft={edit.titleDraft ?? m.title} onDraft={edit.setTitleDraft} onDone={() => void finish()} /> : <span className="cn-toolbar-title" title={m.title}>{m.title}</span>,
        status, save, savedAt: edit.savedAt, editing,
        saveAction: edit.saveAction(discardAndReload),
        view: edit.view, onView: edit.setView,
        onEdit: () => void startEdit(), editDisabled: busy || tools.busy || save === 'conflict', onDone: () => void finish(),
        menu: [reloadMenuItem(discardAndReload), toStudy, ...tools.menu, phone && tools.doc && renameMenuItem(m.title, edit.renameSaved(renameTo), busy || tools.busy || tools.doc.locked)],
      }}>
      {tools.dialog}
      {studying && <NewTopicDialog concept={{ id, title: m.title }} onClose={() => setStudying(false)} onDone={(book) => { setStudying(false); studyChanged(); onSaved(t('주제를 추가했습니다', 'Added the topic')); go({ page: 'study', book }) }} />}
      <div ref={scroller} className={`scroll kn-read${editing ? ' cn-editing' : ''}${tocOwner ? ' cn-toc-scroll' : ''}`} onClick={editing ? undefined : follow}>
        <div className={`cn-layout${side === 'inline' && rightOpen ? ' with-side' : ''}`}>
        {/* 고른 글 하이라이트 · 기록은 읽기와 고치기 모두에서 (기록은 라이브러리 .workbench/comments/concept-<id>.md, 10/18) */}
        {!editing && pickedFor(history, `${LIBRARY_RID}/${conceptFile(id)}`).length ? <div className="page-body cn-body"><NoteHistoryBody rid={LIBRARY_RID} file={conceptFile(id)} options={options} asset={conceptsApi.assetUrl} ownTitle={m.title} /></div>
          : editing ? <ConceptRecords note={note} shown={initial} editing><ConceptEditor sharedPictures initial={initial} options={readOptions} notePreview asset={conceptsApi.assetUrl} rid={rid} noteTitle={m.title} summary at={at} replace={replace} editView={edit.view} keys
            onChange={(body) => saver.edit(body)} onSave={(body) => { saver.edit(body); void edit.saveNow() }} onCancel={() => void finish()} /></ConceptRecords> : <div ref={bodyEl} className="page-body cn-body">
          <header className="cn-head">
          <ConceptTitle note={note} disabled={busy || tools.busy} rename={renameTo} />
          </header>
          <ConceptRecords note={note} shown={shownBody} found={found}><NoteMarkdown text={shownBody} options={readOptions} asset={conceptsApi.assetUrl} otherBlocks={others} openRef={openRef}
            blockMark={Mark ? (at) => <Mark rid={LIBRARY_RID} doc={id} at={at} /> : undefined} onBlockDetail={openDetail ? (n, label) => openDetail(LIBRARY_RID, { doc: id, n, ...(label && { label }) }) : undefined} onBlockHistory={(b) => openBlockHistory(LIBRARY_RID, conceptFile(id), b)}
            onBlock={!m.locked && !busy && !tools.busy && save !== 'conflict' && !phone ? onBlock : undefined} /></ConceptRecords>
          {/* 수정 검토 칸이 열려 있는 동안 바뀐 글과 「제안 n」 태그 (연구노트와 같은 부품, 12/1 · 12/27) */}
          <ConceptSuggestions id={id} body={bodyEl} text={shownBody} options={readOptions} asset={conceptsApi.assetUrl} />
        </div>}
        {/* 인용한 논문은 오른쪽 「인용한 논문」 칸에 (지금 칸에서 보이는 노트만, 고치는 중에도) */}
        <NoteCitesPortal active={citesActive} count={srcs?.sources.length ?? 0}><ConceptCites note={note} srcs={srcs} root={bodyEl} info={info} rid={rid} /></NoteCitesPortal>
        {side === 'inline' && rightOpen && <aside className="cn-side-col"><RevealSide /><RightSidebar ownSlots={false} views ext={{ rid: LIBRARY_RID, file: id }} info={<div className="rs-pad"><ConceptSidePanel id={id} info={info} rid={rid} project={project} doc={doc} onChanged={onChanged} onSaved={onSaved} /></div>}
          records={<ConceptRecordsPanel id={id} title={m.title} />} agent={<AgentPanel rid={LIBRARY_RID} onSaved={onSaved} />} /><SideResize edge="right" /></aside>}
        </div>
      </div>
      {keep && <KeepBar keep={keep} disabled={busy || tools.busy || save === 'conflict'} onMove={tools.toKnowledge} onSaved={onSaved} />}
    </NoteScreen>
  )
}

/** 공부 안에서 연 공부 노트 (명세 175) */
export function StudyNotePage(p: Pick<Parameters<typeof ConceptNoteView>[0], 'id' | 'study' | 'info' | 'rightOpen' | 'onChanged' | 'onSaved'>) {
  return <main className="kn-page" data-ui="공부"><section className="lib-view" data-ui="공부 노트"><ConceptNoteView {...p} tocOwner={`knowledge/${p.id}`} /></section></main>
}

/** 오른쪽 레일 · 상단바 단추를 방금 눌렀는가 (화면을 처음 열 때는 내리지 않으려고). 키보드로 누른 단추(Enter · Space)도 click으로 온다 */
let railPressed = 0
const markRail = (e: Event) => { if (e.target instanceof Element && e.target.closest('[data-ui="오른쪽 레일"], [data-ui="맥락 칸 켜고 끄기"]')) railPressed = Date.now() }
if (typeof window !== 'undefined') for (const type of ['pointerdown', 'click']) window.addEventListener(type, markRail, true)

/** 좁은 폭에서는 오른쪽 사이드바가 본문 아래로 내려간다: 레일로 칸을 열거나 바꾸면 그 칸이 보이게 내린다 (11/29 검토: 눌러도 화면에 변화가 없었다) */
function RevealSide() {
  const mode = useRightMode()
  const mark = useRef<HTMLSpanElement>(null)
  useEffect(() => { if (Date.now() - railPressed < 1500) mark.current?.parentElement?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [mode])
  return <span ref={mark} hidden />
}
