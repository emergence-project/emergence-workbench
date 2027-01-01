// 병합 편집기: 위는 저장본 | 내 초안 전체를 줄 맞춰 나란히, 아래는 고칠 수 있는 병합 결과 전체 (VS Code의 Merge Editor와 같은 배치와 고르는 법).
// 창은 따로 만들지 않는다: 크게 보기(PictureGallery) 안의 본문이다. 여러 파일이면 창의 머리줄이 「파일 ‹ 1 / 3 ›」으로 넘기고, 파일 안의 변경은 비교 칸 머리줄의 ↑ ↓로 옮긴다.
// 견주는 셈은 mergeText.ts, 결과 칸은 mergeResult.ts, 고르던 것의 보존은 mergeFile.ts
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { EditorView } from '@codemirror/view'
import { changedFlags } from '@rw/core'
import { rangesOf, wordsOf, worthPainting } from './diffPaint'
import { useDragHeight } from './dragHeight'
import { t } from './i18n'
import { Icon } from './icons'
import { chunkAt, forgetMerge, keepMerge, openMerge, partAtOf, unsettled, type MergeFile, type Merging } from './mergeFile'
import { posOf, resultView, type ResultView } from './mergeResult'
import { hasSide, isChange, isOpen, toggle, type Chunk, type Mark, type Pick } from './mergeText'
import { Banner } from './parts/Banner'
import { Button, IconButton } from './parts/Button'
import { cx } from './parts/cx'
import { DecideBar } from './parts/DecideBar'
import { Empty } from './parts/Empty'
import { HeadBar } from './parts/HeadBar'
import { LinkChip } from './parts/LinkChip'
import { Segmented } from './parts/Segmented'
import { Tag } from './parts/Tag'
import { PictureGallery } from './PictureGallery'
import { pillZoom } from './viewZoom'

type Side = 'now' | 'mine'
const SIDES: readonly Side[] = ['now', 'mine']
const SIDE: Record<Side, string> = { now: t('저장본', 'Saved version'), mine: t('내 초안', 'My draft') }
/** 그 선택이 넣은 쪽들 (넣은 차례) */
const sidesOf = (pick: string): Side[] => pick.split('+').flatMap((s) => (s === 'now' || s === 'mine' ? [s] : []))
const varsOf = (vars: Record<string, number>): CSSProperties => vars
const said = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** 다른 곳의 저장을 살피는 사이 */
const LOOK_MS = 15_000

/** 결과 칸의 토막 위 한 줄 */
function stateOf(c: Chunk, pick: Pick): string {
  if (pick === 'edited') return t('직접 수정', 'Edited by hand')
  if (c.kind === 'both') return t('둘 다 같게 수정 · 반영', 'Same change on both sides · included')
  // 지운 것은 결과에 줄이 없으므로 글로 밝힌다
  const gone = (pick === 'now' || pick === 'mine') && !c[pick].length
  if (gone) return c.kind === 'clash' ? t(`충돌 · ${SIDE[pick]}대로 삭제`, `Conflict · deleted as in ${SIDE[pick].toLowerCase()}`) : t(`${SIDE[pick]}대로 자동 삭제`, `Deleted automatically as in ${SIDE[pick].toLowerCase()}`)
  if (c.kind === 'now' || c.kind === 'mine') return pick === 'none' ? t(`${SIDE[c.kind]} 수정 제외`, `${SIDE[c.kind]} change left out`) : t(`${SIDE[c.kind]} 자동 반영`, `${SIDE[c.kind]} change included`)
  if (pick === 'none') return t('충돌 · 미해결', 'Conflict · unresolved')
  if (pick === 'base') return t('충돌 · 처음 글 유지', 'Conflict · original text kept')
  return t(`충돌 · ${sidesOf(pick).map((s) => SIDE[s]).join(' + ')} 반영`, `Conflict · ${sidesOf(pick).map((s) => SIDE[s]).join(' + ')} included`)
}

/** 줄마다 칠할 낱말: 처음 글에서 달라진 것만 */
function inkOf(base: string[], lines: string[]): [number, number][][] {
  const text = lines.join('\n'), b = wordsOf(text), a = wordsOf(base.join('\n'))
  const flags = changedFlags(a.map((w) => w.key), b.map((w) => w.key))
  if (!flags || !worthPainting(flags)) return lines.map(() => [])
  const ranges = rangesOf(b, flags.b)
  let at = 0
  return lines.map((line) => {
    const from = at, to = at + line.length
    at = to + 1
    return ranges.flatMap(([s, e]): [number, number][] => (e > from && s < to ? [[Math.max(s, from) - from, Math.min(e, to) - from]] : []))
  })
}
function inked(line: string, ranges: [number, number][]): ReactNode {
  if (!ranges.length) return line || '\u200b' // 빈 줄: 취소선이 그어지지 않게 폭 없는 글자로 높이만 잡는다
  const out: ReactNode[] = []
  let at = 0
  for (const [s, e] of ranges) { out.push(line.slice(at, s), <mark key={s}>{line.slice(s, e)}</mark>); at = e }
  return [...out, line.slice(at)]
}

/** 한쪽 토막의 상태. 색과 함께 글로도 적는다 */
const lookOf = (c: Chunk, pick: Pick, side: Side) => c.kind === 'same' ? '' : c.kind === 'both' ? 'in' : c.kind !== 'clash' && c.kind !== side ? (pick === c.kind && !c[c.kind].length ? 'out' : 'idle')
  : isOpen(c, pick) ? 'open' : pick === 'edited' ? 'idle' : hasSide(pick, side) ? 'in' : 'out'

function Choose({ c, pick, side, both, onPick }: { c: Chunk; pick: Pick; side: Side; both: boolean; onPick(next: Pick): void }) {
  if (c.kind === 'both') return side === 'now' ? <span>{t('둘 다 같게 수정', 'Same change on both sides')}</span> : null
  if ((c.kind === 'now' || c.kind === 'mine') && c.kind !== side) return <span>{!c[c.kind].length ? t(`${SIDE[c.kind]}에서 삭제`, `Deleted in the ${SIDE[c.kind].toLowerCase()}`) : t(`${SIDE[c.kind]}만 수정`, `Only the ${SIDE[c.kind].toLowerCase()} changed`)}</span>
  const on = hasSide(pick, side), gone = !c[side].length
  const order = on && pick.includes('+') ? ` ${pick.split('+').indexOf(side) + 1}` : ''
  const name = c.kind === 'clash' ? (gone ? t(`${SIDE[side]}대로 삭제`, `Delete as in ${SIDE[side].toLowerCase()}`) : t(`${SIDE[side]} 반영`, `Include ${SIDE[side].toLowerCase()}`))
    : on ? (gone ? t('삭제 자동 반영', 'Deletion included') : t('자동 반영', 'Included automatically')) : pick === 'edited' ? t('직접 수정함', 'Edited by hand') : t('제외함', 'Left out')
  return <button type="button" role="checkbox" aria-checked={on} className="mg-check" data-ui="병합 반영" title={both && c.kind === 'clash' ? t('둘 다 고르면 누른 차례로 이어 넣습니다', 'Tick both to include them in the order you tick') : undefined}
    onClick={() => onPick(toggle(c, pick, side, both))}><i className="mg-box">{on && Icon.check}</i>{name}{order}</button>
}

/** 안 고친 글이 길면 이만큼씩 나눠, 화면 밖의 묶음은 그리기를 미룬다 */
const ROWS = 80
const ChunkRows = memo(function ChunkRows({ c, i, no, pick, at, both, from, head, onPick }: { c: Chunk; i: number; /** 몇 번째 변경인가 */ no: number; pick: Pick; at: boolean; both: boolean; from: Record<Side, number>; head?(line: string): boolean; onPick(i: number, next: Pick, side: Side): void }) {
  const ink = useMemo(() => (c.kind === 'same' ? null : { now: inkOf(c.base, c.now), mine: inkOf(c.base, c.mine) }), [c])
  const n = Math.max(c.now.length, c.mine.length), open = isOpen(c, pick)
  const cell = (side: Side, k: number) => {
    const line = c[side][k]
    return line === undefined ? <div key={side} className={`mg-cell gap side-${side}`} /> : <div key={side} className={cx('mg-cell', `side-${side}`, lookOf(c, pick, side), head?.(line) && 'mg-h')}><span className="mg-no" aria-hidden>{from[side] + k + 1}</span><span className="mg-text">{inked(line, ink?.[side][k] ?? [])}</span></div>
  }
  const rows = Array.from({ length: n }, (_, k) => <div key={k} className="mg-row">{SIDES.map((s) => cell(s, k))}</div>)
  if (c.kind === 'same') return <div data-chunk={i}>{Array.from({ length: Math.ceil(n / ROWS) }, (_, b) => <div key={b} className="mg-far" style={varsOf({ '--n': Math.min(ROWS, n - b * ROWS) })}>{rows.slice(b * ROWS, (b + 1) * ROWS)}</div>)}</div>
  return <section data-chunk={i} className={cx('mg-chunk', open && 'open', at && 'at')} data-ui="병합 변경" aria-label={`${t('변경', 'Change')} ${no}: ${stateOf(c, pick)}`}>
    <div className="mg-row mg-head">{SIDES.map((side) => <div key={side} className={cx('mg-cell', `side-${side}`, lookOf(c, pick, side))}>
      <span className="mg-no" /><Choose c={c} pick={pick} side={side} both={both} onPick={(p) => onPick(i, p, side)} />
      {open && <Tag caution>{t('미해결', 'Unresolved')}</Tag>}</div>)}</div>
    {rows}
  </section>
})

/** 세 칸의 본문. 저장본이 바뀌면 통째로 새로 연다 (key) */
function MergePane({ file, m, zoom, onSave, onCount, busy, error }: { /** 남은 충돌 수가 바뀌었다 */ onCount?(open: number): void; file: MergeFile; m: Merging; zoom: number; busy: boolean; error: string | null; onSave(lines: string[], marks: Mark[]): void }) {
  const [now, setNow] = useState({ lines: m.lines, marks: m.marks })
  const changes = useMemo(() => m.chunks.flatMap((c, i) => (isChange(c) ? [i] : [])), [m])
  const froms = useMemo(() => { const at = { now: 0, mine: 0 }; return m.chunks.map((c) => { const from = { ...at }; at.now += c.now.length; at.mine += c.mine.length; return from }) }, [m])
  const spots = useMemo(() => { const size = m.chunks.map((c) => Math.max(c.now.length, c.mine.length) + (isChange(c) ? 1 : 0)), all = size.reduce((a, b) => a + b, 0) || 1; let sum = 0; return size.map((n) => { const p = (sum / all) * 100; sum += n; return p }) }, [m])
  const open = changes.filter((i) => isOpen(m.chunks[i]!, now.marks[i]!.pick))
  useEffect(() => onCount?.(open.length), [open.length]) // eslint-disable-line react-hooks/exhaustive-deps -- 수가 바뀔 때만
  const [at, setAt] = useState(() => open[0] ?? changes[0] ?? -1)
  const [side, setSide] = useState<Side>('mine')
  const [height, drag] = useDragHeight('rw-merge-result', 300, 140, 1200)
  const host = useRef<HTMLDivElement>(null), top = useRef<HTMLDivElement>(null), result = useRef<ResultView | null>(null)
  /** 지금 사용자가 굴리는 칸: 그 칸만 다른 칸을 움직인다 */
  const lead = useRef<'top' | 'bottom' | null>(null)
  const save = useRef(() => {})

  useEffect(() => {
    const r = resultView(host.current!, {
      chunks: m.chunks, lines: m.lines, marks: m.marks, head: file.head,
      words: { say: (i, pick) => stateOf(m.chunks[i]!, pick), keepBase: t('처음 글 유지', 'Keep original'), label: t('병합 결과', 'Merge result') },
      onChange: (lines, marks) => { keepMerge(file.key, m, lines, marks); setNow({ lines, marks }) },
      onSave: () => save.current(),
    })
    result.current = r
    return () => { result.current = null; r.destroy() }
  }, [m]) // eslint-disable-line react-hooks/exhaustive-deps -- 파일이나 저장본이 바뀌면 key로 새로 연다
  useEffect(() => { result.current?.view.requestMeasure() }, [zoom, height])

  /** 토막마다 위 칸과 아래 칸의 높이 */
  const anchors = (): [number, number][] => {
    const view = result.current?.view, box = top.current
    if (!view || !box) return []
    const marks = result.current!.marks(), pad = view.documentPadding.top, { doc } = view.state
    const out = [...box.querySelectorAll<HTMLElement>('[data-chunk]')].map((el): [number, number] => {
      const line = marks[Number(el.dataset.chunk)]!.at
      return [el.offsetTop, line >= doc.lines ? view.contentHeight : view.lineBlockAt(posOf(doc, line)).top + pad]
    })
    return [[0, 0], ...out, [box.scrollHeight, view.scrollDOM.scrollHeight]]
  }
  const follow = (from: 'top' | 'bottom') => {
    const view = result.current?.view, box = top.current
    if (!view || !box || lead.current !== from) return
    const a = from === 'top' ? box : view.scrollDOM, b = from === 'top' ? view.scrollDOM : box, k = from === 'top' ? 0 : 1
    const room = a.scrollHeight - a.clientHeight, p = room > 0 ? a.scrollTop / room : 0, y = a.scrollTop + p * a.clientHeight
    const points = anchors()
    let i = 0
    while (i < points.length - 2 && points[i + 1]![k] <= y) i++
    const [s, e] = [points[i]!, points[i + 1]!], span = e[k] - s[k]
    b.scrollTop = s[1 - k]! + (span > 0 ? (y - s[k]) / span : 0) * (e[1 - k]! - s[1 - k]!) - p * b.clientHeight
  }
  const show = (i: number) => {
    const r = result.current, box = top.current, el = box?.querySelector<HTMLElement>(`[data-chunk="${i}"]`)
    if (!r || !box || !el) return
    lead.current = null
    const c = m.chunks[i]!, { kind } = c
    // 좁은 창은 한쪽만 보이므로 고친 쪽을, 지운 것이면 지운 글이 있는 쪽을 보인다. 그 높이로 자리를 재야 해서 바로 그린다
    flushSync(() => { setAt(i); if (kind === 'now' || kind === 'mine') setSide(c[kind].length ? kind : kind === 'now' ? 'mine' : 'now') })
    r.focusChunk(i)
    box.scrollTop = el.offsetTop - Math.max(0, Math.min(box.clientHeight / 3, (box.clientHeight - el.offsetHeight) / 2))
    r.view.dispatch({ effects: EditorView.scrollIntoView(posOf(r.view.state.doc, r.marks()[i]!.at), { y: 'center' }) })
  }
  // 열면 첫 충돌부터
  useEffect(() => { const id = requestAnimationFrame(() => { if (at >= 0) show(at) }); return () => cancelAnimationFrame(id) }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 열 때 한 번
  const pick = useRef((i: number, next: Pick, from: Side) => { lead.current = null; setAt(i); setSide(from); result.current?.pick(i, next) }).current
  const k = changes.indexOf(at), step = (d: number) => { const i = changes[k + d]; if (i !== undefined) show(i) }

  const check = useMemo(() => file.check?.(now.lines, partAtOf(m, now.marks)) ?? {}, [now, m, file])
  const count = (f: (c: Chunk, p: Pick) => boolean) => changes.filter((i) => f(m.chunks[i]!, now.marks[i]!.pick)).length
  const auto = count((c, p) => c.kind !== 'clash' && p !== 'none' && p !== 'edited'), out = count((c, p) => c.kind !== 'clash' && p === 'none'), hand = count((_, p) => p === 'edited')
  const note = [auto && t(`자동 반영 ${auto}`, `${auto} included automatically`), out && t(`제외 ${out}`, `${out} left out`), hand && t(`직접 수정 ${hand}`, `${hand} edited by hand`), check.note].filter(Boolean).join(' · ')
  const toLine = (line: number) => {
    const r = result.current
    if (!r) return
    lead.current = 'bottom'
    const pos = posOf(r.view.state.doc, line)
    r.view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) }); r.view.focus()
  }
  const next = open.find((i) => i > at) ?? open[0]
  const ready = !open.length && !check.bad
  save.current = () => { if (ready && !busy) onSave(now.lines, now.marks); else if (next !== undefined) show(next); else if (check.bad) toLine(check.bad.line) }
  const leads = (who: 'top' | 'bottom') => { const on = () => { lead.current = who }; return { onPointerEnter: on, onPointerDown: on, onWheel: on, onTouchStart: on, onKeyDown: on } }

  return <>
    <div className="mg-heads" data-ui="병합 비교 머리줄">
      <div className="mg-title">{SIDE.now}</div>
      <div className="mg-title side-mine">{SIDE.mine}</div>
      <Segmented small className="mg-side" role="group" aria-label={t('위에서 볼 글', 'Text to show above')}>{SIDES.map((s) => <button key={s} type="button" className={s === side ? 'on' : ''} aria-pressed={s === side} onClick={() => setSide(s)}>{SIDE[s]}</button>)}</Segmented>
      <div className="mg-nav" role="group" aria-label={t('변경 사이 이동', 'Move between changes')}>
        <span>{t('변경', 'Change')} {k + 1}/{changes.length}</span>
        <IconButton sm data-ui="이전 변경" data-tip={t('이전 변경', 'Previous change')} aria-label={t('이전 변경', 'Previous change')} disabled={k <= 0} onClick={() => step(-1)}>{Icon.up}</IconButton>
        <IconButton sm data-ui="다음 변경" className="tip-end" data-tip={t('다음 변경', 'Next change')} aria-label={t('다음 변경', 'Next change')} disabled={k >= changes.length - 1} onClick={() => step(1)}>{Icon.down}</IconButton>
      </div>
    </div>
    <div className="mg-view">
    <div ref={top} className={cx('mg-compare', `show-${side}`)} data-ui="병합 비교" tabIndex={0} role="region" aria-label={t('저장본과 내 초안 비교', 'Saved version and my draft')} {...leads('top')} onScroll={() => follow('top')}>
      <div className="mg-rows">{m.chunks.map((c, i) => <ChunkRows key={i} c={c} i={i} no={changes.indexOf(i) + 1} pick={now.marks[i]!.pick} at={i === at} both={file.both?.(c) ?? true} from={froms[i]!} head={file.head} onPick={pick} />)}</div>
    </div>
    {/* 문서 전체에서 변경이 있는 곳: 미해결은 굵고 진하게 */}
    <div className="mg-map" aria-hidden>{changes.map((i) => <i key={i} className={cx(isOpen(m.chunks[i]!, now.marks[i]!.pick) && 'open', i === at && 'at')} style={{ top: `${spots[i]}%` }} />)}</div>
    </div>
    <div className="mg-bottom" style={{ height }}>
      <div className="row-resizer" role="separator" aria-orientation="horizontal" onPointerDown={drag} />
      <div className="mg-heads"><div className="mg-title">{t('병합 결과', 'Merge result')}</div></div>
      <div ref={host} className="mg-result" data-ui="병합 결과" {...leads('bottom')} onScrollCapture={() => follow('bottom')}
        onClick={() => { const r = result.current; if (!r) return; const i = chunkAt(r.marks(), r.view.state.doc.lineAt(r.view.state.selection.main.head).number - 1); if (isChange(m.chunks[i]!)) { setAt(i); r.focusChunk(i) } }} />
    </div>
    <DecideBar title={error ?? (open.length ? t(`고르지 않은 충돌 ${open.length}곳`, `${open.length} unresolved conflict${open.length > 1 ? 's' : ''}`) : check.bad ? t(`${check.bad.line + 1}번째 줄: ${check.bad.say}`, `Line ${check.bad.line + 1}: ${check.bad.say}`) : t('충돌을 모두 해결했습니다', 'All conflicts are resolved'))} note={note}>
      {next !== undefined ? <Button primary data-ui="다음 충돌로" onClick={() => show(next)}>{t('다음 충돌로', 'Next conflict')}</Button>
        : check.bad ? <Button primary data-ui="저장할 수 없는 줄로" onClick={() => toLine(check.bad!.line)}>{t('그 줄로', 'Go to that line')}</Button>
          : <Button primary data-ui="병합 저장" disabled={busy} onClick={() => save.current()}>{busy ? t('저장 중…', 'Saving…') : t('저장', 'Save')}</Button>}
    </DecideBar>
  </>
}

/** 파일 하나의 병합. 창의 본문 자리에 그린다. onSaved = 저장했다, onCount = 남은 충돌 수, onGone = 비교할 초안이 없다 */
export function MergeView({ file, onSaved, onGone, onCount }: { file: MergeFile; onCount?(open: number): void; onSaved(): void; onGone(): void }) {
  const [m, setM] = useState<Merging | null>(null)
  const [round, setRound] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [stale, setStale] = useState(false)
  const [told, setTold] = useState(false)
  const live = useRef(true), latest = useRef(file)
  latest.current = file
  const open = async () => {
    setError(null)
    try {
      const next = await openMerge(latest.current)
      if (!live.current) return
      if (!next) { onGone(); return }
      setM(next); setRound((n) => n + 1); setStale(false); setTold(next.again)
    } catch (e) { if (live.current) setError(said(e)) }
  }
  useEffect(() => { live.current = true; void open(); return () => { live.current = false } }, [file.key]) // eslint-disable-line react-hooks/exhaustive-deps
  // 비교하는 사이 다른 곳에서 저장했나: 창으로 돌아올 때와 가끔 살핀다. 알리기만 하고, 다시 견주는 것은 사용자가 누른다
  const hash = m?.hash
  useEffect(() => {
    if (!hash || stale || busy) return
    const look = () => { if (!document.hidden) void latest.current.read().then((r) => { if (live.current && r && r.hash !== hash) setStale(true) }, () => {}) }
    const id = window.setInterval(look, LOOK_MS)
    window.addEventListener('focus', look)
    return () => { window.clearInterval(id); window.removeEventListener('focus', look) }
  }, [hash, stale, busy])
  const save = async (lines: string[], marks: Mark[]) => {
    if (!m) return
    setBusy(true); setError(null)
    try {
      if (await file.save(lines, partAtOf(m, marks), m.hash)) { forgetMerge(file.key); onSaved(); return }
      // 저장 직전에 다른 곳에서 먼저 저장했다: 덮지 않고, 고른 것을 지킨 채 다시 견준다
      keepMerge(file.key, m, lines, marks)
      await open()
    } catch (e) { if (live.current) setError(said(e)) } finally { if (live.current) setBusy(false) }
  }
  return <div className="merge" data-ui="병합 편집기" style={varsOf({ '--mg-z': zoom })}>
    <HeadBar zoom={pillZoom(zoom, setZoom)} />
    {stale ? <Banner data-ui="병합 저장본 바뀜"><span>{t('저장본이 또 바뀌었습니다. 다시 비교해도 고른 것과 수정한 글은 남습니다.', 'The saved version changed while you were comparing. Comparing again keeps your choices and edits.')}</span><Button sm onClick={() => void open()}>{t('다시 비교', 'Compare again')}</Button></Banner>
      : told && <Banner data-ui="병합 다시 비교함" onClose={() => setTold(false)}><span>{t('바뀐 저장본과 다시 비교했습니다. 내 초안에 지금까지 고른 것을 담았습니다.', 'The saved version changed, so this was compared again. My draft now includes the choices you had made.')}</span></Banner>}
    {m?.moved && <p className="mg-moved">{t('장 순서가 서로 달라 한쪽 순서에 맞춰 나란히 놓았습니다.', 'The chapters are in a different order, so both sides are lined up in one order.')}</p>}
    {m ? <MergePane key={round} file={file} m={m} zoom={zoom} busy={busy} error={error} onCount={onCount} onSave={(l, k) => void save(l, k)} />
      : error ? <Banner danger>{error}</Banner> : <Empty center>{t('읽는 중…', 'Reading…')}</Empty>}
  </div>
}

/** 병합 편집기를 연 크게 보기 창. 저장한 파일은 목록에서 빠지고 다음 파일이 온다. 닫아도 초안과 고른 것은 남는다 */
export function MergeGallery({ files, onClose, onSaved }: { files: MergeFile[]; onClose(): void; /** rest = 남은 파일 수 */ onSaved(file: MergeFile, rest: number): void }) {
  const [done, setDone] = useState<string[]>([])
  const left = files.filter((f) => !done.includes(f.key))
  const drop = (f: MergeFile) => setDone((xs) => [...xs, f.key])
  // 파일 목록에 적을 남은 충돌 수: 연 파일은 그 화면이 알리고, 아직 열지 않은 파일은 한 번 견주어 센다
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    for (const f of files.slice(1)) void openMerge(f).then((m) => { if (live && m) setCounts((c) => ({ [f.key]: unsettled(m), ...c })) }, () => {})
    return () => { live = false }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 창을 열 때 한 번
  const noteOf = (n: number | undefined) => (n === undefined ? undefined : n ? t(`미해결 ${n}`, `${n} unresolved`) : t('해결', 'Resolved'))
  return <PictureGallery start={0} onClose={onClose} pager={t('파일', 'File')}
    pictures={left.map((f) => ({ src: f.key, label: f.title, alt: t(`${f.title} 병합`, `Merge ${f.title}`), chip: <LinkChip {...f.chip}>{f.title}</LinkChip>, note: noteOf(counts[f.key]) }))}
    own={(p) => { const f = left.find((x) => x.key === p.src); return f && <MergeView key={f.key} file={f} onCount={(n) => setCounts((c) => ({ ...c, [f.key]: n }))} onGone={() => drop(f)} onSaved={() => { drop(f); onSaved(f, left.length - 1) }} /> }} />
}
