import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { useQuery } from '@tanstack/react-query'
import { daysBetween, isRightAnswer, kindOfStudy, LIBRARY_RID, numbersOf } from '@rw/core'
import type { StudyDueItem, StudyProblem, StudyProblems, StudyTryBody } from '@rw/core/contract/studyProblems'
import { conceptsApi, type StudyBook } from './api'
import { pushRecent } from './conceptRecent'
import { useConceptRender } from './conceptRender'
import { isoDay } from './format'
import { t } from './i18n'
import { Icon } from './icons'
import { useKept } from './keptEdit'
import { MemoText } from './memo'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { TitleText } from './parts/cardParts'
import { Button, IconButton, TextButton } from './parts/Button'
import { Card } from './parts/Card'
import { cx } from './parts/cx'
import { DecideBar } from './parts/DecideBar'
import { MoreMenu, type MoreItem } from './parts/MoreMenu'
import { PaneHead } from './parts/PageHead'
import { StatusDot } from './parts/StatusDot'
import { Tag } from './parts/Tag'
import { qk } from './queries'
import { RefChips } from './RefsField'
import { go } from './router'
import { StudyAnswer, templateName } from './StudyAnswer'
import { Bar, percent } from './StudyParts'
import type { SolveTalk } from './StudySolveTalk'
import { noteRoute } from './studyNote'
import { chapterTag, comeBack, groupsOf, studiedAgo } from './studyModel'

/**
 * 문제 풀기와 복습 (명세 181 PR 4): 한 장에 하나씩. 문제의 모양은 템플릿(StudyAnswer.tsx)이 정하고, 답하는 단추와 결과는 하단 띠에 있다. 노트는 이름과 학습 목표만 먼저 보이고, 펼친 뒤 「기억남」이나 「모름」을 고른다.
 * 결과는 고를 때마다 바로 저장한다. 그만두어도 푼 것까지 남고, 나머지는 복습에 그대로 있다.
 */

export type RunItem = { kind: 'note'; due: StudyDueItem } | { kind: 'problem'; id: string }
/** 지금 문제의 답. shown = 정답과 풀이를 보인다 (틀리면 대화가 먼저 되묻고, 답하거나 「풀이 보기」를 누르면 보인다). asked = 되물음을 부탁한 말, tries = 되물음에 답한 수 */
export interface Now { mine?: string; right?: boolean; next?: string; shown: boolean; asked?: { at: string; text: string }; tries?: number }
/** 푸는 중인 것. rev = 오늘 복습. at = 지금 몇째, said = 끝낸 것의 결과, set = 묶음 하나를 풀면 그 묶음, count = 시작할 때의 수, known = 시작할 때 있던 문제, chat = 옆의 대화 */
export interface Run { id: string; name: string; rev: boolean; set?: string; items: RunItem[]; count: number; known: string[]; at: number; said: { title: string; kind: RunItem['kind']; right: boolean; next: string }[]; now: Now; chat?: string | null }
const FRESH: Now = { shown: false }
let made = 0
const runOf = (d: StudyProblems, name: string, items: RunItem[]): Run => ({ id: `run${++made}`, name, rev: false, items, count: items.length, known: d.problems.map((p) => p.id), at: 0, said: [], now: FRESH })
export const reviewRun = (d: StudyProblems): Run => ({ ...runOf(d, t('오늘 복습', 'Today’s review'), d.review.map((x) => (x.kind === 'note' ? { kind: 'note', due: x } : { kind: 'problem', id: x.id }))), rev: true })
export const solveRun = (d: StudyProblems, name: string, l: StudyProblem[], set?: string): Run => ({ ...runOf(d, name, l.map((p) => ({ kind: 'problem', id: p.id }))), ...(set && { set }) })
/** 몇 개만 풀고 둔 묶음을 이어서: 푼 것이 앞에 놓이고, 풀지 않은 첫 문제에서 시작한다 */
export function resumeRun(d: StudyProblems, name: string, l: StudyProblem[], set?: string): Run {
  const did = l.filter((p) => p.right !== undefined), run = solveRun(d, name, [...did, ...l.filter((p) => p.right === undefined)], set)
  return { ...run, at: did.length, said: did.map((p) => ({ title: p.q, kind: 'problem', right: !!p.right, next: p.next ?? isoDay(new Date()) })) }
}
/** 몇 개만 풀었나 */
export const isPart = (l: { right?: boolean }[]) => l.some((p) => p.right !== undefined) && l.some((p) => p.right === undefined)
/** 풀다가 나왔나: 목록에 「풀던 문제」로 보인다 */
export const isPaused = (run: Run | null): run is Run => !!run && run.said.length > 0 && run.said.length < run.items.length
/** 푸는 동안 에이전트가 더한 문제를 맨 뒤에 잇는다. 다 푼 뒤에 온 것은 목록에서 푼다 */
export function withAdded(run: Run, d: StudyProblems): Run {
  const fresh = run.at < run.items.length ? d.problems.filter((p) => !run.known.includes(p.id)) : []
  return fresh.length ? { ...run, known: [...run.known, ...fresh.map((p) => p.id)], items: [...run.items, ...fresh.map((p): RunItem => ({ kind: 'problem', id: p.id }))] } : run
}
/** 진도의 칸은 이만큼까지. 더 많으면 이어진 막대 하나로 그린다 */
const STEPS = 12

const days = (next: string) => daysBetween(isoDay(new Date()), next)

export function SolveView({ book, data, run, phone, talk, onRun, onTry, onOpen, problemMenu }: {
  book: StudyBook; data: StudyProblems; run: Run; phone: boolean
  /** 옆의 대화가 보이면 준다: 틀렸을 때 풀이보다 먼저 되묻는다 */
  talk?: SolveTalk
  onRun(f: (r: Run) => Run): void
  /** 결과를 저장하고 다시 나올 날을 준다. 저장하지 못하면 null */
  onTry(b: StudyTryBody): Promise<string | null>
  /** 「문제와 복습」으로 */
  onOpen(): void
  problemMenu(p: StudyProblem): MoreItem[]
}) {
  const box = useRef<HTMLDivElement>(null), n = run.items.length, item = run.items[run.at]
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [run.id, run.at])
  const problem = item?.kind === 'problem' ? data.problems.find((p) => p.id === item.id) : undefined
  // 푸는 동안 지운 문제는 건너뛴다
  const gone = item?.kind === 'problem' && !problem
  useEffect(() => { if (gone) onRun((r) => ({ ...r, items: r.items.filter((x) => x !== item) })) }, [gone, item, onRun, run])
  const at = run.at, say = (r: Run, title: string, kind: RunItem['kind'], right: boolean, next: string): Run => ({ ...r, said: [...r.said.filter((_, i) => i < at), { title, kind, right, next }] })
  const step = (r: Run): Run => ({ ...r, at: at + 1, now: FRESH })
  const count = `${Math.min(at + 1, n)}/${n}`, back = t('문제와 복습으로', 'Back to problems and review')
  const steps = <div className="st-steps-row" role="progressbar" aria-label={t('문제 차례', 'Order')} aria-valuemin={1} aria-valuemax={n} aria-valuenow={Math.min(at + 1, n)} data-ui="문제 차례">
    {n > STEPS ? <span aria-hidden><Bar value={percent(Math.min(at + 1, n), n)} /></span> : <span className="st-steps" aria-hidden>{run.items.map((x, i) => <i key={x.kind === 'note' ? `n${x.due.id}` : x.id} className={cx(i === at ? 'cur' : run.said[i] && 'done')} />)}</span>}<span>{count}</span></div>
  // 폰은 위의 머리줄이 이름과 뒤로를 맡는다
  const head = phone ? <div className="st-solve-top">{steps}</div> : <PaneHead className="st-solve-h" ui="문제 머리줄">
    <IconButton data-ui="문제 화면에서 돌아가기" data-tip={back} aria-label={back} onClick={onOpen}>{Icon.back}</IconButton>
    <TextButton className="crumb" onClick={onOpen}><TitleText text={book.title} /> · <b>{t('문제와 복습', 'Problems and review')}</b></TextButton><span className="sp" />{steps}</PaneHead>
  /** 그 차례의 것이 든 장 */
  const placeOf = (i: number) => { const x = run.items[i], p = x?.kind === 'problem' ? data.problems.find((y) => y.id === x.id) : undefined, c = x?.kind === 'note' ? x.due.chapter : p?.chapter; return [p ? templateName(kindOfStudy(p)) : x && kindName(x.kind), c !== undefined && chapterTag(groupsOf(book.chapters), c)].filter(Boolean).join(' · ') }
  if (!item) {
    const ok = run.said.filter((x) => x.right).length, all = run.said.length, soon = run.said.filter((x) => days(x.next) === 1).length
    const wrong = run.items.flatMap((x, i) => (x.kind === 'problem' && run.said[i]?.right === false ? data.problems.find((p) => p.id === x.id) ?? [] : []))
    const part = (right: boolean, name: string) => { const l = run.said.flatMap((x, i) => (x.right === right ? [{ x, i }] : [])); return l.length > 0 && <section><h3 className="t-group">{name} {l.length}</h3>{l.map(({ x, i }) => <SolveRow key={i} title={x.title} small={placeOf(i) || kindName(x.kind)} done={x} />)}</section> }
    return <>{head}
      <Stage ui="풀이 결과" ref={box} foot={<DecideBar title={soon === all ? t('내일 복습에 나옵니다', 'They come back tomorrow') : soon ? t(`${soon}개가 내일 복습에 나옵니다`, `${soon} come back tomorrow`) : t('모두 마쳤습니다', 'All done')} note={soon > 0 && t('틀린 것과 처음 푼 것입니다.', 'The ones you got wrong or solved for the first time.')}>
        <Button data-ui="문제와 복습으로" onClick={onOpen}>{back}</Button>
        {wrong.length > 0 && <Button primary data-ui="틀린 것 다시 풀기" onClick={() => onRun((r) => ({ ...solveRun(data, r.name, wrong, r.set), ...(r.chat && { chat: r.chat }) }))}>{t('틀린 것 다시 풀기', 'Retry the wrong ones')}</Button>}</DecideBar>}>
        <h2 className="st-ask-q">{run.rev ? t(`${all}개 가운데 ${ok}개를 기억했습니다`, `You remembered ${ok} of ${all}`) : t(`${all}개 가운데 ${ok}개를 맞혔습니다`, `You got ${ok} of ${all} right`)}</h2>
        {part(false, t('다시 볼 것', 'To review'))}{part(true, run.rev ? t('기억한 것', 'Remembered') : t('맞힌 것', 'Right'))}
      </Stage></>
  }
  const chapter = item.kind === 'note' ? item.due.chapter : problem?.chapter
  const where = chapter === undefined ? '' : chapterTag(groupsOf(book.chapters), chapter), last = at + 1 === n
  return <>{head}
      {item.kind === 'note' ? <Stage key={`${run.id}/${at}`} ui="문제 풀기" ref={box}><NoteAsk book={book} due={item.due} where={where} onRate={async (right) => { const next = await onTry({ kind: 'note', id: item.due.id, right }); if (next) onRun((r) => step(say(r, item.due.title, 'note', right, next))) }} /></Stage>
        : problem && <ProblemAsk key={`${run.id}/${at}`} box={box} scope={`study-solve:${book.id}`} p={problem} where={[run.rev ? kindName('problem') : '', where].filter(Boolean).join(' · ')} last={last} menu={problemMenu(problem)} now={run.now}
          onNow={(now) => onRun((r) => ({ ...r, now: { ...r.now, ...now } }))}
          onRate={async (right, mine, fix) => {
            const next = await onTry({ kind: 'problem', id: problem.id, right, ...(fix && { fix: true as const }) })
            if (!next) return false
            // 틀리면 옆의 대화가 먼저 되묻는다. 대화가 보이지 않으면 풀이를 바로 보인다. 짧은 답은 모범 답을 이미 보았다
            const back = !right && !!talk, shown = !back || kindOfStudy(problem) === 'own'
            onRun((r) => ({ ...say(r, problem.q, 'problem', right, next), now: { ...r.now, mine, right, next, shown } }))
            if (back) talk.wrong(mine)
            return true
          }} onNext={() => onRun(step)} />}
    </>
}

/** 스크롤하는 가운데와 그 아래의 하단 띠 */
function Stage({ ui, ref, foot, children, onKeyDown }: { ui: string; ref: Ref<HTMLDivElement>; foot?: ReactNode; children: ReactNode; onKeyDown?(e: KeyboardEvent): void }) {
  return <><div className="scroll st-solve-scroll"><div className="st-detail st-solve" ref={ref} tabIndex={-1} data-ui={ui} onKeyDown={onKeyDown}>{children}</div></div>{foot}</>
}

/** 결과의 점과 말: 맞음은 청록, 틀림은 주황 */
const ResultDot = ({ right }: { right: boolean }) => (right ? <StatusDot s="solved" name={resultName('problem', true)} /> : <span className="turn-dot" role="img" aria-label={resultName('problem', false)} />)
/** 푼 것 하나의 줄 (결과 화면 · 풀던 문제). done이 없으면 아직 풀지 않았다 */
export const SolveRow = ({ title, small, done }: { title: string; small: string; done?: Run['said'][number] }) => <div className="st-q-row" data-ui="푼 문제 줄" data-ui-item={title}><span className="st-ref-name"><span title={title}><TitleText text={title} /></span><small>{small}</small></span>
  <em>{done ? <><ResultDot right={done.right} /> {resultName(done.kind, done.right)} · {comeBack(days(done.next))}</> : t('안 풂', 'Not solved')}</em></div>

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

/** 문제 하나: 답하기 전에는 정답 · 풀이 · 근거가 없다 (C13). 답하는 단추와 결과는 하단 띠에 둔다. 고르기와 O/X는 줄을 누르면 바로 답이라 띠가 없다 */
function ProblemAsk({ p, box, scope, where, last, menu, now, onNow, onRate, onNext }: { p: StudyProblem; box: Ref<HTMLDivElement>; scope: string; where: string; last: boolean; menu: MoreItem[]; now: Now; onNow(x: Partial<Now>): void; onRate(right: boolean, mine: string, fix?: boolean): Promise<boolean>; onNext(): void }) {
  const [busy, setBusy] = useState(false), [draft, setDraft] = useKept(scope, p.id, '')
  const kind = kindOfStudy(p), { mine, shown, right } = now, done = mine !== undefined, back = now.next && comeBack(days(now.next)), n = p.choices?.length ?? 0
  const picked = numbersOf(draft).filter((x) => x <= n), ready = kind === 'order' ? picked.length === n : kind === 'many' ? picked.length > 0 : !!draft.trim()
  const rate = async (ok: boolean, v: string, fix?: boolean) => { if (busy) return; setBusy(true); if (await onRate(ok, v, fix)) setDraft(''); setBusy(false) }
  const answer = (v: string) => { if (kind === 'own') { onNow({ mine: v, shown: true }); setDraft('') } else void rate(isRightAnswer(p, v), v) }
  const check = () => { if (ready && !done) answer(kind === 'order' || kind === 'many' ? picked.join(',') : draft.trim()) }
  const pick = (v: string) => {
    if (kind === 'pick' || kind === 'ox') return answer(v)
    const x = Number(v), rest = picked.filter((y) => y !== x), next = rest.length < picked.length ? rest : [...picked, x]
    setDraft((kind === 'many' ? next.sort((a, b) => a - b) : next).join(','))
  }
  /** 1 · 2 · 3 키로 고른다. 글을 적는 중이면 그대로 둔다 */
  const keys = (e: KeyboardEvent) => {
    if (done || busy || (kind !== 'pick' && kind !== 'many') || e.metaKey || e.ctrlKey || e.altKey || !/^[1-9]$/.test(e.key) || Number(e.key) > n) return
    e.preventDefault(); pick(e.key)
  }
  const head = { order: [t(`${picked.length}/${n} 놓음`, `${picked.length}/${n} placed`), t('차례대로 누릅니다. 다시 누르면 번호가 빠집니다.', 'Press them in order. Press again to take one back.')], many: [t(`${picked.length}개 고름`, `${picked.length} chosen`), t('맞는 것을 모두 고릅니다.', 'Choose all that are right.')],
    blank: [t('빈칸을 채워 주세요', 'Fill in the blank'), t('띄어쓰기와 대소문자는 가리지 않습니다.', 'Spaces and capitals do not matter.')], own: [t('모범 답과 견주어 채점합니다', 'You mark it against a model answer'), ''], pick: null, ox: null }[kind]
  const foot = !done ? head && <DecideBar title={head[0]} note={head[1]}><Button primary data-ui={kind === 'own' ? '모범 답 보기' : '답 확인'} disabled={busy || !ready} onClick={check}>{kind === 'own' ? t('모범 답 보기', 'Show the model answer') : t('확인', 'Check')}</Button></DecideBar>
    : right === undefined ? <DecideBar title={t('모범 답과 견주어 보세요', 'Compare it with the model answer')}><Button data-ui="문제 틀림" disabled={busy} onClick={() => void rate(false, mine)}>{t('틀림', 'Wrong')}</Button><Button data-ui="문제 맞음" disabled={busy} onClick={() => void rate(true, mine)}>{t('맞음', 'Right')}</Button></DecideBar>
      : !shown ? <DecideBar title={<><ResultDot right={false} />{t('틀렸습니다', 'Wrong')}</>} note={t('대화에서 까닭을 먼저 찾아보세요.', 'Find out why in the conversation first.')}>
        {kind === 'blank' && <Button data-ui="맞은 것으로" disabled={busy} onClick={() => void rate(true, mine, true)}>{t('맞은 것으로', 'Count it as right')}</Button>}<Button data-ui="풀이 보기" onClick={() => onNow({ shown: true })}>{t('풀이 보기', 'Show the solution')}</Button></DecideBar>
        : <DecideBar title={<><ResultDot right={right} />{right ? t('맞혔습니다', 'Right') : t('틀렸습니다', 'Wrong')}</>} note={t(`${back} 다시 나옵니다.`, `It comes back ${back}.`)}>
          {kind === 'blank' && !right && <Button data-ui="맞은 것으로" disabled={busy} onClick={() => void rate(true, mine, true)}>{t('맞은 것으로', 'Count it as right')}</Button>}<Button primary data-ui="다음 문제" onClick={onNext}>{last ? t('마치기', 'Finish') : t('다음', 'Next')}</Button></DecideBar>
  const told = done && shown && right !== undefined
  return (
    <Stage ui="문제 풀기" ref={box} foot={foot} onKeyDown={keys}>
      <Card className="st-ask" data-ui="공부 문제" data-ui-item={p.q} top={<><Tag>{templateName(kind)}</Tag>{where && <span className="t-meta">{where}</span>}{told && <span className="st-ask-more"><MoreMenu ui="문제 메뉴" items={menu} /></span>}</>}>
        <h3 className="st-ask-q"><MemoText text={p.q} /></h3>
        <StudyAnswer p={p} {...(done && { mine })} shown={shown} {...(right !== undefined && { right })} busy={busy} draft={kind === 'order' || kind === 'many' ? picked.join(',') : draft} setDraft={setDraft} onPick={pick} onCheck={check} />
        {told && (p.why || p.sources.length > 0) && <div className="st-why">{p.why && <MemoText text={p.why} />}{p.sources.length > 0 && <RefChips list={p.sources} rid={LIBRARY_RID} />}</div>}
      </Card>
    </Stage>)
}
