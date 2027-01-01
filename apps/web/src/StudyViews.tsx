import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LIBRARY_RID, STUDY_ABOUT, STUDY_REF_USES, studyNote, studyOutput } from '@rw/core'
import type { SaveStudyBookBody, StudyCheckBody } from '@rw/core/contract/study'
import { openChatInSidebar } from './agentPanelOpen'
import { conceptsApi, papersApi, studyApi, STUDY_STATES, type StudyBook, type StudyConcept, type StudyRead, type StudyRef, type StudyState, type StudyTodo } from './api'
import { fillDraft } from './ChatComposer'
import { useFileDrop } from './chatDrop'
import { pushRecent } from './conceptRecent'
import { useConceptRender } from './conceptRender'
import { docPreviewHtml } from './docPreviewHtml'
import { Icon } from './icons'
import { shown, t } from './i18n'
import { forgetKept, useHeld } from './keptEdit'
import { MemoText } from './memo'
import { mergeFields } from './mergeEdit'
import { aboutText } from './studyDraft'
import { useStudyMerge } from './useStudyMerge'
import { TitleText } from './parts/cardParts'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { cx } from './parts/cx'
import { LinkChip } from './parts/LinkChip'
import { ListArea } from './parts/ListArea'
import { MoreMenu } from './parts/MoreMenu'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { openDoc } from './MoveNote'
import { reviewLabel } from './noteInfoParts'
import { qk } from './queries'
import { go, type StudyView } from './router'
import { RefDialog } from './StudyDialogs'
import { OutputPick, outputsOf, OutputCards } from './StudyOutputs'
import { ReadDialog } from './StudyReadAdd'
import { ChapterProblems, type ProblemActs } from './StudyProblems'
import { AddLine, ChapterPick, LinePreview, Sec } from './StudyParts'
import { ABOUT, chapterName, chapterTag, conceptId, groupsOf, itemsOf, joinItems, nowIndex, readBody, readName, splitItems, withOwn, type ChapterBody, type Group, type Item } from './studyModel'
import { studyChanged, useStudyKeeps } from './studyData'
import { noteRoute } from './studyNote'

/** 주제 화면의 오른쪽 (명세 181): 장 하나 · 주제 설명 · 참고 자료 · 읽을 것과 할 일 */

export interface TopicActs {
  busy: boolean
  onSaved(msg: string): void
  save(patch: Omit<SaveStudyBookBody, 'baseHash'>): Promise<boolean>
  check(body: StudyCheckBody): Promise<boolean>
  state(chapter: number, state: StudyState): Promise<boolean>
  /** 장 하나의 칸을 고친다 */
  chapter(at: number, patch: (c: ChapterBody) => Partial<ChapterBody>): Promise<boolean>
  /** 파일을 이 주제에 저장하고 그 장에 넣는다 */
  upload(at: number, files: File[]): Promise<boolean>
  open(chapter: number): void
  openView(v: StudyView): void
  /** 에이전트와 조율하기를 시작하거나 이어서 한다 */
  tune(): void
}
interface ViewProps { book: StudyBook; acts: TopicActs; /** 폰은 상단바가 이름이라 비운다 */ name: string }

const refUse = (use: string | undefined) => (use ? shown(use) : '')
/** 지식의 새 대화에 부탁할 글을 적어 연다. 보내는 것은 사용자다. 그 대화에는 주제 설명이 함께 붙는다 (StudyTopic.tsx의 note) */
export const askAgent = (text: string) => { fillDraft(`new:${LIBRARY_RID}`, text); openChatInSidebar(LIBRARY_RID, null) }

function ViewHead({ name, say, children }: { name: string; say?: string; children?: ReactNode }) {
  return <div className="st-view-h"><div>{name && <h2>{name}</h2>}{say && <p>{say}</p>}</div>{children && <span>{children}</span>}</div>
}

// ---------- 읽을 것 · 할 일 ----------

function ReadLink({ r }: { r: StudyRead }) {
  if (r.key && !r.missing) return <TextButton title={r.title ?? r.label} onClick={() => go({ page: 'shelf', open: r.key! })}>{r.label}</TextButton>
  const note = studyNote(r.url)
  if (note) return <LinkChip kind={note.kind === 'concept' ? 'concept' : 'manuscript'} missing={r.missing} title={r.missing ? t('노트를 찾지 못했습니다. 삭제했거나 이 컴퓨터에 없는 프로젝트의 것입니다.', 'Note not found. It was deleted, or its project is not on this computer.') : r.label}
    onClick={r.missing ? undefined : () => openDoc(note.kind === 'concept' ? LIBRARY_RID : note.rid, note.kind === 'concept' ? note.id : note.file)}><LinePreview text={r.label} /></LinkChip>
  if (studyOutput(r.url)) return <TextButton href={r.url} title={t('작업물 열기', 'Open the output')}><LinePreview text={r.label} /></TextButton>
  if (r.url) return <TextButton href={r.url} target="_blank" rel="noreferrer" title={t('브라우저에서 열기', 'Open in the browser')}>{r.label} <span className="ico" aria-hidden>{Icon.external}</span></TextButton>
  return <span className={r.missing ? 'st-none' : undefined} title={r.missing ? t('references.bib에 없는 키', 'Key not in references.bib') : r.label}>{r.label}</span>
}
const isRead = (x: StudyRead | StudyTodo): x is StudyRead => 'label' in x

export function ItemRow({ item: { x, chapter, index }, list, acts, short, where, onRemove }: { item: Item<StudyRead | StudyTodo>; list: 'read' | 'do'; acts: TopicActs; /** 위의 좁은 칸: 쪽 · 절을 둘째 줄에 */ short?: boolean; where?: ReactNode; onRemove?(): void }) {
  const read = isRead(x), label = read ? x.label : x.text
  return (
    <div className={cx('st-item-row', x.done && 'on', short && 'short')} data-ui={read ? '공부 읽을 것 줄' : '공부 할 일 줄'} data-ui-item={label}>
      <div className={cx('st-check', x.done && 'on')}>
        <input type="checkbox" checked={x.done} disabled={acts.busy} aria-label={label} onChange={(e) => void acts.check({ chapter, list, index, item: read ? readName(x) : x.text, done: e.target.checked })} />
        {read ? <span className="st-read"><ReadLink r={x} />{x.at && <span className="st-at">{x.at}</span>}</span> : short ? <span title={x.text}><LinePreview text={x.text} /></span> : <div><MemoText text={x.text} /></div>}
      </div>
      {where && <em>{where}</em>}
      {onRemove && <MoreMenu ui="항목 메뉴" items={[{ label: t('제거', 'Remove'), onClick: onRemove }]} />}
    </div>
  )
}

const nowPick = (b: StudyBook) => { const at = nowIndex(b.chapters); return at < 0 ? '' : String(at) }

const addRead = (book: StudyBook, acts: TopicActs, at: string, r: { key?: string; text?: string; url?: string; at?: string }) =>
  at === '' ? acts.save({ read: [...book.read.map(readBody), r] }) : acts.chapter(Number(at), (c) => ({ read: [...c.read, { ...r, done: false }] }))

/** 참고 자료 하나를 읽을 것에 더하기: 쪽 · 절과 장을 적는다. 자료나 노트를 고르는 창은 StudyReadAdd.tsx */
function ReadAdd({ book, acts, fixed: ref, onClose }: { book: StudyBook; acts: TopicActs; fixed: StudyRef; onClose(): void }) {
  const [part, setPart] = useState(''), [chapter, setChapter] = useState(() => nowPick(book))
  const add = async () => {
    if (await addRead(book, acts, chapter, { ...(ref.key ? { key: ref.key } : { text: ref.text ?? ref.label }), ...(ref.url && { url: ref.url }), ...(part.trim() && { at: part.trim() }) })) onClose()
  }
  return (
    <div className="st-add" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.target instanceof HTMLInputElement) void add() }}>
      <input autoFocus aria-label={t('쪽 · 절', 'Pages or sections')} placeholder={t('쪽 · 절 (선택)', 'Pages or sections (optional)')} value={part} onChange={(e) => setPart(e.target.value)} />
      <ChapterPick book={book} value={chapter} onChange={setChapter} />
      <Button sm disabled={acts.busy} onClick={() => void add()}>{t('추가', 'Add')}</Button>
    </div>
  )
}

export function PlanView({ book, acts, name }: ViewProps) {
  const groups = groupsOf(book.chapters), [chapter, setChapter] = useState(''), [adding, setAdding] = useState(false)
  const count = (l: Item<StudyRead | StudyTodo>[]) => (l.length ? `${l.filter((x) => x.x.done).length}/${l.length}` : '')
  const reads = itemsOf(book, 'read'), todos = itemsOf(book, 'do')
  const drop = (list: 'read' | 'do', i: Item<unknown>) => {
    const without = <T,>(xs: T[]) => xs.filter((_, k) => k !== i.index)
    if (i.chapter !== null) return void acts.chapter(i.chapter, (c) => (list === 'read' ? { read: without(c.read) } : { do: without(c.do) }))
    void acts.save(list === 'read' ? { read: without(book.read.map(readBody)) } : { do: without(book.do) })
  }
  const rows = (list: 'read' | 'do', l: Item<StudyRead | StudyTodo>[]) => l.map((x) => <ItemRow key={`${x.chapter}/${x.index}`} item={x} list={list} acts={acts} onRemove={() => drop(list, x)}
    where={x.chapter !== null && <TextButton title={book.chapters[x.chapter]!.title} onClick={() => acts.open(x.chapter!)}>{chapterTag(groups, x.chapter)}</TextButton>} />)
  return (
    <div className="st-detail">
      {name && <ViewHead name={name} />}
      <Sec ui="주제 읽을 것" name={t('읽을 것', 'Reading')} n={count(reads)} add={t('읽을 것 추가', 'Add reading')} onAdd={() => setAdding(true)}>
        {reads.length ? <div>{rows('read', reads)}</div> : <p className="st-none">{t('참고 자료나 노트에서 읽을 것을 고르면 여기에 놓입니다.', 'Pick a reference or a note to read and it shows here.')}</p>}</Sec>
      <Sec ui="주제 할 일" name={t('할 일', 'To do')} n={count(todos)} add={t('할 일 추가', 'Add to-do')} adding={(close) => <AddLine rich label={t('할 일', 'To do')} placeholder={t('연습 · 코드', 'Exercise or code')} onClose={close}
        onAdd={(text) => (chapter === '' ? acts.save({ do: [...book.do, { text }] }) : acts.chapter(Number(chapter), (c) => ({ do: [...c.do, { text, done: false }] })))}><ChapterPick book={book} value={chapter} onChange={setChapter} /></AddLine>}>
        {todos.length ? <div>{rows('do', todos)}</div> : <p className="st-none">{t('할 일이 없습니다.', 'No to-dos.')}</p>}</Sec>
      {adding && <ReadDialog book={book} start={nowPick(book)} busy={acts.busy} onAdd={(at, r) => addRead(book, acts, at, r)} onClose={() => setAdding(false)} onRefs={() => acts.openView('refs')} />}
    </div>
  )
}

// ---------- 장 하나 ----------

export function ChapterView({ book, groups, at, phone, goOn, acts, problems }: { book: StudyBook; groups: Group[]; at: number; phone: boolean; goOn: number; acts: TopicActs; problems: ProblemActs }) {
  const order = groups.flatMap((g) => g.chapters.map((x) => ({ ...x, g }))), here = order.findIndex((x) => x.at === at), { c, no, g } = order[here]!, outputs = outputsOf(c)
  const box = useRef<HTMLDivElement>(null), files = useRef<HTMLElement>(null)
  // 파일은 공부 주제가 가진다 (2027-01-01 사용자 결정). 올리는 동안 또 놓은 것은 받지 않는다: 같은 목차를 두 번 고치지 않게
  const upload = (list: File[]) => acts.busy ? Promise.resolve(false) : acts.upload(at, list)
  const over = useFileDrop(files, (list) => void upload(list))
  // 「이어서 하기」: 아직 하지 않은 첫 노트까지 내리고 잠깐 테두리를 보인다. 모두 했으면 첫 절
  useEffect(() => {
    if (!goOn) return
    const el = box.current?.querySelector('[data-left]') ?? box.current?.querySelector('.st-sec')
    el?.scrollIntoView({ block: 'nearest' })
    el?.classList.add('st-hit')
    const off = setTimeout(() => el?.classList.remove('st-hit'), 1600)
    return () => clearTimeout(off)
  }, [goOn])
  const make = async (n: StudyConcept) => {
    // 계획에 적어 둔 이름으로 공부 노트를 만든다 (명세 175). 새 노트의 id가 적어 둔 것과 다르면 서버가 목차도 함께 고친다. 같은 이름의 노트가 있으면 그것을 잇고 연다
    try { const made = await studyApi.makeNote(book.id, n.id); studyChanged(); if (made.existed) pushRecent(made.id); go(noteRoute(made.id, made.existed ? undefined : book.id)) } catch (e) { acts.onSaved(e instanceof Error ? e.message : String(e)) }
  }
  const revise = async (n: StudyConcept) => {
    try { const made = await studyApi.copyNote(book.id, n.id); studyChanged(); go(noteRoute(made.id, book.id)) } catch (e) { acts.onSaved(e instanceof Error ? e.message : String(e)) }
  }
  const turn = (x: (typeof order)[number] | undefined, back: boolean) => (x ? <TextButton title={x.c.title} onClick={() => acts.open(x.at)}>{back && '‹ '}<span><TitleText text={chapterName(x.c.title, x.no)} /></span>{!back && ' ›'}</TextButton> : <span />)
  return (
    <div className="st-detail" data-ui="장 내용" data-ui-item={c.title} ref={box}>
      <div className="st-detail-h"><div>{groups.length > 1 && g.name && <span className="st-cap">{g.name}</span>}{!phone && <h2><TitleText text={chapterName(c.title, no)} /></h2>}</div>
        <Segmented small role="group" aria-label={t('상태', 'State')} data-ui="장 상태">{STUDY_STATES.map((s) => <button key={s} className={c.state === s ? 'on' : ''} aria-pressed={c.state === s} disabled={acts.busy} onClick={() => void acts.state(at, s)}>{shown(s)}</button>)}</Segmented></div>
      <Sec ui="주제 학습 목표" name={t('학습 목표', 'Learning goals')} add={t('학습 목표 추가', 'Add a goal')} adding={(close) => <AddLine rich label={t('학습 목표', 'Learning goals')} placeholder={t('이 장을 마치면 할 수 있어야 하는 것', 'What you should be able to do after this chapter')} onClose={close} onAdd={(text) => acts.chapter(at, (x) => ({ goals: [...x.goals, text] }))} />}>
        {c.goals.length ? <ul className="st-goal-list">{c.goals.map((x, i) => <li key={i}><MemoText text={x} /></li>)}</ul> :<p className="st-none">{t('이 장을 마치면 할 수 있어야 하는 것을 적습니다.', 'Write what you should be able to do after this chapter.')}</p>}</Sec>
      <Sec ui="공부 노트와 작업물" box={files} name={t('공부 노트와 작업물', 'Study notes and outputs')} n={c.concepts.length + outputs.length || ''} add={t('공부 노트나 작업물 추가', 'Add a study note or an output')} adding={(close) => <NoteAdd book={book} c={c.concepts} busy={acts.busy} onClose={close} onFiles={upload} onAdd={(id) => acts.chapter(at, (x) => ({ concepts: [...x.concepts, { id, done: false }] }))}
        output={(done) => <OutputPick book={book} has={outputs.map((x) => x.url)} busy={acts.busy} onClose={done}
          // 체크한 것으로 적는다: 만든 결과라 읽을 것에 남은 수로 세지 않는다 (작업물 칸이 없는 옛 앱에서도)
          onAdd={(url, text) => acts.chapter(at, (x) => ({ read: [...x.read, { text, url, done: true }] }))} />} />}>
        {c.concepts.length > 0 && <div className="st-notes">{c.concepts.map((n, i) => <NoteCard key={n.id} n={n} book={book.id} busy={acts.busy} onMake={() => void make(n)} onRevise={() => void revise(n)}
          onCheck={(done) => void acts.check({ chapter: at, list: 'concepts', index: i, item: n.id, done })} onRemove={() => void acts.chapter(at, (x) => ({ concepts: x.concepts.filter((y) => y.id !== n.id) }))} />)}</div>}
        <OutputCards book={book.id} list={outputs} at={at} acts={acts} />
        {!c.concepts.length && !outputs.length && <p className="st-none">{t('이 장에서 정리한 노트와 만든 작업물이 여기에 쌓입니다. 노트 하나에 개념 · 장 · 작업물 가운데 무엇을 정리해도 됩니다. 파일은 여기로 끌어다 놓아도 됩니다.', 'Notes and outputs of this chapter gather here. A note can cover a concept, a chapter or an output. You can also drop files here.')}</p>}
        {over && <div className="st-drop" data-ui="파일 놓을 곳" aria-hidden><span>{t('놓으면 이 공부 주제에 저장하고 이 장에 넣습니다', 'Drop to save in this topic and add to this chapter')}</span></div>}</Sec>
      <ChapterProblems book={book} at={at} acts={problems} />
      <div className="st-turn">{turn(order[here - 1], true)}{turn(order[here + 1], false)}</div>
    </div>
  )
}

const noteWord = (n: StudyConcept, asked: boolean) => (asked ? <><span className="turn-dot" aria-hidden /> {n.copy ? t('지식에 반영하기 전 확인', 'Read before applying') : t('지식에 넣기 전 확인', 'Read before Knowledge')}</> : n.copy ? t('수정 중 · 지식에는 아직 반영 안 함', 'Editing · not in Knowledge yet') : n.missing ? t('아직 없음', 'Not written') : n.studying ? t('다듬는 중', 'Polishing') : n.empty ? t('비어 있음', 'Empty') : reviewLabel(n.checked))
/** 노트의 앞부분. 맨 앞의 절 이름은 빼고, 글 뒤의 다음 절 · 큰 수식 · 표 · 그림 앞에서 끊는다: 몇 줄만 보여 반쯤 잘린다 */
const opening = (md: string) => {
  const text = md.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^(?:\s*#{1,6}[ \t].*\n)+/, '').trim()
  const at = text.search(/\n\s*(?:\$\$|\\\[|```|~~~|\||!\[|#{1,6}[ \t])/)
  return at > 0 ? text.slice(0, at) : text
}

/** 노트 하나 (명세 181): 앞부분만 보이고, 누르면 노트가 열린다. 다듬는 중인 공부 노트는 공부 안에서, 개념노트는 지식에서 (명세 175).
 *  개념노트를 고치는 중이면 카드 하나가 그 사본을 보이고 연다. 개념노트는 ⋯에서 연다 (2027-01-01 사용자가 고른 시안 A) */
function NoteCard({ n, book, busy, onMake, onRevise, onCheck, onRemove }: { n: StudyConcept; book: string; busy: boolean; onMake(): void; onRevise(): void; onCheck(done: boolean): void; onRemove(): void }) {
  const options = useConceptRender(), shown = n.copy ?? n.id, polishing = n.studying || !!n.copy
  const asked = useStudyKeeps().some((x) => x.card.note?.id === shown)
  const body = useQuery({ queryKey: [...qk.library, 'study-note', shown], queryFn: () => conceptsApi.read(shown).then((d) => d.body), enabled: !n.missing && (!n.empty || !!n.copy) })
  const html = body.data ? docPreviewHtml(opening(body.data), { title: n.title, options }) : ''
  const openNote = () => { pushRecent(n.id); go(noteRoute(n.id, undefined)) }
  const open = () => { if (n.missing) return onMake(); if (!polishing) return openNote(); go(noteRoute(shown, book)) }
  const menu = [
    ...(n.copy ? [{ label: t('개념노트 열기', 'Open the concept note'), onClick: openNote }] : n.missing || n.studying ? [] : [{ label: t('공부 노트에서 수정', 'Edit in a study note'), tip: t('같은 글의 사본에 씁니다. 반영하기 전까지 지식의 개념노트는 그대로입니다', 'You write in a copy. The concept note in Knowledge stays as it is until you apply it'), disabled: busy, onClick: onRevise }]),
    { label: t('이 장에서 제거', 'Remove from this chapter'), onClick: onRemove }]
  return (
    <Card className={cx('st-note', n.missing && 'missing')} link={!n.missing} data-ui="장 노트" data-ui-item={n.title} data-left={n.done ? undefined : ''} onClick={n.missing ? undefined : open}>
      <div className="st-note-h">
        <input type="checkbox" checked={n.done} disabled={busy} aria-label={t(`${n.title} 정리함`, `${n.title} done`)} title={t('이 장에서 정리함', 'Done in this chapter')} onClick={(e) => e.stopPropagation()} onChange={(e) => onCheck(e.target.checked)} />
        <LinkChip kind={polishing ?'draft' : 'concept'} missing={n.missing} title={n.title} onClick={(e) => { e.stopPropagation(); open() }}>{n.title}</LinkChip><span className="sp" /><em>{noteWord(n, asked)}</em>
        <span onClick={(e) => e.stopPropagation()}><MoreMenu ui="장 노트 메뉴" items={menu} /></span>
      </div>
      {n.missing ? <TextButton sm muted onClick={onMake}>{t('노트 쓰기', 'Write the note')}</TextButton>
        : html && <div className="st-note-body md" dangerouslySetInnerHTML={{ __html: html }} />}
    </Card>
  )
}

/** 노트를 쓰는 단위(개념 · 장 · 작업물)는 사용자가 정한다 (명세 175 Q1): 이름만 적는다. output = 작업물 고르는 창 */
function NoteAdd({ book, c, busy, onAdd, onFiles, onClose, output }: { book: StudyBook; c: StudyConcept[]; busy: boolean; onAdd(id: string): Promise<boolean>; /** 이 컴퓨터에서 고른 파일 */ onFiles(files: File[]): Promise<boolean>; onClose(): void; output(done: () => void): ReactNode }) {
  const [picking, setPicking] = useState(false), file = useRef<HTMLInputElement>(null)
  const picked = (list: File[]) => { if (list.length) void onFiles(list).then((ok) => { if (ok) onClose() }) }
  const notes = useQuery({ queryKey: [...qk.library, 'study-notes'], queryFn: () => conceptsApi.list({ showEmpty: true, limit: 2000 }).then((r) => r.items.map((x) => ({ id: x.id, title: x.title }))) })
  const free = withOwn(book, notes.data ?? []).filter((x) => !c.some((y) => y.id === x.id))
  return (<>
    <AddLine label={t('노트 이름', 'Note name')} placeholder={t('새로 쓸 노트의 이름', 'Name of a note to write')} more={<>
        <Button sm data-ui="파일 올리기" disabled={busy} title={t('이 컴퓨터에서 파일을 골라 이 공부 주제에 저장합니다. 끌어다 놓아도 됩니다', 'Pick files on this computer and save them in this topic. You can also drop them here')} onClick={() => file.current?.click()}>{t('파일 올리기…', 'Upload a file…')}</Button>
        <input ref={file} type="file" multiple hidden aria-label={t('올릴 파일', 'Files to upload')} onChange={(e) => { picked([...(e.target.files ?? [])]); e.target.value = '' }} />
        <Button sm data-ui="작업물 고르기" onClick={() => setPicking(true)}>{t('작업물 고르기…', 'Pick an output…')}</Button></>} onClose={onClose}
      onAdd={async (text) => { const id = free.find((x) => x.title.toLowerCase() === text.toLowerCase())?.id ?? conceptId(text); return !!id && !c.some((x) => x.id === id) && onAdd(id) }}>
      <Select aria-label={t('있는 노트', 'Existing note')} value="" onChange={(e) => { if (e.target.value) void onAdd(e.target.value).then((ok) => { if (ok) onClose() }) }}><option value="">{t('있는 노트 고르기', 'Pick an existing note')}</option>{free.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select>
    </AddLine>
    {picking && output(onClose)}
  </>)
}

// ---------- 주제 설명 ----------

export function AboutView({ book, acts, name }: ViewProps) {
  const [editing, setEditing] = useState(false)
  if (editing) return <AboutEdit book={book} acts={acts} name={name} onClose={() => setEditing(false)} />
  return (
    <div className="st-detail">
      <ViewHead name={name} say={t('이 주제에서 새로 여는 대화의 에이전트는 이 글을 먼저 읽습니다.', 'Agents in new conversations opened here read this first.')}>
        <Button sm data-ui="설명 조율" onClick={acts.tune}>{t('에이전트와 조율', 'Work on it with an agent')}</Button>
        <Button sm data-ui="설명 고치기" onClick={() => setEditing(true)}>{t('수정', 'Edit')}</Button></ViewHead>
      <div className="st-about">{STUDY_ABOUT.filter((k) => k !== 'why' || book.about.why).map((k) => { const l = book.about[k]
        return <section key={k}><h3>{ABOUT[k][0]}</h3>{!l ? <p className="st-none">{ABOUT[k][1]}</p> : l.length > 1 ? <ul>{l.map((x, i) => <li key={i}><MemoText text={x} /></li>)}</ul> : <MemoText text={l[0] ?? ''} />}</section> })}</div>
    </div>
  )
}

function AboutEdit({ book, acts, name, onClose }: ViewProps & { onClose(): void }) {
  const scope = `study-about:${book.id}`
  // 연 때의 글: 저장할 때 그사이 바뀐 칸과 합친다
  const [first] = useState(() => aboutText(book))
  const [text, setText, opened] = useHeld<Record<string, string>>(scope, 'about', first)
  const merge = useStudyMerge(book, () => { onClose(); acts.onSaved(t('저장했습니다', 'Saved')) })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const mine = Object.fromEntries(STUDY_ABOUT.map((k) => [k, text[k] === opened[k] ? opened[k] ?? '' : joinItems(splitItems(text[k] ?? ''))]))
    const now = aboutText(book), m = mergeFields(opened, mine, now)
    if (m.clash.length) { setBusy(true); await merge.open().catch((e: Error) => acts.onSaved(e.message)); setBusy(false); return }
    if (await acts.save({ about: Object.fromEntries(STUDY_ABOUT.map((k) => [k, m.value[k] === now[k] ? book.about[k] ?? [] : splitItems(m.value[k] ?? '')])) })) { forgetKept(scope); onClose() }
  }
  return (
    <div className="st-detail" data-ui="설명 고치는 칸">
      <ViewHead name={name} say={t('한 줄에 하나씩 적습니다. 코드 블록 · 표 · $$ 수식은 윗줄에 이어집니다. 비운 칸은 저장하지 않습니다.', 'One item per line. A code block, table or $$ math joins the line above. Empty fields are not saved.')} />
      <div className="st-about">{STUDY_ABOUT.map((k) => <label key={k} className="field"><span>{ABOUT[k][0]}</span><ListArea grow rows={2} value={text[k] ?? ''} placeholder={ABOUT[k][1]} rid={LIBRARY_RID} onText={(v) => setText((x) => ({ ...x, [k]: v }))} /></label>)}</div>
      <div className="st-foot"><Button onClick={() => { forgetKept(scope); onClose() }}>{t('취소', 'Cancel')}</Button><Button primary disabled={acts.busy || busy} onClick={() => void save()}>{t('저장', 'Save')}</Button></div>
      {merge.view}
    </div>
  )
}

// ---------- 참고 자료 ----------

const refBody = ({ key, text, url, use }: StudyRef) => ({ ...(key && { key }), ...(text && { text }), ...(url && { url }), ...(use && { use }) })

export function RefsView({ book, acts, name }: ViewProps) {
  const [adding, setAdding] = useState(false), [reading, setReading] = useState<number | null>(null)
  // 라이브러리에 PDF가 없는 자료는 에이전트가 읽지 못한다
  const papers = useQuery({ queryKey: qk.papers, queryFn: () => papersApi.list() }).data?.papers
  const noFile = (r: StudyRef) => !!r.key && !!papers && papers.find((p) => p.key === r.key)?.pdf.where === 'none'
  const put = (refs: StudyRef[]) => acts.save({ refs: refs.map(refBody) })
  const reads = [...book.read, ...book.chapters.flatMap((c) => c.read)]
  const readsOf = (r: StudyRef) => reads.filter((x) => (r.key ? x.key === r.key : x.text === r.text)).length
  return (
    <div className="st-detail">
      <ViewHead name={name} say={t('라이브러리에 있는 자료 가운데 이 주제에 쓰는 것입니다. 파일이 있는 자료는 에이전트가 읽습니다.', 'References this topic uses from the library. Agents can read those with a file.')}>
        <Button sm data-ui="자료 부탁" onClick={() => askAgent(t(`공부 주제 「${book.title}」에 쓸 참고 자료를 찾아 주세요. 설명의 범위와 지금 수준에 맞는 것으로 몇 개만 고르고, 저마다 왜 맞는지 한 줄씩 적어 주세요. 제가 고른 것만 더합니다.`, `Find references for the study topic "${book.title}". Pick a few that fit its scope and my level, with one line each on why. I will choose which to add.`))}>{t('에이전트에게 부탁', 'Ask an agent')}</Button>
        <Button sm data-ui="자료 더하기" onClick={() => setAdding(true)}>{t('자료 추가', 'Add reference')}</Button></ViewHead>
      {book.refs.length ? <div>{book.refs.map((r, i) => { const n = readsOf(r), none = r.missing || noFile(r)
        return <div key={i} className="st-ref" data-ui="참고 자료 줄" data-ui-item={r.label}>
          <div className="st-ref-row"><span className="st-ref-name"><ReadLink r={{ ...r, done: false }} />
            <small>{[refUse(r.use), r.title ?? (r.key ? '' : r.url && r.url !== r.label ? r.url : ''), n > 0 && t(`읽을 것 ${n}`, `${n} to read`)].filter(Boolean).join(' · ')}</small></span>
            {none ? <><span className="st-warn">{r.missing ? t('라이브러리에 없음', 'Not in the library') : t('파일 없음', 'No file')}</span>{!r.missing && <Button sm data-ui="파일 잇기" onClick={() => go({ page: 'shelf', open: r.key! })}>{t('파일 연결', 'Attach file')}</Button>}</>
              : <Button sm data-ui="읽을 것에 더하기" aria-expanded={reading === i} onClick={() => setReading(reading === i ? null : i)}>{t('읽을 것에 추가', 'Add to reading')}</Button>}
            <MoreMenu ui="참고 자료 메뉴" items={[...STUDY_REF_USES.map((u) => ({ label: shown(u), checked: r.use === u, radio: { group: t('쓰임', 'Use') }, onClick: () => void put(book.refs.map((x, k) => (k === i ? { ...x, use: u } : x))) })),
              ...(none ? [{ label: t('읽을 것에 추가', 'Add to reading'), divider: true, onClick: () => setReading(i) }] : []),
              { label: t('이 주제에서 제거', 'Remove from this topic'), divider: !none, onClick: () => void put(book.refs.filter((_, k) => k !== i)) }]} /></div>
          {reading === i && <ReadAdd book={book} acts={acts} fixed={r} onClose={() => setReading(null)} />}
        </div> })}</div>
        : <p className="st-none">{t('아직 자료가 없습니다. 「자료 추가」로 라이브러리 · 파일 · 주소에서 더하거나, 에이전트에게 찾아 달라고 부탁합니다.', 'No references yet. Add from the library, a file or a URL, or ask an agent to find some.')}</p>}
      {adding && <RefDialog book={book} papers={papers ?? []} onClose={() => setAdding(false)} onAdd={async (r) => { const ok = await acts.save({ refs: [...book.refs.map(refBody), r] }); if (ok) setAdding(false); return ok }} />}
    </div>
  )
}
