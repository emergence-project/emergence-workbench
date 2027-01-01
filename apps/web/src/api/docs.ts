// ---------- 노트 문서 (명세 70): 개념노트와 프로젝트 마크다운 노트를 한 경로로 (서버 docs.ts) ----------
import type { DocBacklinks, DocBlockLabel, DocBlockLabelBody, DocBlocks, DocBlockUsers, DocBodyBody, DocHeadBody, DocHeadSaved, DocMoveBody, DocMoved, DocMovePlaces, DocMovePlan, DocMovePreviewBody, DocMoveTo, DocOk, DocUndoBody, DocUndone,DocRestored, DocSearch, DocTrashed, DocTrashList, NoteDoc, TopicMoveBody, TopicMoved, TopicMovePlan, TopicMovePreviewBody } from '@rw/core/contract/docs'
import { enc, json, req, send } from './http'

export type { DocBlock, DocHeadSaved, DocKind, DocMoveBreak, DocMovePlaces, DocMovePlan, DocMoveTo,DocReview, DocReviewChoice, DocSearchHit, DocTrashed, NoteDoc, TopicMovePlan } from '@rw/core/contract/docs'

/** rid: 프로젝트 id 또는 지식 라이브러리(LIBRARY_RID). doc: 개념노트 id 또는 노트 본문 파일 */
export function docsApi(rid: string) {
  const base = `/api/researches/${enc(rid)}/docs`
  return {
    read: (doc: string) => req(`${base}/body?doc=${enc(doc)}`).then((r) => json<NoteDoc>(r)),
    saveBody: (doc: string, body: string, baseHash: string) => req(`${base}/body`, send('PUT', { doc, body, baseHash } satisfies DocBodyBody)).then((r) => json<NoteDoc>(r)),
    setHead: (doc: string, patch: DocHeadBody['patch'], baseHash: string) => req(`${base}/head`, send('PATCH', { doc, patch, baseHash } satisfies DocHeadBody)).then((r) => json<DocHeadSaved>(r)),
    /** 노트 옮기기: 고를 수 있는 곳 → 옮기면 바뀌는 것 → 옮기기 (plan은 미리 본 계획의 지문) */
    movePlaces: (doc: string) => req(`${base}/move?doc=${enc(doc)}`).then((r) => json<DocMovePlaces>(r)),
    movePreview: (doc: string, to: DocMoveTo) => req(`${base}/move/preview`, send('POST', { doc, to } satisfies DocMovePreviewBody)).then((r) => json<DocMovePlan>(r)),
    /** body = 공부 노트를 개념노트로 옮길 때 창을 연 때 본문의 해시 (명세 175) */
    move: (doc: string, to: DocMoveTo, plan: string, body?: string) => req(`${base}/move`, send('POST', { doc, to, plan, ...(body && { body }) } satisfies DocMoveBody)).then((r) => json<DocMoved>(r)),
    reveal: (doc: string) => req(`${base}/reveal`, send('POST', { doc })).then((r) => json<DocOk>(r)),
    backlinks: (doc: string) => req(`${base}/backlinks?doc=${enc(doc)}`).then((r) => json<DocBacklinks>(r)).then((r) => r.count),
    /** 프로젝트의 노트에 있는 블록과, 가리킬 이름표 붙이기 (명세 123) */
    blocks: () => req(`${base}/blocks`).then((r) => json<DocBlocks>(r)).then((r) => r.blocks),
    labelBlock: ({ doc, n, kind, title, body }: DocBlockLabelBody) => req(`${base}/blocks/label`, send('POST', { doc, n, kind, title, body } satisfies DocBlockLabelBody)).then((r) => json<DocBlockLabel>(r)).then((r) => r.label),
    /** 이 이름표를 쓰는 다른 노트 (블록이나 노트를 지울 때) */
    blockUsers: (labels: readonly string[], not: string) => (labels.length ? req(`${base}/blocks/users?labels=${labels.join(',')}&not=${enc(not)}`).then((r) => json<DocBlockUsers>(r)).then((r) => r.users) : Promise.resolve([])),
    trash: (doc: string) => req(`${base}?doc=${enc(doc)}`, { method: 'DELETE' }).then((r) => json<DocTrashed>(r)),
    trashList: () => req(`${base}/trash`).then((r) => json<DocTrashList>(r)).then((r) => r.items),
    restore: (id: string) => req(`${base}/trash/${enc(id)}/restore`, send('POST', {})).then((r) => json<DocRestored>(r)),
  }
}

/** 주제를 통째로 다른 프로젝트로 옮기기 (12/29, 서버 topicMove.ts) */
export function topicMoveApi(rid: string, tid: string) {
  const base = `/api/researches/${enc(rid)}/topics/${enc(tid)}/move`
  return {
    places: () => req(base).then((r) => json<DocMovePlaces>(r)),
    preview: (to: DocMoveTo) => req(`${base}/preview`, send('POST', { to } satisfies TopicMovePreviewBody)).then((r) => json<TopicMovePlan>(r)),
    move: (to: DocMoveTo, plan: string) => req(base, send('POST', { to, plan } satisfies TopicMoveBody)).then((r) => json<TopicMoved>(r)),
  }
}
/** 노트 옮기기 · 주제 옮기기 · 프로젝트 노트의 제목 바꾸기를 되돌린다 */
export const undoDocs = (undo: string) => req('/api/docs/undo', send('POST', { undo } satisfies DocUndoBody)).then((r) => json<DocUndone>(r))
export const searchDocs =(q: string, limit = 20) => req(`/api/docs/search?q=${enc(q)}&limit=${limit}`).then((r) => json<DocSearch>(r)).then((r) => r.items)
