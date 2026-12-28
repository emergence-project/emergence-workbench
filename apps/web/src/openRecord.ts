import { LIBRARY_RID, conceptOfRecord } from '@rw/core'
import type { RecordHit } from './api'
import { openBeside } from './chatOpen'
import { openRecordsSidebar, revealComment } from './commentStore'
import { revealArchived } from './RecordArchive'
import { recordRoute } from './recordsPanelHelpers'
import { go, type Route } from './router'
import { chooseRecordFilter, chooseRecordPlace } from './workRecords'

/**
 * 찾은 기록을 그 기록이 있는 곳에서 연다 (11/29 「기록이 많아져도」): 노트 · 주제 · 진술 · 맡긴 일 · PDF는 그 화면, 개념노트는 지식,
 * 프로젝트 기록과 원고 기록은 기록 화면(그곳을 고른 채). 오른쪽 기록 칸을 열고 그 기록을 보인다. 보관한 기록은 기록 칸의 「보관」을 펼쳐 보인다
 */
export function openRecord(r: Pick<RecordHit, 'rid' | 'target' | 'id' | 'source' | 'archived'>) {
  // 오른쪽 기록 칸은 옮겨 간 화면에서 연다 (지금 화면에서 열면 홈의 에이전트 칸이 열린다)
  afterNavigation(() => openRecordsSidebar())
  if (r.rid === LIBRARY_RID) go(libraryPlace(r))
  else goRecordPlace(r.rid, r)
  if (r.archived) revealArchived(r.rid, r.target, r.id)
  else revealComment(r.rid, r.target, r.id)
}

/** 지식 라이브러리: 개념노트 기록은 지식, 논문 기록은 그 논문(원본 <키>.pdf, 11/29) */
function libraryPlace(r: { target: string; source?: string | null }): Route {
  const concept = conceptOfRecord(r.target, r.source)
  return concept ? { page: 'library', topic: concept }
    : r.target.startsWith('paper-') ? { page: 'shelf', open: r.source?.replace(/\.pdf$/i, '') ?? r.target.slice('paper-'.length) } : { page: 'library' }
}

/** 기록 파일이 있는 화면으로: 노트 · 주제 · 진술 · 맡긴 일은 그 화면, 프로젝트 기록과 원고 기록은 기록 화면(그곳을 고른 채) */
const goRecordPlace = (rid: string, file: { target: string; source?: string | null }) => go(recordPlace(rid, file))
function recordPlace(rid: string, file: { target: string; source?: string | null }): Route {
  const route = recordRoute(rid, { target: file.target, source: file.source ?? undefined }, () => undefined)
  if (route) return route
  chooseRecordFilter('전체'); chooseRecordPlace(file.target)
  return { page: 'records', rid }
}

/** 대화의 기록 칸에서 (12/28): 기록이 있는 곳을 가운데에 열어 그 기록을 가리키고, 보던 대화를 오른쪽 사이드바에 둔다 */
export function openRecordBeside(rid: string, file: { target: string; source?: string | null }, id: string, chat: string) {
  openBeside(rid, chat, rid === LIBRARY_RID ? libraryPlace(file) : recordPlace(rid, file))
  revealComment(rid, file.target, id)
}

/**
 * 현황 · 변경사항의 기록 줄 (명세 59): 기록 화면 맨 위가 아니라 그 기록이 있는 곳을 열고, id가 있으면 그 기록을 보인다.
 * 프로젝트 기록(지식 라이브러리 밖)만. 오른쪽 기록 칸은 openRecord처럼 옮겨 간 화면에서 연다
 */
export function openRecordEntry(rid: string, file: { target: string; source?: string | null }, id?: string) {
  afterNavigation(() => openRecordsSidebar())
  goRecordPlace(rid, file)
  if (id) revealComment(rid, file.target, id)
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
