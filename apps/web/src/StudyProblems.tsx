import { useState } from 'react'
import { LIBRARY_RID } from '@rw/core'
import { SCREEN_CHOICES_MAX } from '@rw/core/contract/screenCard'
import type { AddStudyProblemsBody, StudyProblem, StudyProblemIn, StudyProblems, StudySet } from '@rw/core/contract/studyProblems'
import { askConfirm, askText } from './askText'
import { studyApi, type StudyBook } from './api'
import { t } from './i18n'
import { forgetKept, useKept } from './keptEdit'
import { TitleText } from './parts/cardParts'
import { Button, TextButton } from './parts/Button'
import { Dialog } from './parts/Dialog'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { ListArea } from './parts/ListArea'
import { Segmented } from './parts/Segmented'
import { Select } from './parts/Select'
import { RefsField } from './RefsField'
import { refsOf, type RefsValue } from './refText'
import { Sec } from './StudyParts'
import { chapterTag, dayName, groupsOf, scoreOf, studiedAgo } from './studyModel'
import { kindName, reviewRun, solveRun, type Run } from './StudySolve'

/** 주제의 「문제와 복습」과 장의 「문제」 (명세 181 PR 4). 푸는 화면은 StudySolve.tsx, 저장은 서버 studyProblems.ts */

export interface ProblemActs {
  data: StudyProblems | null
  error: string | null
  busy: boolean
  /** 푸는 화면을 연다 */
  start(run: Run): void
  /** 문제를 더하는 창. chapter = 그 장의 문제 */
  add(chapter?: number): void
  edit(p: StudyProblem): void
  /** 문제 파일을 고친다. 실패하면 알리고 거짓 */
  change(f: () => Promise<StudyProblems>): Promise<boolean>
  /** 에이전트에게 부탁할 글을 대화에 적어 연다 */
  ask(chapter?: number): void
}

const byName = (s: StudySet) => (s.by === '에이전트' ? t('에이전트가 냄', 'By an agent') : t('직접 추가', 'Added by you'))
const lastOn = (l: StudyProblem[]) => l.flatMap((p) => p.on ?? []).sort().at(-1)

export const problemMenu = (book: StudyBook, acts: ProblemActs) => (p: StudyProblem): MoreItem[] => [
  { label: t('문제 수정', 'Edit problem'), onClick: () => acts.edit(p) },
  { label: t('문제 삭제', 'Delete problem'), onClick: () => void askConfirm({ title: t('이 문제를 삭제할까요?', 'Delete this problem?'), hint: t('푼 기록도 함께 지웁니다.', 'Its results are deleted too.'), ok: t('삭제', 'Delete'), danger: true }).then((ok) => { if (ok) void acts.change(() => studyApi.dropProblem(book.id, p.id)) }) },
]

/** 묶음 하나의 줄: 이름 · 누가 냈나 · 마지막 날, 결과, 풀기 */
function SetRow({ book, set, list, acts, menu }: { book: StudyBook; set: StudySet; list: StudyProblem[]; acts: ProblemActs; menu?: boolean }) {
  const on = lastOn(list)
  const rename = async () => { const title = await askText({ title: t('묶음 이름', 'Name of the set'), initial: set.title, ok: t('저장', 'Save') }); if (title?.trim()) await acts.change(() => studyApi.renameSet(book.id, set.id, title.trim())) }
  const drop = async () => { if (await askConfirm({ title: t(`「${set.title}」을 삭제할까요?`, `Delete "${set.title}"?`), hint: t(`문제 ${list.length}개와 푼 기록을 함께 지웁니다.`, `${list.length} problems and their results are deleted.`), ok: t('삭제', 'Delete'), danger: true })) await acts.change(() => studyApi.dropSet(book.id, set.id)) }
  return (
    <div className="st-q-row" data-ui="문제 묶음 줄" data-ui-item={set.title}>
      <span className="st-ref-name"><span title={set.title}>{set.title}</span><small>{[byName(set), t(`${list.length}문항`, `${list.length} problems`), on && dayName(on)].filter(Boolean).join(' · ')}</small></span>
      <em>{scoreOf(list)}</em>
      <Button sm data-ui="문제 풀기 시작" onClick={() => acts.start(solveRun(acts.data!, set.title, list, set.id))}>{on ? t('다시 풀기', 'Try again') : t('풀기', 'Solve')}</Button>
      {menu && set.id && <MoreMenu ui="문제 묶음 메뉴" items={[{ label: t('이름 수정', 'Rename'), onClick: () => void rename() }, { label: t('묶음 삭제', 'Delete set'), onClick: () => void drop() }]} />}
    </div>)
}

/** 오늘 복습에서 먼저 보이는 줄 수 */
const DUE = 5
export function ProblemsView({ book, acts, name }: { book: StudyBook; acts: ProblemActs; name: string }) {
  const [all, setAll] = useState(false), groups = groupsOf(book.chapters), d = acts.data
  const tag = (chapter: number | undefined) => (chapter === undefined ? '' : chapterTag(groups, chapter))
  const head = <div className="st-view-h"><div>{name && <h2>{name}</h2>}</div><span>
    <Button sm data-ui="문제 부탁" onClick={() => acts.ask()}>{t('에이전트에게 부탁', 'Ask an agent')}</Button><Button sm data-ui="문제 더하기" disabled={!d} onClick={() => acts.add()}>{t('문제 추가', 'Add problem')}</Button></span></div>
  if (!d) return <div className="st-detail">{head}<p className="st-none">{acts.error ?? t('읽는 중…', 'Reading…')}</p></div>
  const wrong = d.problems.filter((p) => p.right === false)
  return (
    <div className="st-detail" data-ui="문제와 복습">
      {head}
      <Sec ui="오늘 복습" name={t('오늘 복습', 'Today’s review')} n={d.review.length || ''} act={d.review.length > 0 && <Button sm data-ui="복습 시작" onClick={() => acts.start(reviewRun(d))}>{t('복습 시작', 'Start review')}</Button>}>
        {d.review.length ? <div>{(all ? d.review : d.review.slice(0, DUE)).map((x) => <div key={`${x.kind}/${x.id}`} className="st-q-row" data-ui="오늘 복습 줄" data-ui-item={x.title}><span className="st-ref-name"><span title={x.title}><TitleText text={x.title} /></span><small>{[kindName(x.kind), tag(x.chapter)].filter(Boolean).join(' · ')}</small></span>
          {x.last && <em>{x.missed ? (x.kind === 'note' ? t(`${studiedAgo(x.last)} 모름`, `forgotten ${studiedAgo(x.last)}`) : t(`${studiedAgo(x.last)} 틀림`, `wrong ${studiedAgo(x.last)}`)) : t(`${studiedAgo(x.last)} 공부`, `studied ${studiedAgo(x.last)}`)}</em>}</div>)}
          {d.review.length > DUE && <TextButton sm muted onClick={() => setAll(!all)}>{all ? t('접기', 'Show less') : t(`${d.review.length - DUE}개 더 보기`, `${d.review.length - DUE} more`)}</TextButton>}</div>
          : <p className="st-none">{t('오늘 복습할 것이 없습니다. 장을 마치거나 문제를 풀면 날짜에 맞춰 나옵니다.', 'Nothing to review today. Finish a chapter or solve problems and they come back on schedule.')}</p>}</Sec>
      <Sec ui="문제 묶음" name={t('문제 묶음', 'Problem sets')} n={d.sets.length || ''}>
        {d.sets.length ? <div>{d.sets.map((s) => <SetRow key={s.id} book={book} set={s} list={d.problems.filter((p) => p.set === s.id)} acts={acts} menu />)}</div>
          : <p className="st-none">{t('기출이나 과제를 더하거나, 에이전트에게 문제를 부탁합니다.', 'Add past exam or homework problems, or ask an agent for some.')}</p>}</Sec>
      {wrong.length > 0 && <Sec ui="틀린 문제" name={t('틀린 문제', 'Wrong answers')} n={wrong.length} act={<Button sm data-ui="틀린 문제 모두 풀기" onClick={() => acts.start(solveRun(d, t('틀린 문제', 'Wrong answers'), wrong))}>{t('모두 풀기', 'Solve all')}</Button>}>
        <div>{wrong.map((p) => <div key={p.id} className="st-q-row" data-ui="틀린 문제 줄" data-ui-item={p.q}><span className="st-ref-name"><span title={p.q}><TitleText text={p.q} /></span><small>{[tag(p.chapter), t(`${p.wrong}번 틀림`, `wrong ${p.wrong} time${p.wrong > 1 ? 's' : ''}`)].filter(Boolean).join(' · ')}</small></span>
          <Button sm onClick={() => acts.start(solveRun(d, t('틀린 문제', 'Wrong answers'), [p]))}>{t('풀기', 'Solve')}</Button></div>)}</div></Sec>}
    </div>)
}

/** 장의 「문제」: 그 장의 문제만 묶음마다 */
export function ChapterProblems({ book, at, acts }: { book: StudyBook; at: number; acts: ProblemActs }) {
  const d = acts.data, mine = d?.problems.filter((p) => p.chapter === at) ?? []
  return (
    <Sec ui="장 문제" name={t('문제', 'Problems')} n={mine.length || ''} add={t('문제 추가', 'Add problem')} onAdd={() => acts.add(at)}>
      {mine.length ? <div>{d!.sets.map((s) => ({ s, l: mine.filter((p) => p.set === s.id) })).filter((x) => x.l.length).map(({ s, l }) => <SetRow key={s.id} book={book} set={s} list={l} acts={acts} />)}</div>
        : <p className="st-none">{acts.error ?? t('이 장을 공부한 뒤 확인할 문제가 없습니다.', 'No problems to check this chapter with yet.')} <TextButton data-ui="장 문제 부탁" onClick={() => acts.ask(at)}>{t('에이전트에게 부탁', 'Ask an agent')}</TextButton></p>}</Sec>)
}

interface Draft { set: string; newSet: string; chapter: string; q: string; pick: boolean; choices: string[]; right: number; answer: string; why: string; refs: RefsValue }
const NEW = '+'
const said = (e: unknown) => (e instanceof Error ? e.message : String(e))
const blank = (set: string, chapter?: number): Draft => ({ set, newSet: '', chapter: chapter === undefined ? '' : String(chapter), q: '', pick: true, choices: ['', '', '', ''], right: -1, answer: '', why: '', refs: { list: [], typed: '' } })
const draftOf = (p: StudyProblem): Draft => ({ set: p.set || NEW, newSet: '', chapter: p.chapter === undefined ? '' : String(p.chapter), q: p.q, pick: !!p.choices, choices: p.choices ?? ['', '', '', ''], right: p.choices ? Number(p.answer) - 1 : -1, answer: p.choices ? '' : p.answer, why: p.why ?? '', refs: { list: p.sources, typed: '' } })

/** 적은 것을 저장할 모양으로. 아직 저장할 수 없으면 까닭 */
export function problemIn(d: Draft): StudyProblemIn | string {
  const q = d.q.trim(), choices = d.choices.map((x) => x.trim()), kept = choices.filter(Boolean), sources = refsOf(d.refs)
  const rest = { ...(d.why.trim() && { why: d.why.trim() }), ...(sources.length && { sources }), ...(d.chapter !== '' && { chapter: Number(d.chapter) }) }
  if (!q) return t('문제를 적어 주세요.', 'Write the question.')
  if (!d.pick) return d.answer.trim() ? { q, answer: d.answer.trim(), ...rest } : t('모범 답을 적어 주세요.', 'Write a model answer.')
  if (kept.length < 2) return t('선택지를 둘 이상 적어 주세요.', 'Write at least two choices.')
  if (!choices[d.right]) return t('정답인 선택지를 골라 주세요.', 'Mark the right choice.')
  return { q, choices: kept, answer: String(choices.slice(0, d.right + 1).filter(Boolean).length), ...rest }
}

/** 문제 추가 · 수정. 닫아도 적던 글이 남는다 (keptEdit.ts) */
export function ProblemDialog({ book, data, problem, chapter, onClose, onSaved }: { book: StudyBook; data: StudyProblems; problem?: StudyProblem; chapter?: number; onClose(): void; onSaved(d: StudyProblems): void }) {
  const mine = data.sets.filter((s) => s.id && s.by === '사용자'), scope = `study-problem:${book.id}/${problem?.id ?? `+${chapter ?? ''}`}`
  const [d, setD] = useKept<Draft>(scope, 'draft', problem ? draftOf(problem) : blank(mine.at(-1)?.id ?? NEW, chapter))
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [added, setAdded] = useState(0)
  const put = (x: Partial<Draft>) => setD((o) => ({ ...o, ...x })), groups = groupsOf(book.chapters)
  // 창을 닫아 둔 사이에 지운 묶음을 가리키면 새 묶음으로 본다
  const known = data.sets.some((s) => s.id && s.id === d.set), pickSet = known ? d.set : NEW
  const save = async (more: boolean) => {
    const p = problemIn(d)
    if (typeof p === 'string') return setError(p)
    if (!known && !d.newSet.trim()) return setError(t('묶음의 이름을 적어 주세요.', 'Name the set.'))
    const set: AddStudyProblemsBody['set'] = known ? { id: d.set } : { title: d.newSet.trim() }
    setBusy(true); setError(null)
    try {
      const got = problem ? undefined : await studyApi.addProblems(book.id, { set, problems: [p] })
      onSaved(got?.problems ?? await studyApi.saveProblem(book.id, problem!.id, { set, problem: p }))
      if (!more) { forgetKept(scope); onClose(); return }
      setAdded((n) => n + 1)
      setD({ ...blank(got?.set.id ?? d.set), chapter: d.chapter, pick: d.pick })
    } catch (e) { setError(said(e)) }
    setBusy(false)
  }
  return (
    <Dialog title={problem ? t('문제 수정', 'Edit problem') : t('문제 추가', 'Add problem')} ui="문제 고치는" wide onClose={onClose} footer={<>
      {error ? <span className="st-err" role="alert">{error}</span> : added > 0 && <span className="muted st-said">{t(`${added}개를 추가했습니다.`, `${added} added.`)}</span>}
      <Button onClick={onClose}>{added ? t('닫기', 'Close') : t('취소', 'Cancel')}</Button>
      {!problem && <Button disabled={busy} data-ui="문제 이어 더하기" onClick={() => void save(true)}>{t('추가하고 계속', 'Add and continue')}</Button>}
      <Button primary disabled={busy} data-ui="문제 저장" onClick={() => void save(false)}>{problem ? t('저장', 'Save') : t('추가', 'Add')}</Button>
    </>}>
      <div className="st-form">
        <div className="st-form-row">
          <label className="field st-src"><span>{t('묶음', 'Set')}</span><Select value={pickSet} onChange={(e) => put({ set: e.target.value })}>{data.sets.filter((s) => s.id).map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}<option value={NEW}>{t('새 묶음', 'New set')}</option></Select></label>
          {!known && <label className="field st-src"><span>{t('묶음 이름', 'Name of the set')}</span><input value={d.newSet} maxLength={120} placeholder={t('2026년 1회 기출', 'Past exam, 2026')} onChange={(e) => put({ newSet: e.target.value })} /></label>}
          <label className="field st-src"><span>{t('장 (선택)', 'Chapter (optional)')}</span><Select value={d.chapter} onChange={(e) => put({ chapter: e.target.value })}><option value="">{t('장 없이', 'No chapter')}</option>
            {groups.flatMap((g) => g.chapters.map((x) => <option key={x.at} value={x.at}>{chapterTag(groups, x.at)} · {x.c.title}</option>))}</Select></label>
        </div>
        <label className="field"><span>{t('문제', 'Question')}</span><ListArea rows={3} maxLength={1000} rid={LIBRARY_RID} value={d.q} onText={(q) => put({ q })} /></label>
        <Segmented small role="group" aria-label={t('답하는 방식', 'How to answer')}>{[true, false].map((v) => <button key={String(v)} type="button" className={d.pick === v ? 'on' : ''} aria-pressed={d.pick === v} onClick={() => put({ pick: v })}>{v ? t('선택지', 'Choices') : t('짧은 답', 'Short answer')}</button>)}</Segmented>
        {d.pick ? <div className="field" role="radiogroup" aria-label={t('선택지', 'Choices')}><span>{t('정답인 선택지를 왼쪽에서 고릅니다.', 'Mark the right one on the left.')}</span>
          {d.choices.map((x, i) => <div key={i} className="st-choice"><input type="radio" name="st-right" checked={d.right === i} aria-label={t(`${i + 1}번이 정답`, `Choice ${i + 1} is right`)} onChange={() => put({ right: i })} />
            <input value={x} maxLength={400} aria-label={t(`${i + 1}번 선택지`, `Choice ${i + 1}`)} placeholder={String(i + 1)} onChange={(e) => put({ choices: d.choices.map((y, k) => (k === i ? e.target.value : y)) })} /></div>)}
          {d.choices.length < SCREEN_CHOICES_MAX && <TextButton sm muted onClick={() => put({ choices: [...d.choices, ''] })}>＋ {t('선택지 추가', 'Add a choice')}</TextButton>}</div>
          : <label className="field"><span>{t('모범 답', 'Model answer')}</span><ListArea rows={3} maxLength={2000} rid={LIBRARY_RID} value={d.answer} onText={(answer) => put({ answer })} /></label>}
        <label className="field"><span>{t('풀이 (선택)', 'Explanation (optional)')}</span><ListArea rows={2} maxLength={3000} rid={LIBRARY_RID} value={d.why} onText={(why) => put({ why })} /></label>
        <div className="field"><span>{t('근거 (선택)', 'Sources (optional)')}</span><RefsField value={d.refs} onChange={(refs) => put({ refs })} rid={LIBRARY_RID} label={t('근거', 'Sources')} /></div>
      </div>
    </Dialog>)
}
