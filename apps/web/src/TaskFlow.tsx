import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Attempt, TaskAttempts } from '@rw/core/contract/taskAttempts'
import { t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { Facts } from './parts/Facts'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { cx } from './parts/cx'
import { WidgetBox } from './parts/WidgetBox'
import { drawFlow, FLOW_NARROW, flowRuns, roundPath, usedBy } from './attemptPicture'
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
export function TaskFlow({ first, ...p }: FlowProps & { /** 처음 모습 (시험용) */ first?: 'all' | 'one' }) {
  const list = p.data.attempts, { ref, width } = useWidth()
  // 좁은 화면은 집중으로 시작한다. 사용자가 고르면 그대로 둔다
  const [view, setView] = useState<'all' | 'one' | null>(first ?? null), [finding, setFinding] = useState(false)
  const one = (view ?? (width < FLOW_NARROW ? 'one' : 'all')) === 'one', at = list.findIndex((a) => a.id === p.sel), sel = list[at]
  const [openRun, setOpenRun] = useState<number | null>(null)
  if (!sel) return null
  const step = (n: number) => { const a = list[at + n]; if (a) p.onPick(a.id) }
  return (
    <WidgetBox title={t('연구 흐름', 'Research flow')} ui="연구 흐름" className="td-wide tf" note={t(`시도 ${list.length}`, `${list.length} ${list.length === 1 ? 'attempt' : 'attempts'}`)}
      actions={<TextButton muted aria-expanded={finding} data-ui="시도 목록 여닫기" onClick={() => setFinding(!finding)}>{finding ? t('목록 접기', 'Hide the list') : t('목록과 찾기', 'List and search')}</TextButton>}>
      <div className="tf-bar">
        {one ? <p className="tf-step"><Button sm aria-label={t('앞 시도', 'Previous attempt')} disabled={at === 0} onClick={() => step(-1)}>‹</Button><span>{attemptNo(sel.id)} <small>/ {list.length}</small></span><Button sm aria-label={t('다음 시도', 'Next attempt')} disabled={at === list.length - 1} onClick={() => step(1)}>›</Button></p>
          : <p className="tf-key"><span><i />{t('근거로 씀', 'Used as ground')}</span><span><i className="time" />{t('시간 순서', 'Order in time')}</span></p>}
        <Segmented small role="group" aria-label={t('연구 흐름 보기', 'Research flow view')} data-ui="연구 흐름 보기">
          <button type="button" className={one ? '' : 'on'} aria-pressed={!one} onClick={() => setView('all')}>{t('전체', 'All')}</button>
          <button type="button" className={one ? 'on' : ''} aria-pressed={one} onClick={() => setView('one')}>{t('집중', 'Focus')}</button>
        </Segmented>
      </div>
      <div ref={ref} className="tf-room">
        {one ? <Focus {...p} a={sel} narrow={width < FLOW_NARROW} />
          : <Picture {...p} width={width} onFold={(run) => { setFinding(true); setOpenRun(run) }} />}
      </div>
      {!one && <div className="tf-detail" data-ui="고른 시도"><p className="tf-name"><b>{attemptNo(sel.id)}</b><strong>{sel.title}</strong><State a={sel} closed={p.closed} /></p><Details {...p} a={sel} links /></div>}
      {finding && <List {...p} openRun={openRun} setOpenRun={setOpenRun} />}
      {(p.data.skipped > 0 || p.data.duplicates.length > 0) && <p className="tf-note">{[p.data.skipped > 0 && t(`읽지 못한 기록 ${p.data.skipped}줄은 뺐습니다.`, `${p.data.skipped} unreadable line(s) left out.`), p.data.duplicates.length > 0 && t(`두 기기에서 같은 번호로 시작한 시도: ${p.data.duplicates.map(attemptNo).join(', ')}`, `Started under the same number on two computers: ${p.data.duplicates.map(attemptNo).join(', ')}`)].filter(Boolean).join(' ')}</p>}
    </WidgetBox>
  )
}

const State = ({ a, closed }: { a: Attempt; closed: boolean }) => <em className={cx('tf-state', look(a, closed))}>{attemptState(a, closed)}</em>

function Picture({ data, sel, closed, onPick, width, onFold }: FlowProps & { width: number; onFold(run: number): void }) {
  const list = data.attempts, pic = useMemo(() => drawFlow(list, sel, width), [list, sel, width]), scroller = useRef<HTMLDivElement>(null)
  const near = new Set(pic.lines.flatMap((l) => (l.from === sel || l.to === sel ? [l.from, l.to] : []))), hot = (l: { from: string; to: string }) => l.from === sel || l.to === sel
  // 그림이 칸보다 넓으면 고른 시도가 보이는 자리로
  useEffect(() => { const el = scroller.current, b = pic.boxes.find((x) => x.to === undefined && list[x.i]?.id === sel); if (el && b && (b.x < el.scrollLeft + pic.laneW || b.x + b.w > el.scrollLeft + el.clientWidth)) el.scrollLeft = b.x + b.w / 2 - el.clientWidth / 2 }, [pic, sel, list])
  return <div className="tf-scroll" ref={scroller}><div className={cx('tf-pic', pic.narrow && 'narrow')} style={{ width: pic.narrow ? '100%' : pic.w, height: pic.h }} data-ui="흐름 그림">
    <svg width={pic.w} height={pic.h} aria-hidden><Arrows />{pic.time.map((d, i) => <path key={i} className="time" d={d} />)}
      {[...pic.lines].sort((a, b) => Number(hot(a)) - Number(hot(b))).map((l) => <path key={`${l.from}-${l.to}`} className={cx('use', hot(l) && 'hot')} d={l.d} markerEnd={`url(#${hot(l) ? 'tf-mh' : 'tf-m'})`} data-from={l.from} data-to={l.to} />)}</svg>
    {pic.lanes.map((l, i) => <p key={i} className="tf-lane" style={pic.narrow ? { top: l.y, left: pic.laneW } : { top: l.y }}><span title={l.name} style={pic.narrow ? undefined : { width: pic.laneW - 8 }}>{l.name}{l.back && ` · ${BACK}`}</span></p>)}
    {pic.boxes.map((b) => {
      const style = { left: b.x, top: b.y, width: b.w, height: b.h }, a = list[b.i]!
      if (b.to !== undefined) return <button key={`f${b.i}`} type="button" className="tf-fold" style={style} data-ui="시도 묶음" aria-label={t(`${a.method} ${attemptNo(a.id)}부터 ${attemptNo(list[b.to]!.id)}까지 ${b.to - b.i + 1}건 목록 열기`, `${a.method}: open the list of ${b.to - b.i + 1} attempts from ${attemptNo(a.id)} to ${attemptNo(list[b.to]!.id)}`)} onClick={() => onFold(b.run)}>{pic.narrow && `${attemptNo(a.id)}~${attemptNo(list[b.to]!.id)} · `}{t(`${b.to - b.i + 1}건`, String(b.to - b.i + 1))}</button>
      return <button key={a.id} type="button" className={cx('tf-node', look(a, closed), a.id === sel && 'on', a.id !== sel && near.has(a.id) && 'near')} style={style} data-ui="시도 칸" data-ui-item={a.id} aria-pressed={a.id === sel} title={[a.title, attemptState(a, closed), a.end?.result].filter(Boolean).join(' · ')} onClick={() => onPick(a.id)}>
        <small>{attemptNo(a.id)}<em>{pic.narrow || b.w > 112 ? attemptState(a, closed) : a.end ? SHORT[a.end.outcome] : closed ? '' : t('진행', 'Now')}</em></small><b>{a.title}</b></button>
    })}
  </div></div>
}

const BACK = t('되돌아옴', 'returned')
/** 시도 하나의 기록. links = 쓴 근거와 다음으로도 글로 적는다 (집중에서는 양옆의 칸이 말한다) */
function Details({ data, a, sel, onPick, onRun, outputName, onOutput, links }: FlowProps & { a: Attempt; links?: boolean }) {
  const list = data.attempts, e = a.end, next = usedBy(list, a.id), i = list.indexOf(a), back = flowRuns(list).some((r) => r.back && r.from === i)
  const row = (name: string, text: ReactNode) => text ? <><dt>{name}</dt><dd>{text}</dd></> : null
  const refs = (ids: string[]) => ids.map((id) => <AttemptRef key={id} id={id} on={id === sel} onPick={onPick} />)
  return <Facts className="tf-facts">
    {row(t('이유', 'Why'), a.start.why)}
    {row(t('예상', 'Expected'), a.start.expect)}
    {row(t('바꾼 것', 'Changed'), a.change)}
    {row(t('결과', 'Result'), e?.result)}
    {row(t('예상과 비교', 'Compared'), e?.compare)}
    {row(t('배운 것', 'Learned'), e?.learned)}
    {row(t('방법', 'Method'), <>{a.method}{back && <> <Tag line>{BACK}</Tag></>}</>)}
    {row(t('실행 · 작업물', 'Runs · outputs'), e && e.runs.length + e.outputs.length > 0 && <span className="tf-refs">{e.runs.map((r) => <TextButton key={r} data-ui="시도의 실행" onClick={() => onRun(r)}>{r}</TextButton>)}{e.outputs.map((o) => <TextButton key={o} data-ui="시도의 작업물" onClick={() => onOutput(o)}>{outputName(o)}</TextButton>)}</span>)}
    {links && <>{row(t('쓴 근거', 'Rests on'), a.uses.length ? <span className="tf-refs">{refs(a.uses)}</span> : <span className="muted">{NO_USES}</span>)}
      {row(t('다음으로', 'Led to'), next.length > 0 && <span className="tf-refs">{refs(next)}</span>)}</>}
    {row(t('적은 때', 'Recorded'), <span className="muted">{[shortStamp(a.start.at), e && shortStamp(e.at)].filter(Boolean).join(' ~ ')}{a.fixes.length > 0 && ` · ${t(`수정 ${a.fixes.length}번`, `edited ${a.fixes.length}×`)}`}</span>)}
  </Facts>
}
const NO_USES = t('적어 둔 근거가 없습니다.', 'No ground recorded.')

/** 집중: 시도 하나를 세 칸으로. 왼쪽은 쓴 근거, 가운데는 이 시도, 오른쪽은 이 시도를 근거로 쓴 것 */
function Focus({ narrow, a, ...p }: FlowProps & { a: Attempt; narrow: boolean }) {
  const box = useRef<HTMLDivElement>(null), [paths, setPaths] = useState<string[]>([])
  const byId = new Map(p.data.attempts.map((x) => [x.id, x])), before = a.uses.flatMap((id) => byId.get(id) ?? []), after = usedBy(p.data.attempts, a.id).flatMap((id) => byId.get(id) ?? [])
  const key = `${a.id}/${before.map((x) => x.id).join()}/${after.map((x) => x.id).join()}/${narrow}`
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const draw = () => {
      const f = el.getBoundingClientRect(), of = (e: Element) => { const q = e.getBoundingClientRect(); return { l: q.left - f.left, r: q.right - f.left, t: q.top - f.top, b: q.bottom - f.top, m: (q.top + q.bottom) / 2 - f.top } }
      const mid = el.querySelector('.tf-col.me .tf-card')
      if (!mid) return
      const me = of(mid), ins = [...el.querySelectorAll('.tf-col.in .tf-card')].map(of), outs = [...el.querySelectorAll('.tf-col.out .tf-card')].map(of)
      const turn = (x1: number, y1: number, k: number, x2: number, y2: number) => roundPath(Math.abs(y1 - y2) < 2 ? [[x1, y2], [x2, y2]] : [[x1, y1], [k, y1], [k, y2], [x2, y2]])
      setPaths(narrow ? [...(ins.length ? [`M30 ${ins.at(-1)!.b}V${me.t - 1}`] : []), ...(outs.length ? [`M30 ${me.b}V${outs[0]!.t - 1}`] : [])]
        : [...ins.map((q) => turn(q.r, q.m, me.l - 20, me.l - 1, me.m)), ...outs.map((q) => turn(me.r, me.m, me.r + 20, q.l - 1, q.m))])
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    return () => ro.disconnect()
  }, [key, narrow])
  const card = (x: Attempt, note: string) => <button key={x.id} type="button" className={cx('tf-card', look(x, p.closed))} data-ui="시도 칸" data-ui-item={x.id} onClick={() => p.onPick(x.id)}><small>{attemptNo(x.id)}<State a={x} closed={p.closed} /></small><b>{x.title}</b><span>{note}</span></button>
  const col = (side: string, title: string, cards: ReactNode[], none: string) => <div className={`tf-col ${side}`}><h3>{title}{cards.length > 1 && <small> {cards.length}</small>}</h3><div>{cards.length ? cards : <p className="muted">{none}</p>}</div></div>
  return <div className="tf-focus" ref={box} data-ui="흐름 집중">
    <svg aria-hidden><Arrows />{paths.map((d, i) => <path key={i} className="use hot" d={d} markerEnd="url(#tf-mh)" />)}</svg>
    {col('in', t('쓴 근거', 'Rests on'), before.map((x) => card(x, x.end?.result ?? x.start.why)), NO_USES)}
    {col('me', t('이 시도', 'This attempt'), [<div key={a.id} className={cx('tf-card on', look(a, p.closed))} data-ui="고른 시도"><small>{attemptNo(a.id)}<State a={a} closed={p.closed} /></small><b>{a.title}</b><Details {...p} a={a} /></div>], '')}
    {col('out', t('다음으로', 'Led to'), after.map((x) => card(x, x.start.why)), t('이 시도를 근거로 쓴 시도가 없습니다.', 'No attempt rests on this one.'))}
  </div>
}

/** 한 번에 보이는 줄 수 */
const FEW = 8
/** 목록과 찾기: 이어진 같은 방법끼리 묶어 최근 것부터 */
function List({ data, sel, closed, onPick, openRun, setOpenRun }: FlowProps & { openRun: number | null; setOpenRun(run: number | null): void }) {
  const list = data.attempts, [q, setQ] = useState(''), [only, setOnly] = useState<'all' | Exclude<keyof typeof OUTCOME, 'stopped'>>('all'), [more, setMore] = useState<string | null>(null)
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
