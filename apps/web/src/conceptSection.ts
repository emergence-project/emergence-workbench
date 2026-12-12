import { topicKey } from './api'

/**
 * [[노트#절]] (명세 83): 링크를 누르면 그 노트를 열고 이름이 같은 절 머리로 내려간다. 절이 없으면 맨 위 그대로.
 * 절은 주소에 담는다(`#/r/<연구>/c/<id>#절`, `#/library/t/<주제>#절`). 그래서 뒤로 가기 · 앞으로 가기도 그 절로 간다.
 */

/** 링크 title(`이름#절`)의 절. 없으면 undefined */
export const sectionOf = (link: string | null | undefined): string | undefined => link?.match(/#([^#]+)$/)?.[1]?.trim() || undefined

/** root 안에서 글이 같은(이름 비교, 명세 54) 절 머리를 찾아 그리로 내린다 */
export function scrollToSection(root: HTMLElement, sec: string): boolean {
  const key = topicKey(sec)
  const h = [...root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')].find((el) => topicKey(el.textContent ?? '') === key)
  if (!h) return false
  h.scrollIntoView({ block: 'start' })
  return true
}
