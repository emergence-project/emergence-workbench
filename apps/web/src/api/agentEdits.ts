import type { CommentTo, CommentWithdrawBody, CommentWithdrawn, EditAction, EditAsk, EditBundleDecided, EditDiscussed, EditList, EditOk, EditReviewOne, NoteChats, SuggestionDecided, SuggestionOpinionSent } from '@rw/core/contract/agentEdits'
import { enc, json, req, send } from './http'

/** 에이전트 고침 검토 (10/8). 타입은 서버와 같은 계약에서 (packages/core/src/contract/agentEdits.ts) */
export type { EditTarget, EditReviewRow, EditAttempt, EditBundle, EditHunk, EditReview, EditAction, EditAsk, EditSuggestion, CommentTo, NoteChats } from '@rw/core/contract/agentEdits'

export const agentEditsApi = {
  /** scope: 프로젝트 id 또는 library. 없으면 전부 */
  list: (scope?: string) => req(`/api/agent-edits${scope ? `?scope=${enc(scope)}` : ''}`).then((r) => json<EditList>(r)),
  review: (key: string) => req(`/api/agent-edits/review?key=${enc(key)}`).then((r) => json<EditReviewOne>(r)),
  decide: (key: string, hash: string, hunk: string, action: EditAction, text?: string) =>
    req('/api/agent-edits/review', send('POST', { key, hash, hunk, action, ...(text !== undefined && { text }) })).then((r) => json<EditReviewOne>(r)),
  /** 묶음 하나를 한 번에 승인하거나 되돌리기 (12/23) */
  decideBundle: (key: string, hash: string, bundle: string, action: 'accept' | 'revert') =>
    req('/api/agent-edits/bundle', send('POST', { key, hash, bundle, action })).then((r) => json<EditBundleDecided>(r)),
  /** 바뀐 곳에서 묻기 (10/14): 질문 · 수정을 그 문단의 노트 기록으로 남긴다. 답은 나중에 덧붙는다 */
  /** to = 받을 대화, n = 화면에 보이는 제안의 번호 (12/28) */
  discuss: (key: string, hash: string, hunk: string, ask: EditAsk, text: string, more: { to?: CommentTo; n?: number } = {}) =>
    req('/api/agent-edits/discuss', send('POST', { key, hash, hunk, ask, text, ...more })).then((r) => json<EditDiscussed>(r)),
  /** 이 노트를 만든 대화와 댓글로 연 대화 (12/28) */
  noteChats: (key: string) => req(`/api/agent-edits/note-chats?key=${enc(key)}`).then((r) => json<NoteChats>(r)),
  /** 아직 읽지 않은 댓글을 거두고 그 글을 돌려받는다 (12/28) */
  withdrawComment: (which: CommentWithdrawBody) => req('/api/agent-edits/comment/withdraw', send('POST', which)).then((r) => json<CommentWithdrawn>(r)),
  /** 내 문단에 대한 제안 승인(take) · 거절 (11/16 시안 2절 ②. 화면의 이름은 12/1에 받기 · 버리기에서 바꿈) */
  /** edited: 제안을 고쳐서 승인할 때 고친 글과 고치기 시작할 때의 제안 글 (그사이 바뀌었으면 서버가 409, 12/27) */
  decideSuggestion: (id: string, take: boolean, edited?: { text: string; seen: string }) => req('/api/agent-edits/suggestions', send('POST', { id, take, ...edited })).then((r) => json<SuggestionDecided>(r)),
  /** 제안에 의견 보내기: 그 문단의 질문 기록으로 남고 에이전트가 같은 문단의 새 제안으로 바꾼다 (12/1) */
  sendOpinion: (id: string, text: string, more: { to?: CommentTo; n?: number } = {}) => req('/api/agent-edits/suggestions/opinion', send('POST', { id, text, ...more })).then((r) => json<SuggestionOpinionSent>(r)),
  dismissAttempt: (key: string) => req(`/api/agent-edits/attempts?key=${enc(key)}`, { method: 'DELETE' }).then((r) => json<EditOk>(r)),
}
