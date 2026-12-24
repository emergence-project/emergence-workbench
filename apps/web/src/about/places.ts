import type { AboutPart, AboutSection } from './types'

// 소개 절의 자리 (쪽 · 주소 이름 · 차례). aboutContent.tsx가 모은 쪽들을 여기에 알려 준다(setAboutParts):
// 그 쪽들 가운데 결정 목록(decisions.tsx)이 다시 다른 절의 자리를 찾아 링크를 그려서, 바로 불러오면 서로 물린다.

let parts: AboutPart[] = []
export const setAboutParts = (list: AboutPart[]) => { parts = list }

/** 절의 주소 이름 (#/about/<쪽>/<이것>): id가 없으면 쪽 안의 순서(1부터) */
export const sectionAnchor = (sec: AboutSection, i: number) => sec.id ?? String(i + 1)

/** 절 키 "<폴더>/<파일>" → 목차에서 그 절이 있는 쪽 · 자리 · 차례. 폴더는 쪽 id가 아니다. 파일을 옮기기 전의 키(was)로도 찾는다 (명세 133) */
export function aboutPlaceOf(key: string): { part: string; anchor: string; order: number } | undefined {
  const all = parts.flatMap((p) => (p.sections ?? []).map((sec, i) => ({ sec, part: p.id, anchor: sectionAnchor(sec, i) })))
  const now = all.findIndex((x) => x.sec.key === key)
  const order = now >= 0 ? now : all.findIndex((x) => x.sec.was?.includes(key))
  const at = all[order]
  return at && { part: at.part, anchor: at.anchor, order }
}
