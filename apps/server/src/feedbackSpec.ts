/**
 * 피드백 보고서의 명세 칸 (12/2 PR1b 「보고서를 작업 명세로」, 규약 docs/feedback/README.md 4 · 5절):
 * 처리 기록(status.yaml, 에이전트만 씀)의 done_when · scope · target · verify를 읽고 쓰는 일과,
 * 사용자가 보고서를 고친 것을 사용자 답 파일(reviews.yaml)의 코멘트 한 줄로 적는 일. feedback.ts가 길어 나눴다.
 */
import { FeedbackReportEdit, type FeedbackDoneWhen, type FeedbackItem, type FeedbackScope } from '@rw/core/contract/feedback'
import { stamp } from '@rw/core'
import { t } from './i18n.js'

const isRec = (r: unknown): r is Record<string, unknown> => !!r && typeof r === 'object' && !Array.isArray(r)
const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const lines = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((x) => (text(x) ? [text(x)!] : [])) : [])
/** 처리 기록의 시각 꼴: 시간대 표기 없는 YYYY-MM-DDTHH:MM (초는 있어도 된다) */
export const LOCAL_AT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/

export interface FeedbackSpec { done_when?: FeedbackDoneWhen[]; scope?: FeedbackScope; target?: string; verify?: string }

const uniq = (xs: string[]) => [...new Set(xs)]

/**
 * 같은 글의 완료 조건 줄을 하나로 (12/2 사용자 「중첩은 분리」): 두 컴퓨터가 같은 항목의 명세를 따로 고치면
 * 두 컴퓨터 합치기(feedbackMerge.ts)가 목록을 합집합으로 두어 같은 조건이 ✓ 있는 줄 · 없는 줄로 겹친다.
 * 합치기 코드는 그대로 두고 읽을 때 글이 같은 줄을 처음 자리에 하나로 모은다: pr · user는 어느 줄이든 있으면, app은 가장 늦은 시각.
 */
export function mergeDone(done: readonly FeedbackDoneWhen[]): FeedbackDoneWhen[] {
  const out = new Map<string, FeedbackDoneWhen>()
  for (const d of done) {
    const was = out.get(d.text)
    if (!was) { out.set(d.text, d); continue }
    const app = [was.app, d.app].filter((x): x is string => !!x).sort().at(-1)
    out.set(d.text, { text: d.text, ...((was.pr || d.pr) && { pr: true as const }), ...(app && { app }), ...((was.user || d.user) && { user: true as const }) })
  }
  return [...out.values()]
}

/** 처리 기록 한 항목(또는 revised 한 줄)의 명세 칸. 꼴이 틀린 줄은 버린다(app은 시각 꼴만: true 같은 값으로 ✓가 붙지 않게) */
export function readSpec(r: Record<string, unknown>): FeedbackSpec {
  const done = Array.isArray(r.done_when)
    ? r.done_when.flatMap((x): FeedbackDoneWhen[] => {
      const d = typeof x === 'string' ? { text: x } : isRec(x) ? x : null
      const s = d && text(d.text)
      if (!d || !s) return []
      const app = d.app != null && LOCAL_AT.test(String(d.app)) ? String(d.app) : undefined
      return [{ text: s, ...(d.pr === true && { pr: true as const }), ...(app && { app }), ...(d.user === true && { user: true as const }) }]
    })
    : []
  const scope = isRec(r.scope) ? { change: uniq(lines(r.scope.change)), keep: uniq(lines(r.scope.keep)) } : undefined
  const target = text(r.target)
  const verify = text(r.verify)
  return {
    ...(done.length && { done_when: mergeDone(done) }),
    ...(scope && (scope.change.length || scope.keep.length) && { scope }),
    ...(target && { target }),
    ...(verify && { verify }),
  }
}

/** 에이전트가 보내는 완료 조건 한 줄: app은 시각, 또는 true(앱이 지금 시각을 적는다. 시간대를 틀리게 적지 않게). user = 사용자가 앱에서 볼 조건 */
export interface DoneWhenIn { text: string; pr?: boolean; app?: string | boolean; user?: boolean }
export interface SpecIn { done_when?: DoneWhenIn[]; scope?: FeedbackScope; target?: string; verify?: string }

/** 보낸 명세 칸을 처리 기록에 적을 모양으로 (보내지 않은 칸은 빠진다) */
export function specToWrite(a: SpecIn, now = new Date()): FeedbackSpec {
  return {
    ...(a.done_when && {
      done_when: a.done_when.map((d) => ({ text: d.text.trim(), ...(d.pr && { pr: true as const }), ...(d.app && { app: d.app === true ? stamp('t', now) : String(d.app) }), ...(d.user && { user: true as const }) })),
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
 * 새 처리(새 판)를 적을 때 그 전 판의 명세를 잇는다 (새로 보낸 칸이 앞선다). 이어받는 완료 조건의 통과 표시(pr · app)는 언제나 떼고 글만 잇는다:
 * 지난 판의 확인은 새 판의 확인이 아니다. 표시를 이어 가려면 state 없이 명세만 보낸다 (검토 12/2).
 * user(「내가 확인」)는 통과 표시가 아니라 누가 볼 조건인지라 잇는다 (12/28)
 */
export function carrySpec(raw: Record<string, unknown> | undefined, sent: FeedbackSpec): FeedbackSpec {
  const old = raw ? readSpec(raw) : {}
  const done = sent.done_when ?? old.done_when?.map((d) => ({ text: d.text, ...(d.user && { user: true as const }) }))
  return { ...old, ...sent, ...(done && { done_when: done }) }
}
/** 새 판에서 통과 표시(pr · app)가 떨어진 완료 조건 수 (12/28): 전에는 말없이 떨어져 7/8이 0/8이 된 것을 에이전트가 몰랐다 */
export function droppedMarks(old: readonly FeedbackDoneWhen[] | undefined, next: readonly FeedbackDoneWhen[] | undefined): number {
  return (old ?? []).filter((o) => (o.pr || o.app) && next?.some((d) => d.text === o.text && !d.pr && !d.app)).length
}

/**
 * 보낸 완료 조건에 새 app(✓) 표시가 있는가: 지금 판의 같은 글 줄에 이미 있던 같은 시각은 새 표시가 아니다
 * (명세만 보내기는 완료 조건을 통째로 바꾸므로, 다른 줄을 고치려면 있던 ✓도 함께 보낸다)
 */
/** state와 함께 온 app(✓)을 거절하는 글 (아니면 null). 부작용(시안 복사 · 그림 · 판정 · 맡기) 앞에서 먼저 본다 (12/2 재검토) */
export function appWithStateError(a: { state?: unknown; done_when?: readonly DoneWhenIn[] }): string | null {
  return a.state && a.done_when?.some((d) => d.app) ? t('새 처리와 함께 보낸 완료 조건에는 app(✓)을 달 수 없습니다: 새 처리는 아직 앱에 들어 있지 않습니다. 앱에 들어간 뒤 state 없이 완료 조건만 보내세요', 'Done-when lines sent with a new handling cannot carry app (✓): a new handling is not in the app yet. Once it is in the app, send done_when alone, without state') : null
}

export function freshAppMarks(old: readonly FeedbackDoneWhen[] | undefined, sent: readonly DoneWhenIn[] | undefined): boolean {
  return (sent ?? []).some((d) => !!d.app && !(typeof d.app === 'string' && (old ?? []).some((o) => o.text === d.text.trim() && o.app === d.app)))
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
 * 새 처리가 지금 판을 revised로 옮길 때의 at: 그 새 판을 부른 마지막 사용자 글(판정 · 코멘트)의 시각.
 * 같은 분의 글도 센다(시각이 분까지라 처리와 같은 분에 쓴 글을 놓치지 않게, 화면 pendingEdits와 같은 기준).
 * 이미 판을 부른 시각(used: rework · 지난 revised[].at)은 다시 쓰지 않는다: 같은 반려가 두 판에 짝지어 교훈에 두 번 세지 않게 (12/2 재검토).
 * 남는 글이 없으면 지난 처리 시각, 그것도 쓴 시각이거나 판정 시각과 같으면 지금 시각 (끝내 겹치면 초를 붙인다)
 */
export function newVersionAt(e: Pick<FeedbackItem, 'review' | 'comments'>, handledAt: string | undefined, now: string, used: readonly string[] = []): string {
  const after = handledAt ?? ''
  const verdicts = e.review ? [e.review.at, ...(e.review.history ?? []).map((h) => h.at)] : []
  const said = [...verdicts, ...(e.comments ?? []).map((c) => c.at)].filter((at) => at >= after && !used.includes(at)).sort()
  if (said.length) return said.at(-1)!
  const free = (at: string | undefined) => !!at && !used.includes(at) && !verdicts.includes(at)
  return [handledAt, now].find(free) ?? [`${now}:01`, `${now}:02`, `${now}:03`].find(free) ?? `${now}:59`
}
