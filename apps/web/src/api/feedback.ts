// ---------- 피드백 (feedback/날짜.md · status.yaml · reviews.yaml, 서버 feedback.ts) ----------
import { enc, json, req, send } from './http'
import type { FeedbackLinks, FeedbackLinksQuery, FeedbackWait, FeedbackWaitBody, EditFeedbackBody, FeedbackClaimBody, FeedbackPickableKind, FeedbackAdded, FeedbackAll, FeedbackExported, FeedbackImported, FeedbackToday, FeedbackCommentBody, FeedbackCommented, FeedbackReportEdit, FeedbackReportEditBody, FeedbackNoteBody, FeedbackOk, FeedbackPublished, FeedbackReviewBody, FeedbackReviewed, FeedbackVerdict, NewFeedbackBody, PersonalRepo, RecordsPublished, UnpublishedFiles } from '@rw/core/contract/feedback'

/** 피드백 하나와 처리 기록 (feedback/status.yaml). 기록이 없으면 처리 대기 */
export type { FeedbackDoneWhen, FeedbackReportEdit, FeedbackScope, FeedbackKind, FeedbackPickableKind, FeedbackState, FeedbackVerdict, FeedbackVerdictEntry, FeedbackComment, FeedbackReply, FeedbackRevision, FeedbackReview, FeedbackItem } from '@rw/core/contract/feedback'

/** 피드백을 남기거나 고치면 알린다. 피드백 화면이 듣고 다시 읽는다 */
export const FEEDBACK_EVENT = 'rw-feedback-changed'
export const feedbackChanged = () => window.dispatchEvent(new Event(FEEDBACK_EVENT))

/** 피드백의 그림 · 시안(pictures/ 안의 경로)의 주소 */
export const feedbackPictureUrl = (path: string) => `/api/feedback/picture?path=${enc(path)}`
/**
 * 첨부가 가리키는 피드백 그림의 pictures/ 경로. 이름이 남긴 날짜와 시각으로 시작해 앱 저장소의 pictures 폴더와 갈린다.
 * 피드백을 맡은 대화에 보낸 첨부에는 서버가 피드백 폴더의 절대 경로나 그 대화가 읽는 사본(…/<내용 해시>/<이름>, 서버 feedbackPictureCopies.ts)을 적어 둔다
 */
export function feedbackPictureOf(ref: string): string | undefined {
  const name = /^(?:(?:.*\/feedback\/)?pictures|\/.*\/[0-9a-f]{16})\/(\d{4}-\d{2}-\d{2}-\d{4}[^/]*\.(?:png|jpe?g|webp|gif))$/i.exec(ref)?.[1]
  return name && `pictures/${name}`
}

export const feedbackCalls = {
  /** 피드백 하나 남기기 (피드백 모드 밖에서: 소개 글 고치기 등). 화면 그림 없이 */
  addFeedback: (b: NewFeedbackBody) =>
    req('/api/feedback', send('POST', b)).then((r) => json<FeedbackAdded>(r)).then((r) => { feedbackChanged(); return r }),
  /** 남긴 피드백 고치기 · 지우기(text: null). 바뀌면 피드백 화면이 다시 읽도록 알린다 */
  editFeedback: (at: { date: string; time: string; target: string; n: number }, text: string | null, kind?: FeedbackPickableKind) =>
    req('/api/feedback', send('PATCH', { ...at, text, ...(kind && { kind }) } satisfies EditFeedbackBody)).then((r) => json<FeedbackOk>(r)).then((r) => { feedbackChanged(); return r }),
  /** 처리한 피드백 승인·반려(verdict: null이면 지움). base = 사용자가 본 판의 처리 시각: 그 사이 새 판이면 서버가 거절하고(409), 화면은 새 판을 다시 읽는다 (1/2) */
  reviewFeedback: (key: string, verdict: FeedbackVerdict | null, note?: string, base?: string) =>
    req('/api/feedback/review', send('PUT', { key, verdict, ...(note && { note }), ...(base && { base }) } satisfies FeedbackReviewBody)).then((r) => json<FeedbackReviewed>(r)).finally(feedbackChanged),
  /** 일부 반영에서 통과한 완료 조건만 승인하기 (12/26): 항목은 닫히지 않고 남은 조건이 남는다. base는 위와 같다 */
  approveFeedbackPart: (key: string, base?: string) =>
    req('/api/feedback/review', send('PUT', { key, verdict: '승인', part: true, ...(base && { base }) } satisfies FeedbackReviewBody)).then((r) => json<FeedbackReviewed>(r)).finally(feedbackChanged),
  /** 코멘트 남기기 (처리는 그대로) */
  commentFeedback: (key: string, note: string) =>
    req('/api/feedback/comment', send('POST', { key, note } satisfies FeedbackCommentBody)).then((r) => json<FeedbackCommented>(r)).then((r) => { feedbackChanged(); return r }),
  /** 보고서 고치기 (12/2 PR1b): 사용자 답의 코멘트(edit)로 적는다. base = 고친 값을 견준 판의 처리 시각 (그 사이 새 판이면 409) */
  editFeedbackReport: (key: string, base: string, edit: FeedbackReportEdit) =>
    req('/api/feedback/report-edit', send('POST', { key, base, edit } satisfies FeedbackReportEditBody)).then((r) => json<FeedbackCommented>(r)).then((r) => { feedbackChanged(); return r }),
  /** 내가 쓴 글(수정 요청 · 승인 · 코멘트) 고치기 */
  editFeedbackNote: (key: string, at: string, note: string) =>
    req('/api/feedback/review', send('PATCH', { key, at, note } satisfies FeedbackNoteBody)).then((r) => json<FeedbackOk>(r)).then((r) => { feedbackChanged(); return r }),
  /** 오늘 남긴 피드백과 피드백 모드 설정 (올리기 · 저절로 올리기 · 새 이슈 주소) */
  feedbackState: () => req('/api/feedback').then((r) => json<FeedbackToday>(r)),
  /** user: 피드백을 남기는 GitHub 계정 (모르면 null) */
  feedbackAll: () => req('/api/feedback/all').then((r) => json<FeedbackAll>(r)),
  /** 이 피드백이 기다리는 PR의 지금 (명세 145) */
  feedbackWait: (key: string) => req(`/api/feedback/wait?key=${enc(key)}`).then((r) => json<FeedbackWait>(r)),
  /** 피드백의 관련 대화(key)나 대화의 관련 피드백(chat) (명세 155) */
  feedbackLinks: (q: FeedbackLinksQuery) => req(`/api/feedback/links?${new URLSearchParams(q)}`).then((r) => json<FeedbackLinks>(r)).then((r) => r.links),
  /** 그 PR을 만든 대화에 합치기 요청 (같은 커밋에는 한 번만) */
  requestFeedbackMerge: (key: string) => req('/api/feedback/wait/request', send('POST', { key } satisfies FeedbackWaitBody)).then((r) => json<FeedbackWait>(r)),
  /** 에이전트의 맡음 풀기 (11/9) */
  releaseFeedbackClaim: (key: string) =>
    req('/api/feedback/claim', send('DELETE', { key } satisfies FeedbackClaimBody)).then((r) => json<FeedbackOk>(r)).then((r) => { feedbackChanged(); return r }),
  /** 개인 저장소(피드백 · 공통 규칙)가 GitHub와 같은지와 마지막 받기 (11/9, 저장소 화면 「앱」 묶음) */
  personalRepo: () => req('/api/feedback/personal').then((r) => json<PersonalRepo>(r)),
  syncPersonalRepo: () => req('/api/feedback/personal/sync', { method: 'POST' }).then((r) => json<PersonalRepo>(r)).then((r) => { feedbackChanged(); return r }),
  /** 남긴 피드백을 파일 하나로 (내려받기 폴더, 11/8) */
  exportFeedback: () => req('/api/feedback/export', { method: 'POST' }).then((r) => json<FeedbackExported>(r)),
  /** 받은 피드백 파일 가져오기: 파일 내용(JSON) 그대로 보낸다 */
  importFeedback: (bundle: unknown) => req('/api/feedback/import', send('POST', bundle)).then((r) => json<FeedbackImported>(r)).then((r) => { feedbackChanged(); return r }),
}

// ---------- 기록 올리기 (피드백·코멘트를 GitHub에) ----------

export const records = {
  /** 아직 GitHub에 없는 피드백 파일 (원격은 확인하지 않음) */
  feedbackUnpublished: () => req('/api/feedback/unpublished').then((r) => json<UnpublishedFiles>(r)),
  publishFeedback: () => req('/api/feedback/publish', { method: 'POST' }).then((r) => json<FeedbackPublished>(r)),
  /** 연구 저장소의 코멘트(workbench/comments/) */
  unpublished: (rid: string) => req(`/api/researches/${enc(rid)}/records/unpublished`).then((r) => json<UnpublishedFiles>(r)).then((r) => r.files),
  publish: (rid: string) => req(`/api/researches/${enc(rid)}/records/publish`, { method: 'POST' }).then((r) => json<RecordsPublished>(r)),
}
