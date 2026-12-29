// ---------- 노트 기록 · PDF 코멘트 (서버 comments.ts) ----------
import type {
  ArchiveMove, RecordArchive, RecordsArchived, RecordsRestored,
  CommentAdded, CommentChangeBody, CommentFile as CommentFileReply, CommentOverview, CommentState, NewCommentBody, NoteHighlight as NoteHighlightReply, RecordList, ReplyBody,
} from '@rw/core/contract/comments'
import type { RecordsPublished, RecordsPublishState, UnpublishedFiles } from '@rw/core/contract/feedback'
import { enc, json, req, send } from './http'

export type { CommentKind, CommentState, CommentEntry, RecordFile, PendingQuestion } from '@rw/core/contract/comments'
export type { RecordsPublished, RecordsPublishState } from '@rw/core/contract/feedback'
/**
 * 하이라이트의 공통 모양: 노트 기록의 하이라이트는 종류 · 위치 · 본문 · 상태까지 함께 오지만,
 * 되살리기(되돌리기)처럼 화면이 만든 하이라이트는 id · 자리 · 색만 있을 수 있어 계약보다 넓게 둔다.
 */
export type NoteHighlight = Pick<NoteHighlightReply, 'id' | 'rects' | 'color'> & Partial<Omit<NoteHighlightReply, 'id' | 'rects' | 'color'>>
export type CommentFile = Omit<CommentFileReply, 'highlights'> & { highlights: NoteHighlight[] }
export type NewComment = NewCommentBody
export type CommentChange = CommentChangeBody

export function commentsApi(rid: string) {
  const base = `/api/researches/${enc(rid)}/comments`
  const t = (target: string) => `${base}/${enc(target)}`
  return {
    records: () => req(`/api/researches/${enc(rid)}/records`).then((r) => json<RecordList>(r)),
    /** 완료 기록 보관 (11/23): 보관한 것과 옮길 수 있는 수 · 옮기기 · 꺼내기 */
    archive: () => req(`/api/researches/${enc(rid)}/records/archive`).then((r) => json<RecordArchive>(r)),
    archiveOld: () => req(`/api/researches/${enc(rid)}/records/archive`, send('POST', {})).then((r) => json<RecordsArchived>(r)),
    restoreArchive: (moves: ArchiveMove[]) => req(`/api/researches/${enc(rid)}/records/archive/restore`, send('POST', { moves })).then((r) => json<RecordsRestored>(r)),
    overview: () => req(base).then((r) => json<CommentOverview>(r)),
    read: (target: string) => req(t(target)).then((r) => json<CommentFileReply>(r)),
    classify: (target: string, baseHash: string) => req(`${t(target)}/classify`, send('POST', { baseHash })).then((r) => json<CommentFileReply>(r)),
    add: (target: string, c: NewComment) => req(t(target), send('POST', c)).then((r) => json<CommentAdded>(r)),
    setState: (target: string, id: string, state: CommentState, baseHash: string) =>
      req(`${t(target)}/${enc(id)}`, send('PATCH', { state, baseHash })).then((r) => json<CommentFileReply>(r)),
    update: (target: string, id: string, change: CommentChange) =>
      req(`${t(target)}/${enc(id)}`, send('PATCH', change)).then((r) => json<CommentFileReply>(r)),
    /** 맥의 Claude(claude -p)에게 이 질문을 넘긴다. 답을 덧붙인 파일이 올 때까지(몇 분) 기다린다 */
    answer: (target: string, id: string) => req(`${t(target)}/${enc(id)}/answer`, { method: 'POST' }).then((r) => json<CommentFileReply>(r)),
    /** 「고치게 하기」: 부른 에이전트가 고치는 일이라고 답한 기록의 대화가 노트를 고친다 (고친 것은 수정 검토로) */
    fix: (target: string, id: string) => req(`${t(target)}/${enc(id)}/fix`, { method: 'POST' }).then((r) => json<CommentFileReply>(r)),
    /** 답에 든 고침(before/after)을 노트에 적용한다. answer: 답 번호, baseHash: 기록 파일 hash */
    apply: (target: string, id: string, answer: number, baseHash: string) =>
      req(`${t(target)}/${enc(id)}/apply`, send('POST', { answer, baseHash })).then((r) => json<CommentFileReply>(r)),
    /** 질문 · 지시 아래에 이어 쓰기 (덧붙이기라 hash 없음). 사용자가 쓴 기록은 다시 대기, 에이전트가 쓴 기록은 답함 */
    reply: (target: string, id: string, text: ReplyBody['text']) =>
      req(`${t(target)}/${enc(id)}/reply`, send('POST', { text })).then((r) => json<CommentFileReply>(r)),
    /** answers: 답도 함께 지운다고 사용자에게 묻고 보낼 때만. 없으면 서버가 답이 달린 기록을 지우지 않는다 */
    remove: (target: string, id: string, baseHash: string, answers = false) =>
      req(`${t(target)}/${enc(id)}?baseHash=${enc(baseHash)}${answers ? '&answers=true' : ''}`, { method: 'DELETE' }).then((r) => json<CommentFileReply>(r)),
    /** GitHub에 아직 없는 코멘트 파일 (서버 기록 올리기, PR #22의 /records). 그 기능이 없는 서버면 null */
    unpublished: () => req(`/api/researches/${enc(rid)}/records/unpublished`).then((r) => (r.status === 404 ? null : json<UnpublishedFiles>(r).then((x) => x.files))),
    publish: () => req(`/api/researches/${enc(rid)}/records/publish`, { method: 'POST' }).then((r) => json<RecordsPublished>(r)),
    /** 기록 저절로 올리기의 마지막 결과 (실패만 화면에 보인다) */
    publishState: () => req(`/api/researches/${enc(rid)}/records/publish`).then((r) => json<RecordsPublishState>(r)),
  }
}
