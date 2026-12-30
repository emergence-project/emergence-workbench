// HTML 슬라이드의 글을 보던 자리에서 고친다 (12/27 시안 A). 슬라이드는 가둔 틀(서버 slideFrame.ts) 안에 있고 원본은 slideEdit.ts가 고친다.
// 도구(굵게 · 크기 · 색 · 되돌리기)는 위의 알약 막대에 있다 (OutputTab.tsx). 저장은 그 막대에서만: 틀의 말로는 저장하지 않는다
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { outputsApi, type OutputRow } from './api'
import type { OutputEdit } from './outputEdit'
import { qk } from './queries'
import { addToDeck, applyChanges, editDeck, readChange, readDeck, readMove, readStyle, removeBox, scanSlides, SIZE_MAX, SIZE_MIN, slideColors, slideTextName, stampSlides, type Slide, type SlideAdd, type SlideChange, type SlideMove, type SlideStyle, type Tag } from './slideEdit'
import { Icon } from './icons'
import { t } from './i18n'
import { IconButton } from './parts/Button'
import { cx } from './parts/cx'
import { MoreMenu } from './parts/MoreMenu'
import { PillButton, PillColor } from './parts/PillBar'
import { WebPage } from './WebPage'

/** 작업물마다 마지막에 본 장: 「보기」와 「수정」을 오가도 같은 장에서 연다 (앱을 켜 둔 동안만) */
const places = new Map<string, number>()
const said = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null && 'slides' in v ? { ...v } : null)
const keepPlace = (key: string, at: unknown): boolean => {
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 1 || at >= 10_000) return false
  places.set(key, at)
  return true
}

/** 「보기」: 보던 장에서 열고, 지금 장을 기억한다. url = 가둔 틀의 주소 (판이 바뀌면 key도 바꾼다), v = 앞 판 */
export function SlidePage({ rid, o, v, stamp, url, zoom }: { rid: string; o: OutputRow; v?: number; /** 판의 열쇠 (OutputBody의 stampOf) */ stamp: string; url: string; zoom: number }) {
  const key = `${rid}/${o.id}`
  const frame = useRef<HTMLIFrameElement>(null)
  const [at, setAt] = useState(() => places.get(key) ?? 1)
  /** 아래 줄이 그릴 원본 */
  const text = useQuery({ queryKey: qk.outputText(rid, o.id, v ? `v${v}` : stamp), queryFn: () => outputsApi(rid).text(o.id, v) }).data
  // 여는 때의 장만 주소에 적는다: 넘길 때마다 바뀌면 틀을 다시 읽는다
  const [src] = useState(() => `${url}&at=${places.get(key) ?? 0}`)
  useEffect(() => {
    const hear = (e: MessageEvent<unknown>) => {
      const from = e.source
      // 말은 감싼 쪽 안의 슬라이드가 보낸다
      if (from && 'parent' in from && frame.current && from.parent === frame.current.contentWindow && keepPlace(key, said(e.data)?.at)) setAt(places.get(key) ?? 1)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, [key])
  // 감싼 쪽에는 말을 넘길 스크립트가 없다: 그 안의 슬라이드에 바로 보낸다
  const go = (n: number) => { places.set(key, n); setAt(n); frame.current?.contentWindow?.[0]?.postMessage({ go: n }, '*') }
  return <>
    <WebPage frame={frame} src={src} title={o.name} zoom={zoom} />
    {text !== undefined && <SlideStrip html={text} at={at} onGo={go} />}
  </>
}

const STRIP_WAIT = 700
/** 이전 · 이후 슬라이드의 줄 (12/28 시안 A): 누른 장으로 간다. 작은 그림도 가둔 틀(서버 slideFrame.ts의 SLIDE_STRIP) 안에서 그린다 */
function SlideStrip({ html, at, onGo }: { html: string; at: number; onGo(n: number): void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [count, setCount] = useState<number>()
  const latest = useRef({ html, at, onGo, sent: '' })
  Object.assign(latest.current, { html, at, onGo })
  const send = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
  const draw = () => { const l = latest.current; if (l.sent === l.html) return; l.sent = l.html; send({ page: l.html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/(\d*\.?\d+)(vw|vh)\b/g, (_, n: string, u: string) => `${Number(n) * (u === 'vw' ? 12.8 : 7.2)}px`), cur: l.at }) }
  useEffect(() => {
    const hear = (e: MessageEvent<unknown>) => {
      if (!frame.current || e.source !== frame.current.contentWindow || typeof e.data !== 'object' || !e.data || !('strip' in e.data)) return
      const m: Record<string, unknown> = { ...e.data }
      if (m.ready) { latest.current.sent = ''; draw() }
      if (typeof m.count === 'number') setCount(m.count)
      if (typeof m.pick === 'number' && Number.isInteger(m.pick) && m.pick > 0) latest.current.onGo(m.pick)
    }
    window.addEventListener('message', hear)
    return () => window.removeEventListener('message', hear)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- 지금 값은 latest로 읽는다
  // 고치는 동안에는 잠깐 멈췄을 때 다시 그린다: 큰 슬라이드에서 글자를 칠 때마다 그리면 느리다
  useEffect(() => { if (!latest.current.sent) return; const id = window.setTimeout(draw, STRIP_WAIT); return () => window.clearTimeout(id) }, [html]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => send({ cur: at }), [at])
  // 스크립트가 장을 만드는 쪽은 그릴 장이 없다
  if (count === 0) return null
  return <div className="slide-strip" data-ui="슬라이드 줄">
    <IconButton sm data-tip={t('이전 슬라이드', 'Previous slide')} aria-label={t('이전 슬라이드', 'Previous slide')} disabled={at <= 1} onClick={() => onGo(at - 1)}>{Icon.back}</IconButton>
    <iframe ref={frame} title={t('슬라이드 목록', 'Slides')} src={outputsApi('').slideStripUrl} sandbox="allow-scripts" referrerPolicy="no-referrer" />
    <IconButton sm className="tip-end" data-tip={t('다음 슬라이드', 'Next slide')} aria-label={t('다음 슬라이드', 'Next slide')} disabled={at >= (count ?? 1)} onClick={() => onGo(at + 1)}>{Icon.forward}</IconButton>
  </div>
}

/** 막대의 도구가 쓰는 것: 지금 누른 글의 모양(없으면 null)과 되돌릴 수. add가 없으면 장을 더할 수 없는 쪽이다 */
export interface SlideNow { style: SlideStyle | null; undo: number; colors: string[]; one: boolean; set(style: SlideStyle): void; back(): void; add?: ((what: SlideAdd) => void) | undefined; /** 고른 상자를 지운다. 고른 것이 없으면 없다 */ drop?: (() => void) | undefined }

const readDoc = (html: string) => { const { texts, boxes } = scanSlides(html); return { html, texts, boxes, colors: slideColors(html, texts) } }

export function SlideEditor({ rid, o, e, zoom, onNow }: { rid: string; o: OutputRow; e: OutputEdit; zoom: number; onNow(now: SlideNow | null): void }) {
  const key = `${rid}/${o.id}`
  const frame = useRef<HTMLIFrameElement>(null)
  const [at, setAt] = useState(() => places.get(key) ?? 1)
  // 처음 연 글을 바탕으로 고친 글들만 갈아 끼운다: 틀은 고치는 동안 다시 읽지 않는다. 장이나 상자를 더하고 뺄 때만 새 바탕으로 다시 연다
  const [doc, setDoc] = useState(() => ({ ...readDoc(e.text), enter: undefined as number | undefined, held: false }))
  /** 장 · 상자를 더하고 빼기 전의 원본들 (되돌리기) */
  const past = useRef<{ html: string; at: number }[]>([])
  const ready = useRef(false)
  const latest = useRef({ e, onNow, at })
  latest.current = { e, onNow, at }
  const send = (m: object) => frame.current?.contentWindow?.postMessage(m, '*')
  const go = (n: number) => { places.set(key, n); setAt(n); send({ go: n }) }
  useEffect(() => {
    const changes = new Map<number, SlideChange>(), moves = new Map<number, SlideMove>()
    let slides: Slide[] | null = null, style: SlideStyle | null = null, undo = 0, box: number | null = null
    const open = () => {
      // 더한 글을 바로 적게: 초점은 바깥 틀부터 차례로 넘어가야 안쪽 글까지 간다 (서버 slideFrame.ts의 감싼 쪽이 이어 넘긴다)
      if (doc.enter !== undefined) frame.current?.focus()
      send({ page: stampSlides(doc.html, doc.texts, doc.boxes), at: places.get(key) ?? 0, enter: doc.enter, held: doc.held })
    }
    const turn = (html: string, n: number, enter?: number) => {
      places.set(key, n); setAt(n)
      const next = readDoc(html), i = next.texts.findIndex((x) => x.start === enter)
      latest.current.e.change(html)
      // 틀 안에서 키로 지우거나 되돌렸으면 다시 그린 뒤에도 키를 받는다 (⌫ 다음의 ⌘Z)
      setDoc({ ...next, enter: i < 0 ? undefined : i, held: !!frame.current && document.activeElement === frame.current })
    }
    const now = () => applyChanges(doc.html, doc.texts, changes, doc.boxes, moves)
    /** 장 · 상자의 수가 바뀌는 일: 지금까지 고친 원본에서 하고, 하기 전의 것을 되돌리기에 둔다 */
    const redo = (name: string, work: (html: string, slides: Slide[], boxes: Tag[], cur: number) => { html: string; at: number; enter?: number } | null) => {
      if (!slides) return
      // 고친 글이 든 원본에서는 장과 상자의 자리가 밀려 있다: 같은 번호의 상자로 다시 찾는다
      const { html, boxes } = editDeck(doc.html, doc.texts, changes, doc.boxes, moves), moved = readDeck(slides.map((s) => ({ b: doc.boxes.findIndex((b) => b.start === s.start), flow: s.flow, w: s.w })), html, boxes)
      const cur = latest.current.at, r = moved && work(html, moved, boxes, cur)
      if (!r) return
      past.current.push({ html, at: cur })
      if (past.current.length > 50) past.current.shift()
      latest.current.e.moved(name)
      turn(r.html, r.at, r.enter)
    }
    const add = (what: SlideAdd) => redo({ text: t('텍스트 상자 추가', 'text box added'), slide: t('슬라이드 추가', 'slide added'), copy: t('슬라이드 복제', 'slide duplicated'), remove: t('슬라이드 삭제', 'slide deleted') }[what], (html, all, _, cur) => addToDeck(html, all, cur, what, doc.colors[0]))
    const drop = (b: number) => redo(t('상자 삭제', 'box deleted'), (html, all, boxes) => removeBox(html, all, boxes[b]))
    const back = () => { const p = past.current.pop(); if (p) turn(p.html, p.at) }
    const tell = () => {
      const picked = box
      latest.current.onNow({ style, undo: undo + past.current.length, colors: doc.colors, one: (slides?.length ?? 0) < 2, set: (s) => send({ set: s }), back: () => send({ undo: true }), add: slides ? add : undefined, drop: slides && picked !== null ? () => drop(picked) : undefined })
    }
    const hear = (ev: MessageEvent<unknown>) => {
      if (!frame.current || ev.source !== frame.current.contentWindow) return
      const m = said(ev.data), edit = latest.current.e
      if (!m) return
      if (m.ready) { ready.current = true; open(); return }
      if (keepPlace(key, m.at)) setAt(places.get(key) ?? 1)
      if (m.back) { back(); return }
      if (m.deck) { slides = readDeck(m.deck, doc.html, doc.boxes); tell() }
      if (typeof m.drop === 'number') { drop(m.drop); return }
      if ('undo' in m) { box = typeof m.box === 'number' && doc.boxes[m.box] ? m.box : null; style = m.state ? readStyle(m.state) : null; undo = typeof m.undo === 'number' ? m.undo : 0; tell() }
      const move = readMove(m.move, doc.boxes)
      if (move) {
        if (move.same) moves.delete(move.b)
        else moves.set(move.b, move)
        edit.moved(t('상자 옮김', 'box moved'), !moves.size)
        edit.change(now())
      }
      const change = readChange(m.edit, doc.texts), text = change && doc.texts[change.n]
      if (!change || !text) return
      if (change.same) changes.delete(change.n)
      else changes.set(change.n, change)
      edit.moved(slideTextName(doc.html, text), change.same)
      edit.change(now())
    }
    window.addEventListener('message', hear)
    if (ready.current) open()
    tell()
    return () => { window.removeEventListener('message', hear); latest.current.onNow(null) }
  }, [doc, key])
  return <>
    <WebPage frame={frame} src={outputsApi(rid).slideFrameUrl} title={o.name} zoom={zoom} />
    <SlideStrip html={e.text} at={at} onGo={go} />
  </>
}

const STEP = 2
/** 막대의 도구: 고른 글(고르지 않았으면 누른 글 전체)의 굵기 · 크기 · 색 */
export function SlideTools({ now, page }: { now: SlideNow | null; /** 시안: 더할 장이 없다 */ page?: boolean }) {
  const s = now?.style, size = s?.size
  const set = (style: SlideStyle) => now?.set(style)
  const resize = (d: number) => { if (size) set({ size: Math.min(SIZE_MAX, Math.max(SIZE_MIN, size + d))}) }
  const add = now?.add, group = cx('pill-group', !s && 'off')
  return <>
    {/* 누른 글이 없으면 숨기되 자리는 둔다: 나타날 때 막대가 두 줄로 바뀌어 본문이 밀리지 않게 */}
    <div className={group}><PillButton ui="슬라이드 글 굵게" on={!!s?.bold} tip={t('굵게 (⌘B)', 'Bold (⌘B)')} onClick={() => set({ bold: !s?.bold })}>{t('굵게', 'Bold')}</PillButton></div>
    <div className={group}>
      <PillButton icon ui="슬라이드 글 작게" disabled={!size || size <= SIZE_MIN} tip={t('글자 작게', 'Smaller text')} onClick={() => resize(-STEP)}>{Icon.minus}</PillButton>
      <span className="pill-size" title={t('글자 크기', 'Text size')}>{size ?? '–'}</span>
      <PillButton icon ui="슬라이드 글 크게" disabled={!size || size >= SIZE_MAX} tip={t('글자 크게', 'Larger text')} onClick={() => resize(STEP)}>{Icon.plus}</PillButton>
    </div>
    {!!now?.colors.length && <div className={cx(group, 'pill-colors')} role="group" aria-label={t('글자 색: 이 슬라이드가 쓰는 색', 'Text color: colors this deck uses')} data-ui="슬라이드 글 색">
      {now.colors.map((c, i) => <PillColor key={c} color={c} on={s?.color === c} tip={t(`글자 색 ${i + 1}: 이 슬라이드가 쓰는 색`, `Text color ${i + 1}: used in this deck`)} onClick={() => set({ color: c })} />)}
    </div>}
    <div className={cx('pill-group', !now?.undo && 'off')}><PillButton icon ui="슬라이드 되돌리기" tip={t('되돌리기 (⌘Z)', 'Undo (⌘Z)')} onClick={() => now?.back()}>{Icon.revert}</PillButton></div>
    {!page && <div className="pill-group"><MoreMenu align="start" ui="슬라이드 추가" menuUi="슬라이드 추가 항목" disabled={!add} chip={{ label: t('＋ 추가', '＋ Add'), className: 'pill-btn' }}
      tip={add ? t('텍스트 상자나 슬라이드를 더합니다', 'Add a text box or a slide') : t('이 파일에는 앱에서 슬라이드를 더할 수 없습니다. 대화에서 에이전트에게 말하세요', 'The app cannot add slides to this file. Ask an agent in a chat')} items={[
        { label: t('텍스트 상자', 'Text box'), ui: '텍스트 상자 추가', onClick: () => add?.('text') },
        { label: t('새 슬라이드', 'New slide'), ui: '새 슬라이드 추가', onClick: () => add?.('slide') },
        { label: t('이 슬라이드 복제', 'Duplicate this slide'), ui: '슬라이드 복제', divider: true, onClick: () => add?.('copy') },
        { label: t('고른 상자 삭제 (⌫)', 'Delete selected box (⌫)'), ui: '상자 삭제', divider: true, danger: true, disabled: !now?.drop, onClick: () => now?.drop?.() },
        { label: t('이 슬라이드 삭제', 'Delete this slide'), ui: '슬라이드 삭제', danger: true, disabled: now?.one, onClick: () => add?.('remove') },
      ]} /></div>}
  </>
}
