// 웹 쪽(html)을 가둔 틀에 넣어 보인다. 작업물 탭(OutputBody.tsx)과 파일 탭(RepoFileTab.tsx)이 같이 쓴다
import { useEffect, useRef, useState, type Ref } from 'react'

/**
 * 웹 쪽을 그리는 폭: 1440을 칸에 맞춰 줄이되 70%보다 작게는 줄이지 않는다(글이 읽히게, 좁은 칸은 그만큼 좁은 창으로 그린다).
 * 500 아래(폰 · 좁게 나눈 칸)는 줄이지 않고 그 폭 그대로: 쪽이 스스로 좁은 화면에 맞춘다
 */
export const pageWidth = (box: number): number => (box < 500 ? box : Math.max(box, Math.min(1440, Math.round(box / 0.7))))

/** 가둔 틀: sandbox는 allow-scripts 하나뿐이다 (출처 · 새 창 · 양식 · 맨 위 이동 없음). 나머지는 응답의 CSP가 막는다 (서버 outputFrame.ts) */
export function WebPage({ src, title, zoom = 1, frame }: { src: string; title: string; zoom?: number; /** 틀과 말을 주고받을 때 (SlideEditor.tsx) */ frame?: Ref<HTMLIFrameElement> }) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => { if (el.clientWidth) setSize({ w: el.clientWidth, h: el.clientHeight }) })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const w = size ? pageWidth(size.w) / zoom : 0
  const scale = size ? size.w / w : 1
  return <div className="ob-web" ref={box} data-ui="작업물 웹 쪽">
    <iframe ref={frame} title={title} src={src} sandbox="allow-scripts" referrerPolicy="no-referrer" style={size && scale !== 1 ? { width: w, height: size.h / scale, transform: `scale(${scale})` } : undefined} />
  </div>
}
