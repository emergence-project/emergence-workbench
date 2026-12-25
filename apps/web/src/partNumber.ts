// 장 번호 (OverviewPage.tsx에서 나눔: Topics.tsx도 써서 서로 불러오지 않게)
import type { ManuscriptInfo } from './api'

/** 장 번호: 본문은 1, 2, …, 부록은 A, B, … */
export function partNumber(parts: ManuscriptInfo['parts'], i: number): string {
  const p = parts[i]!
  const n = parts.slice(0, i + 1).filter((x) => x.appendix === p.appendix).length
  return p.appendix ? String.fromCharCode(64 + n) : String(n)
}
