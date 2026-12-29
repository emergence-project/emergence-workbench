import type { ConceptCheck, ConceptIssue, ConceptSort } from './api'
import { go } from './router'
import { obj, store } from './store'
import { t } from './i18n'

export const KNOWLEDGE_LAYOUT_KEY = 'rw-knowledge-columns-2' // 2: 기본 열이 바뀌었다 (명세 165)
/** 1: 사용자가 고친 옛 열 설정은 이어받는다. 손대지 않은 옛 기본값이면 새 기본 열로 시작한다 */
const OLD_LAYOUT_KEY = 'rw-knowledge-columns', OLD_HIDDEN = 'aliases,checked', OLD_ORDER = 'title,subject,projects,sources,links,issues,mtime,aliases,checked'
export function savedKnowledgeLayout(): Record<string, unknown> | null {
  const now = store.get(KNOWLEDGE_LAYOUT_KEY, null, obj)
  if (now) return now
  const old = store.get(OLD_LAYOUT_KEY, null, obj)
  if (!old || !Array.isArray(old.order) || !Array.isArray(old.hidden)) return null
  const untouched = old.order.join() === OLD_ORDER && [...old.hidden].sort().join() === OLD_HIDDEN && !(Array.isArray(old.shown) && old.shown.length)
  return untouched ? null : old
}
export const KNOWLEDGE_SORT_KEY = 'rw-knowledge-sort'
export const ISSUE_NAMES: Record<ConceptIssue, string> = { empty: t('비어 있음', 'Empty'), emptySection: t('빈 절', 'Empty section'), todo: 'TODO', brokenLink: t('끊긴 링크', 'Broken link'), noSource: t('출처 없음', 'No source'), unknownCite: t('bib에 없는 키', 'Key not in bib') }
export const CHECK_NAMES: Record<ConceptCheck, string> = { unchecked: t('확인 전', 'Not reviewed'), changedAfterCheck: t('확인 뒤 바뀜', 'Changed after review'), draftsToReview: t('초안 검토', 'Drafts to review'), nonEnglishTitles: t('영어가 아닌 제목', 'Titles not in English') }
export type KnowledgeFilters = { subjectPrefix?: string; issue?: ConceptIssue; check?: ConceptCheck; showEmpty?: boolean; scope?: 'shared' }
export type KnowledgeSort = { col: ConceptSort; dir: 'asc' | 'desc' }

/** 목록 맨 위 찾기 칸의 글 (이름 · 다른 이름): 목록을 다시 열어도 남는다 (논문 · 그림 목록과 같게, #1060) */
let listQuery = ''
export const knowledgeListQuery = () => listQuery
export const setKnowledgeListQuery = (q: string) => { listQuery = q }

/** 거르기는 주소에 남겨 뒤로·앞으로에서도 같은 목록을 보여 준다. 정렬은 논문처럼 브라우저가 기억한다.
 *  recent: 최근 고친 순으로 연다. fresh: 남은 찾기 글을 비운다 — 지식 첫 화면의 수 있는 줄(점검 · 통계 · 분류)은 그 줄의 거르기만으로
 *  센 수를 보이므로, 앞서 목록에서 찾던 글이 함께 걸려 누른 수보다 적게 나오지 않게 한다 (12/7). */
export function showKnowledgeList(filters: KnowledgeFilters = {}, { recent = false, fresh = false }: { recent?: boolean; fresh?: boolean } = {}) {
  if (fresh) listQuery = ''
  if (recent) {
    store.set(KNOWLEDGE_SORT_KEY, { col: 'mtime', dir: 'desc' })
    const layout = savedKnowledgeLayout()
    if (Array.isArray(layout?.hidden)) store.set(KNOWLEDGE_LAYOUT_KEY, { ...layout, hidden: layout.hidden.filter((c) => c !== 'mtime') })
  }
  go({ page: 'library', list: true, ...filters })
}
