/** 화면에 제목(h1)이 보이는가 (App.tsx에서 나눔) */
import { useEffect, useState } from 'react'
import type { Route } from './router'

/**
 * 화면에 제목(h1)이 따로 없으면 제목줄의 마지막 위치를 그 화면의 제목으로 알린다 (에이전트·화면 읽기 프로그램용, 보이는 모양은 그대로).
 * 화면이 자료를 읽어 와 제목을 늦게 그리기도 해서, 그려진 것을 보고 정한다
 */
export function usePageH1(route: Route): boolean {
  const [pageH1, setPageH1] = useState(false)
  // h1이 들어오거나 나갈 때만, 한 그림(frame)에 한 번 본다. 화면을 옮길 때도 본다(탭은 숨기기만 해서 노드가 바뀌지 않는다).
  // (10/5 리뷰: 노드가 바뀔 때마다 바로 크기를 재서 화면 하나 옮길 때 레이아웃을 네 번쯤 강제로 계산했다)
  useEffect(() => {
    let frame = 0
    const check = () => { frame = 0; setPageH1([...document.querySelectorAll('h1')].some((h) => !h.hasAttribute('role') && h.getClientRects().length > 0)) }
    const later = () => { if (!frame) frame = requestAnimationFrame(check) }
    const hasH1 = (n: Node) => n instanceof Element && (n.tagName === 'H1' || n.querySelector('h1') !== null)
    later()
    const mo = new MutationObserver((records) => { if (records.some((r) => [...r.addedNodes].some(hasH1) || [...r.removedNodes].some(hasH1))) later() })
    mo.observe(document.body, { childList: true, subtree: true })
    return () => { mo.disconnect(); cancelAnimationFrame(frame) }
  }, [route])
  return pageH1
}
