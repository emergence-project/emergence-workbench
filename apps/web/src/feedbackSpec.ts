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

/** 지금 판 뒤에 사용자가 고친 것, 오래된 것부터 (답이 달렸으면 에이전트가 받아 처리한 것) */
export function pendingEdits(e: Pick<FeedbackItem, 'status' | 'comments'>): (FeedbackComment & { edit: FeedbackReportEdit })[] {
  const st = e.status
  const after = st?.handled_at ?? ''
  return (e.comments ?? []).flatMap((c) => (c.edit && c.at > after && !(st?.replies ?? []).some((r) => r.to === c.at) ? [{ ...c, edit: c.edit }] : []))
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

/** 그 시각에 보이던 판: 처리 시각이 그 시각보다 앞선 판 가운데 마지막 (없으면 지금 판) */
function versionAt(st: Status, at: string): Version {
  const all: Version[] = [...(st.revised ?? []), st]
  return [...all].reverse().find((v) => !!v.handled_at && v.handled_at < at) ?? st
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
    if (p.at > (ver.handled_at ?? '')) before = apply(before, p.edit)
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
export interface ReportDraft { title: string; done: string[]; change: string; keep: string; decided: string }
export const draftOf = (v: ReportView): ReportDraft => ({
  title: v.title, done: v.done.map((d) => d.text), change: v.scope?.change.join('\n') ?? '', keep: v.scope?.keep.join('\n') ?? '', decided: v.decided?.text ?? '',
})
const splitLines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
/** 고친 칸만 (빈 객체면 바뀐 것이 없다) */
export function editOf(v: ReportView, d: ReportDraft): FeedbackReportEdit {
  const before = draftOf(v)
  const done = d.done.map((x) => x.trim()).filter(Boolean)
  const scope = { change: splitLines(d.change), keep: splitLines(d.keep) }
  return {
    ...(d.title.trim() && d.title.trim() !== before.title && { title: d.title.trim() }),
    ...(done.join('\n') !== before.done.join('\n') && { done_when: done }),
    ...((scope.change.join('\n') !== splitLines(before.change).join('\n') || scope.keep.join('\n') !== splitLines(before.keep).join('\n')) && { scope }),
    ...(d.decided.trim() !== before.decided.trim() && { decided: d.decided.trim() }),
  }
}
