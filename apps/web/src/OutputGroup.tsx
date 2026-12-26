// 작업물 묶음의 머리와 카드의 두 줄 이름 (명세 114 결정 7 · 8). 프로젝트의 작업물 화면과 받은편지함이 함께 쓴다
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { t } from './i18n'
import { cutMiddle } from './outputGroups'

/** 묶음의 머리 한 줄: 접기 · 상태 점 · 제목 · 개수(와 상태), 오른쪽에 여는 단추. 좁으면 제목만 …로 줄인다. onToggle이 없으면 펼 것이 없는 묶음이다: 접기 화살표를 숨기고 누르지 못한다 */
export function OutputGroupHead({ open, onToggle, mark, title, note, children }: { open: boolean; onToggle?: (() => void) | undefined; mark?: ReactNode; title: string; note: ReactNode; children?: ReactNode }) {
  return <div className="ob-chat-head">
    <button className="outputs-fold-head ob-chat-toggle" aria-expanded={onToggle ? open : undefined} disabled={!onToggle} onClick={onToggle}>
      <span className="tree-chev" aria-hidden><span>›</span></span>{mark}<span className="ob-chat-name" title={title}>{title}</span>
      {note !== '' && <span className="c">{note}</span>}
    </button>
    <span className="ob-sp" />
    {children}
  </div>
}

/** 크기가 바뀐 이름만 다시 잰다. 카드가 많아 관찰자 하나를 같이 쓴다 */
const fits = new WeakMap<Element, () => void>()
let watcher: ResizeObserver | undefined
const LINES = 2

/** 카드의 이름: 두 줄까지. 넘치면 가운데를 줄여 끝(번호 · 확장자)이 보인다. 전체 이름은 툴팁 */
export function OutputName({ name, tip }: { name: string; tip: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let width = -1
    const fit = () => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      const max = parseFloat(getComputedStyle(el).lineHeight) * LINES + 1
      // 이미 그 글이면 다시 써넣지 않는다: 써넣을 때마다 화면 배치를 다시 셈해, 카드 수백 장이면 목록이 늦게 뜬다 (12/26)
      const over = (text: string) => { if (el.textContent !== text) el.textContent = text; return el.scrollHeight > max }
      if (!width || !over(name)) return
      let lo = 1, hi = [...name].length - 1
      while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (over(cutMiddle(name, mid))) hi = mid - 1; else lo = mid }
      el.textContent = cutMiddle(name, lo)
    }
    fits.set(el, fit)
    watcher ??= new ResizeObserver((entries) => { for (const e of entries) fits.get(e.target)?.() })
    watcher.observe(el)
    fit()
    return () => { watcher?.unobserve(el); fits.delete(el); el.textContent = name }
  }, [name])
  return <span ref={ref} className="kcard-title out-name" title={tip} aria-label={t(`작업물 ${name}`, `Output ${name}`)}>{name}</span>
}
