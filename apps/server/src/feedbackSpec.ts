/**
 * 피드백 보고서의 명세 칸 (12/2 PR1b 「보고서를 작업 명세로」, 규약 docs/feedback/README.md 4 · 5절):
 * 처리 기록(status.yaml, 에이전트만 씀)의 done_when · scope · target · verify를 읽고 쓰는 일과,
 * 사용자가 보고서를 고친 것을 사용자 답 파일(reviews.yaml)의 코멘트 한 줄로 적는 일. feedback.ts가 길어 나눴다.
 */
import { FeedbackReportEdit, type FeedbackDoneWhen, type FeedbackItem, type FeedbackScope } from '@rw/core/contract/feedback'
import { stamp } from '@rw/core'

const isRec = (r: unknown): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r)
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const lines = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((x) => (text(x) ? [text(x)!] : [])) : [])
/** 처리 기록의 시각 꼴: 시간대 표기 없는 YYYY-MM-DDTHH:MM (초는 있어도 된다) */
export const LOCAL_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

export interface FeedbackSpec { done_when?: FeedbackDoneWhen[]; scope?: FeedbackScope; target?: string; verify?: string }

/** 처리 기록 한 항목(또는 revised 한 줄)의 명세 칸. 꼴이 틀린 줄은 버린다(app은 시각 꼴만: true 같은 값으로 ✓가 붙지 않게) */
export function readSpec(r: Record<string, unknown>): FeedbackSpec {
  const done = Array.isArray(r.done_when)
    ? r.done_when.flatMap((x): FeedbackDoneWhen[] => {
      const d = typeof x === 'string' ? { text: x } : isRec(x) ? x : null
      const s = d && text(d.text)
      if (!d || !s) return []
      const app = d.app != null && LOCAL_AT.test(String(d.app)) ? String(d.app) : undefined
      return [{ text: s, ...(d.pr === true && { pr: true as const }), ...(app && { app }) }]
    })
    : []
  const scope = isRec(r.scope) ? { change: lines(r.scope.change), keep: lines(r.scope.keep) } : undefined
  const target = text(r.target)
  const verify = text(r.verify)
  return {
    ...(done.length && { done_when: done }),
    ...(scope && (scope.change.length || scope.keep.length) && { scope }),
    ...(target && { target }),
    ...(verify && { verify }),
  }
}

/** 에이전트가 보내는 완료 조건 한 줄: app은 시각, 또는 true(앱이 지금 시각을 적는다. 시간대를 틀리게 적지 않게) */
export interface DoneWhenIn { text: string; pr?: boolean; app?: string | boolean }
export interface SpecIn { done_when?: DoneWhenIn[]; scope?: FeedbackScope; target?: string; verify?: string }

/** 보낸 명세 칸을 처리 기록에 적을 모양으로 (보내지 않은 칸은 빠진다) */
export function specToWrite(a: SpecIn, now = new Date()): FeedbackSpec {
  return {
    ...(a.done_when && {
      done_when: a.done_when.map((d) => ({ text: d.text.trim(), ...(d.pr && { pr: true as const }), ...(d.app && { app: d.app === true ? stamp('t', now) : String(d.app) }) })),
    }),
    ...(a.scope && { scope: { change: a.scope.change.map((x) => x.trim()).filter(Boolean), keep: a.scope.keep.map((x) => x.trim()).filter(Boolean) } }),
    ...(a.target?.trim() && { target: a.target.trim() }),
    ...(a.verify?.trim() && { verify: a.verify.trim() }),
  }
}
export const hasSpec = (a: SpecIn) => !!(a.done_when || a.scope || a.target || a.verify)
/** 도구 요청 몸에서 명세 칸만 (feedback_answer 두 입구가 함께 쓴다) */
export const pickSpec = (b: SpecIn): SpecIn => ({
  ...(b.done_when && { done_when: b.done_when }), ...(b.scope && { scope: b.scope }), ...(b.target && { target: b.target }), ...(b.verify && { verify: b.verify }),
})

/**
 * 다시 처리할 때 그 전 판의 명세를 새 판으로 이어 준다 (새로 보낸 칸이 앞선다). 다시 처리(반려 · 진행 · 논의)면
 * 완료 조건의 통과 표시(pr · app)는 떼고 글만 잇는다: 돌려받은 판의 확인은 새 판의 확인이 아니다
 */
export function carrySpec(raw: Record<string, unknown> | undefined, sent: FeedbackSpec, reworked: boolean): FeedbackSpec {
  const old = raw ? readSpec(raw) : {}
  const done = sent.done_when ?? (reworked ? old.done_when?.map((d) => ({ text: d.text })) : old.done_when)
  return { ...old, ...sent, ...(done && { done_when: done }) }
}

const FIELD_NAME = [['title', '제목'], ['done_when', '완료 조건'], ['scope', '범위'], ['decided', '정한 것']] as const
/** 고친 보고서 코멘트의 글: 「보고서를 고침 — 제목 · 완료 조건」 (저장 값은 한국어 그대로) */
export const reportEditNote = (edit: FeedbackReportEdit): string =>
  `보고서를 고침 — ${FIELD_NAME.filter(([k]) => edit[k] !== undefined).map(([, name]) => name).join(' · ')}`

/** reviews.yaml 코멘트의 edit: 계약에 맞는 것만 (다른 컴퓨터의 새 버전이 모르는 칸을 더해도 그 코멘트를 버리지 않고 edit만 뺀다) */
export function readReportEdit(v: unknown): FeedbackReportEdit | undefined {
  if (!isRec(v)) return undefined
  const r = FeedbackReportEdit.safeParse(v)
  return r.success && Object.keys(r.data).length ? r.data : undefined
}

/**
 * 사용자가 지금 판 뒤에 보고서를 고쳤고 아직 답이 없으면 그 마지막 코멘트의 시각 (없으면 undefined).
 * 에이전트가 그 고침을 받아 새 처리를 적으면 지금 판을 revised로 옮겨(at = 이 시각) 판 번호가 하나 는다
 */
export function pendingEditAt(e: Pick<FeedbackItem, 'status' | 'comments'>): string | undefined {
  const after = e.status?.handled_at ?? ''
  return (e.comments ?? []).filter((c) => c.edit && c.at > after && !(e.status?.replies ?? []).some((r) => r.to === c.at)).at(-1)?.at
}
