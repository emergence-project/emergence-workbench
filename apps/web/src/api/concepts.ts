// ---------- 개념노트 (Markdown, shared-library/concepts/*.md, 서버 conceptNotes.ts) ----------
import type { ConceptBib, ConceptBrief, ConceptSearch, ConceptLinks, ConceptList, ConceptMacros, ConceptTemplate, ConceptMd, ConceptResolved, ConceptRows, ConceptSources, ConceptSubjects, ConceptUsage, ConceptBodyBody, ConceptCheck, ConceptIssue, ConceptSort, ConceptMissing, ConceptRelinkBody, ConceptRelinked, ConceptRelinkUndoBody, ConceptRelinkUndone, ConceptTitleBody, ConceptScopeBody } from '@rw/core/contract/concepts'
import { enc, json, req, send } from './http'
import type { FileLastChange } from '@rw/core/contract/history'
import type { LibraryGitPlan, LibraryGitStarted, LibraryRepo } from '@rw/core/contract/library'

export type { CheckState, ConceptMd, ConceptSource, ConceptSources, ConceptRow, ConceptIssue, ConceptCheck, ConceptSort, ConceptTableRow, ConceptUse, IdCount, ConceptBrief, ConceptMissing, ConceptSimilar, ConceptLinker, SameName } from '@rw/core/contract/concepts'

export type { LibraryGitPlan } from '@rw/core/contract/library'

/** 앱이 GitHub에 닿았지만 합치지 못함: 에이전트에게 맡길 수 있다 (12/28) */
export class MergeRefused extends Error {}

export const conceptsApi = {
  read: (id: string) => req(`/api/concepts/${enc(id)}`).then((r) => json<ConceptMd>(r)),
  sources: (id: string) => req(`/api/concepts/${enc(id)}/sources`).then((r) => json<ConceptSources>(r)),
  /** 새 개념노트의 틀 (라이브러리의 것, 없으면 기본 틀) */
  template: () => req('/api/concepts/template').then((r) => json<ConceptTemplate>(r)),
  macros: () => req('/api/concepts/macros').then((r) => json<ConceptMacros>(r)),
  /** 사용자 확인 고르기: 표시 없음 · 검토 예정 · 확인함 */
  /** 제목 되돌리기 (명세 83): 바꾸기 전 별칭을 그대로 돌려놓는다. 제목 바꾸기는 docs/head로 한다 (명세 70) */
  setTitle: (id: string, title: string, baseHash: string, aliases?: string[]) => req(`/api/concepts/${enc(id)}/title`, send('POST', { title, baseHash, ...(aliases && { aliases }) } satisfies ConceptTitleBody)).then((r) => json<ConceptMd>(r)),
  /** 지식 종류 (명세 165): 프로젝트 공통지식으로 적거나 일반지식으로 돌린다. 본문과 확인함은 그대로 */
  setScope: (id: string, shared: boolean, baseHash: string) => req(`/api/concepts/${enc(id)}/scope`, send('PUT', { shared, baseHash } satisfies ConceptScopeBody)).then((r) => json<ConceptMd>(r)),
  assetUrl: (name: string) => `/api/concepts/asset?name=${enc(name)}`,
  /** 색인에서 한 쪽씩 (노트가 수만 개여도 전체를 받지 않는다) */
  list: (q: ConceptListQuery) => req(`/api/concepts/list?${listQs(q)}`).then((r) => json<ConceptList>(r)),
  subjects: (q: ConceptListQuery) => req(`/api/concepts/subjects?${listQs(q)}`).then((r) => json<ConceptSubjects>(r)).then((r) => r.subjects),
  rows: (ids: string[]) => req(`/api/concepts/rows?ids=${enc(ids.join(','))}`).then((r) => json<ConceptRows>(r)).then((r) => r.items),
  /** 본문 고치기 (머리말은 서버가 그대로 둔다. 잠긴 노트는 423, 바깥에서 바뀌었으면 409) */
  save: (id: string, body: string, baseHash: string) => req(`/api/concepts/${enc(id)}`, send('PUT', { body, baseHash } satisfies ConceptBodyBody)).then((r) => json<ConceptMd>(r)),
  resolve: (name: string) => req(`/api/concepts/resolve?name=${enc(name)}`).then((r) => json<ConceptResolved>(r)).then((r) => r.note),
  /** 편집기의 [@ 찾기: references.bib에서 */
  bib: (q: string, rid?: string) => req(`/api/concepts/bib?q=${enc(q)}${rid ? `&rid=${enc(rid)}` : ''}`).then((r) => json<ConceptBib>(r)).then((r) => r.items),
  /** 쓰는 곳과 인용: 이 개념을 쓰는 프로젝트마다, 출처를 그 프로젝트 bib도 갖고 있는지 */
  usage: (id: string) => req(`/api/concepts/${enc(id)}/usage`).then((r) => json<ConceptUsage>(r)).then((r) => r.uses),
  /** 지식 첫 화면: 최근 고친 노트 · 점검 · 통계 (서버 conceptBrief.ts, 색인에서) */
  brief: (recent = 8) => req(`/api/concepts/brief?recent=${recent}`).then((r) => json<ConceptBrief>(r)),
  /** 라이브러리 폴더의 Git 상태 (받아오기·올리기는 하지 않는다) */
  libraryRepo: () => req('/api/library/repo').then((r) => json<LibraryRepo>(r)).then((r) => r.repo),
  /** 같은 것과 git을 쓸 수 없는 컴퓨터인지 (설정 › 라이브러리 관리의 Git 줄) */
  libraryRepoState: () => req('/api/library/repo').then((r) => json<LibraryRepo>(r)),
  /** 라이브러리가 GitHub와 갈라졌을 때 「합치기」 (12/26). 앱이 합치지 못했으면(409) MergeRefused, 서버나 GitHub에 닿지 못했으면 그냥 Error */
  mergeLibrary: () => req('/api/library/repo/merge', { method: 'POST' }).then((r) => json<LibraryRepo>(r).catch((e: Error) => { throw r.status === 409 ? new MergeRefused(e.message) : e })),
  /** 「git 저장소로 시작」: 미리보기(무엇이 커밋되고 무엇이 빠지는지)와 만들기 (12/1) */
  libraryGitPlan: () => req('/api/library/repo/start').then((r) => json<LibraryGitPlan>(r)),
  startLibraryGit: (hash: string) => req('/api/library/repo/start', send('POST', { hash })).then((r) => json<LibraryGitStarted>(r)),
  /** 본문에서 찾기 (지식 첫 화면 찾기 칸): 낱말이 모두 든 노트와 그 줄 */
  search: (q: string, limit = 5) => req(`/api/concepts/search?q=${enc(q)}&limit=${limit}`).then((r) => json<ConceptSearch>(r)).then((r) => r.items),
  links: (id: string) => req(`/api/concepts/${enc(id)}/links`).then((r) => json<ConceptLinks>(r)),
  /** 문서 정보 칸 「고친 때」: 라이브러리 저장소에서 이 노트 파일의 마지막 커밋과 커밋하지 않은 고침 (11/30 8e) */
  lastChange: (id: string) => req(`/api/concepts/${enc(id)}/last`).then((r) => json<FileLastChange>(r)),
  /** 없는 개념노트 화면: 가리키는 개념노트(hash) · 프로젝트 노트 수 · 비슷한 노트 (11/30) */
  missing: (name: string) => req(`/api/concepts/missing?name=${enc(name)}`).then((r) => json<ConceptMissing>(r)),
  /** 「링크를 이 노트로」: notes는 읽을 때 받은 {id: hash} 전부 (하나라도 바뀌었으면 409) */
  relink: (body: ConceptRelinkBody) => req('/api/concepts/relink', send('POST', body)).then((r) => json<ConceptRelinked>(r)),
  undoRelink: (undo: string) => req('/api/concepts/relink/undo', send('POST', { undo } satisfies ConceptRelinkUndoBody)).then((r) => json<ConceptRelinkUndone>(r)),
}

export interface ConceptListQuery { subjectPrefix?: string; issue?: ConceptIssue; check?: ConceptCheck; ids?: string[]; sort?: ConceptSort; dir?: 'asc' | 'desc'; q?: string; subject?: string; filter?: 'all' | 'unfinished' | 'checked'; showEmpty?: boolean; scope?: 'shared'; offset?: number; limit?: number }
function listQs(q: ConceptListQuery): string {
  const p = new URLSearchParams()
  for (const k of ['subjectPrefix', 'issue', 'check', 'sort', 'dir'] as const) if (q[k] !== undefined) p.set(k, q[k])
  if (q.ids !== undefined) p.set('ids', q.ids.join(','))
  if (q.q) p.set('q', q.q)
  if (q.subject !== undefined) p.set('subject', q.subject)
  if (q.filter) p.set('filter', q.filter)
  if (q.showEmpty) p.set('showEmpty', '1')
  if (q.scope) p.set('scope', q.scope)
  if (q.offset) p.set('offset', String(q.offset))
  if (q.limit) p.set('limit', String(q.limit))
  return p.toString()
}
