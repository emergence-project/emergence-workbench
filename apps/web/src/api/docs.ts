// ---------- 노트 문서 (명세 70): 개념노트와 프로젝트 마크다운 노트를 한 경로로 (서버 docs.ts) ----------
import type { DocBacklinks, DocBodyBody, DocHeadBody, DocOk, DocRestored, DocSearch, DocTrashed, DocTrashList, NoteDoc } from '@rw/core/contract/docs'
import { enc, json, req, send } from './http'

export type { DocKind, DocReview, DocReviewChoice, DocSearchHit, DocTrashed, NoteDoc } from '@rw/core/contract/docs'

/** rid: 프로젝트 id 또는 지식 라이브러리(LIBRARY_RID). doc: 개념노트 id 또는 노트 본문 파일 */
export function docsApi(rid: string) {
  const base = `/api/researches/${enc(rid)}/docs`
  return {
    read: (doc: string) => req(`${base}/body?doc=${enc(doc)}`).then((r) => json<NoteDoc>(r)),
    saveBody: (doc: string, body: string, baseHash: string) => req(`${base}/body`, send('PUT', { doc, body, baseHash } satisfies DocBodyBody)).then((r) => json<NoteDoc>(r)),
    setHead: (doc: string, patch: DocHeadBody['patch'], baseHash: string) => req(`${base}/head`, send('PATCH', { doc, patch, baseHash } satisfies DocHeadBody)).then((r) => json<NoteDoc>(r)),
    reveal: (doc: string) => req(`${base}/reveal`, send('POST', { doc })).then((r) => json<DocOk>(r)),
    backlinks: (doc: string) => req(`${base}/backlinks?doc=${enc(doc)}`).then((r) => json<DocBacklinks>(r)).then((r) => r.count),
    trash: (doc: string) => req(`${base}?doc=${enc(doc)}`, { method: 'DELETE' }).then((r) => json<DocTrashed>(r)),
    trashList: () => req(`${base}/trash`).then((r) => json<DocTrashList>(r)).then((r) => r.items),
    restore: (id: string) => req(`${base}/trash/${enc(id)}/restore`, send('POST', {})).then((r) => json<DocRestored>(r)),
  }
}

export const searchDocs = (q: string, limit = 20) => req(`/api/docs/search?q=${enc(q)}&limit=${limit}`).then((r) => json<DocSearch>(r)).then((r) => r.items)
