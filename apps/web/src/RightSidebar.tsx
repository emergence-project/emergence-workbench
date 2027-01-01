import { useEffect, useState, type ReactNode } from 'react'
import { ConflictError, fileLastChange, notesApi, type NoteCategory, type NoteHeadPatch, type NoteLinks, type NoteRow, type ProjectKind, type Statement, type Topic } from './api'
import { BasicInfo, InfoEditButton, InfoFacts, infoEditTip, lastChangeText, useLastChange, writersText } from './DocInfo'
import { Icon } from './icons'
import { shortLabel } from './notes'
import { LOOSE_NOTES_LABEL, NO_KIND_LABEL, NOTE_KIND_LABEL, noteKindChoices } from './noteKinds'
import { changedLink, NoteHistorySide, setNoteHistory, useNoteHistory } from './NoteHistory'
import { PluginInfoSections, PluginRailPane, usePluginRailModes } from './plugins'
import { infoViewOf, isExtMode, NOTE_VIEWS, setInfoEditing, setInfoLeave, toggleInfoEditing, useInfoEditing, useInfoTools, useInfoToolsOwner, useInfoView, useRecordsWide, useRightMode, useRightSlotsOwner, type RightMode } from './noteScreen'
import { InfoSection } from './InfoSection'
import { InfoViewName, InfoViews, MoreList, PhoneInfoTabs } from './InfoViews'
import { LinkPane, linkPaneCount, type NoteLink } from './LinkPane'
import { conceptLink, projectNoteLink, taskLink } from './noteLinkState'
import { usePhone } from './phoneLayout'
import { RELATED_CHATS, RelatedChats, useChatsOfNote } from './RelatedLinks'
import { go, type Route } from './router'
import { LeanList, useLean } from './LeanTag'
import { TaskOfNote } from './TaskNotes'
import { StatusDot } from './parts/StatusDot'
import { useReviewCount } from './reviewData'
import { SuggestionReviewPane } from './ReviewPane'
import { LIBRARY_SCOPE } from './SuggestionReview'
import { useReviewHere } from './suggestionView'
import { store, strings } from './store'
import { josa, t } from './i18n'
import { SideTerminalClose, TerminalPane, useTerminalAvailable } from './TerminalPane'
import { Empty } from './parts/Empty'
import { Select } from './parts/Select'
import { ReviewState, useSummaryField } from './noteInfoParts'
import { useDocTools } from './docTools'
import { Tag } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { RecordHeadSlot } from './recordHeadSlot'

/**
 * 오른쪽 사이드바: 정보 · 기록 · 수정 검토 · 링크 · 인용한 논문(노트만, 12/28) · 에이전트 (10/22 안 A, 수정 검토 칸은 12/1). 칸은 오른쪽 레일로 고른다(11/28, RightRail.tsx. 11/24~11/27에는 사이드바 맨 위 아이콘 줄). 칸을 바꿔도 적던 내용은 남긴다.
 * 맨 위는 머리줄(칸 이름, 탭 바와 같은 높이)이다. 에이전트 칸은 대화 머리가 그 자리를 쓴다.
 * 에이전트 탭은 이 프로젝트의 대화(레일 › 에이전트와 같은 목록)이고, 패널 자리를 작업 화면 아래로 옮겼으면 그 자리를 알린다.
 * 터미널 칸(terminalRid가 있고 이 컴퓨터에서 연 화면일 때)은 그 프로젝트 폴더의 셸다. 레일 맨 아래의 단추나 코드 블록 「터미널에서 실행」이 연다(2027-01-01 사용자 결정: 셸은 대화가 아니라 프로젝트의 것이다). 한 번 열면 다른 갈래로 가도 셸을 그대로 둔다
 */
export function RightSidebar({ info, name, views = false, records, agent, terminalRid, ext, ownSlots = true }: {
  /** 열린 것의 정보. null이면 정보 칸이 없다(레일에 버튼도 없다) */
  info: ReactNode | null
  /** 가운데에 두 패널이 보일 때만: 이 사이드바가 누구의 것인지 머리줄에 붙이는 문서 이름 (12/28 사용자 승인 시안) */
  name?: string
  /** 노트 문서(hasNoteViews): 링크 · 인용한 논문 칸이 더 있다. 'links'는 링크만 더 있는 작업 문서. info가 InfoViews로 그 내용도 그린다 (12/28) */
  views?: boolean | 'links'
  /** null이면 기록 칸이 없다: 가운데가 넓은 기록 화면이라 같은 목록이 둘이 된다 (12/26) */
  records: ReactNode | null; agent?: ReactNode; terminalRid?: string
  /** 확장의 칸이 받는 것: 프로젝트와 지금 연 노트. 없으면 확장의 칸이 없다 */
  ext?: { rid: string; file?: string }
  /** false면 칸 목록을 바깥 화면이 알린다(사이드바가 닫혀 있어도 레일이 그 화면의 칸을 보이게) */
  ownSlots?: boolean
}) {
  const chosen = useRightMode()
  // 열린 것이 제안 · 에이전트 고침을 받는 문서(Markdown 노트 · 개념노트)면 수정 검토 칸이 있다 (12/1, ReviewPane.tsx. 어느 문서인지는 그 화면이 suggestionView로 알린다)
  const review = useReviewHere()
  const terminal = useTerminalAvailable() && !!terminalRid
  // 에이전트 · 터미널 탭이 없는 사이드바(개념노트 화면 안 등)에서는 정보를 보인다
  const exts = usePluginRailModes(!!ext)
  const own: RightMode[] = views === true ? NOTE_VIEWS : views ? ['links'] : []
  const wanted = (infoViewOf(chosen) !== 'info' && !own.includes(chosen)) || (isExtMode(chosen) && !exts.includes(chosen)) || (chosen === 'agent' && !agent) || (chosen === 'terminal' && !terminal) || (chosen === 'review' && !review) ? 'info' : chosen
  const bare = wanted === 'info' && info === null ? 'records' : wanted
  const mode = bare === 'records' && records === null ? 'agent' : bare
  const [termOpened, setTermOpened] = useState(false)
  useEffect(() => { if (mode === 'terminal') setTermOpened(true) }, [mode])
  const modes: RightMode[] = [...(info === null ? [] : ['info' as const]), ...own, ...(records === null ? [] : ['records' as const]), ...(review ? ['review' as const] : []), ...(agent ? ['agent' as const] : []), ...(terminal ? ['terminal' as const] : []), ...exts]
  useRightSlotsOwner(ownSlots ? modes : null)
  const tools = useInfoTools()
  const history = useNoteHistory()
  const editing = useInfoEditing()
  const recordsWide = useRecordsWide()
  // 「수정 검토」 칸 (12/1 시안 11절 나): 지금 문서의 기다리는 제안 · 에이전트 고침. 머리줄의 수는 정할 것의 수(레일의 주황 수와 같다)
  const { count: waiting, scope: reviewScope, key: reviewKey } = useReviewCount()
  const phone = usePhone()
  const inInfo = mode === 'info' || infoViewOf(mode) !== 'info'
  const inHistory = mode === 'info' && tools.history && history.on
  // 링크 · 인용한 논문 칸으로 가면 버전 기록을 닫는다: 본문에 겹친 옛 판도 함께 걷는다
  useEffect(() => { if (infoViewOf(mode) !== 'info' && history.on) setNoteHistory(false) }, [mode, history.on])
  const [recordSlot, setRecordSlot] = useState<HTMLElement | null>(null)
  return (
    <div className="rs" data-ui="오른쪽 사이드바">
      {(inInfo || mode === 'records' || mode === 'review' || mode === 'terminal') && <div className="rs-head rs-name" data-ui="오른쪽 사이드바 머리줄"><span className="rs-name-t">{mode === 'terminal' ? t('터미널', 'Terminal') : mode === 'review' ? <>{t('수정 검토', 'Edit review')}{waiting > 0 && <span className="rs-name-n">{waiting}</span>}</> : !inInfo ? t('기록', 'Records') : views ? <InfoViewName view={infoViewOf(mode)} history={inHistory} /> : t('정보', 'Info')}
        {name && mode !== 'terminal' && <span className="rs-name-doc" data-ui="사이드바 문서 이름" title={name}>· {name}</span>}</span>
        {/* 버전 기록은 기본정보의 「고친 때」로 열고 여기서 닫는다 (12/28). 노트 문서의 연필은 기본정보 줄 끝 (InfoViews.tsx) */}
        {inHistory && <IconButton data-ui="버전 기록 닫기" data-tip={t('버전 기록 닫기', 'Close version history')} aria-label={t('버전 기록 닫기', 'Close version history')} onClick={() => setNoteHistory(false)}>{Icon.x}</IconButton>}
        {inInfo && views && phone && !inHistory && <PhoneInfoTabs on={infoViewOf(mode)} cites={views === true} />}
        {mode === 'info' && !views && tools.edit && <IconButton on={editing} data-ui="정보 고치기" aria-pressed={editing}
          data-tip={infoEditTip(editing)} aria-label={infoEditTip(false)} onClick={() => void toggleInfoEditing()}>{Icon.pencil}</IconButton>}
        {mode === 'review' && waiting > 0 && <IconButton data-ui="넓게 보기" data-tip={t('수정 검토 화면에서 넓게 보기', 'Open wide in Edit review')} aria-label={t('넓게 보기', 'Open wide')}
          onClick={() => go(reviewScope === LIBRARY_SCOPE ? { page: 'review', scope: reviewScope, ...(reviewKey && { key: reviewKey }) } : { page: 'edits', rid: reviewScope, ...(reviewKey && { key: reviewKey }) })}>{Icon.widen}</IconButton>}
        {/* 기록 칸의 수 · 필터 · 정렬 · 선택 (12/28): 목록이 여기에 그린다 (RecordBoard.tsx) */}
        {mode === 'records' && <div className="rs-records" ref={setRecordSlot} />}
        {/* 넓게 보기: 이 칸의 전체 화면(기록 화면)을 왼쪽에서 연다. 지식 라이브러리에는 기록 화면이 없다 */}
        {mode === 'records' && recordsWide && <IconButton data-ui="모두 보기" data-tip={t('기록 화면에서 넓게 보기', 'Open wide in Records')} aria-label={t('넓게 보기', 'Open wide')} onClick={recordsWide}>{Icon.widen}</IconButton>}
      </div>}
      {inInfo && <div className="rs-scroll">{info}</div>}
      {/* 수정 검토 칸은 다른 칸으로 가도 내려 두지 않는다: 적던 의견 칸 · 「다시 제안 중」이 남는다 */}
      {review && <div className="rs-col" hidden={mode !== 'review'}><SuggestionReviewPane /></div>}
      <div className="rs-col" hidden={mode !== 'records'}><RecordHeadSlot.Provider value={recordSlot}>{records}</RecordHeadSlot.Provider></div>
      {mode === 'agent' && agent && <div className="rs-col">{agent}</div>}
      {ext && isExtMode(mode) && <div className="rs-col"><PluginRailPane mode={mode} {...ext} /></div>}
      {terminal && (termOpened || mode === 'terminal') && <div className="rs-col" hidden={mode !== 'terminal'}><TerminalPane key={terminalRid} rid={terminalRid} attach tools={/* 폰 폭에는 레일이 없다 */ phone && <SideTerminalClose />} /></div>}
    </div>
  )
}

/** 노트를 여는 주소: 본문 파일 */
export const routeOfNote = (rid: string, n: Pick<NoteRow, 'type' | 'id' | 'file'>): Route => ({ page: 'part', rid, file: n.file })

/** 소개 정보 칸(AboutInfo.tsx)도 같은 접는 칸을 쓴다 (11/30 문서 정보 칸 한 양식) */
export { InfoSection }

/** 정보 갈래. 버전 기록이 켜져 있으면 Markdown 노트는 그 파일을 고친 커밋 목록 (11/16 시안 2절 ③′). 링크 · 인용한 논문 칸은 그대로다 */
export function NoteInfo(props: Parameters<typeof NoteInfoBody>[0]) {
  const history = useNoteHistory()
  const md = props.row.file.endsWith('.md')
  useInfoToolsOwner({ history: md, edit: true })
  useEffect(() => () => { setInfoEditing(false); setInfoLeave(null) }, [])
  return useInfoView() === 'info' && history.on && md ? <NoteHistorySide key={props.row.file} rid={props.rid} file={props.row.file} /> : <NoteInfoBody {...props} />
}

/**
 * 노트 정보 (11/30 「화면 결정 모음」 8f, 문서 정보 칸 한 양식): 맨 위 공통 절 「기본정보」(DocInfo.tsx) — 종류 · 상태와 다시 열 조건 · 요약(설명) · 파일 · 고친 때.
 * 이름은 본문 맨 위에 큰 제목이 있어 숨긴다. 그 아래 노트만의 절: 「노트」(성격 · 주제, 한 줄 값이라 접지 않는 InfoFacts), 본문에 쓴 개념노트 · 이 노트를 인용한 노트 · 증명하는 진술(목록이라 접음).
 * 평소에는 값만, 머리줄 연필을 켜면 고칠 수 있는 칸(요약 · 성격 · 주제)이 비어 있어도 보인다. 계산되는 절은 비면 계속 숨는다
 */
function NoteInfoBody({ rid, row, topics, proves = [], projectKind, version, onChanged, onSaved }: {
  rid: string; row: NoteRow; topics: Topic[]
  /** 이 노트를 증명으로 단 진술 (진술의 proofs) */
  proves?: Statement[]
  /** 프로젝트 성격: 업무 프로젝트면 노트 성격에 설계를 더한다 */
  projectKind: ProjectKind
  version: number
  onChanged(): void; onSaved(m: string): void
}) {
  const [links, setLinks] = useState<NoteLinks | null>(null)
  useEffect(() => { notesApi(rid).links(row.file).then(setLinks).catch(() => setLinks(null)) }, [rid, row.file, version])
  // 고친 때: 파일이 바뀌거나(hash) 알림이 올 때(version) 다시 읽는다
  const chats = useChatsOfNote(rid, row.file)
  const last = useLastChange(`${rid}|${row.file}|${row.hash}|${version}`, () => fileLastChange(rid, row.file))
  const editing = useInfoEditing()
  /** 머리말 고치기. 됐으면 true */
  const patch = (p: NoteHeadPatch, message: string): Promise<boolean> => {
    return notesApi(rid).setHead(row.file, p, row.hash).then(() => { onChanged(); onSaved(message); return true })
      .catch((e: Error) => { onSaved(e instanceof ConflictError ? t('다른 곳에서 노트 정보가 바뀌어 고치지 않았습니다. 다시 해 주세요.', 'The note info changed elsewhere, so nothing was changed. Try again.') : e.message); return false })
  }
  // 요약 · 확인 상태 · 잠금은 개념노트와 같은 부품 (명세 70 ④, noteInfoParts.tsx). 확인 · 잠금은 노트 문서 경로(docTools.tsx)로
  const md = row.file.endsWith('.md')
  const lean = useLean(rid, row)
  const tools = useDocTools({ rid, doc: md ? row.file : null, stamp: row.hash, onSaved, onChanged })
  const sum = useSummaryField({ doc: row.file, written: row.descriptionAuto ? '' : row.description ?? '', auto: row.descriptionAuto ? row.description : undefined,
    placeholder: t('여러 줄로 적고 "- "로 목록을 만듭니다. 비우면 본문 첫 문단을 씁니다.', 'Write several lines. Start a line with "- " for a list. Leave empty to use the first paragraph.'),
    save: (v) => patch({ description: v }, t('요약을 적었습니다', 'Saved the summary')) })
  const titleOfTopic = (id: string) => topics.find((t) => t.id === id)?.title ?? id
  const rest = topics.filter((t) => !row.topics.includes(t.id))
  const moveUp = (i: number) => { const next = [...row.topics]; [next[i - 1], next[i]] = [next[i]!, next[i - 1]!]; void patch({ topics: next }, i === 1 ? t(`주 주제를 "${titleOfTopic(next[0]!)}"${josa(titleOfTopic(next[0]!), '로')} 바꿨습니다`, `Main topic is now "${titleOfTopic(next[0]!)}"`) : t('주제 순서를 바꿨습니다', 'Changed the topic order')) }
  const kindName = row.kind ? NOTE_KIND_LABEL[row.kind] : NO_KIND_LABEL
  // 진행 상태와 다시 열 조건은 프로젝트 노트 고유 (명세 70 「하지 않을 것」)
  const progress = <><StatusDot s={row.status} label />{row.resume && <span className="rs-resume">{t(' · 다시 열 조건: ', ' · Reopen when: ')}{row.resume}</span>}</>
  const kindTip = row.kindAuto ? t('적지 않아 폴더(calc/)에서 정한 성격입니다', 'Not set, so the kind comes from the folder (calc/)') : undefined
  const kindField = editing
    ? <Select id="rs-kind" aria-label={t('성격', 'Kind')} value={row.kind ?? ''} title={kindTip}
      onChange={(e) => { const k = (e.target.value || null) as NoteCategory | null; void patch({ kind: k }, t(`성격: ${k ? NOTE_KIND_LABEL[k] : NO_KIND_LABEL}`, `Kind: ${k ? NOTE_KIND_LABEL[k] : NO_KIND_LABEL}`)) }}>
      <option value="">{NO_KIND_LABEL}</option>
      {[...new Set([...noteKindChoices(projectKind), ...(row.kind ? [row.kind] : [])])].map((k) => <option key={k} value={k}>{NOTE_KIND_LABEL[k]}</option>)}
    </Select>
    : <span title={kindTip}>{kindName}</span>
  const topicsField = (
    <div className="rs-chips" title={t('첫 번째 주제가 주 주제입니다', 'The first topic is the main topic')}>
      {row.topics.map((id, i) => (
        <Tag key={id} label line={!editing} className="rs-topic" data-ui="주제 이름표" data-ui-item={titleOfTopic(id)}>
          <TextButton type="button" title={t('주제 화면으로', 'Go to topic')} onClick={() => go({ page: 'topic', rid, tid: id })}>{titleOfTopic(id)}</TextButton>
          {editing && i > 0 && <button className="x" title={t('위로 — 앞에 두면 주 주제', 'Move up. The first one is the main topic')} aria-label={t(`위로: ${titleOfTopic(id)}`, `Move up: ${titleOfTopic(id)}`)} onClick={() => moveUp(i)}>↑</button>}
          {editing && <button className="x" title={t('제거', 'Remove')} aria-label={t(`제거: ${titleOfTopic(id)}`, `Remove: ${titleOfTopic(id)}`)} onClick={() => void patch({ topics: row.topics.filter((x) => x !== id) }, t(`주제에서 뺐습니다: ${titleOfTopic(id)}`, `Removed from topic: ${titleOfTopic(id)}`))}>×</button>}
        </Tag>
      ))}
      {row.topics.length === 0 && <span className="muted" title={t(`주제에 넣지 않은 노트는 ${LOOSE_NOTES_LABEL}에 모입니다`, `Notes without a topic are gathered in ${LOOSE_NOTES_LABEL}`)}>{t('없음', 'None')}</span>}
      {editing && rest.length > 0 && (
        <Select className="rs-add" value="" aria-label={t('주제 추가', 'Add topic')} onChange={(e) => e.target.value && void patch({ topics: [...row.topics, e.target.value] }, t(`주제에 넣었습니다: ${titleOfTopic(e.target.value)}`, `Added to topic: ${titleOfTopic(e.target.value)}`))}>
          <option value="">{t('＋ 추가…', '＋ Add…')}</option>
          {rest.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </Select>
      )}
    </div>
  )
  const usedList = <MoreList items={links?.bodyConcepts ?? []} empty={t('없음', 'None')}
    render={(c) => <TextButton type="button" onClick={() => go({ page: 'concept', rid, id: c.id })}>{c.title}</TextButton>} />
  const citedByList = <MoreList items={links?.citedBy ?? []} empty={t('없음', 'None')}
    render={(n) => <TextButton type="button" className="rs-note" onClick={() => go(routeOfNote(rid, n))}><StatusDot s={n.status} />{n.title}</TextButton>} />
  const usedHint = t('본문에 [[링크]]로 쓴 개념노트', 'Concept notes linked with [[links]] in the text')
  const citedByHint = t('이 노트로 연결되는 링크를 쓴 노트', 'Notes that link to this note')
  const info = (
    <div className={`note-info${editing ? ' editing' : ''}`} data-ui="노트 정보">
      <BasicInfo
        kind={`${t('노트', 'Note')} · ${row.format === 'tex' ? 'LaTeX' : 'Markdown'}`}
        state={md && tools.doc
          ? <ReviewState review={tools.doc.review} at={row.reviewedAt} locked={tools.doc.locked} busy={tools.busy} onReview={(c) => void tools.setReview(c)} onLock={(on) => void tools.setLocked(on)} before={progress} again={!!lean} below={lean && <LeanList rid={rid} changed={lean} />} />
          : progress}
        summary={sum.field}
        wide={[...(editing && md ? ['state' as const] : []), ...(sum.open ? ['summary' as const] : [])]}
        file={<code title={row.file}>{row.file.split('/').filter(Boolean).pop() ?? row.file}</code>}
        writers={writersText(last)}
        changed={md ? changedLink(last) : lastChangeText(last)}
        act={md ? <InfoEditButton /> : undefined}
      />
      {/* 노트만의 한 줄 값 (접지 않음, 8d). 연필을 켜면 비어 있어도 고르기가 보인다 (8f ②) */}
      <InfoFacts label={t('노트', 'Note')} ui="노트 절" wide={editing ? ['성격', '주제'] : []} rows={[
        ['성격', t('성격', 'Kind'), (editing || row.kind) && kindField],
        ['주제', t('주제', 'Topics'), (editing || row.topics.length > 0) && topicsField],
        ['나온 작업', t('나온 작업', 'From task'), row.task && <TaskOfNote rid={rid} id={row.task} />],
      ]} />
      {/* Markdown 노트의 링크는 「링크」 칸으로. .tex 노트는 칸을 나누지 않는다 */}
      {!md && !!links?.bodyConcepts.length && <InfoSection label={t('본문에 쓴 개념노트', 'Concept notes used')} count={links.bodyConcepts.length} hint={usedHint} ui="쓰는 개념노트">{usedList}</InfoSection>}
      {!md && !!links?.citedBy.length && <InfoSection label={t('이 노트를 인용한 노트', 'Cited by')} count={links.citedBy.length} hint={citedByHint} ui="이 노트를 인용한 노트">{citedByList}</InfoSection>}
      {!md && chats.length > 0 && <InfoSection label={RELATED_CHATS.label} count={chats.length} hint={RELATED_CHATS.hint} ui={RELATED_CHATS.ui}><RelatedChats rid={rid} chats={chats} /></InfoSection>}
      {proves.length > 0 && <InfoSection label={t('증명하는 진술', 'Statements proved')} count={proves.length} hint={t('이 노트를 증명으로 단 진술', 'Statements that list this note as a proof')} ui="증명하는 진술">
        <MoreList items={proves} empty={t('없음', 'None')}
          render={(s) => <TextButton type="button" onClick={() => go({ page: 'statement', rid, sid: s.id })}>{shortLabel(s)}</TextButton>} />
      </InfoSection>}
      {/* 확장이 낸 절은 본체 절 아래에 (자리 info-section, .agents/design/design-system.md 6절 「확장의 자리」) */}
      <PluginInfoSections at={{ scope: 'project', rid, file: row.file }} frame={(f) => <InfoSection label={f.title} ui="확장 정보 절" item={f.key} act={f.more}>{f.body}</InfoSection>} />
    </div>
  )
  if (!md) return info
  // 링크 칸은 세 노트가 같은 부품 (LinkPane.tsx)
  const toConcept = (id: string) => go({ page: 'concept', rid, id })
  const linked = {
    out: [...(links?.bodyConcepts ?? []).map((c) => conceptLink(c, () => toConcept(c.id))), ...(links?.notes ?? []).map((n) => projectNoteLink(rid, n)), ...(links?.tasks ?? []).map((x) => taskLink(rid, x))],
    back: (links?.citedBy ?? []).map((n) => projectNoteLink(rid, n)),
    missing: (links?.missing ?? []).map((n): NoteLink => ({ key: n, title: n, kind: 'concept', missing: true, onClick: () => toConcept(n) })),
    chats,
  }
  return <InfoViews links={linkPaneCount(linked)} info={info} linksBody={<LinkPane rid={rid} {...linked} />} />
}

/** 지금 연 것이 노트가 아닐 때 */
