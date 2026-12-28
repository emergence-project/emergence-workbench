// 대화를 다시 열 때 마지막으로 보던 자리 (12/26 피드백 「매번 최상단에서 시작해서 내려가는 게 불편해」).
// 맨 아래까지 본 대화는 자리를 남기지 않고 맨 아래에서 연다. 위로 올려 읽던 대화만 그 줄을 남긴다. 이 브라우저에만 둔다
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { obj, store } from './store'

const KEY = 'rw-chat-places'
/** 남기는 대화 수. 넘으면 오래된 것부터 지운다 */
const KEEP = 100
/** 맨 아래에서 이만큼 안이면 맨 아래를 보는 것으로 친다 */
const NEAR = 48
/** 줄 안을 누른 뒤 이만큼(ms) 안에 길어지면 사용자가 펼친 것으로 친다 */
const OPENING = 500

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

/**
 * 남긴 자리를 지금 줄들(ats = data-at, 시각 차례)에서 찾는다. 그 줄이 차례가 끝나며 「과정」에 접혔으면 바로 뒤에 남은 줄의 위 끝.
 * 남은 줄이 모두 그보다 뒤이거나(앞줄이 잘림) 앞이면 null(맨 아래)
 */
export function placeIn(ats: readonly string[], place: ChatPlace): ChatPlace | null {
  if (ats.includes(place.at)) return place
  const next = ats.findIndex((at) => at > place.at)
  return next > 0 ? { at: ats[next]!, top: 0 } : null
}

const linesOf = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(':scope > li[data-at]')]
const topIn = (el: HTMLElement, li: Element) => li.getBoundingClientRect().top - el.getBoundingClientRect().top
const nearEnd = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < NEAR
/**
 * 칸의 위 끝에 걸친 요소들: 줄(li)부터 그 안의 문단까지. 긴 답은 줄 하나가 화면보다 길어 안쪽까지 본다.
 * 다시 그려져 안쪽 요소가 없어지면 바깥 것으로 지킨다. 떠 있는 요소(sticky · absolute)는 글과 함께 움직이지 않아 뺀다
 */
function edgeOf(el: HTMLElement): { at: Element; top: number }[] {
  const path: { at: Element; top: number }[] = []
  const edge = el.getBoundingClientRect().top
  let inside: Element[] = linesOf(el)
  while (inside.length) {
    const next = inside.find((x) => {
      const r = x.getBoundingClientRect()
      return r.height > 0 && r.bottom > edge && ['static', 'relative'].includes(getComputedStyle(x).position)
    })
    if (!next) break
    const top = next.getBoundingClientRect().top - edge
    path.push({ at: next, top })
    if (top >= 0) break
    inside = [...next.children]
  }
  return path
}

/**
 * 대화 줄들(ref)의 스크롤.
 * - 열 때: aim이 고른 줄(그림 링크가 있던 줄) → 보던 줄 → 맨 아래
 * - 사용자가 움직이거나 누르기 전까지는 줄의 크기가 바뀔 때마다 다시 맞춘다: 그림 · 시안은 늦게 뜨고, 숨은 칸에서는 높이가 0이라 한 번 맞추는 것으로는 위쪽에 남는다
 * - 그 뒤에는 맨 아래를 볼 때만 새 줄을 따라간다. 맨 아래를 보는지는 사용자가 움직일 때만 바뀐다: 입력란이 커지거나 마지막 줄이 길어지거나 숨은 사이 줄이 늘어도 맨 아래에 있는다 (12/28). behind면 「최신으로」를 보인다. 위쪽이 길어져도 보던 줄은 여기서 지킨다.
 *   브라우저의 기능(overflow-anchor)은 끈다: 맥 앱 창의 WebKit은 있다고 답하면서 스크롤한 뒤에는 지키지 않는다 (12/27에 재 봄)
 * lines = 그린 줄들(바뀌면 새 줄을 잰다), changed = 대화가 바뀐 시각
 */
export function useChatPlace(ref: RefObject<HTMLElement | null>, { id, lines, changed, aim, again }: { id: string; lines: unknown; changed?: string; aim?(el: HTMLElement): HTMLElement | null | undefined; /** 이미 연 대화에서도 바뀔 때마다 aim으로 다시 맞춘다 (댓글의 대화 링크) */ again?: number }) {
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
    const aimed = aimRef.current?.(el)
    const lines = aimed || !place.current ? [] : linesOf(el)
    const kept = lines.length ? placeIn(lines.map((l) => l.dataset.at!), place.current!) : null
    const line = kept && lines.find((l) => l.dataset.at === kept.at)
    if (aimed) el.scrollTop += topIn(el, aimed) - (el.clientHeight - aimed.offsetHeight) / 2
    else if (line) el.scrollTop += topIn(el, line) - kept.top
    else el.scrollTop = el.scrollHeight
    mine.current = el.scrollTop
    atEnd.current = nearEnd(el)
    setBehind(!atEnd.current)
  }
  /**
   * 사용자가 움직인 뒤 보던 곳(path)과 그때의 전체 높이 · 스크롤 값. data-at은 겹칠 수 있어 요소로 기억한다.
   * lines = 그때의 모든 줄: 보던 줄이 없어지면(차례가 끝나 답으로 다시 그려지거나 「과정」에 접힘) 남은 가장 가까운 줄로 지킨다
   */
  const seen = useRef<{ path: { at: Element; top: number }[]; lines: { at: HTMLElement; top: number }[]; height: number; foot: number; scroll: number }>({ path: [], lines: [], height: 0, foot: 0, scroll: 0 })
  /** foot = 맨 아래의 스크롤 값 */
  const sizeOf = (el: HTMLElement) => ({ height: el.scrollHeight, foot: el.scrollHeight - el.clientHeight, scroll: el.scrollTop })
  const look = (el: HTMLElement) => {
    const edge = el.getBoundingClientRect().top
    const lines = [...el.querySelectorAll<HTMLElement>(':scope > li')].map((at) => ({ at, top: at.getBoundingClientRect().top - edge }))
    seen.current = { path: edgeOf(el), lines, ...sizeOf(el) }
  }
  const hold = () => {
    const el = ref.current
    if (!el || !el.clientHeight) return
    const old = seen.current
    let s = old.path.filter((x) => el.contains(x.at)).pop()
    if (!s && old.lines.length) {
      const again = new Map(linesOf(el).map((l) => [l.dataset.at, l]))
      for (const x of [...old.lines].sort((a, b) => Math.abs(a.top) - Math.abs(b.top))) {
        const at = el.contains(x.at) ? x.at : x.at.dataset.at && again.get(x.at.dataset.at)
        if (at) { s = { at, top: x.top }; break }
      }
    }
    if (s) {
      const moved = topIn(el, s.at) - s.top
      if (Math.abs(moved) >= 1) el.scrollTop += moved
    }
    // 보던 줄이 그대로면 처음 잰 자리를 둔다 (지킬 때마다 다시 재면 1px 아래의 어긋남이 쌓인다)
    if (el.contains(old.path[0]?.at ?? null)) seen.current = { ...old, ...sizeOf(el) }
    else look(el)
  }
  const follow = (el: HTMLElement) => { el.scrollTop = el.scrollHeight; look(el) }
  /** 사용자가 줄 안을 누른 때: 바로 뒤에 길어지는 것은 누른 것을 펼친 것이라 맨 아래로 내리지 않는다 */
  const clicked = useRef(-Infinity)
  const resized = () => {
    const el = ref.current
    if (settling.current) return alignRef.current()
    if (!el || !el.clientHeight) return
    if (!atEnd.current) return hold()
    if (performance.now() - clicked.current > OPENING) return follow(el)
    hold()
    atEnd.current = nearEnd(el)
    if (!atEnd.current) { setBehind(true); save(el) }
  }
  const settled = () => {
    if (settling.current && ref.current) look(ref.current)
    settling.current = false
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
  useLayoutEffect(() => {
    if (again === undefined) return
    settling.current = true
    alignRef.current()
  }, [again])
  // 그리기 전에 맞춰 맨 위가 한 번 비치지 않게 한다
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.setProperty('overflow-anchor', 'none')
    if (settling.current) alignRef.current()
    // 숨은 칸에서는 잴 수 없다: 다시 보일 때 아래의 resized가 맞춘다
    else if (atEnd.current) { if (el.clientHeight) follow(el) }
    else setBehind(true)
  }, [ref, id, changed]) // eslint-disable-line react-hooks/exhaustive-deps -- follow는 ref만 만진다
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const sizes = new ResizeObserver(resized)
    const watch = () => { for (const box of [el, ...el.children]) sizes.observe(box, { box: 'border-box' }) }
    watch()
    // 쓰는 중인 글(draft)은 lines가 그대로인 채 생긴다
    const added = new MutationObserver(watch)
    added.observe(el, { childList: true })
    const click = () => { clicked.current = performance.now() }
    el.addEventListener('pointerdown', settled)
    el.addEventListener('keydown', settled)
    el.addEventListener('click', click, true)
    return () => { sizes.disconnect(); added.disconnect(); el.removeEventListener('pointerdown', settled); el.removeEventListener('keydown', settled); el.removeEventListener('click', click, true) }
  }, [ref, id, lines]) // eslint-disable-line react-hooks/exhaustive-deps -- settled · resized는 ref와 id만 만진다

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
    // 줄이 짧아져 브라우저가 맨 아래로 당긴 것은 사용자가 내린 것이 아니다: 보던 줄로 되돌린다
    if (!settling.current && !atEnd.current && el.scrollHeight < seen.current.height && nearEnd(el)) return hold()
    // 맨 아래에서 줄이 막 길어져 떨어진 것은 사용자가 올린 것이 아니다
    if (!settling.current && atEnd.current && el.scrollHeight - el.clientHeight > seen.current.foot && el.scrollTop >= seen.current.scroll - 1 && !nearEnd(el)) return resized()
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
