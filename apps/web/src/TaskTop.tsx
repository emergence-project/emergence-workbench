import { useState, type ReactNode } from 'react'
import type { Attempt } from '@rw/core/contract/taskAttempts'
import type { OpinionDelivery, TaskStatus, TaskV2 } from '@rw/core/contract/tasks'
import { outputsApi, type OutputRow, type Task, type TaskNext } from './api'
import { t } from './i18n'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { Button, TextButton } from './parts/Button'
import { Segmented } from './parts/Segmented'
import { StatusDot } from './parts/StatusDot'
import { Tag } from './parts/Tag'
import { AttemptRef, openAttempt } from './TaskFlow'
import { turnReasons } from './taskFacts'
import { barsOf, firstParagraph, tablesIn, type TaskBars } from './taskFigure'
import { splitPlan } from './taskPlan'
import { shortStamp } from './taskView'

/**
 * 작업 화면의 상단 위젯 (명세 180): 왼쪽은 지금까지의 답과 연구 그림, 오른쪽은 현재 · 다음 · 정할 것.
 * 모두 작업 파일과 시도 기록에 있는 것이다. 판정과 승인은 아래의 주장 카드와 머리줄에서 한다: 여기에는 그 자리로 가는 단추만 둔다
 */
export type TaskFigure = { name: string; title: string | undefined; from: string } & ({ kind: 'bars'; bars: TaskBars } | { kind: 'table'; source: string } | { kind: 'image'; output: OutputRow })

/** 그림으로 보일 것: 결론의 표, 작업물의 그림, 과정의 표 차례로 넷까지 */
export function taskFigures(sections: TaskV2['sections'], outputs: readonly OutputRow[]): TaskFigure[] {
  let tables = 0, images = 0
  const ofText = (text: string, from: string) => tablesIn(text).map((x): TaskFigure => {
    const bars = barsOf(x), at = { name: t(`표 ${++tables}`, `Table ${tables}`), title: x.title, from }
    return bars ? { ...at, kind: 'bars', bars } : { ...at, kind: 'table', source: x.source }
  })
  const first = ofText(sections?.summary ?? '', t('결론의 표', 'A table in the conclusion'))
  const pictures = outputs.filter((o) => o.preview === 'image' && !o.missing && o.state !== 'archived').map((o): TaskFigure => ({ name: t(`그림 ${++images}`, `Figure ${images}`), title: o.description ?? o.name, from: t('작업물', 'Output'), kind: 'image', output: o }))
  return [...first, ...pictures, ...ofText(sections?.process ?? '', t('과정의 표', 'A table in the process'))].slice(0, 4)
}

/** 목표의 첫 문단: 답이 없을 때 무엇을 확인하는 중인지 말한다 */
const goalOf = (v2: TaskV2) => firstParagraph(splitPlan(v2.sections?.plan ?? '').ask).replace(/^(?:\*\*)?(?:목표|Goal)(?:\*\*)?\s*[:：]\s*/i, '')

export function TaskTop({ rid, task, v2, status, delivery, outputs, attempts, sel, onPick, onOutput, onTo, onClaim, start }: {
  rid: string; task: Task; v2: TaskV2; status: TaskStatus; delivery: OpinionDelivery | undefined; outputs: readonly OutputRow[]; attempts: readonly Attempt[]
  sel: string; onPick(id: string): void; onOutput(id: string): void; /** 그 절로 내린다 */ onTo(ui: '요청' | '결론'): void; onClaim(id: string): void; start(n: TaskNext): ReactNode
}) {
  const answer = firstParagraph(v2.sections?.summary ?? ''), goal = goalOf(v2)
  const figures = taskFigures(v2.sections, outputs), [picked, setPicked] = useState(0), figure = figures[picked] ?? figures[0]
  const unjudged = v2.claims.length > 0 && v2.claims.every((c) => !c.verdict)
  return (
    <section className="td-wide tt" data-ui="작업 상단" aria-label={t('지금까지의 답과 현재 상태', 'The answer so far and the current state')}>
      <div className="tt-main">
        <div className="tt-answer" data-ui="지금까지의 답">
          {answer ? <><ObsidianMarkdown text={answer} /><p className="td-line">{unjudged && <Tag line>{t('에이전트 보고 · 판정 전', 'Agent report · not judged')}</Tag>}<TextButton muted data-ui="결론으로" onClick={() => onTo('결론')}>{t('보고서의 결론 보기', 'See the conclusion in the report')}</TextButton></p></>
            : <><p className="muted">{t('아직 답이 없습니다. 확인 중인 물음:', 'No answer yet. The question being checked:')}</p>{goal ? <ObsidianMarkdown text={goal} /> : <p className="muted">{t('목표가 아직 적혀 있지 않습니다.', 'The goal is not written yet.')}</p>}</>}
        </div>
        {figure && <div className="tt-figure" data-ui="연구 그림">
          <div className="tt-fig-head"><h2>{figure.title ?? (figure.kind === 'bars' ? figure.bars.name : figure.from)}</h2>
            {figures.length > 1 && <Segmented small role="group" aria-label={t('연구 그림 고르기', 'Choose a figure')} data-ui="연구 그림 고르기">{figures.map((f, i) => <button key={f.name} type="button" className={f === figure ? 'on' : ''} aria-pressed={f === figure} onClick={() => setPicked(i)}>{f.name}</button>)}</Segmented>}</div>
          <p className="tt-from">{figure.from}{figure.kind === 'bars' && figure.title && ` · ${figure.bars.name}`}</p>
          {figure.kind === 'bars' ? <Bars bars={figure.bars} attempts={attempts} sel={sel} onPick={onPick} />
            : figure.kind === 'table' ? <div className="tt-table"><ObsidianMarkdown text={figure.source} /></div>
              : <button type="button" className="tt-image" data-ui="그림 작업물 열기" aria-label={t(`작업물 「${figure.output.name}」 열기`, `Open the output "${figure.output.name}"`)} onClick={() => onOutput(figure.output.id)}><img src={outputsApi(rid).fileUrl(figure.output.id, undefined, figure.output.updated)} alt={figure.title ?? figure.output.name} loading="lazy" /></button>}
        </div>}
      </div>
      <Side task={task} v2={v2} status={status} delivery={delivery} attempts={attempts} sel={sel} onPick={onPick} onTo={onTo} onClaim={onClaim} start={start} />
    </section>
  )
}

/** 막대: 값은 보고서의 글 그대로. 이름에 시도 번호가 있으면 누르면 그 시도를 고른다 */
function Bars({ bars, attempts, sel, onPick }: { bars: TaskBars; attempts: readonly Attempt[]; sel: string; onPick(id: string): void }) {
  const max = Math.max(...bars.rows.map((r) => r.value))
  return <div className="tt-bars">{bars.rows.map((r, i) => {
    const id = attempts.some((a) => a.id === r.attempt) ? r.attempt : undefined
    const inner = <><span>{r.label}</span><span className="tt-bar" aria-hidden><i style={{ width: `${r.value / max * 100}%` }} /></span><span className="tt-value">{r.text}</span></>
    return id ? <button key={i} type="button" className={id === sel ? 'tt-row on' : 'tt-row'} data-ui="그림의 시도" aria-pressed={id === sel} onClick={() => onPick(id)}>{inner}</button> : <div key={i} className="tt-row">{inner}</div>
  })}</div>
}

function Side({ task, v2, status, delivery, attempts, sel, onPick, onTo, onClaim, start }: Omit<Parameters<typeof TaskTop>[0], 'rid' | 'outputs' | 'onOutput'>) {
  const [all, setAll] = useState(false), closed = !!v2.closed, now = closed ? undefined : openAttempt(attempts)
  const next = task.next.filter((n) => !n.dropped), shown = all ? next : next.slice(0, 1), reasons = turnReasons(status, delivery), first = status.reasons[0]
  const claim = first?.claims?.[0]
  return <aside className="tt-side" aria-label={t('작업의 현재 상태', 'Current state of the task')}>
    {now ? <section data-ui="현재 시도"><h3>{t('현재 시도', 'Current attempt')} <AttemptRef id={now.id} on={now.id === sel} onPick={onPick} /></h3>
      <p><b>{now.title}</b></p><p>{now.start.why}</p>{now.start.expect && <p className="muted">{t('예상', 'Expected')}: {now.start.expect}</p>}<p className="muted">{t(`시작 ${shortStamp(now.start.at)}`, `Started ${shortStamp(now.start.at)}`)}</p></section>
      : task.checkpoint && <section data-ui="현재 상태"><h3>{t('현재', 'Now')}</h3><p>{task.checkpoint}</p>{task.checkpointAt && <p className="muted">{shortStamp(task.checkpointAt)}</p>}</section>}
    {next.length > 0 && <section data-ui="다음 단계"><h3>{t('다음 단계', 'Next step')}</h3>
      {shown.map((n, i) => <div key={i} className="tt-next"><p><b>{n.task}</b></p>{(n.first ?? n.endCondition) && <p className="muted">{n.first ?? n.endCondition}</p>}{start(n)}</div>)}
      {next.length > 1 && <TextButton muted aria-expanded={all} data-ui="다른 다음 단계" onClick={() => setAll(!all)}>{all ? t('접기', 'Show less') : t(`다른 후보 ${next.length - 1}개`, `${next.length - 1} more`)}</TextButton>}</section>}
    <section data-ui="정할 것"><h3>{reasons.length > 0 && <StatusDot s="blocked" />}{t('정할 것', 'For you to decide')}</h3>
      {reasons.length ? <p>{reasons.join(' · ')}</p> : <p className="muted">{closed ? t('닫은 작업입니다.', 'This task is closed.') : t('지금 정할 것은 없습니다.', 'Nothing to decide now.')}</p>}
      {reasons.length > 0 && first && <Button sm data-ui="정할 자리로" onClick={() => (first.kind === 'plan-confirm' ? onTo('요청') : claim ? onClaim(claim) : onTo('결론'))}>{first.kind === 'plan-confirm' ? t('요청 읽기', 'Read the request') : first.kind === 'end-confirm' ? t('결론 읽기', 'Read the conclusion') : t('주장 보기', 'See the claim')}</Button>}</section>
  </aside>
}
