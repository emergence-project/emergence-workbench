import { useState } from 'react'
import { kindOfStudy, LIBRARY_RID, numbersOf, STUDY_BLANK, type StudyKind } from '@rw/core'
import { SCREEN_CHOICES_MAX } from '@rw/core/contract/screenCard'
import { STUDY_ORDER_MAX } from '@rw/core/contract/studyProblems'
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
import { OX, templateName } from './StudyAnswer'
import { Sec } from './StudyParts'
import { chapterTag, dayName, groupsOf, scoreOf, studiedAgo } from './studyModel'
import { isPart, kindName, resumeRun, reviewRun, solveRun, SolveRow, type Run } from './StudySolve'

/** 주제의 「문제와 복습」과 장의 「문제」 (명세 181 PR 4). 푸는 화면은 StudySolve.tsx, 저장은 서버 studyProblems.ts */

export interface ProblemActs {
  data: StudyProblems | null
  error: string | null
  busy: boolean
  /** 풀다가 나온 것. 「이어서 풀기」로 그 자리에서 잇는다 */
  paused?: Run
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
  const on = lastOn(list), part = isPart(list)
  const rename = async () => { const title = await askText({ title: t('묶음 이름', 'Name of the set'), initial: set.title, ok: t('저장', 'Save') }); if (title?.trim()) await acts.change(() => studyApi.renameSet(book.id, set.id, title.trim())) }
  const drop = async () => { if (await askConfirm({ title: t(`「${set.title}」을 삭제할까요?`, `Delete "${set.title}"?`), hint: t(`문제 ${list.length}개와 푼 기록을 함께 지웁니다.`, `${list.length} problems and their results are deleted.`), ok: t('삭제', 'Delete'), danger: true })) await acts.change(() => studyApi.dropSet(book.id, set.id)) }
  return (
    <div className="st-q-row" data-ui="문제 묶음 줄" data-ui-item={set.title}>
      <span className="st-ref-name"><span title={set.title}>{set.title}</span><small>{[byName(set), t(`${list.length}문항`, `${list.length} problems`), on && dayName(on)].filter(Boolean).join(' · ')}</small></span>
      <em>{scoreOf(list)}</em>
      <Button sm data-ui="문제 풀기 시작" onClick={() => acts.start((part ? resumeRun : solveRun)(acts.data!, set.title, list, set.id))}>{part ? t('이어서 풀기', 'Continue') : on ? t('다시 풀기', 'Try again') : t('풀기', 'Solve')}</Button>
      {menu && set.id && <MoreMenu ui="문제 묶음 메뉴" items={[{ label: t('이름 수정', 'Rename'), onClick: () => void rename() }, { label: t('묶음 삭제', 'Delete set'), onClick: () => void drop() }]} />}
    </div>)
}

/** 처음에 보이는 줄 수 */
const DUE = 5
/** 풀다가 나온 것: 푼 것은 결과와 함께, 나머지는 「안 풂」 */
function PausedRun({ book, d, run, acts }: { book: StudyBook; d: StudyProblems; run: Run; acts: ProblemActs }) {
  const [all, setAll] = useState(false), groups = groupsOf(book.chapters), n = run.items.length
  const rows = run.items.flatMap((x, i) => {
    const p = x.kind === 'problem' ? d.problems.find((y) => y.id === x.id) : undefined, title = x.kind === 'note' ? x.due.title : p?.q, chapter = x.kind === 'note' ? x.due.chapter : p?.chapter
    return title === undefined ? [] : [<SolveRow key={i} title={title} small={[p ? templateName(kindOfStudy(p)) : kindName('note'), chapter !== undefined && chapterTag(groups, chapter)].filter(Boolean).join(' · ')} {...(run.said[i] && { done: run.said[i] })} />]
  })
  return <Sec ui="풀던 문제" name={t('풀던 문제', 'In progress')} act={<Button sm data-ui="이어서 풀기" onClick={() => acts.start(run)}>{t('이어서 풀기', 'Continue')}</Button>}>
    <p className="st-none">{t(`「${run.name}」 · ${n}개 가운데 ${run.said.length}개를 풀었습니다. 푼 것은 저장되었습니다.`, `"${run.name}" · ${run.said.length} of ${n} solved. What you solved is saved.`)}</p>
    <div>{all ? rows : rows.slice(0, DUE)}{rows.length > DUE && <TextButton sm muted onClick={() => setAll(!all)}>{all ? t('접기', 'Show less') : t(`${rows.length - DUE}개 더 보기`, `${rows.length - DUE} more`)}</TextButton>}</div></Sec>
}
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
      {acts.paused && <PausedRun book={book} d={d} run={acts.paused} acts={acts} />}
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

interface Draft { set: string; newSet: string; chapter: string; q: string; kind: StudyKind; material: string; choices: string[]; right: number[]; ox: string; answer: string; why: string; refs: RefsValue }
const NEW = '+'
/** 창에서 고르는 템플릿. 「여러 개 고르기」는 고르기의 선택 사항이다 */
const TEMPLATES = ['pick', 'ox', 'blank', 'order', 'own'] as const
const said = (e: unknown) => (e instanceof Error ? e.message : String(e))
const blank = (set: string, chapter?: number): Draft => ({ set, newSet: '', chapter: chapter === undefined ? '' : String(chapter), q: '', kind: 'pick', material: '', choices: ['', '', '', ''], right: [], ox: '', answer: '', why: '', refs: { list: [], typed: '' } })
const draftOf = (p: StudyProblem): Draft => { const kind = kindOfStudy(p); return { ...blank(p.set || NEW, p.chapter), q: p.q, kind, material: p.material ?? '', choices: p.choices ?? ['', '', '', ''], right: kind === 'pick' || kind === 'many' ? numbersOf(p.answer).map((n) => n - 1) : [], ox: kind === 'ox' ? p.answer : '', answer: kind === 'blank' || kind === 'own' ? p.answer : '', why: p.why ?? '', refs: { list: p.sources, typed: '' } } }

/** 적은 것을 저장할 모양으로. 아직 저장할 수 없으면 까닭 */
export function problemIn(d: Draft): StudyProblemIn | string {
  const q = d.q.trim(), choices = d.choices.map((x) => x.trim()), kept = choices.filter(Boolean), sources = refsOf(d.refs), material = d.material.trim()
  const rest = { ...(material && { material }), ...(d.why.trim() && { why: d.why.trim() }), ...(sources.length && { sources }), ...(d.chapter !== '' && { chapter: Number(d.chapter) }) }
  if (!q) return t('문제를 적어 주세요.', 'Write the question.')
  if (d.kind === 'own') return d.answer.trim() ? { q, answer: d.answer.trim(), ...rest } : t('모범 답을 적어 주세요.', 'Write a model answer.')
  if (d.kind === 'ox') return d.ox ? { kind: 'ox', q, answer: d.ox, ...rest } : t('O와 X 가운데 정답을 골라 주세요.', 'Choose whether O or X is right.')
  if (d.kind === 'blank') return (material.match(STUDY_BLANK) ?? []).length !== 1 ? t('자료에 빈칸을 밑줄 세 개(___)로 하나만 적어 주세요.', 'Write exactly one blank (___) in the material.') : d.answer.trim() ? { kind: 'blank', q, answer: d.answer.trim(), ...rest } : t('빈칸에 들어갈 말을 적어 주세요.', 'Write what goes in the blank.')
  if (d.kind === 'order') return kept.length < 3 ? t('차례를 정할 줄을 셋 이상 적어 주세요.', 'Write at least three steps.') : { kind: 'order', q, choices: kept, ...rest }
  if (kept.length < 2) return t('선택지를 둘 이상 적어 주세요.', 'Write at least two choices.')
  const right = d.right.filter((i) => choices[i]).sort((a, b) => a - b).slice(0, d.kind === 'many' ? undefined : 1)
  if (!right.length) return t('정답인 선택지를 골라 주세요.', 'Mark the right choice.')
  if (d.kind === 'many' && right.length < 2) return t('정답을 둘 이상 골라 주세요. 하나뿐이면 「여러 개 고르기」를 끕니다.', 'Mark at least two right choices, or turn off choosing several.')
  return { q, choices: kept, answer: right.map((i) => choices.slice(0, i + 1).filter(Boolean).length).join(','), ...rest }
}

/** 문제 추가 · 수정. 닫아도 적던 글이 남는다 (keptEdit.ts) */
export function ProblemDialog({ book, data, problem, chapter, onClose, onSaved }: { book: StudyBook; data: StudyProblems; problem?: StudyProblem; chapter?: number; onClose(): void; onSaved(d: StudyProblems): void }) {
  const mine = data.sets.filter((s) => s.id && s.by === '사용자'), scope = `study-problem:${book.id}/${problem?.id ?? `+${chapter ?? ''}`}`
  const [d, setD] = useKept<Draft>(scope, 'template', problem ? draftOf(problem) : blank(mine.at(-1)?.id ?? NEW, chapter))
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [added, setAdded] = useState(0)
  const put = (x: Partial<Draft>) => setD((o) => ({ ...o, ...x })), groups = groupsOf(book.chapters)
  // 창을 닫아 둔 사이에 지운 묶음을 가리키면 새 묶음으로 본다
  const known = data.sets.some((s) => s.id && s.id === d.set), pickSet = known ? d.set : NEW
  const many = d.kind === 'many'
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
      setD({ ...blank(got?.set.id ?? d.set), chapter: d.chapter, kind: d.kind })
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
        <Segmented small role="group" aria-label={t('템플릿', 'Template')} data-ui="문제 템플릿">{TEMPLATES.map((k) => { const on = k === (many ? 'pick' : d.kind); return <button key={k} type="button" className={on ? 'on' : ''} aria-pressed={on} onClick={() => { if (!on) put({ kind: k }) }}>{templateName(k)}</button> })}</Segmented>
        <label className="field"><span>{t('문제', 'Question')}</span><ListArea rows={3} maxLength={1000} rid={LIBRARY_RID} value={d.q} onText={(q) => put({ q })} /></label>
        <label className="field"><span>{d.kind === 'blank' ? t('자료: 빈칸을 밑줄 세 개(___)로 적은 문장이나 코드', 'Material: a sentence or code with the blank written ___') : t('자료 (선택): 그림 · 코드 · 식 · 표', 'Material (optional): a figure, code, math or a table')}</span><ListArea rows={2} maxLength={4000} rid={LIBRARY_RID} value={d.material} onText={(material) => put({ material })} /></label>
        {d.kind === 'ox' ? <div className="field"><span>{t('정답', 'Right answer')}</span><Segmented small role="group" aria-label={t('정답', 'Right answer')}>{OX.map(([v, name]) => <button key={v} type="button" className={d.ox === v ? 'on' : ''} aria-pressed={d.ox === v} onClick={() => put({ ox: v })}>{v} {name}</button>)}</Segmented></div>
          : d.kind === 'blank' ? <label className="field"><span>{t('빈칸에 들어갈 말', 'What goes in the blank')}</span><input value={d.answer} maxLength={2000} onChange={(e) => put({ answer: e.target.value })} /></label>
            : d.kind === 'own' ? <label className="field"><span>{t('모범 답', 'Model answer')}</span><ListArea rows={3} maxLength={2000} rid={LIBRARY_RID} value={d.answer} onText={(answer) => put({ answer })} /></label>
              : <div className="field" role={d.kind === 'pick' ? 'radiogroup' : 'group'} aria-label={d.kind === 'order' ? t('줄', 'Steps') : t('선택지', 'Choices')}><span>{d.kind === 'order' ? t('맞는 차례로 적습니다. 풀 때는 섞어 보입니다.', 'Write them in the right order. They are shuffled when you solve.') : t('정답인 선택지를 왼쪽에서 고릅니다.', 'Mark the right one on the left.')}</span>
                {d.choices.map((x, i) => <div key={i} className="st-choice">{d.kind !== 'order' && <input type={many ? 'checkbox' : 'radio'} name="st-right" checked={d.right.includes(i)} aria-label={t(`${i + 1}번이 정답`, `Choice ${i + 1} is right`)} onChange={() => put({ right: !many ? [i] : d.right.includes(i) ? d.right.filter((y) => y !== i) : [...d.right, i] })} />}
                  <input value={x} maxLength={400} aria-label={d.kind === 'order' ? t(`${i + 1}번째 줄`, `Step ${i + 1}`) : t(`${i + 1}번 선택지`, `Choice ${i + 1}`)} placeholder={String(i + 1)} onChange={(e) => put({ choices: d.choices.map((y, k) => (k === i ? e.target.value : y)) })} /></div>)}
                {d.choices.length < (d.kind === 'order' ? STUDY_ORDER_MAX : SCREEN_CHOICES_MAX) && <TextButton sm muted onClick={() => put({ choices: [...d.choices, ''] })}>＋ {d.kind === 'order' ? t('줄 추가', 'Add a step') : t('선택지 추가', 'Add a choice')}</TextButton>}
                {d.kind !== 'order' && <label className="st-choice"><input type="checkbox" checked={many} onChange={() => put(many ? { kind: 'pick', right: d.right.slice(0, 1) } : { kind: 'many' })} />{t('여러 개 고르기', 'Choose several')}</label>}</div>}
        <label className="field"><span>{t('풀이 (선택)', 'Explanation (optional)')}</span><ListArea rows={2} maxLength={3000} rid={LIBRARY_RID} value={d.why} onText={(why) => put({ why })} /></label>
        <div className="field"><span>{t('근거 (선택)', 'Sources (optional)')}</span><RefsField value={d.refs} onChange={(refs) => put({ refs })} rid={LIBRARY_RID} label={t('근거', 'Sources')} /></div>
      </div>
    </Dialog>)
}
