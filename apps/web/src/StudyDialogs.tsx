import { useEffect, useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { conceptBaseName, LIBRARY_RID, STUDY_REF_USES, STUDY_TEXT_MAX, studyNote, studyOutput } from '@rw/core'
import type { PaperRow } from '@rw/core/contract/papers'
import type { SaveStudyBookBody } from '@rw/core/contract/study'
import { conceptsApi, papersApi, studyApi, STUDY_STATES, type StudyBook, type StudyState } from './api'
import { Icon } from './icons'
import { shown, t } from './i18n'
import { forgetKept, useKept } from './keptEdit'
import { mergeFields, mergeRows } from './mergeEdit'
import { Button, IconButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { LinkChip } from './parts/LinkChip'
import { ListArea } from './parts/ListArea'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { isNextKey, LinePreview } from './StudyParts'
import { startTalk } from './studyData'
import { conceptId, parseOutline, shortNames, withOwn, type NoteName } from './studyModel'

/** 공부의 창 (명세 181): 주제 추가 · 이름과 날짜 수정, 목차 적기 · 수정, 참고 자료 추가. Esc · 취소로 닫아도 고치던 칸이 남는다 (keptEdit.ts) */

const said = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 창이 열린 동안 다른 곳에서도 고친 칸: 한 번 더 저장을 눌러야 내 것으로 바꾼다 */
const clashSays = (what: string[]) => t(`그사이 다른 곳에서도 고쳤습니다: ${what.join(' · ')}. 다시 저장하면 그 부분은 내가 적은 것으로 바뀝니다.`, `Also changed elsewhere meanwhile: ${what.join(' · ')}. Save again to replace that part with yours.`)

/** 목차를 글로: 한 줄에 장 하나, #으로 시작하면 과목 */
const OutlineArea = ({ value, onChange }: { value: string; onChange(v: string): void }) => (
  <label className="field"><span>{t('목차 (한 줄에 장 하나, #으로 시작하면 과목)', 'Outline (one chapter per line, # starts a part)')}</span><textarea rows={9} value={value} onChange={(e) => onChange(e.target.value)} /></label>)

/** 주제 추가 (명세 181 PR 2): 이름을 적고 에이전트와 정하거나 직접 적는다. concept = 이 주제가 시작된 개념노트 */
export function NewTopicDialog({ concept, onClose, onDone }: { concept?: { id: string; title: string }; onClose(): void; onDone(id: string): void }) {
  const client = useQueryClient()
  const scope = `study-topic:${concept ? `_${concept.id}` : ''}`
  const [title, setTitle] = useKept(scope, 'title', concept?.title ?? '')
  const [writing, setWriting] = useState(false), [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (writing) return <TopicDialog fresh={{ scope, title: concept?.title ?? '' }} onClose={onClose} onDone={onDone} />
  const talk = async () => {
    setBusy(true); setError(null)
    try { await startTalk(client, { title: title.trim(), ...(concept && { concept: concept.id }) }); forgetKept(scope); onClose() } catch (e) { setError(said(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('주제 추가', 'Add topic')} ui="주제 추가" onClose={onClose} footer={<>
      {error && <span className="st-err">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button disabled={busy} data-ui="직접 적기" onClick={() => setWriting(true)}>{t('직접 적기', 'Write it myself')}</Button>
      <Button primary disabled={busy || !title.trim()} data-ui="에이전트와 정하기" onClick={() => void talk()}>{t('에이전트와 정하기', 'Set it up with an agent')}</Button>
    </>}>
      <div className="st-form">
        <label className="field"><span>{t('무엇을 공부하나요?', 'What will you study?')}</span><input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && title.trim() && !busy) void talk() }} /></label>
        <p className="muted st-form-hint">{t('시험 하나, 강좌 하나, 연구하다 막힌 개념 하나가 주제 하나입니다.', 'One topic is one exam, one course, or one concept you got stuck on.')}</p>
      </div>
    </Dialog>
  )
}

const topicFields = (b?: StudyBook) => ({ title: b?.title ?? '', summary: b?.summary ?? '', date: b?.due?.date ?? '', dueName: b?.due?.name ?? '' })
const FIELD_NAME = { title: t('이름', 'Name'), summary: t('한 줄 설명', 'Description'), date: t('끝낼 날', 'Finish by'), dueName: t('끝낼 날', 'Finish by') }

/** 새 주제(직접 적기)와 있는 주제의 이름 · 한 줄 설명 · 끝낼 날 */
export function TopicDialog({ book, fresh, onClose, onDone }: { book?: StudyBook; /** 새 주제: 앞 창에서 적은 이름을 잇는다 */ fresh?: { scope: string; title: string }; onClose(): void; onDone(id: string, saved?: StudyBook): void }) {
  const scope = fresh?.scope ?? `study-topic:${book?.id ?? ''}`
  // 창이 연 때의 값: 저장할 때 그사이 바뀐 것과 견준다
  const [opened] = useState(() => topicFields(book))
  const [title, setTitle] = useKept(scope, 'title', book ? opened.title : fresh?.title ?? '')
  const [summary, setSummary] = useKept(scope, 'summary', opened.summary)
  const [date, setDate] = useKept(scope, 'date', opened.date)
  const [dueName, setDueName] = useKept(scope, 'dueName', opened.dueName)
  const [warned, setWarned] = useState('')
  const [outline, setOutline] = useKept(scope, 'outline', '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async () => {
    setBusy(true); setError(null)
    const due = date ? { date, ...(dueName.trim() && { name: dueName.trim() }) } : null
    try {
      let saved: StudyBook | undefined
      if (book) {
        const now = await studyApi.get(book.id)
        const { value: v, changed, clash } = mergeFields(opened, { title: title.trim(), summary: summary.trim(), date, dueName: date ? dueName.trim() : '' }, topicFields(now))
        const says = clash.length ? clashSays([...new Set(clash.map((k) => FIELD_NAME[k]))]) : ''
        if (says && says !== warned) { setWarned(says); setError(says); setBusy(false); return }
        const dueToo = changed.date !== undefined || changed.dueName !== undefined
        saved = await studyApi.save(book.id, { ...(changed.title !== undefined && { title: v.title }), ...(changed.summary !== undefined && { summary: v.summary }), ...(dueToo && { due: v.date ? { date: v.date, ...(v.dueName && { name: v.dueName }) } : null }), baseHash: now.hash })
      }
      const id = book?.id ?? (await studyApi.create({ title, ...(summary.trim() && { summary }), ...(due && { due }), chapters: parseOutline(outline) })).id
      forgetKept(scope)
      onDone(id, saved)
    } catch (e) { setError(said(e)); setBusy(false) }
  }
  return (
    <Dialog title={book ? t('주제 수정', 'Edit topic') : t('주제 추가', 'Add topic')} ui="공부 주제 고치기" wide onClose={onClose} footer={<>
      {error && <span className="st-err">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !title.trim()} onClick={() => void save()}>{book ? t('저장', 'Save') : t('추가', 'Add')}</Button>
    </>}>
      <div className="st-form">
        <label className="field"><span>{t('이름', 'Name')}</span><input value={title} maxLength={200} placeholder={t('시험 하나, 강좌 하나, 연구하다 막힌 개념 하나', 'One exam, one course, or one concept')} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="field"><span>{t('한 줄 설명 (선택)', 'One-line description (optional)')}</span><input value={summary} maxLength={300} onChange={(e) => setSummary(e.target.value)} /></label>
        <div className="st-form-row">
          <label className="field st-src"><span>{t('끝낼 날 (선택)', 'Finish by (optional)')}</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field st-src"><span>{t('그날의 이름 (선택)', 'Name of that day (optional)')}</span><input value={dueName} maxLength={40} placeholder={t('시험일', 'Exam day')} onChange={(e) => setDueName(e.target.value)} /></label>
        </div>
        {!book && <OutlineArea value={outline} onChange={setOutline} />}
      </div>
    </Dialog>
  )
}

interface ReadDraft { key?: string; at?: string; text?: string; url?: string; done?: boolean; label?: string }
interface Draft { was?: number; title: string; group: string; state: StudyState; goals: string[]; read: ReadDraft[]; concepts: { id: string; done: boolean }[]; todo: { text: string; done: boolean }[]; open: boolean }
type ChaptersIn = NonNullable<SaveStudyBookBody['chapters']>

const draftsOf = (book: StudyBook): Draft[] => book.chapters.map((c, was) => ({
  was, title: c.title, group: c.group ?? '', state: c.state, goals: c.goals,
  read: c.read.map((r) => ({ ...(r.key && { key: r.key, label: r.label }), ...(r.at && { at: r.at }), ...(r.text && { text: r.text }), ...(r.url && { url: r.url }), done: r.done })),
  concepts: c.concepts.map((n) => ({ id: n.id, done: n.done })), todo: c.do.map((d) => ({ text: d.text, done: d.done })), open: false,
}))
type PlanRow = Omit<Draft, 'was' | 'open'>
/** 합칠 칸만: 차례와 펼침은 뺀다 */
const planRow = (r: Partial<Draft> & { title: string }): PlanRow => ({ title: r.title, group: r.group ?? '', state: r.state ?? '아직', goals: r.goals ?? [], read: r.read ?? [], concepts: r.concepts ?? [], todo: r.todo ?? [] })
const bodyOf = (rows: Draft[]): ChaptersIn => rows.map((r) => ({ ...(r.was !== undefined && { was: r.was }), title: r.title, ...(r.group.trim() && { group: r.group.trim() }), state: r.state, goals: r.goals.map((g) => g.trim()).filter(Boolean),
  // 이름 없이 주소만 적은 것은 주소를 이름으로 쓴다
  read: r.read.filter((x) => x.key || x.text?.trim() || x.url?.trim()).map(({ label: _, ...x }) => ({ ...x, ...(x.at !== undefined && { at: x.at.trim() }), ...(!x.key && { text: x.text?.trim() || x.url?.trim() }), ...(x.url !== undefined && { url: x.url.trim() }) })),
  concepts: r.concepts, do: r.todo.filter((d) => d.text.trim()).map((d) => ({ text: d.text.trim(), done: d.done })) }))

/** 한 줄에 하나인 목록(학습 목표 · 할 일): 줄마다 밑줄 입력란과 ×, 끝에 「＋」 한 줄. Enter는 다음 항목을 연다 (isNextKey) */
function Lines({ items, label, placeholder, onChange }: { items: string[]; label: string; placeholder: string; onChange(next: string[]): void }) {
  const [focus, setFocus] = useState<number | null>(null)
  return (
    <div className="st-lines">
      {items.map((v, k) => (
        <div key={k} className="st-line">
          <ListArea className="st-plain" grow rows={1} maxLength={STUDY_TEXT_MAX} rid={LIBRARY_RID} aria-label={label} placeholder={placeholder} value={v} autoFocus={focus === k}
            onText={(text) => onChange(items.map((x, j) => (j === k ? text : x)))}
            onKeyDown={(e) => { if (isNextKey(e)) { e.preventDefault(); onChange([...items.slice(0, k + 1), '', ...items.slice(k + 1)]); setFocus(k + 1) } }} />
          <IconButton sm data-tip={t('제거', 'Remove')} aria-label={t('제거', 'Remove')} onClick={() => onChange(items.filter((_, j) => j !== k))}>{Icon.x}</IconButton>
        </div>
      ))}
      <button className="st-more" onClick={() => { onChange([...items, '']); setFocus(items.length) }}>＋ {label}</button>
    </div>
  )
}


/** 목차 고치기. 장이 없으면 글로 한꺼번에 적고, 있으면 장마다 고친다. 있던 장의 진도와 공부한 날은 그대로다 */
export function OutlineDialog({ book, onClose, onDone }: { book: StudyBook; onClose(): void; onDone(saved: StudyBook): void }) {
  // 창이 연 때의 목차: 저장할 때 그사이 바뀐 것과 합친다
  const [opened] = useState(() => draftsOf(book))
  const scope = `study-outline:${book.id}`, fresh = opened.length === 0
  const [text, setText] = useKept(scope, 'text', '')
  const [rows, setRows] = useKept<Draft[]>(scope, 'rows', opened)
  const [warned, setWarned] = useState('')
  const [listed, setListed] = useState<NoteName[]>([])
  // 지식의 목록에는 공부 노트가 없다: 이 주제의 것은 주제에서 더한다 (명세 175)
  const ids = withOwn(book, listed), planned = new Map(book.chapters.flatMap((c) => c.concepts).map((c) => [c.id, c]))
  const [papers, setPapers] = useState<{ key: string; label: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const groupList = useId(), groups = [...new Set(rows.map((r) => r.group).filter(Boolean))]
  useEffect(() => {
    if (fresh) return
    conceptsApi.list({ showEmpty: true, limit: 2000 }).then((r) => setListed(r.items.map((x) => ({ id: x.id, title: x.title })))).catch(() => {})
    papersApi.list().then((r) => setPapers(r.papers.map((p) => ({ key: p.key, label: paperLabel(p) })))).catch(() => {})
  }, [fresh])
  const titleOf = (id: string) => ids.find((c) => c.id === id)?.title ?? planned.get(id)?.title ?? conceptBaseName(id)
  const set = (i: number, patch: Partial<Draft>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  const setRead = (i: number, k: number, patch: Partial<ReadDraft>) => set(i, { read: rows[i]!.read.map((r, j) => (j === k ? { ...r, ...patch } : r)) })
  const move = (i: number, by: number) => setRows((rs) => { const next = [...rs]; next.splice(i + by, 0, ...next.splice(i, 1)); return next })
  const save = async () => {
    setBusy(true); setError(null)
    try {
      const now = await studyApi.get(book.id)
      const mine = fresh ? parseOutline(text).map((c) => ({ row: planRow({ ...c, group: c.group ?? '' }) })) : rows.map((r) => ({ ...(r.was !== undefined && { was: r.was }), row: planRow(r) }))
      const m = mergeRows(opened.map(planRow), mine, draftsOf(now).map(planRow), (r) => r.title)
      const says = m.clash.length ? clashSays(m.clash.map((x) => `「${x}」`)) : ''
      if (says && says !== warned) { setWarned(says); setError(says); setBusy(false); return }
      const saved = await studyApi.save(book.id, { baseHash: now.hash, chapters: bodyOf(m.rows.map(({ row, at }) => ({ ...row, open: false, ...(at !== undefined && { was: at }) }))) })
      forgetKept(scope)
      onDone(saved)
    } catch (e) { setError(said(e)); setBusy(false) }
  }
  const count = (r: Draft) => [
    [t('목표', 'goals'), r.goals.filter((g) => g.trim()).length], [t('읽을 것', 'reading'), r.read.filter((x) => !studyOutput(x.url)).length],
    [t('공부 노트와 작업물', 'notes and outputs'), r.concepts.length + r.read.filter((x) => studyOutput(x.url)).length], [t('할 일', 'to do'), r.todo.filter((d) => d.text.trim()).length],
  ].filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ')
  return (
    <Dialog title={fresh ? t('목차 적기', 'Write the outline') : t('목차 수정', 'Edit the outline')} ui="목차 고치기" wide onClose={onClose} footer={<>
      {error && <span className="st-err">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || (fresh && !parseOutline(text).length)} onClick={() => void save()}>{t('저장', 'Save')}</Button>
    </>}>
      {fresh ? <OutlineArea value={text} onChange={setText} /> : <>
        <datalist id={groupList}>{groups.map((g) => <option key={g} value={g} />)}</datalist>
        <div className="st-chapters"><div className="st-chapters-h"><span>{t('장', 'Chapters')} {rows.length}</span><Button onClick={() => setRows((rs) => [...rs, { title: '', group: rs.at(-1)?.group ?? '', state: '아직', goals: [], read: [], concepts: [], todo: [], open: false }])}>＋ {t('장', 'Chapter')}</Button></div>
          <div className="st-edit-rows">{rows.map((r, i) => (
            <div key={i} className={`st-edit-row${r.open ? ' open' : ''}`} data-ui="장 고치기 줄">
              <IconButton sm className="st-fold" aria-expanded={r.open} data-tip={r.open ? t('접기', 'Collapse') : t('펼치기', 'Expand')} aria-label={r.open ? t('접기', 'Collapse') : t('펼치기', 'Expand')} onClick={() => set(i, { open: !r.open })}>{Icon.fold}</IconButton>
              <span className="st-no">{i + 1}</span>
              <input className="st-edit-title" autoFocus={!r.title && i === rows.length - 1} aria-label={t('장 제목', 'Chapter title')} placeholder={t('장 제목', 'Chapter title')} value={r.title} onChange={(e) => set(i, { title: e.target.value })} />
              <Segmented small role="group" aria-label={t('상태', 'State')}>{STUDY_STATES.map((s) => <button key={s} className={r.state === s ? 'on' : ''} aria-pressed={r.state === s} onClick={() => set(i, { state: s })}>{shown(s)}</button>)}</Segmented>
              <IconButton sm data-tip={t('장 제거', 'Remove chapter')} aria-label={t('장 제거', 'Remove chapter')} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>{Icon.x}</IconButton>
              {!r.open && count(r) && <button className="st-edit-sum" onClick={() => set(i, { open: true })}>{count(r)}</button>}
              {r.open && <div className="st-edit-plan">
                <label className="field st-part-wide"><span>{t('과목 (선택)', 'Part (optional)')}</span><input list={groupList} value={r.group} maxLength={80} placeholder={t('같은 과목끼리 묶입니다', 'Groups chapters')} onChange={(e) => set(i, { group: e.target.value })} /></label>
                <section className="st-part st-part-wide">
                  <h4 className="st-cap">{t('학습 목표', 'Learning goals')}</h4>
                  <Lines items={r.goals} label={t('학습 목표', 'Goal')} placeholder={t('이 장을 마치면 할 수 있어야 하는 것', 'What you should be able to do after this')} onChange={(goals) => set(i, { goals })} />
                </section>
                <section className="st-part">
                  <h4 className="st-cap">{t('읽을 것', 'Reading')}</h4>
                  <div className="st-lines">
                    {r.read.map((x, k) => !studyOutput(x.url) && (
                      <div key={k} className="st-line st-read-line">
                        {studyNote(x.url) ? <span className="st-read-name" title={x.text}><LinePreview text={x.text ?? ''} /></span> : x.key
                          ? <span className="st-read-name" title={x.key}>{x.label ?? papers.find((p) => p.key === x.key)?.label.split(' — ')[0] ?? x.key}</span>
                          : <input className="st-plain" aria-label={t('이름', 'Name')} placeholder={t('이름 (영상 · 코드 등)', 'Name (video, code …)')} value={x.text ?? ''} onChange={(e) => setRead(i, k, { text: e.target.value })} />}
                        {studyNote(x.url) ? <span className="st-none">{t('노트', 'Note')}</span> : x.key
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
                  <h4 className="st-cap">{t('공부 노트와 작업물', 'Study notes and outputs')}</h4>
                  <div className="st-chips">
                    {r.concepts.map((n) => (
                      <LinkChip key={n.id} kind={ids.some((c) => c.id === n.id && c.studying) ? 'draft' : 'concept'} missing={!ids.some((c) => c.id === n.id) && planned.get(n.id)?.missing !== false} removeName={titleOf(n.id)}
                        onRemove={() => set(i, { concepts: r.concepts.filter((x) => x.id !== n.id) })}>{titleOf(n.id)}</LinkChip>
                    ))}
                    {r.read.map((x, k) => studyOutput(x.url) && <LinkChip key={`o${k}`} path={x.text ?? ''} removeName={x.text} onRemove={() => set(i, { read: r.read.filter((_, j) => j !== k) })}>{x.text}</LinkChip>)}
                  </div>
                  <div className="st-adds">
                    <Select quiet className="st-pick" value="" aria-label={t('노트 추가', 'Add a note')} onChange={(e) => e.target.value && set(i, { concepts: [...r.concepts, { id: e.target.value, done: false }] })}>
                      <option value="">{t('＋ 있는 노트…', '＋ Existing note…')}</option>
                      {ids.filter((c) => !r.concepts.some((x) => x.id === c.id)).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                    </Select>
                    <input className="st-plain st-new-note" aria-label={t('만들 노트 이름','Name of a note to write')} placeholder={t('＋ 만들 노트 (Enter)', '＋ Note to write (Enter)')}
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
        </div>
      </>}
    </Dialog>
  )
}

const paperLabel = (p: PaperRow) => `${shortNames(p.authors)} ${p.year ?? ''} — ${p.title}`.trim()
const FROM = ['library', 'file', 'url'] as const
const FROM_NAME = { library: t('라이브러리', 'Library'), file: t('파일', 'File'), url: t('주소', 'URL') }
/** 라이브러리에서 고를 때 한 번에 보이는 수 */
const FOUND = 8

/** 참고 자료 추가 (명세 181): 자료의 정본은 라이브러리에 한 번만 있고, 여기서는 잇는다. 파일은 라이브러리에 넣은 뒤 잇는다 */
export function RefDialog({ book, papers, onClose, onAdd }: { book: StudyBook; papers: PaperRow[]; onClose(): void; onAdd(r: { key?: string; text?: string; url?: string; use?: string }): Promise<boolean> }) {
  const [from, setFrom] = useState<(typeof FROM)[number]>('library')
  const [q, setQ] = useState(''), [key, setKey] = useState(''), [file, setFile] = useState<File | null>(null), [paperId, setPaperId] = useState('')
  const [text, setText] = useState(''), [url, setUrl] = useState(''), [use, setUse] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const free = papers.filter((p) => !book.refs.some((r) => r.key === p.key)), words = q.trim().toLowerCase()
  const found = free.filter((p) => !words || `${paperLabel(p)} ${p.key}`.toLowerCase().includes(words)).sort((a, b) => b.added - a.added)
  const ready = from === 'library' ? !!key : from === 'file' ? !!file : !!url.trim()
  const add = async () => {
    setBusy(true); setError(null)
    try {
      const got = from === 'library' ? { key } : from === 'file' ? { key: (await papersApi.upload(file!, paperId.trim() || undefined)).key } : { ...(text.trim() && { text: text.trim() }), url: url.trim() }
      if (from === 'file' && book.refs.some((r) => r.key === got.key)) { setError(t('이미 이 주제에 있는 자료입니다.', 'This topic already has that reference.')); setBusy(false); return }
      if (!await onAdd({ ...got, ...(use && { use }) })) setBusy(false)
    } catch (e) { setError(said(e)); setBusy(false) }
  }
  return (
    <Dialog title={t('자료 추가', 'Add reference')} ui="자료 추가" wide onClose={onClose} footer={<>
      {error && <span className="st-err">{error}</span>}
      <Button onClick={onClose}>{t('취소', 'Cancel')}</Button>
      <Button primary disabled={busy || !ready} onClick={() => void add()}>{t('추가', 'Add')}</Button>
    </>}>
      <div className="st-form">
        <Segmented role="group" aria-label={t('자료의 자리', 'Where it is')}>{FROM.map((f) => <button key={f} className={from === f ? 'on' : ''} aria-pressed={from === f} onClick={() => { setFrom(f); setError(null) }}>{FROM_NAME[f]}</button>)}</Segmented>
        {from === 'library' && <>
          <label className="field"><span>{t('라이브러리에서 찾기', 'Search the library')}</span><input type="search" value={q} placeholder={t('저자 · 연도 · 제목', 'Author, year or title')} onChange={(e) => { setQ(e.target.value); setKey('') }} /></label>
          <div className="st-found" role="radiogroup" aria-label={t('찾은 자료', 'Matches')}>{found.slice(0, FOUND).map((p) => <button key={p.key} type="button" role="radio" aria-checked={key === p.key} className={key === p.key ? 'on' : ''} title={p.title} onClick={() => setKey(p.key)}><span className="st-title">{paperLabel(p)}</span></button>)}
            {found.length === 0 ? <p className="st-none">{t('맞는 자료가 없습니다.', 'No matches.')}</p> : found.length > FOUND && <p className="st-none">{t(`${found.length - FOUND}개가 더 있습니다. 찾는 말을 적으면 줄어듭니다.`, `${found.length - FOUND} more. Type to narrow down.`)}</p>}</div></>}
        {from === 'file' && <>
          <label className="field"><span>{t('PDF 파일', 'PDF file')}</span><input type="file" accept=".pdf,application/pdf" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setError(null) }} /></label>
          <label className="field"><span>{t('arXiv 번호나 DOI (찾지 못할 때만)', 'arXiv ID or DOI (only if not found)')}</span><input value={paperId} onChange={(e) => setPaperId(e.target.value)} /></label></>}
        {from === 'url' && <>
          <label className="field"><span>{t('주소', 'URL')}</span><input type="url" value={url} placeholder="https://" onChange={(e) => setUrl(e.target.value)} /></label>
          <label className="field"><span>{t('이름 (선택)', 'Name (optional)')}</span><input value={text} placeholder={t('강의 영상 · 글 · 코드', 'Lecture video, article, code')} onChange={(e) => setText(e.target.value)} /></label></>}
        <label className="field"><span>{t('쓰임 (선택)', 'Use (optional)')}</span><Select value={use} onChange={(e) => setUse(e.target.value)}><option value="">{t('정하지 않음', 'Not set')}</option>{STUDY_REF_USES.map((u) => <option key={u} value={u}>{shown(u)}</option>)}</Select></label>
      </div>
    </Dialog>
  )
}
