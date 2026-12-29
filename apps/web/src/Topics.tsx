import { useEffect, useState, type ReactNode } from 'react'
import { ConflictError, notesApi, type NoteRow, type ManuscriptInfo, type ManuscriptPart, type ResearchApi, type Topic, type TrashedNote } from './api'
import type { BlockStatus } from '@rw/core'
import { statusLabel } from './format'
import { descriptionLines, MathText } from './parts/cardParts'
import { useConceptMacros } from './conceptMacros'
import { NewCard, NoteCardView } from './NoteCardView'
import { AddNotesDialog } from './AddNotesDialog'
import { MoveTopicDialog } from './MoveTopic'
import { LOOSE_NOTES_LABEL, LOOSE_TOPIC_ID } from './noteKinds'
import { routeOfNote } from './RightSidebar'
import { store } from './store'
import { TopicEditDialog } from './TopicEditDialog'
import { isClosed, notesOfTopic, SORTS, sortNotes, STATUS_ORDER, type NoteSort } from './topicNotes'
import { openPart } from './Manuscript'
import { partNumber } from './partNumber'
import { NOTE_KIND_LABEL } from './NewNote'
import { Card, CardActions } from './parts/Card'
import { Clamp } from './parts/Clamp'
import { Icon } from './icons'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { go } from './router'
import { askConfirm, askText } from './askText'
import { ExportLink } from './NoteExport'
import { StatusDot } from './parts/StatusDot'
import { eulReul, locale, plural, t as tr } from './i18n'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNoteTrash, useTopicsOverview } from './projectQueries'
import { qk } from './queries'
import { StarIcon } from './marks'
import { Segmented } from './parts/Segmented'
import { cx } from './parts/cx'
import { IconButton, TextButton } from './parts/Button'
import { TRASH_DAYS } from './noteTrash'

/**
 * 주제 (10/5 "주제와 노트"): 노트를 묶기만 하는 한 단계. research.yaml의 topics:에 적는다 (서버 topics.ts).
 * 여기에는 주제 화면(TopicPage), 원고 카드(원고 화면), 새 노트 만들기, 지운 노트가 있다. 카드 모양은 TopicCardView · NoteCardView.
 * 예전 기록의 원고 장(parts)은 주제 화면 아래 "원고의 장 n개"로 그대로 열어 본다.
 */

/** 원고의 장 하나와 그 원고 */
export interface PartRef { ms: ManuscriptInfo; p: ManuscriptPart; num: string }

const allParts = (manuscripts: ManuscriptInfo[]): PartRef[] =>
  manuscripts.flatMap((ms) => ms.parts.map((p, i) => ({ ms, p, num: partNumber(ms.parts, i) })))

/** 카드의 장 (원고 순서) */
export const topicParts = (t: Topic, manuscripts: ManuscriptInfo[]) => allParts(manuscripts).filter((r) => t.parts.includes(r.p.id))
/** ★ 먼저, 그다음 적은 순 */
export const byStar = (list: Topic[]) => [...list.filter((t) => t.star), ...list.filter((t) => !t.star)]

/** 원고(논문) 하나 = 카드 하나 (10/4 16:10 반려 "아직 수정 필요": 장 목록을 늘어놓지 않는다. 장은 원고를 열면 목차에) */
export function PaperCards({ rid, manuscripts, onCopy, onRemove, onAdd }: { rid: string; manuscripts: ManuscriptInfo[]; onCopy?(key: string): void; onRemove?(ms: ManuscriptInfo): void; onAdd?(): void }) {
  return <div className="note-cards" data-ui="메인 노트 장 목록">
    {onAdd && <NewCard shape="note" label={tr('원고 추가', 'Add manuscript')} ui="메인 노트 더하기 버튼" onClick={onAdd} />}
    {manuscripts.map((ms) => <ManuscriptCard key={ms.key} rid={rid} ms={ms} onCopy={onCopy} onRemove={onRemove} />)}
  </div>
}

function ManuscriptCard({ rid, ms, onCopy, onRemove }: { rid: string; ms: ManuscriptInfo; onCopy?(key: string): void; onRemove?(ms: ManuscriptInfo): void }) {
  const [ex, setEx] = useState(false)
  const body = ms.parts.filter((p) => !p.appendix).length
  const appx = ms.parts.length - body
  const open = () => go({ page: 'part', rid, file: ms.main })
  // ⋯ 안: 복사해 노트 만들기 · 내보내기 · 목록에서 제거 (12/1 카드 통일: 가리킬 때만 보이던 오른쪽 위 아이콘을 끝 자리 ⋯로)
  const items: MoreItem[] = [
    ...(onCopy ? [{ label: tr('복사해 노트 만들기', 'Copy into a note'), ui: '복사해 연구노트 만들기', onClick: () => onCopy(ms.key) }] : []),
    { label: tr('내보내기', 'Export'), ui: '노트 내보내기', onClick: () => setEx(true) },
    // 10/4 18:05: 원고 파일은 지우지 않고 목록(research.yaml)에서만 뺀다
    ...(onRemove ? [{ label: tr('목록에서 제거', 'Remove from the list'), ui: '원고 빼기', divider: true, onClick: () => onRemove(ms) }] : []),
  ]
  // 카드 틀 (12/1 「카드 통일」 가 여는 카드): 상단줄 이름 … ⋯ · 본문줄 주 파일 · 하단줄 종류 · 장 · 부록. 카드 전체가 열기
  return (
    <Card link className="ms-card" role="link" tabIndex={0} data-ui="원고 카드" data-ui-item={ms.name} onClick={open}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open() } }}
      top={<>
        <span className="kcard-title" title={ms.name}>{ms.name}</span>
        <CardActions onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <MoreMenu small items={items} />
          {ex && <ExportLink rid={rid} ms={ms} control={{ open: ex, setOpen: setEx }} />}
        </CardActions>
      </>}
      bottom={<>
        <span>{NOTE_KIND_LABEL[ms.kind]}</span>
        <span>{tr('장', 'Chapters')} {body}</span>
        {appx > 0 && <span>{tr('부록', 'Appendices')} {appx}</span>}
      </>}>
      <span className="ms-card-file" title={ms.main}>{ms.main}</span>
    </Card>
  )
}

const partRow = (rid: string, r: PartRef, showMs: boolean) => (
  <div key={r.p.id} className="chapter-wrap">
    <button className="chapter" data-ui="장" data-ui-item={r.p.title} title={r.p.line ? `${r.p.file}:${r.p.line}` : r.p.file} onClick={() => openPart(rid, r.ms, r.p)}>
      <span className="num">{r.num}</span>
      <span className="t">{r.p.title}{showMs && <span className="muted"> · {r.ms.name}</span>}</span>
    </button>
  </div>
)

/**
 * 주제 화면 (10/5 시안 "주제 화면" · "노트 카드" · "카드 세부"): 머리에 주제 이름 + ★, 오른쪽에 연필 · 휴지통, 아래 설명,
 * 아래 노트 카드 격자(정렬: 최근 작업 · 상태 · 이름)와 점선 "＋ 노트 만들기". 해결 · 폐기 노트는 아래 접는 칸(정렬 "상태"면 함께).
 * tid가 LOOSE_TOPIC_ID면 "노트들"(주제 없는 노트)을 같은 모양으로 보인다. 예전 기록의 원고 장(parts)은 "원고의 장 n개"로 열어 본다.
 */
export function TopicPage({ rid, rapi, tid, notes, manuscripts, project, pc, version, onChanged, onSaved }: {
  rid: string; rapi: ResearchApi; tid: string; notes: NoteRow[]; manuscripts: ManuscriptInfo[]
  /** 프로젝트 이름과 색 (주제 고치기 창 머리 · 카드 미리보기 기본 바탕) */
  project: string; pc: string
  version: number
  onChanged(): void; onSaved(message: string): void
}) {
  // 설명의 $…$는 카드와 같게 수식으로 (10/27 피드백 18:26)
  const macros = useConceptMacros()
  const api = notesApi(rid)
  const client = useQueryClient()
  const overview = useTopicsOverview(rid)
  const data = overview.data ?? null
  const failed = overview.isError
  // 노트 목록은 App이 받아 내려 준다. 같은 캐시 키로 읽지 못한 것만 알아낸다: 받지 못했는데 「노트 0」이라 하면 노트가 없어진 것처럼 읽힌다 (11/21)
  const notesError = useQuery({ queryKey: qk.notes(rid), queryFn: () => api.list() }).error
  const [sort, setSortState] = useState<NoteSort>(() => store.get<NoteSort>('rw-topic-sort', 'recent'))
  const setSort = (s: NoteSort) => { setSortState(s); store.set('rw-topic-sort', s) }
  const [foldOpen, setFoldOpen] = useState(true)
  const [partsOpen, setPartsOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState(false)

  const loose = tid === LOOSE_TOPIC_ID
  const topics = data?.topics ?? []
  const t = topics.find((x) => x.id === tid)
  const body = (inner: ReactNode) => (
    <div className="ws-doc" data-ui="소문제 카드 화면">
      <section className="pane" data-ui="본문"><div className="scroll"><div className="page-body topic-screen">{inner}</div></div></section>
    </div>
  )
  if (!data) return body(<p className="muted">{failed ? tr('주제를 읽지 못했습니다.', 'Could not read the topics.') : tr('불러오는 중…', 'Loading…')}</p>)
  if (!loose && !t) return body(<p className="muted">{tr('주제를 찾지 못했습니다. 왼쪽 사이드바에서 다시 고르세요.', 'Topic not found. Pick one again in the left sidebar.')}</p>)

  const done = () => { void client.invalidateQueries({ queryKey: qk.topicsOverview(rid) }); onChanged() }
  const fail = (e: unknown) => onSaved(e instanceof ConflictError ? tr('다른 곳에서 파일이 바뀌어 고치지 않았습니다. 다시 해 보세요.', 'The file changed elsewhere, so nothing was changed. Try again.') : (e as Error).message)
  const titleOf = (id: string) => topics.find((x) => x.id === id)?.title
  const mine = notesOfTopic(tid, notes, topics.map((x) => x.id))
  /** 주제를 옮기면 함께 가는 노트: 이 주제가 주 주제(있는 주제 가운데 첫째)인 것 */
  const own = mine.filter((n) => n.topics.find((id) => titleOf(id) !== undefined) === tid)
  const all = sortNotes(mine, sort)
  const grid = sort === 'status' ? all : all.filter((n) => !isClosed(n.status))
  const closed = sort === 'status' ? [] : all.filter((n) => isClosed(n.status))
  const count = (s: BlockStatus) => mine.filter((n) => n.status === s).length
  // 접힌 묶음 머리처럼 무엇이 들었는지 읽혀야 하는 곳은 상태 이름도 함께 (문서 4절: 자리가 있으면 이름과 함께)
  const statusCounts = (states: BlockStatus[], labeled = false) => <span className="kc-counts">
    {states.filter((s) => count(s) > 0).map((s) => (
      <span key={s} className="kc-count" title={`${statusLabel(s)} ${count(s)}`}><StatusDot s={s} label={labeled} />{count(s)}</span>
    ))}
  </span>

  const starTopic = () => t && data && api.patchTopic(t.id, { star: !t.star }, data.hash)
    .then(() => { done(); onSaved(t.star ? tr(`"${t.title}"${eulReul(t.title)} 즐겨찾기에서 뺐습니다`, `Removed "${t.title}" from favorites`) : tr(`"${t.title}"${eulReul(t.title)} 즐겨찾기에 넣었습니다`, `Added "${t.title}" to favorites`)) }).catch(fail)
  const starNote = (n: NoteRow) => api.setHead(n.file, { star: !n.star }, n.hash)
    .then(() => { onChanged(); onSaved(n.star ? tr(`"${n.title}"${eulReul(n.title)} 즐겨찾기에서 뺐습니다`, `Removed "${n.title}" from favorites`) : tr(`"${n.title}"${eulReul(n.title)} 즐겨찾기에 넣었습니다`, `Added "${n.title}" to favorites`)) }).catch(fail)
  const removeTopic = async () => {
    if (!t) return
    if (!await askConfirm({ title: tr(`주제 "${t.title}"${eulReul(t.title)} 지울까요?`, `Delete topic "${t.title}"?`), hint: tr(`노트 ${mine.length}개는 그대로 남고, 다른 주제가 없는 노트는 "${LOOSE_NOTES_LABEL}"로 갑니다. 원고의 장과 파일은 그대로입니다.`, `The ${plural(mine.length, 'note')} stay. Notes with no other topic go to "${LOOSE_NOTES_LABEL}". Manuscript chapters and files stay.`), ok: tr('삭제', 'Delete') })) return
    api.deleteTopic(t.id, data?.hash).then(() => { onChanged(); onSaved(tr(`주제 "${t.title}"${eulReul(t.title)} 지웠습니다`, `Deleted topic "${t.title}"`)); go({ page: 'overview', rid }) }).catch(fail)
  }
  const createNote = () => void createNoteAsk(rapi, rid, loose ? null : { id: tid, title: t!.title }, onChanged, onSaved, fail)
  const card = (n: NoteRow) => <NoteCardView key={n.file} rid={rid} row={n} topicTitle={titleOf} onOpen={() => go(routeOfNote(rid, n))} onStar={() => void starNote(n)} />
  const parts = t ? topicParts(t, manuscripts) : []
  const desc = loose ? [] : descriptionLines(t!.description)

  return body(<>
    {/* 노트들은 주제가 아니라 묶음이라 이름이 상단바 · 탭과 같다: 큰 제목 없이 수 · 정렬 줄부터 (2026-11-29 사용자 결정). 주제는 자기 이름이 문서 제목이라 둔다 */}
    {loose && <h1 className="sr-only">{LOOSE_NOTES_LABEL}</h1>}
    {t && <header className="ts-head" data-ui="주제 머리">
      <div className="ts-title">
        <h1 className="h-title">{t.title}</h1>
        <IconButton muted className={cx('ts-star', t.star && 'starred')} data-ui="중요 표시" aria-pressed={t.star} title={t.star ? tr('즐겨찾기 제거', 'Remove from favorites') : tr('즐겨찾기 (주제 목록 앞에 둡니다)', 'Favorite (puts it first in the topic list)')} aria-label={t.star ? tr('즐겨찾기 제거', 'Remove from favorites') : tr('즐겨찾기', 'Favorite')} onClick={() => void starTopic()}><StarIcon on={t.star} /></IconButton>
        <span className="ts-actions" data-ui="주제 머리 행동">
          <IconButton data-ui="주제 고치기" title={tr('수정 — 이름 · 설명 · 카드 미리보기', 'Edit name, description, card preview')} aria-label={tr('주제 수정', 'Edit topic')} onClick={() => setEditing(true)}>{Icon.pencil}</IconButton>
          <IconButton data-ui="주제 옮기기" title={tr('주제 옮기기 — 노트와 함께 다른 프로젝트로', 'Move topic with its notes to another project')} aria-label={tr('주제 옮기기', 'Move topic')} onClick={() => setMoving(true)}>{Icon.goto}</IconButton>
          <IconButton data-ui="카드 지우기" title={tr('주제 삭제 — 노트와 파일은 그대로', 'Delete topic. Notes and files stay')} aria-label={tr('주제 삭제', 'Delete topic')} onClick={() => void removeTopic()}>{Icon.trash}</IconButton>
        </span>
      </div>
      {desc.length > 0 ? (
        // 여섯 줄을 넘으면 접는다: 긴 설명이 노트 카드를 밀어내지 않게 (12/25 피드백 19:01). 주제를 옮기면 다시 접힌다(key)
        <div className="ts-desc" data-ui="주제 설명"><Clamp key={t.id} lines={6} ui="설명 더 보기">
          {desc.filter((l) => !l.bullet).map((l, i) => <p key={`p${i}`}><MathText text={l.text} macros={macros} /></p>)}
          {desc.some((l) => l.bullet) && <ul>{desc.filter((l) => l.bullet).map((l, i) => <li key={i}><MathText text={l.text} macros={macros} /></li>)}</ul>}
        </Clamp></div>
      ) : <p className="ts-desc muted">{tr('설명이 없습니다. 연필을 눌러 적습니다.', 'No description. Click the pencil to write one.')}</p>}
    </header>}

    <div className="ts-bar">
      <span className="ts-sum" title={loose ? tr('주제가 없는 노트 · 오른쪽 사이드바에서 주제를 고릅니다', 'Notes without a topic · Pick a topic in the right sidebar') : undefined}>{notesError && !notes.length ? <span className="error-text">{tr(`노트 목록을 읽지 못했습니다: ${notesError.message}`, `Could not read the notes: ${notesError.message}`)}</span> : <span>{tr('노트', 'Notes')} {mine.length}</span>}{statusCounts(STATUS_ORDER)}</span>
      <span className="sp" />
      <div className="ts-sort">
        <span className="ts-sort-l">{tr('정렬', 'Sort')}</span>
        <Segmented small role="radiogroup" aria-label={tr('노트 정렬', 'Sort notes')} data-ui="노트 정렬">
          {SORTS.map((s) => <button key={s.id} role="radio" aria-checked={sort === s.id} className={sort === s.id ? 'on' : ''} onClick={() => setSort(s.id)}>{s.label}</button>)}
        </Segmented>
      </div>
    </div>

    <div className="kc-grid" data-ui="노트 카드 목록">
      {loose
        ? <NewCard shape="note" label={tr('노트 만들기', 'New note')} ui="새 노트" onClick={createNote} />
        : (
          // 새 노트 · 노트 지정하기 두 갈래 (10/12 14:38, 이름은 10/13). data-ui는 처음 이름 "있는 노트 넣기" 그대로
          <div className="kc-new-split add-card note">
            <button type="button" className="kc-new-half" data-ui="새 노트" onClick={createNote}><span className="kc-new-plus" aria-hidden>＋</span><span>{tr('노트 만들기', 'New note')}</span></button>
            <button type="button" className="kc-new-half" data-ui="있는 노트 넣기" onClick={() => setAdding(true)}><span>{tr('노트 지정하기', 'Assign notes')}</span></button>
          </div>
        )}
      {grid.map(card)}
    </div>

    {closed.length > 0 && (
      <section className="ts-fold" data-ui="해결·폐기 노트">
        <button className="ts-fold-h" aria-expanded={foldOpen} onClick={() => setFoldOpen((v) => !v)}>
          <span className={`ts-chev${foldOpen ? ' open' : ''}`} aria-hidden>›</span>{statusCounts(['solved', 'stopped'], true)}
        </button>
        {foldOpen && <div className="kc-grid">{closed.map(card)}</div>}
      </section>
    )}

    {parts.length > 0 && (
      <section className="ts-parts" data-ui="카드의 장">
        <TextButton aria-expanded={partsOpen} onClick={() => setPartsOpen((v) => !v)}>{tr(`원고의 장 ${parts.length}개`, `Manuscript chapters: ${parts.length}`)}{partsOpen ? tr(' 접기', ' (collapse)') : ''}</TextButton>
        {partsOpen && <div className="chapters">{parts.map((r) => partRow(rid, r, manuscripts.length > 1))}</div>}
      </section>
    )}

    {adding && t && <AddNotesDialog rid={rid} topic={{ id: t.id, title: t.title }} notes={notes} topicIds={topics.map((x) => x.id)} titleOf={titleOf}
      onClose={() => setAdding(false)} onDone={(m) => { setAdding(false); onChanged(); onSaved(m) }} />}
    {moving && t && <MoveTopicDialog rid={rid} topic={{ id: t.id, title: t.title }} notes={own.length} files={own.map((n) => n.file)} onClose={() => setMoving(false)}
      onChanged={() => { void client.invalidateQueries(); onChanged() }} />}
    {editing && t && <TopicEditDialog rid={rid} topic={t} hash={data.hash} pc={pc} project={project} onClose={() => setEditing(false)}
      onSaved={(m) => { setEditing(false); done(); onSaved(m) }} />}
  </>)
}

/**
 * 새 노트 (점선 "＋ 노트 만들기"): 이름만 받아 빈 Markdown 연구노트를 만들고 연다.
 * topic이 있으면 그 주제에 넣고, null이면 주제 없이 "노트들"로 (첫 화면 노트 섹션, 10/5 "여기서 만든 노트는 노트들로").
 */
export async function createNoteAsk(rapi: ResearchApi, rid: string, topic: { id: string; title: string } | null,
  onChanged: () => void, onSaved: (m: string) => void, fail: (e: unknown) => void) {
  // 같은 이름의 노트가 있으면 적는 동안 알린다 (막지는 않는다: 폴더 이름은 따로 붙는다)
  const taken = new Set((await notesApi(rid).list().catch(() => [])).map((x) => x.title.trim()))
  const note = (v: string) => (taken.has(v.trim()) ? tr('같은 이름의 노트가 이미 있습니다. 만들면 이름이 같은 노트가 둘이 됩니다.', 'A note with this name already exists. Creating it makes two notes with the same name.') : undefined)
  const name = (await askText({ note, title: tr('새 노트', 'New note'), label: tr('이름', 'Name'), placeholder: tr('예: 근사적으로 붙이기', 'e.g. Asymptotic matching'), hint: topic ? tr(`주제 "${topic.title}"에 만듭니다. 빈 Markdown 노트로 시작합니다.`, `Creates it in topic "${topic.title}". Starts as an empty Markdown note.`) : tr(`주제 없이 "${LOOSE_NOTES_LABEL}"에 만듭니다. 주제는 노트의 오른쪽 사이드바에서 고릅니다.`, `Creates it in "${LOOSE_NOTES_LABEL}" without a topic. Pick a topic in the note's right sidebar.`), ok: tr('만들기', 'Create') }))?.trim()
  if (!name) return
  try {
    const r = await rapi.createNote('note', name)
    // 주제 폴더를 쓰는 프로젝트에서는 주제를 넣으면 노트 폴더가 그 주제 폴더로 옮겨 간다 (10/13)
    let file = r.path
    if (topic) {
      const api = notesApi(rid)
      const row = (await api.list()).find((x) => x.file === r.path)
      if (row) file = (await api.setHead(row.file, { topics: [topic.id] }, row.hash)).file
    }
    onChanged()
    onSaved(tr(`노트 "${r.name}"${eulReul(r.name)} 만들었습니다 (${file})`, `Created note "${r.name}" (${file})`))
    go({ page: 'part', rid, file })
  } catch (e) { fail(e) }
}

const NO_TRASH: TrashedNote[] = []

/** 지운 노트 (10/4 17:04): 15일 동안 남겨 두고, 그 안에는 되살린다. 그 뒤에는 서버가 정말 지운다 */
export function NoteTrash({ rapi, onChanged, onSaved, onOpen }: { rapi: ResearchApi; onChanged(): void; onSaved(m: string): void; /** 펴고 접을 때 (프로젝트 첫 화면 노트 위젯이 칸 안에서 내리게, 12/7) */ onOpen?(open: boolean): void }) {
  const client = useQueryClient()
  const list = useNoteTrash(rapi.rid).data ?? NO_TRASH
  const setList = (next: (l: TrashedNote[]) => TrashedNote[]) => client.setQueryData(qk.noteTrash(rapi.rid), next(list))
  const [open, setOpenState] = useState(false)
  const setOpen = (v: boolean) => { setOpenState(v); onOpen?.(v) }
  // 모두 되살려 목록이 비면 접은 것으로 알린다
  const empty = !list.length
  useEffect(() => { if (empty && open) setOpen(false) }, [empty]) // eslint-disable-line react-hooks/exhaustive-deps
  if (empty) return null
  const day = (iso: string) => { const d = new Date(iso); return tr(`${d.getMonth() + 1}월 ${d.getDate()}일`, d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' })) }
  const restore = (t: TrashedNote) => rapi.restoreNote(t.id)
    .then(() => { setList((l) => l.filter((x) => x.id !== t.id)); onChanged(); onSaved(tr(`"${t.name}"${eulReul(t.name)} 되살렸습니다`, `Restored "${t.name}"`)) })
    .catch((e: Error) => onSaved(e.message))
  return (
    <section className="ts-fold note-trash" data-ui="지운 노트">
      <button className="ts-fold-h" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className={`ts-chev${open ? ' open' : ''}`} aria-hidden>›</span>{tr('지운 노트', 'Deleted notes')} {list.length}<span className="muted"> · {tr(`${TRASH_DAYS}일 보관`, `kept ${TRASH_DAYS} days`)}</span>
      </button>
      {open && <ul>{list.map((t) => (
        <li key={t.id}><span>{t.name}</span><span className="muted">{tr(`${day(t.until)}까지 보관`, `Kept until ${day(t.until)}`)}</span>
          <TextButton data-ui="노트 되살리기" onClick={() => restore(t)}>{tr('복원', 'Restore')}</TextButton></li>
      ))}</ul>}
    </section>
  )
}
