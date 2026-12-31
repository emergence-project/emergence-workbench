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
import { QuizAsk } from './QuizAsk'
import { qk } from './queries'
import { RefChips } from './RefsField'
import { go } from './router'
import { chapterTag, comeBack, groupsOf, studiedAgo } from './studyModel'

/**
 * 문제 풀기와 복습 (명세 181 PR 4): 한 장에 하나씩. 노트는 이름과 학습 목표만 먼저 보이고, 펼친 뒤 「기억남」이나 「모름」을 고른다.
 * 결과는 고를 때마다 바로 저장한다. 그만두어도 푼 것까지 남고, 나머지는 복습에 그대로 있다.
 */

export type RunItem = { kind: 'note'; due: StudyDueItem } | { kind: 'problem'; id: string }
/** 푸는 중인 것. rev = 오늘 복습. at = 지금 몇째, said = 끝낸 것의 결과 */
export interface Run { rev: boolean; items: RunItem[]; at: number; said: { title: string; kind: RunItem['kind']; right: boolean; next: string }[] }
export const reviewRun = (d: StudyProblems): Run => ({ rev: true, at: 0, said: [], items: d.review.map((x) => (x.kind === 'note' ? { kind: 'note', due: x } : { kind: 'problem', id: x.id })) })
export const solveRun = (l: StudyProblem[]): Run => ({ rev: false, at: 0, said: [], items: l.map((p) => ({ kind: 'problem', id: p.id })) })

const days = (next: string) => daysBetween(isoDay(new Date()), next)

export function SolveView({ book, data, run, name, onRun, onTry, onOpen, problemMenu }: {
  book: StudyBook; data: StudyProblems; run: Run; name: string
  onRun(next: Run): void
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
  useEffect(() => { if (gone) onRun({ ...run, items: run.items.filter((x) => x !== item) }) }, [gone, item, onRun, run])
  const say = (title: string, kind: RunItem['kind'], right: boolean, next: string): Run => ({ ...run, said: [...run.said.filter((_, i) => i < run.at), { title, kind, right, next }] })
  if (!item) {
    const ok = run.said.filter((x) => x.right).length, all = run.said.length
    return (
      <div className="st-detail" ref={box} tabIndex={-1} data-ui="풀이 결과">
        {name && <h2>{name}</h2>}
        <section className="st-fin"><b>{run.rev ? t('오늘 복습을 마쳤습니다', 'Today’s review is done') : t(`${all}개를 풀었습니다`, `${all} solved`)}</b>
          <p>{run.rev ? t(`${all}개 가운데 ${ok}개를 기억했습니다.`, `You remembered ${ok} of ${all}.`) : t(`${all}개 가운데 ${ok}개를 맞혔습니다.`, `You got ${ok} of ${all} right.`)}</p>
          <div>{run.said.map((x, i) => <div key={i} className="st-q-row"><span className="st-ref-name"><span title={x.title}><TitleText text={x.title} /></span><small>{kindName(x.kind)}</small></span><em>{resultName(x.kind, x.right)} · {comeBack(days(x.next))}</em></div>)}</div>
          <span><Button data-ui="문제와 복습으로" onClick={onOpen}>{t('문제와 복습으로', 'Back to problems and review')}</Button></span></section>
      </div>)
  }
  const chapter = item.kind === 'note' ? item.due.chapter : problem?.chapter
  const where = chapter === undefined ? '' : chapterTag(groupsOf(book.chapters), chapter), last = run.at + 1 === n
  return (
    <div className="st-detail" ref={box} tabIndex={-1} data-ui="문제 풀기">
      <div className="st-view-h"><div>{name && <h2>{name}</h2>}<p>{run.at + 1}/{n}</p></div><span><Button sm data-ui="그만하기" onClick={onOpen}>{t('그만하기', 'Stop')}</Button></span></div>
      {item.kind === 'note' ? <NoteAsk key={run.at} due={item.due} where={where} onRate={async (right) => { const next = await onTry({ kind: 'note', id: item.due.id, right }); if (next) onRun({ ...say(item.due.title, 'note', right, next), at: run.at + 1 }) }} />
        : problem && <ProblemAsk key={run.at} scope={`study-solve:${book.id}`} p={problem} where={[run.rev ? kindName('problem') : '', where].filter(Boolean).join(' · ')} last={last} menu={problemMenu(problem)}
          onRate={async (right) => { const next = await onTry({ kind: 'problem', id: problem.id, right }); if (next) onRun(say(problem.q, 'problem', right, next)); return next }} onNext={() => onRun({ ...run, at: run.at + 1 })} />}
    </div>)
}

export const kindName = (k: RunItem['kind']) => (k === 'note' ? t('노트', 'Note') : t('문제', 'Problem'))
const resultName = (k: RunItem['kind'], right: boolean) => (k === 'note' ? (right ? t('기억남', 'Remembered') : t('모름', 'Forgot')) : right ? t('맞음', 'Right') : t('틀림', 'Wrong'))

/** 노트 하나: 이름과 학습 목표 → 「노트 펼치기」 → 글과 하단 줄. 고르면 바로 다음으로 간다 */
function NoteAsk({ due, where, onRate }: { due: StudyDueItem; where: string; onRate(right: boolean): Promise<void> }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false)
  const options = useConceptRender()
  const body = useQuery({ queryKey: [...qk.library, 'study-note', due.id], queryFn: () => conceptsApi.read(due.id).then((d) => d.body), enabled: open })
  const rate = (right: boolean) => { setBusy(true); void onRate(right).finally(() => setBusy(false)) }
  // 맨 앞의 제목은 위에 이미 크게 있다
  const text = (body.data ?? '').replace(/^---\n[\s\S]*?\n---\n/, '').replace(/^\s*#[ \t].*\n+/, '')
  return (
    <Card className="st-ask" data-ui="복습 노트" data-ui-item={due.title}>
      <small>{[kindName('note'), where, due.last && t(`${studiedAgo(due.last)} 공부`, `studied ${studiedAgo(due.last)}`)].filter(Boolean).join(' · ')}</small>
      <b className="st-ask-t"><TitleText text={due.title} /></b>
      {!open ? <>{due.cue && <p className="st-ask-cue">{t('학습 목표', 'Goal')}: {due.cue}</p>}
        <div className="st-ask-f"><span className="muted">{t('떠올려 본 뒤 펼칩니다.', 'Recall it first, then open.')}</span><span className="sp" /><Button primary data-ui="노트 펼치기" onClick={() => setOpen(true)}>{t('노트 펼치기', 'Open the note')}</Button></div></>
        : <><div className="st-ask-b md">{body.error ? <p className="st-none">{t(`읽지 못했습니다: ${body.error.message}`, `Could not read: ${body.error.message}`)}</p> : body.data === undefined ? <p className="st-none">{t('읽는 중…', 'Reading…')}</p> : <ObsidianMarkdown text={text} options={options} />}</div>
          <div className="st-ask-f stick"><TextButton sm muted data-ui="복습 노트 열기" onClick={() => { pushRecent(due.id); go({ page: 'library', topic: due.id }) }}>{t('노트 열기', 'Go to the note')}</TextButton><span className="sp" />
            <Button data-ui="모름" disabled={busy} onClick={() => rate(false)}>{t('모름', 'Forgot')} <small>{comeBack(1)}</small></Button>
            <Button data-ui="기억남" disabled={busy} onClick={() => rate(true)}>{t('기억남', 'Remembered')} <small>{comeBack(due.hit)}</small></Button></div></>}
    </Card>)
}

/** 문제 하나: 답하기 전에는 정답 · 풀이 · 근거가 없다 (C13). 짧은 답은 모범 답과 견주어 스스로 정한다 */
function ProblemAsk({ p, scope, where, last, menu, onRate, onNext }: { p: StudyProblem; scope: string; where: string; last: boolean; menu: MoreItem[]; onRate(right: boolean): Promise<string | null>; onNext(): void }) {
  const [mine, setMine] = useState<string>(), [busy, setBusy] = useState(false), [told, setTold] = useState<{ right: boolean; next: string }>()
  const [own, setOwn] = useKept(scope, p.id, '')
  const rate = async (right: boolean): Promise<boolean> => { setBusy(true); const next = await onRate(right); setBusy(false); if (next) setTold({ right, next }); return !!next }
  const answer = async (v: string) => {
    if (busy) return
    if (!p.choices) { setMine(v); setOwn(''); return }
    if (await rate(v === p.answer)) setMine(v)
  }
  const done = mine !== undefined, back = told && comeBack(days(told.next))
  return (
    <Card className="st-ask" data-ui="공부 문제" data-ui-item={p.q}>
      {(where || done) && <div className="st-ask-h"><small>{where}</small>{done && <MoreMenu ui="문제 메뉴" items={menu} />}</div>}
      <div className="scr-quiz"><QuizAsk q={p.q} choices={p.choices} answer={p.answer} mine={mine} busy={busy} own={own} setOwn={setOwn} onAnswer={(v) => void answer(v)} />
        {done && p.why && <MemoText text={p.why} />}</div>
      {done && <div className="st-ask-f">
        {p.sources.length > 0 && <div className="scr-from-row"><span className="muted">{t('근거', 'Sources')}</span><RefChips list={p.sources} rid={LIBRARY_RID} /></div>}<span className="sp" />
        {told ? <span className="st-ask-go"><span className="muted">{told.right ? t(`맞혔습니다. ${back} 다시 나옵니다.`, `Right. It comes back ${back}.`) : t(`틀렸습니다. ${back} 다시 나옵니다.`, `Wrong. It comes back ${back}.`)}</span>
          <Button primary data-ui="다음 문제" onClick={onNext}>{last ? t('마치기', 'Finish') : t('다음', 'Next')}</Button></span>
          : <><Button data-ui="문제 틀림" disabled={busy} onClick={() => void rate(false)}>{t('틀림', 'Wrong')}</Button><Button data-ui="문제 맞음" disabled={busy} onClick={() => void rate(true)}>{t('맞음', 'Right')}</Button></>}
      </div>}
    </Card>)
}
