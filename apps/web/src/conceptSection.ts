import { topicKey } from './api'

/**
 * [[노트#절]] (명세 58): 링크를 누르면 그 노트를 열고 이름이 같은 절 머리로 내려간다. 절이 없으면 맨 위 그대로.
 * 개념노트는 탭으로 열려 주소에 절을 담지 않는다: 누를 때 노트 id와 절을 여기 남기고, 노트 화면이 그려진 뒤 가져간다.
 * 이미 열린 노트(같은 노트 안의 절 링크 포함)는 다시 읽지 않으니 이벤트로도 알린다.
 */
const pending = new Map<string, string>()
export const SECTION_EVENT = 'rw:concept-section'

/** 링크 title(`이름#절`)의 절. 없으면 undefined */
export const sectionOf = (link: string | null | undefined): string | undefined => link?.match(/#([^#]+)$/)?.[1]?.trim() || undefined

export function wantSection(id: string, sec: string | undefined): void {
  if (!sec) { pending.delete(id); return }
  pending.set(id, sec)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<{ id: string; sec: string }>(SECTION_EVENT, { detail: { id, sec } }))
}

export function takeSection(id: string): string | undefined {
  const sec = pending.get(id)
  pending.delete(id)
  return sec
}

/** root 안에서 글이 같은(이름 비교, 명세 54) 절 머리를 찾아 그리로 내린다 */
export function scrollToSection(root: HTMLElement, sec: string): boolean {
  const key = topicKey(sec)
  const h = [...root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')].find((el) => topicKey(el.textContent ?? '') === key)
  if (!h) return false
  h.scrollIntoView({ block: 'start' })
  return true
}
