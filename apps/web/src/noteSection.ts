/**
 * [[노트#절]] 링크의 절 (명세 83): 링크를 누르면 그 노트를 열고 그 절 제목까지 내린다. 절이 없으면 맨 위 그대로.
 * 절 이름은 Obsidian처럼 제목 글로 찾는다. 빈칸 · 대소문자 · 앞 번호(1.2)는 가리지 않는다.
 */

/** 링크 대상(.ob-link의 title)을 노트 이름과 절로. [[#절]]이면 target이 빈 글 */
export function splitLinkTarget(title: string): { target: string; section?: string } {
  const i = title.indexOf('#')
  const target = (i < 0 ? title : title.slice(0, i)).trim().split('/').pop() ?? ''
  const section = i < 0 ? '' : title.slice(i + 1).trim()
  return { target, ...(section && { section }) }
}

const key = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
const unnumbered = (s: string) => s.replace(/^\d+(?:\.\d+)*\.?\s+/, '')

/** 절 이름과 맞는 제목의 차례 (없으면 -1). 똑같은 것, 앞 번호를 뗀 것, [[노트#큰 절#작은 절]]의 마지막 절 순으로 */
export function findSection(headings: string[], section: string): number {
  const tries = [section, section.split('#').pop() ?? section].map(key).filter(Boolean)
  for (const want of tries) {
    const exact = headings.findIndex((h) => key(h) === want)
    if (exact >= 0) return exact
    const loose = headings.findIndex((h) => key(unnumbered(h)) === unnumbered(want))
    if (loose >= 0) return loose
  }
  return -1
}

/** 본문(root)의 제목(selector) 가운데 그 절로 내린다. 찾았으면 true */
export function scrollToSection(root: HTMLElement | null, selector: string, section: string): boolean {
  if (!root) return false
  const els = [...root.querySelectorAll<HTMLElement>(selector)]
  const i = findSection(els.map((h) => h.textContent ?? ''), section)
  const el = els[i]
  if (!el) return false
  el.scrollIntoView({ block: 'start' })
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash')
  return true
}
