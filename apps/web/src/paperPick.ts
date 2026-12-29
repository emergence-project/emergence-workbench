// 논문 찾기의 낱말 맞추기와 고른 논문을 목록에 열기 (PapersPage.tsx에서 나눔: PaperFind.tsx도 써서 서로 불러오지 않게)
import { barePaperIds, foldText, mathless } from '@rw/core'
import type { PaperRow, PaperSearch } from './api'
import { t } from './i18n'
import { go } from './router'

/** 찾는 말의 낱말이 글에 모두 있는가. 대소문자와 악센트는 가리지 않는다 */
export const hasWords = (text: string, q: string): boolean => {
  const words = foldText(q).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const hay = foldText(text)
  return words.every((w) => hay.includes(w))
}

/** 찾기: 제목 · 저자 · 저널 · bib 키 · 연도 · arXiv 번호 · DOI (낱말마다 모두 맞아야). 접기와 번호 읽기는 전역 검색(서버 search.ts)과 같다 */
export const matchPaper = (p: PaperRow, q: string): boolean =>
  hasWords([p.title, mathless(p.title), p.authors.join(' '), p.venue, p.key, p.year, p.eprint, p.doi].filter(Boolean).join(' '), barePaperIds(q))

/** 첫 화면에서 목록으로: 고른 논문을 오른쪽 칸에 연 채로 (목록이 처음 그릴 때 한 번 가져간다) */
let pendingPick: string | null = null
export function showPaper(key: string) { pendingPick = key; go({ page: 'shelf', list: true }) }
export function takePendingPick(): string | null { const k = pendingPick; pendingPick = null; return k }

/** 인터넷에서 찾은 곳의 이름 */
export const SOURCE: Record<PaperSearch['web'][number]['source'], string> = { arxiv: 'arXiv', s2: 'Semantic Scholar', crossref: 'Crossref' }
/** 저자 둘까지, 그 뒤는 "외" (논문 첫 화면도 쓴다) */
export const shortAuthors = (authors: string[]) => (authors.length > 2 ? `${authors.slice(0, 2).join(', ')}${t(' 외', ' et al.')}` : authors.join(', '))
