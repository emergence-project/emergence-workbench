// 머리줄 안의 알약 막대 (12/28 피드백 「툴바때문에 영역이 내려가는건가」, 시안 B): 막대가 제 줄을 차지하지 않고 이름과 같은 줄에 있다.
// 이름을 NAME_MIN까지 줄여도 막대가 다 들어가지 않을 때만 머리줄이 둘째 줄로 자라고, 두 줄 사이에 선이 있다 (styles/pill-bar.css).
// 막대는 늘 같은 자리(slot)에 그린다: 줄이 바뀌어도 새로 만들지 않아 열린 메뉴와 초점이 남는다
import { createContext, useContext, useLayoutEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { PillBar } from './PillBar'

/** 막대를 아랫줄로 내리기 전에 이름에 남기는 폭 */
const NAME_MIN = 120
const px = (v: string) => parseFloat(v) || 0
const kidsOf = (el: Element) => [...el.children].filter((k): k is HTMLElement => k instanceof HTMLElement)

/** 줄여지지 않았을 때의 폭. 안에서 줄이 바뀌는 것(상태 태그 · 고르는 줄)은 안의 것을 한 줄로 편 폭 */
function natural(el: HTMLElement): number {
  const s = getComputedStyle(el), kids = kidsOf(el)
  if (s.flexWrap === 'nowrap' || !kids.length || !el.offsetWidth) return el.offsetWidth
  return kids.reduce((n, k) => n + k.offsetWidth, 0) + px(s.columnGap) * (kids.length - 1) + px(s.paddingLeft) + px(s.paddingRight)
}

type Line = 'none' | 'in' | 'low'
/**
 * 막대가 갈 줄: 이름 줄 안(in) · 둘째 줄(low) · 보이는 단추가 없음(none).
 * 이름(data-fit="name")은 NAME_MIN까지 줄고, 없어도 되는 것(data-fit="drop")은 세지 않는다. 지금 몇 줄인지와 상관없이 같은 답을 내야 두 모양을 오가지 않는다
 */
function lineFor(head: HTMLElement, slot: HTMLElement): Line {
  const groups = [...slot.querySelectorAll<HTMLElement>('.pill-bar > .pill-group')].filter((g) => g.offsetWidth > 0)
  const first = groups[0], last = groups.at(-1)
  if (!first || !last) return 'none'
  const bar = last.getBoundingClientRect().right - first.getBoundingClientRect().left + groups.reduce((n, g) => n + g.scrollWidth - g.clientWidth, 0)
  const s = getComputedStyle(head)
  const widths = kidsOf(head).filter((k) => k !== slot && !k.matches('.sp, [data-fit="drop"]'))
    .map((k) => (k.dataset.fit === 'name' ? Math.min(NAME_MIN, k.scrollWidth) : natural(k))).filter((w) => w > 0)
  // 세지 않은 빈칸(.sp)과 숨는 칸의 틈 둘까지
  const needs = widths.reduce((n, w) => n + w, 0) + bar + px(s.columnGap) * (widths.length + 2)
  return needs > head.clientWidth - px(s.paddingLeft) - px(s.paddingRight) ? 'low' : 'in'
}

const Slot = createContext<HTMLElement | null>(null)
export const HeadBarAt = Slot.Provider

/** 머리줄에 막대 자리를 둔다: slot(막대)은 머리줄의 바로 아래 아이로, className은 머리줄에. 막대를 본문이 그리면 본문을 <HeadBarAt value={at}>로 감싼다 */
export function useHeadBar(): { slot(bar?: ReactNode): ReactNode; className: string | undefined; at: HTMLElement | null } {
  const [at, setAt] = useState<HTMLElement | null>(null)
  const [line, setLine] = useState<Line>('none')
  useLayoutEffect(() => {
    const head = at?.parentElement
    if (!at || !head) return
    const measure = () => setLine(lineFor(head, at))
    measure()
    const size = new ResizeObserver(measure)
    size.observe(head)
    // 단추가 늘거나(저장 · 글 도구) 이름이 바뀔 때
    const change = new MutationObserver(measure)
    change.observe(head, { childList: true, subtree: true, characterData: true })
    return () => { size.disconnect(); change.disconnect() }
  }, [at])
  return { slot: (bar) => <div className="head-bar" ref={setAt}>{bar}</div>, className: line === 'none' ? undefined : `bar-${line}`, at }
}

/** 본문이 그리는 막대를 머리줄의 자리로 보낸다. 자리가 없으면(머리줄 없이 본문만 그릴 때) 그 자리에 그대로 */
export function HeadBar(p: Omit<ComponentProps<typeof PillBar>, 'flat'>) {
  const at = useContext(Slot)
  return at ? createPortal(<PillBar {...p} flat />, at) : <PillBar {...p} />
}
