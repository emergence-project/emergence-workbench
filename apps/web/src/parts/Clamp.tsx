import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { MoreToggle } from './WidgetGrid'

/**
 * 긴 글 접기 (12/14 피드백 14:50 「기록 카드에서 대화가 길어지면 답을 깔끔하게」): lines 줄 높이까지만 보이고, 넘치면 아래를 흐리게 하고 「더 보기 ▾」.
 * 누르면 전부 펼치고 「접기 ▴」. 단추는 위젯과 같은 MoreToggle이다(12/6 사용자 결정 「더 보기로 통일」).
 * 높이로 잰다: 수식 · 목록 · 표가 섞인 글은 줄 수로 셀 수 없다. 넘치지 않으면 단추 없이 그대로 그린다
 */
export function Clamp({ lines, slack = 0, children, ui = '글 더 보기' }: { lines: number; /** 이만큼 넘치는 글은 접지 않는다: 단추 한 줄을 더하며 한두 줄을 숨기지 않게 */ slack?: number; children: ReactNode; ui?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [cut, setCut] = useState(false)
  const [open, setOpen] = useState(false)
  const [near, setNear] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const line = parseFloat(getComputedStyle(el).fontSize) * 1.55, over = el.scrollHeight - line * lines
      setNear(over > 1 && over <= line * slack + 1)
      setCut(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [lines, slack])
  return <>
    <div ref={box} className={`clamp${open || near ? ' open' : ''}${cut && !open ? ' cut' : ''}`} style={{ '--clamp-lines': lines } as React.CSSProperties}>{children}</div>
    <MoreToggle more={0} open={open} cut={cut && !near} ui={ui} onToggle={() => setOpen(!open)} />
  </>
}
