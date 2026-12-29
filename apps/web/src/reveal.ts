import { useEffect, useRef } from 'react'

/** 뒤늦게 읽힌 앞 절이 이 절을 밀어도 따라가는 동안 */
const FOLLOW_MS = 2000

/**
 * 한 쪽 안의 절을 가리키는 주소(#/settings/repos · #/settings/phone 등)로 왔을 때 그 절까지 내린다.
 * 앞 절의 내용이 늦게 와서 자리가 밀리면 잠깐 동안 다시 맞춘다. 사용자가 스크롤하거나 누르면 그만둔다.
 */
export function useReveal<T extends HTMLElement>(on: boolean) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const el = ref.current
    if (!on || !el) return
    const stop = new AbortController()
    const show = () => el.scrollIntoView({ block: 'start' })
    show()
    const grown = new ResizeObserver(show)
    if (el.parentElement) grown.observe(el.parentElement)
    const end = () => { grown.disconnect(); stop.abort(); clearTimeout(timer) }
    const timer = setTimeout(end, FOLLOW_MS)
    for (const k of ['wheel', 'touchstart', 'pointerdown', 'keydown']) window.addEventListener(k, end, { signal: stop.signal, passive: true })
    return end
  }, [on])
  return ref
}
