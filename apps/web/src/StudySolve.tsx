import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { daysBetween, LIBRARY_RID } from '@rw/core'
import type { StudyDueItem, StudyProblem, StudyProblems, StudyTryBody } from '@rw/core/contract/studyProblems'
import { conceptsApi, type StudyBook } from './api'
import { pushRecent } from './conceptRecent'
import { useConceptRender } from './conceptRender'
import { isoDay } from './format'
import { t } from './i18n'
import { useKept } from './keptEdit'
import { MemoText } from './memo'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { TitleText } from './parts/cardParts'
import { Button, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { cx } from './parts/cx'
import { QuizAsk } from './QuizAsk'
import { qk } from './queries'
import { RefChips } from './RefsField'
import { go } from './router'
import type { SolveTalk } from './StudySolveTalk'
import { noteRoute } from './studyNote'
import { chapterTag, comeBack, groupsOf, studiedAgo } from './studyModel'

/**
 * 문제 풀기와 복습 (명세 181 PR 4): 한 장에 하나씩. 노트는 이름과 학습 목표만 먼저 보이고, 펼친 뒤 「기억남」이나 「모름」을 고른다.
 * 결과는 고를 때마다 바로 저장한다. 그만두어도 푼 것까지 남고, 나머지는 복습에 그대로 있다.
 */

export type RunItem = { kind: 'note'; due: StudyDueItem } | { kind: 'problem'; id: string }
/** 지금 문제의 답. shown = 정답과 풀이를 보인다 (틀리면 대화가 먼저 되묻고, 답하거나 「풀이 보기」를 누르면 보인다). asked = 되물음을 부탁한 말 */
export interface Now { mine?: string; right?: boolean; next?: string; shown: boolean; asked?: { at: string; text: string } }
/** 푸는 중인 것. rev = 오늘 복습. at = 지금 몇째, said = 끝낸 것의 결과, set = 묶음 하나를 풀면 그 묶음, count = 시작할 때의 수, known = 시작할 때 있던 문제, chat = 옆의 대화 */
export interface Run { id: string; name: string; rev: boolean; set?: string; items: RunItem[]; count: number; known: string[]; at: number; said: { title: string; kind: RunItem['kind']; right: boolean; next: string }[]; now: Now; chat?: string | null }
const FRESH: Now = { shown: false }
let made = 0
const runOf = (d: StudyProblems, name: string, items: RunItem[]): Run => ({ id: `run${++made}`, name, rev: false, items, count: items.length, known: d.problems.map((p) => p.id), at: 0, said: [], now: FRESH })
export const reviewRun = (d: StudyProblems): Run => ({ ...runOf(d, t('오늘 복습', 'Today’s review'), d.review.map((x) => (x.kind === 'note' ? { kind: 'note', due: x } : { kind: 'problem', id: x.id }))), rev: true })
export const solveRun = (d: StudyProblems, name: string, l: StudyProblem[], set?: string): Run => ({ ...runOf(d, name, l.map((p) => ({ kind: 'problem', id: p.id }))), ...(set && { set }) })
/** 푸는 동안 에이전트가 더한 문제를 맨 뒤에 잇는다. 다 푼 뒤에 온 것은 목록에서 푼다 */
export function withAdded(run: Run, d: StudyProblems): Run {
  const fresh = run.at < run.items.length ? d.problems.filter((p) => !run.known.includes(p.id)) : []
  return fresh.length ? { ...run, known: [...run.known, ...fresh.map((p) => p.id)], items: [...run.items, ...fresh.map((p): RunItem => ({ kind: 'problem', id: p.id }))] } : run
}
/** 이보다 많으면 번호 대신 「3/40」으로 적는다 */
const STEPS = 15

const days = (next: string) => daysBetween(isoDay(new Date()), next)

export function SolveView({ book, data, run, phone, talk, onRun, onTry, onOpen, problemMenu }: {
  book: StudyBook; data: StudyProblems; run: Run; phone: boolean
  /** 옆의 대화가 보이면 준다: 고르기 문제를 틀렸을 때 풀이보다 먼저 되묻는다 */
  talk?: SolveTalk
  onRun(f: (r: Run) => Run): void
  /** 결과를 저장하고 다시 나올 날을 준다. 저장하지 못하면 null */
  onTry(b: StudyTryBody): Promise<string | null>
  /** 「문제와 복습」으로 */
  onOpen(): void
  problemMenu(p: StudyProblem): MoreItem[]
}) {
  const box = useRef<HTMLDivElement>(null), n = run.items.length, item = run.items[run.at]
  useEffect(() => { box.current?.focus({ preventScroll: true }); box.current?.scrollIntoView?.({ block: 'nearest' }) }, [run.at])
  const problem = item?.kind === 'problem' ? data.problems.find((p) => p.id === item.id) : undefined
  // 푸는 동안 지운 문제는 건너뛴다
  const gone = item?.kind === 'problem' && !problem
  useEffect(() => { if (gone) onRun((r) => ({ ...r, items: r.items.filter((x) => x !== item) })) }, [gone, item, onRun, run])
  const at = run.at, say = (r: Run, title: string, kind: RunItem['kind'], right: boolean, next: string): Run => ({ ...r, said: [...r.said.filter((_, i) => i < at), { title, kind, right, next }] })
  const step = (r: Run): Run => ({ ...r, at: at + 1, now: FRESH })
  const stop = item && <Button sm data-ui="그만하기" onClick={onOpen}>{t('그만하기', 'Stop')}</Button>
  const steps = n > STEPS ? <p className="st-solve-steps-n" data-ui="문제 차례">{Math.min(at + 1, n)}/{n}</p>
    : <ol className="st-solve-steps" aria-label={t('문제 차례', 'Order')} data-ui="문제 차례">{run.items.map((x, i) => { const s = run.said[i]
      return <li key={x.kind === 'note' ? `n${x.due.id}` : x.id} className={cx(i === at && 'on', s && 'done', i >= run.count && 'added')} aria-current={i === at ? 'step' : undefined}>{i + 1}{s && ` ${resultName(s.kind, s.right)}`}</li> })}</ol>
  const head = phone ? <div className="st-solve-top">{steps}{stop}</div> : <>
    <TextButton sm muted className="st-crumb" data-ui="문제 화면에서 돌아가기" onClick={onOpen}>‹ {book.title} · {t('문제와 복습', 'Problems and review')}</TextButton>
    <div className="st-view-h"><div><h2>{run.name}</h2></div>{stop && <span>{stop}</span>}</div>{steps}</>
  /** 그 차례의 것이 든 장 */
  const placeOf = (i: number) => { const x = run.items[i], c = x?.kind === 'note' ? x.due.chapter : data.problems.find((p) => p.id === x?.id)?.chapter; return [run.rev && x && kindName(x.kind), c !== undefined && chapterTag(groupsOf(book.chapters), c)].filter(Boolean).join(' · ') }
  if (!item) {
    const ok = run.said.filter((x) => x.right).length, all = run.said.length
    return (
      <div className="st-detail st-solve" ref={box} tabIndex={-1} data-ui="풀이 결과">
        {head}
        <section className="st-fin"><b>{run.rev ? t('오늘 복습을 마쳤습니다', 'Today’s review is done') : t(`${all}개를 풀었습니다`, `${all} solved`)}</b>
          <p>{run.rev ? t(`${all}개 가운데 ${ok}개를 기억했습니다.`, `You remembered ${ok} of ${all}.`) : t(`${all}개 가운데 ${ok}개를 맞혔습니다.`, `You got ${ok} of ${all} right.`)}</p>
          <div>{run.said.map((x, i) => <div key={i} className="st-q-row"><span className="st-ref-name"><span title={x.title}><TitleText text={x.title} /></span><small>{placeOf(i) || kindName(x.kind)}</small></span><em>{resultName(x.kind, x.right)} · {comeBack(days(x.next))}</em></div>)}</div>
          <span><Button data-ui="문제와 복습으로" onClick={onOpen}>{t('문제와 복습으로', 'Back to problems and review')}</Button></span></section>
      </div>)
  }
  const chapter = item.kind === 'note' ? item.due.chapter : problem?.chapter
  const where = chapter === undefined ? '' : chapterTag(groupsOf(book.chapters), chapter), last = at + 1 === n
  return (
    <div className="st-detail st-solve" ref={box} tabIndex={-1} data-ui="문제 풀기">
      {head}
      {item.kind === 'note' ? <NoteAsk book={book} key={run.at} due={item.due} where={where} onRate={async (right) => { const next = await onTry({ kind: 'note', id: item.due.id, right }); if (next) onRun((r) => step(say(r, item.due.title, 'note', right, next))) }} />
        : problem && <ProblemAsk key={run.at} scope={`study-solve:${book.id}`} p={problem} where={[run.rev ? kindName('problem') : '', where].filter(Boolean).join(' · ')} last={last} menu={problemMenu(problem)} now={run.now}
          onNow={(now) => onRun((r) => ({ ...r, now: { ...r.now, ...now } }))}
          onRate={async (right, mine) => {
            const next = await onTry({ kind: 'problem', id: problem.id, right })
            if (!next) return false
            // 고르기를 틀리면 옆의 대화가 먼저 되묻는다. 대화가 보이지 않으면 풀이를 바로 보인다
            const back = !right && !!problem.choices && !!talk
            onRun((r) => ({ ...say(r, problem.q, 'problem', right, next), now: { ...r.now, mine, right, next, shown: !back } }))
            if (back) talk.wrong(mine)
            return true
          }} onNext={() => onRun(step)} />}
    </div>)
}

export const kindName = (k: RunItem['kind']) => (k === 'note' ? t('노트', 'Note') : t('문제', 'Problem'))
const resultName = (k: RunItem['kind'], right: boolean) => (k === 'note' ? (right ? t('기억남', 'Remembered') : t('모름', 'Forgot')) : right ? t('맞음', 'Right') : t('틀림', 'Wrong'))

/** 노트 하나: 이름과 학습 목표 → 「노트 펼치기」 → 글과 하단 줄. 고르면 바로 다음으로 간다 */
function NoteAsk({ book, due, where, onRate }: { book: StudyBook; due: StudyDueItem; where: string; onRate(right: boolean): Promise<void> }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  // 다듬는 중인 공부 노트는 공부 안에서 연다 (명세 175)
  const options = useConceptRender(), studying = book.chapters.some((c) => c.concepts.some((n) => n.id === due.id && n.studying))
  const body = useQuery({ queryKey: [...qk.library, 'study-note', due.id], queryFn: () => conceptsApi.read(due.id).then((d) => d.body), enabled: open })
  const rate = (right: boolean) => { setBusy(true); void onRate(right).finally(() => setBusy(false)) }
  // 맨 앞의 제목은 위에 이미 크게 있다
  const text = (body.data ?? '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^\s*#[ \t].*\n+/, '')
  return (
    <Card className="st-ask" data-ui="복습 노트" data-ui-item={due.title}>
      <small>{[kindName('note'), where, due.last && t(`${studiedAgo(due.last)} 공부`, `studied ${studiedAgo(due.last)}`)].filter(Boolean).join(' · ')}</small>
      <b className="st-ask-t"><TitleText text={due.title} /></b>
      {!open ? <>{due.cue && <div className="st-ask-cue">{t('학습 목표', 'Goal')}<MemoText text={due.cue} /></div>}
        <div className="st-ask-f"><span className="muted">{t('떠올려 본 뒤 펼칩니다.', 'Recall it first, then open.')}</span><span className="sp" /><Button primary data-ui="노트 펼치기" onClick={() => setOpen(true)}>{t('노트 펼치기', 'Open the note')}</Button></div></>
        : <><div className="st-ask-b md">{body.error ? <p className="st-none">{t(`읽지 못했습니다: ${body.error.message}`, `Could not read: ${body.error.message}`)}</p> : body.data === undefined ? <p className="st-none">{t('읽는 중…', 'Reading…')}</p> : <ObsidianMarkdown text={text} options={options} />}</div>
          <div className="st-ask-f stick"><TextButton sm muted data-ui="복습 노트 열기" onClick={() => { if (!studying) pushRecent(due.id); go(noteRoute(due.id, studying ? book.id : undefined)) }}>{t('노트 열기', 'Go to the note')}</TextButton><span className="sp" />
            <Button data-ui="모름" disabled={busy} onClick={() => rate(false)}>{t('모름', 'Forgot')} <small>{comeBack(1)}</small></Button>
            <Button data-ui="기억남" disabled={busy} onClick={() => rate(true)}>{t('기억남', 'Remembered')} <small>{comeBack(due.hit)}</small></Button></div></>}
    </Card>)
}

/** 문제 하나: 답하기 전에는 정답 · 풀이 · 근거가 없다 (C13). 짧은 답은 모범 답과 견주어 스스로 정한다 */
function ProblemAsk({ p, scope, where, last, menu, now, onNow, onRate, onNext }: { p: StudyProblem; scope: string; where: string; last: boolean; menu: MoreItem[]; now: Now; onNow(x: Partial<Now>): void; onRate(right: boolean, mine: string): Promise<boolean>; onNext(): void }) {
  const [busy, setBusy] = useState(false), [own, setOwn] = useKept(scope, p.id, '')
  const { mine, shown } = now, done = mine !== undefined, told = now.right !== undefined, back = now.next && comeBack(days(now.next))
  const rate = async (right: boolean, v: string) => { if (busy) return; setBusy(true); await onRate(right, v); setBusy(false) }
  const answer = (v: string) => { if (p.choices) void rate(v === p.answer, v); else { onNow({ mine: v, shown: true }); setOwn('') } }
  return (
    <Card className="st-ask" data-ui="공부 문제" data-ui-item={p.q}>
      {(where || shown) && <div className="st-ask-h"><small>{where}</small>{done && shown && <MoreMenu ui="문제 메뉴" items={menu} />}</div>}
      <div className="scr-quiz"><QuizAsk q={p.q} choices={p.choices} answer={p.answer} mine={mine} hidden={done && !shown} busy={busy} own={own} setOwn={setOwn} onAnswer={answer} />
        {done && shown && p.why && <MemoText text={p.why} />}</div>
      {done && !shown && <div className="st-ask-f"><span className="muted" role="status">{t('틀렸습니다. 대화에서 까닭을 찾아보세요.', 'Wrong. Find out why in the conversation.')}</span><span className="sp" /><Button data-ui="풀이 보기" onClick={() => onNow({ shown: true })}>{t('풀이 보기', 'Show the solution')}</Button></div>}
      {done && shown && <div className="st-ask-f">
        {p.sources.length > 0 && <div className="scr-from-row"><span className="muted">{t('근거', 'Sources')}</span><RefChips list={p.sources} rid={LIBRARY_RID} /></div>}<span className="sp" />
        {told ? <span className="st-ask-go"><span className="muted">{now.right ? t(`맞혔습니다. ${back} 다시 나옵니다.`, `Right. It comes back ${back}.`) : t(`틀렸습니다. ${back} 다시 나옵니다.`, `Wrong. It comes back ${back}.`)}</span>
          <Button primary data-ui="다음 문제" onClick={onNext}>{last ? t('마치기', 'Finish') : t('다음', 'Next')}</Button></span>
          : <><Button data-ui="문제 틀림" disabled={busy} onClick={() => void rate(false, mine)}>{t('틀림', 'Wrong')}</Button><Button data-ui="문제 맞음" disabled={busy} onClick={() => void rate(true, mine)}>{t('맞음', 'Right')}</Button></>}
      </div>}
    </Card>)
}
