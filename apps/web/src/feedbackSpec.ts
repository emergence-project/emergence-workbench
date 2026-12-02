import type { FeedbackComment, FeedbackDoneWhen, FeedbackItem, FeedbackReportEdit, FeedbackScope } from './api'
import { feedbackSummary } from './feedbackFormat'

/**
 * 보고서를 작업 명세로 (12/2 PR1b, 규약 docs/feedback/README.md 4 · 5절): 판 번호, 옛 양식, 사용자가 고친 값 겹쳐 보기, 고친 것의 전후.
 * 처리 기록(status.yaml)은 에이전트만 쓰고, 사용자가 고친 것은 사용자 답의 코멘트(edit)로 남는다. 화면은 둘을 겹쳐 보인다:
 * 에이전트가 다음 판을 쓰기 전까지(그 코멘트가 지금 판 뒤에 있고 답이 없음) 보고서에는 고친 값이 「내가 고침」과 함께 보인다.
 */
type Status = NonNullable<FeedbackItem['status']>
type Version = Pick<Status, 'understood' | 'handled_at' | 'done_when' | 'scope'>

/** 보고서 제목: 그 판의 이해한 요구, 없으면 교정문(없으면 원문) 첫 줄 */
export const baseTitleOf = (e: Pick<FeedbackItem, 'status' | 'text'>, v: Pick<Status, 'understood'> | undefined = e.status): string =>
  v?.understood ?? feedbackSummary((e.status?.clean ?? e.text).split(/\r?\n/).find((l) => l.trim()) ?? '')

/** 판 번호: 저장하지 않고 이전 판 수 + 1. 처리 기록이 없으면 0 (아직 보고서 없음) */
export const versionOf = (st: Status | undefined): number => (st ? (st.revised?.length ?? 0) + 1 : 0)
/** 옛 양식: 완료 조건 · 범위가 둘 다 없는 처리 기록 (12/2 전 기록) */
export const isLegacy = (st: Status | undefined): boolean => !!st && !st.done_when?.length && !st.scope

/**
 * 지금 판 뒤에 사용자가 고친 것, 오래된 것부터 (답이 달렸으면 에이전트가 받아 처리한 것).
 * 시각이 분까지라 처리와 같은 분에 고친 것도 센다 (서버 newVersionAt과 같은 기준, 12/2 검토)
 */
export function pendingEdits(e: Pick<FeedbackItem, 'status' | 'comments'>): (FeedbackComment & { edit: FeedbackReportEdit })[] {
  const st = e.status
  const after = st?.handled_at ?? ''
  // 지금 판을 부른 글(revised 마지막 at)은 이미 반영된 것이다: 에이전트가 답하지 않았고 같은 분이어도 다시 겹치지 않는다 (서버 newVersionAt과 같은 기준, 12/2 재검토)
  const called = st?.revised?.at(-1)?.at
  return (e.comments ?? []).flatMap((c) => (c.edit && c.at >= after && c.at !== called && !(st?.replies ?? []).some((r) => r.to === c.at) ? [{ ...c, edit: c.edit }] : []))
}

export interface DoneLine extends FeedbackDoneWhen { mine?: boolean }
/** 보고서에 보이는 명세: 지금 판에 사용자가 고친 값을 겹친 것 */
export interface ReportView {
  title: string
  done: DoneLine[]
  scope?: FeedbackScope
  /** 사용자가 적은 「정한 것」 (가장 최근 고침) */
  decided?: { text: string; at: string }
  /** 사용자가 고친 칸 (에이전트가 아직 반영 전) */
  mine: Set<keyof FeedbackReportEdit>
}

/** 고친 값 겹치기: 글이 같은 완료 조건 줄은 통과 표시(pr · app)를 잇고, 고치거나 더한 줄은 「내가 고침」 */
function apply(v: Omit<ReportView, 'mine' | 'decided'>, edit: FeedbackReportEdit, mine?: Set<keyof FeedbackReportEdit>): Omit<ReportView, 'mine' | 'decided'> {
  const next = { ...v }
  if (edit.title !== undefined) { next.title = edit.title; mine?.add('title') }
  if (edit.done_when) {
    next.done = edit.done_when.map((text) => v.done.find((d) => d.text === text) ?? { text, mine: true })
    mine?.add('done_when')
  }
  if (edit.scope) { next.scope = edit.scope; mine?.add('scope') }
  return next
}

export function reportView(e: Pick<FeedbackItem, 'status' | 'comments' | 'text'>): ReportView {
  const st = e.status
  const mine = new Set<keyof FeedbackReportEdit>()
  let v: Omit<ReportView, 'mine' | 'decided'> = { title: baseTitleOf(e), done: st?.done_when ?? [], ...(st?.scope && { scope: st.scope }) }
  const pending = pendingEdits(e)
  for (const c of pending) v = apply(v, c.edit, mine)
  // 정한 것은 처리 기록에 칸이 없다: 사용자가 마지막으로 적은 글을 늘 보이고, 반영 전이면 「내가 고침」
  const last = [...(e.comments ?? [])].reverse().find((c) => c.edit?.decided !== undefined)
  if (last && pending.some((c) => c.at === last.at)) mine.add('decided')
  return { ...v, ...(last?.edit?.decided && { decided: { text: last.edit.decided, at: last.at } }), mine }
}

/** 그 시각에 보이던 판: 처리 시각이 그 시각과 같거나 앞선 판 가운데 마지막 (없으면 지금 판. 같은 분은 그 판 뒤로 본다) */
function versionAt(st: Status, at: string): Version {
  const all: Version[] = [...(st.revised ?? []), st]
  return [...all].reverse().find((v) => !!v.handled_at && v.handled_at <= at) ?? st
}

export interface EditChange { field: keyof FeedbackReportEdit; n?: number; from: string; to: string }
/**
 * 보고서를 고친 코멘트의 전후 (대화의 「ㄴ 변경사항」): 고칠 때 보이던 판에 그 앞에 고친 것을 겹친 것과 견준다.
 * 완료 조건은 줄마다(n = 1부터), 범위는 바꾼다 · 바꾸지 않는다를 한 줄로
 */
export function editChanges(e: Pick<FeedbackItem, 'status' | 'comments' | 'text'>, c: FeedbackComment): EditChange[] {
  if (!c.edit || !e.status) return []
  const ver = versionAt(e.status, c.at)
  let before: Omit<ReportView, 'mine' | 'decided'> = { title: baseTitleOf(e, ver), done: ver.done_when ?? [], ...(ver.scope && { scope: ver.scope }) }
  let decided = ''
  for (const p of e.comments ?? []) {
    if (p.at >= c.at || !p.edit) continue
    if (p.edit.decided !== undefined) decided = p.edit.decided
    if (p.at >= (ver.handled_at ?? '')) before = apply(before, p.edit)
  }
  const out: EditChange[] = []
  const ed = c.edit
  if (ed.title !== undefined && ed.title !== before.title) out.push({ field: 'title', from: before.title, to: ed.title })
  if (ed.done_when) {
    const old = before.done.map((d) => d.text)
    for (let i = 0; i < Math.max(old.length, ed.done_when.length); i++) {
      if (old[i] !== ed.done_when[i]) out.push({ field: 'done_when', n: i + 1, from: old[i] ?? '', to: ed.done_when[i] ?? '' })
    }
  }
  const joined = (s?: FeedbackScope) => (s ? `${s.change.join(' · ') || '—'} | ${s.keep.join(' · ') || '—'}` : '')
  if (ed.scope && joined(ed.scope) !== joined(before.scope)) out.push({ field: 'scope', from: joined(before.scope), to: joined(ed.scope) })
  if (ed.decided !== undefined && ed.decided !== decided) out.push({ field: 'decided', from: decided, to: ed.decided })
  return out
}

/** 고치는 동안의 글: 범위는 한 줄에 하나 */
export interface ReportFields { title: string; done: string[]; change: string; keep: string; decided: string }
/**
 * 고치다 만 보고서: 고친 글과, 고치기 시작한 판(base = 그 판의 처리 시각)과 그때의 값(orig).
 * 저장할 때는 orig 대비 바뀐 칸만 보낸다: 그 사이 새 판이 와도 손대지 않은 칸을 옛 값으로 되돌리지 않게 (12/2 검토)
 */
export interface ReportDraft extends ReportFields { base?: string; orig: ReportFields }
export const fieldsOf = (v: ReportView): ReportFields => ({
  title: v.title, done: v.done.map((d) => d.text), change: v.scope?.change.join('\n') ?? '', keep: v.scope?.keep.join('\n') ?? '', decided: v.decided?.text ?? '',
})
export const draftOf = (v: ReportView, base: string | undefined): ReportDraft => {
  const f = fieldsOf(v)
  return { ...f, base, orig: f }
}
const splitLines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
/** before 대비 고친 칸만 (빈 객체면 바뀐 것이 없다) */
export function editOf(before: ReportFields, d: ReportFields): FeedbackReportEdit {
  const done = d.done.map((x) => x.trim()).filter(Boolean)
  const scope = { change: splitLines(d.change), keep: splitLines(d.keep) }
  return {
    ...(d.title.trim() && d.title.trim() !== before.title.trim() && { title: d.title.trim() }),
    ...(done.join('\n') !== before.done.map((x) => x.trim()).filter(Boolean).join('\n') && { done_when: done }),
    ...((scope.change.join('\n') !== splitLines(before.change).join('\n') || scope.keep.join('\n') !== splitLines(before.keep).join('\n')) && { scope }),
    ...(d.decided.trim() !== before.decided.trim() && { decided: d.decided.trim() }),
  }
}
/** 고치다 만 보고서에 바뀐 것이 있는가 */
export const draftChanged = (d: ReportDraft): boolean => Object.keys(editOf(d.orig, d)).length > 0

export type EditField = keyof FeedbackReportEdit
const EDIT_FIELDS: readonly EditField[] = ['title', 'done_when', 'scope', 'decided']
/**
 * 저장할 고침: 시작한 값(orig)에서 바뀐 칸만. 지금 보고서 값(now: 새 판이든, 같은 판에 다른 탭 · 컴퓨터가 고친 것을 겹친 값이든)과 견주어
 * 바뀐 칸 가운데 그쪽에서도 바뀐 칸은 충돌로 돌려준다(보내지 않고 화면이 그 칸을 짚는다). 지금 값과 이미 같은 칸은 보내지 않는다.
 * 판(base)과 상관없이 늘 견준다 (12/2 재검토: 같은 판이면 건너뛰어 다른 곳의 고침을 덮었다)
 */
export function draftEdit(d: ReportDraft, now: ReportView): { edit: FeedbackReportEdit; conflicts: EditField[] } {
  const mine = editOf(d.orig, d)
  const cur = fieldsOf(now)
  const there = editOf(d.orig, cur)
  const differs = editOf(cur, d)
  const edit: FeedbackReportEdit = {}
  const conflicts: EditField[] = []
  for (const k of EDIT_FIELDS) {
    if (mine[k] === undefined || !(k in differs)) continue
    if (k in there) conflicts.push(k)
    else Object.assign(edit, { [k]: mine[k] })
  }
  return { edit, conflicts }
}
/** 서버가 받지 않는 빈 값 (규약 5절): 완료 조건은 한 줄 이상, 범위는 두 쪽 중 한 줄 이상. 문제가 없으면 null */
export function editProblem(edit: FeedbackReportEdit): EditField | null {
  if (edit.done_when && !edit.done_when.length) return 'done_when'
  if (edit.scope && !edit.scope.change.length && !edit.scope.keep.length) return 'scope'
  return null
}
