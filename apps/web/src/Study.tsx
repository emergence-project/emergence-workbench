import { useCallback, useEffect, useState } from 'react'
import { conceptsApi, papersApi, studyApi, STUDY_KINDS, STUDY_STATES, type StudyBook, type StudyBookRow, type StudyChapter, type StudyConcept, type StudyKind, type StudyRead, type StudyState } from './api'
import type { StudyCheckBody } from '@rw/core/contract/study'
import { Dialog } from './parts/Dialog'
import { Icon } from './icons'
import { SideTabs } from './SectionToc'
import { go } from './router'
import { usePhone } from './phoneLayout'
import { useScreenBar } from './phone/screen'
import { pushRecent } from './conceptRecent'
import { shown, t } from './i18n'
import { forgetKept, useKept } from './keptEdit'
import { Empty } from './parts/Empty'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { LinkChip } from './parts/LinkChip'
import { Button, IconButton, TextButton } from './parts/Button'
import { Banner } from './parts/Banner'
import { noteRoute, STUDY_CHANGED, unit } from './studyNote'
import { SideRow } from './parts/SideRow'

/**
 * 공부 (11/10 사용자 결정 "공부는 지식 라이브러리에", 시안 N7ik 4절 안 A).
 * 책 · 강의 하나가 라이브러리 study/<id>.yaml 하나이고, 장(회차)마다 상태 · 학습 목표와 체크리스트 셋(읽을 것 · 노트 · 할 일)을 둔다(11/11 시안 5절).
 * 정리는 공부 노트에서 다듬고 안정된 것만 개념노트로 옮긴다(명세 175). 11/4에는 처음부터 개념노트에 쌓았다.
 * 왼쪽 사이드바: 책 · 강의의 줄(StudySide, 12/29부터 레일의 「공부」가 연다). 본문: 책 하나 또는 책 목록.
 */

const changed = () => window.dispatchEvent(new Event(STUDY_CHANGED))

/** 사이드바 · 목록이 함께 쓰는 책 목록. 고치면 STUDY_CHANGED로 다시 받는다 */
export function useStudyBooks(): { books: StudyBookRow[] | null; enabled: boolean } {
  const [state, setState] = useState<{ books: StudyBookRow[] | null; enabled: boolean }>({ books: null, enabled: true })
  useEffect(() => {
    let live = true
    const load = () => studyApi.list().then((r) => { if (live) setState(r) }).catch(() => { if (live) setState({ books: [], enabled: false }) })
    load()
    window.addEventListener(STUDY_CHANGED, load)
    return () => { live = false; window.removeEventListener(STUDY_CHANGED, load) }
  }, [])
  return state
}

const progress = (b: { chapters: number; done: number }) => b.chapters ? Math.round((100 * b.done) / b.chapters) : 0
const stateName = (s: StudyState) => shown(s)
const kindName = (k: StudyKind) => shown(k)

function Bar({ value }: { value: number }) {
  return <span className="st-bar" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${value}%` }} /></span>
}

/** 공부의 왼쪽 사이드바 (12/29): 맨 위 전체 보기 줄, 그 아래 책 · 강의마다 끝낸 장 / 전체 */
export function StudySide({ book }: { book?: string }) {
  const { books } = useStudyBooks()
  return (
    <div className="cn-side" data-ui="공부 목록">
      <SideTabs label={t('공부', 'Study')}>
      <div className="side-quick" data-ui="빠른 이동">
        <SideRow on={!book} icon={Icon.study} label={t('모든 책 · 강의', 'All books and lectures')} data-ui="공부 줄" onClick={() => go({ page: 'study' })}>
          {!!books?.length && <span className="n">{books.length}</span>}</SideRow>
        {books?.map((b) => (
          <SideRow key={b.id} className="cn-book" on={book === b.id} label={b.title} data-ui="공부 책 줄" data-ui-item={b.title} title={b.title} onClick={() => go({ page: 'study', book: b.id })}>
            <span className="n">{b.done}/{b.chapters}</span></SideRow>
        ))}
      </div>
      </SideTabs>
    </div>
  )
}

export function StudyPage({ book, onSaved }: { book?: string; onSaved(msg: string): void }) {
  const [adding, setAdding] = useState(false)
  return (
    <main className="kn-page st-page" data-ui="공부">
      <div className="scroll st-main">
        {book ? <BookView id={book} onSaved={onSaved} /> : <BookList onAdd={() => setAdding(true)} />}
      </div>
      {adding && <BookDialog onClose={() => setAdding(false)} onDone={(id, msg) => { setAdding(false); changed(); onSaved(msg); go({ page: 'study', book: id }) }} />}
    </main>
  )
}

function BookList({ onAdd }: { onAdd(): void }) {
  const { books, enabled } = useStudyBooks(), phone = usePhone()
  return (
    <section className="st-sec" data-ui="책 · 강의 목록">
      {/* 폰은 화면 이름이 머리줄에 있다 */}
      <h2 className="st-h">{!phone && t('공부', 'Study')}<span className="sp" />
        {enabled && <Button data-ui="책 · 강의 더하기" onClick={onAdd}>＋ {t('책 · 강의', 'Book or lecture')}</Button>}</h2>
      <p className="st-hint">{t('책 · 강의마다 장의 진도와 노트를 봅니다. 공부 노트에서 다듬고, 안정된 노트만 개념노트로 옮깁니다.', 'See the progress and notes of each chapter of a book or lecture. Polish study notes here, then move the stable ones to concept notes.')}</p>
      {!enabled && <Empty>{t('지식 라이브러리를 정하면 쓸 수 있습니다.', 'Available once a knowledge library is set.')}</Empty>}
      {enabled && books?.length === 0 && <Empty>{t('아직 책 · 강의가 없습니다. 「책 · 강의」로 더합니다.', 'No books or lectures yet. Add one with "Book or lecture".')}</Empty>}
      {books && books.length > 0 && <div className="st-rows">{books.map((b) => (
        <button key={b.id} className="st-row" data-ui="책 · 강의 줄" data-ui-item={b.title} onClick={() => go({ page: 'study', book: b.id })}>
          <span className="st-title">{b.title}</span>
          <span className="st-kind">{kindName(b.kind)}</span>
          <Bar value={progress(b)} />
          <span className="st-n">{t(`${b.done}/${b.chapters}장`, `${b.done}/${b.chapters} ch.`)}</span>
        </button>
      ))}</div>}
    </section>
  )
}

function BookView({ id, onSaved }: { id: string; onSaved(msg: string): void }) {
  const [book, setBook] = useState<StudyBook | null>(null)
  useScreenBar(usePhone() && book ? { title: book.title } : null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => studyApi.get(id).then((b) => { setBook(b); setError(null) }).catch((e: Error) => setError(e.message)), [id])
  useEffect(() => { setBook(null); void load() }, [load])
  useEffect(() => { window.addEventListener(STUDY_CHANGED, load); return () => window.removeEventListener(STUDY_CHANGED, load) }, [load])
  if (error) return <Banner danger>{t(`읽지 못했습니다: ${error}`, `Could not read: ${error}`)}</Banner>
  if (!book) return <div className="cn-loading">{t('읽는 중…', 'Reading…')}</div>
  const done = book.chapters.filter((c) => c.state === '끝').length
  const notes = book.chapters.flatMap((c) => c.concepts)
  const check = async (body: StudyCheckBody) => {
    setBusy(true)
    try { setBook(await studyApi.check(book.id, body)); changed() }
    catch (e) { onSaved(e instanceof Error ? e.message : String(e)); void load() }
    finally { setBusy(false) }
  }
  const make = async (cid: string) => {
    // 장에 적어 둔 노트를 공부 노트로 만든다 (명세 175). 같은 이름의 개념노트가 있으면 서버가 그 노트를 장에 잇고 그것을 연다
    try {
      const made = await studyApi.makeNote(book.id, cid)
      changed()
      go(noteRoute(made.id, made.existed ? undefined : book.id))
    } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) }
  }
  const open = (cid: string, studying: boolean) => { if (!studying) pushRecent(cid); go(noteRoute(cid, studying ? book.id : undefined)) }
  return (
    <section className="st-sec" data-ui="책 · 강의">
      <h2 className="st-h st-book-h">{book.title}<span className="sp" />
        <IconButton data-ui="책 · 강의 고치기" data-tip={t('수정', 'Edit')} aria-label={t('수정', 'Edit')} onClick={() => setEditing(true)}>{Icon.pencil}</IconButton></h2>
      <div className="st-meta">
        <span>{kindName(book.kind)}</span>
        <span>{t(`${book.chapters.length}${unit(book.kind)} · 끝 ${done}`, `${book.chapters.length} ${unitEn(book.kind)} · ${done} done`)}</span>
        <Bar value={progress({ chapters: book.chapters.length, done })} />
        <span>{noteCounts(notes)}</span>
        {book.source && <TextButton data-ui="책 출처" title={t('논문 라이브러리에서 열기', 'Open in the paper library')} onClick={() => go({ page: 'shelf', open: book.source! })}>{book.source}</TextButton>}
      </div>
      {book.chapters.length === 0
        ? <Empty>{t('장이 없습니다. 연필로 장을 적습니다.', 'No chapters. Add them with the pencil.')}</Empty>
        : <div className="st-sessions" data-ui="장 표">{book.chapters.map((c, ci) => (
          <Session key={ci} no={ci + 1} c={c} busy={busy} onMake={make} onOpen={open}
            onCheck={(list, index, item, d) => void check({ chapter: ci, list, index, item, done: d })} />
        ))}</div>}
      {!!book.loose?.length && <div className="st-loose" data-ui="장에 없는 공부 노트"><span className="st-cap">{t('장에 없는 공부 노트', 'Study notes in no chapter')}</span>
        <div className="st-chips">{book.loose.map((n) => <NoteChip key={n.id} n={{ ...n, studying: true }} onClick={() => open(n.id, true)} />)}</div></div>}
      {editing && <BookDialog book={book} onClose={() => setEditing(false)} onDone={(_, msg) => { setEditing(false); changed(); onSaved(msg) }} />}
    </section>
  )
}

const unitEn = (k: StudyKind) => (k === '강의' ? 'sessions' : 'chapters')
const itemOf = (r: StudyRead) => r.key ?? r.text ?? ''

/** 노트 수: 개념노트와 공부 노트 (한 노트가 여러 장에 있어도 하나) */
function noteCounts(notes: StudyConcept[]): string {
  const one = [...new Map(notes.map((n) => [n.id, n])).values()], study = one.filter((n) => n.studying).length, concept = one.filter((n) => !n.missing && !n.studying).length
  return t(`노트 ${one.length} · 개념노트 ${concept} · 공부 노트 ${study}`, `Notes ${one.length} · concept notes ${concept} · study notes ${study}`)
}

/** 장의 노트: 옮긴 개념노트는 개념노트 칩(확인했으면 ✓), 공부 노트는 회색 연필 칩, 없는 노트는 테두리만 (명세 175) */
function NoteChip({ n, onClick }: { n: Pick<StudyConcept, 'id' | 'title'> & Partial<StudyConcept>; onClick(): void }) {
  const ok = !n.studying && n.checked === 'ok'
  return (
    <LinkChip kind={n.studying ? 'draft' : 'concept'} missing={n.missing} className="st-tag" data-ui="장 노트 칩" data-ui-item={n.title} onClick={onClick}
      title={n.missing ? t(`아직 없는 노트: 누르면 공부 노트로 만듭니다 (${n.id})`, `Not written yet: click to start a study note (${n.id})`) : n.studying ? t('공부 노트: 다듬는 중', 'Study note, being polished') : ok ? t('확인함', 'Reviewed') : undefined}>
      {ok && <span className="st-ok" aria-hidden>{Icon.check}</span>}{n.title}</LinkChip>
  )
}

/** 장(회차) 하나: 제목 줄, 학습 목표, 체크리스트 셋 (11/11 "회차별 계획", 시안 N7ik 5절) */
function Session({ no, c, busy, onCheck, onMake, onOpen }: {
  no: number; c: StudyChapter; busy: boolean
  onCheck(list: StudyCheckBody['list'], index: number, item: string, done: boolean): void
  onMake(id: string): void
  onOpen(id: string, studying: boolean): void
}) {
  const total = c.read.length + c.concepts.length + c.do.length
  const ticked = c.read.filter((x) => x.done).length + c.concepts.filter((x) => x.done).length + c.do.filter((x) => x.done).length
  const polishing = c.concepts.filter((x) => x.studying).length
  const box = (list: StudyCheckBody['list'], index: number, item: string, on: boolean, label: string) => (
    <input type="checkbox" checked={on} disabled={busy} aria-label={label} onChange={(e) => onCheck(list, index, item, e.target.checked)} />
  )
  return (
    <div className={`st-ses${c.state === '아직' ? ' st-todo' : ''}`} data-ui="장 줄" data-ui-item={c.title}>
      <div className="st-ses-h">
        <span className="st-no">{no}</span><span className="st-ses-t">{c.title}</span><span className="sp" />
        {polishing > 0 && <span className="st-n" data-ui="다듬는 중">{t(`다듬는 중 ${polishing}`, `${polishing} being polished`)}</span>}
        {total > 0 && <span className="st-n">{ticked}/{total}</span>}
        <span className="st-state">{stateName(c.state)}</span>
      </div>
      {c.goals.length > 0 && <div className="st-goals" data-ui="학습 목표"><span className="st-cap">{t('학습 목표', 'Learning goals')}</span>
        <ul>{c.goals.map((g, i) => <li key={i}>{g}</li>)}</ul></div>}
      {total > 0 && <div className="st-lists">
        <div className="st-list" data-ui="읽을 것"><span className="st-cap">{t('읽을 것', 'Reading')}</span>
          {c.read.length === 0 ? <span className="st-none">—</span> : c.read.map((r, i) => (
            <div key={i} className={`st-check${r.done ? ' on' : ''}`}>{box('read', i, itemOf(r), r.done, r.label)}
              <span>{r.key && !r.missing
                ? <TextButton title={r.title} onClick={() => go({ page: 'shelf', open: r.key! })}>{r.label}</TextButton>
                : r.url ? <TextButton href={r.url} target="_blank" rel="noreferrer" title={t('브라우저에서 열기', 'Open in the browser')}>{r.label} <span className="ico" aria-hidden>{Icon.external}</span></TextButton>
                : <span className={r.missing ? 'st-none' : ''} title={r.missing ? t('references.bib에 없는 키', 'Key not in references.bib') : undefined}>{r.label}</span>}
              {r.at && <span className="st-at">{r.at}</span>}</span>
            </div>
          ))}</div>
        <div className="st-list" data-ui="장 노트"><span className="st-cap">{t('노트', 'Notes')}</span>
          {c.concepts.length === 0 ? <span className="st-none">—</span> : c.concepts.map((n, i) => (
            <div key={n.id} className={`st-check${n.done ? ' on' : ''}`}>{box('concepts', i, n.id, n.done, n.title)}
              <NoteChip n={n} onClick={() => (n.missing ? onMake(n.id) : onOpen(n.id, !!n.studying))} />
              {(n.missing || n.studying) && <span className="st-at">{n.missing ? t('아직 없음', 'Not written') : t('다듬는 중', 'Polishing')}</span>}
            </div>
          ))}</div>
        <div className="st-list" data-ui="할 일"><span className="st-cap">{t('할 일', 'To do')}</span>
          {c.do.length === 0 ? <span className="st-none">—</span> : c.do.map((d, i) => (
            <div key={i} className={`st-check${d.done ? ' on' : ''}`}>{box('do', i, d.text, d.done, d.text)}<span>{d.text}</span></div>
          ))}</div>
      </div>}
    </div>
  )
}

/** 고를 수 있는 노트: 공부 노트는 지식의 목록에 없어, 이 공부의 것을 더한다 */
function withOwn(book: StudyBook, listed: NoteName[]): NoteName[] {
  const own = [...book.chapters.flatMap((c) => c.concepts.filter((n) => n.studying)), ...(book.loose ?? [])]
  return [...listed, ...new Map(own.map(({ id, title }) => [id, { id, title, studying: true as const }])).values()]
}
interface NoteName { id: string; title: string; studying?: true }

interface ReadDraft { key?: string; at?: string; text?: string; url?: string; done?: boolean; label?: string }
interface Line { text: string; done: boolean }
interface Draft { title: string; state: StudyState; goals: string[]; read: ReadDraft[]; concepts: { id: string; done: boolean }[]; todo: Line[]; open: boolean }

const conceptId = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

/** 한 줄에 하나인 목록(학습 목표 · 할 일): 줄마다 밑줄 입력란과 ×, 끝에 「＋」 한 줄. Enter는 다음 줄을 연다 */
function Lines({ items, label, placeholder, onChange }: { items: string[]; label: string; placeholder: string; onChange(next: string[]): void }) {
  const [focus, setFocus] = useState<number | null>(null)
  return (
    <div className="st-lines">
      {items.map((v, k) => (
        <div key={k} className="st-line">
          <input className="st-plain" aria-label={label} placeholder={placeholder} value={v} autoFocus={focus === k}
            onChange={(e) => onChange(items.map((x, j) => (j === k ? e.target.value : x)))}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onChange([...items.slice(0, k + 1), '', ...items.slice(k + 1)]); setFocus(k + 1) } }} />
          <IconButton sm data-tip={t('제거', 'Remove')} aria-label={t('제거', 'Remove')} onClick={() => onChange(items.filter((_, j) => j !== k))}>{Icon.x}</IconButton>
        </div>
      ))}
      <button className="st-more" onClick={() => { onChange([...items, '']); setFocus(items.length) }}>＋ {label}</button>
    </div>
  )
}

/** 책 · 강의 더하기와 고치기: 여러 칸이라 고치기 창 하나 (디자인 문서 6절). 체크는 여기서 하지 않고 표에서 한다 */
function BookDialog({ book, onClose, onDone }: { book?: StudyBook; onClose(): void; onDone(id: string, msg: string): void }) {
  // Esc · 취소로 닫아도 고치던 칸이 남는다 (keptEdit.ts)
  const scope = `study:${book?.id ?? ''}`
  const [title, setTitle] = useKept(scope, 'title', book?.title ?? '')
  const [kind, setKind] = useKept<StudyKind>(scope, 'kind', book?.kind ?? '책')
  const [source, setSource] = useKept(scope, 'source', book?.source ?? '')
  const [rows, setRows] = useKept<Draft[]>(scope, 'rows', book?.chapters.map((c) => ({
    title: c.title, state: c.state, goals: c.goals,
    read: c.read.map((r) => ({ ...(r.key && { key: r.key, label: r.label }), ...(r.at && { at: r.at }), ...(r.text && { text: r.text }), ...(r.url && { url: r.url }), done: r.done })),
    concepts: c.concepts.map((n) => ({ id: n.id, done: n.done })), todo: c.do.map((d) => ({ text: d.text, done: d.done })), open: c.state === '읽는 중',
  })) ?? [])
  const [chapterLines, setChapterLines] = useKept(scope, 'chapters', '')
  const [ids, setIds] = useState<NoteName[]>([])
  const [papers, setPapers] = useState<{ key: string; label: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!book) return
    conceptsApi.list({ showEmpty: true, limit: 2000 }).then((r) => setIds(withOwn(book, r.items.map((x) => ({ id: x.id, title: x.title }))))).catch(() => {})
    papersApi.list().then((r) => setPapers(r.papers.map((p) => ({ key: p.key, label: `${shortNames(p.authors)} ${p.year ?? ''} — ${p.title}`.trim() })))).catch(() => {})
  }, [book])
  const titleOf = (id: string) => ids.find((c) => c.id === id)?.title ?? book?.chapters.flatMap((c) => c.concepts).find((c) => c.id === id)?.title ?? id.replace(/[-_.]+/g, ' ')
  const set = (i: number, patch: Partial<Draft>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const setRead = (i: number, k: number, patch: Partial<ReadDraft>) => set(i, { read: rows[i]!.read.map((r, j) => (j === k ? { ...r, ...patch } : r)) })
  const save = async () => {
    setBusy(true); setError(null)
    try {
      if (!book) {
        const made = await studyApi.create({ title, kind, ...(source.trim() && { source: source.trim() }), chapters: chapterLines.split('\n') })
        forgetKept(scope)
        onDone(made.id, t('책 · 강의를 더했습니다', 'Added the book or lecture'))
      } else {
        await studyApi.save(book.id, { title, kind, ...(source.trim() && { source: source.trim() }), baseHash: book.hash,
          chapters: rows.map((r) => ({ title: r.title, state: r.state, goals: r.goals.map((g) => g.trim()).filter(Boolean),
            read: r.read.filter((x) => x.key || x.text?.trim()).map(({ label: _l, ...x }) => ({ ...x, ...(x.at !== undefined && { at: x.at.trim() }), ...(x.text !== undefined && { text: x.text.trim() }), ...(x.url !== undefined && { url: x.url.trim() }) })),
            concepts: r.concepts, do: r.todo.filter((d) => d.text.trim()).map((d) => ({ text: d.text.trim(), done: d.done })) })) })
        forgetKept(scope)
        onDone(book.id, t('저장했습니다', 'Saved'))
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false) }
  }
  const u = unit(kind)
  const count = (r: Draft) => [
    [t('목표', 'goals'), r.goals.filter((g) => g.trim()).length], [t('읽을 것', 'reading'), r.read.length],
    [t('노트', 'notes'), r.concepts.length], [t('할 일', 'to do'), r.todo.filter((d) => d.text.trim()).length],
  ].filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ')
  return (
    <Dialog title={book ? t('책 · 강의 수정', 'Edit book or lecture') : t('책 · 강의 추가', 'Add a book or lecture')} ui="책 · 강의" wide onClose={onClose} footer={<>
      {error && <span className="st-err">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !title.trim()} onClick={() => void save()}>{book ? t('저장', 'Save') : t('추가', 'Add')}</Button>
    </>}>
      <div className="st-form">
        <label className="field"><span>{t('제목', 'Title')}</span><input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <div className="st-form-row">
          <div className="field"><span>{t('종류', 'Kind')}</span>
            <Segmented role="group">{STUDY_KINDS.map((k) => <button key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{kindName(k)}</button>)}</Segmented></div>
          <label className="field st-src"><span>{t('출처 키 (references.bib, 선택)', 'Source key (references.bib, optional)')}</span><input value={source} onChange={(e) => setSource(e.target.value)} placeholder="auerbach1994" /></label>
        </div>
        {!book && <label className="field"><span>{t(`${u === '회' ? '회차' : '장'} (한 줄에 하나)`, 'Chapters (one per line)')}</span><textarea rows={8} value={chapterLines} onChange={(e) => setChapterLines(e.target.value)} /></label>}
        {book && <div className="st-chapters"><div className="st-chapters-h"><span>{u === '회' ? t('회차', 'Sessions') : t('장', 'Chapters')}</span><Button className="st-add" onClick={() => setRows((rs) => [...rs, { title: '', state: '아직', goals: [], read: [], concepts: [], todo: [], open: true }])}>＋ {u === '회' ? t('회차', 'Session') : t('장', 'Chapter')}</Button></div>
          <div className="st-edit-rows">{rows.map((r, i) => (
            <div key={i} className={`st-edit-row${r.open ? ' open' : ''}`} data-ui="장 고치기 줄">
              <IconButton sm className="st-fold" aria-expanded={r.open} data-tip={r.open ? t('접기', 'Collapse') : t('펼치기', 'Expand')} aria-label={r.open ? t('접기', 'Collapse') : t('펼치기', 'Expand')} onClick={() => set(i, { open: !r.open })}>{Icon.fold}</IconButton>
              <span className="st-no">{i + 1}</span>
              <input className="st-edit-title" autoFocus={!r.title && i === rows.length - 1} aria-label={t('장 제목', 'Chapter title')} placeholder={t('장 제목', 'Chapter title')} value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
              <Segmented small role="group" aria-label={t('상태', 'State')}>{STUDY_STATES.map((s) => <button key={s} className={r.state === s ? 'on' : ''} aria-pressed={r.state === s} onClick={() => set(i, { state: s })}>{stateName(s)}</button>)}</Segmented>
              <IconButton sm data-tip={t('장 제거', 'Remove chapter')} aria-label={t('장 제거', 'Remove chapter')} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>{Icon.x}</IconButton>
              {!r.open && count(r) && <button className="st-edit-sum" onClick={() => set(i, { open: true })}>{count(r)}</button>}
              {r.open && <div className="st-edit-plan">
                <section className="st-part st-part-wide">
                  <h4 className="st-cap">{t('학습 목표', 'Learning goals')}</h4>
                  <Lines items={r.goals} label={t('학습 목표', 'Goal')} placeholder={t('이 회차를 마치면 할 수 있어야 하는 것', 'What you should be able to do after this')} onChange={(goals) => set(i, { goals })} />
                </section>
                <section className="st-part">
                  <h4 className="st-cap">{t('읽을 것', 'Reading')}</h4>
                  <div className="st-lines">
                    {r.read.map((x, k) => (
                      <div key={k} className="st-line st-read-line">
                        {x.key
                          ? <span className="st-read-name" title={x.key}>{x.label ?? papers.find((p) => p.key === x.key)?.label.split(' — ')[0] ?? x.key}</span>
                          : <input className="st-plain" aria-label={t('이름', 'Name')} placeholder={t('이름 (영상 · 코드 등)', 'Name (video, code …)')} value={x.text ?? ''} onChange={(e) => setRead(i, k, { text: e.target.value })} />}
                        {x.key
                          ? <input className="st-plain st-at-in" aria-label={t('쪽 · 절', 'Pages or sections')} placeholder={t('쪽 · 절', 'pp. or §')} value={x.at ?? ''} onChange={(e) => setRead(i, k, { at: e.target.value })} />
                          : <input className="st-plain st-at-in" aria-label={t('주소', 'URL')} placeholder="https://" value={x.url ?? ''} onChange={(e) => setRead(i, k, { url: e.target.value })} />}
                        <IconButton sm data-tip={t('제거', 'Remove')} aria-label={t('제거', 'Remove')} onClick={() => set(i, { read: r.read.filter((_, j) => j !== k) })}>{Icon.x}</IconButton>
                      </div>
                    ))}
                    <div className="st-adds">
                      <Select quiet className="st-pick" value="" aria-label={t('문헌 추가', 'Add a reference')} onChange={(e) => { const p = papers.find((x) => x.key === e.target.value); if (p) set(i, { read: [...r.read, { key: p.key, label: p.label.split(' — ')[0] }] }) }}>
                        <option value="">{t('＋ 문헌…', '＋ Reference…')}</option>
                        {papers.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
                      </Select>
                      <button className="st-more" onClick={() => set(i, { read: [...r.read, { text: '', url: '' }] })}>＋ {t('주소', 'URL')}</button>
                    </div>
                  </div>
                </section>
                <section className="st-part">
                  <h4 className="st-cap">{t('노트', 'Notes')}</h4>
                  <div className="st-chips">
                    {r.concepts.map((n) => (
                      <LinkChip key={n.id} kind={ids.some((c) => c.id === n.id && c.studying) ? 'draft' : 'concept'} missing={!ids.some((c) => c.id === n.id)} removeName={titleOf(n.id)}
                        onRemove={() => set(i, { concepts: r.concepts.filter((x) => x.id !== n.id) })}>{titleOf(n.id)}</LinkChip>
                    ))}
                  </div>
                  <div className="st-adds">
                    <Select quiet className="st-pick" value="" aria-label={t('노트 추가', 'Add a note')} onChange={(e) => e.target.value && set(i, { concepts: [...r.concepts, { id: e.target.value, done: false }] })}>
                      <option value="">{t('＋ 있는 노트…', '＋ Existing note…')}</option>
                      {ids.filter((c) => !r.concepts.some((x) => x.id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </Select>
                    <input className="st-plain st-new-note" aria-label={t('만들 노트 이름', 'Name of a note to write')} placeholder={t('＋ 만들 노트 (Enter)', '＋ Note to write (Enter)')}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                        const id = conceptId(e.currentTarget.value)
                        if (id && !r.concepts.some((x) => x.id === id)) set(i, { concepts: [...r.concepts, { id, done: false }] })
                        e.currentTarget.value = ''
                      }} />
                  </div>
                </section>
                <section className="st-part st-part-wide">
                  <h4 className="st-cap">{t('할 일', 'To do')}</h4>
                  <Lines items={r.todo.map((d) => d.text)} label={t('할 일', 'To do')} placeholder={t('연습 · 코드', 'Exercise or code')}
                    onChange={(texts) => set(i, { todo: texts.map((text, k) => ({ text, done: r.todo.find((d) => d.text === text)?.done ?? r.todo[k]?.done ?? false })) })} />
                </section>
              </div>}
            </div>
          ))}</div>
        </div>}
      </div>
    </Dialog>
  )
}

const shortNames = (authors: string[]) => (authors.length > 2 ? `${authors[0]} ${t('외', 'et al.')}` : authors.join('–'))
