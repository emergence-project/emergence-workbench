import { useEffect, useState } from 'react'

/** 굴린 칸의 지금: 자리 · 글의 높이 · 보이는 높이 */
export interface Spot { top: number; full: number; view: number }

/** 이만큼 움직여야 방향으로 친다 (손떨림) */
const STEP = 8
/** 맨 위에서 이만큼 안이면 늘 보인다. 글이 화면보다 이만큼도 길지 않으면 숨기지 않는다 */
const EDGE = 120

/**
 * 아래 탭을 숨길까 (2027-01-02 사용자 승인): 아래로 읽는 동안 숨고, 위로 조금 올리거나 맨 위에 오면 나타난다. undefined = 그대로 둔다.
 * 탭이 숨거나 나타나면 칸의 높이가 바뀌어 브라우저가 자리를 밀기도 한다: 높이가 달라진 때는 방향으로 치지 않는다 (맨 아래에서 깜박이지 않게)
 * talk: 대화는 맨 아래가 쉬는 자리라 거기서도 늘 보인다 (중앙 대화)
 */
export function tabsAway(was: Spot | undefined, now: Spot, talk = false): boolean | undefined {
  if (now.top < EDGE / 2 || now.full - now.view < EDGE || (talk && now.full - now.view - now.top < EDGE / 2)) return false
  if (!was || was.view !== now.view || was.full !== now.full || Math.abs(now.top - was.top) < STEP) return undefined
  return now.top > was.top
}

/** 본문의 칸이 굴러갈 때를 본다. 시트 · 입력란 · 작은 칸은 세지 않는다. at이 바뀌면(다른 화면) 다시 보인다 */
export function useTabsAway(at: string, talk = false): boolean {
  const [away, setAway] = useState(false)
  useEffect(() => {
    setAway(false)
    const seen = new WeakMap<Element, Spot>()
    const onScroll = (e: Event) => {
      const el = e.target
      if (!(el instanceof HTMLElement) || el.clientHeight < window.innerHeight / 2 || el.closest('.ph-sheet, .overlay, textarea')) return
      const was = seen.get(el), now = { top: el.scrollTop, full: el.scrollHeight, view: el.clientHeight }
      const next = tabsAway(was, now, talk)
      // 조금씩 움직인 것은 모아서 본다: 방향을 정했거나 높이가 바뀌었을 때만 견줄 자리를 옮긴다
      if (next !== undefined || !was || was.view !== now.view || was.full !== now.full) seen.set(el, now)
      if (next !== undefined) setAway(next)
    }
    document.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => document.removeEventListener('scroll', onScroll, { capture: true })
  }, [at, talk])
  return away
}
