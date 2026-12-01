import { LIBRARY_RID } from '@rw/core'
import type { RecordHit } from './api'
import { openRecordsSidebar, revealComment } from './commentStore'
import { revealArchived } from './RecordArchive'
import { recordRoute } from './recordsPanelHelpers'
import { go } from './router'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'

/**
 * 찾은 기록을 그 기록이 있는 곳에서 연다 (11/29 「기록이 많아져도」): 노트 · 주제 · 진술 · 맡긴 일 · PDF는 그 화면, 개념노트는 지식,
 * 프로젝트 기록과 원고 기록은 기록 화면(그곳을 고른 채). 오른쪽 기록 칸을 열고 그 기록을 보인다. 보관한 기록은 기록 칸의 「보관」을 펼쳐 보인다
 */
export function openRecord(r: RecordHit) {
  // 오른쪽 기록 칸은 옮겨 간 화면에서 연다 (지금 화면에서 열면 홈의 에이전트 칸이 열린다)
  afterNavigation(() => openRecordsSidebar())
  // 지식 라이브러리: 개념노트 기록은 지식, 논문 기록은 그 논문(원본 <키>.pdf, 11/29)
  if (r.rid === LIBRARY_RID) go(r.target.startsWith('concept-') ? { page: 'library', topic: r.target.slice('concept-'.length) }
    : r.target.startsWith('paper-') ? { page: 'shelf', open: r.source?.replace(/\.pdf$/i, '') ?? r.target.slice('paper-'.length) } : { page: 'library' })
  else {
    const route = recordRoute(r.rid, r, () => undefined)
    if (route) go(route)
    else { chooseRecordFilter('전체'); chooseRecordPlace(r.target); go({ page: 'records', rid: r.rid }) }
  }
  if (r.archived) revealArchived(r.rid, r.target, r.id)
  else revealComment(r.rid, r.target, r.id)
}
/** 주소가 바뀌고 새 화면이 그려진 뒤에 (주소가 그대로면 잠깐 뒤에) */
function afterNavigation(run: () => void) {
  let done = false
  const next = () => {
    if (done) return
    done = true
    window.removeEventListener('hashchange', next)
    requestAnimationFrame(() => requestAnimationFrame(run))
  }
  window.addEventListener('hashchange', next)
  window.setTimeout(next, 120)
}
