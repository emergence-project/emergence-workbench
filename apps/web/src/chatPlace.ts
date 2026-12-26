// 대화를 다시 열 때 마지막으로 보던 자리 (12/26 피드백 「매번 최상단에서 시작해서 내려가는 게 불편해」).
// 맨 아래까지 본 대화는 자리를 남기지 않고 맨 아래에서 연다. 위로 올려 읽던 대화만 그 줄을 남긴다. 이 브라우저에만 둔다
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { obj, store } from './store'

const KEY = 'rw-chat-places'
/** 남기는 대화 수. 넘으면 오래된 것부터 지운다 */
const KEEP = 100
/** 맨 아래에서 이만큼 안이면 맨 아래를 보는 것으로 친다 */
const NEAR = 48

/** 보던 줄(li의 data-at)과, 그 줄의 위 끝이 칸의 위 끝에서 떨어진 거리. 스크롤 값은 앞줄이 잘리거나 그림이 뜨면 다른 줄을 가리켜서 쓰지 않는다 */
export interface ChatPlace { at: string; top: number }

const isPlace = (v: unknown): v is ChatPlace => { const o = obj(v); return typeof o?.at === 'string' && typeof o.top === 'number' }

/** 자리를 고친 새 목록. null이면 지운다(맨 아래). 방금 고친 것이 맨 뒤다 */
export function withPlace(all: Record<string, unknown>, id: string, place: ChatPlace | null, keep = KEEP): Record<string, ChatPlace> {
  const rest = Object.entries(all).filter((x): x is [string, ChatPlace] => x[0] !== id && isPlace(x[1]))
  return Object.fromEntries((place ? [...rest, [id, place] as const] : rest).slice(-keep))
}

/** 칸의 위 끝에 걸친 줄, 없으면 그 아래 첫 줄. tops = 줄마다 위 끝이 칸의 위 끝에서 떨어진 거리 */
export function placeOf(lines: readonly ChatPlace[]): ChatPlace | null {
  return lines.filter((l) => l.top <= 0).pop() ?? lines[0] ?? null
}

const linesOf = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(':scope > li[data-at]')]
const topIn = (el: HTMLElement, li: HTMLElement) => li.getBoundingClientRect().top - el.getBoundingClientRect().top
const nearEnd = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < NEAR
/** 위쪽 줄이 길어질 때 보던 줄을 브라우저가 스스로 지키지 않는다 (맥 앱 창의 WebKit은 판에 따라 없다) */
const holdsItself = () => globalThis.CSS?.supports?.('overflow-anchor', 'auto') !== false

/**
 * 대화 줄들(ref)의 스크롤.
 * - 열 때: aim이 고른 줄(그림 링크가 있던 줄) → 보던 줄 → 맨 아래
 * - 사용자가 움직이거나 누르기 전까지는 줄의 크기가 바뀔 때마다 다시 맞춘다: 그림 · 시안은 늦게 뜨고, 숨은 칸에서는 높이가 0이라 한 번 맞추는 것으로는 위쪽에 남는다
 * - 그 뒤에는 맨 아래를 볼 때만 새 줄을 따라간다. behind면 「최신으로」를 보인다. 보던 줄은 브라우저가 지키고, 못 하는 브라우저에서만 여기서 지킨다
 * lines = 그린 줄들(바뀌면 새 줄을 잰다), changed = 대화가 바뀐 시각
 */
export function useChatPlace(ref: RefObject<HTMLElement | null>, { id, lines, changed, aim }: { id: string; lines: unknown; changed?: string; aim?(el: HTMLElement): HTMLElement | null | undefined }) {
  const atEnd = useRef(true)
  /** 열 때 맞출 자리. null이면 맨 아래 */
  const place = useRef<ChatPlace | null>(null)
  /** 아직 사용자가 움직이지 않았다 */
  const settling = useRef(true)
  /** 앱이 맞춘 스크롤 값: 이 값의 스크롤 사건은 사용자가 움직인 것이 아니다 */
  const mine = useRef(-1)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [behind, setBehind] = useState(false)
  const aimRef = useRef(aim)
  aimRef.current = aim

  const align = () => {
    const el = ref.current
    if (!el || !el.clientHeight) return
    // 맞추는 동안에는 브라우저가 스스로 자리를 옮기지 않게 한다: 그 스크롤 사건이 사용자가 움직인 것으로 읽힌다
    el.style.setProperty('overflow-anchor', 'none')
    const aimed = aimRef.current?.(el)
    const line = aimed ? null : place.current && linesOf(el).find((l) => l.dataset.at === place.current?.at)
    if (aimed) el.scrollTop += topIn(el, aimed) - (el.clientHeight - aimed.offsetHeight) / 2
    else if (line) el.scrollTop += topIn(el, line) - place.current!.top
    else el.scrollTop = el.scrollHeight
    mine.current = el.scrollTop
    atEnd.current = nearEnd(el)
    setBehind(!atEnd.current)
  }
  /** 사용자가 움직인 뒤 보던 줄. 브라우저가 스스로 지키지 않을 때만 쓴다. data-at은 겹칠 수 있어 요소로 기억한다 */
  const seen = useRef<{ li: HTMLElement; top: number } | null>(null)
  const look = (el: HTMLElement) => {
    if (holdsItself()) return
    const lines = linesOf(el).map((li) => ({ li, top: topIn(el, li) }))
    seen.current = lines.filter((l) => l.top <= 0).pop() ?? lines[0] ?? null
  }
  const hold = () => {
    const el = ref.current, s = seen.current
    if (!el || !el.clientHeight || !s || s.li.parentElement !== el || holdsItself()) return
    const moved = topIn(el, s.li) - s.top
    if (Math.abs(moved) >= 1) el.scrollTop += moved
  }
  const settled = () => {
    if (settling.current && ref.current) look(ref.current)
    settling.current = false
    ref.current?.style.removeProperty('overflow-anchor')
  }
  const alignRef = useRef(align)
  alignRef.current = align

  useLayoutEffect(() => {
    const kept = store.get(KEY, {}, obj)[id]
    place.current = isPlace(kept) ? kept : null
    settling.current = true
    atEnd.current = true
    setBehind(false)
  }, [id])
  // 그리기 전에 맞춰 맨 위가 한 번 비치지 않게 한다
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    if (settling.current) alignRef.current()
    else if (atEnd.current) { el.scrollTop = el.scrollHeight; look(el) }
    else setBehind(true)
  }, [ref, id, changed])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const sizes = new ResizeObserver(() => { if (settling.current) alignRef.current(); else hold() })
    for (const box of [el, ...el.children]) sizes.observe(box, { box: 'border-box' })
    el.addEventListener('pointerdown', settled)
    el.addEventListener('keydown', settled)
    return () => { sizes.disconnect(); el.removeEventListener('pointerdown', settled); el.removeEventListener('keydown', settled) }
  }, [ref, id, lines]) // eslint-disable-line react-hooks/exhaustive-deps -- settled는 ref만 만진다

  const save = (el: HTMLElement) => {
    look(el)
    const now = atEnd.current ? null : placeOf(linesOf(el).map((l) => ({ at: l.dataset.at!, top: Math.round(topIn(el, l)) })))
    place.current = now
    clearTimeout(timer.current)
    timer.current = setTimeout(() => store.set(KEY, withPlace(store.get(KEY, {}, obj), id, now)), 200)
  }
  // 화면을 떠나면 기다리던 저장을 바로 한다 (다른 대화로 바뀔 때 위의 되돌리기보다 먼저 돌게 useLayoutEffect)
  useLayoutEffect(() => () => {
    if (timer.current === undefined) return
    clearTimeout(timer.current)
    timer.current = undefined
    store.set(KEY, withPlace(store.get(KEY, {}, obj), id, place.current))
  }, [id])

  const onScroll = () => {
    const el = ref.current
    if (!el || !el.clientHeight || (settling.current && Math.abs(el.scrollTop - mine.current) < 2)) return
    settled()
    atEnd.current = nearEnd(el)
    if (atEnd.current) setBehind(false)
    save(el)
  }
  const toEnd = () => {
    const el = ref.current
    if (!el) return
    el.scrollTop = el.scrollHeight
    atEnd.current = true
    setBehind(false)
    save(el)
  }
  return { behind, onScroll, toEnd }
}
