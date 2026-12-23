import type { AboutPart, AboutSection } from './types'

// 소개 절의 자리 (쪽 · 주소 이름 · 차례). aboutContent.tsx가 모은 쪽들을 여기에 알려 준다(setAboutParts):
// 그 쪽들 가운데 결정 목록(decisions.tsx)이 다시 다른 절의 자리를 찾아 링크를 그려서, 바로 불러오면 서로 물린다.

let parts: AboutPart[] = []
export const setAboutParts = (list: AboutPart[]) => { parts = list }

/** 절의 주소 이름 (#/about/<쪽>/<이것>): id가 없으면 쪽 안의 순서(1부터) */
export const sectionAnchor = (sec: AboutSection, i: number) => sec.id ?? String(i + 1)

/** 절 키 "<폴더>/<파일>" → 목차에서 그 절이 있는 쪽 · 자리 · 차례 (12/7: 목차를 바꿔도 파일은 옮기지 않으니 폴더가 쪽 id라고 가정하지 않는다) */
export function aboutPlaceOf(key: string): { part: string; anchor: string; order: number } | undefined {
  let order = 0
  for (const p of parts) for (const [i, sec] of (p.sections ?? []).entries()) {
    if (sec.key === key) return { part: p.id, anchor: sectionAnchor(sec, i), order }
    order++
  }
  return undefined
}
