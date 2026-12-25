// 논문 찾기의 낱말 맞추기와 고른 논문을 목록에 열기 (PapersPage.tsx에서 나눔: PaperFind.tsx도 써서 서로 불러오지 않게)
import type { PaperRow } from './api'
import { go } from './router'

/** 찾기: 제목 · 저자 · 저널 · bib 키 · arXiv 번호 (낱말마다 모두 맞아야) */
export function matchPaper(p: PaperRow, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = [p.title, p.authors.join(' '), p.venue ?? '', p.key, p.eprint ?? '', p.year ?? ''].join(' ').toLowerCase()
  return words.every((w) => hay.includes(w))
}

/** 첫 화면에서 목록으로: 고른 논문을 오른쪽 칸에 연 채로 (목록이 처음 그릴 때 한 번 가져간다) */
let pendingPick: string | null = null
export function showPaper(key: string) { pendingPick = key; go({ page: 'shelf', list: true }) }
export function takePendingPick(): string | null { const k = pendingPick; pendingPick = null; return k }
