/**
 * 처리 기록이 결과로 적는 PR (agentFeedbackTick.ts에서 나눔, 12/27 피드백 「처리 기록」).
 * 전에는 언제나 대화의 지금 PR이었다: 피드백을 고쳐 합친 대화가 상관없는 PR을 또 열면 그 번호가 처리의 결과로 적혔다
 */
import type { FeedbackListItem } from './feedback.js'
import type { Stored } from './agentChatsStored.js'

type PrState = Pick<Stored, 'pr' | 'merged' | 'lastMerged' | 'olderMerged'>
/** merged = 합친 커밋 ('merged' = 커밋을 모름). 없으면 아직 합치지 않았거나 모른다 */
export interface ResultPr { number: number; merged?: string }

/** 지금 PR이 합친 것이면 앞 PR로 남긴다: 다시 맡거나 새 PR(next)을 올리기 앞에 부른다. 같은 PR에 다시 올린 것이면 그대로 둔다 */
export function keepMerged(c: PrState, next?: number): void {
  if (!c.pr || !c.merged || c.pr.number === next) return
  if (c.lastMerged) c.olderMerged = [...(c.olderMerged ?? []), c.lastMerged]
  c.lastMerged = { pr: { ...c.pr }, sha: c.merged === 'merged' ? '' : c.merged }
}

/** 이 대화의 PR: 지금 PR, 그다음 앞서 합친 것 (최근 것부터) */
export function ownPrs(c: PrState): ResultPr[] {
  const past = [...(c.olderMerged ?? []), ...(c.lastMerged ? [c.lastMerged] : [])].reverse()
  return [
    ...(c.pr ? [{ number: c.pr.number, ...(c.merged && { merged: c.merged }) }] : []),
    ...past.map((m) => ({ number: m.pr.number, merged: m.sha || 'merged' })),
  ]
}

/**
 * 이번 처리의 결과 PR. 차례로:
 * 1. 답의 첫 줄이 밝힌 번호 「수정 완료 (#n)」: 이 대화의 PR이거나 이 항목에 이미 적힌 번호일 때
 * 2. 이 항목에 가장 최근에 적힌 번호가 이 대화의 PR이면 그것. 아직 열려 있어도 된다 (「확인 필요」 판은 번호가 없어 앞 판도 본다).
 *    더 옛 번호는 보지 않는다: 다시 고친 PR(#20) 뒤에 번호 없는 답이 오면 옛 PR(#10)로 되돌아갔다 (12/27 독립 검토)
 * 3. 지금 PR, 없으면 마지막에 합친 PR
 */
export function resultPr(c: PrState, status?: FeedbackListItem['status'], note?: string): ResultPr | undefined {
  const own = ownPrs(c)
  const recorded = [status?.commit, ...(status?.revised ?? []).map((r) => r.commit).reverse()]
    .flatMap((x) => { const n = /^#(\d+)$/.exec(x ?? '')?.[1]; return n ? [Number(n)] : [] })
  const said = /\(#(\d+)\)/.exec((note ?? '').split('\n')[0]!)?.[1]
  if (said) {
    const n = Number(said), hit = own.find((p) => p.number === n)
    if (hit) return hit
    if (recorded.includes(n)) return { number: n }
  }
  return own.find((p) => p.number === recorded[0]) ?? own[0]
}
