import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import type { Attempt, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { Facts } from './parts/Facts'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { cx } from './parts/cx'
import { WidgetBox } from './parts/WidgetBox'
import { dotAt, drawn, FLOW_NARROW, flowRuns, roundPath, stepsAway, type Far } from './attemptLinks'
import { shortStamp } from './taskView'

/** 연구 흐름 (명세 180): 에이전트가 적은 시도 기록을 앱이 정해진 규칙으로 그린다. 기록이 없으면 이 위젯은 없다 */

/** 화면에 보이는 시도의 번호: 기록의 A3 → #3 */
export const attemptNo = (id: string) => `#${id.slice(1)}`
const OUTCOME: Record<NonNullable<Attempt['end']>['outcome'], string> = {
  support: t('예상과 맞음', 'As expected'), against: t('예상과 다름', 'Not as expected'), unclear: t('판단 못 함', 'Undecided'), stopped: t('도중에 멈춤', 'Stopped'),
}
/** 좁은 칸의 짧은 말 */
const SHORT: typeof OUTCOME = { support: t('맞음', 'Yes'), against: t('다름', 'No'), unclear: t('모름', '?'), stopped: t('멈춤', 'Stopped') }
/** 시도의 상태 글. 닫은 작업에 끝이 적히지 않은 시도는 「진행 중」이라고 하지 않는다 */
export const attemptState = (a: Attempt, closed: boolean) => a.end ? OUTCOME[a.end.outcome] : closed ? t('결과 없음', 'No result') : t('진행 중', 'In progress')
const look = (a: Attempt, closed: boolean) => a.end ? a.end.outcome === 'support' ? 'ok' : undefined : closed ? undefined : 'run'
/** 지금 하는 시도: 끝을 적지 않은 것 가운데 마지막 */
export const openAttempt = (list: readonly Attempt[]) => list.filter((a) => !a.end).at(-1)

/** 시도를 고르는 번호 단추 */
export function AttemptRef({ id, on, onPick }: { id: string; on?: boolean; onPick(id: string): void }) {
  return <TextButton strong={!!on} className="tf-ref" data-ui="시도 번호" aria-pressed={!!on} onClick={() => onPick(id)}>{attemptNo(id)}</TextButton>
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null), [width, setWidth] = useState(900)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const see = () => { if (el.clientWidth) setWidth(el.clientWidth) }
    see()
    const ro = new ResizeObserver(see)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return { ref, width }
}

const Arrows = () => <defs>{['tf-m', 'tf-mh'].map((id) => <marker key={id} id={id} viewBox="0 0 8 8" refX="6" refY="4" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" className={id} /></marker>)}</defs>

interface FlowProps { data: TaskAttempts; sel: string; closed: boolean; onPick(id: string): void; onRun(id: string): void; outputName(id: string): string; onOutput(id: string): void }
/** 위는 모든 시도의 점 지도, 아래는 고른 시도에서 두 단계 앞과 뒤까지의 다섯 칸 */
export function TaskFlow({ width: fixed, ...p }: FlowProps & { /** 그리는 폭 (시험용) */ width?: number }) {
  const list = p.data.attempts, { ref, width: seen } = useWidth(), width = fixed ?? seen
  const [finding, setFinding] = useState(false), away = useMemo(() => stepsAway(list, p.sel), [list, p.sel])
  const at = list.findIndex((a) => a.id === p.sel), sel = list[at], open = p.closed ? undefined : openAttempt(list), now = open ?? list.at(-1)
  if (!sel || !now) return null
  const step = (n: number) => { const a = list[at + n]; if (a) p.onPick(a.id) }
  // 이동 단추는 머리줄에, 좁으면 점 지도 아래에
  const small = width < FLOW_NARROW, steps = <p className="tf-step"><Button sm aria-label={t('앞 시도', 'Previous attempt')} disabled={at === 0} onClick={() => step(-1)}>‹</Button><span>{attemptNo(sel.id)} <small>/ {list.length}</small></span><Button sm aria-label={t('다음 시도', 'Next attempt')} disabled={at === list.length - 1} onClick={() => step(1)}>›</Button>
    {sel !== now && <TextButton muted data-ui="지금 시도로" onClick={() => p.onPick(now.id)}>{open ? t('진행 중 보기', 'Go to the current one') : t('마지막 보기', 'Go to the last one')}</TextButton>}</p>
  return (
    <WidgetBox title={t('연구 흐름', 'Research flow')} ui="연구 흐름" className="td-wide tf" note={t(`시도 ${list.length}`, `${list.length} ${list.length === 1 ? 'attempt' : 'attempts'}`)}
      actions={<>{!small && steps}<TextButton muted aria-expanded={finding} data-ui="시도 목록 여닫기" onClick={() => setFinding(!finding)}>{finding ? t('목록 접기', 'Hide the list') : t('목록과 찾기', 'List and search')}</TextButton></>}>
      <div ref={ref} className="tf-map" data-ui="시도 지도">
        <Dots {...p} away={away} width={width} onStep={step} />
        {small && steps}
      </div>
      <Columns key={p.sel} {...p} a={sel} away={away} narrow={small} />
      {finding && <List {...p} />}
      {(p.data.skipped > 0 || p.data.duplicates.length > 0) && <p className="tf-note">{[p.data.skipped > 0 && t(`읽지 못한 기록 ${p.data.skipped}줄은 뺐습니다.`, `${p.data.skipped} unreadable line(s) left out.`), p.data.duplicates.length > 0 && t(`두 기기에서 같은 번호로 시작한 시도: ${p.data.duplicates.map(attemptNo).join(', ')}`, `Started under the same number on two computers: ${p.data.duplicates.map(attemptNo).join(', ')}`)].filter(Boolean).join(' ')}</p>}
    </WidgetBox>
  )
}

/** 점 지도: 가로는 시작한 차례, 줄은 방법. 고른 시도와 이어진 것만 또렷하다 */
function Dots({ data, sel, onPick, away, width, onStep }: FlowProps & { away: ReadonlyMap<string, Far>; width: number; onStep(n: number): void }) {
  const list = data.attempts, n = list.length, roomy = (width - 130) / n >= 26
  // 점이 작아도 누를 수 있게 그 줄에서 가장 가까운 시도를 고른다. 자판으로 누르면 그 점이다
  const pick = (method: string) => (e: MouseEvent<HTMLDivElement>) => {
    if (!e.detail) return
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100
    const near = list.map((a, i) => ({ a, off: Math.abs(dotAt(i, n) - x) })).filter((q) => q.a.method === method).sort((a, b) => a.off - b.off)[0]
    if (near) onPick(near.a.id)
  }
  const keys = (e: KeyboardEvent) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); onStep(d) } }
  return <div className="tf-lanes" role="group" aria-label={t('모든 시도', 'All attempts')} onKeyDown={keys}>{[...new Set(list.map((a) => a.method))].map((method) => <div key={method} className="tf-lane"><span title={method}>{method}</span><div className="tf-dots" onClick={pick(method)}>
    {list.map((a, i) => {
      if (a.method !== method) return null
      const far = away.get(a.id), d = far === undefined ? undefined : Math.abs(far), no = d === 0 || (d === 1 && roomy)
      return <button key={a.id} type="button" tabIndex={d === 0 ? 0 : -1} className={cx('tf-dot', d !== undefined && `d${d}`, no && 'no')} style={{ left: `${dotAt(i, n)}%` }} data-ui="시도 점" data-ui-item={a.id} aria-pressed={d === 0} aria-label={`${attemptNo(a.id)} ${a.title}`} title={`${attemptNo(a.id)} ${a.title}`} onClick={(e) => { if (!e.detail) onPick(a.id) }}><i>{no && a.id.slice(1)}</i></button>
    })}</div></div>)}</div>
}

const State = ({ a, closed }: { a: Attempt; closed: boolean }) => <em className={cx('tf-state', look(a, closed))}>{attemptState(a, closed)}</em>

const BACK = t('되돌아옴', 'returned')
/** 시도 하나의 기록. 쓴 근거와 다음으로는 양옆의 칸이 말한다 */
function Details({ data, a, onRun, outputName, onOutput }: FlowProps & { a: Attempt }) {
  const list = data.attempts, e = a.end, i = list.indexOf(a), back = flowRuns(list).some((r) => r.back && r.from === i)
  const row = (name: string, text: ReactNode) => text ? <><dt>{name}</dt><dd>{text}</dd></> : null
  return <Facts className="tf-facts">
    {row(t('이유', 'Why'), a.start.why)}
    {row(t('예상', 'Expected'), a.start.expect)}
    {row(t('변경', 'Changed'), a.change)}
    {row(t('결과', 'Result'), e?.result)}
    {row(t('예상과 비교', 'Compared'), e?.compare)}
    {row(t('배운 것', 'Learned'), e?.learned)}
    {row(t('방법', 'Method'), <>{a.method}{back && <> <Tag line>{BACK}</Tag></>}</>)}
    {row(t('실행 · 작업물', 'Runs · outputs'), e && e.runs.length + e.outputs.length > 0 && <span className="tf-refs">{e.runs.map((r) => <TextButton key={r} data-ui="시도의 실행" onClick={() => onRun(r)}>{r}</TextButton>)}{e.outputs.map((o) => <TextButton key={o} data-ui="시도의 작업물" onClick={() => onOutput(o)}>{outputName(o)}</TextButton>)}</span>)}
    {row(t('적은 때', 'Recorded'), <span className="muted">{[shortStamp(a.start.at), e && shortStamp(e.at)].filter(Boolean).join(' ~ ')}{a.fixes.length > 0 && ` · ${t(`수정 ${a.fixes.length}번`, `edited ${a.fixes.length}×`)}`}</span>)}
  </Facts>
}

const NAMES: Record<Far, string> = { [-2]: t('근거의 근거', 'Under the grounds'), [-1]: t('쓴 근거', 'Rests on'), 0: t('고른 시도', 'This attempt'), 1: t('다음으로', 'Led to'), 2: t('그다음', 'After that') }
/** 칸 하나에 먼저 보이는 카드 수 */
const CARDS = 4
/** 고른 시도에서 두 단계 앞과 뒤까지. 비어 있는 바깥 칸은 없다. 좁으면 세로로 쌓고 바깥 칸은 접는다 */
function Columns({ narrow, a, away, ...p }: FlowProps & { a: Attempt; away: ReadonlyMap<string, Far>; narrow: boolean }) {
  const box = useRef<HTMLDivElement>(null), [lines, setLines] = useState<{ d: string; hot: boolean }[]>([]), [open, setOpen] = useState<readonly Far[]>([])
  const list = p.data.attempts, at = (far: Far) => list.filter((x) => away.get(x.id) === far), cols = ([-2, -1, 0, 1, 2] as const).filter((far) => Math.abs(far) < 2 || at(far).length > 0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || narrow) return setLines([])
    const draw = () => {
      const f = el.getBoundingClientRect(), cards = new Map([...el.querySelectorAll<HTMLElement>('.tf-card')].map((c) => [c.dataset.uiItem ?? '', c.getBoundingClientRect()]))
      setLines(list.flatMap((to) => to.uses.flatMap((from) => {
        const l = cards.get(from), r = cards.get(to.id)
        if (!l || !r || !drawn(away, from, to.id)) return []
        const x1 = l.right - f.left, x2 = r.left - f.left - 1, y1 = (l.top + l.bottom) / 2 - f.top, y2 = (r.top + r.bottom) / 2 - f.top, mid = (x1 + x2) / 2
        return [{ d: roundPath(Math.abs(y1 - y2) < 2 ? [[x1, y2], [x2, y2]] : [[x1, y1], [mid, y1], [mid, y2], [x2, y2]]), hot: from === a.id || to.id === a.id }]
      })).sort((x, y) => Number(x.hot) - Number(y.hot)))
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    return () => ro.disconnect()
  }, [list, away, a.id, narrow, open])
  const card = (x: Attempt, outer: boolean) => {
    // 선으로 잇지 못하는 근거(같은 칸 · 한 칸 건너)도 적혀 있으면 글로 남긴다
    const also = x.uses.filter((id) => away.has(id) && !drawn(away, id, x.id))
    return <button key={x.id} type="button" className={cx('tf-card', look(x, p.closed))} data-ui="시도 칸" data-ui-item={x.id} onClick={() => p.onPick(x.id)}><small>{attemptNo(x.id)}{outer ? <em className={cx('tf-state', look(x, p.closed))}>{x.end ? SHORT[x.end.outcome] : p.closed ? '' : t('진행', 'Now')}</em> : <State a={x} closed={p.closed} />}</small><b>{x.title}</b>{!outer && <span>{x.end?.result ?? x.start.why}</span>}{also.length > 0 && <small>{t(`${also.map(attemptNo).join(', ')}도 근거로 씀`, `Also rests on ${also.map(attemptNo).join(', ')}`)}</small>}</button>
  }
  const none = (far: Far) => far < 0 ? t('적어 둔 근거가 없습니다.', 'No ground recorded.') : !a.end && !p.closed ? t('진행 중입니다. 아직 이어진 시도가 없습니다.', 'In progress. Nothing rests on it yet.') : t('이 시도를 근거로 쓴 시도가 없습니다.', 'No attempt rests on this one.')
  const size = (far: Far) => far === 0 ? 'minmax(0, 2.3fr)' : Math.abs(far) === 2 ? 'minmax(0, .85fr)' : at(far).length ? 'minmax(0, 1.25fr)' : 'minmax(0, .7fr)'
  return <div className={cx('tf-cols', narrow && 'narrow')} ref={box} style={narrow ? undefined : { gridTemplateColumns: cols.map(size).join(' ') }} data-ui="흐름 칸">
    {!narrow && <svg aria-hidden><Arrows />{lines.map((l, i) => <path key={i} className={cx('use', l.hot && 'hot')} d={l.d} markerEnd={`url(#${l.hot ? 'tf-mh' : 'tf-m'})`} />)}</svg>}
    {cols.map((far) => {
      const all = at(far), outer = Math.abs(far) === 2, show = open.includes(far), more = () => setOpen([...open, far])
      if (far === 0) return <div key={far} className="tf-col"><h3>{NAMES[0]}</h3><div><div className={cx('tf-card on', look(a, p.closed))} data-ui="고른 시도" data-ui-item={a.id}><small>{attemptNo(a.id)}<State a={a} closed={p.closed} /></small><b>{a.title}</b><Details {...p} a={a} /></div></div></div>
      if (narrow && outer && !show) return <p key={far} className="tf-outer"><TextButton muted data-ui="더 먼 시도" onClick={more}>{t(`${NAMES[far]} ${all.length}건 보기`, `${NAMES[far]}: show ${all.length}`)} ›</TextButton></p>
      // 가까운 것이 남도록, 앞쪽은 나중 것부터 뒤쪽은 먼저 것부터 보인다
      const cards = show || all.length <= CARDS ? all : far < 0 ? all.slice(-CARDS) : all.slice(0, CARDS)
      return <div key={far} className={cx('tf-col', outer && 'outer')}><h3>{NAMES[far]}{all.length > 0 && ` ${t(`${all.length}건`, String(all.length))}`}</h3><div>{all.length ? cards.map((x) => card(x, outer)) : <p className="muted">{none(far)}</p>}
        {cards.length < all.length && <TextButton muted data-ui="더 먼 시도" onClick={more}>{t(`${all.length - cards.length}건 더 보기`, `${all.length - cards.length} more`)}</TextButton>}</div></div>
    })}
  </div>
}

/** 한 번에 보이는 줄 수 */
const FEW = 8
/** 목록과 찾기: 이어진 같은 방법끼리 묶어 최근 것부터 */
function List({ data, sel, closed, onPick }: FlowProps) {
  const list = data.attempts, [openRun, setOpenRun] = useState<number | null>(null), [q, setQ] = useState(''), [only, setOnly] = useState<'all' | Exclude<keyof typeof OUTCOME, 'stopped'>>('all'), [more, setMore] = useState<string | null>(null)
  const word = q.trim().toLowerCase(), flat = !!word || only !== 'all'
  const rows = (items: Attempt[], key: string) => <ul className="tf-list">{(more === key ? items : items.slice(0, FEW)).map((a) => <li key={a.id}><button type="button" className={cx('tf-row', a.id === sel && 'on')} data-ui="시도 줄" data-ui-item={a.id} aria-pressed={a.id === sel} onClick={() => onPick(a.id)}><i>{attemptNo(a.id)}</i><span><b>{a.title}</b>{a.end && <small>{a.end.result}</small>}</span><State a={a} closed={closed} /></button></li>)}
    {items.length > FEW && more !== key && <li className="tf-note"><TextButton muted onClick={() => setMore(key)}>{t(`${items.length - FEW}건 더 보기`, `${items.length - FEW} more`)}</TextButton></li>}</ul>
  const hit = flat ? list.filter((a) => (only === 'all' || a.end?.outcome === only) && (!word || [attemptNo(a.id), a.id, a.title, a.method, a.end?.result].join(' ').toLowerCase().includes(word))).reverse() : []
  return <div className="tf-find" data-ui="흐름의 시도 목록">
    <div className="tf-tools"><input type="search" className="td-in" data-ui="시도 찾기" value={q} placeholder={t('이름, 번호, 방법, 결과', 'Name, number, method, result')} aria-label={t('시도 찾기', 'Find attempts')} onChange={(e) => setQ(e.target.value)} />
      <Segmented small role="group" aria-label={t('결과 필터', 'Filter by result')}>{(['all', 'support', 'against', 'unclear'] as const).map((k) => <button key={k} type="button" className={only === k ? 'on' : ''} aria-pressed={only === k} onClick={() => setOnly(k)}>{k === 'all' ? t('모두', 'All') : OUTCOME[k]}</button>)}</Segmented></div>
    {flat ? hit.length ? rows(hit, 'hit') : <p className="tf-note">{t('맞는 시도가 없습니다.', 'No attempts match.')}</p>
      : flowRuns(list).map((r, i) => <div key={i}><button type="button" className="tf-group" data-ui="방법 묶음" aria-expanded={openRun === i} onClick={() => setOpenRun(openRun === i ? null : i)}><span className="tf-chev" aria-hidden>›</span><span><b>{r.method}</b> <small>{t(`${r.to - r.from + 1}건`, String(r.to - r.from + 1))} · {attemptNo(list[r.from]!.id)}{r.to > r.from && `~${attemptNo(list[r.to]!.id)}`}</small>{r.back && <> <Tag line>{BACK}</Tag></>}</span></button>
        {openRun === i && rows(list.slice(r.from, r.to + 1).reverse(), String(i))}</div>).reverse()}
  </div>
}
